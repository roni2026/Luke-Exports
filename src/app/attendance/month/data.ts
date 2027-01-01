import "server-only";
import { client } from "../../access";
import type { AttendanceMonth } from "../../../attendance-month";

export function parseAttendanceMonth(data: unknown): AttendanceMonth | null {
  if (!data || typeof data !== "object") return null;
  const result = data as Partial<AttendanceMonth>;
  return Array.isArray(result.rows) && typeof result.revision === "string" &&
    (result.status === "Open" || result.status === "Approved" || result.status === "Locked") ? result as AttendanceMonth : null;
}

export async function loadAttendanceMonth(actor: string, month: string) {
  const { data, error } = await client(undefined, true).rpc("read_staff_attendance_month", {
    p_actor: actor, p_month: `${month}-01`,
  });
  return error ? null : parseAttendanceMonth(data);
}
