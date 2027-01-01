import {
  active,
  bank,
  checkReporting,
  codeFactory,
  components,
  employee,
  norm,
  normalDate,
  salary,
  statutory,
  type Employee,
  type Fields,
} from "./master.ts";
import { birthdays, team } from "./preview.ts";

export const draft = (p: Employee) => norm(p.fields.Status) === "draft";
export const former = (p: Employee) => !active(p) && !draft(p);
export function startEmployee(list: Employee[]) {
  return employee(
    list.length,
    {
      "Employee Code": codeFactory(list.map((p) => p.code))(),
      Status: "Draft",
      "Full Name": "",
      Currency: "INR",
      "Pay Frequency": "Monthly",
    },
    [],
  );
}
export const sections = [
  {
    name: "Personal",
    keys: [
      "Full Name",
      "Date of Birth",
      "Gender",
      "Mobile",
      "Email",
      "Marital Status",
      "Father or Spouse",
      "Address",
      "Emergency Contact Name",
      "Emergency Contact Phone",
    ],
  },
  {
    name: "Job",
    keys: [
      "Date of Joining",
      "Employment Type",
      "Designation",
      "Department",
      "Work Location",
      "Reporting Manager",
      "Grade",
      "Cost Center",
      "Confirmation Date",
    ],
  },
  { name: "Statutory IDs", keys: statutory },
  { name: "Bank", keys: ["Payment Mode", ...bank.filter((k) => k !== "Payment Mode")] },
  { name: "Salary", keys: salary },
  { name: "Documents", keys: [] },
  { name: "Photo", keys: [] },
  { name: "Review", keys: [] },
];
export const dateKeys = [
  "Date of Birth",
  "Date of Joining",
  "Confirmation Date",
  "Date of Joining PF",
  "Date of Joining ESI",
  "Effective Date",
];
export const money = ["Annual CTC", ...components];
const phone = /^(?:\+?91)?[6-9]\d{9}$/;
export function required(f: Fields) {
  const keys = new Set([
    "Full Name",
    "Date of Birth",
    "Gender",
    "Mobile",
    "Address",
    "Emergency Contact Name",
    "Emergency Contact Phone",
    "Date of Joining",
    "Employment Type",
    "Designation",
    "Department",
    "Work Location",
    "Reporting Manager",
    "Aadhaar",
    "Payment Mode",
    "Annual CTC",
  ]);
  if (norm(f["Payment Mode"]) === "bank transfer")
    for (const k of ["Account Number", "IFSC", "Account Holder Name"]) keys.add(k);
  for (const k of ["PF", "ESI"])
    if (["yes", "true", "1"].includes(norm(f[`${k} Applicable`]))) keys.add(`Date of Joining ${k}`);
  return keys;
}
export function validate(p: Employee, list: Employee[], day: string) {
  const f = p.fields;
  const errors: Fields = {};
  const full = draft(p) || p.registered;
  const needs = full ? required(f) : new Set(["Full Name"]);
  for (const k of needs) if (k !== "Reporting Manager" && !f[k]?.trim()) errors[k] = "Required";
  if (
    (full && p.manager == null) ||
    (p.manager != null && (!list[p.manager] || !active(list[p.manager])))
  )
    errors["Reporting Manager"] = "Select an active manager";
  for (const k of dateKeys) if (f[k] && !normalDate(f[k])) errors[k] = "Check date";
  const dob = normalDate(f["Date of Birth"] || "");
  if (dob) {
    const adult = `${Number(dob.slice(0, 4)) + 18}${dob.slice(4)}`;
    if (adult > day || (f["Date of Joining"] && adult > f["Date of Joining"]))
      errors["Date of Birth"] = "Must be 18 or older today and when joining";
  }
  if (f["Confirmation Date"] && f["Confirmation Date"] < f["Date of Joining"])
    errors["Confirmation Date"] = "Cannot precede joining";
  for (const k of ["Mobile", "Emergency Contact Phone"])
    if (f[k] && !phone.test(f[k].replace(/[\s-]/g, "")))
      errors[k] = "Enter an Indian mobile number";
  if (f.Email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.Email)) errors.Email = "Check email address";
  if (f.Aadhaar && !/^[2-9]\d{11}$/.test(f.Aadhaar.replace(/\s/g, "")))
    errors.Aadhaar = "Use 12 digits, starting with 2–9";
  if (f.PAN && !/^[a-z]{5}\d{4}[a-z]$/i.test(f.PAN)) errors.PAN = "Use the format ABCDE1234F";
  if (f.IFSC && !/^[a-z]{4}0[a-z0-9]{6}$/i.test(f.IFSC)) errors.IFSC = "Use the format ABCD0123456";
  for (const k of money)
    if (
      f[k] &&
      (!/^\d+(\.\d{1,2})?$/.test(f[k]) ||
        !Number.isFinite(+f[k]) ||
        (k === "Annual CTC" && +f[k] === 0))
    )
      errors[k] = "Check amount";
  const prior = list[p.id];
  if (!full && prior)
    for (const k of Object.keys(errors))
      if (k !== "Full Name" && k !== "Reporting Manager" && prior.fields[k] === f[k])
        delete errors[k];
  if (p.manager != null && !errors["Reporting Manager"]) {
    const next = list.slice();
    next[p.id] = p;
    try {
      checkReporting(next);
    } catch {
      errors["Reporting Manager"] = "This assignment creates circular reporting";
    }
  }
  return errors;
}
export function duplicates(p: Employee, list: Employee[]) {
  const clean = (s: string) => norm(s).replace(/\s/g, "");
  return ["Aadhaar", "PAN", "UAN", "Account Number", "Mobile", "Email"].filter(
    (k) =>
      clean(p.fields[k]) &&
      list.some((q) => q.id !== p.id && clean(p.fields[k]) === clean(q.fields[k])),
  );
}
export function saveEmployee(list: Employee[], p: Employee, day: string, step?: number) {
  const savingDraft = step != null;
  if (!savingDraft && Object.keys(validate(p, list, day)).length)
    throw Error("Check highlighted fields.");
  const fields: Fields = Object.fromEntries(
    Object.entries(p.fields).map(([k, v]) => [k, v.trim()]),
  );
  fields.Status = savingDraft ? "Draft" : "Active";
  fields.PAN = fields.PAN?.toUpperCase() || "";
  fields.IFSC = fields.IFSC?.toUpperCase() || "";
  fields.Aadhaar = fields.Aadhaar?.replace(/\s/g, "") || "";
  const action = savingDraft ? "Draft saved" : draft(p) ? "Registered" : "Profile updated";
  const next = {
    ...p,
    ...employee(p.id, fields, [`${day} · ${action}`, ...p.history], p.manager),
    registered: p.registered || (!savingDraft && draft(p)),
    draftStep: step,
    revisions: p.revisions,
  };
  if (!savingDraft && fields["Annual CTC"]) {
    fields["Effective Date"] ||= fields["Date of Joining"] || day;
    const revision = Object.fromEntries(salary.map((k) => [k, fields[k] || ""]));
    next.revisions = [
      revision,
      ...p.revisions.filter((r) => r["Effective Date"] !== revision["Effective Date"]),
    ].sort((a, b) => (b["Effective Date"] || "").localeCompare(a["Effective Date"] || ""));
    Object.assign(fields, next.revisions[0]);
  }
  const result = list.slice();
  result[p.id] = next;
  return result;
}
export type Change = "Transfer" | "Promotion" | "Remove employee" | "Rehire";
export function changeJob(
  list: Employee[],
  id: number,
  action: Change,
  values: Fields,
  manager: number | undefined,
  day: string,
) {
  const p = list[id],
    f = { ...p.fields };
  const date = values.Date;
  const exit = action === "Remove employee",
    rehire = action === "Rehire";
  if (!normalDate(date) || date > day) throw Error("Select a valid effective date up to today.");
  if (rehire ? !former(p) : !active(p)) throw Error("This action is not available.");
  if (rehire && date <= f["Date of Leaving"])
    throw Error("Rehire must be after the last working day.");
  if (!rehire && date < f["Date of Joining"]) throw Error("Date cannot precede joining.");
  if (manager != null && (manager === id || !list[manager] || !active(list[manager])))
    throw Error("Select a different active manager.");
  const reports = list.filter((q) => q.manager === id && active(q));
  const result = list.slice();
  const description: string[] = [];
  if (exit) {
    if (!values.Reason?.trim()) throw Error("Enter a reason for leaving.");
    if (reports.length && manager == null)
      throw Error("Choose who will receive the direct reports.");
    for (const q of reports)
      result[q.id] = {
        ...q,
        manager,
        fields: { ...q.fields, "Reporting Manager": list[manager!].name },
        history: [`${date} · Reassigned to ${list[manager!].name}`, ...q.history],
      };
    Object.assign(f, {
      Status: "Left",
      "Date of Leaving": date,
      "Reason for Leaving": values.Reason,
      "Exit remarks": values.Remarks || "",
    });
    description.push(values.Reason, values.Remarks);
  } else {
    if (rehire) {
      description.push(
        `Previous service: ${f["Date of Joining"] || "Unknown"} to ${f["Date of Leaving"] || "Unknown"}`,
      );
      Object.assign(f, {
        Status: "Active",
        "Date of Joining": date,
        "Date of Leaving": "",
        "Reason for Leaving": "",
        "Exit remarks": "",
        "Confirmation Date": "",
      });
    }
    for (const k of ["Designation", "Grade", "Work Location", "Department"]) {
      if (values[k]?.trim() && values[k].trim() !== f[k]) {
        description.push(`${k}: ${f[k] || "—"} → ${values[k].trim()}`);
        f[k] = values[k].trim();
      }
    }
    if (action === "Promotion" && f.Designation === p.job && f.Grade === p.fields.Grade)
      throw Error("Change designation or grade.");
    if (manager !== p.manager || rehire) {
      f["Reporting Manager"] = manager == null ? "" : list[manager].name;
      description.push(`Manager: ${f["Reporting Manager"] || "None"}`);
    }
    if (!description.length) throw Error("Choose a different department, location or manager.");
    description.push(values.Remarks);
  }
  const entry = [date, exit ? "Left" : action, ...description].filter(Boolean).join(" · ");
  result[id] = {
    ...p,
    fields: f,
    job: f.Designation || "",
    location: f["Work Location"] || "",
    department: f.Department || "",
    manager: exit ? undefined : manager,
    tasks: rehire ? [] : p.tasks,
    history: [entry, ...p.history],
  };
  return checkReporting(result);
}
export function daysUntil(date: string, day: string) {
  return (Date.parse(date) - Date.parse(day)) / 86400000;
}
export function expiryLabel(days: number) {
  return days < 0
    ? `Expired ${-days}d ago`
    : days === 0
      ? "Expires today"
      : `Expires in ${days} days`;
}
export function documentRows(list: Employee[], day: string) {
  return list
    .filter(active)
    .flatMap((p) =>
      (p.documents ?? []).map((doc) => ({
        p,
        doc,
        days: doc.expiry ? daysUntil(doc.expiry, day) : Infinity,
      })),
    )
    .sort((a, b) => a.days - b.days);
}
export function birthdayRows(list: Employee[], day: string, month?: string) {
  const year = Number((month || day).slice(0, 4));
  return list
    .filter(active)
    .flatMap((p) => {
      const dob = normalDate(p.fields["Date of Birth"] || "");
      if (!dob) return birthdays.filter(([id]) => id === p.id);
      return (month ? [year] : [year - 1, year, year + 1]).map((y) => {
        const birthday = normalDate(`${y}-${dob.slice(5)}`) || `${y}-02-28`;
        return [p.id, daysUntil(birthday, day)];
      });
    })
    .filter(([, offset]) =>
      month
        ? new Date(Date.parse(day) + offset * 86400000).toISOString().startsWith(month)
        : offset >= -7 && offset <= 30,
    )
    .sort((a, b) => a[1] - b[1]);
}
export function teamIds(list: Employee[]) {
  return list.filter((p) => active(p) && (team.includes(p.id) || p.manager === 0)).map((p) => p.id);
}
