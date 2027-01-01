import { useContext, useState } from "react";
import { CalendarPlus, Plus } from "lucide-react";
import { Modal, Person, Roster } from "./PortalUI";
import Calendar, { EmployeePicker } from "./TimeShared";
import { active, norm } from "./master";
import { useTime } from "./TimeContext";
import {
  add,
  balance,
  category,
  credit,
  holiday,
  leaveChange,
  ledger,
  pending,
  range,
  shiftName,
  status,
  weeklyOff,
  type Credit,
  type Request,
} from "./time";

function Apply({ employee, date, close }: { employee: number; date: string; close: () => void }) {
  const { data, save } = useTime(),
    list = useContext(Roster);
  const [r, set] = useState<Request>({
    id: employee,
    type: data.policies[0].name,
    from: date,
    to: date,
    status: "Pending",
    reason: "",
  });
  const [error, setError] = useState("");
  const days = range(r.from, r.to);
  const clashes = data.requests.filter(
    (q) =>
      q.from <= r.to &&
      q.to >= r.from &&
      ["Approved", "Pending"].includes(q.status) &&
      list[q.id]?.department === list[r.id]?.department,
  );
  const off = days.filter((d) => holiday(d) || weeklyOff(data, shiftName(data, r.id, d), d));
  const [confirmed, setConfirmed] = useState(false);
  const warn = clashes.length || off.length;
  return (
    <Modal title="Apply for leave" close={close}>
      <form
        className="stack-form time-ui"
        onChange={() => setConfirmed(false)}
        onSubmit={(e) => {
          e.preventDefault();
          try {
            save(leaveChange(data, list[r.id], r), "Submitted leave request");
            close();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <label>
          Employee
          <EmployeePicker id={r.id} set={(id) => set({ ...r, id })} />
        </label>
        <label>
          Leave type
          <select value={r.type} onChange={(e) => set({ ...r, type: e.target.value })}>
            {data.policies.map((t) => (
              <option key={t.name}>{t.name}</option>
            ))}
          </select>
        </label>
        <div className="time-fields">
          <label>
            From
            <input
              type="date"
              value={r.from}
              required
              onChange={(e) =>
                set({
                  ...r,
                  from: e.target.value,
                  to: e.target.value > r.to ? e.target.value : r.to,
                })
              }
            />
          </label>
          <label>
            Through
            <input
              type="date"
              value={r.to}
              min={r.from}
              required
              onChange={(e) => set({ ...r, to: e.target.value })}
            />
          </label>
        </div>
        <p className="muted">
          {days.length} calendar days · {balance(data, r.id, r.type, r.to).left} available ·{" "}
          {days.length ? `Return ${add(r.to, 1)}` : "Check dates"}
        </p>
        <label>
          Reason (optional)
          <input value={r.reason} onChange={(e) => set({ ...r, reason: e.target.value })} />
        </label>
        {!!warn && (
          <div className="duplicate-note">
            {!!clashes.length && (
              <p>Department clash: {clashes.map((c) => list[c.id].name).join(", ")}.</p>
            )}
            {!!off.length && <p>Includes {off.length} weekly off or holiday dates.</p>}
            <button type="button" className="text-link" onClick={() => setConfirmed(!confirmed)}>
              {confirmed ? "Confirmed · undo" : "Confirm these dates"}
            </button>
          </div>
        )}
        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={!!warn && !confirmed}>
          Submit for approval
        </button>
      </form>
    </Modal>
  );
}
function CreditForm({ id, initial, close }: { id: number; initial: string; close: () => void }) {
  const { data, save, day } = useTime();
  const [c, set] = useState<Credit>({
    id,
    type: initial,
    date: day,
    days: 1,
    reason: "",
    kind: initial === pending ? "Manual" : "Opening",
  });
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal title="Adjust balance" close={close}>
      <form
        className="stack-form time-ui"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            save(credit(data, { ...c, days: remove ? -c.days : c.days }), "Adjusted leave balance");
            close();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <label>
          Employee
          <EmployeePicker id={c.id} set={(id) => set({ ...c, id })} />
        </label>
        <label>
          Leave type
          <select
            value={c.type}
            onChange={(e) => {
              setRemove(false);
              set({
                ...c,
                type: e.target.value,
                kind: e.target.value === pending ? "Manual" : "Opening",
              });
            }}
          >
            {data.policies.map((t) => (
              <option key={t.name}>{t.name}</option>
            ))}
          </select>
        </label>
        {c.type === pending ? (
          <label>
            Action
            <select
              value={remove ? "Remove" : "Add"}
              onChange={(e) => setRemove(e.target.value === "Remove")}
            >
              <option>Add</option>
              <option>Remove</option>
            </select>
          </label>
        ) : (
          <label>
            Action
            <select
              value={c.kind}
              onChange={(e) => set({ ...c, kind: e.target.value as Credit["kind"] })}
            >
              <option>Opening</option>
              <option>Accrual</option>
              <option>Carry forward</option>
            </select>
          </label>
        )}
        <div className="time-fields">
          <label>
            Date
            <input
              required
              type="date"
              value={c.date}
              onChange={(e) => set({ ...c, date: e.target.value })}
            />
          </label>
          <label>
            Days
            <input
              type="number"
              required
              min=".5"
              step=".5"
              value={c.days || ""}
              onChange={(e) => set({ ...c, days: Number(e.target.value) })}
            />
          </label>
        </div>
        <label>
          Reason
          <input
            required
            value={c.reason}
            onChange={(e) => set({ ...c, reason: e.target.value })}
          />
        </label>
        {error && <p className="problem">{error}</p>}
        <button className="primary">Save adjustment</button>
      </form>
    </Modal>
  );
}
export function Balances({ id }: { id: number }) {
  const { data, day } = useTime();
  const [date, setDate] = useState(day);
  const [adjust, setAdjust] = useState("");
  const [type, setType] = useState(pending);
  return (
    <div className="time-ui">
      <div className="split my-3">
        <label>
          Balance as of
          <input type="date" value={date} onChange={(e) => setDate(e.target.value || day)} />
        </label>
        <button className="text-link" onClick={() => setAdjust(type)}>
          <Plus size={16} />
          Adjust balance
        </button>
      </div>
      <div className="data-scroll">
        <table className="work-table">
          <thead>
            <tr>
              {["Type", "Earned / opening", "Used / removed", "Expired", "Balance"].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.policies.map((t) => {
              const b = balance(data, id, t.name, date);
              return (
                <tr key={t.name}>
                  <td>
                    <button className="text-link" onClick={() => setType(t.name)}>
                      {t.name}
                    </button>
                  </td>
                  <td>{b.gained}</td>
                  <td>{b.used}</td>
                  <td>{b.expired}</td>
                  <td>
                    <b>{b.left}</b>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <h3 className="mt-5">{type} · history</h3>
      <p className="muted my-2">
        Select a type above to see its entries, including future bookings.
      </p>
      {ledger(data, id, type)
        .reverse()
        .map((v, i) => (
          <div className="split file-line" key={i}>
            <span>
              {v.date} · {v.reason}
              <small>
                {v.kind}
                {v.expiry && ` · Valid through ${v.expiry}`}
              </small>
            </span>
            <strong>
              {v.days > 0 ? "+" : ""}
              {v.days}
            </strong>
          </div>
        ))}
      {adjust && <CreditForm id={id} initial={adjust} close={() => setAdjust("")} />}
    </div>
  );
}
function Requests({ id, date, filter = "" }: { id?: number; date?: string; filter?: string }) {
  const { data, save } = useTime(),
    list = useContext(Roster);
  const [error, setError] = useState("");
  function decide(r: Request, i: number, status: Request["status"]) {
    try {
      save(leaveChange(data, list[r.id], { ...r, status }, i), `Leave ${status}`);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const rows = data.requests
    .map((r, i) => ({ r, i }))
    .filter(
      ({ r }) =>
        (id == null ? active(list[r.id]) : r.id === id) &&
        (!date || (r.from <= date && date <= r.to)) &&
        (!filter || filter === r.status),
    )
    .reverse();
  return (
    <>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      {!rows.length && <p className="muted my-5">No matching leave requests.</p>}
      {rows.map(({ r, i }) => (
        <div className="split file-line" key={i}>
          <Person id={r.id} subtitle={`${r.type} · ${range(r.from, r.to).length}d`} />
          <span>
            {r.from} – {r.to}
            <small>
              Returns {add(r.to, 1)}
              {r.reason && ` · ${r.reason}`}
            </small>
          </span>
          <span className="pill">{r.status}</span>
          <div className="flex gap-3">
            {r.status === "Pending" && (
              <>
                <button className="text-link" onClick={() => decide(r, i, "Approved")}>
                  Approve
                </button>
                <button className="text-link" onClick={() => decide(r, i, "Rejected")}>
                  Reject
                </button>
              </>
            )}
            {["Pending", "Approved"].includes(r.status) && (
              <button className="text-link" onClick={() => decide(r, i, "Cancelled")}>
                Cancel
              </button>
            )}
          </div>
        </div>
      ))}
    </>
  );
}
function Policies() {
  const { data, save } = useTime();
  const [rows, setRows] = useState(data.policies);
  const [expiry, setExpiry] = useState(data.expiry);
  const [message, setMessage] = useState("");
  function submit() {
    const unique = new Set([...Object.keys(data.codes), ...Object.values(data.codes)].map(norm));
    for (const p of rows) {
      for (const name of [p.name, p.code]) {
        if (!norm(name) || unique.has(norm(name)))
          return setMessage("Names and codes must be unique and non-empty.");
        unique.add(norm(name));
      }
    }
    save(
      {
        ...data,
        expiry,
        policies: rows.map((r) => ({ ...r, name: r.name.trim(), code: r.code.trim() })),
      },
      "Updated leave policies",
    );
    setMessage("Policies saved.");
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <p className="muted">
        Set annual accrual and carry limits before crediting balances. Accruals are posted manually.
        Sample employees have fictional opening credits.
      </p>
      {rows.map((p, i) => {
        const update = (values: Partial<typeof p>) =>
          setRows(rows.map((v, n) => (n === i ? { ...p, ...values } : v)));
        return (
          <div className="policy-line" key={i}>
            <label>
              Leave type
              <input
                disabled={!!data.policies[i]}
                required
                value={p.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            </label>
            <label>
              Code
              <input required value={p.code} onChange={(e) => update({ code: e.target.value })} />
            </label>
            {p.name !== pending && (
              <>
                <label>
                  Annual limit
                  <input
                    type="number"
                    step=".5"
                    min="0"
                    value={p.annual}
                    onChange={(e) => update({ annual: +e.target.value })}
                  />
                </label>
                <label>
                  Carry limit
                  <input
                    type="number"
                    step=".5"
                    min="0"
                    value={p.carry}
                    onChange={(e) => update({ carry: +e.target.value })}
                  />
                </label>
                <label className="tick">
                  <input
                    type="checkbox"
                    checked={p.paid}
                    onChange={(e) => update({ paid: e.target.checked })}
                  />
                  Paid
                </label>
              </>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className="text-link"
        onClick={() => setRows([...rows, { name: "", code: "", annual: 0, carry: 0, paid: true }])}
      >
        + Add leave type
      </button>
      <div className="split mt-4">
        <label>
          Pending off validity in days · 0 = no expiry
          <input
            type="number"
            min="0"
            max="3650"
            value={expiry}
            onChange={(e) => setExpiry(+e.target.value)}
          />
        </label>
        <button className="primary">Save policies</button>
      </div>
      <p className="muted mt-3" role="status">
        {message || "Expiry applies to new credits only."}
      </p>
    </form>
  );
}
export function ProfileLeave({ id }: { id: number }) {
  const { day } = useTime();
  const [apply, setApply] = useState(false);
  const list = useContext(Roster);
  return (
    <div className="time-ui">
      {active(list[id]) && (
        <>
          <button className="text-link my-3" onClick={() => setApply(true)}>
            + Apply for leave
          </button>
          <Balances key={id} id={id} />
        </>
      )}
      <Requests id={id} />
      {apply && <Apply employee={id} date={day} close={() => setApply(false)} />}
    </div>
  );
}
export default function LeaveDesk({ planner }: { planner: boolean }) {
  const { data, day } = useTime(),
    list = useContext(Roster);
  const [id, setId] = useState(list.find(active)?.id ?? 0);
  const [tab, setTab] = useState(planner ? "Leave Planner" : "Requests");
  const [apply, setApply] = useState(false);
  const [date, setDate] = useState(day);
  const [filter, setFilter] = useState("");
  const planning = tab === "Leave Planner";
  return (
    <main className="wrap directory time-ui">
      <div className="split dir-title">
        <h1>Leave management</h1>
        <button className="primary" disabled={!list.some(active)} onClick={() => setApply(true)}>
          <CalendarPlus size={17} />
          Apply for leave
        </button>
      </div>
      <section className="card workspace-card">
        <div className="subtabs">
          {["Requests", "Leave Planner", "Balances", "Types & policies"].map((t) => (
            <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        {tab === "Requests" && (
          <>
            <div className="split">
              <h2>Leave requests</h2>
              <select
                value={filter}
                aria-label="Status"
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                {["Pending", "Approved", "Rejected", "Cancelled"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </div>
            <Requests filter={filter} />
          </>
        )}
        {planning && (
          <div className="work-grid">
            <Calendar
              date={date}
              set={setDate}
              day={day}
              cell={(d) => {
                const count = list.filter(
                  (p) =>
                    active(p) &&
                    (category(data, p.id, d) === 1 ||
                      data.requests.some(
                        (r) => r.id === p.id && r.status === "Pending" && r.from <= d && r.to >= d,
                      )),
                ).length;
                return {
                  label: count ? String(count) : holiday(d) ? "H" : "",
                  state: count ? "saved" : "",
                };
              }}
            />
            <div>
              <h2>{date}</h2>
              <p className="muted">Pending and approved requests · H marks national holidays</p>
              <Requests date={date} />
              {list
                .filter(
                  (p) =>
                    active(p) &&
                    category(data, p.id, date) === 1 &&
                    !data.requests.some(
                      (r) =>
                        r.id === p.id && r.status === "Approved" && r.from <= date && r.to >= date,
                    ),
                )
                .map((p) => (
                  <div className="file-line" key={p.id}>
                    <Person id={p.id} subtitle={`${status(data, p.id, date)} · Attendance entry`} />
                  </div>
                ))}
            </div>
          </div>
        )}
        {tab === "Balances" && (
          <>
            <EmployeePicker id={id} set={setId} />
            <Balances key={id} id={id} />
          </>
        )}
        {tab === "Types & policies" && <Policies />}
      </section>
      {apply && (
        <Apply
          employee={id}
          date={planning ? date : day}
          close={() => {
            setApply(false);
            setTab("Requests");
            setFilter("");
          }}
        />
      )}
    </main>
  );
}
