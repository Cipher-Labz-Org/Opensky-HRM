namespace OpenSkyHRM.Domain;

/// <summary>
/// When keep-signed-in is on, the mobile app asks for username and password once,
/// then opens straight to home until the first launch in the next calendar month.
/// When it is off, the mobile app asks every time it is opened.
/// </summary>
public static class MobileAppSignInSettings
{
    public const string KeepSignedInKey = "MobileApp_KeepSignedIn";

    /// <summary>Missing value stays on so new companies get the remembered mobile sign-in.</summary>
    public static bool IsKeepSignedIn(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        return value.Trim().Equals("true", StringComparison.OrdinalIgnoreCase);
    }

    public static bool IsExplicitBoolean(string? value)
    {
        var trimmed = value?.Trim();
        return trimmed != null
            && (trimmed.Equals("true", StringComparison.OrdinalIgnoreCase)
                || trimmed.Equals("false", StringComparison.OrdinalIgnoreCase));
    }
}
