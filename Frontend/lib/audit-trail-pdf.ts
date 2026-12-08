import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDateTimeWithSeconds } from "@/lib/date-utils";

export interface AuditTrailExportEntry {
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
}

export interface AuditTrailExportMeta {
  fromDate?: string;
  toDate?: string;
  moduleFilter?: string;
  actionFilter?: string;
  search?: string;
  totalCount: number;
}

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
};

function friendlyEntityName(name: string): string {
  return ENTITY_LABELS[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function buildFilterSummary(meta: AuditTrailExportMeta): string {
  const parts: string[] = [];
  if (meta.fromDate || meta.toDate) {
    parts.push(`Date range: ${meta.fromDate || "Any"} to ${meta.toDate || "Any"}`);
  }
  if (meta.moduleFilter && meta.moduleFilter !== "All") {
    parts.push(`Module: ${meta.moduleFilter}`);
  }
  if (meta.actionFilter && meta.actionFilter !== "All") {
    parts.push(`Action: ${meta.actionFilter}`);
  }
  if (meta.search) {
    parts.push(`Search: "${meta.search}"`);
  }
  return parts.length > 0 ? parts.join("  |  ") : "All records";
}

function formatActor(row: AuditTrailExportEntry): string {
  if (row.performedByDisplay) return row.performedByDisplay;
  const role = row.performedByRole;
  const name = row.performedByName ?? row.userName ?? row.userId ?? "System";
  return role ? `${role} · ${name}` : name;
}

function formatDetails(row: AuditTrailExportEntry): string {
  const parts: string[] = [friendlyEntityName(row.entityName)];
  if (row.punchInTime) parts.push(`Punch In: ${row.punchInTime}`);
  if (row.summary) parts.push(row.summary);
  return parts.join(" — ");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function downloadAuditTrailPdf(
  records: ReadonlyArray<AuditTrailExportEntry>,
  meta: AuditTrailExportMeta
): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.setProperties({
    title: "OpenSky HRM — Audit Trail",
    subject: "System & People Audit Trail",
    keywords: "OpenSky,HRM,Audit Trail",
    creator: "OpenSky HRM",
  });

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text("OpenSky HRM — System & People Audit Trail", 14, 14);

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const generatedLine = `Generated: ${new Date().toLocaleString()}  ·  Showing ${records.length} of ${meta.totalCount} event(s)`;
  doc.text(generatedLine, 14, 20);
  doc.text(`Filters: ${buildFilterSummary(meta)}`, 14, 25);
  doc.setTextColor(0, 0, 0);

  autoTable(doc, {
    startY: 29,
    head: [["When (office)", "Action", "Module", "Entity & What Changed", "Employee / Subject", "By (Role & User)"]],
    body: records.map((r) => [
      formatDateTimeWithSeconds(r.timestamp),
      r.action,
      r.module || "—",
      formatDetails(r),
      r.subjectEmployeeLabel ?? (r.subjectEmployeeId ? `${r.subjectEmployeeId.slice(0, 8)}…` : "—"),
      formatActor(r),
    ]),
    styles: { fontSize: 7.5, cellPadding: 1.8, overflow: "linebreak", valign: "top" },
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 38 },
      1: { cellWidth: 18 },
      2: { cellWidth: 28 },
      3: { cellWidth: 105 },
      4: { cellWidth: 42 },
      5: { cellWidth: 38 },
    },
    margin: { left: 14, right: 14, bottom: 14 },
    showHead: "everyPage",
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        doc.internal.pageSize.getWidth() - 14,
        doc.internal.pageSize.getHeight() - 7,
        { align: "right" }
      );
    },
  });

  const datePart =
    meta.fromDate || meta.toDate
      ? `${meta.fromDate || "start"}-to-${meta.toDate || "end"}`
      : new Date().toISOString().slice(0, 10);
  doc.save(`audit-trail-${datePart}.pdf`);
}

export function printAuditTrail(
  records: ReadonlyArray<AuditTrailExportEntry>,
  meta: AuditTrailExportMeta
): void {
  const rowsHtml = records
    .map((r) => {
      const when = escapeHtml(formatDateTimeWithSeconds(r.timestamp));
      const action = escapeHtml(r.action);
      const mod = escapeHtml(r.module || "—");
      const entity = escapeHtml(friendlyEntityName(r.entityName));
      const punch = r.punchInTime
        ? `<div style="margin-top:2px;font-size:10px;color:#92400e;font-weight:600;">Punch In: ${escapeHtml(r.punchInTime)}</div>`
        : "";
      const summary = r.summary
        ? `<div style="margin-top:2px;font-size:11px;color:#334155;">${escapeHtml(r.summary)}</div>`
        : "";
      const employee = escapeHtml(
        r.subjectEmployeeLabel ?? (r.subjectEmployeeId ? `${r.subjectEmployeeId.slice(0, 8)}…` : "—")
      );
      const actor = escapeHtml(formatActor(r));
      return `<tr>
        <td style="white-space:nowrap;">${when}</td>
        <td><strong>${action}</strong><div style="font-size:10px;color:#64748b;">${mod}</div></td>
        <td><strong>${entity}</strong>${punch}${summary}</td>
        <td>${employee}</td>
        <td>${actor}</td>
      </tr>`;
    })
    .join("");

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>OpenSky HRM — Audit Trail</title>
  <style>
    @page { size: landscape; margin: 12mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; }
    h1 { font-size: 18px; margin: 0 0 4px 0; }
    .meta { font-size: 11px; color: #475569; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #1e40af; color: #ffffff; font-weight: 600; }
    tr:nth-child(even) td { background: #f8fafc; }
  </style>
</head>
<body>
  <h1>OpenSky HRM — System &amp; People Audit Trail</h1>
  <div class="meta">
    Generated: ${escapeHtml(new Date().toLocaleString())} &middot; Showing ${records.length} of ${meta.totalCount} event(s)<br/>
    Filters: ${escapeHtml(buildFilterSummary(meta))}
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:16%;">When (office)</th>
        <th style="width:12%;">Action / Module</th>
        <th style="width:38%;">Entity &amp; What Changed</th>
        <th style="width:17%;">Employee / Subject</th>
        <th style="width:17%;">By (Role &amp; User)</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="5" style="text-align:center;color:#64748b;">No audit entries found.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    window.print();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  };
}
