"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { CompOffDay } from "./data";
import { changeCompOff } from "./actions";

const panel = "card workspace-card min-w-0 space-y-4";
const field = "min-h-11 min-w-0 w-full rounded-md border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const label = "grid min-w-0 gap-1 text-sm font-semibold";
const problems = {
  attendance: "A Present or Half day entry with both saved clock times is required. Approved leave or a legacy time record may also block this date.",
  schedule: "The saved schedule doesn’t mark this date as off. Legacy and missing schedules aren’t eligible.",
  overtime: "Overtime is already saved for this employee and date.",
  incomplete: "The saved clock-out time hasn’t passed yet.",
};
const days = (units: number) => `${units / 2} ${units === 2 ? "day" : "days"}`;

export default function CompOffDesk({ initial, day, today }: { initial: CompOffDay; day: string; today: string }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [employee, setEmployee] = useState("");
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(false);
  const selected = snapshot.people.find((person) => person.id === employee);
  const open = snapshot.month_status === "Open";
  const monthUnits = snapshot.month_days.reduce((sum, row) => sum + row.half_units, 0);
  const dayUnits = snapshot.month_days.find((row) => row.work_date === day)?.half_units ?? 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || (!selected.active && selected.problem) || busy || !open || reload) return;
    const kind = selected.active ? "reverse" : "grant";
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await changeCompOff(day, selected.id, snapshot.day_revision, selected.schedule_revision, selected.revision, kind, form);
      if ("message" in result && result.message) {
        setNotice({ message: result.message, error: true });
      } else if (result.snapshot) {
        setSnapshot(result.snapshot);
        setNotice({ message: kind === "grant" ? "Comp-off credit recorded." : "Credit reversed. The original entry remains in history." });
        document.getElementById("comp-off-employee")?.focus();
      } else {
        setReload(true);
        setNotice({ message: "Saved, but the register didn’t refresh. Reload before making another change.", error: true });
      }
    } catch {
      setReload(true);
      setNotice({ message: "Could not confirm the change. Reload to check before retrying.", error: true });
    } finally { setBusy(false); }
  }

  return (
    <>
      <form method="get" className={`${panel} flex flex-wrap items-end gap-3`}>
        <label className={label}>Work date (IST)
          <input className={field} type="date" name="day" defaultValue={day} min="2000-01-01" max={today} required />
        </label>
        <button className="primary min-h-11" disabled={busy}>View date</button>
      </form>
      <div className="grid gap-3 sm:grid-cols-3">
        <section className={panel}><h2 className="font-semibold">Credits on {day}</h2><p className="text-xl font-bold">{days(dayUnits)}</p></section>
        <section className={panel}><h2 className="font-semibold">Credits in {day.slice(0, 7)}</h2><p className="text-xl font-bold">{days(monthUnits)}</p></section>
        <section className={panel}><h2 className="font-semibold">Attendance month</h2><p className="text-xl font-bold">{snapshot.month_status}</p></section>
      </div>
      {!open && <p className="problem" role="status">This attendance month is read-only. Credits cannot be granted or reversed.</p>}
      {busy && <p role="status">Saving credit change…</p>}
      {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "problem" : "font-semibold"}>{notice.message}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {open && <section className={panel}>
          <h2 className="text-lg font-bold">Review worked off day</h2>
          {snapshot.people.length ? <label className={label}>Employee with saved attendance
            <select id="comp-off-employee" className={field} value={employee} disabled={busy || reload}
              onChange={(event) => setEmployee(event.target.value)}>
              <option value="">Select employee</option>
              {snapshot.people.map((person) => <option key={person.id} value={person.id}>
                {person.name} · {person.code}{person.active ? " (credited)" : person.problem ? " (not eligible)" : ""}
              </option>)}
            </select>
          </label> : <p>No saved attendance for this date.</p>}
          {selected && <>
            <p><strong>{selected.status}</strong>{selected.clock_in && ` · ${selected.clock_in}–${selected.clock_out} IST`}</p>
            <p>{selected.off ? selected.off_source === "override" ? "Off · one-day override" : "Weekly off · recurring schedule" : "No eligible scheduled off day"}</p>
            {!selected.active && selected.problem ? <p className="problem">{problems[selected.problem]}</p> :
              <form onSubmit={submit} key={`${selected.id}-${selected.revision}`}>
                <fieldset disabled={busy || reload} className="grid min-w-0 gap-3">
                  {!selected.active && <label className={label}>Credit amount
                    <select className={field} name="units" defaultValue="" required>
                      <option value="" disabled>Select amount</option><option value="1">Half day</option><option value="2">Full day</option>
                    </select>
                  </label>}
                  <label className={label}>{selected.active ? "Reason for reversal" : "Reason for credit"}
                    <textarea className={field} name="reason" maxLength={240} rows={2} required />
                  </label>
                  <button className="primary min-h-11 justify-self-start">{selected.active ? "Reverse credit" : "Grant credit"}</button>
                </fieldset>
              </form>}
          </>}
        </section>}
        <section className={panel}>
          <h2 className="text-lg font-bold">Credit history · {day}</h2>
          {snapshot.history.length ? <ul className="divide-y divide-slate-300">
            {snapshot.history.map((entry) => <li className="break-words py-3" key={entry.id}>
              <p><strong>{entry.name}</strong> · {entry.code}</p>
              <p>{days(entry.half_units)} · {entry.reversal_reason ? "Reversed" : "Credited"} · {entry.off_source === "override" ? "Off override" : "Weekly off"}</p>
              <p>{entry.reason}</p>
              {entry.reversal_reason && <p>Reversal: {entry.reversal_reason}</p>}
            </li>)}
          </ul> : <p>No credits recorded for this date.</p>}
        </section>
      </div>
      <section className={panel}>
        <h2 className="text-lg font-bold">Dates with active credits · {day.slice(0, 7)}</h2>
        {snapshot.month_days.length ? <ul className="divide-y divide-slate-300">
          {snapshot.month_days.map((row) => <li className="flex flex-wrap items-center gap-x-3" key={row.work_date}>
            <Link className="text-link inline-flex min-h-11 items-center" aria-current={day === row.work_date ? "page" : undefined}
              href={`/attendance/comp-off?day=${row.work_date}`} prefetch={false}>{row.work_date}</Link>
            <span>{days(row.half_units)} · {row.entries} {row.entries === 1 ? "credit" : "credits"}</span>
          </li>)}
        </ul> : <p>No active credits in this month.</p>}
      </section>
    </>
  );
}
