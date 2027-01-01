import { useContext, useState } from "react";
import {
  ArrowUpRight,
  ArrowRightLeft,
  ClipboardCheck,
  UserMinus,
  UserRoundCheck,
} from "lucide-react";
import { active, type Employee, type Fields } from "./master";
import { changeJob, former, type Change } from "./lifecycle";
import { Card, Modal, Roster } from "./PortalUI";

function JobDialog({
  action,
  p,
  day,
  close,
  save,
}: {
  action: Change;
  p: Employee;
  day: string;
  close: () => void;
  save: (list: Employee[]) => void;
}) {
  const list = useContext(Roster);
  const exit = action === "Remove employee";
  const reports = list.filter((q) => active(q) && q.manager === p.id);
  const [manager, setManager] = useState<number | undefined>(exit ? undefined : p.manager);
  const [values, setValues] = useState<Fields>({
    Date: day,
    Designation: p.job,
    Grade: p.fields.Grade || "",
    Department: p.department,
    "Work Location": p.location,
  });
  const [error, setError] = useState("");
  const [review, setReview] = useState(false);
  const fields = exit
    ? ["Reason", "Remarks"]
    : action === "Promotion"
      ? ["Designation", "Grade", "Remarks"]
      : action === "Transfer"
        ? ["Department", "Work Location", "Remarks"]
        : ["Designation", "Department", "Work Location", "Remarks"];
  const dateLabel = exit
    ? "Last working day"
    : action === "Rehire"
      ? "Rejoining date"
      : "Effective date";
  const showManager = !exit || reports.length > 0;
  return (
    <Modal title={review ? `Confirm: ${action}` : action} close={close}>
      <p className="mb-4">
        <strong>{p.name}</strong>
        <small>
          {p.code} · {p.job}
        </small>
      </p>
      {exit && (
        <p className="muted mb-4">
          The record and documents will be retained in Former Employees.{" "}
          {reports.length > 0 &&
            `Reassign ${reports.map((q) => q.name).join(", ")} before confirming.`}
        </p>
      )}
      <form
        className="stack-form"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            const updated = changeJob(list, p.id, action, values, manager, day);
            if (review) save(updated);
            else {
              setReview(true);
              setError("");
            }
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <label>
          {dateLabel}
          <input
            type="date"
            required
            max={day}
            value={values.Date}
            disabled={review}
            onChange={(e) => setValues({ ...values, Date: e.target.value })}
          />
        </label>
        {fields.map((k) => (
          <label key={k}>
            {k}
            <input
              required={k === "Reason"}
              value={values[k] || ""}
              disabled={review}
              onChange={(e) => setValues({ ...values, [k]: e.target.value })}
            />
          </label>
        ))}
        {showManager && (
          <label>
            {exit ? "Reassign direct reports to" : "Reporting manager"}
            <select
              disabled={review}
              required={exit}
              value={manager ?? ""}
              onChange={(e) =>
                setManager(e.target.value === "" ? undefined : Number(e.target.value))
              }
            >
              <option value="">{exit ? "Select an employee" : "No manager"}</option>
              {list
                .filter((q) => active(q) && q.id !== p.id)
                .map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name} · {q.code}
                  </option>
                ))}
            </select>
          </label>
        )}
        {error && (
          <p role="alert" className="problem">
            {error}
          </p>
        )}
        <div className="split">
          <button
            type="button"
            className="text-link"
            onClick={() => (review ? setReview(false) : close())}
          >
            {review ? "Back" : "Cancel"}
          </button>
          <button className={exit ? "primary danger" : "primary"}>
            {review ? (exit ? "Confirm separation" : "Confirm changes") : "Review"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function Employment({
  p,
  day,
  update,
  record,
}: {
  p: Employee;
  day: string;
  update: (list: Employee[]) => void;
  record: (action: string) => void;
}) {
  const list = useContext(Roster);
  const [change, setChange] = useState<Change>();
  const left = former(p);
  const tasks = left
    ? [
        "Collect company property",
        "Disable workplace access",
        "Complete handover",
        "Review final settlement",
        "Issue service documents",
      ]
    : [
        "Verify identity documents",
        "Collect signed contract",
        "Confirm payment details",
        "Issue ID and equipment",
        "Complete induction",
      ];
  const done = p.tasks ?? [];
  return (
    <>
      <Card title="Employment">
        <div className="shortcuts">
          {left ? (
            <button onClick={() => setChange("Rehire")}>
              <UserRoundCheck size={17} />
              Rehire
            </button>
          ) : (
            <>
              <button onClick={() => setChange("Transfer")}>
                <ArrowRightLeft size={17} />
                Transfer
              </button>
              <button onClick={() => setChange("Promotion")}>
                <ArrowUpRight size={17} />
                Promotion
              </button>
              <button onClick={() => setChange("Remove employee")}>
                <UserMinus size={17} />
                Remove employee
              </button>
            </>
          )}
        </div>
      </Card>
      <Card
        title={left ? "Exit checklist" : "Onboarding"}
        icon={ClipboardCheck}
        action={
          <span className="pill">
            {tasks.filter((t) => done.includes(t)).length} / {tasks.length}
          </span>
        }
      >
        <div className="task-list">
          {tasks.map((t) => (
            <label key={t}>
              <input
                type="checkbox"
                checked={done.includes(t)}
                onChange={(e) => {
                  const checked = e.target.checked;
                  const next = list.slice();
                  next[p.id] = {
                    ...p,
                    tasks: checked ? [...done, t] : done.filter((v) => v !== t),
                    history: [`${day} · ${checked ? "Completed" : "Reopened"}: ${t}`, ...p.history],
                  };
                  update(next);
                  record("Updated employment checklist");
                }}
              />
              {t}
            </label>
          ))}
        </div>
      </Card>
      {change && (
        <JobDialog
          p={p}
          day={day}
          action={change}
          close={() => setChange(undefined)}
          save={(next) => {
            update(next);
            record(change);
            setChange(undefined);
          }}
        />
      )}
    </>
  );
}
