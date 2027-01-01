import "server-only";
import { client } from "../../access";
import type { PlannedShift, ScheduleSnapshot } from "../../../staff-schedule";

export async function loadSchedule(actor: string, employee: string | null, day: string): Promise<ScheduleSnapshot | null> {
  const { data, error } = await client(undefined, true).rpc("read_staff_schedule", { p_actor: actor, p_employee: employee, p_day: day });
  return !error && data && Array.isArray(data.people) && Array.isArray(data.templates) ? data as ScheduleSnapshot : null;
}

export async function loadDaySchedule(actor: string, day: string): Promise<Record<string, PlannedShift> | null> {
  const { data, error } = await client(undefined, true).rpc("read_staff_day_schedule", { p_actor: actor, p_day: day });
  return !error && data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, PlannedShift> : null;
}
