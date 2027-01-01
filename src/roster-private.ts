import { bank, components, normalDate, salary, statutory } from "./master.ts";

export const privateGroups = { "Statutory IDs": statutory, Bank: bank, Salary: salary } as const;
export type PrivateGroup = keyof typeof privateGroups;
export type PrivateProfile = {
  statutory: Record<string, string>;
  bank: Record<string, string>;
  pay: { effective: string; fields: Record<string, string> }[];
  legacy: boolean;
};
export const duplicateFields = ["PAN", "Aadhaar", "UAN", "Account Number"];
const privateFields = new Set([...statutory, ...bank, ...salary]);
const money = new Set(["Annual CTC", ...components]);
const dates = new Set(["Date of Joining PF", "Date of Joining ESI", "Effective Date"]);

export type PrivatePatch = {
  statutory: Record<string, string | null>;
  bank: Record<string, string | null>;
  pay: Record<string, string | null>;
  effective: string;
};

export function splitPrivateRows(input: unknown) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 250)
    throw new Error("Choose between 1 and 250 rows to import.");
  return input.map((entry, index) => {
    const raw = entry?.fields;
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length > 100)
      throw new Error("The import contains an invalid row.");
    const core: Record<string, string> = {};
    const patch: PrivatePatch = { statutory: {}, bank: {}, pay: {}, effective: "" };
    for (const [field, value] of Object.entries(raw)) {
      if (typeof value !== "string" || value.length > 500)
        throw new Error(`Row ${index + 1}: a field is invalid or longer than 500 characters.`);
      if (!privateFields.has(field)) { core[field] = value; continue; }
      const trimmed = value.trim();
      const normalized = dates.has(field) && trimmed ? normalDate(trimmed) : trimmed;
      if (trimmed && !normalized) throw new Error(`Row ${index + 1}: correct ${field}.`);
      if (money.has(field) && normalized && !/^\d{1,10}(\.\d{1,2})?$/.test(normalized.replace(/[₹,\s]/g, "")))
        throw new Error(`Row ${index + 1}: ${field} needs a non-negative amount with up to two decimal places.`);
      if (field === "Effective Date") patch.effective = normalized;
      else (
        statutory.includes(field) ? patch.statutory : bank.includes(field) ? patch.bank : patch.pay
      )[field] = normalized || null;
    }
    if (Object.values(patch.pay).some(Boolean) && !patch.effective)
      throw new Error(`Row ${index + 1}: supply a salary effective date.`);
    if (!patch.effective) patch.pay = {};
    return { core: { fields: core }, patch };
  });
}
