"use client";

import Link from "next/link";
import { useState } from "react";
import { gridCodes, type GridCell, type GridProblem, type GridReviewCell, type GridSnapshot } from "../../../attendance-grid";
import { attendanceStatuses } from "../../../saved-attendance";
import { reviewGrid, saveGrid } from "./actions";

const panel = "card workspace-card min-w-0 space-y-4";
const field = "min-h-11 min-w-0 w-full rounded-md border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const formatTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const problemText: Record<GridProblem, string> = {
  employee: "Employee is not eligible on this date.",
  leave: "Approved leave already covers this date.",
  legacy: "A legacy attendance or approved leave record exists.",
  clocks: "Clock times are already saved. Change this entry in daily attendance if needed.",
};
type Review = { id: string; input: GridCell[]; checked: GridReviewCell[] };

export default function AttendanceGrid({ initial, month, current }: { initial: GridSnapshot; month: string; current: string }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [draft, setDraft] = useState<Review>();
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [limit, setLimit] = useState(25);
  const [mode, setMode] = useState("All cells");
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [reloadRequired, setReloadRequired] = useState(false);
  const editable = snapshot.status === "Open" && snapshot.people.length > 0 && !reloadRequired;
  const people = new Map(snapshot.people.map((person) => [person.id, person]));
  const blocked = draft?.checked.filter((cell) => cell.problem).length ?? 0;
  const changed = draft?.checked.filter((cell) => !cell.problem && cell.status !== cell.previous).length ?? 0;
  const unchanged = (draft?.checked.length ?? 0) - blocked - changed;
  const rows = draft?.checked.filter((cell) => mode === "All cells" ||
    (mode === "Blocked" ? cell.problem : !cell.problem && cell.status !== cell.previous)) ?? [];

  async function download() {
    setBusy("Preparing workbook…");
    setNotice(undefined);
    try {
      const { gridWorkbook } = await import("./workbook");
      const url = URL.createObjectURL(new Blob([await gridWorkbook(month, snapshot.people)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `Attendance-grid-${month}.xlsx`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setNotice({ message: "Could not generate the template.", error: true }); }
    finally { setBusy(""); }
  }

  async function open(file?: File) {
    if (!file || busy || !editable) return;
    setDraft(undefined);
    setIssues([]);
    setNotice(undefined);
    setMode("All cells");
    setLimit(25);
    setBusy("Reading workbook and checking saved attendance…");
    try {
      const { readGridWorkbook } = await import("./workbook");
      const { issues: found, rows: input } = await readGridWorkbook(file, month, snapshot.people, snapshot.through);
      if (found.length) { setIssues(found); return; }
      const result = await reviewGrid(month, snapshot.revision, input);
      if ("cells" in result && result.cells) setDraft({ id: crypto.randomUUID(), input, checked: result.cells });
      else setNotice({ message: result.message ?? "Could not review the workbook.", error: true });
    } catch (error) { setNotice({ message: error instanceof Error ? error.message : "Could not read the workbook.", error: true }); }
    finally { setBusy(""); }
  }

  async function save() {
    if (!draft || busy || blocked || !changed || !editable ||
      !window.confirm(`Apply ${changed} attendance changes to ${month}? Blank cells and saved remarks will be kept.`)) return;
    setBusy("Saving the reviewed workbook…");
    setNotice(undefined);
    try {
      const result = await saveGrid(month, snapshot.revision, draft.id, draft.input);
      if ("saved" in result && result.saved) {
        setDraft(undefined);
        if (result.snapshot) {
          setSnapshot(result.snapshot);
          setNotice({ message: `Saved ${result.saved.cells} ${result.saved.cells === 1 ? "cell" : "cells"} across ${result.saved.days} ${result.saved.days === 1 ? "day" : "days"}.` });
        } else {
          setReloadRequired(true);
          setNotice({ message: "Saved, but the month could not refresh. Reload before importing again.", error: true });
        }
      } else setNotice({ message: result.message ?? "Could not save the workbook.", error: true });
    } catch { setNotice({ message: "Could not confirm the save. Check saved attendance before retrying.", error: true }); }
    finally { setBusy(""); }
  }

  return (
    <>
      <form method="get" className={`${panel} flex flex-wrap items-end gap-3`} onSubmit={(event) => {
        if (draft && !window.confirm("Change the month and discard this unsaved review?")) event.preventDefault();
      }}>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">Calendar month (IST)
          <input className={field} type="month" name="month" min="2000-01" max={current} defaultValue={month} required />
        </label>
        <button className="primary min-h-11" disabled={!!busy}>View month</button>
      </form>
      <section className={panel}>
        <h2 className="text-lg font-bold">{month} · {snapshot.status}</h2>
        {snapshot.status !== "Open" ? <p role="status">This month is read-only. Choose an open month to import.</p> :
          !snapshot.people.length ? <p>No active employees are eligible for the selected month.</p> : <>
            <p className="text-sm">Use the template as-is and enter statuses through {snapshot.through} (IST). It accepts up to 1,000 filled cells per workbook and 500 per date. The original file stays in this browser.</p>
            <p className="text-sm">{attendanceStatuses.map((status, i) => `${gridCodes[i]} = ${status}`).join(" · ")}</p>
            <button className="text-link min-h-11" disabled={!!busy || !editable} onClick={() => void download()}>Download month-grid template</button>
            <label className="grid max-w-lg gap-1 text-sm font-semibold">Choose Excel workbook (up to 2 MB)
              <input type="file" className={field} accept=".xlsx"
                disabled={!!busy || !editable} onChange={(event) => {
                  void open(event.currentTarget.files?.[0]);
                  event.currentTarget.value = "";
                }} />
            </label>
          </>}
        {snapshot.latest && <p className="text-sm">Last grid import: {snapshot.latest.cells} cells across {snapshot.latest.days} days · {formatTime.format(new Date(snapshot.latest.at))} IST. To undo a changed date, open its daily attendance page while the batch is still the latest for that date.</p>}
        {busy && <p role="status">{busy}</p>}
        {notice && <p className={notice.error ? "problem" : "font-semibold"} role={notice.error ? "alert" : "status"}>{notice.message}</p>}
        {issues.length > 0 && <div className="problem" role="alert">
          <p>{issues.length} workbook {issues.length === 1 ? "issue" : "issues"}. Correct the file and choose it again. No entries were saved.</p>
          <ul className="list-disc pl-5">{issues.slice(0, 12).map((issue, i) => <li key={i}>{issue}</li>)}</ul>
          {issues.length > 12 && <p>Plus {issues.length - 12} more.</p>}
        </div>}
      </section>
      {draft && <section className={panel} aria-label="Review attendance cells">
        <h2 className="text-lg font-bold">Workbook review</h2>
        <p role="status">{changed} to change · {unchanged} unchanged · {blocked} blocked</p>
        {!!blocked && <p className="problem" role="alert">This workbook cannot be saved. Fix or clear all blocked cells and review it again.</p>}
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-semibold">Show cells
            <select className={field} value={mode} onChange={(event) => { setMode(event.target.value); setLimit(25); }}>
              {["All cells", "Changes", "Blocked"].map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <button className="primary min-h-11" disabled={!!busy || !!blocked || !changed || !editable} onClick={() => void save()}>Save reviewed cells</button>
          <button className="text-link min-h-11" disabled={!!busy} onClick={() => setDraft(undefined)}>Discard review</button>
        </div>
        {rows.length ? <ul className="divide-y divide-slate-300">
          {rows.slice(0, limit).map((cell) => {
            const person = people.get(cell.employee_id);
            return <li className="grid min-w-0 items-center gap-2 break-words py-2 sm:grid-cols-2" key={`${cell.work_date}:${cell.employee_id}`}>
              <div>
                <strong>{person?.name ?? "Employee unavailable"}</strong>{person ? ` · ${person.code}` : ""}
                <br /><Link className="text-link inline-flex min-h-11 items-center" href={`/attendance?day=${cell.work_date}`} prefetch={false}
                  onClick={(event) => { if (!window.confirm("Open daily attendance and discard this unsaved review?")) event.preventDefault(); }}>{cell.work_date}</Link>
              </div>
              <div>
                <p>{cell.previous ?? "Not recorded"} → <strong>{cell.status}</strong></p>
                {cell.problem && <p className="text-sm font-semibold">{problemText[cell.problem]}</p>}
              </div>
            </li>;
          })}
        </ul> : <p>No cells in this view.</p>}
        {rows.length > limit && <button className="text-link min-h-11" onClick={() => setLimit((prev) => prev + 25)}>Show more cells</button>}
      </section>}
    </>
  );
}
