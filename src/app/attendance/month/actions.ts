"use server";

import { client } from "../../access";
import { rosterIdentity } from "../../roster/data";
import { isAttendanceMonth } from "../../../attendance-month";
import { leaveId } from "../../../saved-leave";
import { parseAttendanceMonth } from "./data";

export async function closeAttendanceMonth(month: string, revision: string, target: string) {
  const actor = await rosterIdentity();
  if (!actor) return { message: "Sign in as HR to close attendance." } as const;
  if (!isAttendanceMonth(month) || !leaveId(revision) || !["Approved", "Locked"].includes(target))
    return { message: "Choose a valid attendance month and action." } as const;
  const { data, error } = await client(undefined, true).rpc("close_staff_attendance_month", {
    p_actor: actor.id, p_month: `${month}-01`, p_revision: revision, p_target: target,
  });
  if (error) {
    const messages: Record<string, string> = {
      "42501": "Your HR access is no longer active.",
      "40001": "The month changed since you opened it. Reload and review it again.",
      "22023": "Only a completed month can be approved. Only an approved month can be locked.",
      P6002: "This month contains legacy records. Review them before approval.",
      P6003: "There are no saved attendance or approved leave days to approve.",
    };
    return { message: messages[error.code] ?? "Could not confirm closeout. Reload the report before retrying." } as const;
  }
  const snapshot = parseAttendanceMonth(data);
  return snapshot ? { snapshot } as const : { message: "Reload to check the saved closeout status." } as const;
}
