"use client";

import { useEffect, useState } from "react";
import Employment from "../../Employment";
import type { Employee, Fields } from "../../master";
import type { Change } from "../../lifecycle";
import { readEmployment, type EmploymentState } from "./employment-actions";

const discard = () => undefined;
const differences = [
  ["Designation", "previous_designation", "designation"],
  ["Department", "previous_department", "department"],
  ["Location", "previous_location", "location"],
  ["Grade", "previous_grade", "grade"],
] as const;

export default function EmploymentPanel({ person, id, day, save, task }: {
  person: Employee; id: string; day: string;
  save: (kind: Change, values: Fields, manager?: number) => Promise<string | undefined>;
  task: (item: string, done: boolean) => Promise<string | undefined>;
}) {
  const [state, setState] = useState<EmploymentState>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    readEmployment(id).then((result) => {
      if (!current) return;
      if ("message" in result) setError(result.message);
      else setState(result.state);
    }).catch(() => { if (current) setError("Employment history could not be loaded. Reload to try again."); });
    return () => { current = false; };
  }, [id]);
  if (error) return <p className="problem" role="alert">{error}</p>;
  if (!state) return <p role="status">Loading employment details…</p>;
  return (
    <div className="stack">
      <Employment p={{ ...person, tasks: state.tasks }} day={day} update={discard} record={discard}
        persistJob={save} persistTask={task} />
      <section className="card workspace-card">
        <h2>Employment history</h2>
        {!state.history.length && <p className="muted">No employment changes have been logged yet.</p>}
        {state.history.map(({ id: eventId, date, event, details }) => (
          <article className="border-b border-slate-200 py-3 last:border-b-0" key={eventId}>
            <p className="font-semibold">{date} · {event}</p>
            {details?.item && <p>{details.done ? "Completed" : "Reopened"}: {details.item}</p>}
            {details?.manager_name && <p>Manager: {details.manager_name}</p>}
            {details?.reason && <p>Reason: {details.reason}</p>}
            {details?.remarks && <p>Remarks: {details.remarks}</p>}
            {event === "Rehire" && details && <p>Previous service: {details.previous_joining || "Unknown"} to {details.previous_leaving || "Unknown"}</p>}
            {details && differences.map(([label, before, after]) => (
              details[before] !== details[after]
                ? <p key={label}>{label}: {details[before] || "—"} → {details[after] || "—"}</p> : null
            ))}
          </article>
        ))}
      </section>
    </div>
  );
}
