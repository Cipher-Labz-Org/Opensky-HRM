using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using OpenSkyHRM.Application.Interfaces;

namespace OpenSkyHRM.Application.Services;

public partial class MobileAppVersionService : IMobileAppVersionService
{
    private const string DefaultAndroidPackage = "com.opensky.hrm";
    private const string DefaultIosBundleId = "com.cipherlabz.openskyhrm";
    private const string DefaultAndroidStoreUrl = "https://play.google.com/store/apps/details?id=" + DefaultAndroidPackage;

    private const string SettingAndroidLatest = "MobileApp_AndroidLatestVersion";
    private const string SettingAndroidMin = "MobileApp_AndroidMinVersion";
    private const string SettingAndroidStoreUrl = "MobileApp_AndroidStoreUrl";
    private const string SettingIosLatest = "MobileApp_IosLatestVersion";
    private const string SettingIosMin = "MobileApp_IosMinVersion";
    private const string SettingIosStoreUrl = "MobileApp_IosStoreUrl";
    private const string SettingReleaseNotes = "MobileApp_ReleaseNotes";

    private const string StoreCacheKey = "mobile_app_store_versions_v1";
    private static readonly TimeSpan StoreCacheDuration = TimeSpan.FromMinutes(30);

    private readonly ISystemSettingService _settings;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IMemoryCache _cache;
    private readonly ILogger<MobileAppVersionService> _logger;

    public MobileAppVersionService(
        ISystemSettingService settings,
        IHttpClientFactory httpClientFactory,
        IMemoryCache cache,
        ILogger<MobileAppVersionService> logger)
    {
        _settings = settings;
        _httpClientFactory = httpClientFactory;
        _cache = cache;
        _logger = logger;
    }

    public async Task<MobileAppVersionResponse> GetAppVersionInfoAsync(CancellationToken cancellationToken = default)
    {
        var configuredAndroidLatest = Clean(await _settings.GetAsync(SettingAndroidLatest));
        var configuredAndroidMin = Clean(await _settings.GetAsync(SettingAndroidMin));
        var configuredAndroidUrl = Clean(await _settings.GetAsync(SettingAndroidStoreUrl));
        var configuredIosLatest = Clean(await _settings.GetAsync(SettingIosLatest));
        var configuredIosMin = Clean(await _settings.GetAsync(SettingIosMin));
        var configuredIosUrl = Clean(await _settings.GetAsync(SettingIosStoreUrl));
        var configuredNotes = Clean(await _settings.GetAsync(SettingReleaseNotes));

        var storeLookup = await GetCachedStoreLookupAsync(cancellationToken);

        var androidLatest = PickHigherVersion(configuredAndroidLatest, storeLookup.AndroidVersion);
        var iosLatest = PickHigherVersion(configuredIosLatest, storeLookup.IosVersion);

        return new MobileAppVersionResponse(
            Android: new MobilePlatformVersionInfo(
                LatestVersion: androidLatest,
                MinSupportedVersion: configuredAndroidMin,
                StoreUrl: configuredAndroidUrl ?? DefaultAndroidStoreUrl),
            Ios: new MobilePlatformVersionInfo(
                LatestVersion: iosLatest,
                MinSupportedVersion: configuredIosMin,
                StoreUrl: configuredIosUrl ?? storeLookup.IosStoreUrl),
            ReleaseNotes: configuredNotes ?? storeLookup.IosReleaseNotes);
    }

    private async Task<StoreLookupSnapshot> GetCachedStoreLookupAsync(CancellationToken cancellationToken)
    {
        if (_cache.TryGetValue(StoreCacheKey, out StoreLookupSnapshot? cached) && cached is not null)
            return cached;

        var iosTask = FetchIosStoreInfoAsync(cancellationToken);
        var androidTask = FetchAndroidStoreVersionAsync(cancellationToken);
        await Task.WhenAll(iosTask, androidTask);

        var ios = iosTask.Result;
        var snapshot = new StoreLookupSnapshot(
            AndroidVersion: androidTask.Result,
            IosVersion: ios.Version,
            IosStoreUrl: ios.StoreUrl,
            IosReleaseNotes: ios.ReleaseNotes);

        _cache.Set(StoreCacheKey, snapshot, StoreCacheDuration);
        return snapshot;
    }

    private async Task<(string? Version, string? StoreUrl, string? ReleaseNotes)> FetchIosStoreInfoAsync(
        CancellationToken cancellationToken)
    {
        try
        {
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(5);

            var url = $"https://itunes.apple.com/lookup?bundleId={Uri.EscapeDataString(DefaultIosBundleId)}";
            using var response = await client.GetAsync(url, cancellationToken);
            if (!response.IsSuccessStatusCode)
                return (null, null, null);

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            if (!doc.RootElement.TryGetProperty("results", out var results)
                || results.ValueKind != JsonValueKind.Array
                || results.GetArrayLength() == 0)
            {
                return (null, null, null);
            }

            var first = results[0];
            var version = first.TryGetProperty("version", out var vEl) && vEl.ValueKind == JsonValueKind.String
                ? Clean(vEl.GetString())
                : null;
            var storeUrl = first.TryGetProperty("trackViewUrl", out var uEl) && uEl.ValueKind == JsonValueKind.String
                ? Clean(uEl.GetString())
                : null;
            var notes = first.TryGetProperty("releaseNotes", out var nEl) && nEl.ValueKind == JsonValueKind.String
                ? Clean(nEl.GetString())
                : null;

            return (version, storeUrl, notes);
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "App Store version lookup failed for {BundleId}.", DefaultIosBundleId);
            return (null, null, null);
        }
    }

    private async Task<string?> FetchAndroidStoreVersionAsync(CancellationToken cancellationToken)
    {
        try
        {
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(5);
            using var request = new HttpRequestMessage(
                HttpMethod.Get,
                $"{DefaultAndroidStoreUrl}&hl=en&gl=US");
            request.Headers.TryAddWithoutValidation(
                "User-Agent",
                "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36");

            using var response = await client.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
                return null;

            var html = await response.Content.ReadAsStringAsync(cancellationToken);
            var jsonLdMatch = PlayJsonLdVersionRegex().Match(html);
            if (jsonLdMatch.Success)
                return Clean(jsonLdMatch.Groups[1].Value);

            var dataMatch = PlayArrayVersionRegex().Match(html);
            if (dataMatch.Success)
                return Clean(dataMatch.Groups[1].Value);

            return null;
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Play Store version lookup failed for {Package}.", DefaultAndroidPackage);
            return null;
        }
    }

    private static string? Clean(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static string? PickHigherVersion(string? a, string? b)
    {
        if (string.IsNullOrWhiteSpace(a)) return b;
        if (string.IsNullOrWhiteSpace(b)) return a;
        return CompareSemver(a, b) >= 0 ? a : b;
    }

    private static int CompareSemver(string left, string right)
    {
        var a = ParseParts(left);
        var b = ParseParts(right);
        var len = Math.Max(a.Length, b.Length);
        for (var i = 0; i < len; i++)
        {
            var av = i < a.Length ? a[i] : 0;
            var bv = i < b.Length ? b[i] : 0;
            if (av != bv) return av.CompareTo(bv);
        }
        return 0;
    }

    private static int[] ParseParts(string version) =>
        version.Trim().TrimStart('v', 'V')
            .Split('-', '+')[0]
            .Split('.', StringSplitOptions.RemoveEmptyEntries)
            .Select(p => int.TryParse(p, out var n) ? n : 0)
            .ToArray();

    [GeneratedRegex("\"softwareVersion\"\\s*:\\s*\"(\\d+\\.\\d+(?:\\.\\d+)?)\"", RegexOptions.CultureInvariant)]
    private static partial Regex PlayJsonLdVersionRegex();

    [GeneratedRegex("\\[\\[\\[\"(\\d+\\.\\d+(?:\\.\\d+)?)\"\\]\\],\\[\\[\\d+\\]\\]", RegexOptions.CultureInvariant)]
    private static partial Regex PlayArrayVersionRegex();

    private sealed record StoreLookupSnapshot(
        string? AndroidVersion,
        string? IosVersion,
        string? IosStoreUrl,
        string? IosReleaseNotes);
}
