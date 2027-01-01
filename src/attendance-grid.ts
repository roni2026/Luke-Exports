import type { AttendanceMonthStatus } from "./attendance-month.ts";
import { attendanceDate, attendanceStatuses, type AttendanceStatus } from "./saved-attendance.ts";
import { leaveId } from "./saved-leave.ts";

export const gridCodes = ["P", "A", "HD", "WO", "H"] as const;
export const gridLimit = 1000;
export type GridEmployee = { id: string; name: string; code: string };
export type GridCell = { employee_id: string; work_date: string; status: AttendanceStatus };
export type GridProblem = "employee" | "legacy" | "leave" | "clocks";
export type GridReviewCell = GridCell & { previous: AttendanceStatus | null; problem: GridProblem | null };
export type GridResult = { cells: number; days: number };
export type GridSnapshot = {
  people: GridEmployee[]; revision: string; status: AttendanceMonthStatus; through: string;
  latest: (GridResult & { at: string }) | null;
};

export function gridDates(month: string) {
  const year = Number(month.slice(0, 4)), index = Number(month.slice(5));
  return Array.from({ length: new Date(Date.UTC(year, index, 0)).getUTCDate() }, (_, i) =>
    `${month}-${String(i + 1).padStart(2, "0")}`);
}

export function validateGridCells(value: unknown, month: string, today: string): GridCell[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > gridLimit) return null;
  const rows: GridCell[] = [], seen = new Set<string>(), counts = new Map<string, number>();
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const { employee_id, work_date, status } = item;
    if (!leaveId(employee_id) || !attendanceDate(work_date) || !work_date.startsWith(`${month}-`)
        || work_date > today || !attendanceStatuses.includes(status)) return null;
    const key = `${work_date}:${employee_id.toLowerCase()}`;
    const count = (counts.get(work_date) ?? 0) + 1;
    if (seen.has(key) || count > 500) return null;
    seen.add(key);
    counts.set(work_date, count);
    rows.push({ employee_id: employee_id.toLowerCase(), work_date, status });
  }
  return rows;
}

export function buildGridDraft(lines: { number: number; code: string; statuses: string[] }[], dates: string[],
  people: GridEmployee[], through: string) {
  const codes = new Map<string, GridEmployee | null>(), seen = new Set<string>();
  for (const person of people) {
    const key = person.code.trim().toUpperCase();
    codes.set(key, codes.has(key) ? null : person);
  }
  const rows: GridCell[] = [], issues: string[] = [], dayCounts = new Map<string, number>();
  for (const line of lines) {
    if (!line.statuses.some(Boolean)) continue;
    const person = codes.get(line.code.trim().toUpperCase());
    if (!person) { issues.push(`Row ${line.number}: employee code is missing, unknown or ambiguous.`); continue; }
    if (seen.has(person.id)) { issues.push(`Row ${line.number}: repeated employee code.`); continue; }
    seen.add(person.id);
    line.statuses.forEach((raw, i) => {
      if (!raw) return;
      const work_date = dates[i];
      const status = attendanceStatuses.find((name, idx) => [name.toUpperCase(), gridCodes[idx]].includes(raw.toUpperCase()));
      if (!status || !work_date || work_date > through) {
        issues.push(`Row ${line.number} · ${work_date ?? "unknown date"}: ${!status ? "use a supported attendance status." : "enter only dates through the current day."}`);
        return;
      }
      dayCounts.set(work_date, (dayCounts.get(work_date) ?? 0) + 1);
      rows.push({ employee_id: person.id, work_date, status });
    });
  }
  if (!rows.length && !issues.length) issues.push("Enter at least one attendance status.");
  if (rows.length > gridLimit) issues.push(`Use no more than ${gridLimit.toLocaleString("en-IN")} filled cells per workbook.`);
  for (const [date, count] of dayCounts) if (count > 500) issues.push(`${date}: use no more than 500 cells per date.`);
  return { rows, issues };
}
