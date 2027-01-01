import { useContext, useState } from "react";
import { Camera, Download, FileText, FilePlus2, Pencil, Trash2 } from "lucide-react";
import { Roster, Person, Modal } from "./PortalUI";
import { active, type DocumentRecord, type Employee, type Photo } from "./master";
import { daysUntil, expiryLabel, documentRows } from "./lifecycle";
import type { Open } from "./preview";

const kinds = [
  "PAN",
  "Aadhaar",
  "Employment contract",
  "Passport",
  "Work visa",
  "Work permit",
  "Visa fee",
  "Other",
];

function encode(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error())), "image/jpeg", quality),
  );
}
function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
async function compress(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 25000000)
    throw Error();
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const canvas = document.createElement("canvas");
    function draw(max: number) {
      const scale = Math.min(1, max / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    }
    // Redraw to discard EXIF metadata, then find the highest fitting JPEG quality.
    draw(2000);
    let lo = 1,
      hi = 100,
      best: Blob | undefined;
    while (lo <= hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const candidate = await encode(canvas, mid / 100);
      if (candidate.size < 2000000) {
        best = candidate;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    if (!best) throw Error();
    draw(160);
    return { full: await dataUrl(best), thumb: await dataUrl(await encode(canvas, 0.9)) };
  } finally {
    image.close();
  }
}

export function PhotoInput({
  person,
  save,
  busyChange,
}: {
  person: Employee;
  save: (photo: Photo | null) => void;
  busyChange?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function read(file: File) {
    setBusy(true);
    busyChange?.(true);
    setError(false);
    try {
      save(await compress(file));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
      busyChange?.(false);
    }
  }
  const src = person.photo?.full;
  return (
    <div className="photo-entry">
      {src ? <img alt="Employee portrait" src={src} /> : <Camera size={35} />}
      <label className="primary">
        {busy ? "Processing…" : src ? "Replace photo" : "Choose photo"}
        <input
          disabled={busy}
          type="file"
          className="sr-only"
          accept="image/jpeg,image/webp,image/png"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) read(file);
            e.target.value = "";
          }}
        />
      </label>
      {src && (
        <button disabled={busy} className="text-link" onClick={() => save(null)}>
          Remove photo
        </button>
      )}
      <small>JPEG, PNG or WebP · Up to 25 MB. Saved under 2 MB without location metadata.</small>
      {error && (
        <p className="problem" role="alert">
          Unable to process this image. Try a smaller JPEG or PNG.
        </p>
      )}
    </div>
  );
}

function DocEditor({
  doc,
  close,
  save,
}: {
  doc: DocumentRecord;
  close: () => void;
  save: (doc: DocumentRecord) => void;
}) {
  const [next, setNext] = useState(doc);
  const [error, setError] = useState("");
  return (
    <Modal title={doc.id ? "Edit document" : "Add document"} close={close}>
      <form
        className="stack-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!error) save({ ...next, id: doc.id || crypto.randomUUID() });
        }}
      >
        <label>
          Document type
          <select value={next.kind} onChange={(e) => setNext({ ...next, kind: e.target.value })}>
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Reference or description
          <input
            value={next.reference}
            onChange={(e) => setNext({ ...next, reference: e.target.value })}
          />
        </label>
        <label>
          Expiry date (optional)
          <input
            type="date"
            value={next.expiry}
            onChange={(e) => setNext({ ...next, expiry: e.target.value })}
          />
        </label>
        <label>
          {next.file ? "Replace file" : "Attach file (optional)"}
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              setError("");
              if (!file) return;
              if (
                !["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(file.type) ||
                !/\.(pdf|png|jpe?g|webp)$/i.test(file.name) ||
                file.size > 10000000
              ) {
                setError("Choose a PDF, PNG, WebP or JPEG under 10 MB.");
                return;
              }
              setNext({ ...next, file });
            }}
          />
        </label>
        <small>
          {next.file?.name} · Fictional files only. Attachments stay in this preview session.
        </small>
        {error && (
          <p role="alert" className="problem">
            {error}
          </p>
        )}
        <button className="primary" disabled={!!error}>
          Save document
        </button>
      </form>
    </Modal>
  );
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function Documents({
  person,
  day,
  save,
  record,
}: {
  person: Employee;
  day: string;
  save: (docs: DocumentRecord[], action: string) => void;
  record: (label: string) => void;
}) {
  const docs = person.documents ?? [];
  const [edit, setEdit] = useState<DocumentRecord>();
  const [remove, setRemove] = useState<DocumentRecord>();
  return (
    <div className="my-4">
      <button
        className="text-link"
        onClick={() => setEdit({ id: "", kind: kinds[0], expiry: "", reference: "" })}
      >
        <FilePlus2 size={17} />
        Add document
      </button>
      {!docs.length && (
        <p className="muted my-5">
          No documents added. You can record expiry dates without attaching files.
        </p>
      )}
      {docs.map((d) => (
        <div key={d.id} className="split file-line">
          <div>
            <strong>{d.kind}</strong>
            <small>{[d.reference, d.file?.name].filter(Boolean).join(" · ")}</small>
            <small>
              {d.expiry
                ? `${d.expiry} · ${expiryLabel(daysUntil(d.expiry, day))}`
                : "No expiry date"}
            </small>
          </div>
          <div className="flex">
            {d.file && (
              <button
                className="icon"
                title="Download file"
                onClick={() => {
                  download(d.file!, d.file!.name);
                  record("Downloaded document");
                }}
              >
                <Download size={17} />
              </button>
            )}
            <button className="icon" title="Edit document" onClick={() => setEdit(d)}>
              <Pencil size={16} />
            </button>
            <button className="icon" title="Remove document" onClick={() => setRemove(d)}>
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      ))}
      {edit && (
        <DocEditor
          doc={edit}
          close={() => setEdit(undefined)}
          save={(d) => {
            save(
              [...docs.filter((x) => x.id !== d.id), d],
              `${edit.id ? "Updated" : "Added"} document: ${d.kind}`,
            );
            setEdit(undefined);
          }}
        />
      )}
      {remove && (
        <Modal title="Remove document?" close={() => setRemove(undefined)}>
          <p>Remove {remove.kind} and its attachment from this preview?</p>
          <button
            className="primary mt-5"
            onClick={() => {
              save(
                docs.filter((d) => d.id !== remove.id),
                `Removed document: ${remove.kind}`,
              );
              setRemove(undefined);
            }}
          >
            Confirm removal
          </button>
        </Modal>
      )}
    </div>
  );
}

export default function DocumentCenter({ day, open }: { day: string; open: Open }) {
  const list = useContext(Roster);
  const [band, setBand] = useState(0);
  const [query, setQuery] = useState("");
  const rows = documentRows(list, day);
  const filters = [
    { label: "All documents", test: () => true },
    { label: "Expired", test: (n: number) => n < 0 },
    { label: "0–30 days", test: (n: number) => n >= 0 && n <= 30 },
    { label: "31–60 days", test: (n: number) => n > 30 && n <= 60 },
    { label: "61–90 days", test: (n: number) => n > 60 && n <= 90 },
  ];
  const shown = rows.filter(
    (r) =>
      filters[band].test(r.days) &&
      [r.p.name, r.p.code, r.doc.kind].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="card workspace-card">
      <div className="split mb-4">
        <h2>
          <FileText size={20} />
          Document register
        </h2>
        <select
          aria-label="Manage employee documents"
          value=""
          onChange={(e) => open("Employee documents", Number(e.target.value))}
        >
          <option value="" disabled>
            Manage by employee…
          </option>
          {list.filter(active).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.code}
            </option>
          ))}
        </select>
      </div>
      <div className="subtabs">
        {filters.map((f, i) => (
          <button key={f.label} aria-pressed={i === band} onClick={() => setBand(i)}>
            {f.label} · {rows.filter((r) => f.test(r.days)).length}
          </button>
        ))}
      </div>
      <input
        className="filter"
        type="search"
        aria-label="Search documents"
        placeholder="Search employee, code or document type"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {shown.map(({ doc, p, days }) => (
        <button
          key={doc.id}
          className="item justify-between"
          onClick={() => open("Employee documents", p.id)}
        >
          <Person id={p.id} subtitle={`${p.code} · ${doc.kind}`} />
          <span className="text-right">
            {doc.expiry || "No expiry date"}
            {doc.expiry && (
              <small className={days <= 30 ? "text-red-700" : ""}>{expiryLabel(days)}</small>
            )}
          </span>
        </button>
      ))}
      {!shown.length && (
        <p className="muted text-center py-10">
          No matching documents. Select an employee to add one.
        </p>
      )}
    </section>
  );
}
