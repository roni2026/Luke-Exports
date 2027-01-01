import { after } from "next/server";
import { audit, client } from "../../access";
import { documentKinds, fileId, signature } from "../../../staff-media";
import { normalDate } from "../../../master";
import { rosterIdentity } from "../data";
import { makePortrait, photoMax } from "../portrait";

const documentMax = 10_000_000;
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const response = (message: string, status: number) =>
  Response.json({ message }, { status, headers: privateHeaders });

async function form(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (!type.startsWith("multipart/form-data;") || !request.body) throw new Error("Expected a file form.");
  const limit = photoMax + 100_000;
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > limit) throw new Error("Upload is too large.");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  const reader = request.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) { await reader.cancel(); throw new Error("Upload is too large."); }
      chunks.push(Uint8Array.from(value));
    }
  } finally { reader.releaseLock(); }
  return new Response(new Blob(chunks), { headers: { "content-type": type } }).formData();
}

async function cleanup() {
  const db = client(undefined, true);
  const { data, error } = await db.from("staff_media_cleanup").select("bucket,path")
    .lte("due_at", new Date().toISOString()).order("due_at").limit(40);
  if (error) { console.error("Staff media cleanup query failed"); return; }
  for (const bucket of ["photos", "documents"]) {
    const paths = (data ?? []).filter((row) => row.bucket === bucket).map((row) => row.path as string);
    if (!paths.length) continue;
    const removed = await db.storage.from(bucket).remove(paths);
    if (removed.error) { console.error("Staff media cleanup deferred"); continue; }
    const queue = await db.from("staff_media_cleanup").delete().eq("bucket", bucket).in("path", paths);
    if (queue.error) console.error("Staff media cleanup queue update deferred");
  }
}

export async function POST(request: Request) {
  // A custom header prevents cross-site form posts; this route has no CORS opt-in.
  const fetchSite = request.headers.get("sec-fetch-site");
  if (request.headers.get("x-staff-media") !== "1" || (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none"))
    return response("Request not allowed.", 403);
  const actor = await rosterIdentity();
  if (!actor) return response("Sign in as HR to manage files.", 403);
  let input: FormData;
  try { input = await form(request); }
  catch { return response("Could not read the file form. Use the supported file sizes.", 400); }
  const kind = input.get("action");
  if (kind === "cleanup") {
    after(cleanup);
    return Response.json({ success: true }, { headers: privateHeaders });
  }
  const employee = input.get("employee"), id = input.get("id"), revision = input.get("revision");
  if (!fileId(employee) || (id && !fileId(id)) || (revision && !fileId(revision)) ||
    (kind !== "photo" && kind !== "remove_photo" && kind !== "document" && kind !== "remove_document"))
    return response("Check the employee and file type.", 400);
  const file = input.get("file");
  const docKind = input.get("kind"), expiry = input.get("expiry"), reference = input.get("reference");
  if (kind === "document" && (typeof docKind !== "string" || !documentKinds.includes(docKind) ||
    (expiry && (typeof expiry !== "string" || normalDate(expiry) !== expiry)) ||
    (reference && (typeof reference !== "string" || reference.length > 250))))
    return response("Check the document type, reference and expiry date.", 400);

  const prefix = `managed/${employee}/${crypto.randomUUID()}`;
  const objects: { path: string; bytes: Buffer; mime: string }[] = [];
  try {
    if (kind === "photo") {
      if (!(file instanceof File) || !file.size || file.size > photoMax)
        return response("Choose a photo under 25 MB.", 400);
      const [full, thumb] = await makePortrait(Buffer.from(await file.arrayBuffer()));
      objects.push({ bytes: full, path: `${prefix}.jpg`, mime: "image/jpeg" },
        { bytes: thumb, path: `${prefix}-thumb.jpg`, mime: "image/jpeg" });
    } else if (kind === "document" && file instanceof File && file.size) {
      if (file.size > documentMax) return response("Choose a document under 10 MB.", 400);
      const bytes = Buffer.from(await file.arrayBuffer()), info = signature(bytes);
      if (!info || info.mime !== file.type) return response("Choose a valid PDF, JPEG, PNG, or WebP file.", 400);
      objects.push({ bytes, path: `${prefix}.${info.ext}`, mime: info.mime });
    }
  } catch (error) { return response(error instanceof Error ? error.message : "Could not process the file.", 400); }

  const db = client(undefined, true);
  const bucket = kind === "photo" || kind === "remove_photo" ? "photos" : "documents";
  if (objects.length) {
    const dueAt = new Date(Date.now() + 15 * 60_000).toISOString();
    const queued = await db.from("staff_media_cleanup").insert(objects.map(({ path }) => ({ bucket, path, due_at: dueAt })));
    if (queued.error) return response("Could not reserve private file storage.", 503);
    for (const object of objects) {
      const result = await db.storage.from(bucket).upload(object.path, object.bytes, { contentType: object.mime, upsert: false });
      if (result.error) {
        const ref = audit("roster_media_failed", actor.id, true);
        return response(`Upload could not be saved. Reference: ${ref}`, 503);
      }
    }
  }
  const result = await db.rpc("save_staff_media", {
    p_actor: actor.id, p_employee: employee, p_kind: kind,
    p_input: { id: id || null, revision: revision || null, kind: docKind, expiry: expiry || null,
      reference: reference || null, path: objects[0]?.path, thumb: objects[1]?.path, mime: objects[0]?.mime },
    p_request: crypto.randomUUID(),
  });
  if (result.error?.code === "40001") return response("This document changed. Reopen it before saving.", 409);
  if (result.error) {
    const ref = audit("roster_media_failed", actor.id, true);
    return response(`The save could not be confirmed. Reload before retrying. Reference: ${ref}`, 503);
  }
  after(cleanup);
  return Response.json({ success: true }, { headers: privateHeaders });
}

export async function GET(request: Request) {
  const actor = await rosterIdentity();
  if (!actor) return response("Sign in as HR to open this file.", 403);
  const params = new URL(request.url).searchParams;
  const id = params.get("id"), variant = params.get("view");
  if (!fileId(id) || (variant !== "photo" && variant !== "thumb" && variant !== "document"))
    return response("File unavailable.", 404);
  const db = client(undefined, true);
  const { data, error } = await db.rpc("resolve_staff_media", { p_actor: actor.id, p_id: id, p_variant: variant });
  if (error || !data?.path) return response("File unavailable.", 404);
  const { data: blob, error: storageError } = await db.storage.from(variant === "document" ? "documents" : "photos").download(data.path);
  if (storageError || !blob) return response("File unavailable.", 404);
  if (variant === "document") audit("roster_document_download", actor.id);
  const ext = String(data.path).split(".").at(-1) ?? "bin";
  const type = variant === "document" ? "application/octet-stream" : "image/jpeg";
  return new Response(blob, { headers: { ...privateHeaders, "Content-Type": type,
    "Cross-Origin-Resource-Policy": "same-origin",
    ...(variant === "document" ? { "Content-Disposition": `attachment; filename="employee-document.${/^(pdf|jpg|png|webp)$/.test(ext) ? ext : "bin"}"` } : {}),
  } });
}
