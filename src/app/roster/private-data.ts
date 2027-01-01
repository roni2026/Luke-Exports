import "server-only";
import { fieldProtection } from "./field-protection";
import { duplicateFields, privateGroups, type PrivatePatch, type PrivateProfile } from "../../roster-private";

type CipherFields = Record<string, string | null>;
type StoredProfile = {
  code: string;
  key_id: string | null;
  statutory: CipherFields;
  bank: CipherFields;
  pay: { effective: string; fields_enc: CipherFields }[];
  legacy: boolean;
};

export function encryptImport(rows: ReturnType<typeof import("../../roster").validateRosterImport>,
  parsed: { patch: PrivatePatch; core: { fields: Record<string, string> } }[]) {
  const active = parsed.flatMap(({ patch, core }, index) =>
    Object.keys(patch.statutory).length || Object.keys(patch.bank).length || Object.keys(patch.pay).length
      ? [{ patch, core, index }] : []);
  if (!active.length) return null;
  const protect = fieldProtection(process.env.ENCRYPTION_KEY);
  return {
    key: protect.keyId,
    changes: active.map(({ patch, core, index }) => {
      const code = String(rows[index].employee_code);
      const seal = (fields: CipherFields, date?: string) => Object.fromEntries(
        Object.entries(fields).map(([field, value]) => [field, value === null ? null : protect.seal(value, code, field, date)]),
      );
      const all = { ...patch.statutory, ...patch.bank };
      const tags = Object.fromEntries(duplicateFields.filter((field) => Object.hasOwn(all, field))
        .map((field) => [field, all[field] ? protect.tag(all[field], field) : null]));
      return {
        employee_code: code, unkeyed: !core.fields["Employee Code"]?.trim(),
        statutory: seal(patch.statutory), bank: seal(patch.bank), tags,
        effective: patch.effective, pay: seal(patch.pay, patch.effective),
      };
    }),
  };
}

export function decryptProfile(data: StoredProfile): PrivateProfile {
  if (!Object.values(data.statutory).some(Boolean) && !Object.values(data.bank).some(Boolean)
    && !data.pay.some((revision) => Object.values(revision.fields_enc).some(Boolean))) {
    return { statutory: {}, bank: {}, pay: [], legacy: data.legacy };
  }
  const protect = fieldProtection(process.env.ENCRYPTION_KEY);
  if (data.key_id !== protect.keyId) throw new Error("Staging encryption key does not match");
  const reveal = (fields: CipherFields, allowed: string[], date?: string) =>
    Object.fromEntries(allowed.flatMap((field) => {
      const value = fields[field];
      return value ? [[field, protect.open(value, data.code, field, date)]] : [];
    }));
  return {
    statutory: reveal(data.statutory, privateGroups["Statutory IDs"]),
    bank: reveal(data.bank, privateGroups.Bank),
    pay: data.pay.map(({ effective, fields_enc }) => ({
      effective, fields: reveal(fields_enc, privateGroups.Salary, effective),
    })),
    legacy: data.legacy,
  };
}
