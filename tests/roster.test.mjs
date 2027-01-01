import { test } from "node:test";
import assert from "node:assert/strict";
import { validateRosterImport, toEmployees } from "../src/roster.ts";

const roster = [
  { id: "manager", employee_code: "EMP010", full_name: "Fixture Manager", status: "Active", manager_id: null, import_generated_code: false },
  { id: "staff", employee_code: "EMP1001", full_name: "Fixture Staff", status: "Active", manager_id: "manager", import_generated_code: true },
];
const day = "2026-12-31";
const row = (fields) => ({ row: 3, fields });

test("roster adapter keeps reporting links, status and generated-code identity", () => {
  const list = toEmployees(roster);
  assert.equal(list[1].manager, list[0].id);
  assert.equal(list[1].fields.Status, "Active");
  assert.equal(list[1].generated, true);
});

test("core import updates an unkeyed prior match and normalizes dates and text without losing zeros", () => {
  const [change] = validateRosterImport([row({
    "Full Name": " Fixture Staff ", Mobile: " 001234 ", "Date of Joining": "01/02/2024",
    "Reporting Manager": "", PAN: "",
  })], roster, day);
  assert.equal(change.id, "staff");
  assert.equal(change.employee_code, "EMP1001");
  assert.equal(change.mobile, "001234");
  assert.equal(change.date_of_joining, "2024-02-01");
  assert.equal(change.manager_label, null);
  assert.ok(!("designation" in change));
});

test("core import rejects unsupported populated fields, impossible dates, and status changes", () => {
  const employee = { "Employee Code": "EMP1001", "Full Name": "Fixture Staff" };
  for (const [field, value, regex] of [
    ["PAN", "FICTIONAL", /statutory/],
    ["Annual CTC", "350000", /salary/],
    ["Date of Birth", "2025-02-29", /invalid/],
    ["Status", "Left", /lifecycle/],
  ]) {
    assert.throws(() => validateRosterImport([row({ ...employee, [field]: value })], roster, day), regex);
  }
});

test("core import rejects repeated codes regardless of whitespace and casing", () => {
  assert.throws(() => validateRosterImport([
    row({ "Employee Code": " NEW01 ", "Full Name": "Fixture A" }),
    row({ "Employee Code": "new01", "Full Name": "Fixture B" }),
  ], roster, day), /validation/);
});
