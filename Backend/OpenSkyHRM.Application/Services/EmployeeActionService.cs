using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using OpenSkyHRM.Application.DTOs.Organization;
using OpenSkyHRM.Application.Interfaces;
using OpenSkyHRM.Domain;
using OpenSkyHRM.Domain.Entities;
using OpenSkyHRM.Persistence;

namespace OpenSkyHRM.Application.Services;

public class EmployeeActionService : IEmployeeActionService
{
    private static readonly HashSet<string> AllowedTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "Promotion",
        "Transfer",
        "Warning",
        "Recognition",
        "Other",
    };

    private readonly AppDbContext _db;
    private readonly IBusinessClock _clock;
    private readonly ILogger<EmployeeActionService> _logger;

    public EmployeeActionService(
        AppDbContext db,
        IBusinessClock clock,
        ILogger<EmployeeActionService> logger)
    {
        _db = db;
        _clock = clock;
        _logger = logger;
    }

    public async Task<IReadOnlyList<EmployeeActionDto>> GetAllAsync(
        Guid? employeeId = null,
        string? actionType = null,
        string? status = null,
        string? search = null,
        IReadOnlyList<Guid>? allowedEmployeeIds = null,
        CancellationToken cancellationToken = default)
    {
        // Ensure any scheduled promotions/transfers whose effective date has arrived are applied.
        await ApplyDueScheduledActionsAsync(cancellationToken);

        var query = _db.EmployeeActions.AsNoTracking()
            .Include(a => a.Employee)
            .Where(a => !a.IsDeleted);

        if (employeeId.HasValue)
            query = query.Where(a => a.EmployeeId == employeeId.Value);

        if (allowedEmployeeIds is not null)
            query = query.Where(a => allowedEmployeeIds.Contains(a.EmployeeId));

        if (!string.IsNullOrWhiteSpace(actionType))
        {
            var normalizedType = NormalizeActionType(actionType);
            query = query.Where(a => a.ActionType == normalizedType);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim();
            query = query.Where(a => a.Status == s);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(a =>
                a.Title.ToLower().Contains(term)
                || (a.Details != null && a.Details.ToLower().Contains(term))
                || a.Employee.FirstName.ToLower().Contains(term)
                || a.Employee.LastName.ToLower().Contains(term)
                || a.Employee.EmployeeCode.ToLower().Contains(term));
        }

        var rows = await query
            .OrderByDescending(a => a.EffectiveDate)
            .ThenByDescending(a => a.CreatedAt)
            .ToListAsync(cancellationToken);

        return rows.Select(ToDto).ToList();
    }

    public async Task<EmployeeActionDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var row = await _db.EmployeeActions.AsNoTracking()
            .Include(a => a.Employee)
            .FirstOrDefaultAsync(a => a.Id == id && !a.IsDeleted, cancellationToken);
        return row is null ? null : ToDto(row);
    }

    public async Task<EmployeeActionDto> CreateAsync(
        CreateEmployeeActionDto dto,
        string? createdByUsername,
        CancellationToken cancellationToken = default)
    {
        var employee = await _db.Employees
            .Include(e => e.JobTitle)
            .Include(e => e.Grade)
            .Include(e => e.Position)
            .Include(e => e.Department)
            .Include(e => e.Location)
            .Include(e => e.BusinessUnit)
            .FirstOrDefaultAsync(e => e.Id == dto.EmployeeId && !e.IsDeleted, cancellationToken)
            ?? throw new InvalidOperationException("Employee not found.");

        var actionType = NormalizeActionType(dto.ActionType);
        var effectiveDate = DateTime.SpecifyKind(dto.EffectiveDate.Date, DateTimeKind.Unspecified);
        var today = _clock.Now.Date;
        var isDueNow = effectiveDate <= today;

        var action = new EmployeeAction
        {
            EmployeeId = employee.Id,
            ActionType = actionType,
            EffectiveDate = effectiveDate,
            Status = isDueNow ? "Applied" : "Scheduled",
            AppliedAt = isDueNow ? _clock.Now : null,
            Details = string.IsNullOrWhiteSpace(dto.Details) ? null : dto.Details.Trim(),
            WarningFromDate = actionType == "Warning" && dto.WarningFromDate.HasValue
                ? DateTime.SpecifyKind(dto.WarningFromDate.Value.Date, DateTimeKind.Unspecified)
                : null,
            WarningToDate = actionType == "Warning" && dto.WarningToDate.HasValue
                ? DateTime.SpecifyKind(dto.WarningToDate.Value.Date, DateTimeKind.Unspecified)
                : null,
            CreatedByUsername = string.IsNullOrWhiteSpace(createdByUsername) ? null : createdByUsername.Trim(),
        };

        if (actionType is "Promotion" or "Transfer")
        {
            await PopulateJobOrgFieldsAsync(action, employee, dto, cancellationToken);
        }

        action.Title = ResolveTitle(dto.Title, action);

        _db.EmployeeActions.Add(action);
        await _db.SaveChangesAsync(cancellationToken);

        if (isDueNow)
        {
            await ApplyActionToEmployeeAndLifecycleAsync(action, employee, cancellationToken);
        }

        action.Employee = employee;
        return ToDto(action);
    }

    public async Task<EmployeeActionDto?> UpdateAsync(
        Guid id,
        UpdateEmployeeActionDto dto,
        CancellationToken cancellationToken = default)
    {
        var action = await _db.EmployeeActions
            .Include(a => a.Employee).ThenInclude(e => e.JobTitle)
            .Include(a => a.Employee).ThenInclude(e => e.Grade)
            .Include(a => a.Employee).ThenInclude(e => e.Position)
            .Include(a => a.Employee).ThenInclude(e => e.Department)
            .Include(a => a.Employee).ThenInclude(e => e.Location)
            .Include(a => a.Employee).ThenInclude(e => e.BusinessUnit)
            .FirstOrDefaultAsync(a => a.Id == id && !a.IsDeleted, cancellationToken);

        if (action is null) return null;

        var wasApplied = string.Equals(action.Status, "Applied", StringComparison.OrdinalIgnoreCase);

        if (!string.IsNullOrWhiteSpace(dto.ActionType))
            action.ActionType = NormalizeActionType(dto.ActionType);

        if (dto.EffectiveDate.HasValue)
            action.EffectiveDate = DateTime.SpecifyKind(dto.EffectiveDate.Value.Date, DateTimeKind.Unspecified);

        if (dto.Details is not null)
            action.Details = string.IsNullOrWhiteSpace(dto.Details) ? null : dto.Details.Trim();

        if (action.ActionType == "Warning")
        {
            action.WarningFromDate = dto.WarningFromDate.HasValue
                ? DateTime.SpecifyKind(dto.WarningFromDate.Value.Date, DateTimeKind.Unspecified)
                : null;
            action.WarningToDate = dto.WarningToDate.HasValue
                ? DateTime.SpecifyKind(dto.WarningToDate.Value.Date, DateTimeKind.Unspecified)
                : null;
        }
        else
        {
            action.WarningFromDate = null;
            action.WarningToDate = null;
        }

        if (action.ActionType is "Promotion" or "Transfer" && !wasApplied)
        {
            var createLike = new CreateEmployeeActionDto
            {
                EmployeeId = action.EmployeeId,
                ActionType = action.ActionType,
                EffectiveDate = action.EffectiveDate,
                ToJobTitleId = dto.ToJobTitleId,
                ToGradeId = dto.ToGradeId,
                ToPositionId = dto.ToPositionId,
                ToDepartmentId = dto.ToDepartmentId,
                ToLocationId = dto.ToLocationId,
                ToBusinessUnitId = dto.ToBusinessUnitId,
            };
            await PopulateJobOrgFieldsAsync(action, action.Employee, createLike, cancellationToken);
        }

        if (dto.Title is not null)
            action.Title = ResolveTitle(dto.Title, action);

        var today = _clock.Now.Date;
        if (!wasApplied && action.EffectiveDate.Date <= today)
        {
            action.Status = "Applied";
            action.AppliedAt = _clock.Now;
            await _db.SaveChangesAsync(cancellationToken);
            await ApplyActionToEmployeeAndLifecycleAsync(action, action.Employee, cancellationToken);
        }
        else
        {
            await _db.SaveChangesAsync(cancellationToken);
            if (wasApplied && action.LifecycleEventId.HasValue)
            {
                var lc = await _db.EmployeeLifecycleEvents
                    .FirstOrDefaultAsync(e => e.Id == action.LifecycleEventId.Value && !e.IsDeleted, cancellationToken);
                if (lc is not null)
                {
                    lc.EventDate = action.EffectiveDate;
                    lc.Title = action.Title;
                    lc.Summary = BuildLifecycleSummary(action);
                    await _db.SaveChangesAsync(cancellationToken);
                }
            }
        }

        return ToDto(action);
    }

    public async Task<bool> DeleteAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var action = await _db.EmployeeActions
            .FirstOrDefaultAsync(a => a.Id == id && !a.IsDeleted, cancellationToken);
        if (action is null) return false;

        action.IsDeleted = true;

        if (action.LifecycleEventId.HasValue)
        {
            var lc = await _db.EmployeeLifecycleEvents
                .FirstOrDefaultAsync(e => e.Id == action.LifecycleEventId.Value && !e.IsDeleted, cancellationToken);
            if (lc is not null)
                lc.IsDeleted = true;
        }

        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<int> ApplyDueScheduledActionsAsync(CancellationToken cancellationToken = default)
    {
        var today = _clock.Now.Date;
        var dueActions = await _db.EmployeeActions
            .Include(a => a.Employee).ThenInclude(e => e.JobTitle)
            .Include(a => a.Employee).ThenInclude(e => e.Grade)
            .Include(a => a.Employee).ThenInclude(e => e.Position)
            .Include(a => a.Employee).ThenInclude(e => e.Department)
            .Include(a => a.Employee).ThenInclude(e => e.Location)
            .Include(a => a.Employee).ThenInclude(e => e.BusinessUnit)
            .Where(a => !a.IsDeleted && a.Status == "Scheduled" && a.EffectiveDate <= today)
            .OrderBy(a => a.EffectiveDate)
            .ThenBy(a => a.CreatedAt)
            .ToListAsync(cancellationToken);

        if (dueActions.Count == 0)
            return 0;

        var applied = 0;
        foreach (var action in dueActions)
        {
            if (action.Employee is null || action.Employee.IsDeleted)
                continue;

            try
            {
                action.Status = "Applied";
                action.AppliedAt = _clock.Now;
                await ApplyActionToEmployeeAndLifecycleAsync(action, action.Employee, cancellationToken);
                applied++;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to apply scheduled EmployeeAction {ActionId}.", action.Id);
            }
        }

        return applied;
    }

    private async Task PopulateJobOrgFieldsAsync(
        EmployeeAction action,
        Employee employee,
        CreateEmployeeActionDto dto,
        CancellationToken cancellationToken)
    {
        action.FromJobTitleId = employee.JobTitleId;
        action.FromJobTitleName = employee.JobTitle?.Title;
        action.ToJobTitleId = dto.ToJobTitleId;
        action.ToJobTitleName = dto.ToJobTitleId.HasValue
            ? await _db.JobTitles.AsNoTracking()
                .Where(x => x.Id == dto.ToJobTitleId.Value)
                .Select(x => x.Title)
                .FirstOrDefaultAsync(cancellationToken)
            : null;

        action.FromGradeId = employee.GradeId;
        action.FromGradeName = employee.Grade?.Name;
        action.ToGradeId = dto.ToGradeId;
        action.ToGradeName = dto.ToGradeId.HasValue
            ? await _db.Grades.AsNoTracking()
                .Where(x => x.Id == dto.ToGradeId.Value)
                .Select(x => x.Name)
                .FirstOrDefaultAsync(cancellationToken)
            : null;

        action.FromPositionId = employee.PositionId;
        action.FromPositionName = employee.Position?.Title;
        action.ToPositionId = dto.ToPositionId;
        action.ToPositionName = dto.ToPositionId.HasValue
            ? await _db.Positions.AsNoTracking()
                .Where(x => x.Id == dto.ToPositionId.Value)
                .Select(x => x.Title)
                .FirstOrDefaultAsync(cancellationToken)
            : null;

        action.FromDepartmentId = employee.DepartmentId;
        action.FromDepartmentName = employee.Department?.Name;
        action.ToDepartmentId = dto.ToDepartmentId;
        action.ToDepartmentName = dto.ToDepartmentId.HasValue
            ? await _db.Departments.AsNoTracking()
                .Where(x => x.Id == dto.ToDepartmentId.Value)
                .Select(x => x.Name)
                .FirstOrDefaultAsync(cancellationToken)
            : null;

        action.FromLocationId = employee.LocationId;
        action.FromLocationName = employee.Location?.Name;
        action.ToLocationId = dto.ToLocationId;
        action.ToLocationName = dto.ToLocationId.HasValue
            ? await _db.Locations.AsNoTracking()
                .Where(x => x.Id == dto.ToLocationId.Value)
                .Select(x => x.Name)
                .FirstOrDefaultAsync(cancellationToken)
            : null;

        action.FromBusinessUnitId = employee.BusinessUnitId;
        action.FromBusinessUnitName = employee.BusinessUnit?.Name;
        action.ToBusinessUnitId = dto.ToBusinessUnitId;
        action.ToBusinessUnitName = dto.ToBusinessUnitId.HasValue
            ? await _db.BusinessUnits.AsNoTracking()
                .Where(x => x.Id == dto.ToBusinessUnitId.Value)
                .Select(x => x.Name)
                .FirstOrDefaultAsync(cancellationToken)
            : null;
    }

    private async Task ApplyActionToEmployeeAndLifecycleAsync(
        EmployeeAction action,
        Employee employee,
        CancellationToken cancellationToken)
    {
        if (action.ActionType is "Promotion" or "Transfer")
        {
            if (action.ToJobTitleId.HasValue && action.ToJobTitleId.Value != Guid.Empty)
                employee.JobTitleId = action.ToJobTitleId.Value;

            if (action.ToGradeId.HasValue && action.ToGradeId.Value != Guid.Empty)
                employee.GradeId = action.ToGradeId.Value;

            if (action.ToPositionId.HasValue && action.ToPositionId.Value != Guid.Empty)
                employee.PositionId = action.ToPositionId.Value;

            if (action.ToDepartmentId.HasValue && action.ToDepartmentId.Value != Guid.Empty)
                employee.DepartmentId = action.ToDepartmentId.Value;

            if (action.ToLocationId.HasValue && action.ToLocationId.Value != Guid.Empty)
                employee.LocationId = action.ToLocationId.Value;

            if (action.ToBusinessUnitId.HasValue && action.ToBusinessUnitId.Value != Guid.Empty)
                employee.BusinessUnitId = action.ToBusinessUnitId.Value;
        }

        // Map to Employee Lifecycle timeline with the exact EffectiveDate.
        var lifecycleType = action.ActionType switch
        {
            "Promotion" => EmployeeLifecycleEventTypes.Promotion,
            "Transfer" => EmployeeLifecycleEventTypes.Transfer,
            _ => EmployeeLifecycleEventTypes.RoleChange,
        };

        var externalKey = $"ACTION:{action.Id:N}";
        var existingEvent = await _db.EmployeeLifecycleEvents
            .FirstOrDefaultAsync(e => e.ExternalKey == externalKey && !e.IsDeleted, cancellationToken);

        var summary = BuildLifecycleSummary(action);
        if (existingEvent is null)
        {
            existingEvent = new EmployeeLifecycleEvent
            {
                EmployeeId = employee.Id,
                EventType = lifecycleType,
                EventDate = DateTime.SpecifyKind(action.EffectiveDate.Date, DateTimeKind.Unspecified),
                Title = action.Title,
                Summary = summary,
                Source = EmployeeLifecycleEventSources.System,
                ExternalKey = externalKey,
            };
            _db.EmployeeLifecycleEvents.Add(existingEvent);
        }
        else
        {
            existingEvent.EventType = lifecycleType;
            existingEvent.EventDate = DateTime.SpecifyKind(action.EffectiveDate.Date, DateTimeKind.Unspecified);
            existingEvent.Title = action.Title;
            existingEvent.Summary = summary;
        }

        await _db.SaveChangesAsync(cancellationToken);

        if (action.LifecycleEventId != existingEvent.Id)
        {
            action.LifecycleEventId = existingEvent.Id;
            await _db.SaveChangesAsync(cancellationToken);
        }
    }

    private static string NormalizeActionType(string? raw)
    {
        var trimmed = (raw ?? "Promotion").Trim();
        foreach (var allowed in AllowedTypes)
        {
            if (string.Equals(allowed, trimmed, StringComparison.OrdinalIgnoreCase))
                return allowed;
        }
        return "Other";
    }

    private static string ResolveTitle(string? rawTitle, EmployeeAction action)
    {
        if (!string.IsNullOrWhiteSpace(rawTitle))
            return rawTitle.Trim();

        if (action.ActionType == "Promotion")
        {
            if (!string.IsNullOrWhiteSpace(action.ToJobTitleName))
                return $"Promotion to {action.ToJobTitleName}";
            if (!string.IsNullOrWhiteSpace(action.ToGradeName))
                return $"Promotion to {action.ToGradeName}";
            return "Promotion";
        }

        if (action.ActionType == "Transfer")
        {
            if (!string.IsNullOrWhiteSpace(action.ToDepartmentName))
                return $"Transfer to {action.ToDepartmentName}";
            if (!string.IsNullOrWhiteSpace(action.ToLocationName))
                return $"Transfer to {action.ToLocationName}";
            return "Transfer";
        }

        return action.ActionType;
    }

    private static string? BuildChangeSummary(EmployeeAction action)
    {
        var parts = new List<string>();
        if (action.ToJobTitleId.HasValue && !string.IsNullOrWhiteSpace(action.ToJobTitleName))
            parts.Add($"Job title: {action.FromJobTitleName ?? "—"} → {action.ToJobTitleName}");
        if (action.ToGradeId.HasValue && !string.IsNullOrWhiteSpace(action.ToGradeName))
            parts.Add($"Grade: {action.FromGradeName ?? "—"} → {action.ToGradeName}");
        if (action.ToPositionId.HasValue && !string.IsNullOrWhiteSpace(action.ToPositionName))
            parts.Add($"Position: {action.FromPositionName ?? "—"} → {action.ToPositionName}");
        if (action.ToDepartmentId.HasValue && !string.IsNullOrWhiteSpace(action.ToDepartmentName))
            parts.Add($"Department: {action.FromDepartmentName ?? "—"} → {action.ToDepartmentName}");
        if (action.ToLocationId.HasValue && !string.IsNullOrWhiteSpace(action.ToLocationName))
            parts.Add($"Location: {action.FromLocationName ?? "—"} → {action.ToLocationName}");
        if (action.ToBusinessUnitId.HasValue && !string.IsNullOrWhiteSpace(action.ToBusinessUnitName))
            parts.Add($"Business unit: {action.FromBusinessUnitName ?? "—"} → {action.ToBusinessUnitName}");

        return parts.Count > 0 ? string.Join(" · ", parts) : null;
    }

    private static string? BuildLifecycleSummary(EmployeeAction action)
    {
        var changeSummary = BuildChangeSummary(action);
        if (!string.IsNullOrWhiteSpace(changeSummary) && !string.IsNullOrWhiteSpace(action.Details))
            return $"{changeSummary} — {action.Details}";
        if (!string.IsNullOrWhiteSpace(changeSummary))
            return changeSummary;
        return string.IsNullOrWhiteSpace(action.Details) ? null : action.Details;
    }

    private static EmployeeActionDto ToDto(EmployeeAction a) => new()
    {
        Id = a.Id,
        EmployeeId = a.EmployeeId,
        EmployeeCode = a.Employee?.EmployeeCode ?? string.Empty,
        EmployeeName = a.Employee != null ? $"{a.Employee.FirstName} {a.Employee.LastName}".Trim() : string.Empty,
        ActionType = a.ActionType,
        EffectiveDate = a.EffectiveDate,
        Status = a.Status,
        AppliedAt = a.AppliedAt,
        Title = a.Title,
        Details = a.Details ?? string.Empty,
        WarningFromDate = a.WarningFromDate,
        WarningToDate = a.WarningToDate,
        FromJobTitleId = a.FromJobTitleId,
        FromJobTitleName = a.FromJobTitleName,
        ToJobTitleId = a.ToJobTitleId,
        ToJobTitleName = a.ToJobTitleName,
        FromGradeId = a.FromGradeId,
        FromGradeName = a.FromGradeName,
        ToGradeId = a.ToGradeId,
        ToGradeName = a.ToGradeName,
        FromPositionId = a.FromPositionId,
        FromPositionName = a.FromPositionName,
        ToPositionId = a.ToPositionId,
        ToPositionName = a.ToPositionName,
        FromDepartmentId = a.FromDepartmentId,
        FromDepartmentName = a.FromDepartmentName,
        ToDepartmentId = a.ToDepartmentId,
        ToDepartmentName = a.ToDepartmentName,
        FromLocationId = a.FromLocationId,
        FromLocationName = a.FromLocationName,
        ToLocationId = a.ToLocationId,
        ToLocationName = a.ToLocationName,
        FromBusinessUnitId = a.FromBusinessUnitId,
        FromBusinessUnitName = a.FromBusinessUnitName,
        ToBusinessUnitId = a.ToBusinessUnitId,
        ToBusinessUnitName = a.ToBusinessUnitName,
        ChangeSummary = BuildChangeSummary(a),
        CreatedAt = a.CreatedAt,
        CreatedByUsername = a.CreatedByUsername,
        LifecycleEventId = a.LifecycleEventId,
    };
}
