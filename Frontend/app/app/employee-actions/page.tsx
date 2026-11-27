"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as Popover from "@radix-ui/react-popover";
import { AppTopbar } from "@/components/navigation/AppTopbar";
import { Button } from "@/components/ui/Button";
import { DatePickerField } from "@/components/ui/DatePickerField";
import { FormSelect } from "@/components/ui/FormSelect";
import { TablePagination } from "@/components/ui/TablePagination";
import { useClientPagination } from "@/lib/use-client-pagination";
import { Modal } from "@/components/ui/Modal";
import { appAlert, appConfirm } from "@/components/ui/appDialogs";
import { useAuth } from "@/contexts/auth-context";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/date-utils";
import { formatLocalDateToIso } from "@/lib/datePickerIso";
import { sanitizeSearchInput } from "@/lib/input-validation";
import { ROUTES } from "@/config/routes";
import {
  DonutMixChart,
  formatInt,
  HorizontalCompareBars,
  WeeklyActivityBars,
} from "@/lib/workspace-charts";
import {
  buildEmployeeActionsPdfBlob,
  type EmployeeActionPdfRecord,
} from "@/lib/employee-actions-pdf";

const ACTION_TYPES = ["Promotion", "Warning", "Transfer", "Recognition", "Other"] as const;
type ActionType = (typeof ACTION_TYPES)[number];

const TYPE_COLORS: Record<ActionType, string> = {
  Promotion: "#10b981",
  Warning: "#f97316",
  Transfer: "#2563eb",
  Recognition: "#8b5cf6",
  Other: "#64748b",
};

const TYPE_PILL_STYLES: Record<ActionType, { bg: string; text: string; dot: string; ring: string }> = {
  Promotion: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500", ring: "ring-emerald-200" },
  Transfer: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500", ring: "ring-blue-200" },
  Warning: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500", ring: "ring-orange-200" },
  Recognition: { bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500", ring: "ring-violet-200" },
  Other: { bg: "bg-slate-100", text: "text-slate-700", dot: "bg-slate-500", ring: "ring-slate-200" },
};

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

interface EmployeeOption {
  id: string;
  employeeCode: string;
  fullName: string;
  departmentId?: string | null;
  departmentName?: string | null;
  jobTitleId?: string | null;
  jobTitleName?: string | null;
  gradeId?: string | null;
  gradeName?: string | null;
  positionId?: string | null;
  positionTitle?: string | null;
  locationId?: string | null;
  locationName?: string | null;
  businessUnitId?: string | null;
  businessUnitName?: string | null;
}

interface LookupOption {
  id: string;
  name: string;
}

interface EmployeeActionRecord {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  actionType: ActionType;
  effectiveDate: string;
  status: "Applied" | "Scheduled" | string;
  appliedAt?: string | null;
  title: string;
  details: string;
  warningFromDate?: string | null;
  warningToDate?: string | null;
  fromJobTitleId?: string | null;
  fromJobTitleName?: string | null;
  toJobTitleId?: string | null;
  toJobTitleName?: string | null;
  fromGradeId?: string | null;
  fromGradeName?: string | null;
  toGradeId?: string | null;
  toGradeName?: string | null;
  fromPositionId?: string | null;
  fromPositionName?: string | null;
  toPositionId?: string | null;
  toPositionName?: string | null;
  fromDepartmentId?: string | null;
  fromDepartmentName?: string | null;
  toDepartmentId?: string | null;
  toDepartmentName?: string | null;
  fromLocationId?: string | null;
  fromLocationName?: string | null;
  toLocationId?: string | null;
  toLocationName?: string | null;
  fromBusinessUnitId?: string | null;
  fromBusinessUnitName?: string | null;
  toBusinessUnitId?: string | null;
  toBusinessUnitName?: string | null;
  changeSummary?: string | null;
  createdAt: string;
  createdByUsername: string | null;
  lifecycleEventId?: string | null;
}

interface ActionFormState {
  employeeId: string;
  actionType: ActionType;
  effectiveDate: string;
  title: string;
  details: string;
  warningFromDate: string;
  warningToDate: string;
  toJobTitleId: string;
  toGradeId: string;
  toPositionId: string;
  toDepartmentId: string;
  toLocationId: string;
  toBusinessUnitId: string;
}

function makeEmptyForm(): ActionFormState {
  return {
    employeeId: "",
    actionType: "Promotion",
    effectiveDate: formatLocalDateToIso(new Date()),
    title: "",
    details: "",
    warningFromDate: "",
    warningToDate: "",
    toJobTitleId: "",
    toGradeId: "",
    toPositionId: "",
    toDepartmentId: "",
    toLocationId: "",
    toBusinessUnitId: "",
  };
}

function toIsoDay(value: string | null | undefined): string {
  if (!value) return "";
  return value.split("T")[0] ?? value;
}

function reasonFirstTwoWords(text: string): string {
  return text.trim().split(/\s+/).slice(0, 2).join(" ");
}

function reasonHasMoreWords(text: string): boolean {
  return text.trim().split(/\s+/).filter(Boolean).length > 2;
}

const datePickerClass = "rounded-lg border-slate-200 py-2 text-sm";

function ReasonCell({ reason }: { reason: string }) {
  const [open, setOpen] = useState(false);
  const trimmed = reason.trim();

  if (!trimmed) {
    return <span className="text-slate-400">—</span>;
  }

  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const needsPopover = reasonHasMoreWords(trimmed) || trimmed.length > 20;

  if (!needsPopover) {
    return (
      <p className="max-w-[140px] truncate text-xs text-slate-600" title={trimmed}>
        {trimmed}
      </p>
    );
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className="flex max-w-[140px] items-center gap-1.5 overflow-hidden">
        <Popover.Trigger asChild>
          <button
            type="button"
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              open
                ? "border-[#2B7DE9]/40 bg-[#e3eef8] text-[#1a5f94]"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:border-[#2B7DE9]/40 hover:bg-[#e3eef8] hover:text-[#1a5f94]"
            }`}
            aria-label="View reason"
            aria-expanded={open}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            View
          </button>
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content
          className="z-[10050] w-[min(100vw-2rem,22rem)] rounded-xl border border-slate-200/90 bg-white p-0 shadow-lg shadow-slate-900/10 outline-none"
          sideOffset={6}
          align="start"
          collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <Popover.Arrow className="fill-white" width={12} height={6} />
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 bg-gradient-to-r from-[#e3eef8]/70 to-white px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#1a5f94]">Reason</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {wordCount} word{wordCount === 1 ? "" : "s"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="max-h-44 overflow-y-auto px-3.5 py-3">
            <p className="whitespace-pre-wrap break-all text-sm leading-relaxed text-slate-700">{trimmed}</p>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export default function EmployeeActionsPage() {
  const { isAdmin, hasPermission } = useAuth();
  const canManage = isAdmin || hasPermission("People", "Update");
  const searchParams = useSearchParams();
  const initialEmployeeId = searchParams.get("employeeId") ?? "";

  const [records, setRecords] = useState<EmployeeActionRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [jobTitles, setJobTitles] = useState<LookupOption[]>([]);
  const [grades, setGrades] = useState<LookupOption[]>([]);
  const [positions, setPositions] = useState<LookupOption[]>([]);
  const [departments, setDepartments] = useState<LookupOption[]>([]);
  const [locations, setLocations] = useState<LookupOption[]>([]);
  const [businessUnits, setBusinessUnits] = useState<LookupOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [employeeFilterId, setEmployeeFilterId] = useState<string>(initialEmployeeId);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeActionRecord | null>(null);
  const [form, setForm] = useState<ActionFormState>(makeEmptyForm);

  // Bulk assign state
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkEmployeeIds, setBulkEmployeeIds] = useState<string[]>([]);
  const [bulkEmpSearch, setBulkEmpSearch] = useState("");
  const [bulkDeptFilter, setBulkDeptFilter] = useState("all");

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<EmployeeActionRecord[]>("/api/employee-actions");
      setRecords(Array.isArray(data) ? data : []);
    } catch (err) {
      await appAlert(err instanceof Error ? err.message : "Could not load employee actions.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLookups = useCallback(async () => {
    try {
      const [empRes, jtRes, grRes, posRes, deptRes, locRes, buRes] = await Promise.all([
        apiFetch<{ items?: EmployeeOption[] }>("/api/Employees?page=1&pageSize=500&excludeTerminated=true"),
        apiFetch<Array<{ id: string; name: string }>>("/api/Organization/job-titles").catch(() => []),
        apiFetch<Array<{ id: string; name: string }>>("/api/Organization/grades").catch(() => []),
        apiFetch<Array<{ id: string; title?: string; name?: string }>>("/api/Organization/positions").catch(() => []),
        apiFetch<Array<{ id: string; name: string }>>("/api/Organization/departments").catch(() => []),
        apiFetch<Array<{ id: string; name: string }>>("/api/Organization/locations").catch(() => []),
        apiFetch<Array<{ id: string; name: string }>>("/api/Organization/business-units").catch(() => []),
      ]);

      setEmployees(Array.isArray(empRes?.items) ? empRes.items : []);
      setJobTitles(Array.isArray(jtRes) ? jtRes : []);
      setGrades(Array.isArray(grRes) ? grRes : []);
      setPositions(
        Array.isArray(posRes)
          ? posRes.map((p) => ({ id: p.id, name: p.title ?? p.name ?? "" })).filter((p) => p.name)
          : []
      );
      setDepartments(Array.isArray(deptRes) ? deptRes : []);
      setLocations(Array.isArray(locRes) ? locRes : []);
      setBusinessUnits(Array.isArray(buRes) ? buRes : []);
    } catch {
      // Non-fatal; selects remain usable with loaded lists.
    }
  }, []);

  useEffect(() => {
    void loadRecords();
    void loadLookups();
  }, [loadRecords, loadLookups]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === form.employeeId) ?? null,
    [employees, form.employeeId]
  );

  const todayIso = useMemo(() => formatLocalDateToIso(new Date()), []);
  const isFutureEffective = Boolean(form.effectiveDate && form.effectiveDate > todayIso);
  const isJobChangeType = form.actionType === "Promotion" || form.actionType === "Transfer";

  const filteredBulkEmployees = useMemo(() => {
    const q = bulkEmpSearch.trim().toLowerCase();
    return employees.filter((e) => {
      if (bulkDeptFilter !== "all" && (e.departmentName ?? "") !== bulkDeptFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        (e.employeeCode ?? "").toLowerCase().includes(q) ||
        (e.departmentName ?? "").toLowerCase().includes(q) ||
        (e.jobTitleName ?? "").toLowerCase().includes(q)
      );
    });
  }, [employees, bulkEmpSearch, bulkDeptFilter]);

  const toggleBulkEmployee = useCallback((id: string) => {
    setBulkEmployeeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const openCreateModal = useCallback(
    (presetType?: ActionType, asBulk = false) => {
      setEditing(null);
      setBulkMode(asBulk);
      setBulkEmployeeIds([]);
      setBulkEmpSearch("");
      setBulkDeptFilter("all");
      setForm({
        ...makeEmptyForm(),
        employeeId: asBulk ? "" : initialEmployeeId || "",
        ...(presetType ? { actionType: presetType } : {}),
      });
      setModalOpen(true);
    },
    [initialEmployeeId]
  );

  const openEditModal = useCallback((rec: EmployeeActionRecord) => {
    setEditing(rec);
    setBulkMode(false);
    setBulkEmployeeIds([]);
    setForm({
      employeeId: rec.employeeId,
      actionType: rec.actionType,
      effectiveDate: toIsoDay(rec.effectiveDate),
      title: rec.title ?? "",
      details: rec.details ?? "",
      warningFromDate: toIsoDay(rec.warningFromDate),
      warningToDate: toIsoDay(rec.warningToDate),
      toJobTitleId: rec.toJobTitleId ?? "",
      toGradeId: rec.toGradeId ?? "",
      toPositionId: rec.toPositionId ?? "",
      toDepartmentId: rec.toDepartmentId ?? "",
      toLocationId: rec.toLocationId ?? "",
      toBusinessUnitId: rec.toBusinessUnitId ?? "",
    });
    setModalOpen(true);
  }, []);

  const handleSave = async () => {
    if (bulkMode && !editing) {
      if (bulkEmployeeIds.length === 0) {
        await appAlert("Please select at least one employee for bulk assignment.");
        return;
      }
    } else if (!form.employeeId) {
      await appAlert("Please select an employee.");
      return;
    }
    if (!form.effectiveDate) {
      await appAlert("Please select an effective date.");
      return;
    }
    if (
      isJobChangeType &&
      !editing &&
      !form.toJobTitleId &&
      !form.toGradeId &&
      !form.toPositionId &&
      !form.toDepartmentId &&
      !form.toLocationId &&
      !form.toBusinessUnitId &&
      !form.title.trim()
    ) {
      await appAlert("Select at least one new job/organization detail or enter a title.");
      return;
    }

    setSaving(true);
    try {
      const commonFields = {
        actionType: form.actionType,
        effectiveDate: form.effectiveDate,
        title: form.title.trim() || null,
        details: form.details.trim() || null,
        warningFromDate: form.actionType === "Warning" && form.warningFromDate ? form.warningFromDate : null,
        warningToDate: form.actionType === "Warning" && form.warningToDate ? form.warningToDate : null,
        toJobTitleId: isJobChangeType && form.toJobTitleId ? form.toJobTitleId : null,
        toGradeId: isJobChangeType && form.toGradeId ? form.toGradeId : null,
        toPositionId: isJobChangeType && form.toPositionId ? form.toPositionId : null,
        toDepartmentId: isJobChangeType && form.toDepartmentId ? form.toDepartmentId : null,
        toLocationId: isJobChangeType && form.toLocationId ? form.toLocationId : null,
        toBusinessUnitId: isJobChangeType && form.toBusinessUnitId ? form.toBusinessUnitId : null,
      };

      if (editing) {
        await apiFetch(`/api/employee-actions/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify({ employeeId: form.employeeId, ...commonFields }),
        });
      } else if (bulkMode) {
        const res = await apiFetch<{
          createdCount: number;
          failedCount: number;
          errors?: Array<{ employeeId: string; message: string }>;
        }>("/api/employee-actions/bulk", {
          method: "POST",
          body: JSON.stringify({ employeeIds: bulkEmployeeIds, ...commonFields }),
        });
        const msg =
          res.failedCount > 0
            ? `Bulk ${form.actionType}: created ${res.createdCount}, skipped/failed ${res.failedCount}.`
            : `Bulk ${form.actionType} ${isFutureEffective ? "scheduled" : "applied"} for ${res.createdCount} employee(s).`;
        setModalOpen(false);
        await loadRecords();
        await loadLookups();
        await appAlert(msg);
        return;
      } else {
        await apiFetch("/api/employee-actions", {
          method: "POST",
          body: JSON.stringify({ employeeId: form.employeeId, ...commonFields }),
        });
      }

      setModalOpen(false);
      await loadRecords();
      await loadLookups();
    } catch (err) {
      await appAlert(err instanceof Error ? err.message : "Could not save employee action.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rec: EmployeeActionRecord) => {
    const ok = await appConfirm(
      `Delete "${rec.title}" for ${rec.employeeName}? This will also remove its linked lifecycle entry.`
    );
    if (!ok) return;

    try {
      await apiFetch(`/api/employee-actions/${rec.id}`, { method: "DELETE" });
      await loadRecords();
    } catch (err) {
      await appAlert(err instanceof Error ? err.message : "Could not delete employee action.");
    }
  };

  const handleExportPdf = async () => {
    const pdfRows: EmployeeActionPdfRecord[] = filtered.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      actionType: r.actionType,
      effectiveDate: r.effectiveDate,
      title: r.title,
      details: [r.changeSummary, r.details].filter(Boolean).join(" — "),
      warningFromDate: r.warningFromDate ?? undefined,
      warningToDate: r.warningToDate ?? undefined,
      createdAt: r.createdAt,
      createdByUsername: r.createdByUsername,
    }));

    const blob = await buildEmployeeActionsPdfBlob(pdfRows);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `employee-actions-${todayIso}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (employeeFilterId && r.employeeId !== employeeFilterId) return false;
      if (typeFilter !== "all" && r.actionType !== typeFilter) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${r.employeeName} ${r.employeeCode} ${r.title} ${r.details} ${r.changeSummary ?? ""} ${r.actionType}`.toLowerCase();
      return hay.includes(q);
    });
  }, [records, employeeFilterId, typeFilter, statusFilter, search]);

  const pagination = useClientPagination(filtered, 15);

  const metrics = useMemo(() => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    let promotions = 0;
    let transfers = 0;
    let warnings = 0;
    let scheduled = 0;
    let effectiveThisMonth = 0;
    for (const r of records) {
      if (r.actionType === "Promotion") promotions++;
      if (r.actionType === "Transfer") transfers++;
      if (r.actionType === "Warning") warnings++;
      if (r.status === "Scheduled") scheduled++;
      if (toIsoDay(r.effectiveDate).startsWith(ym)) effectiveThisMonth++;
    }
    return {
      total: records.length,
      promotions,
      transfers,
      warnings,
      scheduled,
      effectiveThisMonth,
    };
  }, [records]);

  const typeCounts = useMemo(
    () =>
      ACTION_TYPES.map((type) => ({
        label: type,
        value: records.filter((r) => r.actionType === type).length,
        color: TYPE_COLORS[type],
      })),
    [records]
  );

  const weeklyCounts = useMemo(() => {
    const days: Array<{ label: string; value: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const iso = formatLocalDateToIso(d);
      const label = d.toLocaleDateString(undefined, { weekday: "short" });
      const value = records.filter((r) => toIsoDay(r.effectiveDate) === iso).length;
      days.push({ label, value });
    }
    return days;
  }, [records]);

  return (
    <div className="min-h-screen bg-[#f4f8fc]">
      <AppTopbar
        title="Employee Actions"
        subtitle="Assign promotions, transfers, warnings, and other HR actions with effective dates. Promotions and transfers automatically update Employee Job Details and map to Employee Lifecycle when effective."
      />

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
        {/* Modern Quick-Action Command Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            {canManage ? (
              <>
                <Button onClick={() => openCreateModal()}>
                  + Assign Action
                </Button>
                <button
                  type="button"
                  onClick={() => openCreateModal("Promotion")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100/80"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Promotion
                </button>
                <button
                  type="button"
                  onClick={() => openCreateModal("Transfer")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100/80"
                >
                  <span className="h-2 w-2 rounded-full bg-blue-500" />
                  Transfer
                </button>
                <button
                  type="button"
                  onClick={() => openCreateModal("Warning")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50/70 px-3 py-2 text-xs font-semibold text-orange-700 transition hover:bg-orange-100/80"
                >
                  <span className="h-2 w-2 rounded-full bg-orange-500" />
                  Warning
                </button>
                <div className="hidden h-5 w-px bg-slate-200 sm:block" />
                <button
                  type="button"
                  onClick={() => openCreateModal("Promotion", true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-2 text-xs font-semibold text-indigo-700 shadow-xs transition hover:bg-indigo-100"
                >
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                  Bulk Assign
                </button>
              </>
            ) : (
              <span className="text-xs font-medium text-slate-500">{records.length} record(s)</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {metrics.scheduled > 0 ? (
              <button
                type="button"
                onClick={() => setStatusFilter(statusFilter === "Scheduled" ? "all" : "Scheduled")}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === "Scheduled"
                    ? "border-sky-500 bg-sky-600 text-white"
                    : "border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusFilter === "Scheduled" ? "bg-white" : "bg-sky-500"}`} />
                {metrics.scheduled} scheduled awaiting effective date
              </button>
            ) : null}
            <Button variant="secondary" onClick={() => void handleExportPdf()} disabled={filtered.length === 0}>
              Export PDF
            </Button>
          </div>
        </div>

        {employeeFilterId ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs text-indigo-800">
            <span>
              Showing actions for{" "}
              <span className="font-semibold">
                {records.find((r) => r.employeeId === employeeFilterId)?.employeeName ??
                  employees.find((e) => e.id === employeeFilterId)?.fullName ??
                  "selected employee"}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setEmployeeFilterId("")}
              className="font-semibold text-indigo-700 hover:underline"
            >
              Show all employees
            </button>
          </div>
        ) : null}

        {/* Interactive KPI Cards */}
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
          <button
            type="button"
            onClick={() => {
              setTypeFilter("all");
              setStatusFilter("all");
            }}
            className={`group rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
              typeFilter === "all" && statusFilter === "all"
                ? "border-slate-900/20 ring-2 ring-slate-900/10"
                : "border-slate-200/80"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total on file</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-extrabold tabular-nums text-slate-900">{formatInt(metrics.total)}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">{formatInt(metrics.effectiveThisMonth)} effective this month</p>
          </button>

          <button
            type="button"
            onClick={() => setTypeFilter(typeFilter === "Promotion" ? "all" : "Promotion")}
            className={`group rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
              typeFilter === "Promotion" ? "border-emerald-400 ring-2 ring-emerald-100" : "border-slate-200/80"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Promotions</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                </svg>
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-extrabold tabular-nums text-emerald-600">{formatInt(metrics.promotions)}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Role &amp; grade upgrades</p>
          </button>

          <button
            type="button"
            onClick={() => setTypeFilter(typeFilter === "Transfer" ? "all" : "Transfer")}
            className={`group rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
              typeFilter === "Transfer" ? "border-blue-400 ring-2 ring-blue-100" : "border-slate-200/80"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Transfers</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                </svg>
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-extrabold tabular-nums text-blue-600">{formatInt(metrics.transfers)}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Dept, location &amp; BU moves</p>
          </button>

          <button
            type="button"
            onClick={() => setTypeFilter(typeFilter === "Warning" ? "all" : "Warning")}
            className={`group rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
              typeFilter === "Warning" ? "border-orange-400 ring-2 ring-orange-100" : "border-slate-200/80"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Warnings</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-extrabold tabular-nums text-orange-600">{formatInt(metrics.warnings)}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Disciplinary records</p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "Scheduled" ? "all" : "Scheduled")}
            className={`group rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
              statusFilter === "Scheduled" ? "border-sky-400 ring-2 ring-sky-100" : "border-slate-200/80"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Scheduled</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-extrabold tabular-nums text-sky-600">{formatInt(metrics.scheduled)}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Auto-applies on date</p>
          </button>
        </div>

        {/* Analytics Row */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-900">Mix by type</p>
                <p className="text-xs text-slate-500">Distribution of saved records</p>
              </div>
              <span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600">
                {formatInt(records.length)} total
              </span>
            </div>
            <div className="mt-4">
              {records.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No records yet. Assign a promotion or transfer to see the breakdown.
                </p>
              ) : (
                <DonutMixChart values={typeCounts} />
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div>
              <p className="text-sm font-bold text-slate-900">Volume by category</p>
              <p className="text-xs text-slate-500">Compare action types</p>
            </div>
            <div className="mt-4">
              {records.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">No data for this view.</p>
              ) : (
                <HorizontalCompareBars items={typeCounts} />
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div>
              <p className="text-sm font-bold text-slate-900">Effective dates (7 days)</p>
              <p className="text-xs text-slate-500">Counts by calendar day</p>
            </div>
            <div className="mt-4">
              <WeeklyActivityBars data={weeklyCounts.map((d) => ({ label: d.label, count: d.value }))} />
            </div>
          </div>
        </div>

        {/* Modern Filterable Records Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="space-y-3 border-b border-slate-100 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Action History &amp; Scheduled Changes</h2>
                <p className="text-xs text-slate-500">
                  Showing {filtered.length} of {records.length} record{records.length === 1 ? "" : "s"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
                  {(["all", "Applied", "Scheduled"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`rounded-lg px-3 py-1.5 transition ${
                        statusFilter === st
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {st === "all" ? "All status" : st}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <svg
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
                  </svg>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(sanitizeSearchInput(e.target.value))}
                    placeholder="Search employee, code, title..."
                    className="w-60 rounded-xl border border-slate-200 bg-slate-50/60 py-1.5 pl-9 pr-3 text-sm text-slate-800 outline-none transition focus:border-[#2B7DE9] focus:bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Quick Type Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTypeFilter("all")}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  typeFilter === "all"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                All types
              </button>
              {ACTION_TYPES.map((t) => {
                const active = typeFilter === t;
                const pill = TYPE_PILL_STYLES[t];
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(active ? "all" : t)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? "bg-slate-900 text-white"
                        : `${pill.bg} ${pill.text} hover:opacity-85`
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-white" : pill.dot}`} />
                    {t}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full divide-y divide-slate-100 text-left text-sm">
              <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3">Effective</th>
                  <th className="px-3 py-3">Employee</th>
                  <th className="whitespace-nowrap px-3 py-3">Type &amp; Status</th>
                  <th className="px-3 py-3">Title</th>
                  <th className="px-3 py-3">Reason</th>
                  <th className="whitespace-nowrap px-3 py-3">Logged</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-500">
                      Loading employee actions...
                    </td>
                  </tr>
                ) : pagination.pageItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-14 text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <p className="mt-3 text-sm font-semibold text-slate-800">No employee actions found</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Assign a promotion, transfer, warning, or recognition with an effective date.
                      </p>
                      {canManage ? (
                        <div className="mt-4">
                          <Button onClick={() => openCreateModal()}>+ Assign First Action</Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ) : (
                  pagination.pageItems.map((rec) => {
                    const pill = TYPE_PILL_STYLES[rec.actionType] ?? TYPE_PILL_STYLES.Other;
                    return (
                      <tr key={rec.id} className="transition hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-4 py-3">
                          <div className="text-xs font-semibold text-slate-900">{formatDate(rec.effectiveDate)}</div>
                          {rec.status === "Scheduled" ? (
                            <div className="text-[11px] font-medium text-sky-600">Auto-applies</div>
                          ) : null}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[11px] font-bold text-white">
                              {getInitials(rec.employeeName)}
                            </div>
                            <div className="min-w-0">
                              <Link
                                href={`${ROUTES.people}/${rec.employeeId}`}
                                className="block max-w-[200px] truncate text-xs font-semibold text-slate-900 hover:text-[#2B7DE9] hover:underline"
                                title={rec.employeeName}
                              >
                                {rec.employeeName}
                              </Link>
                              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                                {rec.employeeCode ? <span>#{rec.employeeCode}</span> : null}
                                <Link
                                  href={`${ROUTES.people}/${rec.employeeId}`}
                                  className="font-medium text-sky-600 hover:underline"
                                >
                                  Profile →
                                </Link>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${pill.bg} ${pill.text} ${pill.ring}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${pill.dot}`} />
                              {rec.actionType}
                            </span>
                            {rec.status === "Scheduled" ? (
                              <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-200">
                                Scheduled
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                                Applied
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="max-w-[260px] text-xs font-semibold leading-snug text-slate-900">{rec.title}</div>
                          {rec.actionType === "Warning" && rec.warningFromDate && rec.warningToDate ? (
                            <div className="mt-1 text-[11px] font-medium text-orange-600">
                              Period: {formatDate(rec.warningFromDate)} – {formatDate(rec.warningToDate)}
                            </div>
                          ) : null}
                        </td>
                        <td className="max-w-[140px] px-3 py-3">
                          <ReasonCell reason={rec.details ?? ""} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-500">
                          <div>{formatDate(rec.createdAt)}</div>
                          {rec.createdByUsername ? (
                            <div className="max-w-[140px] truncate text-[11px] text-slate-400" title={`@${rec.createdByUsername}`}>
                              @{rec.createdByUsername}
                            </div>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {canManage ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(rec)}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(rec)}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 transition hover:border-red-200 hover:bg-red-50"
                              >
                                Delete
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <TablePagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            totalCount={filtered.length}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setPage}
          />
        </div>
      </main>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={
          editing
            ? "Edit Employee Action"
            : bulkMode
              ? "Bulk Assign Employee Actions"
              : "Assign Employee Action"
        }
      >
        <div className="space-y-4">
          {!editing ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 p-1">
              <button
                type="button"
                onClick={() => setBulkMode(false)}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  !bulkMode ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Single Employee
              </button>
              <button
                type="button"
                onClick={() => setBulkMode(true)}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  bulkMode ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Bulk Assign ({bulkEmployeeIds.length} selected)
              </button>
            </div>
          ) : null}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Action Type *</label>
            <div className="flex flex-wrap gap-2">
              {ACTION_TYPES.map((t) => {
                const active = form.actionType === t;
                const pill = TYPE_PILL_STYLES[t];
                const isDisabled = Boolean(editing && editing.status === "Applied");
                return (
                  <button
                    key={t}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => setForm((f) => ({ ...f, actionType: t }))}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                        : `border-slate-200 bg-white text-slate-700 hover:bg-slate-50`
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${active ? "bg-white" : pill.dot}`} />
                    {t}
                  </button>
                );
              })}
            </div>
          </div>

          {bulkMode && !editing ? (
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-800">
                  Select Employees *{" "}
                  <span className="ml-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                    {bulkEmployeeIds.length} selected
                  </span>
                </label>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() =>
                      setBulkEmployeeIds((prev) =>
                        Array.from(new Set([...prev, ...filteredBulkEmployees.map((e) => e.id)]))
                      )
                    }
                    className="text-indigo-600 hover:underline"
                  >
                    Select all ({filteredBulkEmployees.length})
                  </button>
                  {bulkEmployeeIds.length > 0 ? (
                    <>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setBulkEmployeeIds([])}
                        className="text-rose-600 hover:underline"
                      >
                        Clear
                      </button>
                    </>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="search"
                  value={bulkEmpSearch}
                  onChange={(e) => setBulkEmpSearch(e.target.value)}
                  placeholder="Search name, code, job title..."
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 outline-none focus:border-[#2B7DE9]"
                />
                <FormSelect
                  value={bulkDeptFilter}
                  onValueChange={setBulkDeptFilter}
                  options={[
                    { value: "all", label: "All Departments" },
                    ...departments.map((d) => ({ value: d.name, label: d.name })),
                  ]}
                />
              </div>

              <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5">
                {filteredBulkEmployees.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">No employees match your filter.</p>
                ) : (
                  filteredBulkEmployees.map((emp) => {
                    const checked = bulkEmployeeIds.includes(emp.id);
                    return (
                      <label
                        key={emp.id}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition ${
                          checked ? "bg-indigo-50/80 text-slate-900" : "hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleBulkEmployee(emp.id)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold">{emp.fullName}</div>
                            <div className="truncate text-[11px] text-slate-500">
                              {[emp.employeeCode ? `#${emp.employeeCode}` : null, emp.departmentName, emp.jobTitleName]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Employee *</label>
              <FormSelect
                value={form.employeeId}
                onValueChange={(v) => setForm((f) => ({ ...f, employeeId: v }))}
                disabled={Boolean(editing)}
                options={[
                  { value: "", label: "Select employee..." },
                  ...employees.map((e) => ({
                    value: e.id,
                    label: `${e.fullName}${e.employeeCode ? ` (#${e.employeeCode})` : ""}`,
                  })),
                ]}
              />
            </div>
          )}

          {!bulkMode && selectedEmployee ? (
            <div className="rounded-xl border border-slate-200/90 bg-slate-50/80 p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[11px] font-bold text-white">
                    {getInitials(selectedEmployee.fullName)}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900">{selectedEmployee.fullName}</div>
                    <div className="text-[11px] font-medium text-slate-500">
                      Current Employee Details{selectedEmployee.employeeCode ? ` · #${selectedEmployee.employeeCode}` : ""}
                    </div>
                  </div>
                </div>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 ring-1 ring-slate-200">
                  Current Profile
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Job Title</div>
                  <div className="truncate font-semibold text-slate-800">{selectedEmployee.jobTitleName || "—"}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Grade</div>
                  <div className="truncate font-semibold text-slate-800">{selectedEmployee.gradeName || "—"}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Department</div>
                  <div className="truncate font-semibold text-slate-800">{selectedEmployee.departmentName || "—"}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Location</div>
                  <div className="truncate font-semibold text-slate-800">{selectedEmployee.locationName || "—"}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Business Unit</div>
                  <div className="truncate font-semibold text-slate-800">{selectedEmployee.businessUnitName || "—"}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Position</div>
                  <div className="truncate font-semibold text-slate-800">{selectedEmployee.positionTitle || "—"}</div>
                </div>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Effective Date *</label>
              <DatePickerField
                value={form.effectiveDate}
                onChange={(v) => setForm((f) => ({ ...f, effectiveDate: v }))}
                className={datePickerClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Title {isJobChangeType ? "(optional — auto-filled)" : "*"}
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder={
                  form.actionType === "Promotion"
                    ? "e.g. Promotion to Senior Engineer"
                    : form.actionType === "Transfer"
                      ? "e.g. Transfer to IT Department"
                      : "Enter action title"
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#2B7DE9]"
              />
            </div>
          </div>

          {isJobChangeType ? (
            <div
              className={`rounded-xl border px-3.5 py-2 text-xs font-medium ${
                isFutureEffective
                  ? "border-sky-200 bg-sky-50 text-sky-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {isFutureEffective
                ? `Scheduled for ${formatDate(form.effectiveDate)} — Employee Job Details and Employee Lifecycle will update automatically when this date arrives.`
                : "Effective now — Employee Job Details and Employee Lifecycle will be updated immediately on save."}
            </div>
          ) : null}

          {isJobChangeType && !(editing && editing.status === "Applied") ? (
            <div className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {form.actionType === "Promotion" ? "New Promotion Details" : "New Transfer Details"}
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">New Job Title</label>
                  <FormSelect
                    value={form.toJobTitleId}
                    onValueChange={(v) => setForm((f) => ({ ...f, toJobTitleId: v }))}
                    options={[
                      { value: "", label: "No change" },
                      ...jobTitles.map((o) => ({ value: o.id, label: o.name })),
                    ]}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">New Grade</label>
                  <FormSelect
                    value={form.toGradeId}
                    onValueChange={(v) => setForm((f) => ({ ...f, toGradeId: v }))}
                    options={[
                      { value: "", label: "No change" },
                      ...grades.map((o) => ({ value: o.id, label: o.name })),
                    ]}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">New Department</label>
                  <FormSelect
                    value={form.toDepartmentId}
                    onValueChange={(v) => setForm((f) => ({ ...f, toDepartmentId: v }))}
                    options={[
                      { value: "", label: "No change" },
                      ...departments.map((o) => ({ value: o.id, label: o.name })),
                    ]}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">New Location</label>
                  <FormSelect
                    value={form.toLocationId}
                    onValueChange={(v) => setForm((f) => ({ ...f, toLocationId: v }))}
                    options={[
                      { value: "", label: "No change" },
                      ...locations.map((o) => ({ value: o.id, label: o.name })),
                    ]}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">New Business Unit</label>
                  <FormSelect
                    value={form.toBusinessUnitId}
                    onValueChange={(v) => setForm((f) => ({ ...f, toBusinessUnitId: v }))}
                    options={[
                      { value: "", label: "No change" },
                      ...businessUnits.map((o) => ({ value: o.id, label: o.name })),
                    ]}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">New Position</label>
                  <FormSelect
                    value={form.toPositionId}
                    onValueChange={(v) => setForm((f) => ({ ...f, toPositionId: v }))}
                    options={[
                      { value: "", label: "No change" },
                      ...positions.map((o) => ({ value: o.id, label: o.name })),
                    ]}
                  />
                </div>
              </div>
            </div>
          ) : null}

          {form.actionType === "Warning" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Warning From</label>
                <DatePickerField
                  value={form.warningFromDate}
                  onChange={(v) => setForm((f) => ({ ...f, warningFromDate: v }))}
                  className={datePickerClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Warning To</label>
                <DatePickerField
                  value={form.warningToDate}
                  onChange={(v) => setForm((f) => ({ ...f, warningToDate: v }))}
                  className={datePickerClass}
                />
              </div>
            </div>
          ) : null}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Reason / Notes</label>
            <textarea
              rows={3}
              value={form.details}
              onChange={(e) => setForm((f) => ({ ...f, details: e.target.value }))}
              placeholder="Add reason or remarks..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#2B7DE9]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving
                ? "Saving..."
                : editing
                  ? "Save Changes"
                  : bulkMode
                    ? isFutureEffective
                      ? `Schedule for ${bulkEmployeeIds.length} Employee${bulkEmployeeIds.length === 1 ? "" : "s"}`
                      : `Apply to ${bulkEmployeeIds.length} Employee${bulkEmployeeIds.length === 1 ? "" : "s"}`
                    : isFutureEffective
                      ? "Schedule Action"
                      : "Save & Apply"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
