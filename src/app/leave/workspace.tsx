"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { annualBalance, balanceTypes, leaveTypes, type LeaveCode, type LeaveSnapshot, type SavedRequest } from "../../saved-leave";
import { saveLeave } from "./actions";

const types = Object.entries(balanceTypes) as [keyof typeof balanceTypes, string][];
const field = "min-h-11 min-w-0 w-full rounded-md border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const panel = "card workspace-card min-w-0 space-y-3";
const caption = "text-sm text-slate-700";
const indiaTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-1 text-sm font-semibold">{label}{children}</label>;
}

export default function LeaveDesk({ initial, selected, year, today }: {
  initial: LeaveSnapshot; selected: string | null; year: number; today: string;
}) {
  const [snapshot, setSnapshot] = useState(initial);
  const [filter, setFilter] = useState("All");
  const [requestCode, setRequestCode] = useState<LeaveCode>("CL");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error: boolean }>();
  const [reloadRequired, setReloadRequired] = useState(false);
  const keys = useRef<Partial<Record<"credit" | "request", string>>>({});
  const employee = snapshot.employees.find((person) => person.id === selected);
  const canCreate = employee?.status === "Active" && !snapshot.legacy;
  const rows = snapshot.requests.filter((row) => filter === "All" || row.status === filter);
  const min = `${year}-01-01`, max = `${year}-12-31`, defaultDate = today.startsWith(`${year}-`) ? today : min;
  const disabled = busy || reloadRequired;

  async function mutate(data: FormData, form?: HTMLFormElement, kind?: "credit" | "request") {
    if (!employee || disabled) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await saveLeave(employee.id, year, data);
      if ("message" in result && result.message) { setNotice({ message: result.message, error: true }); return; }
      if (kind) delete keys.current[kind];
      form?.reset();
      if (kind === "request") setRequestCode("CL");
      if (result.snapshot) {
        setSnapshot(result.snapshot);
        setNotice({ message: "Saved.", error: false });
      } else {
        setReloadRequired(true);
        setNotice({ message: "Saved, but the view could not refresh. Reload before making more changes.", error: true });
      }
    } catch {
      setNotice({ message: "Could not confirm the save. Reload to check before submitting again.", error: true });
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>, kind: "credit" | "request") {
    event.preventDefault();
    const form = event.currentTarget, values = new FormData(form);
    values.set("action", kind);
    values.set("id", keys.current[kind] ??= crypto.randomUUID());
    void mutate(values, form, kind);
  }

  function decide(request: SavedRequest, status: "Approved" | "Rejected" | "Cancelled") {
    if (status === "Cancelled" && !window.confirm("Cancel this request? Any booked days will be released.")) return;
    const data = new FormData();
    data.set("action", "decision");
    data.set("id", request.id);
    data.set("expected", request.status);
    data.set("status", status);
    void mutate(data);
  }

  return (
    <>
      <form className={`${panel} grid items-end gap-3 sm:grid-cols-[2fr_1fr_auto]`} method="get">
        <Field label="Employee">
          <select className={field} name="employee" defaultValue={employee?.id ?? ""} required>
            <option value="">Select employee</option>
            {snapshot.employees.map((person) => <option key={person.id} value={person.id}>
              {person.name} · {person.code}{person.status === "Left" ? " (former)" : ""}
            </option>)}
          </select>
        </Field>
        <Field label="Calendar year"><input className={field} name="year" type="number" min={2000} max={2199} defaultValue={year} required /></Field>
        <button className="primary min-h-11" disabled={busy || !snapshot.employees.length}>View leave</button>
      </form>
      {!employee ? <p>{snapshot.employees.length ? "Select an employee to view their leave." : "Add an employee to the saved staff roster first."}</p> : <>
        <h2 className="text-xl font-bold">{employee.name} · {year}</h2>
        {snapshot.legacy && <p className="problem" role="alert">Legacy leave exists for this employee and year. New credits, requests and approvals are blocked until the legacy records are reviewed. The figures below cover only the saved leave desk.</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          {types.map(([code, name]) => {
            const { credited, booked, unbooked } = annualBalance(snapshot, code);
            return <section className={panel} key={code} aria-label={name}>
              <h3 className="font-bold">{name}</h3>
              <p className="text-2xl font-bold">{unbooked} <span className="text-sm font-semibold">days unbooked</span></p>
              <p className={caption}>{credited} credited · {booked} approved</p>
            </section>;
          })}
        </div>
        <p className={caption}>Totals include every dated credit and approved day in {year}, including future bookings. Approval checks the credits available on each leave date.</p>
        {snapshot.comp_off && <section className={panel} aria-label="Comp-off balance">
          <h3 className="font-bold">Comp-off · all years</h3>
          <p className="text-2xl font-bold">{(snapshot.comp_off.earned_half_units - snapshot.comp_off.booked_half_units) / 2} <span className="text-sm font-semibold">days unbooked</span></p>
          <p className={caption}>{snapshot.comp_off.earned_half_units / 2} earned · {snapshot.comp_off.booked_half_units / 2} approved. Only credits earned before the requested date can be used.</p>
        </section>}
        {notice && <p className={notice.error ? "problem" : "font-semibold"} role={notice.error ? "alert" : "status"}>{notice.message}</p>}
        {busy && <p role="status">Saving leave change…</p>}
        {canCreate && <div className="grid gap-4 lg:grid-cols-2">
          {(["request", "credit"] as const).map((kind) => <section className={panel} key={kind}>
            <h3 className="text-lg font-bold">{kind === "request" ? "Record leave request" : "Add balance credit"}</h3>
            <p className={caption}>{kind === "credit" ? "Credits are manual; no annual allowance is added automatically." :
              requestCode === "CO" ? "Book one whole day with a full-day credit or two half-day credits. Pending requests don’t reserve credits." :
              "Whole calendar days, inclusive of weekends and holidays. Split requests across years."}</p>
            <form onSubmit={(event) => submit(event, kind)}>
              <fieldset disabled={disabled} className="grid min-w-0 gap-3">
                <Field label="Leave type">
                  <select className={field} name="code" value={kind === "request" ? requestCode : undefined}
                    onChange={kind === "request" ? (event) => setRequestCode(event.target.value as LeaveCode) : undefined}>
                    {types.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                    {kind === "request" && snapshot.comp_off && <option value="CO">Comp-off</option>}
                  </select>
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={kind === "credit" ? "Effective date" : requestCode === "CO" ? "Leave date" : "First day"}>
                    <input className={field} type="date" name="from" min={min} max={max} defaultValue={defaultDate} required />
                  </Field>
                  {kind === "credit" ?
                    <Field label="Days to credit"><input className={field} type="number" name="days" min={0.5} max={366} step={0.5} required /></Field> :
                    requestCode !== "CO" && <Field label="Last day"><input className={field} type="date" name="to" min={min} max={max} defaultValue={defaultDate} required /></Field>}
                </div>
                <Field label="Reason"><textarea className={field} name="reason" maxLength={500} required rows={2} /></Field>
                <button className="primary min-h-11 justify-self-start">{kind === "credit" ? "Save credit" : "Save pending request"}</button>
              </fieldset>
            </form>
          </section>)}
        </div>}
        <section className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-bold">Requests</h3>
            <Field label="Request status">
              <select className={field} value={filter} onChange={(event) => setFilter(event.target.value)}>
                {["All", "Pending", "Approved", "Rejected", "Cancelled"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
          </div>
          {rows.length === 0 ? <p>No requests in this view.</p> : <ul className="divide-y divide-slate-300">
            {rows.map((row) => <li key={row.id} className="space-y-2 break-words py-4">
              <p><strong>{leaveTypes[row.code]}</strong> · {row.status} · {row.days} {row.days === 1 ? "day" : "days"}</p>
              <p>{row.from_date} to {row.to_date} · {row.reason}</p>
              {row.decisions.length > 0 && <p className={caption}>{row.decisions.map((d) => `${d.status} ${indiaTime.format(new Date(d.at))} IST`).join(" · ")}</p>}
              <div className="flex flex-wrap gap-3">
                {row.status === "Pending" && <>
                  {canCreate && <button className="primary min-h-11" disabled={disabled} onClick={() => decide(row, "Approved")}>Approve</button>}
                  <button className="text-link min-h-11" disabled={disabled} onClick={() => decide(row, "Rejected")}>Reject</button>
                </>}
                {(row.status === "Pending" || row.status === "Approved") &&
                  <button className="text-link min-h-11" disabled={disabled} onClick={() => decide(row, "Cancelled")}>Cancel request</button>}
              </div>
            </li>)}
          </ul>}
        </section>
        <section className={panel}>
          <h3 className="text-lg font-bold">Credit history</h3>
          {snapshot.credits.length === 0 ? <p>No credits recorded this year.</p> : <ul className="divide-y divide-slate-300">
            {snapshot.credits.map((row) => <li key={row.id} className="break-words py-3">
              <strong>{leaveTypes[row.code]} · +{row.days} {row.days === 1 ? "day" : "days"}</strong><br />
              {row.effective_on} · {row.reason}
            </li>)}
          </ul>}
        </section>
      </>}
    </>
  );
}
