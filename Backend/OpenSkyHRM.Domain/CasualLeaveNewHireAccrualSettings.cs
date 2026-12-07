namespace OpenSkyHRM.Domain;

public enum NewHireHalfDayAccrualTarget
{
    Casual = 0,
    Annual = 1,
    Both = 2,
}

/// <summary>
/// Company settings for pre-permanency new-hire leave accrual (0.5 day per completed month from join
/// until Date of Permanency, optionally capped at a configured number of months, for Casual, Annual, or Both).
/// After <see cref="Entities.Employee.DateOfPermanency"/>, Shop &amp; Office rules apply as usual.
/// </summary>
public static class CasualLeaveNewHireAccrualSettings
{
    public const string EnabledKey = "CasualLeaveNewHireHalfDayAccrualEnabled";
    public const string TargetKey = "CasualLeaveNewHireHalfDayAccrualTarget";
    public const string MonthsKey = "CasualLeaveNewHireHalfDayAccrualMonths";

    public const int MinMonths = 0;
    public const int MaxMonthsLimit = 24;

    public static readonly CasualLeaveNewHireAccrualOptions Disabled = new(Enabled: false);

    public static bool IsEnabled(string? value) =>
        string.Equals(value?.Trim(), "true", StringComparison.OrdinalIgnoreCase);

    public static bool TryParseTarget(string? value, out NewHireHalfDayAccrualTarget target)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            target = NewHireHalfDayAccrualTarget.Casual;
            return false;
        }

        switch (value.Trim().ToLowerInvariant())
        {
            case "casual":
                target = NewHireHalfDayAccrualTarget.Casual;
                return true;
            case "annual":
                target = NewHireHalfDayAccrualTarget.Annual;
                return true;
            case "both":
                target = NewHireHalfDayAccrualTarget.Both;
                return true;
            default:
                target = NewHireHalfDayAccrualTarget.Casual;
                return false;
        }
    }

    public static bool TryParseMonths(string? value, out int? maxMonths)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            maxMonths = null;
            return true;
        }

        if (!int.TryParse(value.Trim(), out var parsed) || parsed < MinMonths || parsed > MaxMonthsLimit)
        {
            maxMonths = null;
            return false;
        }

        maxMonths = parsed == 0 ? null : parsed;
        return true;
    }

    public static CasualLeaveNewHireAccrualOptions Parse(IReadOnlyDictionary<string, string> settings)
    {
        settings.TryGetValue(EnabledKey, out var enabledRaw);
        settings.TryGetValue(TargetKey, out var targetRaw);
        settings.TryGetValue(MonthsKey, out var monthsRaw);
        return Parse(enabledRaw, targetRaw, monthsRaw);
    }

    public static CasualLeaveNewHireAccrualOptions Parse(
        string? enabledRaw,
        string? targetRaw = null,
        string? monthsRaw = null)
    {
        var enabled = IsEnabled(enabledRaw);
        var target = TryParseTarget(targetRaw, out var parsedTarget)
            ? parsedTarget
            : NewHireHalfDayAccrualTarget.Casual;
        int? maxMonths = TryParseMonths(monthsRaw, out var parsedMonths) ? parsedMonths : null;
        return new CasualLeaveNewHireAccrualOptions(enabled, target, maxMonths);
    }
}

public readonly record struct CasualLeaveNewHireAccrualOptions(
    bool Enabled,
    NewHireHalfDayAccrualTarget Target = NewHireHalfDayAccrualTarget.Casual,
    int? MaxMonths = null)
{
    public bool AppliesToCasual =>
        Enabled && (Target is NewHireHalfDayAccrualTarget.Casual or NewHireHalfDayAccrualTarget.Both);

    public bool AppliesToAnnual =>
        Enabled && (Target is NewHireHalfDayAccrualTarget.Annual or NewHireHalfDayAccrualTarget.Both);
}
