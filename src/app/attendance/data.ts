import "server-only";
import { client } from "../access";
import type { AttendanceDay } from "../../saved-attendance";
import type { AttendanceMonthStatus } from "../../attendance-month";

export async function attendanceMonthStatus(actor: string, day: string): Promise<AttendanceMonthStatus | null> {
  const { data, error } = await client(undefined, true).rpc("read_staff_attendance_month_status", {
    p_actor: actor, p_month: `${day.slice(0, 7)}-01`,
  });
  return !error && (data === "Open" || data === "Approved" || data === "Locked") ? data : null;
}

export async function loadAttendance(actor: string, day: string): Promise<AttendanceDay | null> {
  const { data, error } = await client(undefined, true).rpc("read_staff_attendance", { p_actor: actor, p_day: day });
  return !error && data && Array.isArray(data.people) && typeof data.revision === "string" ? data as AttendanceDay : null;
}
