import type { AttendanceRecord } from "@/types/attendance";

export type AdminAttendanceFilter =
  | "all"
  | "punchedIn"
  | "late"
  | "earlyArrival"
  | "earlyDeparture"
  | "stillIn"
  | "onLeave"
  | "shortHours";

export interface EnrichedAttendanceRecord extends AttendanceRecord {
  normalizedLate: boolean;
  normalizedLateMins: number;
  isEarlyArrival: boolean;
  earlyArrivalMins: number;
  normalizedEarlyDeparture: boolean;
  normalizedEarlyDepartureMins: number;
  isStillIn: boolean;
  isPunchedIn: boolean;
  normalizedOnLeave: boolean;
  isAbsent: boolean;
  isOnTimeArrival: boolean;
}

export interface AdminAttendanceMetrics {
  totalRecords: number;
  punchedIn: number;
  onTime: number;
  late: number;
  earlyArrival: number;
  earlyDeparture: number;
  stillIn: number;
  onLeave: number;
  absent: number;
  shortHours: number;
  avgWorkedHours: number | null;
  totalActiveEmployees: number | null;
  notPunchedIn: number | null;
}

const BUSINESS_TIME_ZONE = "Asia/Colombo";

export function getLocalIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return getLocalIsoDate();
  const next = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays);
  return getLocalIsoDate(next);
}

export function formatAdminDateLabel(iso: string, todayIso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return iso;

  const shortDate = date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

  if (iso === todayIso) return `Today · ${shortDate}`;
  if (iso === shiftIsoDate(todayIso, -1)) return `Yesterday · ${shortDate}`;

  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function parseTimeSpanMinutes(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

function hasExplicitOffset(value: string): boolean {
  return /Z$/i.test(value) || /[+-]\d{2}:\d{2}$/.test(value);
}

function parseWallClockMinutes(value: string | null | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (hasExplicitOffset(trimmed)) {
    const date = new Date(trimmed);
    if (Number.isNaN(date.getTime())) return null;
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: BUSINESS_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const h = Number(parts.find((p) => p.type === "hour")?.value);
    const m = Number(parts.find((p) => p.type === "minute")?.value);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return (h % 24) * 60 + m;
  }

  const timePart = trimmed.includes("T") ? trimmed.split("T")[1] : trimmed;
  return parseTimeSpanMinutes(timePart);
}

export function formatTimeSpan12h(value: string | null | undefined): string | null {
  const mins = parseTimeSpanMinutes(value);
  if (mins == null) return null;
  const hour = Math.floor(mins / 60) % 24;
  const minute = String(mins % 60).padStart(2, "0");
  const period = hour >= 12 ? "pm" : "am";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${minute} ${period}`;
}

export function formatShiftWindow(
  expectedStart?: string | null,
  expectedEnd?: string | null
): string | null {
  const start = formatTimeSpan12h(expectedStart);
  const end = formatTimeSpan12h(expectedEnd);
  if (start && end) return `${start} – ${end}`;
  if (start) return `From ${start}`;
  return null;
}

export function formatDurationMins(mins: number): string {
  const rounded = Math.round(mins);
  if (rounded <= 0) return "";
  if (rounded < 60) return `${rounded}m`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function employeeInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

export function enrichAttendanceRecord(record: AttendanceRecord): EnrichedAttendanceRecord {
  const statusLower = (record.status ?? "").trim().toLowerCase();
  const normalizedOnLeave = record.isOnLeave || statusLower === "on leave";
  const isPunchedIn = !normalizedOnLeave && Boolean(record.punchIn);
  const isStillIn = isPunchedIn && !record.punchOut;
  const isAbsent = !normalizedOnLeave && !record.punchIn && statusLower === "absent";

  const normalizedLate =
    !normalizedOnLeave && (Boolean(record.isLate) || statusLower === "late");
  const normalizedLateMins = normalizedLate ? Math.max(0, record.lateMins ?? 0) : 0;

  const normalizedEarlyDeparture =
    !normalizedOnLeave &&
    (Boolean(record.isEarlyDeparture) || statusLower === "earlydeparture");
  const normalizedEarlyDepartureMins = normalizedEarlyDeparture
    ? Math.max(0, record.earlyDepartureMins ?? 0)
    : 0;

  let earlyArrivalMins = 0;
  if (
    isPunchedIn &&
    !normalizedLate &&
    record.shiftType !== "Open" &&
    record.expectedStart &&
    record.punchIn
  ) {
    const expStartMins = parseTimeSpanMinutes(record.expectedStart);
    const punchInMins = parseWallClockMinutes(record.punchIn);
    if (expStartMins != null && punchInMins != null) {
      let diff = expStartMins - punchInMins;
      if (diff < -720) diff += 1440;
      if (diff > 720) diff -= 1440;
      if (diff >= 1 && diff <= 360) {
        earlyArrivalMins = diff;
      }
    }
  }

  const isEarlyArrival = earlyArrivalMins >= 1;
  const isOnTimeArrival = isPunchedIn && !normalizedLate;

  return {
    ...record,
    normalizedLate,
    normalizedLateMins,
    isEarlyArrival,
    earlyArrivalMins,
    normalizedEarlyDeparture,
    normalizedEarlyDepartureMins,
    isStillIn,
    isPunchedIn,
    normalizedOnLeave,
    isAbsent,
    isOnTimeArrival,
  };
}

export function computeAdminAttendanceMetrics(
  records: EnrichedAttendanceRecord[],
  totalActiveEmployees?: number | null
): AdminAttendanceMetrics {
  let punchedIn = 0;
  let onTime = 0;
  let late = 0;
  let earlyArrival = 0;
  let earlyDeparture = 0;
  let stillIn = 0;
  let onLeave = 0;
  let absent = 0;
  let shortHours = 0;

  let workedSum = 0;
  let workedCount = 0;

  const accountedEmployeeIds = new Set<string>();

  for (const r of records) {
    if (r.isPunchedIn) {
      punchedIn += 1;
      accountedEmployeeIds.add(r.employeeId);
    }
    if (r.isOnTimeArrival) onTime += 1;
    if (r.normalizedLate) late += 1;
    if (r.isEarlyArrival) earlyArrival += 1;
    if (r.normalizedEarlyDeparture) earlyDeparture += 1;
    if (r.isStillIn) stillIn += 1;
    if (r.normalizedOnLeave) {
      onLeave += 1;
      accountedEmployeeIds.add(r.employeeId);
    }
    if (r.isAbsent) absent += 1;
    if (!r.normalizedOnLeave && r.isShortHours) shortHours += 1;

    if (typeof r.workedHours === "number" && Number.isFinite(r.workedHours) && r.workedHours > 0) {
      workedSum += r.workedHours;
      workedCount += 1;
    }
  }

  const validTotal =
    typeof totalActiveEmployees === "number" && totalActiveEmployees > 0
      ? totalActiveEmployees
      : null;

  return {
    totalRecords: records.length,
    punchedIn,
    onTime,
    late,
    earlyArrival,
    earlyDeparture,
    stillIn,
    onLeave,
    absent,
    shortHours,
    avgWorkedHours: workedCount > 0 ? workedSum / workedCount : null,
    totalActiveEmployees: validTotal,
    notPunchedIn:
      validTotal != null ? Math.max(0, validTotal - accountedEmployeeIds.size) : null,
  };
}

export function filterAdminAttendanceRecords(
  records: EnrichedAttendanceRecord[],
  filter: AdminAttendanceFilter,
  search: string
): EnrichedAttendanceRecord[] {
  const query = search.trim().toLowerCase();

  const filtered = records.filter((r) => {
    if (filter === "punchedIn" && !r.isPunchedIn) return false;
    if (filter === "late" && !r.normalizedLate) return false;
    if (filter === "earlyArrival" && !r.isEarlyArrival) return false;
    if (filter === "earlyDeparture" && !r.normalizedEarlyDeparture) return false;
    if (filter === "stillIn" && !r.isStillIn) return false;
    if (filter === "onLeave" && !r.normalizedOnLeave && !r.isAbsent) return false;
    if (filter === "shortHours" && !(!r.normalizedOnLeave && r.isShortHours)) return false;

    if (!query) return true;
    const haystack = `${r.employeeName} ${r.employeeCode ?? ""} ${r.shiftName ?? ""} ${r.status ?? ""}`.toLowerCase();
    return haystack.includes(query);
  });

  return [...filtered].sort((a, b) => {
    if (filter === "late") {
      return b.normalizedLateMins - a.normalizedLateMins || a.employeeName.localeCompare(b.employeeName);
    }
    if (filter === "earlyArrival") {
      return b.earlyArrivalMins - a.earlyArrivalMins || a.employeeName.localeCompare(b.employeeName);
    }
    if (filter === "earlyDeparture") {
      return (
        b.normalizedEarlyDepartureMins - a.normalizedEarlyDepartureMins ||
        a.employeeName.localeCompare(b.employeeName)
      );
    }

    // Default: punched-in records first (most recent punch-in first), then On Leave / Absent alphabetically
    if (a.isPunchedIn !== b.isPunchedIn) return a.isPunchedIn ? -1 : 1;
    if (a.punchIn && b.punchIn) {
      const cmp = b.punchIn.localeCompare(a.punchIn);
      if (cmp !== 0) return cmp;
    }
    return a.employeeName.localeCompare(b.employeeName);
  });
}
