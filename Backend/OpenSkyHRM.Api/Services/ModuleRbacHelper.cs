using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using OpenSkyHRM.Application.Common;
using OpenSkyHRM.Persistence;

namespace OpenSkyHRM.Api.Services;

/// <summary>
/// Resolves Own / Team / All employee access from role permissions for any RBAC module.
/// Team = full reporting subtree (<see cref="ReportingChain"/>), consistent with People Hub.
/// </summary>
public static class ModuleRbacHelper
{
    public static string ResolveScope(ClaimsPrincipal user, string module, string action = "Read")
    {
        if (UserHasRole(user, "ADMIN"))
            return "All";

        var scopes = user.FindAll("permission")
            .Select(c => c.Value)
            .Select(p => ApprovalsAccessHelper.TryParseModuleActionScope(p, module, action))
            .Where(s => s != null)
            .Select(s => s!)
            .ToList();

        return HighestScope(scopes);
    }

    /// <summary>
    /// Resolves the highest scope (<c>All</c> / <c>Team</c> / <c>Own</c> / <c>None</c>) from the user's
    /// live roles and permissions in the database so role edits take effect immediately without waiting
    /// for existing JWTs to expire. Falls back to JWT claims only when no DB roles are resolved.
    /// </summary>
    public static async Task<string> ResolveScopeFromDatabaseAsync(
        ClaimsPrincipal user,
        AppDbContext db,
        string module,
        string action = "Read")
    {
        if (UserHasRole(user, "ADMIN"))
            return "All";

        var roleIds = new HashSet<Guid>();

        var userIdStr = user.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? user.FindFirstValue(JwtRegisteredClaimNames.Sub)
            ?? user.FindFirstValue("sub");
        if (Guid.TryParse(userIdStr, out var userId))
        {
            var assigned = await db.UserRoles.AsNoTracking()
                .Where(ur => ur.UserId == userId && !ur.IsDeleted)
                .Select(ur => ur.RoleId)
                .ToListAsync();
            foreach (var id in assigned)
                roleIds.Add(id);
        }

        if (roleIds.Count == 0)
        {
            var roleCodes = user.FindAll(ClaimTypes.Role)
                .Concat(user.FindAll("role"))
                .Select(c => c.Value.Trim())
                .Where(v => !string.IsNullOrEmpty(v))
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            if (roleCodes.Count > 0)
            {
                var roles = await db.SecurityRoles.AsNoTracking()
                    .Where(r => !r.IsDeleted)
                    .Select(r => new { r.Id, r.Code, r.Name })
                    .ToListAsync();
                foreach (var role in roles)
                {
                    if (roleCodes.Contains(role.Code) || roleCodes.Contains(role.Name))
                        roleIds.Add(role.Id);
                }
            }
        }

        if (roleIds.Count == 0)
            return ResolveScope(user, module, action);

        var codes = await db.SecurityRoles.AsNoTracking()
            .Where(r => !r.IsDeleted && roleIds.Contains(r.Id))
            .Select(r => r.Code)
            .ToListAsync();
        if (codes.Any(c => c.Equals("ADMIN", StringComparison.OrdinalIgnoreCase)
            || c.Equals("Admin", StringComparison.OrdinalIgnoreCase)))
            return "All";

        var dbScopes = await db.Permissions.AsNoTracking()
            .Where(p => !p.IsDeleted && roleIds.Contains(p.RoleId))
            .Select(p => new { p.Module, p.Action, p.Scope })
            .ToListAsync();

        var matched = dbScopes
            .Where(p => p.Module.Equals(module, StringComparison.OrdinalIgnoreCase)
                && p.Action.Equals(action, StringComparison.OrdinalIgnoreCase))
            .Select(p => string.IsNullOrWhiteSpace(p.Scope) ? "All" : p.Scope);

        return HighestScope(matched);
    }

    private static string HighestScope(IEnumerable<string> scopes)
    {
        var list = scopes.ToList();
        if (list.Any(s => s.Equals("All", StringComparison.OrdinalIgnoreCase)))
            return "All";
        if (list.Any(s => s.Equals("Team", StringComparison.OrdinalIgnoreCase)))
            return "Team";
        if (list.Any(s => s.Equals("Own", StringComparison.OrdinalIgnoreCase)))
            return "Own";
        return "None";
    }

    public static async Task<IReadOnlyList<Guid>?> GetAllowedEmployeeIdsAsync(
        ClaimsPrincipal user,
        AppDbContext db,
        string module,
        string action = "Read",
        bool excludeSelfFromTeam = false,
        bool ensureOwnForLinkedAccount = true)
    {
        if (UserHasRole(user, "ADMIN"))
        {
            var adminDim = await PeopleAccessHelper.GetDimensionFilteredEmployeeIdsAsync(user, db);
            return PeopleAccessHelper.IntersectEmployeeScopes(null, adminDim);
        }

        var scope = await ResolveScopeFromDatabaseAsync(user, db, module, action);
        if (scope == "None")
            return Array.Empty<Guid>();

        var rbacIds = await ResolveEmployeeIdsForScopeAsync(user, db, scope, excludeSelfFromTeam);
        var dimensionIds = await PeopleAccessHelper.GetDimensionFilteredEmployeeIdsAsync(user, db);
        var allowed = PeopleAccessHelper.IntersectEmployeeScopes(rbacIds, dimensionIds);

        if (ensureOwnForLinkedAccount
            && (string.Equals(action, "Read", StringComparison.OrdinalIgnoreCase)
                || string.Equals(action, "Update", StringComparison.OrdinalIgnoreCase)
                || string.Equals(action, "Create", StringComparison.OrdinalIgnoreCase)))
        {
            var ownId = await PeopleAccessHelper.ResolveOwnEmployeeIdAsync(user, db);
            if (ownId.HasValue && allowed != null && !allowed.Contains(ownId.Value))
            {
                var withOwn = allowed.ToList();
                withOwn.Add(ownId.Value);
                return withOwn;
            }
        }

        return allowed;
    }

    public static async Task<bool> CanAccessEmployeeAsync(
        ClaimsPrincipal user,
        AppDbContext db,
        Guid employeeId,
        string module,
        string action = "Read")
    {
        var allowedIds = await GetAllowedEmployeeIdsAsync(user, db, module, action);
        if (allowedIds == null)
            return true;
        return allowedIds.Contains(employeeId);
    }

    /// <summary>True when any listed module grants access to the employee for the action.</summary>
    public static async Task<bool> CanAccessEmployeeViaAnyModuleAsync(
        ClaimsPrincipal user,
        AppDbContext db,
        Guid employeeId,
        string action,
        params string[] modules)
    {
        var ownId = await PeopleAccessHelper.ResolveOwnEmployeeIdAsync(user, db);
        if (ownId == employeeId
            && string.Equals(action, "Read", StringComparison.OrdinalIgnoreCase))
            return true;

        foreach (var module in modules)
        {
            if (await CanAccessEmployeeAsync(user, db, employeeId, module, action))
                return true;
        }

        return false;
    }

    internal static async Task<IReadOnlyList<Guid>?> ResolveEmployeeIdsForScopeAsync(
        ClaimsPrincipal user,
        AppDbContext db,
        string scope,
        bool excludeSelfFromTeam)
    {
        if (scope == "All")
            return null;

        var currentId = await PeopleAccessHelper.ResolveOwnEmployeeIdAsync(user, db);
        if (!currentId.HasValue)
            return Array.Empty<Guid>();

        if (scope == "Own")
            return new[] { currentId.Value };

        if (scope == "Team")
        {
            var graph = await ReportingChain.LoadAsync(db);
            var teamIds = ReportingChain.GetDescendantIds(graph, currentId.Value);
            if (excludeSelfFromTeam)
                teamIds.Remove(currentId.Value);
            else
                teamIds.Add(currentId.Value);
            return teamIds.ToList();
        }

        return Array.Empty<Guid>();
    }

    private static bool UserHasRole(ClaimsPrincipal user, string roleCode)
    {
        if (user.IsInRole(roleCode)) return true;
        foreach (var c in user.FindAll(ClaimTypes.Role))
            if (string.Equals(c.Value, roleCode, StringComparison.OrdinalIgnoreCase)) return true;
        foreach (var c in user.FindAll("role"))
            if (string.Equals(c.Value, roleCode, StringComparison.OrdinalIgnoreCase)) return true;
        if (string.Equals(roleCode, "ADMIN", StringComparison.OrdinalIgnoreCase))
        {
            foreach (var c in user.FindAll(ClaimTypes.Role).Concat(user.FindAll("role")))
                if (string.Equals(c.Value, "Admin", StringComparison.OrdinalIgnoreCase)) return true;
        }

        return false;
    }
}
