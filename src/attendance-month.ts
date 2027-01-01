export const attendanceColumns = [
  ["present", "Present"], ["half_days", "Half day"], ["absent", "Absent"],
  ["weekly_off", "Weekly off"], ["holiday", "Holiday"], ["leave_days", "Approved leave"],
] as const;
type Column = typeof attendanceColumns[number][0];
export type AttendanceMonthRow = Record<Column, number> & { employee_id: string; name: string; code: string };
export type AttendanceMonthStatus = "Open" | "Approved" | "Locked";
export type AttendanceMonth = {
  month: string; through: string; status: AttendanceMonthStatus; revision: string;
  approved_at: string | null; locked_at: string | null; legacy: boolean; can_approve: boolean; rows: AttendanceMonthRow[];
};
export function isAttendanceMonth(value: unknown): value is string {
  return typeof value === "string" && /^(20|21)\d{2}-(0[1-9]|1[0-2])$/.test(value);
}
export function monthlyTotals(rows: AttendanceMonthRow[]) {
  return Object.fromEntries(attendanceColumns.map(([key]) => [key, rows.reduce((sum, row) => sum + row[key], 0)]));
}
export function attendanceExportRows(rows: AttendanceMonthRow[]) {
  return rows.map((row) => [row.code, row.name, ...attendanceColumns.map(([key]) => row[key])]);
}
