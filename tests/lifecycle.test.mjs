import test from "node:test";
import assert from "node:assert/strict";
import { initial, active, prepare } from "../src/master.ts";
import {
  startEmployee,
  saveEmployee,
  changeJob,
  validate,
  duplicates,
  documentRows,
  former,
  birthdayRows,
} from "../src/lifecycle.ts";

const day = "2026-02-28";
function sample() {
  const person = startEmployee(initial);
  person.manager = 0;
  Object.assign(person.fields, {
    "Full Name": "Test Employee",
    "Date of Birth": "2000-02-29",
    Gender: "Other",
    Mobile: "9000000000",
    Address: "Test street",
    "Emergency Contact Name": "Test contact",
    "Emergency Contact Phone": "9000000001",
    "Date of Joining": "2025-04-01",
    "Employment Type": "Permanent",
    Designation: "Trainee",
    Department: "Production",
    "Work Location": "Test",
    "Reporting Manager": "HR",
    Aadhaar: "234567890123",
    "Payment Mode": "Cash",
    "Annual CTC": "360000",
  });
  return person;
}
test("draft is excluded from search; confirmation keeps its generated code and activates only once", () => {
  const first = startEmployee(initial);
  const drafts = saveEmployee(initial, first, day, 0);
  assert.equal(active(drafts.at(-1)), false);
  assert.throws(() => saveEmployee(drafts, first, day), /highlighted/);
  const list = saveEmployee(drafts, sample(), day);
  const p = list.at(-1);
  assert.ok(active(p));
  assert.equal(list.length, drafts.length);
  assert.equal(p.code, first.code);
  assert.notEqual(startEmployee(list).code, p.code);
  assert.equal(p.manager, 0);
  assert.equal(p.revisions[0]["Annual CTC"], "360000");
  assert.ok(duplicates({ ...sample(), id: list.length }, list).includes("Aadhaar"));
  assert.deepEqual(
    birthdayRows(list, day).find(([id]) => id === p.id),
    [p.id, 0],
  );
  assert.deepEqual(
    birthdayRows(list, "2028-02-28").find(([id]) => id === p.id),
    [p.id, 1],
  );
  assert.deepEqual(
    birthdayRows(list, day, "2027-02").find(([id]) => id === p.id),
    [p.id, 365],
  );
});
test("validates age, formats and fields required for bank transfer, PF and ESI", () => {
  const p = sample();
  assert.deepEqual(validate(p, initial, day), {});
  Object.assign(p.fields, {
    "Payment Mode": "Bank transfer",
    "PF Applicable": "Yes",
    "ESI Applicable": "Yes",
    "Date of Birth": "2010-01-01",
    PAN: "x",
    Aadhaar: "1",
    IFSC: "1234",
    Mobile: "123",
  });
  const errors = validate(p, initial, day);
  for (const k of [
    "Date of Birth",
    "PAN",
    "Aadhaar",
    "IFSC",
    "Mobile",
    "Date of Joining PF",
    "Date of Joining ESI",
    "Account Number",
    "Account Holder Name",
  ])
    assert.ok(errors[k], k);
  assert.throws(() => saveEmployee(initial, p, day));
  assert.deepEqual(validate(initial[2], initial, day), {});
});
test("transfer and promotion change the roster and preserve history; no circular promotions", () => {
  const next = changeJob(initial, 1, "Transfer", { Department: "Testing", Date: day }, 0, day);
  assert.equal(next[1].department, "Testing");
  assert.equal(next[1].manager, 0);
  assert.throws(
    () => changeJob(next, 1, "Promotion", { Designation: "Manager", Date: day }, 7, day),
    /Circular/,
  );
  const promoted = changeJob(next, 1, "Promotion", { Designation: "Manager", Date: day }, 0, day);
  assert.equal(promoted[1].job, "Manager");
  assert.match(promoted[1].history[0], /Promotion/);
  assert.match(promoted[1].history[1], /Transfer/);
});
test("separation requires valid dates, reason and safe reassignment, preserves data for rehire", () => {
  const list = initial.slice();
  list[1] = {
    ...list[1],
    documents: [{ id: "d", kind: "Passport", expiry: "2026-03-30", reference: "" }],
  };
  const remove = (overrides, manager) =>
    changeJob(
      list,
      1,
      "Remove employee",
      { Date: "2026-02-25", Reason: "Test", ...overrides },
      manager,
      day,
    );
  assert.throws(() => remove({ Reason: "" }, 0), /reason/);
  assert.throws(() => remove({ Date: "2010-01-01" }, 0), /precede/);
  assert.throws(() => remove({}), /direct reports/);
  assert.throws(() => remove({}, 7), /Circular/);
  const left = remove({}, 0);
  assert.ok(former(left[1]));
  assert.equal(left[7].manager, 0);
  assert.equal(list[7].manager, 1);
  assert.equal(documentRows(left, day).length, 0);
  const reimport = prepare(
    [
      {
        row: 2,
        fields: { "Employee Code": left[1].code, "Full Name": left[1].name, Status: "Active" },
      },
    ],
    left,
    day,
  ).result;
  assert.ok(former(reimport[1]));
  assert.throws(() => changeJob(left, 1, "Rehire", { Date: "2026-02-25" }, 5, day), /after/);
  const restored = changeJob(reimport, 1, "Rehire", { Date: day }, 5, day);
  assert.ok(active(restored[1]));
  assert.equal(restored[1].code, list[1].code);
  assert.equal(documentRows(restored, day)[0].days, 30);
  assert.match(restored[1].history[0], /Rehire/);
});
test("expiry windows sort overdue first and skip undated documents in alerts", () => {
  const list = initial.slice();
  list[0] = {
    ...list[0],
    documents: ["2026-05-29", "", "2026-02-27", "2026-04-29", "2026-03-30", "2026-05-30"].map(
      (expiry) => ({ expiry, id: expiry, kind: "Test", reference: "" }),
    ),
  };
  assert.deepEqual(
    documentRows(list, day)
      .filter((r) => r.days <= 90)
      .map((r) => r.days),
    [-1, 30, 60, 90],
  );
});
