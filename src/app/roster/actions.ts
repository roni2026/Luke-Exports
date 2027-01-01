"use server";

import { audit, client } from "../access";
import { indiaDate } from "../../preview";
import { validateRosterImport, type SaveResult } from "../../roster";
import { loadRoster, rosterIdentity } from "./data";

async function save(version: string, kind: "roster_import" | "roster_mapping", input: unknown): Promise<SaveResult> {
  const identity = await rosterIdentity();
  if (!identity) return { message: "Your HR session has ended or does not have access. Sign in again." };
  const current = await loadRoster(identity.id);
  if ("message" in current) return current;
  if (current.snapshot.version !== version) return { message: "The roster changed. Reload the page before reviewing again." };
  let changes;
  if (kind === "roster_import") {
    try {
      changes = validateRosterImport(input, current.snapshot.rows, indiaDate());
      if (current.snapshot.rows.length + changes.filter((row) => !row.id).length > 1000)
        return { message: "This import would exceed the 1,000-record staging roster limit." };
    } catch (error) {
      return { message: error instanceof Error ? error.message : "Invalid employee rows." };
    }
  } else {
    const ids = new Set(current.snapshot.rows.map((row) => row.id));
    if (!Array.isArray(input) || input.length > 250 || input.some(
      (x) => !x || !ids.has(x.id) || (x.manager_id !== null && !ids.has(x.manager_id)),
    )) return { message: "Select existing employees before saving reporting links." };
    changes = input.map(({ id, manager_id }) => ({ id, manager_id }));
  }
  if (!changes.length) return current;
  const { error } = await client(undefined, true).rpc("save_staff_roster", {
    p_actor: identity.id, p_version: version, p_kind: kind,
    p_changes: changes, p_request: crypto.randomUUID(),
  });
  if (error?.code === "40001") return { message: "The roster changed. Reload the page before reviewing again." };
  if (error?.code === "23514" && kind === "roster_mapping")
    return { message: "This link would create a circular reporting chain. Nothing was saved." };
  if (error) {
    const reference = audit("roster_save_failed", identity.id, true);
    return { message: `The save could not be confirmed. Reload before retrying. Reference: ${reference}` };
  }
  return loadRoster(identity.id);
}

export async function importRoster(version: string, rows: unknown): Promise<SaveResult> {
  return save(version, "roster_import", rows);
}

export async function saveReporting(version: string, changes: unknown): Promise<SaveResult> {
  return save(version, "roster_mapping", changes);
}
