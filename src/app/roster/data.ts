import "server-only";
import { cookies } from "next/headers";
import { audit, client, configured, currentIdentity, sessionCookie } from "../access";
import type { Snapshot } from "../../roster";

export async function rosterIdentity() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!configured()) return null;
  const identity = await currentIdentity(token);
  return identity?.role === "hr" ? identity : null;
}

export async function loadRoster(actor: string): Promise<{ snapshot: Snapshot } | { message: string }> {
  const { data, error } = await client(undefined, true).rpc("read_staff_roster", { p_actor: actor });
  if (error || !data || !Array.isArray(data.rows) || typeof data.version !== "string") {
    const reference = audit("roster_read_failed", actor, true);
    return { message: `Could not load the saved roster. Reference: ${reference}` };
  }
  if (data.rows.length > 1000) return { message: "This staging roster exceeds the 1,000-record workspace limit." };
  return { snapshot: data as Snapshot };
}
