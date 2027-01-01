import { useContext, useState } from "react";
import { Clock3, FileUp, Pencil, Plus, Undo2 } from "lucide-react";
import { active, norm } from "./master";
import { Person, Roster, Modal } from "./PortalUI";
import { useTime } from "./TimeContext";
import {
  add,
  emptyExtra,
  emptyRow,
  holiday,
  key,
  monthDates,
  nextOpen,
  overtime,
  shiftName,
  status,
  totals,
  undoBatch,
  weeklyOff,
  type Draft,
  type Saved,
} from "./time";
import Calendar, { EmployeePicker } from "./TimeShared";
import AttendanceDraft, { dayDraft, Upload } from "./AttendanceDraft";
import { download } from "./EmployeeFiles";

function stamp(s?: Saved) {
  if (!s) return "Not recorded";
  return [
    s.row?.status,
    s.row?.shift,
    s.row?.start,
    s.row?.end,
    s.row?.remarks,
    s.extra &&
      `${s.extra.start} ${s.extra.end} · ${overtime(s.extra)}h ${s.extra.choice} · ${s.extra.reason}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
function History() {
  const { data, save } = useTime(),
    list = useContext(Roster);
  const [undo, setUndo] = useState<number>();
  const [error, setError] = useState("");
  return (
    <>
      <h2>Upload & correction history</h2>
      {!data.history.length && (
        <p className="muted py-6">
          Saved attendance batches and their original workbooks will appear here.
        </p>
      )}
      {data.history.map((item, i) => (
        <details key={item.stamp}>
          <summary>
            {item.source} · {item.changes.length} changes ·{" "}
            {new Date(item.stamp).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST{" "}
            {item.undone ? " · Undone" : ""}
          </summary>
          <div className="split my-3">
            <span>{item.reason || "Initial entry"}</span>
            {item.file && (
              <button className="text-link" onClick={() => download(item.file!, item.file!.name)}>
                Download original
              </button>
            )}
            {!item.undone && !item.undo && (
              <button
                className="text-link"
                onClick={() => {
                  setError("");
                  setUndo(i);
                }}
              >
                <Undo2 size={16} />
                Undo batch
              </button>
            )}
          </div>
          {item.changes.map((c) => {
            const s = c.after || c.before!;
            return (
              <div key={c.key} className="file-line">
                <strong>
                  {s.date} · {list[s.id].name}
                </strong>
                {stamp(c.before)} → {stamp(c.after)}
                {c.adjust && <small>Queued for {c.adjust} · payroll inputs only</small>}
              </div>
            );
          })}
        </details>
      ))}
      {undo != null && (
        <Modal title="Undo this batch?" close={() => setUndo(undefined)}>
          <p>
            Restore all previous values and recalculate balances. Closed months will queue
            corrections for the next open month.
          </p>
          {error && <p className="problem">{error}</p>}
          <button
            className="primary mt-5"
            onClick={() => {
              try {
                save(undoBatch(data, undo, true), "Undid attendance batch");
                setUndo(undefined);
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Confirm undo
          </button>
        </Modal>
      )}
    </>
  );
}
function Schedule({ date }: { date: string }) {
  const { data, save } = useTime(),
    staff = useContext(Roster).filter(active);
  const [shifts, setShifts] = useState(data.shifts);
  const [codes, setCodes] = useState(data.codes);
  const [schedule, setSchedule] = useState(data.schedule);
  const [notice, setNotice] = useState("");
  const [period, setPeriod] = useState(date.slice(0, 7));
  function commit() {
    const values = [
      ...Object.values(codes),
      ...Object.keys(codes),
      ...data.policies.flatMap((p) => [p.code, p.name]),
    ].map(norm);
    if (values.includes("") || new Set(values).size !== values.length)
      return setNotice("Use a distinct, non-empty code for each status.");
    if (
      new Set(shifts.map((s) => norm(s.name))).size !== shifts.length ||
      shifts.some((s) => !s.name.trim() || !s.start || !s.end || s.start === s.end)
    )
      return setNotice("Check shift names and hours.");
    if (Object.values(schedule).some((name) => name && !shifts.some((s) => s.name === name)))
      return setNotice("Check assignments after renaming a new shift.");
    save({ ...data, codes, shifts, schedule }, "Updated shifts and codes");
    setNotice("Schedule saved.");
  }
  return (
    <>
      <h2>Shifts & weekly offs</h2>
      <p className="muted mt-2">General is a sample shift. Select the days off for each shift.</p>
      {shifts.map((s, i) => {
        const patch = (value: Partial<typeof s>) =>
          setShifts(shifts.map((v, n) => (n === i ? { ...v, ...value } : v)));
        return (
          <div key={i} className="split file-line">
            <label>
              Shift
              <input
                disabled={!!data.shifts[i]}
                value={s.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              Start
              <input
                type="time"
                value={s.start}
                onChange={(e) => patch({ start: e.target.value })}
              />
            </label>
            <label>
              End
              <input type="time" value={s.end} onChange={(e) => patch({ end: e.target.value })} />
            </label>
            <div className="subtabs">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d, n) => (
                <button
                  key={d}
                  aria-pressed={s.off.includes(n)}
                  onClick={() =>
                    patch({ off: s.off.includes(n) ? s.off.filter((v) => v !== n) : [...s.off, n] })
                  }
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <button
        className="text-link my-3"
        onClick={() => setShifts([...shifts, { name: "", start: "", end: "", off: [] }])}
      >
        + Add shift
      </button>
      <h2>Attendance codes</h2>
      <p className="muted">Leave codes are editable in Leave → Types & policies.</p>
      <div className="policy-line">
        {Object.entries(codes).map(([label, value]) => (
          <label key={label}>
            {label}
            <input
              value={value}
              onChange={(e) => setCodes({ ...codes, [label]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <h2 className="my-4">Daily Schedule · {date}</h2>
      <div className="data-scroll">
        <table className="work-table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Recurring shift</th>
              <th>Override for {date}</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                {[String(p.id), key(p.id, date)].map((k, i) => (
                  <td key={k}>
                    <select
                      aria-label={`${p.name} ${i ? "override" : "shift"}`}
                      value={schedule[k] || ""}
                      onChange={(e) => setSchedule({ ...schedule, [k]: e.target.value })}
                    >
                      <option value="">{i ? "Use recurring" : "General (default)"}</option>
                      {shifts
                        .filter((s) => s.name)
                        .map((s) => (
                          <option key={s.name}>{s.name}</option>
                        ))}
                    </select>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="split mt-4">
        <span role="status">{notice}</span>
        <button className="primary" onClick={commit}>
          Save schedule
        </button>
      </div>
      <details>
        <summary>Test a closed payroll month</summary>
        <p className="muted my-3">
          Preview only. This does not run payroll. Once marked closed, corrections are queued as
          inputs for the next open period.
        </p>
        <div className="split">
          <input
            aria-label="Payroll month"
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          />
          <button
            className="text-link"
            disabled={!period || !!data.closed[period]}
            onClick={() =>
              save(
                { ...data, closed: { ...data.closed, [period]: "Locked" } },
                "Marked preview month locked",
              )
            }
          >
            {data.closed[period] || "Mark locked"}
          </button>
        </div>
      </details>
    </>
  );
}
function Monthly({ id, date }: { id: number; date: string }) {
  const { data, day } = useTime();
  const t = totals(data, id, date.slice(0, 7), day);
  return (
    <div className="work-metrics">
      {Object.entries({
        Present: t.present,
        Leave: t.leave,
        Absent: t.absent,
        "Weekly off / holiday": t.off,
        "OT hours": t.ot,
        "Off earned": t.earned,
      }).map(([label, value]) => (
        <div key={label}>
          <small>{label}</small>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
function EmployeeMonth({
  id,
  date,
  set,
  start,
}: {
  id: number;
  date: string;
  set: (v: string) => void;
  start: (draft: Draft) => void;
}) {
  const { data, day } = useTime(),
    person = useContext(Roster)[id];
  if (!person) return null;
  const saved = data.days[key(id, date)];
  return (
    <>
      <Monthly id={id} date={date} />
      <div className="work-grid">
        <Calendar
          date={date}
          day={day}
          set={set}
          cell={(d) => {
            const v = status(data, id, d);
            const done = v !== "Not recorded";
            const missing =
              d <= day &&
              (!person.fields["Date of Joining"] || d >= person.fields["Date of Joining"]) &&
              (!person.fields["Date of Leaving"] || d <= person.fields["Date of Leaving"]);
            return {
              state: done ? "saved" : missing ? "missing" : "",
              label: done
                ? data.codes[v] || data.policies.find((t) => t.name === v)?.code || v
                : missing
                  ? "–"
                  : "",
            };
          }}
        />
        <div className="work-detail">
          <strong>
            {date} · {status(data, id, date)}
          </strong>
          <p className="muted">{stamp(saved)}</p>
          {active(person) && date <= day && (
            <button
              className="text-link"
              onClick={() => start(dayDraft(data, id, person.code, date))}
            >
              <Pencil size={15} />
              Edit day
            </button>
          )}
          <p className="muted">A dash means no entry, not absence. Totals stop at today.</p>
          {data.history.flatMap((item) =>
            item.changes
              .filter((c) => c.key === key(id, date))
              .map((c) => (
                <small key={item.stamp}>
                  {item.reason || item.source}: {stamp(c.before)} → {stamp(c.after)}
                </small>
              )),
          )}
        </div>
      </div>
    </>
  );
}
export function ProfileTime({ id }: { id: number }) {
  const { data, day, save } = useTime();
  const [date, set] = useState(day);
  const [editing, edit] = useState(false);
  return (
    <div className="time-ui">
      {editing && data.draft ? (
        <AttendanceDraft
          draft={data.draft}
          update={(draft) => save({ ...data, draft }, "Edited attendance draft")}
          done={() => edit(false)}
          date={date}
        />
      ) : data.draft ? (
        <button className="text-link" onClick={() => edit(true)}>
          Resume existing Time draft
        </button>
      ) : (
        <EmployeeMonth
          id={id}
          date={date}
          set={set}
          start={(draft) => {
            save({ ...data, draft }, "Started correction");
            edit(true);
          }}
        />
      )}
    </div>
  );
}
export default function TimeDesk({
  schedule,
  yesterday,
}: {
  schedule: boolean;
  yesterday: boolean;
}) {
  const { data, day, save } = useTime(),
    list = useContext(Roster),
    staff = list.filter(active);
  const [date, set] = useState(yesterday ? add(day, -1) : day);
  const [tab, setTab] = useState(schedule ? "Shifts & codes" : "Daily attendance");
  const [id, setId] = useState(staff[0]?.id ?? 0);
  const [upload, setUpload] = useState(false);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const shown = staff.filter((p) =>
    norm([p.name, p.code, p.department].join(" ")).includes(norm(query)),
  );
  function start(draft: Draft) {
    save({ ...data, draft }, "Opened attendance draft");
    setUpload(false);
    setNotice("");
    window.scrollTo(0, 0);
  }
  function edit(id: number, clock = false) {
    const draft = dayDraft(data, id, list[id].code, date);
    if (clock) {
      const row = draft.rows[0],
        now = new Date().toLocaleTimeString("en-GB", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
        });
      draft.rows[0] = { ...row, status: "Present", ...(row.start ? { end: now } : { start: now }) };
      draft.source = row.start ? "Clock out" : "Clock in";
    }
    start(draft);
  }
  const month = date.slice(0, 7);
  const count = staff.filter((p) => status(data, p.id, date) !== "Not recorded").length;
  const savedDates = new Set(
    data.history
      .filter((h) => !h.undone && !h.undo)
      .flatMap((h) => h.changes.filter((c) => c.after?.row).map((c) => c.after!.date)),
  );
  return (
    <main className="wrap directory time-ui">
      <div className="split dir-title">
        <h1>Time & attendance</h1>
        {!data.draft && (
          <div className="dir-actions">
            <input
              type="date"
              aria-label="Attendance date"
              value={date}
              onChange={(e) => set(e.target.value || day)}
            />
            <button onClick={() => set(day)}>Today</button>
            <button
              disabled={!staff.length}
              onClick={() =>
                start({
                  rows: [],
                  extras: [emptyExtra(staff[0].code, date)],
                  reason: "",
                  source: "Overtime",
                })
              }
            >
              <Plus size={17} />
              Overtime
            </button>
            <button className="primary" onClick={() => setUpload(true)}>
              <FileUp size={17} />
              Upload attendance
            </button>
          </div>
        )}
      </div>
      {data.draft ? (
        <AttendanceDraft
          draft={data.draft}
          date={date}
          update={(draft) => save({ ...data, draft }, "Edited attendance draft")}
          done={() => {
            setTab("Daily attendance");
            setNotice("Draft closed. Check History for saved changes.");
          }}
        />
      ) : (
        <>
          {notice && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
          {!!nextOpen(data, date) && (
            <p className="duplicate-note">
              Closed payroll period · Corrections will be queued for {nextOpen(data, date)}.
            </p>
          )}
          <section className="card workspace-card">
            <div className="subtabs">
              {["Daily attendance", "Calendar", "Shifts & codes", "History"].map((t) => (
                <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {t}
                </button>
              ))}
            </div>
            {tab === "Daily attendance" && (
              <>
                <div className="split mb-4">
                  <div>
                    <h2>Daily register</h2>
                    <small>
                      {count} of {staff.length} recorded · India time
                    </small>
                  </div>
                  <input
                    type="search"
                    placeholder="Search staff or department"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <button
                    className="text-link"
                    disabled={!shown.length || date > day}
                    onClick={() =>
                      start({
                        rows: shown.map((p) => dayDraft(data, p.id, p.code, date).rows[0]),
                        extras: [],
                        source: "Bulk entry",
                        reason: "",
                      })
                    }
                  >
                    Bulk entry ({shown.length})
                  </button>
                </div>
                <div className="data-scroll">
                  <table className="work-table">
                    <thead>
                      <tr>
                        {["Employee", "Shift", "Status", "In", "Out", "OT / off", "Actions"].map(
                          (h) => (
                            <th key={h}>{h}</th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((p) => {
                        const s = data.days[key(p.id, date)],
                          shift = shiftName(data, p.id, date);
                        const sh = data.shifts.find((v) => v.name === shift);
                        return (
                          <tr key={p.id}>
                            <td>
                              <button
                                onClick={() => {
                                  setId(p.id);
                                  setTab("Calendar");
                                }}
                              >
                                <Person id={p.id} subtitle={p.code} />
                              </button>
                            </td>
                            <td>
                              {shift}
                              <small>
                                {holiday(date)
                                  ? "Holiday"
                                  : weeklyOff(data, shift, date)
                                    ? "Weekly off"
                                    : `${sh?.start} – ${sh?.end}`}
                              </small>
                            </td>
                            <td>
                              <span className="pill">{status(data, p.id, date)}</span>
                            </td>
                            <td>{s?.row?.start || "—"}</td>
                            <td>{s?.row?.end || "—"}</td>
                            <td>{s?.extra ? `${overtime(s.extra)}h · ${s.extra.choice}` : "—"}</td>
                            <td>
                              <div className="flex items-center gap-3">
                                {date === day && !s?.row?.end && (
                                  <button className="text-link" onClick={() => edit(p.id, true)}>
                                    <Clock3 size={15} />
                                    {s?.row?.start ? "Clock out" : "Clock in"}
                                  </button>
                                )}
                                <button
                                  disabled={date > day}
                                  className="icon"
                                  title="Edit day"
                                  onClick={() => edit(p.id)}
                                >
                                  <Pencil size={16} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!shown.length && <p className="muted my-4">No matching employees.</p>}
              </>
            )}
            {tab === "Calendar" && (
              <>
                <div className="split">
                  <h2>Month to date</h2>
                  <EmployeePicker id={id} set={setId} />
                </div>
                <EmployeeMonth id={id} date={date} set={set} start={start} />
                <h3 className="my-4">Daily save coverage · {month}</h3>
                <div className="coverage">
                  {monthDates(month).map((d) => (
                    <button
                      title={`${d} · ${savedDates.has(d) ? "Saved" : d > day ? "Future" : "Not uploaded"}`}
                      key={d}
                      className={savedDates.has(d) ? "saved" : d > day ? "" : "missing"}
                      onClick={() => {
                        set(d);
                        setTab("Daily attendance");
                      }}
                    >
                      {+d.slice(-2)}
                    </button>
                  ))}
                </div>
                <small>
                  Teal: saved · Amber: not uploaded · Grey: future. Sample rows are not uploads.
                </small>
              </>
            )}
            {tab === "Shifts & codes" && <Schedule date={date} />}
            {tab === "History" && <History />}
          </section>
        </>
      )}
      {upload && <Upload date={date} close={() => setUpload(false)} start={start} />}
    </main>
  );
}
