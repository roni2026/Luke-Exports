import "server-only";
import { client } from "../access";
import type { LeaveSnapshot } from "../../saved-leave";

export async function loadLeave(actor: string, employee: string | null, year: number): Promise<LeaveSnapshot | null> {
  const { data, error } = await client(undefined, true).rpc("read_staff_leave", {
    p_actor: actor, p_employee: employee, p_year: year,
  });
  return !error && data && Array.isArray(data.employees) && Array.isArray(data.credits) &&
    Array.isArray(data.requests) && typeof data.legacy === "boolean" ? data as LeaveSnapshot : null;
}
