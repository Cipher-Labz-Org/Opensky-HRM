using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using OpenSkyHRM.Application.DTOs.Organization;
using OpenSkyHRM.Domain.Entities;
using OpenSkyHRM.Domain.Enums;
using OpenSkyHRM.Persistence;

namespace OpenSkyHRM.Application.Services;

/// <summary>
/// Resolves FK GUIDs, actual acting user name + role, exact punch-in times, and readable before/after rows for the audit trail.
/// </summary>
public static class PeopleAuditTrailEnricher
{
    private static readonly Regex InsertSpaceBeforeCaps = new("(\\B[A-Z])", RegexOptions.Compiled);
    private static readonly TimeZoneInfo OfficeTimeZone = ResolveOfficeTimeZone();

    private static TimeZoneInfo ResolveOfficeTimeZone()
    {
        foreach (var id in new[] { "Asia/Colombo", "Sri Lanka Standard Time" })
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
            catch { /* try next */ }
        }
        return TimeZoneInfo.CreateCustomTimeZone("Asia/Colombo", TimeSpan.FromHours(5.5), "Sri Lanka Standard Time", "Sri Lanka Standard Time");
    }

    private static DateTime ToOfficeWallTime(DateTime dt) =>
        dt.Kind switch
        {
            DateTimeKind.Utc => TimeZoneInfo.ConvertTimeFromUtc(dt, OfficeTimeZone),
            DateTimeKind.Local => TimeZoneInfo.ConvertTimeFromUtc(dt.ToUniversalTime(), OfficeTimeZone),
            _ => dt,
        };

    private static readonly HashSet<string> DateOnlyProperties = new(StringComparer.OrdinalIgnoreCase)
    {
        "Date",
        "DateOfBirth",
        "HireDate",
        "TerminationDate",
        "EffectiveDate",
        "StartDate",
        "EndDate",
        "FromDate",
        "ToDate",
        "DueDate",
        "IssueDate",
        "ExpiryDate",
    };

    private static readonly HashSet<string> ExactTimeProperties = new(StringComparer.OrdinalIgnoreCase)
    {
        "PunchIn",
        "PunchOut",
        "Timestamp",
        "CreatedAt",
        "LastLoginAt",
    };

    public static async Task EnrichAsync(IList<PeopleAuditLogEntryDto> items, AppDbContext db, CancellationToken cancellationToken = default)
    {
        if (items.Count == 0) return;

        var buckets = new Dictionary<string, HashSet<Guid>>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in items)
        {
            CollectGuids(item.OldValues, buckets);
            CollectGuids(item.NewValues, buckets);
        }

        var lookups = await BuildLookupsAsync(db, buckets, cancellationToken);

        // Resolve subject employees
        var subjectIds = items
            .Where(i => i.SubjectEmployeeId.HasValue)
            .Select(i => i.SubjectEmployeeId!.Value)
            .Distinct()
            .ToList();
        Dictionary<Guid, string> empLabels = new();
        if (subjectIds.Count > 0)
        {
            empLabels = await db.Employees.AsNoTracking()
                .Where(e => subjectIds.Contains(e.Id))
                .ToDictionaryAsync(
                    e => e.Id,
                    e => $"{e.EmployeeCode} · {e.FirstName} {e.LastName}".Trim(),
                    cancellationToken);
        }

        // Resolve acting users (By column: role + actual user name)
        var actorUserIds = new HashSet<Guid>();
        var actorUserNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in items)
        {
            if (Guid.TryParse(item.UserId, out var uid))
                actorUserIds.Add(uid);
            else if (!string.IsNullOrWhiteSpace(item.UserName))
                actorUserNames.Add(item.UserName.Trim().ToLowerInvariant());
        }

        var userInfoById = new Dictionary<Guid, (string Name, string? Role, string Display, string Username, Guid? EmployeeId, bool IsAdmin)>();
        var userInfoByUsername = new Dictionary<string, (string Name, string? Role, string Display, string Username, Guid? EmployeeId, bool IsAdmin)>(StringComparer.OrdinalIgnoreCase);

        if (actorUserIds.Count > 0 || actorUserNames.Count > 0)
        {
            var users = await db.Users.AsNoTracking()
                .Include(u => u.Employee)
                .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
                .Where(u => actorUserIds.Contains(u.Id)
                            || (actorUserNames.Count > 0 && actorUserNames.Contains(u.Username.ToLower())))
                .ToListAsync(cancellationToken);

            foreach (var u in users)
            {
                var employeeFullName = u.Employee != null
                    ? $"{u.Employee.FirstName} {u.Employee.LastName}".Trim()
                    : null;
                var actualName = !string.IsNullOrWhiteSpace(employeeFullName)
                    ? employeeFullName
                    : u.Username;

                var roleNames = u.UserRoles
                    .Where(ur => !ur.IsDeleted && ur.Role != null && !ur.Role.IsDeleted)
                    .Select(ur => ur.Role!.Name)
                    .Where(n => !string.IsNullOrWhiteSpace(n))
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList();
                var roleDisplay = roleNames.Count > 0 ? string.Join(", ", roleNames) : null;
                var isAdmin = u.UserRoles.Any(ur =>
                    !ur.IsDeleted && ur.Role != null && !ur.Role.IsDeleted &&
                    string.Equals(ur.Role.Code, "ADMIN", StringComparison.OrdinalIgnoreCase));

                var display = !string.IsNullOrWhiteSpace(roleDisplay)
                    ? $"{roleDisplay} · {actualName}"
                    : actualName;

                var tuple = (actualName, roleDisplay, display, u.Username, u.EmployeeId, isAdmin);
                userInfoById[u.Id] = tuple;
                if (!string.IsNullOrWhiteSpace(u.Username))
                    userInfoByUsername[u.Username] = tuple;
            }
        }

        foreach (var item in items)
        {
            if (item.SubjectEmployeeId.HasValue && empLabels.TryGetValue(item.SubjectEmployeeId.Value, out var label))
                item.SubjectEmployeeLabel = label;

            Guid? actorEmployeeId = null;
            bool actorIsAdmin = false;

            if (Guid.TryParse(item.UserId, out var uid) && userInfoById.TryGetValue(uid, out var infoById))
            {
                item.PerformedByName = infoById.Name;
                item.PerformedByRole = infoById.Role;
                item.PerformedByDisplay = infoById.Display;
                actorEmployeeId = infoById.EmployeeId;
                actorIsAdmin = infoById.IsAdmin;
            }
            else if (!string.IsNullOrWhiteSpace(item.UserName) && userInfoByUsername.TryGetValue(item.UserName.Trim(), out var infoByName))
            {
                item.PerformedByName = infoByName.Name;
                item.PerformedByRole = infoByName.Role;
                item.PerformedByDisplay = infoByName.Display;
                actorEmployeeId = infoByName.EmployeeId;
                actorIsAdmin = infoByName.IsAdmin;
            }
            else if (!string.IsNullOrWhiteSpace(item.UserName))
            {
                item.PerformedByName = item.UserName;
                item.PerformedByDisplay = item.UserName;
            }
            else
            {
                item.PerformedByName = "System";
                item.PerformedByDisplay = "System";
            }

            item.Changes = BuildChangeRows(item.EntityName, item.Action, item.OldValues, item.NewValues, lookups);
            item.PunchInTime = ExtractPunchInTime(item.EntityName, item.OldValues, item.NewValues);

            // Distinguish normal employee self-punch (Punch In / Punch Out) from manual admin attendance edits
            if (string.Equals(item.EntityName, nameof(AttendanceRecord), StringComparison.OrdinalIgnoreCase)
                && !item.Action.Equals("Delete", StringComparison.OrdinalIgnoreCase)
                && actorEmployeeId.HasValue
                && item.SubjectEmployeeId.HasValue
                && actorEmployeeId.Value == item.SubjectEmployeeId.Value
                && !actorIsAdmin)
            {
                item.Action = "Self Punch";
                var punchOutRow = item.Changes?.FirstOrDefault(c => c.Field.Equals("Punch Out", StringComparison.OrdinalIgnoreCase));
                var workedRow = item.Changes?.FirstOrDefault(c => c.Field.Equals("Worked Hours", StringComparison.OrdinalIgnoreCase));
                item.Changes = item.Changes?
                    .Where(c => !c.Field.Equals("Latitude", StringComparison.OrdinalIgnoreCase)
                                && !c.Field.Equals("Longitude", StringComparison.OrdinalIgnoreCase))
                    .ToList();

                if (punchOutRow != null && !string.IsNullOrWhiteSpace(punchOutRow.Current) && punchOutRow.Current != "—")
                {
                    var hoursPart = workedRow != null && !string.IsNullOrWhiteSpace(workedRow.Current) && workedRow.Current != "—"
                        ? $" ({workedRow.Current} hrs)"
                        : string.Empty;
                    item.Summary = $"Punched Out at {punchOutRow.Current}{hoursPart}";
                }
                else
                {
                    item.Summary = "Punched In (self punch)";
                }
            }
            else
            {
                item.Summary = BuildSummary(item);
            }
        }
    }

    private static string? ExtractPunchInTime(string entityName, string? oldJson, string? newJson)
    {
        if (!string.Equals(entityName, nameof(AttendanceRecord), StringComparison.OrdinalIgnoreCase))
            return null;

        var newO = ParseJsonObject(newJson);
        if (newO != null && newO.TryGetValue(nameof(AttendanceRecord.PunchIn), out var newNode) && newNode != null)
        {
            var formatted = FormatValue(entityName, nameof(AttendanceRecord.PunchIn), newNode, new());
            if (!string.IsNullOrWhiteSpace(formatted) && formatted != "—")
                return formatted;
        }

        var oldO = ParseJsonObject(oldJson);
        if (oldO != null && oldO.TryGetValue(nameof(AttendanceRecord.PunchIn), out var oldNode) && oldNode != null)
        {
            var formatted = FormatValue(entityName, nameof(AttendanceRecord.PunchIn), oldNode, new());
            if (!string.IsNullOrWhiteSpace(formatted) && formatted != "—")
                return formatted;
        }

        return null;
    }

    private static string BuildSummary(PeopleAuditLogEntryDto item)
    {
        var friendlyEntity = FriendlyFieldName(item.EntityName);
        var changes = item.Changes;

        if (string.Equals(item.EntityName, "RolePermissions", StringComparison.OrdinalIgnoreCase))
        {
            var roleRow = changes?.FirstOrDefault(c => c.Field.Equals("Role Name", StringComparison.OrdinalIgnoreCase));
            var addedRow = changes?.FirstOrDefault(c => c.Field.Equals("Added Permissions", StringComparison.OrdinalIgnoreCase));
            var removedRow = changes?.FirstOrDefault(c => c.Field.Equals("Removed Permissions", StringComparison.OrdinalIgnoreCase));
            var roleLabel = roleRow?.Current ?? roleRow?.Previous ?? "Role";
            var parts = new List<string>();
            if (addedRow != null && !string.IsNullOrWhiteSpace(addedRow.Current) && addedRow.Current != "None" && addedRow.Current != "—")
                parts.Add($"Added: {Truncate(addedRow.Current, 80)}");
            if (removedRow != null && !string.IsNullOrWhiteSpace(removedRow.Previous) && removedRow.Previous != "None" && removedRow.Previous != "—")
                parts.Add($"Removed: {Truncate(removedRow.Previous, 80)}");
            return parts.Count > 0
                ? $"Edited permissions for {roleLabel} ({string.Join(" | ", parts)})"
                : $"Edited permissions for {roleLabel}";
        }

        if (item.Action.Equals("Update", StringComparison.OrdinalIgnoreCase))
        {
            if (changes is null || changes.Count == 0)
                return $"Updated {friendlyEntity}";

            var preview = changes
                .Take(3)
                .Select(FormatChangePhrase)
                .ToList();
            var suffix = changes.Count > 3 ? $" (+{changes.Count - 3} more)" : string.Empty;
            return $"{string.Join(" · ", preview)}{suffix}";
        }

        if (item.Action.Equals("Create", StringComparison.OrdinalIgnoreCase))
        {
            var highlight = PickHighlightLabel(changes, useCurrent: true);
            return string.IsNullOrWhiteSpace(highlight)
                ? $"Created {friendlyEntity}"
                : $"Created {friendlyEntity} ({highlight})";
        }

        if (item.Action.Equals("Delete", StringComparison.OrdinalIgnoreCase))
        {
            var highlight = PickHighlightLabel(changes, useCurrent: false);
            return string.IsNullOrWhiteSpace(highlight)
                ? $"Deleted {friendlyEntity}"
                : $"Deleted {friendlyEntity} ({highlight})";
        }

        return $"{item.Action} {friendlyEntity}";
    }

    private static string FormatChangePhrase(PeopleAuditChangeRowDto c)
    {
        var prev = string.IsNullOrWhiteSpace(c.Previous) ? "—" : c.Previous.Trim();
        var curr = string.IsNullOrWhiteSpace(c.Current) ? "—" : c.Current.Trim();
        if (prev == "—" && curr != "—")
            return $"{c.Field} set to {Truncate(curr, 50)}";
        if (curr == "—" && prev != "—")
            return $"{c.Field} cleared (was {Truncate(prev, 50)})";
        return $"{c.Field}: {Truncate(prev, 40)} → {Truncate(curr, 40)}";
    }

    private static string? PickHighlightLabel(IReadOnlyList<PeopleAuditChangeRowDto>? changes, bool useCurrent)
    {
        if (changes is null || changes.Count == 0) return null;
        string[] preferred = ["Username", "Name", "Title", "Role", "User", "Code", "Employee Code", "Status", "Date", "Punch In"];
        foreach (var field in preferred)
        {
            var row = changes.FirstOrDefault(c => c.Field.Equals(field, StringComparison.OrdinalIgnoreCase));
            var val = useCurrent ? row?.Current : row?.Previous;
            if (!string.IsNullOrWhiteSpace(val) && val != "—")
                return $"{row!.Field}: {Truncate(val, 45)}";
        }
        return null;
    }

    private static string Truncate(string s, int max) =>
        s.Length <= max ? s : s[..(max - 1)] + "…";

    private static void CollectGuids(string? json, IDictionary<string, HashSet<Guid>> buckets)
    {
        var obj = ParseJsonObject(json);
        if (obj is null) return;

        foreach (var (key, node) in obj)
        {
            if (!TryGetGuid(node, out var g)) continue;
            if (!IsKnownFkProperty(key)) continue;
            if (!buckets.ContainsKey(key))
                buckets[key] = new HashSet<Guid>();
            buckets[key].Add(g);
        }
    }

    private static bool IsKnownFkProperty(string key) =>
        string.Equals(key, nameof(Employee.DepartmentId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(Employee.BusinessUnitId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(Employee.PositionId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(Employee.LocationId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(Employee.GradeId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(Employee.JobTitleId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(Employee.ManagerId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(Employee.ShiftPatternId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(EmployeeSupervisor.EmployeeId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(EmployeeSupervisor.SupervisorId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(EmergencyContact.EmployeeId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(Dependent.EmployeeId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(Education.EmployeeId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(EmployeeCompensation.EmployeeId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(EmployeeCompensation.ComponentId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(EmployeeCompensation.BatchId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, "EmployeeId", StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(UserRole.RoleId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(UserRole.UserId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(LeaveRequest.LeaveTypeId), StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, nameof(AttendanceRecord.AttendancePlaceId), StringComparison.OrdinalIgnoreCase);

    private static async Task<Dictionary<string, Dictionary<Guid, string>>> BuildLookupsAsync(
        AppDbContext db,
        Dictionary<string, HashSet<Guid>> buckets,
        CancellationToken cancellationToken)
    {
        var lookups = new Dictionary<string, Dictionary<Guid, string>>(StringComparer.OrdinalIgnoreCase);

        async Task LoadAsync(string prop, Func<Task<Dictionary<Guid, string>>> loader)
        {
            if (!buckets.TryGetValue(prop, out var ids) || ids.Count == 0) return;
            lookups[prop] = await loader();
        }

        await LoadAsync(nameof(Employee.DepartmentId), async () =>
            await db.Departments.AsNoTracking().Where(d => buckets[nameof(Employee.DepartmentId)].Contains(d.Id))
                .ToDictionaryAsync(d => d.Id, d => d.Name, cancellationToken));

        await LoadAsync(nameof(Employee.BusinessUnitId), async () =>
            await db.BusinessUnits.AsNoTracking().Where(b => buckets[nameof(Employee.BusinessUnitId)].Contains(b.Id))
                .ToDictionaryAsync(b => b.Id, b => b.Name, cancellationToken));

        await LoadAsync(nameof(Employee.PositionId), async () =>
            await db.Positions.AsNoTracking().Where(p => buckets[nameof(Employee.PositionId)].Contains(p.Id))
                .ToDictionaryAsync(p => p.Id, p => string.IsNullOrEmpty(p.Code) ? p.Title : $"{p.Title} ({p.Code})", cancellationToken));

        await LoadAsync(nameof(Employee.LocationId), async () =>
            await db.Locations.AsNoTracking().Where(l => buckets[nameof(Employee.LocationId)].Contains(l.Id))
                .ToDictionaryAsync(l => l.Id, l => l.Name, cancellationToken));

        await LoadAsync(nameof(Employee.GradeId), async () =>
            await db.Grades.AsNoTracking().Where(g => buckets[nameof(Employee.GradeId)].Contains(g.Id))
                .ToDictionaryAsync(g => g.Id, g => g.Name, cancellationToken));

        await LoadAsync(nameof(Employee.JobTitleId), async () =>
            await db.JobTitles.AsNoTracking().Where(j => buckets[nameof(Employee.JobTitleId)].Contains(j.Id))
                .ToDictionaryAsync(j => j.Id, j => string.IsNullOrEmpty(j.Code) ? j.Title : $"{j.Title} ({j.Code})", cancellationToken));

        await LoadAsync(nameof(Employee.ShiftPatternId), async () =>
            await db.ShiftPatterns.AsNoTracking().Where(s => buckets[nameof(Employee.ShiftPatternId)].Contains(s.Id))
                .ToDictionaryAsync(s => s.Id, s => string.IsNullOrEmpty(s.Code) ? s.Name : $"{s.Name} ({s.Code})", cancellationToken));

        await LoadAsync(nameof(EmployeeCompensation.ComponentId), async () =>
            await db.CompensationComponents.AsNoTracking()
                .Where(c => buckets[nameof(EmployeeCompensation.ComponentId)].Contains(c.Id))
                .ToDictionaryAsync(c => c.Id, c => string.IsNullOrEmpty(c.Code) ? c.Name : $"{c.Name} ({c.Code})", cancellationToken));

        await LoadAsync(nameof(UserRole.RoleId), async () =>
            await db.SecurityRoles.AsNoTracking()
                .Where(r => buckets[nameof(UserRole.RoleId)].Contains(r.Id))
                .ToDictionaryAsync(r => r.Id, r => $"{r.Name} ({r.Code})", cancellationToken));

        await LoadAsync(nameof(UserRole.UserId), async () =>
        {
            var users = await db.Users.AsNoTracking()
                .Include(u => u.Employee)
                .Where(u => buckets[nameof(UserRole.UserId)].Contains(u.Id))
                .ToListAsync(cancellationToken);
            return users.ToDictionary(
                u => u.Id,
                u => u.Employee != null
                    ? $"{u.Employee.FirstName} {u.Employee.LastName} (@{u.Username})".Trim()
                    : u.Username);
        });

        await LoadAsync(nameof(LeaveRequest.LeaveTypeId), async () =>
            await db.LeaveTypes.AsNoTracking()
                .Where(lt => buckets[nameof(LeaveRequest.LeaveTypeId)].Contains(lt.Id))
                .ToDictionaryAsync(lt => lt.Id, lt => lt.Name, cancellationToken));

        await LoadAsync(nameof(AttendanceRecord.AttendancePlaceId), async () =>
            await db.AttendancePlaces.AsNoTracking()
                .Where(ap => buckets[nameof(AttendanceRecord.AttendancePlaceId)].Contains(ap.Id))
                .ToDictionaryAsync(ap => ap.Id, ap => ap.Name, cancellationToken));

        // Employee-scoped IDs share the same display map
        var employeeIdBuckets = new HashSet<Guid>();
        foreach (var key in new[]
                 {
                     nameof(Employee.ManagerId),
                     nameof(EmployeeSupervisor.EmployeeId),
                     nameof(EmployeeSupervisor.SupervisorId),
                     nameof(EmergencyContact.EmployeeId),
                     nameof(Dependent.EmployeeId),
                     nameof(Education.EmployeeId),
                     nameof(EmployeeCompensation.EmployeeId),
                     "EmployeeId",
                 })
        {
            if (buckets.TryGetValue(key, out var set))
                employeeIdBuckets.UnionWith(set);
        }

        Dictionary<Guid, string>? employeeMap = null;
        if (employeeIdBuckets.Count > 0)
        {
            employeeMap = await db.Employees.AsNoTracking()
                .Where(e => employeeIdBuckets.Contains(e.Id))
                .ToDictionaryAsync(e => e.Id, e => $"{e.EmployeeCode} · {e.FirstName} {e.LastName}".Trim(), cancellationToken);
        }

        void AssignEmployeeScoped(string prop)
        {
            if (employeeMap is null || !buckets.ContainsKey(prop)) return;
            lookups[prop] = employeeMap;
        }

        AssignEmployeeScoped(nameof(Employee.ManagerId));
        AssignEmployeeScoped(nameof(EmployeeSupervisor.EmployeeId));
        AssignEmployeeScoped(nameof(EmployeeSupervisor.SupervisorId));
        AssignEmployeeScoped(nameof(EmergencyContact.EmployeeId));
        AssignEmployeeScoped(nameof(Dependent.EmployeeId));
        AssignEmployeeScoped(nameof(Education.EmployeeId));
        AssignEmployeeScoped(nameof(EmployeeCompensation.EmployeeId));
        AssignEmployeeScoped("EmployeeId");

        if (buckets.TryGetValue(nameof(EmployeeCompensation.BatchId), out var batchIds) && batchIds.Count > 0)
        {
            lookups[nameof(EmployeeCompensation.BatchId)] = await db.PayrollBatches.AsNoTracking()
                .Where(b => batchIds.Contains(b.Id))
                .ToDictionaryAsync(b => b.Id, b => $"{b.BatchCode} ({b.Year:0000}-{b.Month:00})", cancellationToken);
        }

        return lookups;
    }

    private static List<PeopleAuditChangeRowDto> BuildChangeRows(
        string entityName,
        string action,
        string? oldJson,
        string? newJson,
        Dictionary<string, Dictionary<Guid, string>> lookups)
    {
        var oldO = ParseJsonObject(oldJson);
        var newO = ParseJsonObject(newJson);
        var keys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (oldO is not null)
            foreach (var k in oldO.Keys) keys.Add(k);
        if (newO is not null)
            foreach (var k in newO.Keys) keys.Add(k);

        var rows = new List<PeopleAuditChangeRowDto>();
        foreach (var key in keys.OrderBy(k => FriendlyFieldName(k), StringComparer.OrdinalIgnoreCase))
        {
            if (string.Equals(key, "CreatedAt", StringComparison.OrdinalIgnoreCase)
                || string.Equals(key, "UpdatedAt", StringComparison.OrdinalIgnoreCase)
                || string.Equals(key, "CreatedBy", StringComparison.OrdinalIgnoreCase)
                || string.Equals(key, "UpdatedBy", StringComparison.OrdinalIgnoreCase)
                || string.Equals(key, "IsDeleted", StringComparison.OrdinalIgnoreCase) && !action.Equals("Delete", StringComparison.OrdinalIgnoreCase))
                continue;

            JsonNode? oldN = null;
            JsonNode? newN = null;
            oldO?.TryGetValue(key, out oldN);
            newO?.TryGetValue(key, out newN);
            var prev = FormatValue(entityName, key, oldN, lookups);
            var curr = FormatValue(entityName, key, newN, lookups);

            // Keep RolePermissions context rows; for all other updates only show fields that actually changed
            var keepContextRow =
                string.Equals(entityName, "RolePermissions", StringComparison.OrdinalIgnoreCase);

            if (action.Equals("Update", StringComparison.OrdinalIgnoreCase) && prev == curr && !keepContextRow)
                continue;

            rows.Add(new PeopleAuditChangeRowDto
            {
                Field = FriendlyFieldName(key),
                Previous = prev,
                Current = curr,
            });
        }

        return rows;
    }

    private static Dictionary<string, JsonNode?>? ParseJsonObject(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            var node = JsonNode.Parse(json) as JsonObject;
            if (node is null) return null;
            return node.ToDictionary(p => p.Key, p => p.Value, StringComparer.OrdinalIgnoreCase);
        }
        catch
        {
            return null;
        }
    }

    private static bool TryGetGuid(JsonNode? node, out Guid g)
    {
        g = default;
        if (node is null) return false;
        if (node is JsonValue jv)
        {
            if (jv.TryGetValue<Guid>(out g)) return true;
            if (jv.TryGetValue<string>(out var s) && Guid.TryParse(s, out g)) return true;
        }

        return false;
    }

    private static string FormatValue(
        string entityName,
        string propName,
        JsonNode? node,
        Dictionary<string, Dictionary<Guid, string>> lookups)
    {
        if (node is null) return "—";

        if (TryGetGuid(node, out var g))
        {
            if (lookups.TryGetValue(propName, out var map) && map.TryGetValue(g, out var label))
                return label;
            return g.ToString();
        }

        if (node is JsonValue jv)
        {
            if (jv.TryGetValue<bool>(out var b)) return b ? "Yes" : "No";

            if (jv.TryGetValue<decimal>(out var dec)) return dec.ToString(CultureInfo.InvariantCulture);

            if (jv.TryGetValue<double>(out var dbl)) return dbl.ToString(CultureInfo.InvariantCulture);

            if (jv.TryGetValue<int>(out var i))
            {
                if (string.Equals(propName, nameof(SalaryRevision.Status), StringComparison.OrdinalIgnoreCase)
                    && string.Equals(entityName, nameof(SalaryRevision), StringComparison.OrdinalIgnoreCase)
                    && Enum.IsDefined(typeof(ApprovalStatus), i))
                    return ((ApprovalStatus)i).ToString();

                if (string.Equals(propName, nameof(Employee.Gender), StringComparison.OrdinalIgnoreCase)
                    && string.Equals(entityName, nameof(Employee), StringComparison.OrdinalIgnoreCase)
                    && Enum.IsDefined(typeof(Gender), i))
                    return ((Gender)i).ToString();
            }

            if (jv.TryGetValue<DateTime>(out var dt))
                return FormatDateTimeValue(propName, dt);

            if (jv.TryGetValue<string>(out var str))
            {
                if (string.IsNullOrWhiteSpace(str)) return "—";
                if (DateTime.TryParse(str, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var parsedDt)
                    && str.Contains('T'))
                {
                    return FormatDateTimeValue(propName, parsedDt);
                }
                return str.Trim();
            }
        }

        var raw = node.ToString();
        if (string.IsNullOrWhiteSpace(raw)) return "—";
        return raw.Trim().Trim('"');
    }

    private static string FormatDateTimeValue(string propName, DateTime dt)
    {
        var office = ToOfficeWallTime(dt);
        if (DateOnlyProperties.Contains(propName) && office.TimeOfDay == TimeSpan.Zero)
            return office.ToString("MMM d, yyyy", CultureInfo.InvariantCulture);

        var includeSeconds = ExactTimeProperties.Contains(propName) || office.Second != 0;
        var fmt = includeSeconds ? "MMM d, yyyy, hh:mm:ss tt" : "MMM d, yyyy, hh:mm tt";
        return office.ToString(fmt, CultureInfo.InvariantCulture);
    }

    private static string FriendlyFieldName(string propertyName)
    {
        var spaced = InsertSpaceBeforeCaps.Replace(propertyName, " $1").Trim();
        if (spaced.EndsWith(" Id", StringComparison.Ordinal))
            spaced = spaced[..^3].Trim();
        return spaced;
    }
}
