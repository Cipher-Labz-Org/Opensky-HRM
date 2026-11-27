namespace OpenSkyHRM.Application.Interfaces;

public sealed record MobilePlatformVersionInfo(
    string? LatestVersion,
    string? MinSupportedVersion,
    string? StoreUrl);

public sealed record MobileAppVersionResponse(
    MobilePlatformVersionInfo Android,
    MobilePlatformVersionInfo Ios,
    string? ReleaseNotes);

public interface IMobileAppVersionService
{
    Task<MobileAppVersionResponse> GetAppVersionInfoAsync(CancellationToken cancellationToken = default);
}
