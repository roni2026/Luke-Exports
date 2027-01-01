import "server-only";

import { client } from "../../access";
import type { AttendanceMonthStatus } from "../../../attendance-month";

type Person = {
  id: string; name: string; code: string; clock_in: string; clock_out: string; status: string;
  off: boolean; off_source: string | null; active: boolean; revision: string; schedule_revision: string;
  problem: "attendance" | "schedule" | "overtime" | "incomplete" | null;
};

export type CompOffDay = {
  month_status: AttendanceMonthStatus;
  day_revision: string;
  people: Person[];
  history: { id: string; employee_id: string; name: string; code: string; half_units: number;
    reason: string; off_source: string; reversal_reason: string | null }[];
  month_days: { work_date: string; half_units: number; entries: number }[];
};

export async function loadCompOff(actor: string, day: string): Promise<CompOffDay | null> {
  const { data, error } = await client(undefined, true).rpc("read_staff_comp_off", { p_actor: actor, p_day: day });
  return !error && data && typeof data.day_revision === "string" &&
    Array.isArray(data.people) && Array.isArray(data.history) && Array.isArray(data.month_days) ? data as CompOffDay : null;
}
