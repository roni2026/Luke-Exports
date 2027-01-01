import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  FileSpreadsheet,
  Pencil,
  UploadCloud,
  X,
} from "lucide-react";
import {
  bank,
  overview,
  parseSheet,
  prepare,
  salary,
  statutory,
  type Employee,
  type Fields,
  type Source,
} from "./master";
import { Modal } from "./PortalUI";
import { splitPrivateRows } from "./roster-private";

async function workbook() {
  const excel = await import("exceljs");
  return new excel.default.Workbook();
}

async function template() {
  const book = await workbook();
  const sheet = book.addWorksheet("Employee Master");
  sheet.addRow(["Employee Master · Fictional test records"]);
  const columns = [...overview, ...statutory, ...bank, ...salary];
  const head = sheet.addRow(columns);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF087D73" } };
  sheet.columns.forEach((col) => {
    col.width = 23;
    col.numFmt = "@";
  });
  const samples: Fields[] = [
    {
      "Employee Code": "TEST01",
      "Full Name": "Maya Joseph",
      Designation: "Operations Lead",
      Department: "Operations",
      "Date of Joining": "2020-06-01",
    },
    {
      "Full Name": "Devika Kumar",
      Designation: "Engineer",
      Department: "Production",
      "Reporting Manager": "Production Manager",
      "Date of Joining": "2024-02-15",
      "Account Number": "00001234",
      "Annual CTC": "360000",
      "Effective Date": "2024-02-15",
      Basic: "20000",
      HRA: "8000",
    },
    {
      "Full Name": "Vivek Paul",
      Designation: "Supervisor",
      Department: "Production",
      "Reporting Manager": "Production Manager",
      "Account Number": "00001234",
    },
  ];
  for (const sample of samples) sheet.addRow(columns.map((h) => sample[h] ?? ""));
  sheet.views = [{ state: "frozen", ySplit: 2, xSplit: 2 }];
  const url = URL.createObjectURL(
    new Blob([await book.xlsx.writeBuffer()], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "Employee Master - sample.xlsx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Editor({
  source,
  save,
  close,
}: {
  source: Source;
  save: (f: Fields) => void;
  close: () => void;
}) {
  const [fields, setFields] = useState(source.fields);
  const groups = { Overview: overview, "Statutory IDs": statutory, Bank: bank, Salary: salary };
  const [group, setGroup] = useState<keyof typeof groups>("Overview");
  return (
    <Modal title={`Edit row ${source.row}`} close={close}>
      <div className="subtabs">
        {(Object.keys(groups) as (keyof typeof groups)[]).map((k) => (
          <button key={k} aria-pressed={group === k} onClick={() => setGroup(k)}>
            {k}
          </button>
        ))}
      </div>
      <form
        className="stack-form"
        onSubmit={(e) => {
          e.preventDefault();
          save(fields);
        }}
      >
        <div className="edit-grid">
          {groups[group].map((h) => (
            <label key={h}>
              {h}
              <input
                autoComplete="off"
                value={fields[h] ?? ""}
                onChange={(e) => setFields({ ...fields, [h]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <button disabled={!fields["Full Name"]?.trim()} className="primary">
          Update preview
        </button>
      </form>
    </Modal>
  );
}

export default function ImportMaster({
  list,
  day,
  commit,
  record,
  saveRoster,
}: {
  list: Employee[];
  day: string;
  commit: (next: Employee[]) => void;
  record: (action: string, error?: boolean) => void;
  saveRoster?: (rows: Source[], confirmDuplicates: boolean) => Promise<{ message: string; duplicate?: true } | undefined>;
}) {
  const [file, setFile] = useState("");
  const [rows, setRows] = useState<Source[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDuplicates, setConfirmDuplicates] = useState(false);
  const [message, setMessage] = useState("");
  const [edit, setEdit] = useState<Source>();
  const [issues, setIssues] = useState(false);
  const [page, setPage] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const { preview, result, blocked } = useMemo(() => {
    const prepared = prepare(rows, list, day);
    if (!saveRoster) return prepared;
    const reviewed = prepared.preview.map((entry, index) => {
      try {
        splitPrivateRows([rows[index]]);
        return entry;
      } catch (error) {
        return { ...entry, errors: [...entry.errors, error instanceof Error
          ? error.message.replace(/^Row 1: /, "") : "Check the private fields."] };
      }
    });
    return { ...prepared, preview: reviewed, blocked: reviewed.some((entry) => entry.errors.length) };
  }, [rows, list, day, saveRoster]);
  const flagged = preview.filter((r) => r.errors.length || r.warnings.length);
  const visible = issues ? flagged : preview;
  const updates = preview.filter((r) => r.update).length;
  const offset = Math.min(page * 20, Math.max(0, Math.floor((visible.length - 1) / 20) * 20));
  async function read(upload?: File) {
    if (!upload || busy) return;
    if (!/\.xlsx$/i.test(upload.name) || upload.size > 10 * 1024 * 1024) {
      setMessage("Choose an .xlsx workbook under 10 MB.");
      return;
    }
    setBusy(true);
    setMessage("");
    setConfirmDuplicates(false);
    let loaded = false;
    try {
      const book = await workbook();
      await book.xlsx.load(await upload.arrayBuffer());
      const sheet = book.getWorksheet("Employee Master");
      if (!sheet) {
        setMessage("No sheet named “Employee Master” was found.");
        return;
      }
      loaded = true;
      const parsed = parseSheet(sheet);
      setSkipped(parsed.skipped);
      setFile(upload.name);
      setRows(parsed.rows);
      setPage(0);
      setIssues(false);
      record("Reviewed Employee Master");
    } catch (error) {
      setMessage(
        loaded && error instanceof Error
          ? error.message
          : "Could not open this workbook. Check that it is a valid, unprotected Excel file.",
      );
      record("Employee Master import failed", true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card workspace-card">
      <div className="split">
        <h2>
          <FileSpreadsheet size={21} />
          Employee Master
        </h2>
        <button
          className="text-link"
          onClick={() =>
            template().catch(() => setMessage("Could not create the sample workbook."))
          }
        >
          <Download size={16} />
          Download sample .xlsx
        </button>
      </div>
      <p className="muted mt-2">
        {saveRoster
          ? "Use fictional staging data only. Statutory, bank, and salary values are encrypted on the server before saving."
          : "Fictional data only. This preview reads files in your browser and clears imports on refresh or sign out."}
      </p>
      {message && (
        <p className="problem" role="alert">
          {message}
        </p>
      )}
      {!file ? (
        <button
          className="drop-area"
          disabled={busy}
          onClick={() => picker.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            read(e.dataTransfer.files[0]);
          }}
        >
          <UploadCloud size={36} />
          <h2>{busy ? "Reading workbook…" : "Drop your Excel workbook here"}</h2>
          <p className="muted">Employee Master sheet · .xlsx up to 10 MB</p>
          <span className="primary">Choose file</span>
        </button>
      ) : (
        <>
          <div className="split my-5">
            <strong className="break-all">{file}</strong>
            <button
              className="text-link"
              disabled={saving}
              onClick={() => {
                setFile("");
                setRows([]);
                setMessage("");
                setConfirmDuplicates(false);
              }}
            >
              Change file
            </button>
          </div>
          <div className="review-summary">
            <span>{rows.length - updates} new</span>
            <span>{updates} updates</span>
            <span>{skipped} skipped</span>
            <button
              className="text-link"
              onClick={() => {
                setIssues(!issues);
                setPage(0);
              }}
            >
              <AlertTriangle size={15} />
              {issues ? "Show all" : `${flagged.length} with issues`}
            </button>
          </div>
          <p className="muted my-4">
            Check updates before confirming. Blank codes reuse prior auto-codes by name and
            compatible IDs or DOB. Blank cells in supplied columns replace previous values.
            {saveRoster && " Salary updates require an effective date. Saved duplicates may prompt for a second confirmation."}
          </p>
          <div className="data-scroll">
            <table className="master-table">
              <thead>
                <tr>
                  {["Row", "Employee", "Code", "Action", "Reporting manager", "Validation", ""].map(
                    (h) => (
                      <th key={h}>{h}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {visible
                  .slice(offset, offset + 20)
                  .map(({ person, row, errors, warnings, update, generated }) => (
                    <tr key={row}>
                      <td>{row}</td>
                      <td>
                        <strong>{person.name}</strong>
                        <small>{person.job}</small>
                      </td>
                      <td>
                        {person.code}
                        {generated && <small>Auto</small>}
                      </td>
                      <td>{update ? "Update" : "New"}</td>
                      <td>{person.fields["Reporting Manager"] || "—"}</td>
                      <td>
                        <div className="text-red-700">{errors.join(" · ")}</div>
                        <span className="text-amber-800">{warnings.join(" · ")}</span>
                        {!errors.length && !warnings.length && (
                          <Check className="text-teal-700" size={17} />
                        )}
                      </td>
                      <td>
                        <div className="flex">
                          <button
                            title={`Edit row ${row}`}
                            className="icon"
                            disabled={saving}
                            onClick={() => setEdit(rows.find((r) => r.row === row))}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            title={`Exclude row ${row}`}
                            className="icon"
                            disabled={saving}
                            onClick={() => {
                              setRows(rows.filter((r) => r.row !== row));
                              setSkipped(skipped + 1);
                              setConfirmDuplicates(false);
                              setMessage("");
                            }}
                          >
                            <X size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {!visible.length && <p className="muted p-4">No rows to display.</p>}
          {visible.length > 20 && (
            <div className="split">
              <button
                className="text-link"
                disabled={!offset}
                onClick={() => setPage(offset / 20 - 1)}
              >
                Previous
              </button>
              {offset + 1}–{Math.min(offset + 20, visible.length)} of {visible.length}
              <button
                className="text-link"
                disabled={offset + 20 >= visible.length}
                onClick={() => setPage(offset / 20 + 1)}
              >
                Next
              </button>
            </div>
          )}
          <div className="split mt-6">
            <span className="muted">
              {blocked
                ? "Resolve red validation errors before confirming."
                : "Warnings do not block import."}
            </span>
            <button
              className="primary"
              disabled={saving || blocked || !rows.length || (!!saveRoster && rows.length > 250)}
              onClick={async () => {
                if (!saveRoster) { commit(result); return; }
                setSaving(true);
                setMessage("");
                try {
                  const problem = await saveRoster(rows, confirmDuplicates);
                  setConfirmDuplicates(problem?.duplicate === true);
                  if (problem) setMessage(problem.message);
                } catch {
                  setConfirmDuplicates(false);
                  setMessage("The save could not be confirmed. Reload before retrying.");
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? "Saving…" : confirmDuplicates ? "Confirm despite duplicates" : `Confirm import (${rows.length})`}
            </button>
          </div>
          {saveRoster && rows.length > 250 && <p role="alert">Import at most 250 rows per batch.</p>}
        </>
      )}
      <input
        hidden
        ref={picker}
        type="file"
        accept=".xlsx"
        onChange={(e) => {
          read(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {edit && (
        <Editor
          source={edit}
          close={() => setEdit(undefined)}
          save={(fields) => {
            setRows(rows.map((r) => (r.row === edit.row ? { ...r, fields } : r)));
            setConfirmDuplicates(false);
            setMessage("");
            setEdit(undefined);
          }}
        />
      )}
    </section>
  );
}
