"use client";

import { useRef, useState, type FormEvent } from "react";
import { attendanceEntry, attendanceLabel, attendanceStatuses, editableAttendance, type AttendanceDay,
  type AttendanceDraft, type AttendanceEntry, type AttendancePerson } from "../../saved-attendance";
import { saveAttendance } from "./actions";
import type { AttendanceMonthStatus } from "../../attendance-month";
import { scheduleLabel, type PlannedShift } from "../../staff-schedule";

const panel = "card workspace-card min-w-0 space-y-4";
const field = "min-h-11 w-full min-w-0 rounded-md border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const indiaTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

function ManualFields({ person, busy, save }: {
  person: AttendancePerson; busy: boolean; save: (row: AttendanceEntry) => void;
}) {
  const [error, setError] = useState("");
  const [status, setStatus] = useState(person.entry?.status ?? "Present");
  const clocks = status === "Present" || status === "Half day";
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const row = attendanceEntry({
      employee_id: person.id, status, clock_in: data.get("clock_in") ?? "",
      clock_out: data.get("clock_out") ?? "", remarks: data.get("remarks"),
    });
    if (!row) { setError("Enter both times with out after in, or leave both blank."); return; }
    setError("");
    save(row);
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="grid min-w-0 gap-3">
        <label className="grid gap-1 text-sm font-semibold">Status
          <select className={field} value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
            {attendanceStatuses.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        {clocks && <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-sm font-semibold">In time (IST)
            <input className={field} name="clock_in" type="time" defaultValue={person.entry?.clock_in} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-semibold">Out time (IST)
            <input className={field} name="clock_out" type="time" defaultValue={person.entry?.clock_out} />
          </label>
        </div>}
        <label className="grid gap-1 text-sm font-semibold">Remarks (optional)
          <textarea className={field} name="remarks" rows={2} maxLength={240} defaultValue={person.entry?.remarks} />
        </label>
        {error && <p className="problem" role="alert">{error}</p>}
        <button className="primary min-h-11 justify-self-start">Save entry</button>
      </fieldset>
    </form>
  );
}

export default function DailyAttendance({ initial, day, today, monthStatus, schedule }: {
  initial: AttendanceDay; day: string; today: string; monthStatus: AttendanceMonthStatus | null; schedule: Record<string, PlannedShift> | null;
}) {
  const [snapshot, setSnapshot] = useState(initial);
  const [employee, setEmployee] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [limit, setLimit] = useState(25);
  const [draft, setDraft] = useState<AttendanceDraft>();
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [reloadRequired, setReloadRequired] = useState(false);
  const request = useRef<{ payload: string; id: string } | null>(null);
  const disabled = !!busy || reloadRequired || monthStatus !== "Open";
  const eligible = snapshot.people.filter(editableAttendance);
  const selected = eligible.find((p) => p.id === employee);
  const matches = snapshot.people.filter((p) => {
    const label = attendanceLabel(p);
    const category = p.legacy ? "Legacy record" : p.leave ? "On leave" : label;
    return (filter === "All" || category === filter) && `${p.name} ${p.code}`.toLowerCase().includes(query.trim().toLowerCase());
  });
  const names = new Map(snapshot.people.map((p) => [p.id, p]));
  const saved = snapshot.people.filter((p) => !p.leave && !p.legacy && p.entry).length;
  const onLeave = snapshot.people.filter((p) => p.leave && !p.legacy).length;
  const legacy = snapshot.people.filter((p) => p.legacy).length;
  const latest = snapshot.latest;

  async function persist(source: "manual" | "workbook" | "undo", rows: AttendanceEntry[] = []) {
    if (disabled) return;
    const payload = JSON.stringify([snapshot.revision, source, rows]);
    if (source !== "undo" && request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    const id = source === "undo" ? latest?.id : request.current?.id;
    if (!id) return;
    setBusy(source === "undo" ? "Undoing latest batch…" : "Saving attendance…");
    setNotice(undefined);
    try {
      const result = await saveAttendance(day, snapshot.revision, id, source, rows);
      if ("message" in result && result.message) {
        setNotice({ message: result.message, error: true });
        return;
      }
      request.current = null;
      setDraft(undefined);
      if (result.snapshot) {
        setSnapshot(result.snapshot);
        setNotice({ message: source === "undo" ? "Latest batch undone." :
          result.count === 0 ? "Nothing changed; the saved rows already match." : `Saved ${result.count} ${result.count === 1 ? "entry" : "entries"}.` });
      } else {
        setReloadRequired(true);
        setNotice({ message: "Saved, but the day could not reload. Reload the page before making more changes.", error: true });
      }
    } catch {
      setNotice({ message: "Could not confirm the change. Review saved attendance before submitting again.", error: true });
    } finally { setBusy(""); }
  }

  async function workbook(file: File | undefined) {
    if (!file) return;
    setDraft(undefined);
    setNotice(undefined);
    setBusy("Reading workbook in this browser…");
    try {
      const { parseAttendance } = await import("./workbook");
      setDraft(await parseAttendance(file, snapshot.people, day));
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : "Could not read the workbook.", error: true });
    } finally { setBusy(""); }
  }

  return (
    <>
      <form method="get" className={`${panel} flex flex-wrap items-end gap-3`} onSubmit={(event) => {
        if (draft && !window.confirm("Change the day and discard the unsaved workbook review?")) event.preventDefault();
      }}>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">Attendance date (IST)
          <input className={field} type="date" name="day" min="2000-01-01" max={today} defaultValue={day} required />
        </label>
        <button className="primary min-h-11" disabled={!!busy}>View day</button>
      </form>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Daily attendance totals">
        {([["Recorded attendance", saved], ["On approved leave", onLeave], ["Legacy records", legacy],
          ["Not recorded", snapshot.people.length - saved - onLeave - legacy]] as const).map(([label, count]) => (
          <div className={panel} key={label}><p className="text-sm font-semibold">{label}</p><p className="text-2xl font-bold">{count}</p></div>
        ))}
      </div>
      {busy && <p role="status">{busy}</p>}
      {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "problem" : "font-semibold"}>{notice.message}</p>}
      {monthStatus !== "Open" && <p className="problem" role="status">{monthStatus ?
        `This month is ${monthStatus.toLowerCase()}. Attendance is read-only.` :
        "Month status is unavailable. Attendance edits and undo are disabled until it can be checked."}</p>}
      {monthStatus === "Open" && <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className={panel}>
          <h2 className="text-lg font-bold">Manual entry</h2>
          <p className="text-sm">Day shifts only. Clock times are optional; if entered, both must be on the same day.</p>
          <label className="grid gap-1 text-sm font-semibold">Employee
            <select className={field} value={employee} onChange={(event) => setEmployee(event.target.value)} disabled={disabled}>
              <option value="">Select employee</option>
              {eligible.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.code}</option>)}
            </select>
          </label>
          {selected ? <ManualFields key={`${selected.id}-${snapshot.revision}`} person={selected} busy={disabled}
            save={(row) => {
              if (!draft || window.confirm("Save this entry and discard the unsaved workbook review?")) void persist("manual", [row]);
            }} />
            : <p className="text-sm">{eligible.length ? "Select an employee to add or edit their entry." : "No employees can be edited for this day."}</p>}
        </section>
        <section className={panel}>
          <h2 className="text-lg font-bold">Excel import</h2>
          <p className="text-sm">Use the one-day template. Enter a status for each row you want to save; leave the other rows blank. A file is reviewed here before any rows are sent.</p>
          <div className="flex flex-wrap gap-3">
            <button className="text-link min-h-11" disabled={disabled || !eligible.length} onClick={async () => {
              setBusy("Preparing the daily template…");
              try { await (await import("./workbook")).attendanceTemplate(snapshot.people, day); }
              catch { setNotice({ message: "Could not generate the daily template.", error: true }); }
              finally { setBusy(""); }
            }}>Download daily template</button>
          </div>
          <label className="grid gap-1 text-sm font-semibold">Choose Excel workbook (up to 2 MB)
            <input className={field} type="file" accept=".xlsx" disabled={disabled || !eligible.length} onChange={(event) => {
              void workbook(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }} />
          </label>
          {draft && <div className="space-y-3">
            <h3 className="font-bold">Workbook review · {draft.rows.length} valid · {draft.issues.length} issues</h3>
            {!!draft.issues.length && <div role="alert" className="problem">
              <p>Correct the workbook and reselect it. No rows can be saved with issues.</p>
              <ul className="list-disc pl-5">{draft.issues.slice(0, 8).map((issue) => <li key={issue}>{issue}</li>)}</ul>
              {draft.issues.length > 8 && <p>Plus {draft.issues.length - 8} more issues.</p>}
            </div>}
            {!!draft.rows.length && <details>
              <summary className="min-h-11 cursor-pointer py-2 font-semibold">Review all valid rows</summary>
              <ul className="max-h-80 space-y-2 overflow-y-auto py-2 text-sm">
                {draft.rows.map((row) => {
                  const person = names.get(row.employee_id);
                  return <li className="break-words" key={row.employee_id}>
                    <strong>{person?.name} · {person?.code}</strong> · {row.status}
                    {row.clock_in ? ` · ${row.clock_in}–${row.clock_out}` : ""}
                    {row.remarks ? ` · ${row.remarks}` : ""}
                    <br />{person?.entry ? `Current entry: ${person.entry.status}${person.entry.clock_in ? ` · ${person.entry.clock_in}–${person.entry.clock_out}` : ""}${person.entry.remarks ? ` · ${person.entry.remarks}` : ""}` : "New entry"}
                  </li>;
                })}
              </ul>
            </details>}
            <p className="text-sm">{draft.rows.filter((row) => names.get(row.employee_id)?.entry).length} reviewed rows already have a saved entry. Saving applies the reviewed values.</p>
            <div className="flex flex-wrap gap-3">
              <button className="primary min-h-11" disabled={disabled || !!draft.issues.length || !draft.rows.length}
                onClick={() => void persist("workbook", draft.rows)}>Save reviewed batch</button>
              <button className="text-link min-h-11" disabled={!!busy} onClick={() => setDraft(undefined)}>Discard review</button>
            </div>
          </div>}
        </section>
      </div>}
      <section className={panel}>
        <h2 className="text-lg font-bold">Latest batch</h2>
        {latest ? <>
          <p>{latest.source === "manual" ? "Manual entry" : "Excel import"} · {latest.count} {latest.count === 1 ? "row" : "rows"} · {indiaTime.format(new Date(latest.at))} IST</p>
          {monthStatus === "Open" && <button className="text-link min-h-11" disabled={disabled} onClick={() => {
            if (window.confirm(draft ? "Undo the latest batch and discard the unsaved workbook review?" :
              "Undo the latest batch and restore its previous attendance values?")) void persist("undo");
          }}>Undo latest batch</button>}
        </> : <p>No batch is currently available to undo for this day.</p>}
      </section>
      <section className={panel} aria-label="Daily records">
        <h2 className="text-lg font-bold">Daily records · {day}</h2>
        <p className="text-sm">Approved leave takes precedence in this view. Existing attendance is retained underneath it. Legacy records are flagged, not copied or edited here.</p>
        {schedule === null && <p className="text-sm" role="status">The shift schedule is unavailable. Saved attendance is shown below.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">Search by name or code
            <input className={field} value={query} onChange={(event) => { setQuery(event.target.value); setLimit(25); }} />
          </label>
          <label className="grid gap-1 text-sm font-semibold">Filter by status
            <select className={field} value={filter} onChange={(event) => { setFilter(event.target.value); setLimit(25); }}>
              {["All", ...attendanceStatuses, "On leave", "Legacy record", "Not recorded"].map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
        </div>
        <p className="text-sm">{matches.length} {matches.length === 1 ? "employee" : "employees"}</p>
        {!matches.length ? <p>No records match this view.</p> : <ul className="divide-y divide-slate-300">
          {matches.slice(0, limit).map((person) => (
            <li className="grid min-w-0 gap-1 break-words py-3 sm:grid-cols-2" key={person.id}>
              <div>
                <p><strong>{person.name}</strong> · {person.code}{!person.active ? " (former)" : ""}</p>
                {schedule && <p className="text-sm">Planned: {scheduleLabel(schedule[person.id])}</p>}
              </div>
              <div><strong>{attendanceLabel(person)}</strong>
                {!person.leave && !person.legacy && person.entry && <>
                  {person.entry.clock_in && <span> · {person.entry.clock_in}–{person.entry.clock_out} IST</span>}
                  {person.entry.remarks && <p className="text-sm">{person.entry.remarks}</p>}
                </>}
              </div>
            </li>
          ))}
        </ul>}
        {matches.length > limit && <button className="text-link min-h-11" onClick={() => setLimit((count) => count + 25)}>Show more records</button>}
      </section>
    </>
  );
}
