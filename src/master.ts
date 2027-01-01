import type { Cell, Worksheet } from "exceljs";
import { people } from "./preview.ts";

export type Fields = Record<string, string>;
export const overview = [
  "Employee Code",
  "Full Name",
  "Designation",
  "Department",
  "Work Location",
  "Reporting Manager",
  "Employment Type",
  "Status",
  "Date of Joining",
  "Confirmation Date",
  "Grade",
  "Cost Center",
  "Date of Leaving",
  "Reason for Leaving",
  "Date of Birth",
  "Gender",
  "Marital Status",
  "Father or Spouse",
  "Mobile",
  "Email",
  "Address",
  "Emergency Contact Name",
  "Emergency Contact Phone",
];
export const statutory = [
  "PAN",
  "Aadhaar",
  "UAN",
  "PF Applicable",
  "PF Account Number",
  "Date of Joining PF",
  "ESI Applicable",
  "ESIC IP Number",
  "Date of Joining ESI",
  "International Worker",
  "EPS Eligible",
];
export const bank = [
  "Bank Name",
  "Account Number",
  "IFSC",
  "Account Holder Name",
  "Payment Mode",
  "Currency",
];
export const components = [
  "Basic",
  "DA",
  "HRA",
  "Special Allowance",
  "Conveyance",
  "LTA",
  "Meal Allowance",
  "Uniform Allowance",
  "Variable Bonus",
];
export const salary = [
  "Annual CTC",
  "Effective Date",
  "Pay Frequency",
  ...components,
  "Overtime Eligible",
  "PF Basis",
  "Voluntary PF above Ceiling",
];
const headings = [...overview, ...statutory, ...bank, ...salary];
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]/g, "");
const columns = new Map(headings.map((h) => [key(h), h]));
for (const [alias, h] of Object.entries({
  name: "Full Name",
  employeeName: "Full Name",
  fathersSpousesName: "Father or Spouse",
  fatherOrSpouseName: "Father or Spouse",
  workState: "Work Location",
  location: "Work Location",
  costCentre: "Cost Center",
  managerLabel: "Reporting Manager",
  dob: "Date of Birth",
  doj: "Date of Joining",
  phone: "Mobile",
  mobileNumber: "Mobile",
  aadhaarNumber: "Aadhaar",
  panNumber: "PAN",
  pfJoiningDate: "Date of Joining PF",
  esiJoiningDate: "Date of Joining ESI",
  ifscCode: "IFSC",
  paymentCurrency: "Currency",
  salaryStructureEffectiveDate: "Effective Date",
  specialOtherAllowance: "Special Allowance",
  pfContributionBasis: "PF Basis",
}))
  columns.set(key(alias), h);

const ids = ["Aadhaar", "PAN", "UAN", "Account Number"];
const dates = [
  "Date of Joining",
  "Date of Birth",
  "Confirmation Date",
  "Date of Leaving",
  "Effective Date",
  "Date of Joining PF",
  "Date of Joining ESI",
];
export const norm = (s = "") => s.trim().toLowerCase().replace(/\s+/g, " ");
export function normalDate(value: string) {
  const parts = value.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  const iso = parts
    ? `${parts[3]}-${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}`
    : value;
  if (!/^\d{4}-\d\d-\d\d$/.test(iso) || isNaN(Date.parse(iso))) return "";
  return new Date(iso).toISOString().slice(0, 10) === iso ? iso : "";
}

function extract(cell: Cell, h: string, mac: boolean) {
  const v = cell.formula ? cell.result : cell.value;
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") {
    if (dates.includes(h) && v > 0 && v < 100000)
      return new Date((Math.floor(v) - (mac ? 24107 : 25569)) * 86400000)
        .toISOString()
        .slice(0, 10);
    if (
      [...ids, "Employee Code", "IFSC", "PF Account Number", "ESIC IP Number", "Mobile"].includes(h)
    ) {
      const mask = cell.numFmt?.split(";")[0] ?? "";
      return String(v).padStart(/^0+$/.test(mask) ? Math.min(mask.length, 100) : 0, "0");
    }
  }
  const text = (cell.formula ? String(v) : cell.text).trim();
  return dates.includes(h) ? normalDate(text) || text : text;
}
export type Source = { row: number; fields: Fields };
export function parseSheet(sheet: Worksheet) {
  let header = 0;
  const indices = new Map<number, string>();
  const rows: Source[] = [];
  let skipped = 0;
  sheet.eachRow((r, row) => {
    if (!header) {
      if (key(r.getCell(1).text) !== "employeecode") return;
      header = row;
      r.eachCell((c, i) => {
        const field = columns.get(key(c.text));
        if (field) indices.set(i, field);
      });
      if (!Array.from(indices.values()).includes("Full Name"))
        throw Error("The Employee Code row needs a Full Name column.");
      return;
    }
    const fields: Fields = {};
    for (const [i, h] of indices)
      fields[h] = extract(r.getCell(i), h, sheet.workbook.properties.date1904);
    if (
      !fields["Full Name"] ||
      (norm(fields["Employee Code"]) === "emp001" &&
        norm(fields["Full Name"]) === "ravi kumar sharma")
    ) {
      skipped++;
      return;
    }
    rows.push({ row, fields });
  });
  if (!header) throw Error("Could not find a row starting with Employee Code.");
  if (!rows.length)
    throw Error("No named employees found after skipping empty rows and the example.");
  return { rows, skipped };
}

export type DocumentRecord = {
  id: string;
  kind: string;
  expiry: string;
  reference: string;
  file?: File;
};
export type Photo = { full: string; thumb: string };
export type Employee = (typeof people)[number] & {
  fields: Fields;
  manager?: number;
  history: string[];
  revisions: Fields[];
  generated?: boolean;
  documents?: DocumentRecord[];
  photo?: Photo | null;
  tasks?: string[];
  registered?: boolean;
  draftStep?: number;
};
export const active = (p: Employee) =>
  !["left", "draft", "inactive", "separated", "resigned"].includes(norm(p.fields.Status));
export function employee(
  id: number,
  fields: Fields,
  history: string[],
  manager?: number,
): Employee {
  return {
    id,
    fields,
    manager,
    history,
    revisions: [],
    code: fields["Employee Code"],
    name: fields["Full Name"],
    job: fields.Designation || "",
    department: fields.Department || "",
    location: fields["Work Location"] || "",
  };
}
export const initial: Employee[] = people.map((p) => {
  const manager = [12, 5, 0, 8, 0, 12, 2, 1, 12, 1, 5, 8, undefined, 0, 5, 1][p.id];
  const joined = `${2016 + (p.id % 8)}-04-01`;
  const person = employee(
    p.id,
    {
      "Employee Code": p.code,
      "Full Name": p.name,
      Designation: p.job,
      Department: p.department,
      "Work Location": p.location,
      "Employment Type": "Full-time",
      Status: "Active",
      "Date of Joining": joined,
      "Reporting Manager": manager == null ? "" : people[manager].job,
    },
    [`${joined} · Joined as ${p.job}`],
    manager,
  );
  person.photo = { full: `/portraits/${p.id}.webp`, thumb: `/portraits/${p.id}.webp` };
  return person;
});
export function codeFactory(taken: string[]) {
  const reserved = new Set(taken.map(norm));
  let next = 1001;
  return () => {
    while (reserved.has(`emp${next}`)) next++;
    return `EMP${next++}`;
  };
}
function counts(values: string[]) {
  const result = new Map<string, number>();
  for (const v of values) if (v) result.set(v, (result.get(v) ?? 0) + 1);
  return result;
}
const normalizedId = (s: string) => norm(s).replace(/\s/g, "");
export function prepare(rows: Source[], current: Employee[], day: string) {
  const byCode = new Map(current.map((p) => [norm(p.code), p]));
  const codes = rows.map((r) => r.fields["Employee Code"] ?? "");
  const generate = codeFactory([...codes, ...byCode.keys()]);
  const used = new Set<number>();
  let next = current.length;
  const unkeyed = new Map<string, Employee[]>();
  for (const p of current.filter((p) => p.generated)) {
    const k = norm(p.name);
    unkeyed.set(k, [...(unkeyed.get(k) ?? []), p]);
  }
  const explicit = new Set(codes.map(norm));
  const preview = rows.map(({ row, fields: source }) => {
    const fields = Object.fromEntries(Object.entries(source).map(([h, v]) => [h, v.trim()]));
    const supplied = fields["Employee Code"];
    const candidates =
      unkeyed
        .get(norm(fields["Full Name"]))
        ?.filter((p) => !used.has(p.id) && !explicit.has(norm(p.code))) ?? [];
    // A filled-in DOB should not create a second record, but never merge conflicting identities.
    const compatible = candidates.filter((p) =>
      ["Date of Birth", "Aadhaar", "PAN", "UAN"].every(
        (h) => !fields[h] || !p.fields[h] || normalizedId(p.fields[h]) === normalizedId(fields[h]),
      ),
    );
    const strongest = compatible.filter((p) =>
      ["Aadhaar", "PAN", "UAN", "Date of Birth"].some(
        (h) => fields[h] && normalizedId(p.fields[h]) === normalizedId(fields[h]),
      ),
    );
    const matches = strongest.length ? strongest : compatible;
    const old = supplied ? byCode.get(norm(supplied)) : matches[0];
    const code = old?.code || supplied || generate();
    const warnings: string[] = [];
    const errors: string[] = [];
    if (!supplied && matches.length > 1)
      errors.push("Multiple prior matches. Enter the correct employee code.");
    if (!supplied && candidates.length && !matches.length)
      warnings.push("Existing name with different details. Check employee code.");
    if (!fields["Full Name"]) errors.push("Name required or exclude this row");
    if (old && used.has(old.id)) errors.push("Repeated employee code");
    if (old && norm(old.name) !== norm(fields["Full Name"]))
      warnings.push("Code belongs to a different name");
    if (old) used.add(old.id);
    const merged: Fields = { ...old?.fields, ...fields, "Employee Code": code };
    if (old && !active(old)) {
      merged.Status = old.fields.Status;
      merged["Date of Leaving"] = old.fields["Date of Leaving"] || "";
      merged["Reason for Leaving"] = old.fields["Reason for Leaving"] || "";
      warnings.push("Inactive status retained");
    }
    const manager =
      norm(old?.fields["Reporting Manager"]) === norm(merged["Reporting Manager"])
        ? old?.manager
        : undefined;
    const person = employee(
      old?.id ?? next++,
      merged,
      [`${day} · ${old ? "Updated" : "Added"} via Employee Master`, ...(old?.history ?? [])],
      manager,
    );
    person.generated = old?.generated ?? !supplied;
    person.documents = old?.documents;
    person.photo = old?.photo;
    person.tasks = old?.tasks;
    person.registered = old?.registered;
    person.draftStep = old?.draftStep;
    person.revisions = [...(old?.revisions ?? [])];
    if (salary.some((h) => fields[h])) {
      person.revisions = [
        merged,
        ...person.revisions.filter((f) => f["Effective Date"] !== merged["Effective Date"]),
      ].sort((a, b) => (b["Effective Date"] || "").localeCompare(a["Effective Date"] || ""));
      for (const h of salary)
        person.fields = { ...person.fields, [h]: person.revisions[0][h] ?? "" };
    }
    for (const h of ["Date of Birth", "Date of Joining", ...ids.slice(0, 3)])
      if (!merged[h]) warnings.push(`Missing ${h}`);
    if (["Bank Name", "Account Number", "IFSC", "Account Holder Name"].some((h) => !merged[h]))
      warnings.push("Incomplete bank details");
    for (const h of dates) if (merged[h] && !normalDate(merged[h])) warnings.push(`Check ${h}`);
    const amount = (k: string) => Number((merged[k] || "0").replace(/[₹,\s]/g, ""));
    const monthly = components.reduce((sum, h) => sum + amount(h), 0);
    if (
      merged["Annual CTC"] &&
      (!Number.isFinite(monthly + amount("Annual CTC")) ||
        Math.abs(monthly - amount("Annual CTC") / 12) > 0.01)
    )
      warnings.push("Monthly pay differs from CTC / 12");
    return { person, row, warnings, errors, update: !!old, generated: !supplied };
  });
  const codeCounts = counts(preview.map((r) => norm(r.person.code)));
  const result = current.slice();
  for (const r of preview) {
    if (
      (codeCounts.get(norm(r.person.code)) ?? 0) > 1 &&
      !r.errors.includes("Repeated employee code")
    )
      r.errors.push("Repeated employee code");
    result[r.person.id] = r.person;
  }
  for (const h of ids) {
    const totals = counts(result.map((p) => normalizedId(p.fields[h])));
    for (const r of preview)
      if ((totals.get(normalizedId(r.person.fields[h])) ?? 0) > 1)
        r.warnings.push(`Duplicate ${h}`);
  }
  return { preview, result, blocked: preview.some((r) => r.errors.length) };
}

export function addManager(list: Employee[], name: string, job: string, day: string) {
  const code = codeFactory(list.map((p) => p.code))();
  return [
    ...list,
    employee(
      list.length,
      { "Employee Code": code, "Full Name": name.trim(), Designation: job, Status: "Active" },
      [`${day} · Added during manager mapping`],
    ),
  ];
}
export function applyManagers(
  list: Employee[],
  assignments: Map<string, number | undefined>,
  day: string,
) {
  const result = list.map((p) => {
    const label = norm(p.fields["Reporting Manager"]);
    if (!assignments.has(label) || !active(p)) return p;
    const manager = assignments.get(label);
    if (manager === p.manager) return p;
    if (manager != null && (!list[manager] || !active(list[manager])))
      throw Error("Select an active employee.");
    return {
      ...p,
      manager,
      history: [
        `${day} · Reporting manager: ${manager == null ? "Unassigned" : list[manager].name}`,
        ...p.history,
      ],
    };
  });
  return checkReporting(result);
}
export function checkReporting(result: Employee[]) {
  const complete = new Set<number>();
  for (const person of result) {
    const path = new Set<number>();
    let id: number | undefined = person.id;
    while (id != null && !complete.has(id)) {
      if (path.has(id))
        throw Error(`Circular reporting involving ${result[id].name}. Choose a different manager.`);
      path.add(id);
      id = result[id].manager;
    }
    path.forEach((i) => complete.add(i));
  }
  return result;
}
