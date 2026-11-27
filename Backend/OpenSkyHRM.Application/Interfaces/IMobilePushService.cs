namespace OpenSkyHRM.Application.Interfaces;

public sealed record MobilePushMessage(
    Guid UserId,
    string Title,
    string Body,
    string Category,
    Guid? NotificationId = null);

public interface IMobilePushService
{
    Task RegisterTokenAsync(
        Guid userId,
        string token,
        string? platform,
        string? deviceName,
        CancellationToken cancellationToken = default);

    Task UnregisterTokenAsync(
        Guid userId,
        string token,
        CancellationToken cancellationToken = default);

    Task SendAsync(MobilePushMessage message, CancellationToken cancellationToken = default);

    Task SendBatchAsync(IReadOnlyList<MobilePushMessage> messages, CancellationToken cancellationToken = default);
}
