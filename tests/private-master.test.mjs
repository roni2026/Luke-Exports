import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldProtection } from "../src/app/roster/field-protection.ts";
import { splitPrivateRows } from "../src/roster-private.ts";

const fixture = Buffer.alloc(32, 41).toString("base64");

test("protected fields round-trip as text, preserving leading zeros and binding to employee, field and pay period", () => {
  const protect = fieldProtection(fixture);
  const stored = protect.seal("00001234", "TEST02", "Account Number");
  assert.equal(protect.open(stored, "TEST02", "Account Number"), "00001234");
  assert.notEqual(protect.seal("00001234", "TEST02", "Account Number"), stored);
  assert.throws(() => protect.open(stored, "TEST03", "Account Number"));
  assert.throws(() => protect.open(stored, "TEST02", "UAN"));
  const pay = protect.seal("123.00", "TEST02", "Annual CTC", "2026-01-01");
  assert.equal(protect.open(pay, "TEST02", "Annual CTC", "2026-01-01"), "123.00");
  assert.throws(() => protect.open(pay, "TEST02", "Annual CTC", "2027-01-01"));
});

test("duplicate tags are stable for normalized text and separate by field and key", () => {
  const one = fieldProtection(fixture);
  const two = fieldProtection(Buffer.alloc(32, 17).toString("base64"));
  assert.equal(one.tag(" a01 ", "PAN"), one.tag("A01", "PAN"));
  assert.notEqual(one.tag("A01", "PAN"), one.tag("A01", "UAN"));
  assert.notEqual(one.tag("A01", "PAN"), two.tag("A01", "PAN"));
  assert.notEqual(one.keyId, two.keyId);
  assert.throws(() => fieldProtection("not-a-key"));
});

test("private sections are removed from the core RPC and parse effective dates without inventing defaults", () => {
  const [result] = splitPrivateRows([{ fields: {
    "Full Name": "Fictional Test", PAN: " DEMO0123 ", "Account Number": "00001234",
    "Effective Date": "01/02/2026", "Annual CTC": "2,50,000.00", IFSC: "",
  } }]);
  assert.deepEqual(result.core, { fields: { "Full Name": "Fictional Test" } });
  assert.equal(result.patch.statutory.PAN, "DEMO0123");
  assert.equal(result.patch.bank["Account Number"], "00001234");
  assert.equal(result.patch.bank.IFSC, null);
  assert.equal(result.patch.effective, "2026-02-01");
  assert.throws(() => splitPrivateRows([{ fields: { "Annual CTC": "120000" } }]), /effective date/);
  assert.throws(() => splitPrivateRows([{ fields: { "Effective Date": "2026-01-01", Basic: "ten" } }]), /Basic/);
});
