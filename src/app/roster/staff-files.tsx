"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Modal } from "../../PortalUI";
import { daysUntil, expiryLabel } from "../../lifecycle";
import { documentKinds, expiryBand, type MediaDirectory, type StaffDocument } from "../../staff-media";
import { readMedia } from "./media-actions";

export async function postFile(form: FormData) {
  try {
    const result = await fetch("/roster/files", {
      method: "POST", body: form, headers: { "X-Staff-Media": "1" },
    });
    if (result.ok) return;
    const body = await result.json();
    return typeof body.message === "string" ? body.message : "Could not save the file.";
  } catch { return "Could not confirm the file save. Reload before retrying."; }
}

export function StaffFiles({ employee, day, photo, changed }: {
  employee: string; day: string; photo: boolean; changed: (photoChanged: boolean) => Promise<void>;
}) {
  const [docs, setDocs] = useState<StaffDocument[]>();
  const [edit, setEdit] = useState<StaffDocument | "new">();
  const [remove, setRemove] = useState<StaffDocument | "photo">();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let current = true;
    readMedia(employee).then((result) => {
      if (!current) return;
      if ("data" in result && result.data) setDocs(result.data.documents ?? []);
      else setError(result.message ?? "Could not load documents.");
    }).catch(() => { if (current) setError("Could not load documents."); });
    return () => { current = false; };
  }, [employee, refresh]);

  async function save(form: FormData, photoChanged = false) {
    setBusy(true);
    setError("");
    setDone("");
    form.set("employee", employee);
    try {
      const problem = await postFile(form);
      if (problem) { setError(problem); return; }
      setEdit(undefined);
      setRemove(undefined);
      setRefresh((value) => value + 1);
      await changed(photoChanged);
      setDone("Saved.");
    } catch {
      setError("Saved, but the file list could not be refreshed. Reload the roster.");
    } finally { setBusy(false); }
  }
  function submitDoc(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    data.set("action", "document");
    if (edit && edit !== "new") {
      data.set("id", edit.id);
      data.set("revision", edit.media_revision);
    }
    void save(data);
  }
  return (
    <section className="card workspace-card space-y-4" aria-label="Documents and photo">
      <div className="split">
        <div>
          <h2>Documents &amp; photo</h2>
          <p>Private employee files · fictional staging files only</p>
        </div>
        <button className="primary min-h-11" disabled={busy} onClick={() => { setError(""); setEdit("new"); }}>Add document</button>
      </div>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        values.set("action", "photo");
        event.currentTarget.reset();
        void save(values, true);
      }}>
        <label className="grid gap-1">
          <span className="font-semibold">{photo ? "Replace profile photo" : "Add profile photo"}</span>
          <input className="min-h-11 max-w-full" type="file" name="file" accept="image/jpeg,image/png,image/webp" required disabled={busy} />
        </label>
        <button className="primary min-h-11" disabled={busy}>Save photo</button>
        {photo && <button type="button" className="text-link min-h-11" disabled={busy}
          onClick={() => { setError(""); setRemove("photo"); }}>Remove photo</button>}
      </form>
      <p>JPEG, PNG or WebP up to 25 MB. Stored as a JPEG under 2 MB with a separate thumbnail.</p>
      {busy && <p role="status">Saving file change…</p>}
      {done && <p role="status">{done}</p>}
      {!edit && !remove && error && <p className="problem" role="alert">{error}</p>}
      {docs?.length ? docs.map((doc) => (
        <div className="split file-line" key={doc.id}>
          <div>
            <strong>{doc.doc_type}</strong>
            <p>{doc.reference}</p>
            <p>{doc.expiry_date ? `${doc.expiry_date} · ${expiryLabel(daysUntil(doc.expiry_date, day))}` : "No expiry date"}</p>
            {doc.legacy_file && <p>Legacy attachment not available in this workspace.</p>}
          </div>
          <div className="flex flex-wrap gap-3">
            {doc.downloadable && <a className="text-link min-h-11" href={`/roster/files?view=document&id=${doc.id}`}>Download</a>}
            <button className="text-link min-h-11" disabled={busy} onClick={() => { setError(""); setEdit(doc); }}>Edit</button>
            <button className="text-link min-h-11" disabled={busy || doc.legacy_file}
              onClick={() => { setError(""); setRemove(doc); }}>Remove</button>
          </div>
        </div>
      )) : docs ? <p>No documents yet. You can also record an expiry date without a file.</p>
        : !error && <p role="status">Loading documents…</p>}
      {edit && <Modal title={edit === "new" ? "Add document" : "Edit document"}
        close={() => { if (!busy) { setEdit(undefined); setError(""); } }}>
        <form className="stack-form" onSubmit={submitDoc}>
          <label>Document type
            <select name="kind" defaultValue={edit === "new" ? documentKinds[0] : edit.doc_type} disabled={busy}>
              {documentKinds.map((kind) => <option key={kind}>{kind}</option>)}
            </select>
          </label>
          <label>Reference or description (optional)
            <input name="reference" maxLength={250} defaultValue={edit === "new" ? "" : edit.reference ?? ""} disabled={busy} />
          </label>
          <label>Expiry date (optional)
            <input type="date" name="expiry" defaultValue={edit === "new" ? "" : edit.expiry_date ?? ""} disabled={busy} />
          </label>
          <label>Attach or replace file (optional)
            <input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy || (edit !== "new" && edit.legacy_file)} />
          </label>
          <p>PDF, JPEG, PNG, or WebP up to 10 MB.</p>
          {error && <p className="problem" role="alert">{error}</p>}
          <button className="primary min-h-11" disabled={busy}>{busy ? "Saving…" : "Save document"}</button>
        </form>
      </Modal>}
      {remove && <Modal title={remove === "photo" ? "Remove profile photo?" : "Remove document?"}
        close={() => { if (!busy) { setRemove(undefined); setError(""); } }}>
        <p>The file will no longer be available in the roster. The employee record is kept.</p>
        {error && <p className="problem" role="alert">{error}</p>}
        <button className="primary mt-4 min-h-11" disabled={busy} onClick={() => {
          const data = new FormData();
          data.set("action", remove === "photo" ? "remove_photo" : "remove_document");
          if (remove !== "photo") {
            data.set("id", remove.id);
            data.set("revision", remove.media_revision);
          }
          void save(data, remove === "photo");
        }}>{busy ? "Removing…" : "Confirm removal"}</button>
      </Modal>}
    </section>
  );
}

const windows = ["Expired", "0–30 days", "31–60 days", "61–90 days"];
export function StaffExpiry({ media, open }: { media?: MediaDirectory; open: (id: string) => void }) {
  const [band, setBand] = useState("All");
  const [cleanup, setCleanup] = useState("");
  const [pending, setPending] = useState(false);
  const alerts = media?.alerts ?? [];
  const rows = alerts.filter((row) => band === "All" || expiryBand(row.days) === band);
  return (
    <section className="card workspace-card space-y-4">
      <h2>Document expiry alerts</h2>
      <p>Active employees only. Alerts are based on the date in India.</p>
      <div className="subtabs">
        {["All", ...windows].map((window) => (
          <button key={window} className="min-h-11" aria-pressed={band === window} onClick={() => setBand(window)}>
            {window} · {window === "All" ? alerts.length : alerts.filter((x) => expiryBand(x.days) === window).length}
          </button>
        ))}
      </div>
      {!media ? <p role="alert">File alerts are unavailable. Check the staging migration and reload.</p>
        : !rows.length ? <p>No alerts in this range.</p>
        : rows.map((row) => (
          <button key={row.id} className="item justify-between gap-3 text-left" onClick={() => open(row.employee_id)}>
            <span><strong>{row.employee_name}</strong> · {row.employee_code}<br />{row.doc_type}</span>
            <span>{row.expiry_date}<br />{expiryLabel(row.days)}</span>
          </button>
        ))}
      <button className="text-link min-h-11" disabled={pending || !media} onClick={async () => {
        setPending(true);
        const data = new FormData();
        data.set("action", "cleanup");
        const problem = await postFile(data);
        setCleanup(problem ?? "Cleanup requested for files that are due for removal.");
        setPending(false);
      }}>Retry queued file cleanup</button>
      {cleanup && <p role="status">{cleanup}</p>}
    </section>
  );
}
