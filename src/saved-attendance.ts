import { leaveId, leaveTypes, type LeaveCode } from "./saved-leave.ts";

export const attendanceStatuses = ["Present", "Absent", "Half day", "Weekly off", "Holiday"] as const;
export type AttendanceStatus = typeof attendanceStatuses[number];
export type AttendanceEntry = {
  employee_id: string; status: AttendanceStatus; clock_in: string; clock_out: string; remarks: string;
};
export type AttendancePerson = {
  id: string; name: string; code: string; active: boolean; eligible: boolean; legacy: boolean;
  leave: LeaveCode | null; entry: AttendanceEntry | null;
};
export type AttendanceDay = {
  people: AttendancePerson[]; revision: string;
  latest: { id: string; source: "manual" | "workbook"; count: number; at: string } | null;
};
export function attendanceDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^(20|21)\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
export function attendanceEntry(value: unknown): AttendanceEntry | null {
  if (!value || typeof value !== "object") return null;
  const { employee_id, status, clock_in, clock_out, remarks } = value as Record<string, unknown>;
  if (!leaveId(employee_id) || typeof status !== "string" ||
    !attendanceStatuses.includes(status as AttendanceStatus) || typeof remarks !== "string" || remarks.length > 240 ||
    typeof clock_in !== "string" || typeof clock_out !== "string") return null;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if ((clock_in || clock_out) && (!["Present", "Half day"].includes(status) ||
    !time.test(clock_in) || !time.test(clock_out) || clock_out <= clock_in)) return null;
  return { employee_id, status: status as AttendanceStatus, clock_in, clock_out, remarks: remarks.trim() };
}
export const editableAttendance = (p: AttendancePerson) => p.eligible && !p.leave && !p.legacy;
export function attendanceLabel(person: AttendancePerson) {
  return person.legacy ? "Legacy record" : person.leave ? leaveTypes[person.leave] : person.entry?.status ?? "Not recorded";
}

export const workbookHeaders = ["Employee Code", "Date", "Status", "In Time", "Out Time", "Remarks"] as const;
const shortStatuses = ["P", "A", "HD", "WO", "H"];
export type AttendanceDraft = { rows: AttendanceEntry[]; issues: string[] };
export function workbookDraft(lines: { number: number; values: string[] }[], people: AttendancePerson[], day: string): AttendanceDraft {
  const rows: AttendanceEntry[] = [], issues: string[] = [], seen = new Set<string>();
  const byCode = new Map<string, AttendancePerson | null>();
  for (const person of people) {
    const key = person.code.trim().toUpperCase();
    byCode.set(key, byCode.has(key) ? null : person);
  }
  for (const { number, values } of lines) {
    const [code, date, status, clock_in, clock_out, remarks] = values.map((value) => value.trim());
    if (!status && !clock_in && !clock_out && !remarks) continue;
    const person = byCode.get(code.toUpperCase());
    const index = attendanceStatuses.findIndex((label, i) => [label.toUpperCase(), shortStatuses[i]].includes(status.toUpperCase()));
    let issue = "";
    if (date !== day) issue = "Date must match the selected day.";
    else if (!person) issue = "Employee code is missing, unknown or ambiguous.";
    else if (!editableAttendance(person)) issue = "Employee is not editable for this day.";
    else if (seen.has(person.id)) issue = "Repeated employee.";
    else {
      const row = attendanceEntry({ employee_id: person.id, status: attendanceStatuses[index], clock_in, clock_out, remarks });
      if (!row) issue = "Check status, same-day time pair and remarks (up to 240 characters).";
      else { seen.add(person.id); rows.push(row); }
    }
    if (issue) issues.push(`Row ${number}: ${issue}`);
  }
  if (!rows.length && !issues.length) issues.push("Fill in at least one attendance status.");
  return { rows, issues };
}
