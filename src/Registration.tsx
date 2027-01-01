import { useContext, useState, useRef, useEffect } from "react";
import { ArrowLeft, ArrowRight, Check, Save, UserRoundPlus } from "lucide-react";
import { Roster } from "./PortalUI";
import { active, type Employee } from "./master";
import {
  dateKeys,
  draft,
  duplicates,
  money,
  required,
  saveEmployee,
  sections,
  startEmployee,
  validate,
} from "./lifecycle";
import { Documents, PhotoInput } from "./EmployeeFiles";
import type { Open } from "./preview";

const options: Record<string, string[]> = {
  Gender: ["Female", "Male", "Other", "Prefer not to say"],
  "Marital Status": ["Single", "Married", "Divorced", "Widowed", "Other"],
  "Employment Type": [
    "Full-time",
    "Part-time",
    "Permanent",
    "Contract",
    "Temporary",
    "Trainee",
    "Apprentice",
    "Intern",
    "Other",
  ],
  "Payment Mode": ["Bank transfer", "Cash", "Cheque"],
  "Pay Frequency": ["Monthly", "Weekly", "Fortnightly", "Daily"],
};
for (const name of [
  "PF Applicable",
  "ESI Applicable",
  "International Worker",
  "EPS Eligible",
  "Overtime Eligible",
  "Voluntary PF above Ceiling",
])
  options[name] = ["Yes", "No"];

export default function Registration({
  id,
  day,
  open,
  update,
  record,
}: {
  id?: number;
  day: string;
  open: Open;
  update: (list: Employee[]) => void;
  record: (event: string) => void;
}) {
  const list = useContext(Roster);
  const [p, set] = useState(() => (id == null ? startEmployee(list) : list[id]));
  const [step, setStep] = useState(p.draftStep ?? 0);
  const [attempt, setAttempt] = useState(false);
  const [busy, setBusy] = useState(false);
  const steps = useRef<HTMLElement>(null);
  useEffect(() => {
    const current = steps.current?.querySelector("button[aria-current]");
    if (current && steps.current && steps.current.scrollWidth > steps.current.clientWidth)
      current.scrollIntoView({ block: "nearest", inline: "center" });
  }, [step]);
  const f = p.fields;
  const manager = p.manager == null ? undefined : list[p.manager];
  const review = step === sections.length - 1;
  const errors = validate(p, list, day);
  const warnings = duplicates(p, list);
  const needs = draft(p) || p.registered ? required(f) : new Set(["Full Name"]);
  const blocks = (i: number) => sections[i].keys.some((k) => errors[k]);
  const move = (target: number) => {
    if (target > step) {
      const invalid = sections.findIndex((_, i) => i < target && blocks(i));
      if (invalid !== -1) {
        setStep(invalid);
        setAttempt(true);
        window.scrollTo({ top: 0 });
        return;
      }
    }
    setStep(target);
    setAttempt(false);
    window.scrollTo({ top: 0 });
  };
  function commit(asDraft: boolean) {
    if (!asDraft && Object.keys(errors).length) {
      setStep(sections.findIndex((_, i) => blocks(i)));
      setAttempt(true);
      return;
    }
    update(saveEmployee(list, p, day, asDraft ? step : undefined));
    record(
      asDraft ? "Saved registration draft" : draft(p) ? "Registered employee" : "Edited employee",
    );
    if (asDraft) open("Directory", 1);
    else open("Employee", p.id);
  }
  const field = (key: string) => {
    const value = f[key] ?? "";
    const choices = options[key];
    const change = (v: string) => set({ ...p, fields: { ...f, [key]: v } });
    const invalid = attempt && errors[key];
    return (
      <label key={key}>
        <span>
          {key}
          {needs.has(key) && <b> *</b>}
        </span>
        {key === "Reporting Manager" ? (
          <select
            value={p.manager ?? ""}
            onChange={(e) => {
              const selected = e.target.value === "" ? undefined : Number(e.target.value);
              set({
                ...p,
                manager: selected,
                fields: { ...f, [key]: selected == null ? "" : list[selected].name },
              });
            }}
          >
            <option value="">Select manager</option>
            {list
              .filter((q) => active(q) && q.id !== p.id)
              .map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name} · {q.code}
                </option>
              ))}
          </select>
        ) : choices ? (
          <select value={value} onChange={(e) => change(e.target.value)}>
            <option value="">Select…</option>
            {value && !choices.includes(value) && <option>{value}</option>}
            {choices.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        ) : (
          <input
            autoComplete="off"
            type={dateKeys.includes(key) ? "date" : key === "Email" ? "email" : "text"}
            inputMode={
              money.includes(key)
                ? "decimal"
                : ["Aadhaar", "UAN", "Mobile", "Account Number"].includes(key)
                  ? "numeric"
                  : undefined
            }
            value={value}
            onChange={(e) => change(e.target.value)}
            aria-invalid={!!invalid}
          />
        )}
        {invalid && <small role="alert">{invalid}</small>}
      </label>
    );
  };
  return (
    <div className="enrolment">
      <aside ref={steps} className="card stepper">
        {sections.map((s, i) => (
          <button
            key={s.name}
            aria-current={step === i ? "step" : undefined}
            disabled={busy}
            onClick={() => move(i)}
          >
            <span>{i < step && !blocks(i) ? <Check size={16} /> : i + 1}</span>
            {s.name}
          </button>
        ))}
      </aside>
      <section className="card workspace-card">
        <div className="split">
          <h2>
            <UserRoundPlus size={20} />
            {review ? "Review employee" : sections[step].name}
          </h2>
          <span className="pill">{p.code}</span>
        </div>
        <p className="muted mt-2">
          Step {step + 1} of {sections.length} · Fictional data only. Drafts and files clear on
          refresh or sign out.
        </p>
        {attempt && blocks(step) && (
          <p className="problem" role="alert">
            Check the fields below before continuing.
          </p>
        )}
        {warnings.length > 0 && (
          <p className="duplicate-note" role="status">
            Possible duplicate: {warnings.join(", ")}. Check before confirming.
          </p>
        )}
        {step < 5 && <div className="hr-form">{sections[step].keys.map(field)}</div>}
        {step === 5 && (
          <Documents
            person={p}
            day={day}
            record={record}
            save={(documents) => set({ ...p, documents })}
          />
        )}
        {step === 6 && (
          <PhotoInput person={p} busyChange={setBusy} save={(photo) => set({ ...p, photo })} />
        )}
        {review && (
          <div className="review-sections">
            {sections.slice(0, -1).map((section, i) => (
              <section key={section.name}>
                <div className="split">
                  <h3>{section.name}</h3>
                  <button className="text-link" onClick={() => move(i)}>
                    Edit
                  </button>
                </div>
                {i === 5 ? (
                  <p>{p.documents?.map((d) => d.kind).join(", ") || "No documents"}</p>
                ) : i === 6 ? (
                  p.photo ? (
                    <img
                      className="rounded-full size-16 object-cover"
                      src={p.photo.thumb}
                      alt="Profile"
                    />
                  ) : (
                    <p>Initials only</p>
                  )
                ) : (
                  <dl className="fields-grid">
                    {section.keys
                      .filter((k) => f[k] || k === "Reporting Manager")
                      .map((k) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>
                            {k === "Reporting Manager" ? manager?.name || "Not assigned" : f[k]}
                          </dd>
                        </div>
                      ))}
                  </dl>
                )}
              </section>
            ))}
          </div>
        )}
        <div className="split wizard-actions">
          <button
            className="text-link"
            disabled={busy}
            onClick={() =>
              step
                ? move(step - 1)
                : id == null || draft(p)
                  ? open("Directory")
                  : open("Employee", p.id)
            }
          >
            <ArrowLeft size={16} />
            {step ? "Back" : "Cancel"}
          </button>
          {draft(p) && (
            <button disabled={busy} className="text-link ml-auto" onClick={() => commit(true)}>
              <Save size={16} />
              Save draft
            </button>
          )}
          <button
            className="primary"
            disabled={busy}
            onClick={() => (review ? commit(false) : move(step + 1))}
          >
            {review
              ? draft(p)
                ? "Confirm registration"
                : "Confirm changes"
              : step === 6
                ? "Review draft"
                : "Continue"}
            <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </div>
  );
}
