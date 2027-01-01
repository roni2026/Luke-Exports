"use client";

import { useState } from "react";
import { attendanceColumns, attendanceExportRows, monthlyTotals, type AttendanceMonth } from "../../../attendance-month";
import { closeAttendanceMonth } from "./actions";

const panel = "card workspace-card min-w-0 space-y-3";
const field = "min-h-11 min-w-0 w-full rounded-md border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const indiaTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
const displayTime = (value: string) => `${indiaTime.format(new Date(value))} IST`;

export default function MonthlyAttendance({ initial, month, current }: { initial: AttendanceMonth; month: string; current: string }) {
  const [report, setReport] = useState(initial);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const rows = report.rows.filter((row) => `${row.name} ${row.code}`.toLowerCase().includes(query.trim().toLowerCase()));
  const totals = monthlyTotals(rows);

  async function close(target: "Approved" | "Locked") {
    if (busy || !window.confirm(target === "Approved" ?
      "Approve this month? Approval freezes this report and stops attendance edits, undo, and changes to approved leave for this month. You cannot reopen it here." :
      "Lock this approved month? The frozen report will not change, and this cannot be undone here.")) return;
    setBusy(target === "Approved" ? "Approving month…" : "Locking month…");
    setNotice(undefined);
    try {
      const result = await closeAttendanceMonth(month, report.revision, target);
      if ("snapshot" in result && result.snapshot) {
        setReport(result.snapshot);
        setNotice({ message: target === "Approved" ? "Month approved. The report is now frozen." : "Month locked." });
      } else setNotice({ message: result.message ?? "Reload to check the month status.", error: true });
    } catch {
      setNotice({ message: "Could not confirm closeout. Reload before retrying.", error: true });
    } finally { setBusy(""); }
  }

  async function exportReport() {
    setNotice(undefined);
    setBusy("Preparing the full report…");
    try {
      const { default: Excel } = await import("exceljs");
      const book = new Excel.Workbook();
      const info = book.addWorksheet("Report information");
      info.addRows([["Calendar month", month], ["Status", report.status], ["Through (IST)", report.through],
        ["Approved (IST)", report.approved_at ? displayTime(report.approved_at) : ""],
        ["Locked (IST)", report.locked_at ? displayTime(report.locked_at) : ""],
        ["Coverage", report.legacy ? "Partial: legacy records exist and are not included." : "Saved attendance and approved leave only."],
        ["Note", "Blank days are not inferred. This report is not a payroll calculation."]]);
      info.getColumn(1).width = 23;
      info.getColumn(2).width = 72;
      const sheet = book.addWorksheet("Attendance", { views: [{ state: "frozen", ySplit: 1 }] });
      sheet.addRow(["Employee Code", "Name", ...attendanceColumns.map(([, label]) => label)]);
      sheet.getRow(1).font = { bold: true };
      sheet.addRows(attendanceExportRows(report.rows));
      sheet.columns.forEach((column, i) => { column.width = i === 1 ? 34 : 18; });
      const url = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `Attendance-${month}-${report.status.toLowerCase()}.xlsx`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setNotice({ message: "Could not create the Excel report.", error: true });
    } finally { setBusy(""); }
  }

  return (
    <>
      <form method="get" className={`${panel} flex flex-wrap items-end gap-3`}>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">Calendar month (IST)
          <input className={field} type="month" name="month" min="2000-01" max={current} defaultValue={month} required />
        </label>
        <button className="primary min-h-11" disabled={!!busy}>View month</button>
      </form>
      <section className={panel} aria-label="Month closeout">
        <h2 className="text-xl font-bold">{month} · {report.status}</h2>
        <p>{report.status === "Open" ? `Live records through ${report.through} (IST). A month can be approved after it ends.` :
          "This frozen report includes the employee names and totals as reviewed at approval. Daily edits and changes to approved leave are blocked."}</p>
        {report.legacy && <p className="problem" role="alert">Legacy attendance, approved leave, or a closed payroll run exists for this month. Legacy data is not included, and this month cannot be newly approved here.</p>}
        {report.approved_at && <p className="text-sm">Approved {displayTime(report.approved_at)}
          {report.locked_at ? ` · Locked ${displayTime(report.locked_at)}` : ""}</p>}
        {report.status === "Open" && <p className="text-sm">Check missing days and verify the records before approval. Approval cannot be reversed in this workspace.</p>}
        <div className="flex flex-wrap gap-3">
          {report.status === "Open" && <button className="primary min-h-11" disabled={!!busy || !report.can_approve}
            onClick={() => void close("Approved")}>Approve month</button>}
          {report.status === "Approved" && <button className="primary min-h-11" disabled={!!busy}
            onClick={() => void close("Locked")}>Lock approved month</button>}
          <button className="text-link min-h-11" disabled={!!busy || !report.rows.length} onClick={() => void exportReport()}>Download full Excel report</button>
        </div>
        {busy && <p role="status">{busy}</p>}
        {notice && <p className={notice.error ? "problem" : "font-semibold"} role={notice.error ? "alert" : "status"}>{notice.message}</p>}
      </section>
      <section className={panel} aria-label="Employee attendance totals">
        <h2 className="text-lg font-bold">Employee totals</h2>
        <p className="text-sm">One category per employee-day. Approved leave takes precedence over saved attendance. Half days are counted as recorded days, not converted to pay. Unrecorded days are not inferred.</p>
        <label className="grid max-w-sm gap-1 text-sm font-semibold">Search employee or code
          <input className={field} value={query} onChange={(event) => { setQuery(event.target.value); setLimit(30); }} />
        </label>
        <p className="text-sm">{rows.length} of {report.rows.length} employees with included records</p>
        <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-300 p-4 sm:grid-cols-3 lg:grid-cols-6" aria-label="Totals for matching employees">
          {attendanceColumns.map(([key, label]) => <div key={key}><dt className="text-sm">{label}</dt><dd className="text-xl font-bold">{totals[key]}</dd></div>)}
        </dl>
        {rows.length ? (
          <ul className="divide-y divide-slate-300">
            {rows.slice(0, limit).map((row) => (
              <li className="grid min-w-0 items-center gap-2 break-words py-3 lg:grid-cols-[2fr_5fr]" key={row.employee_id}>
                <p><strong>{row.name}</strong> · {row.code}</p>
                <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
                  {attendanceColumns.map(([key, label]) => <div key={key}><dt>{label}</dt><dd className="font-semibold">{row[key]}</dd></div>)}
                </dl>
              </li>
            ))}
          </ul>
        ) : <p>{report.rows.length ? "No employees match this search." : "No saved attendance or approved leave days to report."}</p>}
        {rows.length > limit && <button className="text-link min-h-11" onClick={() => setLimit((value) => value + 30)}>Show more employees</button>}
      </section>
    </>
  );
}
