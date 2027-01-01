"use server";

import { client } from "../../access";
import { rosterIdentity } from "../../roster/data";
import { isAttendanceMonth } from "../../../attendance-month";
import { validateGridCells, type GridResult, type GridReviewCell } from "../../../attendance-grid";
import { leaveId } from "../../../saved-leave";
import { indiaDate } from "../../../preview";
import { loadGrid } from "./data";

const errors: Record<string, string> = {
  "42501": "Your HR access is no longer active.",
  "40001": "Attendance or approved leave changed. Reload this month and review the workbook again.",
  "22023": "Check that cells use unique employee codes and valid dates and statuses in the selected month.",
  P6001: "The month is approved or locked. No entries were changed.",
  P7001: "Some cells can no longer be imported. Reload this month and review the workbook again.",
  P9003: "This import would invalidate saved overtime. No attendance entries were changed.",
  PA002: "This import would invalidate a comp-off credit. No attendance entries were changed.",
};

export async function reviewGrid(month: string, revision: string, raw: unknown) {
  const actor = await rosterIdentity();
  if (!actor) return { message: "Sign in as HR to review saved attendance." } as const;
  const rows = isAttendanceMonth(month) && validateGridCells(raw, month, indiaDate());
  if (!rows || !leaveId(revision)) return { message: "Check the selected month and cells." } as const;
  const { data, error } = await client(undefined, true).rpc("review_staff_attendance_grid", {
    p_actor: actor.id, p_month: `${month}-01`, p_revision: revision, p_cells: rows,
  });
  return !error && Array.isArray(data) ? { cells: data as GridReviewCell[] } as const :
    { message: errors[error?.code ?? ""] ?? "Could not review the workbook. Reload and try again." } as const;
}

export async function saveGrid(month: string, revision: string, batch: string, raw: unknown) {
  const actor = await rosterIdentity();
  if (!actor) return { message: "Sign in as HR to save attendance." } as const;
  const rows = isAttendanceMonth(month) && validateGridCells(raw, month, indiaDate());
  if (!rows || !leaveId(revision) || !leaveId(batch)) return { message: "Check the selected month and cells." } as const;
  const { data, error } = await client(undefined, true).rpc("save_staff_attendance_grid", {
    p_actor: actor.id, p_month: `${month}-01`, p_revision: revision, p_batch: batch, p_cells: rows,
  });
  if (error || typeof data?.cells !== "number" || typeof data?.days !== "number")
    return { message: errors[error?.code ?? ""] ?? "Could not confirm the save. Check the saved month before retrying." } as const;
  return { saved: data as GridResult, snapshot: await loadGrid(actor.id, month) } as const;
}
