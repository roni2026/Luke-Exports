"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { elapsedOvertime, readableMinutes, type OvertimeDay, type OvertimePerson, type OvertimeProblem } from "../../../saved-overtime";
import { changeOvertime } from "./actions";

const panel = "card workspace-card min-w-0 space-y-4";
const field = "min-h-11 min-w-0 w-full rounded-md border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const label = "grid min-w-0 gap-1 text-sm font-semibold";
const problems: Record<OvertimeProblem, string> = {
  employee: "The employee is not eligible on this date.",
  legacy: "A legacy attendance or leave record exists.",
  leave: "Approved leave covers this date.",
  attendance: "Save a Present or Half day entry with both clock times first.",
};

function IntervalForm({ person, disabled, save }: { person: OvertimePerson; disabled: boolean; save: (form: FormData) => void }) {
  const [start, setStart] = useState(person.entry?.start ?? "");
  const [end, setEnd] = useState(person.entry?.end ?? "");
  const elapsed = elapsedOvertime(start, end);
  const outside = !!elapsed && (start < person.clock_in || end > person.clock_out);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (elapsed && !outside && !disabled) save(new FormData(event.currentTarget));
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={disabled} className="grid min-w-0 gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Overtime start (IST)
            <input className={field} type="time" name="start" min={person.clock_in} max={person.clock_out}
              value={start} onChange={(event) => setStart(event.target.value)} required />
          </label>
          <label className={label}>Overtime end (IST)
            <input className={field} type="time" name="end" min={person.clock_in} max={person.clock_out}
              value={end} onChange={(event) => setEnd(event.target.value)} required />
          </label>
        </div>
        <p className="text-sm" aria-live="polite">{outside ? "Times must fall within the saved clock interval." :
          elapsed ? `Duration: ${readableMinutes(elapsed)}` : "Enter a start and a later end on this day."}</p>
        <label className={label}>Reason for overtime
          <textarea className={field} name="reason" maxLength={240} rows={2} defaultValue={person.entry?.reason} required />
        </label>
        <button className="primary min-h-11 justify-self-start" disabled={outside || !elapsed}>
          {person.entry ? "Save overtime change" : "Record overtime"}
        </button>
      </fieldset>
    </form>
  );
}

export default function OvertimeDesk({ initial, day, today }: { initial: OvertimeDay; day: string; today: string }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [employee, setEmployee] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(false);
  const open = snapshot.month_status === "Open";
  const selected = snapshot.people.find((person) => person.id === employee);
  const entries = snapshot.people.filter((person) => person.entry);
  const matching = entries.filter((person) => `${person.name} ${person.code}`.toLowerCase().includes(query.trim().toLowerCase()));
  const dayMinutes = entries.reduce((sum, person) => sum + (person.entry?.minutes ?? 0), 0);
  const monthMinutes = snapshot.month_days.reduce((sum, row) => sum + row.minutes, 0);

  async function change(person: OvertimePerson, kind: "save" | "remove", form: FormData | null) {
    if (busy || reload || !open) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await changeOvertime(day, person.id, snapshot.day_revision, person.revision, kind, form);
      if ("message" in result && result.message) { setNotice({ message: result.message, error: true }); return; }
      if (result.snapshot) {
        setSnapshot(result.snapshot);
        setNotice({ message: kind === "remove" ? "Overtime removed." : "Overtime saved." });
      } else {
        setNotice({ message: "Saved, but the register did not refresh. Reload before making another change.", error: true });
        setReload(true);
      }
    } catch { setNotice({ message: "Could not confirm the change. Reload to check before retrying.", error: true }); }
    finally { setBusy(false); }
  }

  return (
    <>
      <form method="get" className={`${panel} flex flex-wrap items-end gap-3`}>
        <label className={label}>Work date (IST)
          <input className={field} type="date" defaultValue={day} name="day" min="2000-01-01" max={today} required />
        </label>
        <button className="primary min-h-11" disabled={busy}>View date</button>
      </form>
      <div className="grid gap-3 sm:grid-cols-3">
        <section className={panel}><h2 className="text-sm font-semibold">Recorded on {day}</h2><p className="text-xl font-bold">{readableMinutes(dayMinutes)} · {entries.length} {entries.length === 1 ? "entry" : "entries"}</p></section>
        <section className={panel}><h2 className="text-sm font-semibold">Recorded in {day.slice(0, 7)}</h2><p className="text-xl font-bold">{readableMinutes(monthMinutes)} · {snapshot.month_days.length} {snapshot.month_days.length === 1 ? "date" : "dates"}</p></section>
        <section className={panel}><h2 className="text-sm font-semibold">Month status</h2><p className="text-xl font-bold">{snapshot.month_status}</p></section>
      </div>
      {!open && <p className="problem" role="status">This month is read-only. Overtime can only be changed in an open month.</p>}
      {busy && <p role="status">Saving overtime change…</p>}
      {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "problem" : "font-semibold"}>{notice.message}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {open && <section className={panel}>
          <h2 className="text-lg font-bold">Record or edit overtime</h2>
          <p className="text-sm">Save attendance and actual clocks first. A schedule or a worked off day does not create overtime automatically.</p>
          <label className={label}>Employee with saved attendance
            <select id="overtime-editor" className={field} value={employee} disabled={busy || reload} onChange={(event) => setEmployee(event.target.value)}>
              <option value="">Select employee</option>
              {snapshot.people.map((person) => <option key={person.id} value={person.id}>
                {person.name} · {person.code}{person.problem ? " (not eligible)" : ""}
              </option>)}
            </select>
          </label>
          {!snapshot.people.length && <p>No saved daily attendance for this date.</p>}
          {selected && <>
            <p className="text-sm">Attendance: <strong>{selected.status}</strong>{selected.clock_in && ` · ${selected.clock_in}–${selected.clock_out} IST`}</p>
            {selected.problem ? <p className="problem">{problems[selected.problem]}</p> :
              <IntervalForm key={`${selected.id}-${selected.revision}`} person={selected} disabled={busy || reload}
                save={(form) => void change(selected, "save", form)} />}
            {selected.entry && <button className="text-link min-h-11" disabled={busy || reload} onClick={() => {
              if (window.confirm("Remove this overtime entry? Saved attendance will not change.")) void change(selected, "remove", null);
            }}>Remove overtime entry</button>}
          </>}
        </section>}
        <section className={panel}>
          <h2 className="text-lg font-bold">Entries for {day}</h2>
          <label className={label}>Search recorded entries
            <input className={field} value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          {matching.length ? <ul className="divide-y divide-slate-300">
            {matching.map((person) => person.entry && <li key={person.id} className="break-words py-3">
              <p><strong>{person.name}</strong> · {person.code}</p>
              <p>{person.entry.start}–{person.entry.end} IST · {readableMinutes(person.entry.minutes)}</p>
              <p>{person.entry.reason}</p>
              {open && <button className="text-link min-h-11" disabled={busy || reload}
                onClick={() => { setEmployee(person.id); document.getElementById("overtime-editor")?.focus(); }}>Edit or remove</button>}
            </li>)}
          </ul> : <p>{entries.length ? "No entries match this search." : "No overtime recorded for this date."}</p>}
        </section>
      </div>
      <section className={panel}>
        <h2 className="text-lg font-bold">Dates with overtime · {day.slice(0, 7)}</h2>
        {snapshot.month_days.length ? <ul className="divide-y divide-slate-300">
          {snapshot.month_days.map((row) => <li className="flex flex-wrap items-center gap-x-3" key={row.work_date}>
            <Link className="text-link inline-flex min-h-11 items-center" aria-current={day === row.work_date ? "page" : undefined}
              href={`/attendance/overtime?day=${row.work_date}`} prefetch={false}>{row.work_date}</Link>
            <span>{readableMinutes(row.minutes)} · {row.entries} {row.entries === 1 ? "entry" : "entries"}</span>
          </li>)}
        </ul> : <p>No overtime recorded for this month.</p>}
      </section>
    </>
  );
}
