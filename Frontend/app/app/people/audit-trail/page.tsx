"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useState } from "react";
import { AppTopbar } from "@/components/navigation/AppTopbar";
import { InlinePageAlert } from "@/components/ui";
import { useAuth } from "@/contexts/auth-context";
import { apiFetch } from "@/lib/api";
import { formatDateTimeWithSeconds } from "@/lib/date-utils";
import { downloadAuditTrailPdf, printAuditTrail } from "@/lib/audit-trail-pdf";
import { ROUTES } from "@/config/routes";
import { sanitizeSearchInput } from "@/lib/input-validation";
import { useApplyFilter } from "@/lib/use-apply-filter";

interface AuditChangeRow {
  field: string;
  previous: string | null;
  current: string | null;
}

interface PeopleAuditEntry {
  id: string;
  module: string;
  entityName: string;
  entityId: string;
  action: string;
  subjectEmployeeId: string | null;
  subjectEmployeeLabel: string | null;
  userId: string | null;
  userName: string | null;
  performedByName: string | null;
  performedByRole: string | null;
  performedByDisplay: string | null;
  punchInTime: string | null;
  summary: string | null;
  timestamp: string;
  changes?: AuditChangeRow[] | null;
}

interface PagedAudit {
  items: PeopleAuditEntry[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasNextPage?: boolean;
  hasPreviousPage?: boolean;
}

const QUICK_MODULE_TABS = [
  { value: "All", label: "All Activity" },
  { value: "Users & Security", label: "Users & Permissions" },
  { value: "Attendance", label: "Attendance & Punches" },
  { value: "People", label: "Employees" },
  { value: "Leave", label: "Leave" },
  { value: "Payroll", label: "Payroll" },
  { value: "Tasks & Lifecycle", label: "Tasks" },
  { value: "Organization", label: "Organization" },
  { value: "Settings", label: "Settings" },
];

const ACTION_OPTIONS = ["All", "Create", "Update", "Delete"];

const ENTITY_LABELS: Record<string, string> = {
  Employee: "Employee Profile",
  AttendanceRecord: "Attendance Punch",
  User: "User Login",
  UserRole: "User Role Assignment",
  SecurityRole: "Security Role",
  RolePermissions: "Role Permissions",
  UserAssignedLocation: "User Location Permission",
  UserAssignedBusinessUnit: "User Business Unit Permission",
  UserAssignedGrade: "User Grade Permission",
  UserAssignedJobTitle: "User Job Title Permission",
  UserAssignedCompanyProfile: "User Company Permission",
  LeaveRequest: "Leave Request",
  LeaveBalance: "Leave Balance",
  EmployeeCompensation: "Employee Compensation",
  SalaryRevision: "Salary Revision",
  PayrollBatch: "Payroll Batch",
  OnboardingTask: "Onboarding Task",
  OffboardingTask: "Offboarding Task",
  EmployeeAction: "Employee Action",
  EmployeeAttachment: "Employee Document",
  BankAccount: "Bank Account",
  EmergencyContact: "Emergency Contact",
  Dependent: "Dependent",
  ShiftPattern: "Shift Pattern",
  RosterAssignment: "Roster Assignment",
};

function friendlyEntityName(name: string): string {
  return ENTITY_LABELS[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function PeopleAuditTrailPage() {
  const { hasPermission, isAdmin } = useAuth();
  const canView = isAdmin || hasPermission("People", "Read");

  const [data, setData] = useState<PagedAudit | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"pdf" | "print" | null>(null);
  const [page, setPage] = useState(1);
  const [moduleFilter, setModuleFilter] = useState("All");
  const [actionFilter, setActionFilter] = useState("All");
  const [fromDateInput, setFromDateInput] = useState("");
  const [toDateInput, setToDateInput] = useState("");
  const [appliedFromDate, setAppliedFromDate] = useState("");
  const [appliedToDate, setAppliedToDate] = useState("");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const employeeFilter = useApplyFilter();

  const pageSize = 25;

  const buildQueryParams = useCallback(
    (targetPage: number, targetPageSize: number) => {
      const q = new URLSearchParams();
      q.set("page", String(targetPage));
      q.set("pageSize", String(targetPageSize));
      if (moduleFilter !== "All") q.set("module", moduleFilter);
      if (actionFilter !== "All") q.set("action", actionFilter);
      if (appliedFromDate) q.set("from", appliedFromDate);
      if (appliedToDate) q.set("to", appliedToDate);
      const filter = employeeFilter.applied.trim();
      if (filter) {
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(filter)) {
          q.set("employeeId", filter);
        } else {
          q.set("search", filter);
        }
      }
      return q;
    },
    [employeeFilter.applied, moduleFilter, actionFilter, appliedFromDate, appliedToDate]
  );

  const load = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const q = buildQueryParams(page, pageSize);
      const res = await apiFetch<PagedAudit>(`/api/employees/audit-trail?${q.toString()}`);
      setData(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load audit trail");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [canView, page, buildQueryParams]);

  useEffect(() => {
    void load();
  }, [load]);

  function applyFilters() {
    if (fromDateInput && toDateInput && fromDateInput > toDateInput) {
      setError("From date cannot be after To date.");
      return;
    }
    setError("");
    const next = sanitizeSearchInput(employeeFilter.input).trim();
    employeeFilter.setApplied(next);
    employeeFilter.setInput(next);
    setAppliedFromDate(fromDateInput);
    setAppliedToDate(toDateInput);
    setPage(1);
  }

  function clearAllFilters() {
    setError("");
    employeeFilter.clear();
    setModuleFilter("All");
    setActionFilter("All");
    setFromDateInput("");
    setToDateInput("");
    setAppliedFromDate("");
    setAppliedToDate("");
    setPage(1);
  }

  async function handleExport(mode: "pdf" | "print") {
    setExporting(mode);
    setError("");
    try {
      const q = buildQueryParams(1, 1000);
      const res = await apiFetch<PagedAudit>(`/api/employees/audit-trail?${q.toString()}`);
      const meta = {
        fromDate: appliedFromDate || undefined,
        toDate: appliedToDate || undefined,
        moduleFilter,
        actionFilter,
        search: employeeFilter.applied.trim() || undefined,
        totalCount: res.totalCount,
      };
      if (mode === "pdf") {
        downloadAuditTrailPdf(res.items, meta);
      } else {
        printAuditTrail(res.items, meta);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : `Failed to ${mode === "pdf" ? "download PDF" : "print"} audit trail`);
    } finally {
      setExporting(null);
    }
  }

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const hasAnyActiveFilter =
    employeeFilter.hasApplied ||
    moduleFilter !== "All" ||
    actionFilter !== "All" ||
    Boolean(appliedFromDate) ||
    Boolean(appliedToDate);

  if (!canView) {
    return (
      <>
        <AppTopbar title="Audit trail" subtitle="You do not have access to this area." />
        <div className="hris-card p-6 text-sm text-slate-600">Required permission: People · Read</div>
      </>
    );
  }

  return (
    <>
      <AppTopbar
        title="Audit Trail"
        subtitle="See who created, edited, or deleted records across employees, attendance punches, users, roles & permissions, leave, payroll, and tasks."
      />

      {/* Filter & Actions Card */}
      <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        {/* Quick Category Tabs + Export Actions */}
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_MODULE_TABS.map((tab) => {
              const active = moduleFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setModuleFilter(tab.value);
                    setPage(1);
                  }}
                  className={`rounded-full px-3 py-1 text-[12px] font-medium transition ${
                    active
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading || exporting !== null || !data || data.items.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-700 shadow-sm transition hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => void handleExport("print")}
            >
              {exporting === "print" ? "Preparing…" : "Print"}
            </button>
            <button
              type="button"
              disabled={loading || exporting !== null || !data || data.items.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-[12px] font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => void handleExport("pdf")}
            >
              {exporting === "pdf" ? "Generating PDF…" : "Download PDF"}
            </button>
            <Link
              href={ROUTES.people}
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-700 shadow-sm transition hover:border-blue-300 hover:text-blue-700"
            >
              Back to People Hub
            </Link>
          </div>
        </div>

        {/* Search, Date Range & Action Filters */}
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
              Search
            </label>
            <input
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-[13px] shadow-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              placeholder="Search employee name, code, user, or activity..."
              value={employeeFilter.input}
              onChange={(e) => employeeFilter.setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") applyFilters();
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
              From Date
            </label>
            <input
              type="date"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-700 shadow-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              value={fromDateInput}
              max={toDateInput || undefined}
              onChange={(e) => setFromDateInput(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
              To Date
            </label>
            <input
              type="date"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-700 shadow-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              value={toDateInput}
              min={fromDateInput || undefined}
              onChange={(e) => setToDateInput(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
              Action
            </label>
            <select
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-700 shadow-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
            >
              {ACTION_OPTIONS.map((a) => (
                <option key={a} value={a}>
                  {a === "All" ? "All actions" : a}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="rounded-lg bg-slate-800 px-4 py-2 text-[13px] font-medium text-white shadow-sm transition hover:bg-slate-900"
            onClick={applyFilters}
          >
            Apply
          </button>
          {hasAnyActiveFilter && (
            <button
              type="button"
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-slate-600 shadow-sm hover:border-slate-300 hover:text-slate-900"
              onClick={clearAllFilters}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <InlinePageAlert message={error} className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 scroll-mt-20" />

      {loading ? (
        <div className="flex justify-center py-16 text-slate-500">Loading audit activity…</div>
      ) : !data || data.items.length === 0 ? (
        <div className="hris-card p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            {hasAnyActiveFilter
              ? "No audit events match your selected filters."
              : "No user activity recorded yet."}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            New edits to employees, attendance punches, user logins, roles, permissions, and tasks will appear here automatically.
          </p>
        </div>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between text-[12px] text-slate-500">
            <span>
              Showing <strong className="text-slate-700">{data.items.length}</strong> of{" "}
              <strong className="text-slate-700">{data.totalCount}</strong> recorded user actions
            </span>
            <span>Click &ldquo;View details&rdquo; on any row to see before &amp; after values</span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="hris-table w-full text-[13px]">
              <thead>
                <tr>
                  <th className="w-[17%] !pl-5">When (office)</th>
                  <th className="w-[13%]">Action</th>
                  <th className="w-[34%]">What Changed</th>
                  <th className="w-[17%]">Employee</th>
                  <th className="w-[19%] !pr-5">Done By</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => {
                  const hasChanges = Boolean(row.changes && row.changes.length > 0);
                  const isExpanded = Boolean(expandedIds[row.id]);
                  const actorName = row.performedByName ?? row.userName ?? row.userId ?? "System";
                  const actorRole = row.performedByRole;
                  const showUsernameHint =
                    row.userName &&
                    row.performedByName &&
                    row.userName.toLowerCase() !== row.performedByName.toLowerCase();

                  const actionBadgeClass =
                    row.action === "Delete"
                      ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200"
                      : row.action === "Create"
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                        : row.action === "Self Punch"
                          ? "bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-200"
                          : "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200";

                  const actionLabel =
                    row.action === "Update"
                      ? "Edited"
                      : row.action === "Create"
                        ? "Created"
                        : row.action === "Delete"
                          ? "Deleted"
                          : row.action;

                  return (
                    <Fragment key={row.id}>
                      <tr className="align-top transition hover:bg-slate-50/70">
                        <td className="!pl-5 whitespace-nowrap text-[12px] text-slate-600">
                          {formatDateTimeWithSeconds(row.timestamp)}
                        </td>
                        <td>
                          <div className="flex flex-col items-start gap-1">
                            <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${actionBadgeClass}`}>
                              {actionLabel}
                            </span>
                            {row.module && (
                              <span className="text-[11px] font-medium text-slate-500">
                                {row.module}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="flex flex-col gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="font-semibold text-slate-800"
                                title={`${row.entityName} (${row.entityId})`}
                              >
                                {friendlyEntityName(row.entityName)}
                              </span>
                              {row.punchInTime && (
                                <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                  Punch In: {row.punchInTime}
                                </span>
                              )}
                            </div>

                            {row.action === "Update" && hasChanges ? (
                              <ul className="space-y-1 text-[12px] text-slate-700">
                                {row.changes!.slice(0, 3).map((c, idx) => {
                                  const prev = c.previous && c.previous !== "—" ? c.previous : null;
                                  const curr = c.current && c.current !== "—" ? c.current : null;
                                  return (
                                    <li key={`${row.id}-inline-${idx}`} className="flex flex-wrap items-center gap-1 leading-snug">
                                      <span className="font-medium text-slate-800">{c.field}:</span>
                                      {!prev && curr ? (
                                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">{curr}</span>
                                      ) : prev && !curr ? (
                                        <span className="text-slate-500">
                                          cleared <span className="line-through">{prev}</span>
                                        </span>
                                      ) : (
                                        <>
                                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-500 line-through">
                                            {prev ?? "—"}
                                          </span>
                                          <span className="text-slate-400">→</span>
                                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-800">
                                            {curr ?? "—"}
                                          </span>
                                        </>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            ) : (
                              row.summary && (
                                <p className="text-[12px] leading-relaxed text-slate-600 break-words">
                                  {row.summary}
                                </p>
                              )
                            )}

                            {hasChanges && row.action !== "Self Punch" && (row.action !== "Update" || row.changes!.length > 3) && (
                              <button
                                type="button"
                                onClick={() => toggleExpanded(row.id)}
                                className="mt-0.5 self-start rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-600 transition hover:bg-blue-50 hover:text-blue-800"
                              >
                                {isExpanded
                                  ? "▲ Hide full details"
                                  : row.action === "Update"
                                    ? `▼ Show all ${row.changes!.length} changes`
                                    : `▼ View details (${row.changes!.length} ${row.changes!.length === 1 ? "field" : "fields"})`}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="text-[12px] text-slate-700">
                          {row.subjectEmployeeId ? (
                            <Link
                              className="font-medium text-blue-600 hover:underline"
                              href={`/app/people/${row.subjectEmployeeId}`}
                            >
                              {row.subjectEmployeeLabel ?? "View employee"}
                            </Link>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="!pr-5 text-[12px] text-slate-700">
                          <div className="flex items-start gap-2.5">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-700">
                              {getInitials(actorName)}
                            </div>
                            <div className="flex min-w-0 flex-col items-start gap-0.5">
                              <span className="truncate font-semibold text-slate-800">{actorName}</span>
                              {actorRole && (
                                <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                                  {actorRole}
                                </span>
                              )}
                              {showUsernameHint && (
                                <span className="text-[11px] text-slate-400">@{row.userName}</span>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && hasChanges && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={5} className="!px-5 !py-3">
                            <div className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-sm">
                              <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                {row.action === "Update"
                                  ? "Edited Fields (Before → After)"
                                  : row.action === "Create"
                                    ? "Created Record Details"
                                    : "Deleted Record Details"}
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-[12px]">
                                  <thead>
                                    <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                                      <th className="w-[24%] py-1.5 pr-4 font-medium">Field</th>
                                      {row.action !== "Create" && (
                                        <th className="w-[38%] py-1.5 pr-4 font-medium">Before</th>
                                      )}
                                      {row.action !== "Delete" && (
                                        <th className="w-[38%] py-1.5 font-medium">After</th>
                                      )}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {row.changes!.map((c, idx) => (
                                      <tr key={`${row.id}-${c.field}-${idx}`}>
                                        <td className="py-2 pr-4 font-medium text-slate-700">{c.field}</td>
                                        {row.action !== "Create" && (
                                          <td className="py-2 pr-4 break-words">
                                            <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                                              {c.previous ?? "—"}
                                            </span>
                                          </td>
                                        )}
                                        {row.action !== "Delete" && (
                                          <td className="py-2 break-words">
                                            <span className="inline-block rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-800">
                                              {c.current ?? "—"}
                                            </span>
                                          </td>
                                        )}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between text-[13px] text-slate-600">
            <span>
              Page {data.page} of {data.totalPages} ({data.totalCount} events)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-[12px] font-medium disabled:opacity-40"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={data.hasNextPage === false || data.page >= data.totalPages}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-[12px] font-medium disabled:opacity-40"
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
