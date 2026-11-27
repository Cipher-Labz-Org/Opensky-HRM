using OpenSkyHRM.Domain.Common;

namespace OpenSkyHRM.Domain.Entities;

/// <summary>
/// HR employee action (Promotion, Transfer, Warning, Recognition, Other) with an effective date.
/// Promotions and Transfers automatically update Employee Job Details and record an EmployeeLifecycleEvent
/// when the effective date arrives.
/// </summary>
public class EmployeeAction : BaseEntity
{
    public Guid EmployeeId { get; set; }
    public Employee Employee { get; set; } = null!;

    /// <summary>Promotion | Transfer | Warning | Recognition | Other</summary>
    public string ActionType { get; set; } = "Promotion";

    /// <summary>Calendar date on which this action takes effect (business-local wall date).</summary>
    public DateTime EffectiveDate { get; set; }

    /// <summary>Scheduled | Applied</summary>
    public string Status { get; set; } = "Applied";

    public DateTime? AppliedAt { get; set; }

    public string Title { get; set; } = string.Empty;
    public string? Details { get; set; }

    public DateTime? WarningFromDate { get; set; }
    public DateTime? WarningToDate { get; set; }

    // Previous (snapshot) & target job/organization fields for Promotion / Transfer
    public Guid? FromJobTitleId { get; set; }
    public string? FromJobTitleName { get; set; }
    public Guid? ToJobTitleId { get; set; }
    public string? ToJobTitleName { get; set; }

    public Guid? FromGradeId { get; set; }
    public string? FromGradeName { get; set; }
    public Guid? ToGradeId { get; set; }
    public string? ToGradeName { get; set; }

    public Guid? FromPositionId { get; set; }
    public string? FromPositionName { get; set; }
    public Guid? ToPositionId { get; set; }
    public string? ToPositionName { get; set; }

    public Guid? FromDepartmentId { get; set; }
    public string? FromDepartmentName { get; set; }
    public Guid? ToDepartmentId { get; set; }
    public string? ToDepartmentName { get; set; }

    public Guid? FromLocationId { get; set; }
    public string? FromLocationName { get; set; }
    public Guid? ToLocationId { get; set; }
    public string? ToLocationName { get; set; }

    public Guid? FromBusinessUnitId { get; set; }
    public string? FromBusinessUnitName { get; set; }
    public Guid? ToBusinessUnitId { get; set; }
    public string? ToBusinessUnitName { get; set; }

    public string? CreatedByUsername { get; set; }
    public Guid? LifecycleEventId { get; set; }
}
