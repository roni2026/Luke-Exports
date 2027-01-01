import { test } from "node:test";
import assert from "node:assert/strict";
import Excel from "exceljs";
import { buildGridDraft, gridDates, validateGridCells } from "../src/attendance-grid.ts";
import { gridWorkbook, readGridWorkbook } from "../src/app/attendance/grid/workbook.ts";

const month = "2024-02";
const dates = gridDates(month);
const people = [{ id: "00000000-0000-4000-8000-000000000003", code: "0003", name: "Fixture" }];
const row = { employee_id: people[0].id, work_date: dates[0], status: "Present" };

test("grid has exact month dates and blank cells leave saved attendance alone", () => {
  assert.equal(dates.at(-1), "2024-02-29");
  assert.equal(gridDates("2025-02").length, 28);
  const parsed = buildGridDraft([{ number: 2, code: "0003", statuses: ["P", "", "HD"] }], dates, people, dates.at(-1));
  assert.deepEqual(parsed, { rows: [row, { ...row, status: "Half day", work_date: dates[2] }], issues: [] });
  assert.equal(validateGridCells([row, row], month, dates.at(-1)), null);
  assert.equal(validateGridCells([{ ...row, work_date: "2024-03-01" }], month, "2024-03-01"), null);
});

test("review flags duplicate employee rows, invalid statuses and future dates", () => {
  const parsed = buildGridDraft([
    { number: 2, code: "0003", statuses: ["CL", "HD"] },
    { number: 3, code: "0003", statuses: ["P"] },
  ], dates, people, dates[0]);
  assert.deepEqual(parsed.rows, []);
  assert.match(parsed.issues[0], /supported attendance status/);
  assert.match(parsed.issues[1], /through the current day/);
  assert.match(parsed.issues[2], /repeated employee code/);
});

test("round-trips the actual Excel template and preserves leading zeroes", async () => {
  const book = new Excel.Workbook();
  await book.xlsx.load(await gridWorkbook(month, people));
  const sheet = book.getWorksheet("Month grid");
  assert.equal(sheet.getCell("A2").value, "0003");
  sheet.getCell("C2").value = "P";
  const file = new File([await book.xlsx.writeBuffer()], "fixture.xlsx");
  assert.deepEqual(await readGridWorkbook(file, month, people, dates.at(-1)), { rows: [row], issues: [] });
  await assert.rejects(readGridWorkbook(file, "2024-03", people, "2024-03-31"), /selected month/);
  sheet.getCell("C2").value = { formula: '"P"', result: "P" };
  await assert.rejects(readGridWorkbook(new File([await book.xlsx.writeBuffer()], "fixture.xlsx"), month, people, dates.at(-1)), /not formulas/);
});
