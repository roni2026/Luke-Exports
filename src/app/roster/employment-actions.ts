"use server";

import { audit, client } from "../access";
import { changeJob, startEmployee, validate, type Change } from "../../lifecycle";
import { type Fields } from "../../master";
import { indiaDate } from "../../preview";
import { toEmployees, validateRosterImport } from "../../roster";
import { splitPrivateRows } from "../../roster-private";
import { readPrivateProfile } from "./actions";
import { loadRoster, rosterIdentity } from "./data";
import { encryptImport } from "./private-data";

type EventDetails = {
  remarks?: string; reason?: string; item?: string; done?: boolean;
  previous_joining?: string; previous_leaving?: string; manager_name?: string;
  previous_designation?: string; designation?: string;
  previous_department?: string; department?: string;
  previous_grade?: string; grade?: string; previous_location?: string; location?: string;
};
export type EmploymentState = {
  step: number | null; tasks: string[];
  history: { id: string; date: string; event: string; details: EventDetails | null }[];
};
const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

async function employmentState(actor: string, id: string): Promise<{ state: EmploymentState } | { message: string }> {
  const { data, error } = await client(undefined, true).rpc("read_staff_employment", { p_actor: actor, p_employee: id });
  if (error || !data) return { message: "Employment history could not be loaded." } as const;
  return { state: data as EmploymentState };
}

export async function readEmployment(id: string): Promise<{ state: EmploymentState } | { message: string }> {
  const actor = await rosterIdentity();
  if (!actor || !validId(id)) return { message: "Sign in as HR to open employment details." } as const;
  return employmentState(actor.id, id);
}

export async function readDraft(id: string) {
  const actor = await rosterIdentity();
  if (!actor || !validId(id)) return { message: "Sign in as HR to resume a draft." } as const;
  const roster = await loadRoster(actor.id);
  if ("message" in roster) return { message: roster.message };
  if (!roster.snapshot.rows.some((row) => row.id === id && row.status === "Draft"))
    return { message: "This registration draft is no longer available." };
  const [employment, privateData] = await Promise.all([employmentState(actor.id, id), readPrivateProfile(id)]);
  if ("message" in employment || "message" in privateData)
    return { message: "The saved draft could not be opened." };
  const pay = privateData.profile.pay[0];
  return {
    fields: { ...privateData.profile.statutory, ...privateData.profile.bank, ...pay?.fields,
      ...(pay ? { "Effective Date": pay.effective } : {}) },
    step: employment.state.step ?? 0,
  };
}

function saveProblem(code: string | undefined, actor: string): { message: string; duplicate?: true } {
  if (code === "40001") return { message: "The roster changed. Reload and review the record before trying again." };
  if (code === "P0002") return { message: "A saved record shares a statutory or bank identifier. Review before confirming again.", duplicate: true };
  if (code === "P0003") return { message: "This employee has a legacy private record. Nothing was saved." };
  if (code === "P0004") return { message: "The encryption key does not match. Nothing was saved." };
  if (code === "23514") return { message: "The change would create an invalid reporting link. Nothing was saved." };
  if (code === "22023" || code === "22007") return { message: "Check the required fields, dates and reporting manager." };
  const reference = audit("roster_lifecycle_failed", actor, true);
  return { message: `The save could not be confirmed. Reload before retrying. Reference: ${reference}` };
}

export async function saveEmployment(version: string, id: string, kind: Change | "Checklist", input: unknown, manager: string | null) {
  const actor = await rosterIdentity();
  if (!actor || !validId(id) || (manager !== null && !validId(manager))) return { message: "Sign in as HR and select a saved employee." };
  const roster = await loadRoster(actor.id);
  if ("message" in roster) return roster;
  if (roster.snapshot.version !== version) return saveProblem("40001", actor.id);
  const rows = roster.snapshot.rows;
  const index = rows.findIndex((row) => row.id === id);
  const managerIndex = manager ? rows.findIndex((row) => row.id === manager) : undefined;
  if (index < 0 || managerIndex === -1 || !input || typeof input !== "object" || Array.isArray(input))
    return { message: "Check the selected employees and fields." };
  const values = input as Record<string, unknown>;
  if (kind !== "Checklist") {
    if (!["Transfer", "Promotion", "Remove employee", "Rehire"].includes(kind) || Object.keys(values).length > 8
      || Object.values(values).some((v) => typeof v !== "string" || v.length > 500))
      return { message: "Invalid employment change." };
    try {
      changeJob(toEmployees(rows), index, kind, values as Fields, managerIndex, indiaDate());
    } catch (error) {
      return { message: error instanceof Error ? error.message : "Check the employment change." };
    }
  } else if (typeof values.item !== "string" || typeof values.done !== "boolean") return { message: "Invalid checklist update." };
  const { error } = await client(undefined, true).rpc("save_staff_employment", {
    p_actor: actor.id, p_version: version, p_employee: id, p_kind: kind,
    p_values: kind === "Checklist" ? { item: values.item, done: values.done } : values,
    p_manager: manager, p_request: crypto.randomUUID(),
  });
  if (error) return saveProblem(error.code, actor.id);
  return loadRoster(actor.id);
}

export async function saveRegistration(
  version: string, id: string | null, input: unknown, manager: string | null,
  step: number, confirm: boolean, confirmDuplicates: boolean,
) {
  const actor = await rosterIdentity();
  if (!actor || (id !== null && !validId(id)) || (manager !== null && !validId(manager))
    || !Number.isInteger(step) || step < 0 || step > 5 || typeof confirm !== "boolean")
    return { message: "Sign in as HR and check the registration." };
  const loaded = await loadRoster(actor.id);
  if ("message" in loaded) return loaded;
  if (loaded.snapshot.version !== version) return saveProblem("40001", actor.id);
  const rows = loaded.snapshot.rows;
  const list = toEmployees(rows);
  const priorIndex = id ? rows.findIndex((row) => row.id === id && row.status === "Draft") : -1;
  if (id && priorIndex < 0) return { message: "Only a saved registration draft can be resumed." };
  if (!id && rows.length >= 1000) return { message: "The staging roster already has 1,000 records." };
  const managerIndex = manager ? rows.findIndex((row) => row.id === manager && row.status === "Active") : undefined;
  if (managerIndex === -1 || (managerIndex != null && managerIndex === priorIndex))
    return { message: "Select another active employee as manager." };
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length > 100
    || Object.values(input).some((value) => typeof value !== "string" || value.length > 500))
    return { message: "A registration field is invalid or too long." };
  const fieldInput = Object.fromEntries(Object.entries(input).map(([key, value]) => [key, String(value).trim()])) as Fields;
  const person = priorIndex < 0 ? startEmployee(list) : list[priorIndex];
  const fields: Fields = { ...fieldInput, "Employee Code": person.code, Status: "Draft",
    "Reporting Manager": managerIndex == null ? "" : list[managerIndex].name };
  if (!fields["Full Name"]) return { message: "Enter a name before saving the draft." };
  if (fields.PAN) fields.PAN = fields.PAN.toUpperCase();
  if (fields.IFSC) fields.IFSC = fields.IFSC.toUpperCase();
  if (fields.Aadhaar) fields.Aadhaar = fields.Aadhaar.replace(/\s/g, "");
  if (confirm && !["Bank transfer", "Cash", "Cheque"].includes(fields["Payment Mode"]))
    return { message: "Choose a payment mode." };
  if (!fields["Effective Date"] && fields["Date of Joining"]
    && (confirm || fields["Annual CTC"])) fields["Effective Date"] = fields["Date of Joining"];
  if (!fields["Effective Date"] && fields["Pay Frequency"] === "Monthly") delete fields["Pay Frequency"];
  if (confirm && Object.keys(validate({ ...person, fields, manager: managerIndex }, list, indiaDate())).length)
    return { message: "Check required fields, formats, and age before confirming." };
  let core;
  let encrypted;
  try {
    const parsed = splitPrivateRows([{ fields }]);
    const records = validateRosterImport(parsed.map((row) => row.core), rows, indiaDate());
    core = records[0];
    encrypted = encryptImport(records, parsed);
  } catch (error) {
    return { message: error instanceof Error ? error.message : "Check registration fields before saving." };
  }
  const { error, data } = await client(undefined, true).rpc("save_staff_registration", {
    p_actor: actor.id, p_version: version, p_core: core, p_private: encrypted?.changes[0] ?? null,
    p_key_id: encrypted?.key ?? null, p_confirm_duplicates: confirmDuplicates === true,
    p_manager: manager, p_step: step, p_confirm: confirm, p_request: crypto.randomUUID(),
  });
  if (error) return saveProblem(error.code, actor.id);
  const result = await loadRoster(actor.id);
  return "snapshot" in result ? { ...result, id: String(data) } : result;
}
