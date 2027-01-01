import type { Cell } from "exceljs";
import { buildGridDraft, gridDates, type GridEmployee } from "../../../attendance-grid.ts";

const sheetName = "Month grid";
const labels = ["Employee Code", "Name"];

function workbookText(cell: Cell, date = false) {
  if (cell.formula) throw new Error("Use plain cell values, not formulas.");
  const value = cell.value;
  if (date && value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number" && /^0+$/.test(cell.numFmt)) return String(value).padStart(Math.min(50, cell.numFmt.length), "0");
  return cell.text.trim();
}

export async function readGridWorkbook(file: File, month: string, people: GridEmployee[], through: string) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 2_000_000) throw new Error("Choose an .xlsx file up to 2 MB.");
  const { default: Excel } = await import("exceljs");
  const book = new Excel.Workbook();
  try { await book.xlsx.load(await file.arrayBuffer()); }
  catch { throw new Error("The workbook could not be read. Use the month-grid template."); }
  const sheet = book.getWorksheet(sheetName), dates = gridDates(month);
  const expected = [...labels, ...dates];
  if (!sheet || book.worksheets.length !== 1 || sheet.rowCount > 2501 ||
      expected.some((label, i) => workbookText(sheet.getRow(1).getCell(i + 1), i >= 2) !== label))
    throw new Error("Use the template for the selected month, with one sheet and the original headings.");
  const lines: { number: number; code: string; statuses: string[] }[] = [];
  sheet.eachRow((row, number) => {
    if (row.cellCount > expected.length) row.eachCell((cell, col) => {
      if (col > expected.length && cell.value !== null) throw new Error("Remove columns outside the template.");
    });
    if (number>1) lines.push({ number, code: workbookText(row.getCell(1)),
      statuses: dates.map((_, i) => workbookText(row.getCell(i + 3))) });
  });
  return buildGridDraft(lines, dates, people, through);
}

export async function gridWorkbook(month: string, people: GridEmployee[]) {
  const { default: Excel } = await import("exceljs");
  const book = new Excel.Workbook();
  const sheet = book.addWorksheet(sheetName, { views: [{ state: "frozen", xSplit: 2, ySplit: 1 }] });
  sheet.addRow([...labels, ...gridDates(month)]);
  sheet.columns.forEach((column, i) => { column.width = i === 1 ? 32 : 16; column.numFmt = "@"; });
  sheet.getRow(1).font = { bold: true };
  for (const person of people.slice(0, 2500)) sheet.addRow([person.code, person.name]);
  return book.xlsx.writeBuffer();
}
