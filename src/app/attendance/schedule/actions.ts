"use server";

import { client } from "../../access";
import { rosterIdentity } from "../../roster/data";
import { attendanceDate } from "../../../saved-attendance";
import { leaveId } from "../../../saved-leave";
import { validShift } from "../../../staff-schedule";
import { loadSchedule } from "./data";

const messages: Record<string, string> = {
  "42501": "Your HR access is no longer active.",
  "22023": "Check the shift, date and scheduling window.",
  "40001": "This employee’s schedule changed. Reload before trying again.",
  "23505": "A shift with this name already exists.",
  P8001: "This employee is not eligible to be scheduled on that date.",
  P8002: "This date has a legacy assignment. It was not changed.",
  PA002: "This change would invalidate a comp-off credit. Reverse it in the comp-off register first.",
};

export async function createShift(day: string, employee: string | null, form: FormData) {
  const actor = await rosterIdentity();
  if (!actor) return { message: "Sign in as HR to create shifts." } as const;
  const name = form.get("name"), start = form.get("start"), end = form.get("end");
  const off = form.getAll("off").map((value) => typeof value === "string" && /^[0-6]$/.test(value) ? Number(value) : NaN);
  if (!attendanceDate(day) || (employee !== null && !leaveId(employee)) || !validShift(name,start,end,off))
    return { message: "Enter a name, two different clock times and up to six weekly off days." } as const;
  const { error } = await client(undefined, true).rpc("create_staff_shift", {
    p_actor: actor.id, p_name: String(name).trim(), p_start: start, p_end: end, p_off: off,
  });
  if (error) return { message: messages[error.code] ?? "Could not confirm the shift was created. Reload to check." } as const;
  return { snapshot: await loadSchedule(actor.id, employee, day) } as const;
}

export async function saveSchedule(day: string, employee: string, revision: string, kind: string, shift: string | null) {
  const actor = await rosterIdentity();
  if (!actor) return { message: "Sign in as HR to change the schedule." } as const;
  if (!attendanceDate(day) || !leaveId(employee) || !leaveId(revision) ||
    !["recurring", "override", "clear_recurring", "clear_override"].includes(kind) ||
    (shift !== null && !leaveId(shift)))
    return { message: "Select a valid employee, date and shift." } as const;
  const { error } = await client(undefined, true).rpc("save_staff_schedule", {
    p_actor: actor.id, p_employee: employee, p_day: day, p_revision: revision, p_kind: kind, p_shift: shift,
  });
  if (error) return { message: messages[error.code] ?? "Could not confirm the schedule change. Reload to check." } as const;
  return { snapshot: await loadSchedule(actor.id, employee, day) } as const;
}
