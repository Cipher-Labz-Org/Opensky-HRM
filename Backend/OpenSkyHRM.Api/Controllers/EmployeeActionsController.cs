using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OpenSkyHRM.Api.Filters;
using OpenSkyHRM.Api.Services;
using OpenSkyHRM.Application.DTOs.Organization;
using OpenSkyHRM.Application.Interfaces;
using OpenSkyHRM.Persistence;

namespace OpenSkyHRM.Api.Controllers;

[Authorize]
[ApiController]
[RequireLicensedModule("People")]
[Route("api/employee-actions")]
public class EmployeeActionsController : ControllerBase
{
    private readonly IEmployeeActionService _employeeActions;
    private readonly AppDbContext _db;

    public EmployeeActionsController(IEmployeeActionService employeeActions, AppDbContext db)
    {
        _employeeActions = employeeActions;
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] Guid? employeeId = null,
        [FromQuery] string? actionType = null,
        [FromQuery] string? status = null,
        [FromQuery] string? search = null,
        CancellationToken cancellationToken = default)
    {
        var allowedIds = await PeopleAccessHelper.GetAllowedEmployeeIdsAsync(User, _db, "Read");
        var items = await _employeeActions.GetAllAsync(
            employeeId, actionType, status, search, allowedIds, cancellationToken);
        return Ok(items);
    }

    [HttpPost]
    public async Task<IActionResult> Create(
        [FromBody] CreateEmployeeActionDto dto,
        CancellationToken cancellationToken = default)
    {
        if (dto.EmployeeId == Guid.Empty)
            return BadRequest(new { message = "Employee is required." });

        if (!await ModuleRbacHelper.CanAccessEmployeeAsync(User, _db, dto.EmployeeId, "People", "Update"))
            return Forbid();

        var username = User.FindFirstValue(ClaimTypes.Name)
            ?? User.FindFirstValue("unique_name")
            ?? User.FindFirstValue(ClaimTypes.Email);

        try
        {
            var created = await _employeeActions.CreateAsync(dto, username, cancellationToken);
            return CreatedAtAction(nameof(GetAll), new { id = created.Id }, created);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPost("bulk")]
    public async Task<IActionResult> BulkCreate(
        [FromBody] BulkCreateEmployeeActionsDto dto,
        CancellationToken cancellationToken = default)
    {
        var employeeIds = (dto.EmployeeIds ?? new List<Guid>())
            .Where(id => id != Guid.Empty)
            .Distinct()
            .ToList();

        if (employeeIds.Count == 0)
            return BadRequest(new { message = "Select at least one employee." });

        var username = User.FindFirstValue(ClaimTypes.Name)
            ?? User.FindFirstValue("unique_name")
            ?? User.FindFirstValue(ClaimTypes.Email);

        var result = new BulkEmployeeActionResultDto();

        foreach (var employeeId in employeeIds)
        {
            if (!await ModuleRbacHelper.CanAccessEmployeeAsync(User, _db, employeeId, "People", "Update"))
            {
                result.Errors.Add(new BulkEmployeeActionErrorDto
                {
                    EmployeeId = employeeId,
                    Message = "Access denied for this employee.",
                });
                continue;
            }

            try
            {
                var single = new CreateEmployeeActionDto
                {
                    EmployeeId = employeeId,
                    ActionType = dto.ActionType,
                    EffectiveDate = dto.EffectiveDate,
                    Title = dto.Title,
                    Details = dto.Details,
                    WarningFromDate = dto.WarningFromDate,
                    WarningToDate = dto.WarningToDate,
                    ToJobTitleId = dto.ToJobTitleId,
                    ToGradeId = dto.ToGradeId,
                    ToPositionId = dto.ToPositionId,
                    ToDepartmentId = dto.ToDepartmentId,
                    ToLocationId = dto.ToLocationId,
                    ToBusinessUnitId = dto.ToBusinessUnitId,
                };
                var created = await _employeeActions.CreateAsync(single, username, cancellationToken);
                result.Created.Add(created);
            }
            catch (InvalidOperationException ex)
            {
                result.Errors.Add(new BulkEmployeeActionErrorDto
                {
                    EmployeeId = employeeId,
                    Message = ex.Message,
                });
            }
        }

        result.CreatedCount = result.Created.Count;
        result.FailedCount = result.Errors.Count;
        return Ok(result);
    }

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(
        Guid id,
        [FromBody] UpdateEmployeeActionDto dto,
        CancellationToken cancellationToken = default)
    {
        var existing = await _employeeActions.GetByIdAsync(id, cancellationToken);
        if (existing is null)
            return NotFound();

        if (!await ModuleRbacHelper.CanAccessEmployeeAsync(User, _db, existing.EmployeeId, "People", "Update"))
            return Forbid();

        var updated = await _employeeActions.UpdateAsync(id, dto, cancellationToken);
        return updated is null ? NotFound() : Ok(updated);
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken = default)
    {
        var existing = await _employeeActions.GetByIdAsync(id, cancellationToken);
        if (existing is null)
            return NotFound();

        if (!await ModuleRbacHelper.CanAccessEmployeeAsync(User, _db, existing.EmployeeId, "People", "Update"))
            return Forbid();

        var ok = await _employeeActions.DeleteAsync(id, cancellationToken);
        return ok ? NoContent() : NotFound();
    }
}
