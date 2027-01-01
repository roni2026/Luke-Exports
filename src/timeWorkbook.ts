import type { Worksheet, Cell } from "exceljs";
import { normalDate, norm, type Employee } from "./master.ts";
import {
  decode,
  emptyExtra,
  emptyRow,
  monthDates,
  pending,
  type TimeData,
  type Draft,
} from "./time.ts";

const columns = [
  "Employee Code",
  "Name",
  "Date",
  "Status",
  "In Time",
  "Out Time",
  "Shift",
  "Remarks",
];
const overtime = [
  "Employee Code",
  "Name",
  "Date",
  "Start",
  "End",
  "Hours",
  "Reason",
  "Pay or Pending Off",
];
export async function template(day: string, staff: Employee[]) {
  const Excel = await import("exceljs");
  const book = new Excel.default.Workbook();
  for (const [name, headers] of [
    ["Attendance", columns],
    ["Overtime", overtime],
  ] as const) {
    const sheet = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    const header = sheet.addRow(headers);
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF087D73" } };
    sheet.columns.forEach((c) => {
      c.width = 23;
      c.numFmt = "@";
    });
    if (name === "Attendance") for (const p of staff) sheet.addRow([p.code, p.name, day]);
  }
  return new Blob([await book.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
function cellText(cell: Cell) {
  const v = cell.formula ? cell.result : cell.value;
  if (v == null) return "";
  if (v instanceof Date)
    return v
      .toISOString()
      .slice(v.getUTCFullYear() < 1901 ? 11 : 0, v.getUTCFullYear() < 1901 ? 16 : 10);
  if (typeof v === "number" && /^0+$/.test(cell.numFmt))
    return String(v).padStart(Math.min(cell.numFmt.length, 50), "0");
  return (cell.formula ? String(v) : cell.text).trim();
}
export function sheetRows(sheet: Worksheet) {
  const lines: string[][] = [];
  sheet.eachRow((row) => {
    if (lines.length > 10000 || row.cellCount > 366)
      throw Error("Use up to 10,000 rows and 366 columns.");
    const cells = Array.from({ length: row.cellCount }, (_, i) => cellText(row.getCell(i + 1)));
    if (cells.some(Boolean)) lines.push(cells);
  });
  if (!lines.length) return { headers: [], lines: [] };
  return { headers: lines.shift()!, lines };
}
export type Sheet = ReturnType<typeof sheetRows>;
const clean = (s: string) => norm(s).replace(/[^a-z0-9]/g, "");
export function mapping(headers: string[], ot = false) {
  return Object.fromEntries(
    (ot ? overtime : columns).map((h) => [h, headers.findIndex((v) => clean(v) === clean(h))]),
  );
}
function dateValue(v: string, defaultDay: string) {
  if (!v) return defaultDay;
  if (/^[3456]\d{4}$/.test(v))
    return new Date((Number(v) - 25569) * 86400000).toISOString().slice(0, 10);
  return normalDate(v) || v;
}
function timeValue(v: string) {
  if (!v) return "";
  if (/^(0?\.\d+|0)$/.test(v)) {
    const mins = Math.round(Number(v) * 1440);
    return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  }
  const m = v.match(/^(\d\d?):(\d\d)(?::\d\d)?\s*(am|pm)?$/i);
  if (!m) return v;
  const hour = m[3] ? (Number(m[1]) % 12) + (norm(m[3]) === "pm" ? 12 : 0) : Number(m[1]);
  return `${String(hour).padStart(2, "0")}:${m[2]}`;
}
export function mappedDraft(
  data: TimeData,
  sheet: Sheet,
  map: Record<string, number>,
  ot: Sheet,
  om: Record<string, number>,
  day: string,
  grid: boolean,
  source: string,
): Draft {
  const rows: Draft["rows"] = [],
    extras: Draft["extras"] = [];
  const month = day.slice(0, 7);
  const dates = monthDates(month);
  const dateCols = sheet.headers.map((h, i) => {
    if (Object.values(map).includes(i)) return "";
    if (/^\d\d?$/.test(h)) return dates[Number(h) - 1] || h;
    return dateValue(h, "");
  });
  const read = (line: string[], m: Record<string, number>) => (h: string) =>
    line[m[h]]?.trim() || "";
  for (const line of sheet.lines) {
    const v = read(line, map),
      code = v("Employee Code");
    if (grid) {
      dateCols.forEach((d, i) => {
        if (!d || !line[i]) return;
        rows.push({
          ...emptyRow(code, d),
          status: decode(data, line[i]),
          shift: v("Shift"),
          remarks: v("Remarks"),
        });
      });
    } else {
      if (!v("Status") && !v("In Time") && !v("Out Time") && !v("Remarks")) continue;
      rows.push({
        ...emptyRow(code, dateValue(v("Date"), day)),
        status: decode(data, v("Status") || (!v("In Time") ? "" : "Present")),
        start: timeValue(v("In Time")),
        end: timeValue(v("Out Time")),
        shift: v("Shift"),
        remarks: v("Remarks"),
      });
    }
  }
  for (const line of ot.lines) {
    const v = read(line, om);
    if (!["Start", "End", "Hours", "Reason", "Pay or Pending Off"].some((h) => v(h))) continue;
    const choice = v("Pay or Pending Off");
    extras.push({
      ...emptyExtra(v("Employee Code"), dateValue(v("Date"), day)),
      start: timeValue(v("Start")),
      end: timeValue(v("End")),
      hours: v("Hours"),
      reason: v("Reason"),
      choice: norm(choice) === "pay" ? "Pay" : norm(choice) === "pending off" ? pending : choice,
    });
  }
  if (!rows.length && !extras.length)
    throw Error(
      "No attendance or overtime values found. Check the mapping and fill in the status column.",
    );
  if (rows.length + extras.length > 10000)
    throw Error("Split this file into batches of at most 10,000 entries.");
  return { rows, extras, source, reason: "", grid: grid ? month : undefined };
}
