import { useContext, useMemo, useState } from "react";
import { Download, FileSpreadsheet, Plus, Trash2 } from "lucide-react";
import { active } from "./master";
import { Modal, Roster } from "./PortalUI";
import { download } from "./EmployeeFiles";
import { useTime } from "./TimeContext";
import {
  assess,
  emptyExtra,
  emptyRow,
  key,
  names,
  overtime,
  pending,
  saveDraft,
  shiftName,
  status,
  type Draft,
  type Row,
  type Extra,
} from "./time";
import { mappedDraft, mapping, sheetRows, template, type Sheet } from "./timeWorkbook";

function Columns({
  sheet,
  map,
  change,
}: {
  sheet: Sheet;
  map: Record<string, number>;
  change: (m: Record<string, number>) => void;
}) {
  return (
    <div className="time-fields">
      {Object.entries(map).map(([label, i]) => (
        <label key={label}>
          {label}
          <select value={i} onChange={(e) => change({ ...map, [label]: +e.target.value })}>
            <option value={-1}>Not mapped</option>
            {sheet.headers.map((h, n) => (
              <option key={n} value={n}>
                {h || `Column ${n + 1}`}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}
export function Upload({
  date,
  close,
  start,
}: {
  date: string;
  close: () => void;
  start: (draft: Draft) => void;
}) {
  const { data } = useTime();
  const list = useContext(Roster);
  const [book, setBook] = useState<{ file: File; main: Sheet; ot: Sheet }>();
  const [map, setMap] = useState<Record<string, number>>({});
  const [om, setOm] = useState<Record<string, number>>({});
  const [grid, setGrid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function read(file: File) {
    setBusy(true);
    setBook(undefined);
    setError("");
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size > 10000000) throw Error();
      const excel = await import("exceljs");
      const wb = new excel.default.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const main = sheetRows(wb.getWorksheet("Attendance") || wb.worksheets[0]);
      const extra = wb.getWorksheet("Overtime");
      const ot = extra ? sheetRows(extra) : { headers: [], lines: [] };
      const detected = mapping(main.headers);
      setGrid(detected.Status < 0 && detected.Date < 0);
      setBook({ file, main, ot });
      setMap(detected);
      setOm(mapping(ot.headers, true));
    } catch {
      setError("Choose a readable .xlsx file under 10 MB, up to 10,000 rows.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Import attendance" close={close}>
      <div className="time-ui">
        <p className="muted">
          Use fictional records only. The two-sheet template includes active employees. Leave unused
          status rows and Overtime blank.
        </p>
        <button
          className="text-link my-3"
          disabled={busy}
          onClick={async () => {
            try {
              download(await template(date, list.filter(active)), `Attendance-${date}.xlsx`);
            } catch {
              setError("Could not create workbook.");
            }
          }}
        >
          <Download size={16} />
          Download template
        </button>
        <input
          className="filter"
          aria-label="Excel workbook"
          type="file"
          accept=".xlsx"
          disabled={busy}
          onChange={(e) => {
            if (e.target.files?.[0]) read(e.target.files[0]);
          }}
        />
        {busy && <p>Reading workbook…</p>}
        {book && (
          <>
            <label className="my-4">
              Layout
              <select
                value={grid ? "grid" : "daily"}
                onChange={(e) => setGrid(e.target.value === "grid")}
              >
                <option value="daily">One row per employee and day</option>
                <option value="grid">Month grid · {date.slice(0, 7)}</option>
              </select>
            </label>
            <p className="muted">
              {grid
                ? "Unmapped columns are dates. Use day numbers or full dates."
                : `Blank dates use ${date}. Map biometric times if available.`}
            </p>
            <Columns sheet={book.main} map={map} change={setMap} />
            {!!book.ot.lines.length && (
              <>
                <h3>Overtime</h3>
                <Columns sheet={book.ot} map={om} change={setOm} />
              </>
            )}
            <button
              className="primary mt-4"
              onClick={() => {
                try {
                  start({
                    ...mappedDraft(data, book.main, map, book.ot, om, date, grid, book.file.name),
                    file: book.file,
                  });
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              <FileSpreadsheet size={17} />
              Preview draft
            </button>
          </>
        )}
        {error && (
          <p role="alert" className="problem">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

export function dayDraft(
  data: ReturnType<typeof useTime>["data"],
  id: number,
  code: string,
  date: string,
): Draft {
  const saved = data.days[key(id, date)];
  const existing = status(data, id, date);
  return {
    source: "Day entry",
    reason: "",
    rows: [
      saved?.row || {
        ...emptyRow(code, date),
        shift: shiftName(data, id, date),
        status: existing === "Not recorded" ? "Present" : existing,
      },
    ],
    extras: saved?.extra ? [saved.extra] : [],
  };
}
function diff(a: number, b: number) {
  return a === b ? String(a) : `${a} → ${b}`;
}
export default function AttendanceDraft({
  draft,
  update,
  done,
  date,
}: {
  draft: Draft;
  update: (d: Draft) => void;
  done: () => void;
  date: string;
}) {
  const { data, day, save } = useTime(),
    list = useContext(Roster);
  const [page, setPage] = useState(0);
  const [ot, setOt] = useState(!draft.rows.length);
  const [confirm, setConfirm] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState("");
  const review = useMemo(() => assess(data, list, draft, day), [data, list, draft, day]);
  const rows = ot ? draft.extras : draft.rows;
  const offset = Math.max(0, Math.min(page, Math.ceil(rows.length / 15) - 1)) * 15;
  const first = list.find(active)?.code || "";
  function edit(d: Draft) {
    setConfirm(false);
    setError("");
    update(d);
  }
  function replace(index: number, r?: Row | Extra) {
    const next = { ...draft, rows: draft.rows.slice(), extras: draft.extras.slice() };
    if (!r) (ot ? next.extras : next.rows).splice(index, 1);
    else if ("status" in r) next.rows[index] = r;
    else next.extras[index] = r;
    edit(next);
  }
  function append(extra: boolean, r?: Row) {
    const next = { ...draft, rows: draft.rows.slice(), extras: draft.extras.slice() };
    const entries = extra ? next.extras : next.rows;
    setPage(Math.floor(entries.length / 15));
    setOt(extra);
    if (extra)
      next.extras.push(
        emptyExtra(r?.code || draft.rows[0]?.code || first, r?.date || draft.rows[0]?.date || date),
      );
    else next.rows.push(emptyRow(first, date));
    edit(next);
  }
  return (
    <section className="card workspace-card time-ui">
      <div className="split">
        <h2>
          Draft review <span className="pill">{review.changes.length} changes</span>
        </h2>
        <button className="text-link" onClick={() => setDiscard(true)}>
          Discard draft
        </button>
      </div>
      <p className="muted my-2">
        {draft.source} · Nothing changes until you save. Check both sheets.
      </p>
      <div className="split">
        <div className="subtabs my-3">
          {["Attendance", "Overtime"].map((label, i) => (
            <button
              key={label}
              aria-pressed={ot === !!i}
              onClick={() => {
                setPage(0);
                setOt(!!i);
              }}
            >
              {label} · {(i ? draft.extras : draft.rows).length}
            </button>
          ))}
        </div>
        <button className="text-link" onClick={() => append(ot)}>
          <Plus size={16} />
          Add row
        </button>
      </div>
      <div className="data-scroll">
        <table className="master-table draft-table">
          <thead>
            <tr>
              {[
                "Employee code",
                "Date",
                ...(ot
                  ? ["Start", "End", "Hours", "Reason", "Compensation"]
                  : ["Status", "In", "Out", "Shift", "Remarks", "Worked off day"]),
                "Remove",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(offset, offset + 15).map((r, n) => {
              const i = offset + n,
                tag = `${ot ? "OT" : "Day"} ${i + 1}`,
                p = list.find((p) => p.code.toLowerCase() === r.code.toLowerCase());
              const prior = p && data.days[key(p.id, r.date)];
              const input = (field: keyof Row | keyof Extra, type = "text") => (
                <input
                  aria-label={`${tag} ${field}`}
                  type={type}
                  value={String((r as unknown as Record<string, string>)[field] ?? "")}
                  onChange={(e) => replace(i, { ...r, [field]: e.target.value })}
                />
              );
              return (
                <tr key={tag} className={review.issues[tag] ? "flagged" : ""}>
                  <td>
                    <input
                      list="work-codes"
                      aria-label={`${tag} employee code`}
                      value={r.code}
                      onChange={(e) => replace(i, { ...r, code: e.target.value })}
                    />
                    <small>
                      {tag} · {p?.name || "Unknown"}
                    </small>
                    {review.issues[tag] && (
                      <small className="issue">{review.issues[tag].join(" · ")}</small>
                    )}
                  </td>
                  <td>
                    {input("date", "date")}
                    {prior && (
                      <small>
                        Saved: {prior.row?.status} {prior.row?.start} {prior.row?.end}{" "}
                        {prior.row?.shift}{" "}
                        {prior.extra && `${overtime(prior.extra)}h ${prior.extra.choice}`}
                      </small>
                    )}
                  </td>
                  {"status" in r && (
                    <td>
                      <select
                        aria-label={`${tag} status`}
                        value={r.status}
                        onChange={(e) => replace(i, { ...r, status: e.target.value })}
                      >
                        {!names(data).includes(r.status) && <option>{r.status}</option>}
                        {names(data).map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </td>
                  )}
                  <td>{input("start")}</td>
                  <td>{input("end")}</td>
                  {"status" in r ? (
                    <>
                      <td>
                        <select
                          aria-label={`${tag} shift`}
                          value={r.shift}
                          onChange={(e) => replace(i, { ...r, shift: e.target.value })}
                        >
                          <option value="">Scheduled</option>
                          {r.shift && !data.shifts.some((s) => s.name === r.shift) && (
                            <option>{r.shift}</option>
                          )}
                          {data.shifts.map((s) => (
                            <option key={s.name}>{s.name}</option>
                          ))}
                        </select>
                      </td>
                      <td>{input("remarks")}</td>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`${tag} worked off day`}
                          checked={r.worked}
                          onChange={(e) => replace(i, { ...r, worked: e.target.checked })}
                        />
                        {r.worked && (
                          <small>Suggest {r.status === "Half day" ? 0.5 : 1} pending off</small>
                        )}
                        {!draft.extras.some((x) => x.code === r.code && x.date === r.date) && (
                          <button className="text-link" onClick={() => append(true, r)}>
                            + OT / off
                          </button>
                        )}
                      </td>
                    </>
                  ) : (
                    <>
                      <td>
                        {input("hours")}
                        <small>{overtime(r) > 0 ? `${overtime(r)} h` : ""}</small>
                      </td>
                      <td>{input("reason")}</td>
                      <td>
                        <select
                          aria-label={`${tag} compensation`}
                          value={r.choice}
                          onChange={(e) => replace(i, { ...r, choice: e.target.value })}
                        >
                          <option value="">Choose</option>
                          {["Pay", pending, "Remove"].map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </td>
                    </>
                  )}
                  <td>
                    <button
                      className="icon"
                      aria-label={`Exclude ${tag}`}
                      onClick={() => replace(i)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <datalist id="work-codes">
        {list.filter(active).map((p) => (
          <option key={p.id} value={p.code}>
            {p.name}
          </option>
        ))}
      </datalist>
      {rows.length > 15 && (
        <div className="split">
          <button disabled={!offset} className="text-link" onClick={() => setPage(offset / 15 - 1)}>
            Previous
          </button>
          {offset + 1}–{Math.min(rows.length, offset + 15)} of {rows.length}
          <button
            disabled={offset + 15 >= rows.length}
            className="text-link"
            onClick={() => setPage(offset / 15 + 1)}
          >
            Next
          </button>
        </div>
      )}
      <label className="my-4">
        Correction reason {review.correction ? "(required)" : "(optional)"}
        <input value={draft.reason} onChange={(e) => edit({ ...draft, reason: e.target.value })} />
      </label>
      <h3>Month-to-date impact</h3>
      <div className="data-scroll my-3">
        <table className="master-table">
          <thead>
            <tr>
              {[
                "Employee",
                "Month",
                "Present",
                "Leave",
                "Absent",
                "Unpaid leave",
                "Pay OT (h)",
                "Off earned",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {review.summary.map(({ id, month, old, next, impacts }) => (
              <tr key={key(id, month)}>
                <td>
                  {list[id].name}
                  {impacts.map((text) => (
                    <small key={text}>{text}</small>
                  ))}
                </td>
                <td>{month}</td>
                {(["present", "leave", "absent", "unpaid", "ot", "earned"] as const).map((k) => (
                  <td key={k}>{diff(old[k], next[k])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        Absence and unpaid leave are shown as days only. Loss of pay, OT amounts and net pay await
        confirmed payroll rules.
      </p>
      {!!review.errors.length && (
        <div className="problem draft-alert" role="alert">
          {review.errors.map((v, i) => (
            <p key={i}>{v}</p>
          ))}
        </div>
      )}
      {!!review.warnings.length && (
        <>
          <div className="duplicate-note draft-alert">
            {review.warnings.map((v) => (
              <p key={v}>{v}</p>
            ))}
          </div>
          <label className="tick">
            <input
              type="checkbox"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
            />
            Confirm warnings and any next-month corrections
          </label>
        </>
      )}
      {error && <p className="problem">{error}</p>}
      <div className="split mt-5">
        <span className="muted">
          {review.errors.length} errors · {review.warnings.length} warnings
        </span>
        <button
          className="primary"
          disabled={
            !review.changes.length ||
            !!review.errors.length ||
            (!!review.warnings.length && !confirm)
          }
          onClick={() => {
            try {
              save(saveDraft(data, list, draft, day, confirm), "Saved attendance batch");
              done();
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          Save attendance
        </button>
      </div>
      {discard && (
        <Modal title="Discard draft?" close={() => setDiscard(false)}>
          <p>Saved attendance will not change.</p>
          <button
            className="primary mt-4"
            onClick={() => {
              save({ ...data, draft: undefined }, "Discarded attendance draft");
              done();
            }}
          >
            Discard draft
          </button>
        </Modal>
      )}
    </section>
  );
}
