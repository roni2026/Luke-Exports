import { test } from "node:test";
import assert from "node:assert/strict";
import Excel from "exceljs";
import { prepare, parseSheet, applyManagers, initial } from "../src/master.ts";

const day = "2026-03-01";
test("Excel round trip locates real headers, trims fields, preserves IDs and skips example and blanks", async () => {
  const book = new Excel.Workbook();
  const sheet = book.addWorksheet("Employee Master");
  sheet.addRow(["Section"]);
  sheet.addRow(["Tags"]);
  sheet.addRow([
    "Employee Code",
    "Full Name (as per PAN)",
    "Date of Joining",
    "Account Number",
    "UAN",
    "IFSC Code",
    "Annual CTC (₹)",
    "Basic (₹/month)",
    "DA (₹/month)",
    "Reporting Manager",
    "Aadhaar Number",
  ]);
  sheet.addRow(["EMP001", "Ravi Kumar Sharma"]);
  sheet.addRow(["EMP002", "  "]);
  const r = sheet.addRow([
    "",
    " Test A ",
    new Date("2020-04-05"),
    123,
    " 000987 ",
    " 00TEST ",
    360000,
    20000,
    10000,
    "Unmapped",
    "000001234567",
  ]);
  r.getCell(4).numFmt = "000000";
  sheet.addRow([
    "EMP1001",
    "Test B",
    "01/02/2022",
    "000123",
    "000987",
    "00TEST",
    360000,
    20000,
    9000,
    "Other",
    "000001234567",
  ]);
  const copy = new Excel.Workbook();
  await copy.xlsx.load(await book.xlsx.writeBuffer());
  const { rows, skipped } = parseSheet(copy.getWorksheet("Employee Master"));
  assert.equal(skipped, 2);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].fields["Date of Joining"], "2020-04-05");
  assert.equal(rows[1].fields["Date of Joining"], "2022-02-01");
  const { preview, result, blocked } = prepare(rows, initial, day);
  assert.equal(blocked, false);
  const [a, b] = preview;
  assert.equal(a.person.name, "Test A");
  assert.equal(a.person.fields.IFSC, "00TEST");
  assert.equal(a.person.fields["Account Number"], "000123");
  assert.equal(a.person.fields.UAN, "000987");
  assert.equal(a.person.code, "EMP1002");
  assert.equal(a.person.manager, undefined);
  for (const p of preview) {
    for (const msg of [
      "Duplicate Account Number",
      "Duplicate UAN",
      "Duplicate Aadhaar",
      "Missing PAN",
    ])
      assert.ok(p.warnings.includes(msg));
  }
  assert.ok(!a.warnings.some((w) => w.includes("CTC")));
  assert.ok(b.warnings.some((w) => w.includes("CTC")));
  const again = prepare(rows, result, day);
  assert.equal(again.result.length, result.length);
  assert.ok(again.preview.every((p) => p.update));
  assert.equal(again.preview[0].person.code, a.person.code);
});

test("duplicate codes block, sensitive ID duplicates only warn and dated salaries retain history", () => {
  const row = {
    row: 2,
    fields: {
      "Employee Code": "X1",
      "Full Name": "Test",
      PAN: "sample",
      "Effective Date": "2025-01-01",
      "Annual CTC": "120000",
      Basic: "10000",
    },
  };
  assert.ok(prepare([row, row], [], day).blocked);
  const first = prepare([row], [], day).result;
  const updated = prepare(
    [
      { ...row, fields: { ...row.fields, "Annual CTC": "240000", "Effective Date": "2026-01-01" } },
      { row: 3, fields: { "Full Name": "Other", PAN: "SAMPLE" } },
    ],
    first,
    day,
  );
  assert.equal(updated.blocked, false);
  assert.ok(updated.preview[0].warnings.includes("Duplicate PAN"));
  assert.deepEqual(
    updated.result[0].revisions.map((r) => r["Annual CTC"]),
    ["240000", "120000"],
  );
});

test("mapping checks the complete proposed graph before changing any record", () => {
  const rows = ["a", "b", "c"].map((label, row) => ({
    row,
    fields: { "Full Name": `Test ${row}`, "Reporting Manager": label },
  }));
  const { result } = prepare(rows, [], day);
  assert.throws(() => applyManagers(result, new Map([["a", 0]]), day), /Circular/);
  assert.throws(
    () =>
      applyManagers(
        result,
        new Map([
          ["a", 1],
          ["b", 2],
          ["c", 0],
        ]),
        day,
      ),
    /Circular/,
  );
  assert.ok(result.every((p) => p.manager == null));
  const assigned = applyManagers(
    result,
    new Map([
      ["a", 1],
      ["b", 2],
    ]),
    day,
  );
  assert.equal(assigned[0].manager, 1);
  assert.equal(prepare(rows, assigned, day).result[0].manager, 1);
});

test("filling a blank DOB reuses the generated code and ambiguous identities need a code", () => {
  const source = { row: 2, fields: { "Full Name": "Test Name" } };
  const { result } = prepare([source], [], day);
  const filled = prepare(
    [{ ...source, fields: { ...source.fields, "Date of Birth": "1990-01-01" } }],
    result,
    day,
  );
  assert.equal(filled.result.length, 1);
  assert.equal(filled.result[0].code, result[0].code);
  const twins = prepare([source, { ...source, row: 3 }], [], day);
  assert.ok(prepare([source], twins.result, day).blocked);
});
