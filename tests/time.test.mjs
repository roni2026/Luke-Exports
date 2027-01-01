import { test } from "node:test";
import assert from "node:assert/strict";
import Excel from "exceljs";
import { initial } from "../src/master.ts";
import {
  setup,
  emptyRow,
  emptyExtra,
  credit,
  leaveChange,
  key,
  add,
  assess,
  saveDraft,
  undoBatch,
  balance,
  totals,
  pending,
  status,
} from "../src/time.ts";
import { template, sheetRows, mapping, mappedDraft } from "../src/timeWorkbook.ts";

const day = "2026-06-17",
  date = "2026-06-10",
  p = initial[0],
  code = p.code;
const blank = () => ({ ...setup(day), days: {}, requests: [], credits: [] });
const batch = (rows, extras = [], reason = "") => ({ source: "Test", rows, extras, reason });
const row = (status = "Present", d = date) => ({ ...emptyRow(code, d), status });
const request = {
  id: p.id,
  type: "Casual leave",
  from: date,
  to: add(date, 1),
  reason: "",
  status: "Pending",
};
const opening = {
  id: p.id,
  type: request.type,
  kind: "Opening",
  date: "2026-01-01",
  days: 3,
  reason: "Fixture",
};
const extra = { ...emptyExtra(code, date), choice: pending, hours: "4", reason: "Weekend cover" };

test("pending requests do not debit; approval, overlap, cancellation and insufficient leave", () => {
  const start = credit(blank(), opening);
  const waiting = leaveChange(start, p, request);
  assert.equal(balance(waiting, p.id, request.type, day).left, 3);
  const approved = leaveChange(waiting, p, { ...request, status: "Approved" }, 0);
  assert.equal(balance(approved, p.id, request.type, day).left, 1);
  assert.throws(() => leaveChange(approved, p, request), /Overlaps/);
  assert.equal(
    balance(
      leaveChange(approved, p, { ...request, status: "Cancelled" }, 0),
      p.id,
      request.type,
      day,
    ).left,
    3,
  );
  assert.throws(() => leaveChange(blank(), p, { ...request, status: "Approved" }), /Insufficient/);
  assert.throws(() => saveDraft(approved, initial, batch([row()]), day), /clash/);
  const linked = saveDraft(approved, initial, batch([row("CL")]), day);
  assert.equal(balance(linked, p.id, request.type, day).used, 2);
  const cancelled = leaveChange(linked, p, { ...request, status: "Cancelled" }, 0);
  assert.equal(balance(cancelled, p.id, request.type, day).used, 0);
  assert.equal(status(cancelled, p.id, date), "Not recorded");
});
test("validated balance credits respect annual and carry limits", () => {
  const d = blank();
  d.policies[0] = { ...d.policies[0], annual: 4, carry: 2 };
  const start = credit(d, opening);
  assert.throws(() => credit(start, opening), /already/);
  const added = credit(start, { ...opening, days: 4, kind: "Accrual" });
  assert.throws(() => credit(added, { ...opening, kind: "Accrual" }), /exceeds/);
  const transfer = { ...opening, date: "2027-01-01", kind: "Carry forward" };
  assert.throws(() => credit(added, transfer), /carry/);
  const carried = credit(added, { ...transfer, days: 2 });
  assert.equal(balance(carried, p.id, opening.type, "2027-02-01").left, 2);
});
test("batch changes are atomic; repeat upload does not double count and undo restores history", () => {
  const start = credit(blank(), opening);
  const draft = batch([row("CL"), row("A", add(date, 1))]);
  const preview = assess(start, initial, draft, day);
  assert.deepEqual(start.days, {});
  assert.equal(preview.summary[0].next.absent, 1);
  assert.equal(preview.summary[0].next.leave, 1);
  assert.deepEqual(preview.summary[0].impacts, ["Casual leave: 3 → 2"]);
  assert.equal(preview.warnings.length, 0);
  const saved = saveDraft(start, initial, draft, day);
  assert.equal(assess(saved, initial, draft, day).changes.length, 0);
  assert.throws(() => saveDraft(saved, initial, draft, day), /No changes/);
  assert.equal(balance(saved, p.id, opening.type, day).left, 2);
  assert.throws(() => saveDraft(saved, initial, batch([row()]), day), /reason/);
  const corrected = saveDraft(saved, initial, batch([row()], [], "Correction"), day);
  assert.equal(balance(corrected, p.id, opening.type, day).left, 3);
  assert.throws(() => undoBatch(corrected, 1), /newer/);
  const restored = undoBatch(corrected, 0);
  assert.equal(status(restored, p.id, date), opening.type);
  assert.equal(restored.history[0].undo, true);
  assert.deepEqual(undoBatch(restored, 2).days, {});
  assert.throws(
    () => saveDraft(start, initial, batch([row(), { ...row(), code: "UNKNOWN" }]), day),
    /Unknown/,
  );
  assert.deepEqual(start.days, {});
});
test("worked off day earns half or full off, never OT pay as well; expiry and negative ledger guards", () => {
  const d = { ...blank(), expiry: 2 };
  const half = { ...row("HD"), worked: true };
  const draft = batch([half], [extra]);
  assert.ok(assess(d, initial, draft, day).warnings.some((w) => w.includes("off day")));
  const saved = saveDraft(d, initial, draft, day, true);
  assert.equal(balance(saved, p.id, pending, date).left, 0.5);
  assert.equal(balance(saved, p.id, pending, day).expired, 0.5);
  assert.equal(totals(saved, p.id, "2026-06", day).ot, 0);
  assert.throws(
    () => credit(saved, { ...opening, type: pending, kind: "Manual", date: day, days: -1 }),
    /Insufficient/,
  );
  const paid = saveDraft(
    saved,
    initial,
    batch([], [{ ...extra, choice: "Pay" }], "Correction"),
    day,
  );
  assert.equal(totals(paid, p.id, "2026-06", day).ot, 4);
  assert.equal(balance(paid, p.id, pending, date).left, 0);
  const full = saveDraft(d, initial, batch([row()], [extra]), day);
  const used = credit(full, { ...opening, type: pending, kind: "Manual", date, days: -1 });
  assert.throws(() => undoBatch(used, 0), /overdraw/);
  assert.throws(() => saveDraft(d, initial, batch([], [extra]), day), /Overtime needs/);
});
test("closed period corrections require consent and queue the next open month", () => {
  const d = { ...blank(), closed: { "2026-06": "Approved", "2026-07": "Locked" } };
  const draft = batch([row()], [], "Late upload");
  assert.throws(() => saveDraft(d, initial, draft, day), /Confirm/);
  const saved = saveDraft(d, initial, draft, day, true);
  assert.equal(saved.history[0].changes[0].adjust, "2026-08");
  assert.deepEqual(saved.closed, d.closed);
  assert.throws(() => undoBatch(saved, 0), /Confirm/);
});
test("Excel template round trip includes both sheets and maps daily and month grid columns", async () => {
  const file = await template(date, [p]);
  const wb = new Excel.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const sheet = wb.getWorksheet("Attendance"),
    extraSheet = wb.getWorksheet("Overtime");
  sheet.getCell("D2").value = "P";
  sheet.getCell("E2").value = 0.375;
  extraSheet.addRow([code, p.name, date, "18:00", "20:00", 2, "Cover", "Pay"]);
  const input = sheetRows(sheet),
    ot = sheetRows(extraSheet);
  const draft = mappedDraft(
    blank(),
    input,
    mapping(input.headers),
    ot,
    mapping(ot.headers, true),
    day,
    false,
    "File",
  );
  assert.equal(draft.rows[0].start, "09:00");
  assert.equal(draft.extras[0].choice, "Pay");
  assert.throws(() => saveDraft(blank(), initial, draft, day), /Confirm warnings/);
  const data = saveDraft(blank(), initial, draft, day, true);
  assert.equal(data.days[key(p.id, date)].row.status, "Present");
  assert.equal(totals(data, p.id, "2026-06", day).ot, 2);
  const grid = { headers: ["Code", "1", "2", "18"], lines: [[code, "P", "HD", ""]] };
  const mapped = mappedDraft(
    blank(),
    grid,
    { "Employee Code": 0 },
    { headers: [], lines: [] },
    {},
    day,
    true,
    "Grid",
  );
  assert.equal(mapped.rows.length, 2);
  const check = assess(blank(), initial, mapped, day);
  assert.equal(check.summary[0].next.present, 1.5);
  assert.ok(check.warnings.some((w) => w.includes("17")));
  assert.ok(check.warnings.every((w) => !w.includes("18")));
});
