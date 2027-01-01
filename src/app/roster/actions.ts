"use server";

import { audit, client } from "../access";
import { indiaDate } from "../../preview";
import { validateRosterImport, type SaveResult } from "../../roster";
import { splitPrivateRows, type PrivateProfile } from "../../roster-private";
import { loadRoster, rosterIdentity } from "./data";
import { decryptProfile, encryptImport } from "./private-data";

async function save(version: string, kind: "roster_import" | "roster_mapping", input: unknown, confirmDuplicates = false): Promise<SaveResult> {
  const identity = await rosterIdentity();
  if (!identity) return { message: "Your HR session has ended or does not have access. Sign in again." };
  const current = await loadRoster(identity.id);
  if ("message" in current) return current;
  if (current.snapshot.version !== version) return { message: "The roster changed. Reload the page before reviewing again." };
  let changes;
  let protectedImport: ReturnType<typeof encryptImport> = null;
  if (kind === "roster_import") {
    try {
      const split = splitPrivateRows(input);
      changes = validateRosterImport(split.map((row) => row.core), current.snapshot.rows, indiaDate());
      if (current.snapshot.rows.length + changes.filter((row) => !row.id).length > 1000)
        return { message: "This import would exceed the 1,000-record staging roster limit." };
      protectedImport = encryptImport(changes, split);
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
  const db = client(undefined, true);
  const request = crypto.randomUUID();
  const { error } = protectedImport
    ? await db.rpc("save_staff_master", {
      p_actor: identity.id, p_version: version, p_core: changes,
      p_private: protectedImport.changes, p_key_id: protectedImport.key,
      p_confirm_duplicates: confirmDuplicates === true, p_request: request,
    })
    : await db.rpc("save_staff_roster", {
      p_actor: identity.id, p_version: version, p_kind: kind,
      p_changes: changes, p_request: request,
    });
  if (error?.code === "40001") return { message: "The roster changed. Reload the page before reviewing again." };
  if (error?.code === "23514" && kind === "roster_mapping")
    return { message: "This link would create a circular reporting chain. Nothing was saved." };
  if (protectedImport && error?.code === "P0002")
    return { message: "A PAN, Aadhaar, UAN, or account number matches another record. Nothing was saved. Review before confirming again.", duplicate: true };
  if (protectedImport && error?.code === "P0003")
    return { message: "This batch would overwrite a legacy statutory, bank, or salary record. Nothing was saved. Remove those sections or review the legacy data first." };
  if (protectedImport && error?.code === "P0004")
    return { message: "The staging encryption key does not match this roster. Nothing was saved." };
  if (protectedImport && error?.code === "P0005")
    return { message: "An automatically matched employee has different statutory identifiers. Enter the correct employee code and review the row. Nothing was saved." };
  if (error) {
    const reference = audit("roster_save_failed", identity.id, true);
    return { message: `The save could not be confirmed. Reload before retrying. Reference: ${reference}` };
  }
  return loadRoster(identity.id);
}

export async function importRoster(version: string, rows: unknown, confirmDuplicates = false): Promise<SaveResult> {
  return save(version, "roster_import", rows, confirmDuplicates);
}

export async function saveReporting(version: string, changes: unknown): Promise<SaveResult> {
  return save(version, "roster_mapping", changes);
}

export async function readPrivateProfile(id: string): Promise<{ profile: PrivateProfile } | { message: string }> {
  const identity = await rosterIdentity();
  if (!identity) return { message: "Sign in as an active HR user to open private information." };
  if (typeof id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
    return { message: "Employee not found." };
  const { data, error } = await client(undefined, true).rpc("read_staff_master_private", {
    p_actor: identity.id, p_employee: id, p_request: crypto.randomUUID(),
  });
  if (!error && !data) return { message: "Employee not found." };
  try {
    if (!error) return { profile: decryptProfile(data) };
  } catch {
    // Do not put database content or cryptographic errors in diagnostic output.
  }
  const reference = audit("roster_private_read_failed", identity.id, true);
  return { message: `Private fields could not be opened. Reference: ${reference}` };
}
