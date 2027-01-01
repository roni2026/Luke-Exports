import { employee, norm, normalDate, overview, prepare, type Employee, type Fields, type Source } from "./master.ts";

const columns = {
  "Employee Code": "employee_code", "Full Name": "full_name",
  Designation: "designation", Department: "department", "Work Location": "work_state",
  "Reporting Manager": "manager_label", "Employment Type": "employment_type", Status: "status",
  "Date of Joining": "date_of_joining", "Confirmation Date": "confirmation_date", Grade: "grade",
  "Cost Center": "cost_center", "Date of Leaving": "date_of_leaving",
  "Reason for Leaving": "reason_for_leaving", "Date of Birth": "date_of_birth",
  Gender: "gender", "Marital Status": "marital_status", "Father or Spouse": "father_or_spouse_name",
  Mobile: "mobile", Email: "email", Address: "address",
  "Emergency Contact Name": "emergency_contact_name", "Emergency Contact Phone": "emergency_contact_phone",
} satisfies Record<string, string>;
const dates = new Set(["Date of Joining", "Confirmation Date", "Date of Leaving", "Date of Birth"]);
export type RosterRow = Partial<Record<(typeof columns)[keyof typeof columns], string | null>> & {
  id: string;
  manager_id: string | null;
  import_generated_code: boolean;
};
export type Snapshot = { rows: RosterRow[]; version: string };
export type SaveResult = { snapshot: Snapshot } | { message: string; duplicate?: true };

export function toEmployees(rows: RosterRow[]): Employee[] {
  const indexes = new Map(rows.map((row, index) => [row.id, index]));
  return rows.map((row, index) => ({
    ...employee(index, Object.fromEntries(overview.map((key) => [
      key, row[columns[key as keyof typeof columns]] ?? "",
    ])), [], row.manager_id ? indexes.get(row.manager_id) : undefined),
    generated: row.import_generated_code,
  }));
}

export function validateRosterImport(input: unknown, existing: RosterRow[], day: string) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 250)
    throw new Error("Choose between 1 and 250 rows to import.");
  const sources: Source[] = input.map((entry, index) => {
    const raw = entry?.fields;
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length > 100)
      throw new Error("The import contains an invalid row.");
    const fields: Fields = {};
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value !== "string" || value.length > 500)
        throw new Error(`Row ${index + 1}: a field is invalid or longer than 500 characters.`);
      if (!Object.hasOwn(columns, key)) {
        if (value.trim()) throw new Error("Remove filled statutory, bank, or salary columns for this core import.");
        continue;
      }
      const trimmed = value.trim();
      const date = dates.has(key) && trimmed ? normalDate(trimmed) : trimmed;
      if (trimmed && !date) throw new Error(`Row ${index + 1}: correct the invalid ${key}.`);
      fields[key] = date;
    }
    if (norm(fields["Employee Code"]) === "emp001" && norm(fields["Full Name"]) === "ravi kumar sharma")
      throw new Error("Exclude the example employee.");
    return { row: index + 1, fields };
  });
  const { preview, blocked } = prepare(sources, toEmployees(existing), day);
  if (blocked) throw new Error("Resolve the import validation errors before saving.");
  return preview.map(({ person, update }, index) => {
    const previous = update ? existing[person.id] : undefined;
    const raw = sources[index].fields;
    const status = raw.Status ? ["Active", "Draft", "Left"].find((value) => norm(value) === norm(raw.Status)) : undefined;
    if ((raw.Status && !status) || (previous && status && previous.status !== status))
      throw new Error(`Row ${index + 1}: use Active, Draft or Left. Use the employee lifecycle to change existing status.`);
    const record: Record<string, string | boolean | null> = {};
    for (const key of Object.keys(raw) as (keyof typeof columns)[]) {
      record[columns[key]] = raw[key] || null;
    }
    record.employee_code = person.code;
    record.status = previous?.status ?? status ?? "Active";
    record.import_generated_code = !!person.generated;
    if (previous) record.id = previous.id;
    return record;
  });
}
