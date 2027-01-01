"use server";

import { client } from "../../access";
import { rosterIdentity } from "../../roster/data";
import { attendanceDate } from "../../../saved-attendance";
import { leaveId } from "../../../saved-leave";
import { elapsedOvertime } from "../../../saved-overtime";
import { indiaDate } from "../../../preview";
import { loadOvertime } from "./data";

export async function changeOvertime(day: string, id: string, dayRevision: string, revision: string, kind: string, form: FormData | null) {
  const actor = await rosterIdentity();
  if (!actor) return { message: "Sign in as HR to change overtime." } as const;
  if (!attendanceDate(day) || day > indiaDate() || !leaveId(id) || !leaveId(dayRevision) || !leaveId(revision) ||
    !["save", "remove"].includes(kind)) return { message: "Select a valid date and attendance entry." } as const;
  let input = {};
  if (kind === "save") {
    const start = form?.get("start"), end = form?.get("end"), reason = form?.get("reason");
    if (!elapsedOvertime(start, end) || typeof reason !== "string" || !reason.trim() || reason.trim().length > 240)
      return { message: "Enter a same-day time interval and a reason (up to 240 characters)." } as const;
    input = { start, end, reason: reason.trim() };
  }
  const { error } = await client(undefined, true).rpc("save_staff_overtime", {
    p_actor: actor.id, p_employee: id, p_day: day, p_day_revision: dayRevision, p_revision: revision, p_kind: kind, p_input: input,
  });
  if (error) {
    const messages: Record<string, string> = {
      "42501": "Your HR access is no longer active.",
      "22023": "Check the interval, reason and attendance date.",
      "40001": "Attendance or overtime changed. Reload and review the latest values.",
      P6001: "This month is approved or locked. Overtime was not changed.",
      P9001: "The attendance is not eligible for overtime on this date.",
      P9002: "Overtime must be inside the saved clock-in and clock-out times and must already have ended.",
      PA002: "Comp-off is already credited for this employee and date. Reverse it before recording overtime.",
    };
    return { message: messages[error.code] ?? "Could not confirm the change. Reload to check saved overtime." } as const;
  }
  return { snapshot: await loadOvertime(actor.id, day) } as const;
}
