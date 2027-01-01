export const documentKinds = ["PAN", "Aadhaar", "Employment contract", "Passport", "Work visa", "Work permit", "Visa fee", "Other"];
export const fileId = (input: unknown): input is string =>
  typeof input === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input);
export type StaffDocument = {
  id: string; doc_type: string; reference: string | null; expiry_date: string | null;
  media_revision: string; downloadable: boolean; legacy_file: boolean;
};
export type MediaDirectory = {
  photos: Record<string, string>;
  alerts: { id: string; employee_id: string; doc_type: string; employee_name: string;
    employee_code: string; expiry_date: string; days: number }[];
};

export function expiryBand(days: number) {
  if (days < 0) return "Expired";
  if (days <= 30) return "0–30 days";
  if (days <= 60) return "31–60 days";
  if (days <= 90) return "61–90 days";
  return "Later";
}

export function signature(bytes: Uint8Array) {
  const ascii = (offset: number, n: number) => String.fromCharCode(...bytes.subarray(offset, offset + n));
  if (ascii(0, 5) === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return { mime: "image/jpeg", ext: "jpg" };
  if ([137,80,78,71,13,10,26,10].every((value, i) => bytes[i] === value))
    return { mime: "image/png", ext: "png" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP")
    return { mime: "image/webp", ext: "webp" };
  return null;
}
