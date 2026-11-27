namespace OpenSkyHRM.Application.DTOs.Organization;

public class EmployeeActionDto
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string ActionType { get; set; } = string.Empty;
    public DateTime EffectiveDate { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime? AppliedAt { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Details { get; set; } = string.Empty;
    public DateTime? WarningFromDate { get; set; }
    public DateTime? WarningToDate { get; set; }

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

    public string? ChangeSummary { get; set; }
    public DateTime CreatedAt { get; set; }
    public string? CreatedByUsername { get; set; }
    public Guid? LifecycleEventId { get; set; }
}

public class CreateEmployeeActionDto
{
    public Guid EmployeeId { get; set; }
    public string ActionType { get; set; } = "Promotion";
    public DateTime EffectiveDate { get; set; }
    public string? Title { get; set; }
    public string? Details { get; set; }
    public DateTime? WarningFromDate { get; set; }
    public DateTime? WarningToDate { get; set; }

    public Guid? ToJobTitleId { get; set; }
    public Guid? ToGradeId { get; set; }
    public Guid? ToPositionId { get; set; }
    public Guid? ToDepartmentId { get; set; }
    public Guid? ToLocationId { get; set; }
    public Guid? ToBusinessUnitId { get; set; }
}

public class UpdateEmployeeActionDto
{
    public string? ActionType { get; set; }
    public DateTime? EffectiveDate { get; set; }
    public string? Title { get; set; }
    public string? Details { get; set; }
    public DateTime? WarningFromDate { get; set; }
    public DateTime? WarningToDate { get; set; }

    public Guid? ToJobTitleId { get; set; }
    public Guid? ToGradeId { get; set; }
    public Guid? ToPositionId { get; set; }
    public Guid? ToDepartmentId { get; set; }
    public Guid? ToLocationId { get; set; }
    public Guid? ToBusinessUnitId { get; set; }
}

public class BulkCreateEmployeeActionsDto
{
    public List<Guid> EmployeeIds { get; set; } = new();
    public string ActionType { get; set; } = "Promotion";
    public DateTime EffectiveDate { get; set; }
    public string? Title { get; set; }
    public string? Details { get; set; }
    public DateTime? WarningFromDate { get; set; }
    public DateTime? WarningToDate { get; set; }

    public Guid? ToJobTitleId { get; set; }
    public Guid? ToGradeId { get; set; }
    public Guid? ToPositionId { get; set; }
    public Guid? ToDepartmentId { get; set; }
    public Guid? ToLocationId { get; set; }
    public Guid? ToBusinessUnitId { get; set; }
}

public class BulkEmployeeActionErrorDto
{
    public Guid EmployeeId { get; set; }
    public string Message { get; set; } = string.Empty;
}

public class BulkEmployeeActionResultDto
{
    public int CreatedCount { get; set; }
    public int FailedCount { get; set; }
    public List<EmployeeActionDto> Created { get; set; } = new();
    public List<BulkEmployeeActionErrorDto> Errors { get; set; } = new();
}
