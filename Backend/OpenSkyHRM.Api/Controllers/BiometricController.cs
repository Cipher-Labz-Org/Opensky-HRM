using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OpenSkyHRM.Api.Filters;
using OpenSkyHRM.Api.Services;
using OpenSkyHRM.Application.DTOs.TimeAttendance;
using OpenSkyHRM.Application.Interfaces;
using OpenSkyHRM.Persistence;

namespace OpenSkyHRM.Api.Controllers;

[Authorize]
[ApiController]
[RequireLicensedModule("Attendance")]
[Route("api/biometric")]
public class BiometricController : ControllerBase
{
    private readonly IBiometricService _service;
    private readonly AppDbContext _db;

    public BiometricController(IBiometricService service, AppDbContext db)
    {
        _service = service;
        _db = db;
    }

    [HttpGet("devices")]
    public async Task<IActionResult> GetDevices()
    {
        if (await ModuleRbacHelper.ResolveScopeFromDatabaseAsync(User, _db, "Attendance", "Read") == "None")
            return Forbid();
        return Ok(await _service.GetAllDevicesAsync());
    }

    [HttpGet("devices/{id:guid}")]
    public async Task<IActionResult> GetDevice(Guid id)
    {
        if (await ModuleRbacHelper.ResolveScopeFromDatabaseAsync(User, _db, "Attendance", "Read") == "None")
            return Forbid();
        var device = await _service.GetDeviceByIdAsync(id);
        return device == null ? NotFound() : Ok(device);
    }

    [HttpPost("devices")]
    public async Task<IActionResult> CreateDevice([FromBody] CreateBiometricDeviceDto dto)
    {
        if (await ModuleRbacHelper.ResolveScopeFromDatabaseAsync(User, _db, "Attendance", "Create") != "All")
            return Forbid();
        var result = await _service.CreateDeviceAsync(dto);
        return CreatedAtAction(nameof(GetDevice), new { id = result.Id }, result);
    }

    [HttpPut("devices/{id:guid}")]
    public async Task<IActionResult> UpdateDevice(Guid id, [FromBody] UpdateBiometricDeviceDto dto)
    {
        if (await ModuleRbacHelper.ResolveScopeFromDatabaseAsync(User, _db, "Attendance", "Update") != "All")
            return Forbid();
        var result = await _service.UpdateDeviceAsync(id, dto);
        return result == null ? NotFound() : Ok(result);
    }

    [HttpDelete("devices/{id:guid}")]
    public async Task<IActionResult> DeleteDevice(Guid id)
    {
        if (await ModuleRbacHelper.ResolveScopeFromDatabaseAsync(User, _db, "Attendance", "Delete") != "All")
            return Forbid();
        var ok = await _service.DeleteDeviceAsync(id);
        return ok ? NoContent() : NotFound();
    }

    [HttpPost("import")]
    public async Task<IActionResult> ImportPunches([FromBody] ImportPunchesRequest request)
    {
        var canCreate = await ModuleRbacHelper.ResolveScopeFromDatabaseAsync(User, _db, "Attendance", "Create") == "All";
        var canUpdate = await ModuleRbacHelper.ResolveScopeFromDatabaseAsync(User, _db, "Attendance", "Update") == "All";
        if (!canCreate && !canUpdate)
            return Forbid();
        try
        {
            var result = await _service.ImportPunchesAsync(request.DeviceId, request.FileName, request.Rows);
            return Ok(result);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(ex.Message);
        }
    }

    [HttpGet("import-history")]
    public async Task<IActionResult> GetImportHistory([FromQuery] Guid? deviceId = null)
    {
        if (await ModuleRbacHelper.ResolveScopeFromDatabaseAsync(User, _db, "Attendance", "Read") == "None")
            return Forbid();
        return Ok(await _service.GetImportHistoryAsync(deviceId));
    }
}

public class ImportPunchesRequest
{
    public Guid DeviceId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public List<PunchImportRowDto> Rows { get; set; } = new();
}
