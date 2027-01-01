import "server-only";
import { client } from "../access";
import type { AttendanceDay } from "../../saved-attendance";

export async function loadAttendance(actor: string, day: string): Promise<AttendanceDay | null> {
  const { data, error } = await client(undefined, true).rpc("read_staff_attendance", { p_actor: actor, p_day: day });
  return !error && data && Array.isArray(data.people) && typeof data.revision === "string" ? data as AttendanceDay : null;
}
