"use client";

import { useMemo, useState } from "react";
import { Chart, Mapping } from "../../Directory";
import ImportMaster from "../../ImportMaster";
import { Avatar, EmployeeSearch, Person, Roster } from "../../PortalUI";
import { active, norm, overview, type Employee } from "../../master";
import type { Open, Panel } from "../../preview";
import { toEmployees, type Snapshot } from "../../roster";
import { importRoster, saveReporting } from "./actions";
import PrivateProfile from "./private-profile";
import Registration from "../../Registration";
import EmploymentPanel from "./employment-panel";
import { readDraft, saveEmployment, saveRegistration } from "./employment-actions";
import { readMedia, reloadMediaRoster } from "./media-actions";
import { StaffExpiry, StaffFiles } from "./staff-files";
import type { MediaDirectory } from "../../staff-media";
import { lukeExports as company } from "../../brand";

const discard = () => undefined;

export default function Workspace({ initial, day, initialMedia }: { initial: Snapshot; day: string; initialMedia?: MediaDirectory }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [view, setView] = useState<{ panel: Panel; id: number }>({ panel: "Directory", id: 0 });
  const [scope, setScope] = useState("Active");
  const [filter, setFilter] = useState("");
  const [draftLoading, setDraftLoading] = useState<number>();
  const [draftError, setDraftError] = useState("");
  const [draftPerson, setDraftPerson] = useState<Employee>();
  const [media, setMedia] = useState(initialMedia);
  const list = useMemo(() => toEmployees(snapshot.rows).map((person, index) => {
    const id = snapshot.rows[index].id, version = media?.photos[id];
    if (!version) return person;
    return { ...person, photo: {
      full: `/roster/files?view=photo&id=${id}&v=${version}`,
      thumb: `/roster/files?view=thumb&id=${id}&v=${version}`,
    } };
  }), [snapshot, media]);
  const open: Open = (panel, id = 0) => {
    setView({ panel, id });
  };
  const person = list[view.id];
  const first = list.find(active);
  const links = list.filter((p) => p.fields.Status === scope &&
    norm(`${p.name} ${p.code} ${p.job} ${p.department}`).includes(norm(filter)));

  async function resume(p: Employee) {
    if (draftLoading != null) return;
    setDraftLoading(p.id);
    setDraftError("");
    try {
      const result = await readDraft(snapshot.rows[p.id].id);
      if ("message" in result) { setDraftError(result.message || "Could not resume the draft."); return; }
      setDraftPerson({ ...p, fields: { ...p.fields, ...result.fields }, draftStep: result.step });
      open("Edit employee", p.id);
    } catch {
      setDraftError("Could not resume the draft. Reload and try again.");
    } finally {
      setDraftLoading(undefined);
    }
  }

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
            ["Register employee", "Register employee", 0],
            ["Documents & Visa", `Document alerts (${media?.alerts.length ?? 0})`, 0],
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
              <select aria-label="Employee status" className="min-h-11" value={scope} onChange={(event) => { setScope(event.target.value); setFilter(""); }}>
                {["Active", "Draft", "Left"].map((value) => <option key={value} value={value}>
                  {value === "Left" ? "Former Employees" : value === "Draft" ? "Registration drafts" : "Active"}
                </option>)}
              </select>
            </div>
            <label className="mb-4 block">Filter by name, code, designation or department
              <input className="mt-1 block min-h-11 w-full max-w-md rounded border border-slate-300 px-3"
                type="search" value={filter} onChange={(event) => setFilter(event.target.value)} />
            </label>
            {draftError && <p role="alert" className="problem">{draftError}</p>}
            {links.length ? links.map((p) => (
              <button className="item min-h-11 text-left" key={p.id} disabled={draftLoading != null}
                onClick={() => p.fields.Status === "Draft" ? void resume(p) : open("Employee", p.id)}>
                <Person id={p.id} subtitle={[p.code, p.job, p.department].filter(Boolean).join(" · ")} />
                {p.fields.Status === "Draft" && <span>{draftLoading === p.id ? "Opening…" : "Resume draft"}</span>}
              </button>
            )) : <p>No matching employees. Change the filter or choose a different status.</p>}
          </section>
        )}
        {(view.panel === "Register employee" || view.panel === "Edit employee") && (
          <Registration key={`${view.panel}-${view.id}`} initial={view.panel === "Edit employee" ? draftPerson : undefined}
            id={view.panel === "Edit employee" ? view.id : undefined} open={open} day={day} update={discard} record={discard}
            persist={async (p, step, asDraft, duplicates) => {
              const result = await saveRegistration(snapshot.version,
                view.panel === "Edit employee" ? snapshot.rows[view.id].id : null, p.fields,
                p.manager == null ? null : snapshot.rows[p.manager].id, step, !asDraft, duplicates);
              if ("message" in result) return result;
              setSnapshot(result.snapshot);
              setDraftPerson(undefined);
              if (asDraft) { setScope("Draft"); setFilter(""); open("Directory"); }
              else open("Employee", result.snapshot.rows.findIndex((row) => row.id === result.id));
            }} />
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
        {view.panel === "Documents & Visa" && <StaffExpiry media={media} open={(id) => {
          const index = snapshot.rows.findIndex((row) => row.id === id);
          if (index >= 0) open("Employee documents", index);
        }} />}
        {view.panel === "Employee documents" && person && <div className="split">
          <h2 className="font-semibold">{person.name} · Documents</h2>
          <button className="text-link min-h-11" onClick={() => open("Employee", person.id)}>Open profile</button>
        </div>}
        {view.panel === "Employee" && person && (<>
          <section className="card workspace-card">
            <div className="mb-5 flex flex-wrap items-center gap-4">
              <Avatar id={person.id} size={86} />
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
          <EmploymentPanel key={`${snapshot.rows[person.id].id}-${snapshot.version}`} person={person}
            id={snapshot.rows[person.id].id} day={day}
            save={async (kind, values, manager) => {
              const id = snapshot.rows[person.id].id;
              const result = await saveEmployment(snapshot.version, id, kind, values,
                manager == null ? null : snapshot.rows[manager].id);
              if ("message" in result) return result.message;
              setSnapshot(result.snapshot);
              open("Employee", result.snapshot.rows.findIndex((row) => row.id === id));
              if (kind === "Remove employee" || kind === "Rehire") {
                void readMedia().then((next) => setMedia("data" in next ? next.data : undefined))
                  .catch(() => setMedia(undefined));
              }
            }}
            task={async (item, done) => {
              const result = await saveEmployment(snapshot.version, snapshot.rows[person.id].id,
                "Checklist", { item, done }, null);
              if ("message" in result) return result.message;
              setSnapshot(result.snapshot);
            }} />
        </>)}
        {(view.panel === "Employee" || view.panel === "Employee documents") && person && (
          <StaffFiles key={snapshot.rows[person.id].id} employee={snapshot.rows[person.id].id}
            day={day} photo={!!person.photo} changed={async (photoChanged) => {
              const result = await readMedia();
              if ("message" in result) throw new Error("Media refresh failed");
              setMedia(result.data);
              if (!photoChanged) return;
              const saved = await reloadMediaRoster();
              if ("message" in saved) throw new Error("Roster refresh failed");
              const id = snapshot.rows[person.id].id;
              setSnapshot(saved.snapshot);
              open(view.panel, saved.snapshot.rows.findIndex((row) => row.id === id));
            }} />
        )}
      </main>
    </Roster.Provider>
  );
}
