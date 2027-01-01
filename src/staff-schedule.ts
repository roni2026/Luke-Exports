export const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export type ShiftTemplate = { id: string; name: string; starts_at: string; ends_at: string; weekly_off: number[] };
export type PlannedShift = { source: "legacy" | "override" | "recurring"; shift: ShiftTemplate | null; off: boolean };
export type ScheduleSnapshot = {
  people: { id: string; name: string; code: string; active: boolean }[];
  templates: ShiftTemplate[];
  selection: {
    id: string; can_edit: boolean; effective: PlannedShift | null; revision: string;
    override: { shift_id: string | null } | null; at_date: { shift_id: string | null } | null;
    recurring: { starts_on: string; shift_id: string | null; current_employment: boolean }[];
  } | null;
};

export function validShift(name: unknown, start: unknown, end: unknown, off: unknown) {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  return typeof name === "string" && name.trim().length >= 1 && name.trim().length <= 60 &&
    typeof start === "string" && typeof end === "string" && time.test(start) && time.test(end) && start !== end &&
    Array.isArray(off) && off.length <= 6 && new Set(off).size === off.length &&
    off.every((day) => Number.isInteger(day) && day >= 0 && day <= 6);
}

export function shiftHours(shift: ShiftTemplate) {
  return `${shift.starts_at}–${shift.ends_at}${shift.ends_at < shift.starts_at ? " next day" : ""} IST`;
}

export function scheduleLabel(plan?: PlannedShift | null) {
  if (!plan) return "No saved shift";
  if (plan.source === "legacy") return "Legacy schedule · not managed here";
  if (plan.off) return plan.source === "override" ? "Day off · date override" : `Weekly off · ${plan.shift?.name ?? "Recurring shift"}`;
  return plan.shift ? `${plan.shift.name} · ${shiftHours(plan.shift)}${plan.source === "override" ? " · date override" : ""}` : "No saved shift";
}

export function scheduleHorizon(day: string) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 366 * 86400000).toISOString().slice(0, 10);
}
