import { apiFetch } from "@/api/client";
import type {
  AttendanceRecord,
  AttendanceSummary,
  PunchRequest,
  PagedAttendanceResult,
  ValidateAttendanceQrResult,
} from "@/types/attendance";

export async function getAttendanceCheckInMode(): Promise<{ mode: string }> {
  return apiFetch<{ mode: string }>("/api/Attendance/check-in-mode");
}

export type MobilePunchAccess = {
  allowed: boolean;
  message: string | null;
};

export async function getMobilePunchAccess(): Promise<MobilePunchAccess> {
  const raw = await apiFetch<Record<string, unknown>>("/api/Attendance/mobile-punch-access");
  const allowedValue = raw.allowed ?? raw.Allowed;
  const messageValue = raw.message ?? raw.Message;
  return {
    allowed: allowedValue === true,
    message: typeof messageValue === "string" && messageValue.trim() ? messageValue : null,
  };
}

export async function punchAttendance(body: PunchRequest): Promise<AttendanceRecord> {
  return apiFetch<AttendanceRecord>("/api/Attendance/punch", {
    method: "POST",
    body: JSON.stringify({
      ...body,
      source: body.source ?? "Mobile QR",
    }),
  });
}

export async function getAttendanceRecords(params: {
  employeeId?: string;
  from: string;
  to: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortDir?: "asc" | "desc";
}): Promise<PagedAttendanceResult> {
  const search = new URLSearchParams({
    from: params.from,
    to: params.to,
    page: String(params.page ?? 1),
    pageSize: String(params.pageSize ?? 50),
  });
  if (params.employeeId) search.set("employeeId", params.employeeId);
  if (params.sortBy) search.set("sortBy", params.sortBy);
  if (params.sortDir) search.set("sortDir", params.sortDir);
  return apiFetch<PagedAttendanceResult>(`/api/Attendance?${search.toString()}`);
}

/** Fetches all company attendance records for a single calendar date (admin view). */
export async function getCompanyAttendanceForDate(dateIso: string): Promise<AttendanceRecord[]> {
  const pageSize = 100;
  const maxPages = 10;
  const firstPage = await getAttendanceRecords({
    from: dateIso,
    to: dateIso,
    page: 1,
    pageSize,
  });

  const allItems = [...firstPage.items];
  const totalPages = Math.min(
    Math.ceil((firstPage.totalCount ?? allItems.length) / pageSize),
    maxPages
  );

  if (totalPages > 1) {
    const remaining = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, index) =>
        getAttendanceRecords({
          from: dateIso,
          to: dateIso,
          page: index + 2,
          pageSize,
        })
      )
    );
    for (const pageResult of remaining) {
      allItems.push(...pageResult.items);
    }
  }

  return allItems;
}

export async function getAttendanceSummary(params: {
  employeeId: string;
  from: string;
  to: string;
}): Promise<AttendanceSummary> {
  const search = new URLSearchParams({
    employeeId: params.employeeId,
    from: params.from,
    to: params.to,
  });
  return apiFetch<AttendanceSummary>(`/api/Attendance/summary?${search.toString()}`);
}

export async function validateAttendanceQr(input: {
  token?: string;
  payload?: string;
}): Promise<ValidateAttendanceQrResult> {
  return apiFetch<ValidateAttendanceQrResult>("/api/Attendance/qr-validate", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
