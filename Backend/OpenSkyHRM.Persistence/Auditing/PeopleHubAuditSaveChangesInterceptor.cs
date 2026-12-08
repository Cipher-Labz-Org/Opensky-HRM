using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using OpenSkyHRM.Domain;
using OpenSkyHRM.Domain.Common;
using OpenSkyHRM.Domain.Entities;

namespace OpenSkyHRM.Persistence.Auditing;

/// <summary>
/// Writes <see cref="AuditLog"/> rows for create, update, and delete changes across the HRM system
/// (People, Users &amp; Security, Attendance, Leave, Payroll, Tasks, Recruitment, Performance, Organization, and Settings).
/// </summary>
public sealed class PeopleHubAuditSaveChangesInterceptor : SaveChangesInterceptor
{
    public const string PeopleModule = "People";
    public const string SecurityModule = "Users & Security";
    public const string AttendanceModule = "Attendance";
    public const string LeaveModule = "Leave";
    public const string PayrollModule = "Payroll";
    public const string TasksModule = "Tasks & Lifecycle";
    public const string RecruitmentModule = "Recruitment";
    public const string PerformanceModule = "Performance & Learning";
    public const string OrganizationModule = "Organization";
    public const string SettingsModule = "Settings";
    public const string SystemModule = "System";

    private readonly ICurrentAuditUser _currentUser;
    private readonly IBusinessClock _clock;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false,
    };

    /// <summary>
    /// High-volume technical, log, cache, or child-line entities excluded from generic row-by-row auditing.
    /// Note: <see cref="Permission"/> changes are audited as a single consolidated RolePermissions entry in AuthService.
    /// </summary>
    private static readonly HashSet<Type> ExcludedEntityTypes =
    [
        typeof(AuditLog),
        typeof(AiToolAuditLog),
        typeof(AiConversation),
        typeof(AiMessage),
        typeof(AiMessageFeedback),
        typeof(OutboundEmailLog),
        typeof(UserNotification),
        typeof(UserPushToken),
        typeof(AnalyticsSnapshotCache),
        typeof(BiometricRawEvent),
        typeof(BiometricPunchEvent),
        typeof(PayrollBatchAttendanceSnapshot),
        typeof(PayStatementLine),
        typeof(EmployeeApitYearBalance),
        typeof(LeaveMonthlyAccrual),
        typeof(Permission),
    ];

    private static readonly HashSet<string> SensitiveProperties = new(StringComparer.OrdinalIgnoreCase)
    {
        "PasswordHash",
        "Password",
        "SecurityStamp",
        "ApiKey",
        "ApiSecret",
        "SecretKey",
        "PrivateKey",
        "AccessToken",
        "RefreshToken",
        "Token",
    };

    private static readonly HashSet<string> SkipOnUpdateOnly = new(StringComparer.OrdinalIgnoreCase)
    {
        nameof(BaseEntity.UpdatedAt),
        nameof(AuditableEntity.UpdatedBy),
    };

    public PeopleHubAuditSaveChangesInterceptor(ICurrentAuditUser currentUser, IBusinessClock clock)
    {
        _currentUser = currentUser;
        _clock = clock;
    }

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        AppendAuditEntries(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        AppendAuditEntries(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    private void AppendAuditEntries(DbContext? context)
    {
        if (context is not AppDbContext db) return;

        var userId = _currentUser.UserId;
        var userName = _currentUser.UserName;

        // Skip automated startup seeders / background maintenance jobs that have no signed-in user
        // so the human Audit Trail is not flooded with "System" entries.
        if (userId is null && string.IsNullOrWhiteSpace(userName))
            return;

        foreach (var entry in db.ChangeTracker.Entries()
                     .Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
                     .ToList())
        {
            var clrType = entry.Metadata.ClrType;
            if (ExcludedEntityTypes.Contains(clrType))
                continue;

            var audit = BuildLog(entry, userId, userName);
            if (audit is null)
                continue;

            db.AuditLogs.Add(audit);
        }
    }

    private AuditLog? BuildLog(EntityEntry entry, Guid? userId, string? userName)
    {
        var now = _clock.Now;
        var clrType = entry.Metadata.ClrType;
        var entityName = clrType.Name;
        var module = ResolveModule(clrType);
        var idProp = entry.Properties.FirstOrDefault(p => p.Metadata.IsPrimaryKey());
        var entityId = idProp?.CurrentValue ?? idProp?.OriginalValue;
        var entityIdStr = entityId?.ToString() ?? "";

        var subjectEmployeeId = ResolveSubjectEmployeeId(entry.Entity);

        switch (entry.State)
        {
            case EntityState.Added:
                return new AuditLog
                {
                    Module = module,
                    SubjectEmployeeId = subjectEmployeeId,
                    EntityName = entityName,
                    EntityId = entityIdStr,
                    Action = "Create",
                    OldValues = null,
                    NewValues = SerializeScalars(entry, EntityState.Added, forOriginal: false),
                    UserId = userId?.ToString(),
                    UserName = userName,
                    CreatedAt = now,
                    Timestamp = now,
                };

            case EntityState.Deleted:
                return new AuditLog
                {
                    Module = module,
                    SubjectEmployeeId = subjectEmployeeId,
                    EntityName = entityName,
                    EntityId = entityIdStr,
                    Action = "Delete",
                    OldValues = SerializeScalars(entry, EntityState.Deleted, forOriginal: true),
                    NewValues = null,
                    UserId = userId?.ToString(),
                    UserName = userName,
                    CreatedAt = now,
                    Timestamp = now,
                };

            case EntityState.Modified:
                var isSoftDelete = entry.Entity is BaseEntity
                                   && entry.Property(nameof(BaseEntity.IsDeleted)).IsModified
                                   && entry.Property(nameof(BaseEntity.IsDeleted)).CurrentValue is true
                                   && entry.Property(nameof(BaseEntity.IsDeleted)).OriginalValue is false;

                if (isSoftDelete)
                {
                    return new AuditLog
                    {
                        Module = module,
                        SubjectEmployeeId = subjectEmployeeId,
                        EntityName = entityName,
                        EntityId = entityIdStr,
                        Action = "Delete",
                        OldValues = SerializeModifiedBefore(entry),
                        NewValues = SerializeScalars(entry, EntityState.Modified, forOriginal: false, onlyIsDeleted: true),
                        UserId = userId?.ToString(),
                        UserName = userName,
                        CreatedAt = now,
                        Timestamp = now,
                    };
                }

                var (changesOld, changesNew) = SerializeModifiedDiffPair(entry);
                if (string.IsNullOrEmpty(changesNew))
                    return null;

                return new AuditLog
                {
                    Module = module,
                    SubjectEmployeeId = subjectEmployeeId,
                    EntityName = entityName,
                    EntityId = entityIdStr,
                    Action = "Update",
                    OldValues = changesOld,
                    NewValues = changesNew,
                    UserId = userId?.ToString(),
                    UserName = userName,
                    CreatedAt = now,
                    Timestamp = now,
                };

            default:
                return null;
        }
    }

    public static string ResolveModule(Type clrType)
    {
        if (clrType == typeof(Employee)
            || clrType == typeof(EmployeeAttachment)
            || clrType == typeof(EmployeeSupervisor)
            || clrType == typeof(EmergencyContact)
            || clrType == typeof(Dependent)
            || clrType == typeof(Education)
            || clrType == typeof(EmployeeSkill)
            || clrType == typeof(EmployeeLanguage)
            || clrType == typeof(EmployeeBenefit)
            || clrType == typeof(EmployeeDriverLicense)
            || clrType == typeof(Immigration)
            || clrType == typeof(ImmigrationDocument)
            || clrType == typeof(WorkExperience)
            || clrType == typeof(BankAccount)
            || clrType == typeof(EmployeeCompensation)
            || clrType == typeof(SalaryRevision)
            || clrType == typeof(EmployeeCertification)
            || clrType == typeof(TrainingAssignment)
            || clrType == typeof(EmployeeAction)
            || clrType == typeof(EmployeeLifecycleEvent))
            return PeopleModule;

        if (clrType == typeof(User)
            || clrType == typeof(SecurityRole)
            || clrType == typeof(Permission)
            || clrType == typeof(UserRole)
            || clrType == typeof(UserAssignedLocation)
            || clrType == typeof(UserAssignedBusinessUnit)
            || clrType == typeof(UserAssignedGrade)
            || clrType == typeof(UserAssignedJobTitle)
            || clrType == typeof(UserAssignedCompanyProfile))
            return SecurityModule;

        if (clrType == typeof(AttendanceRecord)
            || clrType == typeof(AttendancePlace)
            || clrType == typeof(ShiftPattern)
            || clrType == typeof(RosterTemplate)
            || clrType == typeof(RosterAssignment)
            || clrType == typeof(OvertimeNopayPeriodApproval)
            || clrType == typeof(BiometricDevice)
            || clrType == typeof(PunchImportBatch))
            return AttendanceModule;

        if (clrType == typeof(LeaveType)
            || clrType == typeof(LeavePolicy)
            || clrType == typeof(LeaveRequest)
            || clrType == typeof(LeaveBalance)
            || clrType == typeof(LeaveEntitlementRule)
            || clrType == typeof(Holiday))
            return LeaveModule;

        if (clrType == typeof(CompensationComponent)
            || clrType == typeof(PayrollBatch)
            || clrType == typeof(PayStatement)
            || clrType == typeof(PayrollFormula))
            return PayrollModule;

        if (clrType == typeof(OnboardingTask)
            || clrType == typeof(OnboardingMilestone)
            || clrType == typeof(OffboardingTask)
            || clrType == typeof(OffboardingTaskTemplate)
            || clrType == typeof(EmployeeTaskTemplate)
            || clrType == typeof(EmployeeTaskTemplateItem))
            return TasksModule;

        if (clrType == typeof(Requisition)
            || clrType == typeof(RequisitionSkillTemplate)
            || clrType == typeof(Candidate)
            || clrType == typeof(Interview)
            || clrType == typeof(Offer)
            || clrType == typeof(InterviewScorecard)
            || clrType == typeof(CandidateActivity))
            return RecruitmentModule;

        if (clrType == typeof(Goal)
            || clrType == typeof(ReviewCycle)
            || clrType == typeof(PerformanceReview)
            || clrType == typeof(RatingScale)
            || clrType == typeof(RatingScaleItem)
            || clrType == typeof(CompetencyCategory)
            || clrType == typeof(Competency)
            || clrType == typeof(AppraisalTemplate)
            || clrType == typeof(AppraisalTemplateSection)
            || clrType == typeof(AppraisalTemplateSectionItem)
            || clrType == typeof(AppraisalCycle)
            || clrType == typeof(Appraisal)
            || clrType == typeof(AppraisalReviewer)
            || clrType == typeof(AppraisalResponseItem)
            || clrType == typeof(Course)
            || clrType == typeof(Certification)
            || clrType == typeof(Skill)
            || clrType == typeof(SkillMatrix)
            || clrType == typeof(SuccessionPlan))
            return PerformanceModule;

        if (clrType == typeof(Department)
            || clrType == typeof(BusinessUnit)
            || clrType == typeof(Position)
            || clrType == typeof(Location)
            || clrType == typeof(Grade)
            || clrType == typeof(JobTitle)
            || clrType == typeof(EmploymentStatusType)
            || clrType == typeof(EmployeeStatusType)
            || clrType == typeof(EmployeeAttachmentType))
            return OrganizationModule;

        if (clrType == typeof(SystemSetting)
            || clrType == typeof(ApprovalWorkflow)
            || clrType == typeof(CompanyCalendar)
            || clrType == typeof(DocumentTemplate)
            || clrType == typeof(NotificationConfig)
            || clrType == typeof(IntegrationConfig)
            || clrType == typeof(ReportDefinition)
            || clrType == typeof(ReportSchedule))
            return SettingsModule;

        return SystemModule;
    }

    private static Guid? ResolveSubjectEmployeeId(object entity)
    {
        if (entity is Employee e)
            return e.Id;

        var p = entity.GetType().GetProperty("EmployeeId");
        if (p?.GetValue(entity) is Guid g)
            return g;
        return null;
    }

    private static string? SerializeScalars(EntityEntry entry, EntityState state, bool forOriginal, bool onlyIsDeleted = false)
    {
        var dict = new Dictionary<string, object?>(StringComparer.Ordinal);
        foreach (var prop in entry.Properties)
        {
            if (prop.Metadata.IsPrimaryKey())
                continue;

            if (SensitiveProperties.Contains(prop.Metadata.Name))
                continue;

            if (onlyIsDeleted && !string.Equals(prop.Metadata.Name, nameof(BaseEntity.IsDeleted), StringComparison.Ordinal))
                continue;

            object? val = state switch
            {
                EntityState.Deleted => forOriginal ? prop.OriginalValue : prop.CurrentValue,
                EntityState.Added => prop.CurrentValue,
                EntityState.Modified => prop.CurrentValue,
                _ => prop.CurrentValue,
            };

            dict[prop.Metadata.Name] = NormalizeForJson(val);
        }

        if (dict.Count == 0)
            return null;
        return JsonSerializer.Serialize(dict, JsonOpts);
    }

    private static string? SerializeModifiedBefore(EntityEntry entry)
    {
        var dict = new Dictionary<string, object?>(StringComparer.Ordinal);
        foreach (var prop in entry.Properties.Where(p => p.IsModified))
        {
            if (prop.Metadata.IsPrimaryKey() || SensitiveProperties.Contains(prop.Metadata.Name))
                continue;
            dict[prop.Metadata.Name] = NormalizeForJson(prop.OriginalValue);
        }

        // Preserve identifying context on soft-delete (e.g. username, name, date/punchIn)
        IncludeContextFields(entry, dict, useOriginal: true);

        return dict.Count == 0 ? null : JsonSerializer.Serialize(dict, JsonOpts);
    }

    /// <summary>
    /// Serializes only properties that actually changed, excluding timestamp-only churn and sensitive secrets.
    /// For AttendanceRecord updates, always includes exact Date and PunchIn context so audit readers see the punch time.
    /// </summary>
    private static (string? OldJson, string? NewJson) SerializeModifiedDiffPair(EntityEntry entry)
    {
        var oldDict = new Dictionary<string, object?>(StringComparer.Ordinal);
        var newDict = new Dictionary<string, object?>(StringComparer.Ordinal);
        var isUser = entry.Entity is User;

        foreach (var prop in entry.Properties.Where(p => p.IsModified))
        {
            var name = prop.Metadata.Name;
            if (prop.Metadata.IsPrimaryKey())
                continue;

            if (SkipOnUpdateOnly.Contains(name))
                continue;

            // Skip LastLoginAt-only churn on regular sign-ins
            if (isUser && string.Equals(name, nameof(User.LastLoginAt), StringComparison.Ordinal))
                continue;

            if (Equals(prop.OriginalValue, prop.CurrentValue))
                continue;

            if (SensitiveProperties.Contains(name))
            {
                if (isUser && string.Equals(name, nameof(User.PasswordHash), StringComparison.Ordinal))
                {
                    oldDict["Password"] = "********";
                    newDict["Password"] = "Updated";
                }
                continue;
            }

            oldDict[name] = NormalizeForJson(prop.OriginalValue);
            newDict[name] = NormalizeForJson(prop.CurrentValue);
        }

        if (newDict.Count == 0)
            return (null, null);

        // Include helpful context for AttendanceRecord edits so the exact PunchIn & Date are always visible
        if (entry.Entity is AttendanceRecord ar)
        {
            if (!newDict.ContainsKey(nameof(AttendanceRecord.Date)))
            {
                var origDate = entry.Property(nameof(AttendanceRecord.Date)).OriginalValue;
                oldDict[nameof(AttendanceRecord.Date)] = NormalizeForJson(origDate);
                newDict[nameof(AttendanceRecord.Date)] = NormalizeForJson(ar.Date);
            }
            if (!newDict.ContainsKey(nameof(AttendanceRecord.PunchIn)) && ar.PunchIn.HasValue)
            {
                var origPunchIn = entry.Property(nameof(AttendanceRecord.PunchIn)).OriginalValue;
                oldDict[nameof(AttendanceRecord.PunchIn)] = NormalizeForJson(origPunchIn);
                newDict[nameof(AttendanceRecord.PunchIn)] = NormalizeForJson(ar.PunchIn);
            }
        }

        return (
            oldDict.Count == 0 ? null : JsonSerializer.Serialize(oldDict, JsonOpts),
            JsonSerializer.Serialize(newDict, JsonOpts));
    }

    private static void IncludeContextFields(EntityEntry entry, Dictionary<string, object?> dict, bool useOriginal)
    {
        if (entry.Entity is AttendanceRecord)
        {
            TryAddProp(entry, dict, nameof(AttendanceRecord.Date), useOriginal);
            TryAddProp(entry, dict, nameof(AttendanceRecord.PunchIn), useOriginal);
            TryAddProp(entry, dict, nameof(AttendanceRecord.PunchOut), useOriginal);
        }
        else if (entry.Entity is User)
        {
            TryAddProp(entry, dict, nameof(User.Username), useOriginal);
            TryAddProp(entry, dict, nameof(User.Email), useOriginal);
        }
        else if (entry.Entity is SecurityRole)
        {
            TryAddProp(entry, dict, nameof(SecurityRole.Name), useOriginal);
            TryAddProp(entry, dict, nameof(SecurityRole.Code), useOriginal);
        }
    }

    private static void TryAddProp(EntityEntry entry, Dictionary<string, object?> dict, string propName, bool useOriginal)
    {
        if (dict.ContainsKey(propName)) return;
        var prop = entry.Properties.FirstOrDefault(p => string.Equals(p.Metadata.Name, propName, StringComparison.Ordinal));
        if (prop is null) return;
        dict[propName] = NormalizeForJson(useOriginal ? prop.OriginalValue : prop.CurrentValue);
    }

    /// <summary>
    /// Preserve DateTimeKind.Unspecified (Colombo/office wall clock, e.g. PunchIn/PunchOut) without falsely tagging as UTC.
    /// </summary>
    private static object? NormalizeForJson(object? value)
        => value switch
        {
            DateTime dt => dt.Kind == DateTimeKind.Local
                ? dt.ToUniversalTime()
                : dt,
            _ => value,
        };
}
