"use client";

import { useMemo, useState } from "react";
import { Chart, Mapping } from "../../Directory";
import ImportMaster from "../../ImportMaster";
import { Avatar, EmployeeSearch, Person, Roster } from "../../PortalUI";
import { active, overview, type Employee } from "../../master";
import type { Open, Panel } from "../../preview";
import { toEmployees, type Snapshot } from "../../roster";
import { importRoster, saveReporting } from "./actions";
import PrivateProfile from "./private-profile";

const company = { name: "PeopleDesk", logo: "" };
const discard = () => undefined;

export default function Workspace({ initial, day }: { initial: Snapshot; day: string }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [view, setView] = useState<{ panel: Panel; id: number }>({ panel: "Directory", id: 0 });
  const [scope, setScope] = useState("Active");
  const list = useMemo(() => toEmployees(snapshot.rows), [snapshot]);
  const open: Open = (panel, id = 0) => {
    setView({ panel, id });
  };
  const person = list[view.id];
  const first = list.find(active);
  const links = list.filter((p) => p.fields.Status === scope);

  async function saveLinks(next: Employee[]) {
    const changes = next.flatMap((p, i) => p.manager === list[i].manager ? [] : [{
      id: snapshot.rows[i].id,
      manager_id: p.manager == null ? null : snapshot.rows[p.manager].id,
    }]);
    const result = await saveReporting(snapshot.version, changes);
    if ("message" in result) return result.message;
    setSnapshot(result.snapshot);
  }

  return (
    <Roster.Provider value={list}>
      <main className="wrap directory space-y-5 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Saved staff roster</h1>
            <p>Isolated staging only. Keep real employee information out of this workspace until approved.</p>
          </div>
          <EmployeeSearch open={open} />
        </div>
        <nav aria-label="Saved roster views" className="flex flex-wrap gap-3">
          {([
            ["Directory", "Directory", 0], ["Import employees", "Import Employee Master", 0],
            ["Manager mapping", "Map managers", 0], ...(first ? [["Org chart", "Org chart", first.id] as const] : []),
          ] as const).map(([panel, label, id]) => (
            <button key={panel} className={view.panel === panel ? "primary min-h-11" : "text-link min-h-11"}
              aria-current={view.panel === panel ? "page" : undefined} onClick={() => open(panel, id)}>{label}</button>
          ))}
        </nav>
        {view.panel === "Directory" && (
          <section className="card workspace-card">
            <div className="split mb-4">
              <h2 className="text-lg font-semibold">Employees ({links.length})</h2>
              <select aria-label="Employee status" className="min-h-11" value={scope} onChange={(event) => setScope(event.target.value)}>
                {["Active", "Draft", "Left"].map((value) => <option key={value}>{value}</option>)}
              </select>
            </div>
            {links.length ? links.map((p) => (
              <button className="item min-h-11 text-left" key={p.id} onClick={() => open("Employee", p.id)}>
                <Person id={p.id} subtitle={[p.code, p.job, p.department].filter(Boolean).join(" · ")} />
              </button>
            )) : <p>No {scope.toLowerCase()} employees. Choose another status or import a staging workbook.</p>}
          </section>
        )}
        {view.panel === "Import employees" && (
          <ImportMaster day={day} list={list} commit={discard} record={discard} saveRoster={async (rows, confirmDuplicates) => {
            const result = await importRoster(snapshot.version, rows, confirmDuplicates);
            if ("message" in result) return result;
            setSnapshot(result.snapshot);
            open("Manager mapping", 1);
          }} />
        )}
        {view.panel === "Manager mapping" && (
          <Mapping key={snapshot.version} panel={view.panel} id={view.id} day={day} open={open}
            company={company} update={discard} record={discard} saveLinks={saveLinks} />
        )}
        {view.panel === "Org chart" && person && <Chart id={person.id} open={open} />}
        {view.panel === "Employee" && person && (
          <section className="card workspace-card">
            <div className="mb-5 flex flex-wrap items-center gap-4">
              <Avatar id={person.id} size={68} />
              <div>
                <h2 className="text-xl font-semibold">{person.name}</h2>
                <p>{[person.code, person.job, person.department].filter(Boolean).join(" · ")}</p>
              </div>
              {active(person) && <button className="text-link min-h-11" onClick={() => open("Org chart", person.id)}>View org chart</button>}
            </div>
            {person.manager != null && (
              <button className="text-link min-h-11" onClick={() => open("Employee", person.manager)}>
                Manager: {list[person.manager].name}
              </button>
            )}
            <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              {overview.map((field) => (
                <div className="min-w-0" key={field}>
                  <dt className="font-semibold">{field}</dt>
                  <dd className="break-words">{person.fields[field] || "—"}</dd>
                </div>
              ))}
            </dl>
            <PrivateProfile key={snapshot.rows[person.id].id} id={snapshot.rows[person.id].id} />
          </section>
        )}
      </main>
    </Roster.Provider>
  );
}
