import "server-only";
import { client } from "../../access";
import type { OvertimeDay } from "../../../saved-overtime";

export async function loadOvertime(actor: string, day: string): Promise<OvertimeDay | null> {
  const { data, error } = await client(undefined, true).rpc("read_staff_overtime", { p_actor: actor, p_day: day });
  return !error && data && Array.isArray(data.people) && Array.isArray(data.month_days) &&
    typeof data.day_revision === "string" ? data as OvertimeDay : null;
}
