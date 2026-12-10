export interface LeaveBalance {
  id: string;
  leaveTypeId: string;
  leaveTypeName: string;
  year: number;
  periodStart: string | null;
  periodEnd: string | null;
  periodLabel: string;
  entitled: number;
  used: number;
  carriedForward: number;
  broughtForwardDays: number;
  remaining: number;
}

export interface LeaveType {
  id: string;
  name: string;
  code: string;
  description: string | null;
  defaultDaysPerYear: number;
  isPaid: boolean;
  isActive: boolean;
  allowHalfDay?: boolean;
  allowShortLeave?: boolean;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  durationKind?: string | null;
  halfDayPeriod?: string | null;
  reason: string | null;
  status: string;
  coveragePerson: string | null;
  approverRemarks: string | null;
  createdAt: string;
  currentApprovalLevel: number;
  responsibleUserName: string | null;
  responsibleEmployeeId: string | null;
  responsibleEmployeeIds?: string[] | null;
  medicalCertificateUrl: string | null;
}

export function isResponsibleLeaveApprover(
  request: Pick<LeaveRequest, "responsibleEmployeeId" | "responsibleEmployeeIds">,
  employeeId: string | null | undefined,
): boolean {
  if (!employeeId) return false;
  const ids = request.responsibleEmployeeIds?.length
    ? request.responsibleEmployeeIds
    : request.responsibleEmployeeId
      ? [request.responsibleEmployeeId]
      : [];
  const wanted = employeeId.toLowerCase();
  return ids.some((id) => id.toLowerCase() === wanted);
}

export interface CreateLeaveRequest {
  employeeId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  durationKind?: "FullDay" | "HalfDay";
  halfDayPeriod?: "Morning" | "Afternoon" | null;
  reason?: string;
  coveragePerson?: string;
}

export interface ApproveRejectLeaveRequest {
  remarks?: string;
}

export interface PagedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}
