import type { AttendanceMonthStatus } from "./attendance-month.ts";

export type OvertimeProblem = "employee" | "legacy" | "leave" | "attendance";
export type OvertimeEntry = { start: string; end: string; minutes: number; reason: string };
export type OvertimePerson = {
  id: string; name: string; code: string; clock_in: string; clock_out: string; status: string;
  problem: OvertimeProblem | null; revision: string; entry: OvertimeEntry | null;
};
export type OvertimeDay = {
  month_status: AttendanceMonthStatus;
  day_revision: string;
  people: OvertimePerson[];
  month_days: { work_date: string; entries: number; minutes: number }[];
};

export function elapsedOvertime(start: unknown, end: unknown) {
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (typeof start !== "string" || typeof end !== "string" || !clock.test(start) || !clock.test(end) || start >= end) return null;
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  return minutes(end) - minutes(start);
}

export function readableMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60), remainder = minutes % 60;
  return hours ? `${hours}h${remainder ? ` ${remainder}m` : ""}` : `${remainder}m`;
}
