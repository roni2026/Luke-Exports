// Imported only by the server-only roster data boundary and local tests.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

export function fieldProtection(encoded: string | undefined) {
  const master = Buffer.from(encoded ?? "", "base64");
  if (master.length !== 32 || master.toString("base64") !== encoded) {
    throw new Error("Encrypted import requires the staging ENCRYPTION_KEY to be configured.");
  }
  const derive = (purpose: string) => Buffer.from(
    hkdfSync("sha256", master, "peopledesk/employee-master/v1", purpose, 32),
  );
  const cipherKey = derive("field encryption");
  const lookupKey = derive("duplicate lookup");
  const keyId = createHmac("sha256", derive("key identity")).update("staff master v1").digest("hex");
  const aad = (code: string, field: string, date?: string) =>
    Buffer.from(JSON.stringify(["staff-master-v1", code.trim().toLowerCase(), field, date ?? null]));
  return {
    keyId,
    seal(value: string, code: string, field: string, date?: string) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", cipherKey, nonce);
      cipher.setAAD(aad(code, field, date));
      const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
      return ["v1", nonce.toString("base64url"), cipher.getAuthTag().toString("base64url"),
        ciphertext.toString("base64url")].join(".");
    },
    open(envelope: string, code: string, field: string, date?: string) {
      const [version, iv, tag, payload, extra] = envelope.split(".");
      if (version !== "v1" || !iv || !tag || !payload || extra !== undefined) throw new Error("Invalid protected field");
      const nonce = Buffer.from(iv, "base64url");
      const authTag = Buffer.from(tag, "base64url");
      if (nonce.length !== 12 || authTag.length !== 16) throw new Error("Invalid protected field");
      const decipher = createDecipheriv("aes-256-gcm", cipherKey, nonce, { authTagLength: 16 });
      decipher.setAAD(aad(code, field, date));
      decipher.setAuthTag(authTag);
      return Buffer.concat([decipher.update(Buffer.from(payload, "base64url")), decipher.final()]).toString("utf8");
    },
    tag(value: string, field: string) {
      return createHmac("sha256", lookupKey)
        .update(JSON.stringify([field, value.trim().toLowerCase().replace(/\s/g, "")]))
        .digest("hex");
    },
  };
}
