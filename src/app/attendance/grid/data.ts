import "server-only";
import { client } from "../../access";
import type { GridSnapshot } from "../../../attendance-grid";

export async function loadGrid(actor: string, month: string): Promise<GridSnapshot | null> {
  const { data, error } = await client(undefined, true).rpc("read_staff_attendance_grid", { p_actor: actor, p_month: `${month}-01` });
  return !error && data && typeof data.revision === "string" && Array.isArray(data.people) ? data as GridSnapshot : null;
}
