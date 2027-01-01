"use server";

import { client } from "../access";
import { rosterIdentity } from "../roster/data";
import { indiaDate } from "../../preview";
import { attendanceDate, attendanceEntry } from "../../saved-attendance";
import { leaveId } from "../../saved-leave";
import { loadAttendance } from "./data";

export async function saveAttendance(day: string, revision: string, batch: string, source: string, raw: unknown) {
  const actor = await rosterIdentity();
  if (!actor) return { message: "Sign in as HR to save attendance." } as const;
  if (!attendanceDate(day) || day > indiaDate() || !leaveId(revision) || !leaveId(batch) ||
    !["manual", "workbook", "undo"].includes(source)) return { message: "Invalid attendance operation." } as const;
  if (source !== "undo" && (!Array.isArray(raw) || raw.length < 1 || raw.length > 500))
    return { message: "Use between 1 and 500 attendance rows." } as const;
  const rows = source === "undo" ? [] : (raw as unknown[]).map(attendanceEntry);
  if (rows.some((row) => !row) || new Set(rows.map((row) => row?.employee_id.toLowerCase())).size !== rows.length)
    return { message: "Check that each employee appears once and every row has valid entries." } as const;
  const { data, error } = await client(undefined, true).rpc("save_staff_attendance", {
    p_actor: actor.id, p_day: day, p_revision: revision, p_batch: batch, p_source: source, p_rows: rows,
  });
  if (error) {
    const messages: Record<string, string> = {
      "42501": "Your HR access is no longer active.",
      "40001": "This day or batch changed. Reload the page and review the latest entries.",
      "23505": "This batch changed. Reload the page and review the latest entries.",
      "22023": "Check the date and all attendance entries.",
      "23514": "Check the status, clock times and remarks.",
      P5001: "An employee is no longer eligible for attendance on this date. Reload before trying again.",
      P5002: "There is approved leave for an employee on this date. No attendance entries were changed.",
      P5003: "A legacy attendance or leave record needs review. No attendance entries were changed.",
      P6001: "This attendance month is approved or locked. No attendance entries were changed.",
      P9003: "This change would invalidate saved overtime. Correct or remove the overtime entry first.",
      PA002: "This change would invalidate a comp-off credit. Reverse it in the comp-off register first.",
      PB003: "This change would restore work attendance on approved comp-off leave. No attendance entries were changed.",
    };
    return { message: messages[error.code] ?? "Could not confirm the change. Check saved attendance before retrying." } as const;
  }
  return { count: Number(data), snapshot: await loadAttendance(actor.id, day) } as const;
}
