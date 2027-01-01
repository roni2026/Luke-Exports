import { workbookDraft, workbookHeaders, editableAttendance, type AttendancePerson } from "../../saved-attendance.ts";
import type { Cell } from "exceljs";

function cellText(cell: Cell, clock = false) {
  if (cell.formula) throw new Error("Use plain cell values, not formulas.");
  const value = cell.value;
  if (value instanceof Date) {
    const iso = value.toISOString();
    return clock && /^(1899-12-30|1904-01-01)T/.test(iso) && iso.endsWith(":00.000Z") ? iso.slice(11, 16) : iso.slice(0, 10);
  }
  return cell.text.trim();
}

export async function parseAttendance(file: File, people: AttendancePerson[], day: string) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 2_000_000) throw new Error("Choose an .xlsx file up to 2 MB.");
  const { default: Excel } = await import("exceljs");
  const book = new Excel.Workbook();
  try { await book.xlsx.load(await file.arrayBuffer()); }
  catch { throw new Error("The workbook could not be read. Use the daily template."); }
  const sheet = book.getWorksheet("Attendance");
  if (!sheet || book.worksheets.length !== 1 || sheet.rowCount > 2501 ||
      workbookHeaders.some((header, index) => cellText(sheet.getRow(1).getCell(index + 1)) !== header)) {
    throw new Error("Use the daily template with one Attendance sheet and unchanged column headings.");
  }
  const lines: { number: number; values: string[] }[] = [];
  sheet.eachRow((row, number) => {
    if (row.actualCellCount && row.cellCount > workbookHeaders.length) {
      let extra = false;
      row.eachCell((cell, column) => { if (column > workbookHeaders.length && cell.value !== null) extra = true; });
      if (extra) throw new Error("Use only the six columns in the template.");
    }
    if (number > 1) lines.push({ number, values: workbookHeaders.map((_, index) => cellText(row.getCell(index + 1), index === 3 || index === 4)) });
  });
  const draft = workbookDraft(lines, people, day);
  if (draft.rows.length > 500) draft.issues.push("Use up to 500 filled employee rows per batch.");
  return draft;
}

export async function attendanceTemplate(people: AttendancePerson[], day: string) {
  const { default: Excel } = await import("exceljs");
  const book = new Excel.Workbook();
  const sheet = book.addWorksheet("Attendance", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.addRow([...workbookHeaders]);
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((column) => { column.width = 21; column.numFmt = "@"; });
  for (const person of people.filter(editableAttendance)) sheet.addRow([person.code, day]);
  const url = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `Daily-attendance-${day}.xlsx`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
