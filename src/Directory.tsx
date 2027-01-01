import { useContext, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  FileUp,
  Network,
  Search,
  UserPlus,
  UsersRound,
  Workflow,
  Download,
  Archive,
} from "lucide-react";
import { Avatar, Modal, Person, Roster } from "./PortalUI";
import type { Company } from "./Panels";
import {
  active,
  addManager,
  applyManagers,
  norm,
  overview,
  statutory,
  bank,
  salary,
  type Employee,
} from "./master";
import { draft, former } from "./lifecycle";
import Registration from "./Registration";
import DocumentCenter, { download } from "./EmployeeFiles";
import type { Open, Panel } from "./preview";
import ImportMaster from "./ImportMaster";
import Profile from "./Profile";

const pages = [
  "Time",
  "Daily Schedule",
  "Leave",
  "Leave Planner",
  "Directory",
  "Org chart",
  "Manager mapping",
  "Import employees",
  "Employee",
  "Profile",
  "Register employee",
  "Edit employee",
  "Former Employees",
  "Documents & Visa",
  "Employee documents",
];
export function isWorkspace(panel: Panel) {
  return pages.includes(panel);
}
type Props = {
  panel: Panel;
  id: number;
  day: string;
  open: Open;
  company: Company;
  update: (list: Employee[]) => void;
  record: (event: string, error?: boolean) => void;
  saveLinks?: (list: Employee[]) => Promise<string | undefined>;
};

async function exportFormer(matches: Employee[], company: string, day: string) {
  const excel = await import("exceljs");
  const book = new excel.default.Workbook();
  const sheet = book.addWorksheet("Former Employees", {
    views: [{ state: "frozen", ySplit: 3 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  sheet.addRow([company]);
  sheet.addRow(["Former Employees", day]);
  const keys = [...overview, "Exit remarks", ...statutory, ...bank, ...salary];
  const header = sheet.addRow(keys);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF087D73" } };
  sheet.columns.forEach((c, i) => {
    c.numFmt = "@";
    c.width = Math.max(22, keys[i].length + 5);
  });
  for (const p of matches) sheet.addRow(keys.map((k) => p.fields[k] || ""));
  sheet.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: keys.length } };
  download(
    new Blob([await book.xlsx.writeBuffer()], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    `Former employees ${day}.xlsx`,
  );
}
function List({ open, panel, id, day, company, record }: Props) {
  const list = useContext(Roster);
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");
  const left = panel === "Former Employees";
  const [scope, setScope] = useState(id === 1 ? "Drafts" : "Active");
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(20);
  const matches = list.filter(
    (p) =>
      (left ? former(p) : scope === "Drafts" ? draft(p) : scope === "All records" || active(p)) &&
      (scope !== "Imported" || p.history.some((s) => s.includes("Employee Master"))) &&
      (!department || p.department === department) &&
      norm([p.name, p.job, p.department, p.location, p.code].join(" ")).includes(norm(query)),
  );
  return (
    <section className="card">
      <div className="dir-filters">
        <label>
          <Search size={17} />
          <input
            aria-label="Filter directory"
            type="search"
            placeholder="Filter by name, code, job or location"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          value={department}
          aria-label="Department"
          onChange={(e) => setDepartment(e.target.value)}
        >
          <option value="">All departments</option>
          {Array.from(new Set(list.map((p) => p.department).filter(Boolean)))
            .sort()
            .map((d) => (
              <option key={d}>{d}</option>
            ))}
        </select>
        {left ? (
          <button
            className="text-link"
            disabled={busy || !matches.length}
            onClick={async () => {
              setBusy(true);
              try {
                await exportFormer(matches, company.name, day);
                record("Exported former employees");
              } catch {
                record("Former employee export failed", true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download size={16} />
            {busy ? "Preparing…" : "Export Excel"}
          </button>
        ) : (
          <select
            value={scope}
            aria-label="Employee status"
            onChange={(e) => setScope(e.target.value)}
          >
            {["Active", "Imported", "Drafts", "All records"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
        <span className="muted ml-auto">
          {matches.length} {matches.length === 1 ? "employee" : "employees"}
        </span>
      </div>
      <div className="dir-row dir-labels">
        <span>Employee</span>
        <span>Department</span>
        <span>Location</span>
        <span>{left ? "Last working day" : "Reporting manager"}</span>
        <span>Status</span>
      </div>
      {matches.slice(0, limit).map((p) => {
        const manager = p.manager == null ? undefined : list[p.manager];
        return (
          <button
            key={p.id}
            className="dir-row"
            onClick={() => open(draft(p) ? "Edit employee" : "Employee", p.id)}
          >
            <Person id={p.id} subtitle={[p.code, p.job].filter(Boolean).join(" · ")} />
            <span>{p.department || "—"}</span>
            <span>{p.location || "—"}</span>
            <span className="flex gap-2 items-center">
              {left ? (
                p.fields["Date of Leaving"] || "—"
              ) : manager && active(manager) ? (
                <>
                  <Avatar id={manager.id} size={27} />
                  {manager.name}
                </>
              ) : p.fields["Reporting Manager"] ? (
                <span className="text-amber-700">Unmapped</span>
              ) : (
                "—"
              )}
            </span>
            <span className={active(p) ? "pill" : "muted"}>
              {draft(p) ? "Resume draft" : p.fields.Status || "Active"}
            </span>
            <ChevronRight size={17} />
          </button>
        );
      })}
      {!matches.length && <p className="p-10 text-center muted">No matches. Try another filter.</p>}
      {matches.length > limit && (
        <button className="text-link mx-auto my-3" onClick={() => setLimit(limit + 20)}>
          Show more
        </button>
      )}
    </section>
  );
}

const suggestions = new Map([
  ["production manager", "Mohanan Nair"],
  ["manager operations", "Madhu Vamadevan"],
  ["accounts manager", "Arun Raj .R"],
]);
export function Mapping({ day, update, open, id, record, saveLinks }: Props) {
  const [list, setList] = useState(useContext(Roster));
  const [changes, setChanges] = useState(new Map<string, number | undefined>());
  const [adding, setAdding] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const groups = new Map<string, Employee[]>();
  const options = list.filter(active).sort((a, b) => a.name.localeCompare(b.name));
  for (const p of options) {
    const label = norm(p.fields["Reporting Manager"]);
    if (!label) continue;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(p);
  }
  function change(k: string, v?: number) {
    setChanges(new Map(changes).set(k, v));
    setError("");
  }
  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      const result = applyManagers(list, changes, day);
      if (saveLinks) {
        const problem = await saveLinks(result);
        if (problem) {
          setError(problem);
          return;
        }
      } else update(result);
      record("Saved reporting structure");
      open("Directory");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="card workspace-card">
      {id === 1 && (
        <p className="notice">
          <CheckCircle2 size={18} />
          Import confirmed. Employees are now in the directory.
        </p>
      )}
      <h2>
        <Workflow size={20} />
        Reporting managers
      </h2>
      <p className="muted mt-2 mb-5">
        One selection applies to everyone with that Excel label. Suggestions are never applied
        automatically. Unmapped labels can be linked later.
      </p>
      {[...groups]
        .sort(([, a], [, b]) => Number(a[0].manager != null) - Number(b[0].manager != null))
        .map(([k, group]) => {
          const label = group[0].fields["Reporting Manager"];
          const suggestion = suggestions.get(k);
          const match = options.find((p) => norm(suggestion) === norm(p.name));
          const mixed = group.some((p) => p.manager !== group[0].manager);
          const value = changes.has(k) ? changes.get(k) : mixed ? undefined : group[0].manager;
          return (
            <div className="map-row" key={k}>
              <details>
                <summary>
                  {label} · {group.length}
                </summary>
                <small>{group.map((p) => p.name).join(", ")}</small>
              </details>
              <div>
                <select
                  aria-label={label}
                  disabled={saving}
                  value={value != null && active(list[value]) ? value : ""}
                  onChange={(e) =>
                    change(k, e.target.value === "" ? undefined : Number(e.target.value))
                  }
                >
                  <option value="">
                    {mixed && !changes.has(k) ? "Various · keep existing" : "Not mapped"}
                  </option>
                  {options.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.code}
                    </option>
                  ))}
                </select>
                {suggestion && (
                  <small>
                    Suggested: {suggestion}{" "}
                    {match && (
                      <button
                        className="text-teal-700 font-semibold"
                        disabled={saving}
                        onClick={() => change(k, match.id)}
                      >
                        Use suggestion
                      </button>
                    )}
                  </small>
                )}
              </div>
              {!saveLinks && <button
                className="text-link"
                onClick={() => {
                  setName("");
                  setAdding(k);
                }}
              >
                <UserPlus size={16} />
                Add person
              </button>}
            </div>
          );
        })}
      {!groups.size && <p>No reporting labels found.</p>}
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <div className="split mt-5">
        <button className="text-link" onClick={() => open("Directory")}>
          Back to directory
        </button>
        <button className="primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save mappings"}
        </button>
      </div>
      {adding && (
        <Modal title="Add manager" close={() => setAdding("")}>
          <form
            className="stack-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              const updated = addManager(
                list,
                name,
                groups.get(adding)![0].fields["Reporting Manager"],
                day,
              );
              setList(updated);
              change(adding, list.length);
              setAdding("");
            }}
          >
            <label>
              Full name
              <input required value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <p className="muted">A preview employee will be created when you save mappings.</p>
            <button className="primary">Add and select</button>
          </form>
        </Modal>
      )}
    </section>
  );
}

export function Chart({ open, id }: { open: Open; id: number }) {
  const list = useContext(Roster);
  const p = list[id];
  const chain: Employee[] = [];
  let next = p.manager;
  const visited = new Set([id]);
  while (next != null && !visited.has(next) && list[next] && active(list[next])) {
    visited.add(next);
    chain.unshift(list[next]);
    next = list[next].manager;
  }
  const peers = chain.length
    ? list.filter((q) => active(q) && q.manager === p.manager && q.id !== id)
    : [];
  const team = list.filter((q) => active(q) && q.manager === p.id);
  const node = (q: Employee) => (
    <button key={q.id} className="chart-node" onClick={() => open("Org chart", q.id)}>
      <Person id={q.id} />
      <ChevronRight size={16} />
    </button>
  );
  return (
    <section className="card workspace-card org">
      <div className="split">
        <h2>
          <Network size={21} />
          Organisation
        </h2>
        <select
          aria-label="Focus employee"
          value={id}
          onChange={(e) => open("Org chart", Number(e.target.value))}
        >
          {list
            .filter((q) => active(q) || q === p)
            .map((q) => (
              <option key={q.id} value={q.id}>
                {q.name} · {q.code}
              </option>
            ))}
        </select>
      </div>
      <div className="chain">
        {chain.map((q) => (
          <div className="superior" key={q.id}>
            {node(q)}
          </div>
        ))}
        {!chain.length && p.fields["Reporting Manager"] && (
          <button className="text-link" onClick={() => open("Manager mapping")}>
            Map {p.fields["Reporting Manager"]}
          </button>
        )}
        <button className="focus-employee" onClick={() => open("Employee", id)}>
          <Avatar id={id} size={65} />
          <h2>{p.name}</h2>
          <span>{p.job}</span>
          <small>{p.department}</small>
          <span className="text-link">
            View profile <ArrowRight size={15} />
          </span>
        </button>
      </div>
      {[
        { label: "Peers", data: peers },
        { label: "Team", data: team },
      ].map(({ label, data }) => (
        <div key={label} className="chart-group">
          <h2>
            {label} <span className="count">{data.length}</span>
          </h2>
          {data.length ? (
            <div>{data.map(node)}</div>
          ) : (
            <p className="muted">
              {label === "Peers" ? "No peers linked to the same manager." : "No direct reports."}
            </p>
          )}
        </div>
      ))}
    </section>
  );
}

export default function Directory(props: Props) {
  const { panel, id, open, day, update, record } = props;
  const list = useContext(Roster);
  const profile = panel === "Employee" || panel === "Profile" || panel === "Employee documents";
  const editing = panel === "Register employee" || panel === "Edit employee";
  const focused = profile || panel === "Org chart" ? list[id] : list[0];
  const chartRoot = active(focused) ? focused : list.find(active);
  return (
    <main className="wrap directory">
      <div className="split dir-title">
        <h1>
          {profile
            ? "Employee profile"
            : panel === "Directory"
              ? "Employee directory"
              : panel === "Edit employee" && draft(list[id])
                ? "Resume registration"
                : panel}
        </h1>
        <div className="dir-actions">
          <button aria-pressed={panel === "Directory"} onClick={() => open("Directory")}>
            <UsersRound size={17} />
            Directory
          </button>
          {!editing && (
            <>
              <button
                aria-pressed={panel === "Former Employees"}
                onClick={() => open("Former Employees")}
              >
                <Archive size={17} />
                Former Employees
              </button>
              {chartRoot && (
                <button
                  aria-pressed={panel === "Org chart"}
                  onClick={() => open("Org chart", chartRoot.id)}
                >
                  <Network size={17} />
                  Org chart
                </button>
              )}
              <button
                aria-pressed={panel === "Manager mapping"}
                onClick={() => open("Manager mapping")}
              >
                <Workflow size={17} />
                Manager mapping
              </button>
              {panel !== "Import employees" && (
                <button onClick={() => open("Import employees")}>
                  <FileUp size={17} />
                  Import employees
                </button>
              )}
              <button className="primary" onClick={() => open("Register employee")}>
                <UserPlus size={17} />
                Register employee
              </button>
            </>
          )}
        </div>
      </div>
      {(panel === "Directory" || panel === "Former Employees") && <List {...props} />}
      {editing && <Registration {...props} id={panel === "Register employee" ? undefined : id} />}
      {panel === "Documents & Visa" && <DocumentCenter day={day} open={open} />}
      {panel === "Org chart" &&
        (chartRoot ? <Chart open={open} id={chartRoot.id} /> : <p>No active employees.</p>)}
      {panel === "Manager mapping" && <Mapping {...props} />}
      {panel === "Import employees" && (
        <ImportMaster
          list={list}
          day={day}
          record={record}
          commit={(next) => {
            update(next);
            record("Confirmed Employee Master import");
            open("Manager mapping", 1);
          }}
        />
      )}
      {profile && <Profile {...props} />}
    </main>
  );
}
