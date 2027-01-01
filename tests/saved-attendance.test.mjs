import { test } from "node:test";
import assert from "node:assert/strict";
import Excel from "exceljs";
import { attendanceDate, attendanceEntry, attendanceLabel, workbookDraft, workbookHeaders } from "../src/saved-attendance.ts";
import { parseAttendance } from "../src/app/attendance/workbook.ts";

const day = "2024-11-30";
const person = {
  id: "00000000-0000-4000-8000-000000000007", code: "0007", name: "Fixture",
  eligible: true, legacy: false, active: true, leave: null, entry: null,
};
const entry = { employee_id: person.id, status: "Present", clock_in: "09:00", clock_out: "17:00", remarks: "" };

test("validates India-local calendar dates and paired same-day clocks", () => {
  assert.equal(attendanceDate("2024-02-29"), true);
  assert.equal(attendanceDate("2025-02-29"), false);
  assert.equal(attendanceDate("2024-11-31"), false);
  assert.deepEqual(attendanceEntry(entry), entry);
  for (const changes of [{ clock_out: "" }, { clock_in: "22:00" }, { clock_out: "24:00" },
    { status: "Absent" }, { status: "Casual leave" }, { remarks: "x".repeat(241) }])
    assert.equal(attendanceEntry({ ...entry, ...changes }), null);
  assert.equal(attendanceLabel({ ...person, entry, leave: "CL" }), "Casual leave");
  assert.equal(attendanceLabel({ ...person, entry, leave: "CL", legacy: true }), "Legacy record");
});

test("review blocks duplicate employees, wrong dates and employees on approved leave", () => {
  const other = { ...person, id: "00000000-0000-4000-8000-000000000008", code: "0008", leave: "SL" };
  const { rows, issues } = workbookDraft([
    { number: 2, values: ["0007", day, "P", "09:00", "17:00", ""] },
    { number: 4, values: ["0007", day, "P", "09:00", "17:00", ""] },
    { number: 5, values: ["0007", "2024-12-01", "P", "09:00", "17:00", ""] },
    { number: 6, values: ["0008", day, "A", "", "", ""] },
  ], [person, other], day);
  assert.deepEqual(rows, [entry]);
  assert.match(issues[0], /Row 4: Repeated/);
  assert.match(issues[1], /Row 5: Date/);
  assert.match(issues[2], /Row 6: Employee is not editable/);
});

test("reads an actual Excel workbook, preserving text codes and accepting formatted Excel clocks", async () => {
  const book = new Excel.Workbook();
  const sheet = book.addWorksheet("Attendance");
  sheet.addRow([...workbookHeaders]);
  const row = sheet.addRow(["0007", new Date(`${day}T00:00:00Z`), "Present", 9 / 24, 17 / 24, ""]);
  row.getCell(4).numFmt = "hh:mm";
  row.getCell(5).numFmt = "hh:mm";
  const file = new File([await book.xlsx.writeBuffer()], "fixture.xlsx");
  assert.deepEqual(await parseAttendance(file, [person], day), { rows: [entry], issues: [] });
  row.getCell(3).value = { formula: '"Present"', result: "Present" };
  const formula = new File([await book.xlsx.writeBuffer()], "fixture.xlsx");
  await assert.rejects(parseAttendance(formula, [person], day), /not formulas/);
});
