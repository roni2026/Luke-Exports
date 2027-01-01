"use server";

import { client } from "../access";
import { rosterIdentity } from "../roster/data";
import { normalDate } from "../../master";
import { balanceTypes, leaveId, leaveTypes, leaveYear } from "../../saved-leave";
import { loadLeave } from "./data";

export async function saveLeave(employee: string, year: number, form: FormData) {
  const actor = await rosterIdentity();
  if (!actor) return { message: "Sign in as HR to change saved leave." } as const;
  if (!(form instanceof FormData)) return { message: "Enter a valid leave request or credit." } as const;
  const id = form.get("id"), action = form.get("action");
  if (!leaveId(employee) || !leaveYear(String(year)) || !leaveId(id))
    return { message: "Select an employee and calendar year." } as const;
  let input: Record<string, string | number> = { id };
  if (action === "credit" || action === "request") {
    const code = form.get("code"), reason = form.get("reason"), rawFrom = form.get("from");
    const rawTo = code === "CO" && !form.has("to") ? rawFrom : form.get("to");
    const dateInYear = (value: FormDataEntryValue | null): value is string =>
      typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && value.startsWith(`${year}-`) && normalDate(value) === value;
    if (typeof code !== "string" || !Object.hasOwn(action === "credit" ? balanceTypes : leaveTypes, code) || typeof reason !== "string" ||
      !reason.trim() || reason.trim().length > 500 || !dateInYear(rawFrom) ||
      (action === "request" && (!dateInYear(rawTo) || rawFrom > rawTo)))
      return { message: "Enter a leave type, reason and valid dates in the selected calendar year." } as const;
    if (code === "CO" && rawFrom !== rawTo)
      return { message: "Comp-off requests cover one whole day at a time." } as const;
    input = { ...input, code, reason: reason.trim(), from: rawFrom };
    if (action === "request" && typeof rawTo === "string") input.to = rawTo;
    if (action === "credit") {
      const raw = form.get("days"), days = typeof raw === "string" ? Number(raw) : NaN;
      if (!(days > 0 && days <= 366 && Number.isInteger(days * 2)))
        return { message: "Enter a credit between 0.5 and 366 days, in half-day increments." } as const;
      input.days = days;
    }
  } else if (action === "decision") {
    const expected = form.get("expected"), status = form.get("status");
    if (typeof status !== "string" || !(expected === "Pending" && ["Approved", "Rejected", "Cancelled"].includes(status)
      || expected === "Approved" && status === "Cancelled"))
      return { message: "Choose an available request decision." } as const;
    input = { ...input, status, expected: String(expected) };
  } else {
    return { message: "Unknown leave action." } as const;
  }
  const { error } = await client(undefined, true).rpc("save_staff_leave", {
    p_actor: actor.id, p_employee: employee, p_action: action, p_input: input,
  });
  if (error) {
    const messages: Record<string, string> = {
      "42501": "Your HR access is no longer active.",
      "22023": "This entry is invalid for the employee, dates, or request status.",
      "40001": "This record changed. Reload the page before trying again.",
      "23505": "This record changed. Reload the page before trying again.",
      P4001: "The dates overlap a pending or approved request.",
      P4002: "Not enough credited days are available on the requested dates. Later credits cannot fund earlier leave.",
      P4003: "Legacy leave for this employee and year needs review first.",
      P6001: "This change would affect approved or locked attendance. The leave request was not changed.",
      P9004: "Saved overtime overlaps this request. Correct or remove it in the overtime register before approval.",
      PA002: "A comp-off credit overlaps this request. Reverse it in the comp-off register before approval.",
      PB001: "Comp-off requests cover one whole day at a time.",
      PB003: "Saved work attendance conflicts with this comp-off date. Review attendance before approving.",
    };
    return { message: messages[error.code] ?? "Could not confirm the save. Check the records before submitting again." } as const;
  }
  return { snapshot: await loadLeave(actor.id, employee, year) } as const;
}
