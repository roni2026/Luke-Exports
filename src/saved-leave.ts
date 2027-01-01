export const balanceTypes = { CL: "Casual leave", SL: "Sick leave", EL: "Earned leave" } as const;
export const leaveTypes = { ...balanceTypes, CO: "Comp-off" } as const;
export type LeaveCode = keyof typeof leaveTypes;
type BalanceCode = keyof typeof balanceTypes;
export type LeaveStatus = "Pending" | "Approved" | "Rejected" | "Cancelled";
export type LeaveEmployee = { id: string; name: string; code: string; status: "Active" | "Left" };
export type SavedCredit = { id: string; code: BalanceCode; effective_on: string; days: number; reason: string };
export type SavedRequest = {
  id: string; code: LeaveCode; from_date: string; to_date: string; days: number; reason: string;
  status: LeaveStatus; decisions: { status: LeaveStatus; at: string }[];
};
export type LeaveSnapshot = {
  employees: LeaveEmployee[]; credits: SavedCredit[]; requests: SavedRequest[]; legacy: boolean;
  comp_off?: { earned_half_units: number; booked_half_units: number };
};

export function annualBalance(snapshot: Pick<LeaveSnapshot, "requests" | "credits">, code: BalanceCode) {
  const credited = snapshot.credits.reduce((sum, row) => sum + (row.code === code ? row.days : 0), 0);
  const booked = snapshot.requests.reduce((sum, row) => sum + (row.code === code && row.status === "Approved" ? row.days : 0), 0);
  return { credited, booked, unbooked: credited - booked };
}

export function leaveYear(value: unknown) {
  return typeof value === "string" && /^(20|21)\d{2}$/.test(value) ? Number(value) : null;
}

export function leaveId(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
}
