using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using OpenSkyHRM.Application.Interfaces;
using OpenSkyHRM.Domain.Entities;
using OpenSkyHRM.Persistence;

namespace OpenSkyHRM.Application.Services;

public class ExpoMobilePushService : IMobilePushService
{
    private const string ExpoPushEndpoint = "https://exp.host/--/api/v2/push/send";
    private const string DefaultAndroidChannelId = "opensky-default";
    private const int ExpoBatchSize = 100;

    private readonly AppDbContext _db;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<ExpoMobilePushService> _logger;

    public ExpoMobilePushService(
        AppDbContext db,
        IHttpClientFactory httpClientFactory,
        ILogger<ExpoMobilePushService> logger)
    {
        _db = db;
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    public async Task RegisterTokenAsync(
        Guid userId,
        string token,
        string? platform,
        string? deviceName,
        CancellationToken cancellationToken = default)
    {
        var normalized = (token ?? string.Empty).Trim();
        if (!IsValidExpoPushToken(normalized))
            throw new ArgumentException("Invalid Expo push token format.", nameof(token));

        var normalizedPlatform = string.IsNullOrWhiteSpace(platform)
            ? "unknown"
            : platform.Trim().ToLowerInvariant();
        if (normalizedPlatform.Length > 32)
            normalizedPlatform = normalizedPlatform[..32];

        var normalizedDevice = string.IsNullOrWhiteSpace(deviceName)
            ? null
            : deviceName.Trim().Length > 160
                ? deviceName.Trim()[..160]
                : deviceName.Trim();

        var existing = await _db.UserPushTokens
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(t => t.Token == normalized, cancellationToken);

        var now = DateTime.UtcNow;
        if (existing is null)
        {
            _db.UserPushTokens.Add(new UserPushToken
            {
                UserId = userId,
                Token = normalized,
                Platform = normalizedPlatform,
                DeviceName = normalizedDevice,
                LastSeenAt = now,
                IsActive = true,
            });
        }
        else
        {
            existing.UserId = userId;
            existing.Platform = normalizedPlatform;
            existing.DeviceName = normalizedDevice;
            existing.LastSeenAt = now;
            existing.IsActive = true;
            existing.IsDeleted = false;
        }

        await _db.SaveChangesAsync(cancellationToken);
    }

    public async Task UnregisterTokenAsync(
        Guid userId,
        string token,
        CancellationToken cancellationToken = default)
    {
        var normalized = (token ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(normalized))
            return;

        var existing = await _db.UserPushTokens
            .FirstOrDefaultAsync(t => t.Token == normalized && t.UserId == userId, cancellationToken);
        if (existing is null)
            return;

        existing.IsActive = false;
        await _db.SaveChangesAsync(cancellationToken);
    }

    public Task SendAsync(MobilePushMessage message, CancellationToken cancellationToken = default) =>
        SendBatchAsync([message], cancellationToken);

    public async Task SendBatchAsync(
        IReadOnlyList<MobilePushMessage> messages,
        CancellationToken cancellationToken = default)
    {
        if (messages.Count == 0)
            return;

        try
        {
            var userIds = messages.Select(m => m.UserId).Distinct().ToList();
            var tokensByUser = await _db.UserPushTokens.AsNoTracking()
                .Where(t => userIds.Contains(t.UserId) && t.IsActive)
                .Select(t => new { t.UserId, t.Token })
                .ToListAsync(cancellationToken);

            if (tokensByUser.Count == 0)
                return;

            var lookup = tokensByUser
                .GroupBy(x => x.UserId)
                .ToDictionary(g => g.Key, g => g.Select(x => x.Token).Distinct().ToList());

            var envelopes = new List<ExpoPushEnvelope>();
            foreach (var msg in messages)
            {
                if (!lookup.TryGetValue(msg.UserId, out var tokens) || tokens.Count == 0)
                    continue;

                var body = FormatPushBody(msg.Category, msg.Body);
                foreach (var token in tokens)
                {
                    if (!IsValidExpoPushToken(token))
                        continue;

                    envelopes.Add(new ExpoPushEnvelope(
                        To: token,
                        Title: msg.Title.Trim(),
                        Body: body,
                        Sound: "default",
                        ChannelId: DefaultAndroidChannelId,
                        Priority: "high",
                        Data: new Dictionary<string, string?>
                        {
                            ["category"] = msg.Category,
                            ["notificationId"] = msg.NotificationId?.ToString("D"),
                        }));
                }
            }

            if (envelopes.Count == 0)
                return;

            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(15);

            var invalidTokens = new HashSet<string>(StringComparer.Ordinal);

            for (var i = 0; i < envelopes.Count; i += ExpoBatchSize)
            {
                var chunk = envelopes.Skip(i).Take(ExpoBatchSize).ToList();
                using var request = new HttpRequestMessage(HttpMethod.Post, ExpoPushEndpoint)
                {
                    Content = JsonContent.Create(chunk),
                };
                request.Headers.TryAddWithoutValidation("Accept", "application/json");

                using var response = await client.SendAsync(request, cancellationToken);
                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogWarning(
                        "Expo push API returned HTTP {StatusCode} for {Count} message(s).",
                        (int)response.StatusCode, chunk.Count);
                    continue;
                }

                await CollectInvalidTokensAsync(response, chunk, invalidTokens, cancellationToken);
            }

            if (invalidTokens.Count > 0)
            {
                await DeactivateTokensAsync(invalidTokens, cancellationToken);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Mobile push dispatch failed for {Count} message(s).", messages.Count);
        }
    }

    private static bool IsValidExpoPushToken(string token) =>
        (token.StartsWith("ExponentPushToken[", StringComparison.Ordinal)
            || token.StartsWith("ExpoPushToken[", StringComparison.Ordinal))
        && token.EndsWith(']')
        && token.Length <= 256;

    private static string FormatPushBody(string category, string rawBody)
    {
        var trimmed = (rawBody ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(trimmed))
            return string.Empty;

        if (category.Contains("birthday", StringComparison.OrdinalIgnoreCase) && trimmed.StartsWith('{'))
        {
            try
            {
                using var doc = JsonDocument.Parse(trimmed);
                if (doc.RootElement.TryGetProperty("isoDate", out var isoEl)
                    && isoEl.ValueKind == JsonValueKind.String
                    && DateTime.TryParseExact(
                        isoEl.GetString(),
                        "yyyy-MM-dd",
                        CultureInfo.InvariantCulture,
                        DateTimeStyles.None,
                        out var dt))
                {
                    return dt.ToString("MMM d, yyyy", CultureInfo.InvariantCulture);
                }

                if (doc.RootElement.TryGetProperty("shortDate", out var shortEl)
                    && shortEl.ValueKind == JsonValueKind.String
                    && !string.IsNullOrWhiteSpace(shortEl.GetString()))
                {
                    return shortEl.GetString()!.Trim();
                }
            }
            catch
            {
                // Keep raw body if JSON is malformed.
            }
        }

        return trimmed;
    }

    private async Task CollectInvalidTokensAsync(
        HttpResponseMessage response,
        List<ExpoPushEnvelope> chunk,
        HashSet<string> invalidTokens,
        CancellationToken cancellationToken)
    {
        try
        {
            using var doc = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(cancellationToken),
                cancellationToken: cancellationToken);

            if (!doc.RootElement.TryGetProperty("data", out var dataEl) || dataEl.ValueKind != JsonValueKind.Array)
                return;

            var idx = 0;
            foreach (var ticket in dataEl.EnumerateArray())
            {
                if (idx >= chunk.Count)
                    break;

                if (ticket.TryGetProperty("status", out var statusEl)
                    && string.Equals(statusEl.GetString(), "error", StringComparison.OrdinalIgnoreCase)
                    && ticket.TryGetProperty("details", out var detailsEl)
                    && detailsEl.ValueKind == JsonValueKind.Object
                    && detailsEl.TryGetProperty("error", out var errEl)
                    && string.Equals(errEl.GetString(), "DeviceNotRegistered", StringComparison.OrdinalIgnoreCase))
                {
                    invalidTokens.Add(chunk[idx].To);
                }

                idx++;
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Could not parse Expo push ticket response.");
        }
    }

    private async Task DeactivateTokensAsync(HashSet<string> tokens, CancellationToken cancellationToken)
    {
        var rows = await _db.UserPushTokens
            .Where(t => tokens.Contains(t.Token) && t.IsActive)
            .ToListAsync(cancellationToken);
        if (rows.Count == 0)
            return;

        foreach (var row in rows)
            row.IsActive = false;

        await _db.SaveChangesAsync(cancellationToken);
    }

    private sealed record ExpoPushEnvelope(
        string To,
        string Title,
        string Body,
        string Sound,
        string ChannelId,
        string Priority,
        Dictionary<string, string?> Data);
}
