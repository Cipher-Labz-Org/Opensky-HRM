using OpenSkyHRM.Application.DTOs.Organization;

namespace OpenSkyHRM.Application.Interfaces;

public interface IEmployeeActionService
{
    Task<IReadOnlyList<EmployeeActionDto>> GetAllAsync(
        Guid? employeeId = null,
        string? actionType = null,
        string? status = null,
        string? search = null,
        IReadOnlyList<Guid>? allowedEmployeeIds = null,
        CancellationToken cancellationToken = default);

    Task<EmployeeActionDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);

    Task<EmployeeActionDto> CreateAsync(
        CreateEmployeeActionDto dto,
        string? createdByUsername,
        CancellationToken cancellationToken = default);

    Task<EmployeeActionDto?> UpdateAsync(
        Guid id,
        UpdateEmployeeActionDto dto,
        CancellationToken cancellationToken = default);

    Task<bool> DeleteAsync(Guid id, CancellationToken cancellationToken = default);

    /// <summary>Applies all Scheduled actions whose EffectiveDate is today or earlier.</summary>
    Task<int> ApplyDueScheduledActionsAsync(CancellationToken cancellationToken = default);
}
