"use server";

import { client } from "../../access";
import { rosterIdentity } from "../../roster/data";
import { indiaDate } from "../../../preview";
import { attendanceDate } from "../../../saved-attendance";
import { leaveId } from "../../../saved-leave";
import { loadCompOff } from "./data";

export async function changeCompOff(day: string, employee: string, dayRevision: string, scheduleRevision: string,
  revision: string, kind: "grant" | "reverse", form: FormData) {
  const actor = await rosterIdentity();
  if (!actor) return { message: "Sign in as HR to change comp-off credits." } as const;
  if (!attendanceDate(day) || day > indiaDate() || ![employee, dayRevision, scheduleRevision, revision].every(leaveId) ||
    (kind !== "grant" && kind !== "reverse") || !(form instanceof FormData))
    return { message: "Check the work date and employee selection." } as const;
  const units = kind === "grant" ? form.get("units") : null;
  const reason = form.get("reason");
  if ((kind === "grant" && units !== "1" && units !== "2") ||
    typeof reason !== "string" || !reason.trim() || reason.trim().length > 240)
    return { message: "Choose a valid credit amount and enter a reason (up to 240 characters)." } as const;
  const { error } = await client(undefined, true).rpc("save_staff_comp_off", {
    p_actor: actor.id, p_employee: employee, p_day: day, p_day_revision: dayRevision, p_schedule_revision: scheduleRevision,
    p_revision: revision, p_kind: kind, p_half_units: units === null ? null : Number(units), p_reason: reason.trim(),
  });
  if (error) {
    const messages: Record<string, string> = {
      "42501": "Your HR access is no longer active.",
      "22023": "Check the date, credit amount and reason.",
      "40001": "The attendance, schedule or credit changed. Reload before trying again.",
      P6001: "This month is approved or locked. No credits were changed.",
      PA001: "This entry is no longer eligible. Reload and check attendance, schedule, overtime and existing credits.",
      PB002: "This credit is booked as leave. Cancel the approved request in Saved leave before reversing the credit.",
    };
    return { message: messages[error.code] ?? "Could not confirm the change. Reload to check the register." } as const;
  }
  return { snapshot: await loadCompOff(actor.id, day) } as const;
}
