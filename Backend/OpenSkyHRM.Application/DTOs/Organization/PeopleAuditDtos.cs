namespace OpenSkyHRM.Application.DTOs.Organization;

public class PeopleAuditChangeRowDto
{
    public string Field { get; set; } = string.Empty;
    public string? Previous { get; set; }
    public string? Current { get; set; }
}

public class PeopleAuditLogEntryDto
{
    public Guid Id { get; set; }
    public string Module { get; set; } = string.Empty;
    public string EntityName { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public Guid? SubjectEmployeeId { get; set; }
    /// <summary>Resolved employee display (code · name).</summary>
    public string? SubjectEmployeeLabel { get; set; }
    public string? UserId { get; set; }
    public string? UserName { get; set; }
    /// <summary>Actual user's full name (linked employee full name, or username).</summary>
    public string? PerformedByName { get; set; }
    /// <summary>Assigned role name(s), e.g. "Super Admin".</summary>
    public string? PerformedByRole { get; set; }
    /// <summary>Combined display string, e.g. "Super Admin · Nirsha Perera".</summary>
    public string? PerformedByDisplay { get; set; }
    /// <summary>Exact formatted Punch In time when the event is an AttendanceRecord create/update/delete.</summary>
    public string? PunchInTime { get; set; }
    /// <summary>Concise human-readable summary of what was created, edited, or deleted.</summary>
    public string? Summary { get; set; }
    public DateTime Timestamp { get; set; }
    public string? OldValues { get; set; }
    public string? NewValues { get; set; }
    /// <summary>Human-readable before/after rows (IDs resolved to names where possible).</summary>
    public IReadOnlyList<PeopleAuditChangeRowDto>? Changes { get; set; }
}
