"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { scheduleHorizon, scheduleLabel, shiftHours, weekdays, type ScheduleSnapshot } from "../../../staff-schedule";
import { createShift, saveSchedule } from "./actions";

const panel = "card workspace-card min-w-0 space-y-4";
const field = "min-h-11 min-w-0 w-full rounded-md border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const label = "grid min-w-0 gap-1 text-sm font-semibold";

export default function ScheduleDesk({ initial, day, today }: { initial: ScheduleSnapshot; day: string; today: string }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const selection = snapshot.selection;
  const employee = snapshot.people.find((p) => p.id === selection?.id);
  const templates = new Map(snapshot.templates.map((t) => [t.id, t]));
  const disabled = busy || reload;

  async function perform(write: () => Promise<{ snapshot?: ScheduleSnapshot | null; message?: string }>, done: string, form?: HTMLFormElement) {
    if (disabled) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await write();
      if (result.message) { setNotice({ message: result.message, error: true }); return; }
      if (!result.snapshot) {
        setReload(true);
        setNotice({ message: "Saved, but the schedule could not refresh. Reload before making more changes.", error: true });
      } else {
        setSnapshot(result.snapshot);
        form?.reset();
        setNotice({ message: done });
      }
    } catch { setNotice({ message: "Could not confirm the save. Reload to check before retrying.", error: true }); }
    finally { setBusy(false); }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget, data = new FormData(form);
    void perform(() => createShift(day, employee?.id ?? null, data), "Shift template created.", form);
  }

  function change(kind: string, shift: string | null) {
    if (!selection?.can_edit) return;
    void perform(() => saveSchedule(day, selection.id, selection.revision, kind, shift), "Schedule saved.");
  }

  function submitChange(event: FormEvent<HTMLFormElement>, kind: "recurring" | "override") {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("shift");
    if (typeof value === "string" && value) change(kind, value === "none" ? null : value);
  }

  return (
    <>
      <form method="get" className={`${panel} grid items-end gap-3 sm:grid-cols-[2fr_1fr_auto]`}>
        <label className={label}>Employee
          <select className={field} name="employee" defaultValue={employee?.id ?? ""} required>
            <option value="">Select employee</option>
            {snapshot.people.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.code}{p.active ? "" : " (former)"}</option>)}
          </select>
        </label>
        <label className={label}>Schedule date (IST)
          <input className={field} name="day" type="date" min="2000-01-01" max={scheduleHorizon(today)} defaultValue={day} required />
        </label>
        <button className="primary min-h-11" disabled={busy || !snapshot.people.length}>View schedule</button>
      </form>
      {busy && <p role="status">Saving scheduling change…</p>}
      {notice && <p className={notice.error ? "problem" : "font-semibold"} role={notice.error ? "alert" : "status"}>{notice.message}</p>}
      {selection && employee ? <section className={panel}>
        <h2 className="text-xl font-bold">{employee.name} · {day}</h2>
        <p><strong>Scheduled:</strong> {scheduleLabel(selection.effective)}</p>
        {!selection.can_edit ? <p className="text-sm">You can plan for active employees from today through {scheduleHorizon(today)}, but not before their joining date.</p> :
          <div className="grid gap-5 lg:grid-cols-2" key={selection.revision}>
            {(["recurring", "override"] as const).map((kind) => {
              const isRecurring = kind === "recurring", saved = isRecurring ? selection.at_date : selection.override;
              const blocked = !isRecurring && selection.effective?.source === "legacy";
              return <section key={kind} className="space-y-3 rounded-lg border border-slate-300 p-4">
                <h3 className="font-bold">{isRecurring ? "Recurring assignment" : "One-day override"}</h3>
                <p className="text-sm">{isRecurring ?
                  "Starts on the selected date and continues until the next recurring change." :
                  "Applies only on this date. Choosing a shift here makes it a working day, even on a regular weekly off."}</p>
                {blocked ? <p className="text-sm font-semibold">A legacy assignment already covers this date.</p> :
                  <form onSubmit={(event) => submitChange(event, kind)}>
                    <fieldset disabled={disabled} className="grid min-w-0 gap-3">
                      <label className={label}>{isRecurring ? "Recurring shift" : "Override for this day"}
                        <select className={field} name="shift" defaultValue={saved ? saved.shift_id ?? "none" : ""} required>
                          <option value="">Choose a shift or exception</option>
                          <option value="none">{isRecurring ? "No recurring shift from this date" : "Day off"}</option>
                          {snapshot.templates.map((t) => <option key={t.id} value={t.id}>{t.name} · {shiftHours(t)}</option>)}
                        </select>
                      </label>
                      <div className="flex flex-wrap gap-3">
                        <button className="primary min-h-11">{isRecurring ? "Save recurring shift" : "Save one-day override"}</button>
                        {saved && <button type="button" className="text-link min-h-11" onClick={() => {
                          if (window.confirm(isRecurring ? "Remove the recurring change on this date? The preceding pattern will apply." :
                            "Remove this override and return to the normal schedule?")) change(isRecurring ? "clear_recurring" : "clear_override", null);
                        }}>{isRecurring ? "Remove dated change" : "Remove override"}</button>}
                      </div>
                    </fieldset>
                  </form>}
              </section>;
            })}
          </div>}
        <h3 className="font-bold">Recent recurring changes</h3>
        {selection.recurring.length ? <ul className="divide-y divide-slate-300">
          {selection.recurring.map((r) => <li key={r.starts_on} className="flex flex-wrap items-center gap-x-3 break-words">
            <Link className="text-link inline-flex min-h-11 items-center" prefetch={false}
              href={`/attendance/schedule?employee=${selection.id}&day=${r.starts_on}`}>{r.starts_on}</Link>
            <span>{r.shift_id ? templates.get(r.shift_id)?.name : "No recurring shift"}{r.current_employment ? "" : " · prior employment or joining date"}</span>
          </li>)}
        </ul> : <p className="text-sm">No recurring changes recorded.</p>}
      </section> : <p>{snapshot.people.length ? "Choose an employee and date to plan their schedule." : "Add an employee to the saved roster to start scheduling."}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className={panel}>
          <h2 className="text-lg font-bold">New shift template</h2>
          <p className="text-sm">An end time earlier than the start means next day. Create a new template when hours or weekly offs change; existing templates are not edited.</p>
          <form onSubmit={create}>
            <fieldset disabled={disabled} className="grid min-w-0 gap-3">
              <label className={label}>Shift name<input className={field} name="name" maxLength={60} required /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}>Start time (IST)<input className={field} type="time" name="start" required /></label>
                <label className={label}>End time (IST)<input className={field} type="time" name="end" required /></label>
              </div>
              <fieldset>
                <legend className="text-sm font-semibold">Recurring weekly off days (optional)</legend>
                <div className="flex flex-wrap gap-x-3">
                  {weekdays.map((weekday, index) => <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm" key={weekday}>
                    <input className="size-4 focus-visible:outline-2 focus-visible:outline-offset-2" type="checkbox" name="off" value={index} />{weekday}
                  </label>)}
                </div>
              </fieldset>
              <button className="primary min-h-11 justify-self-start">Create template</button>
            </fieldset>
          </form>
        </section>
        <section className={panel}>
          <h2 className="text-lg font-bold">Saved shift templates</h2>
          {snapshot.templates.length ? <ul className="divide-y divide-slate-300">
            {snapshot.templates.map((t) => <li className="break-words py-3" key={t.id}>
              <strong>{t.name}</strong><p>{shiftHours(t)}</p>
              <p className="text-sm">{t.weekly_off.length ? `Weekly off: ${t.weekly_off.map((d) => weekdays[d]).join(", ")}` : "No regular weekly offs"}</p>
            </li>)}
          </ul> : <p>No templates yet.</p>}
        </section>
      </div>
    </>
  );
}
