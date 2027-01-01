import { active, norm, normalDate, type Employee } from "./master.ts";
import { attendance, leave, people } from "./preview.ts";

export const pending = "Pending off";
export const base = ["Present", "Absent", "Half day", "Weekly off", "Holiday"];
export type Policy = { name: string; code: string; paid: boolean; annual: number; carry: number };
export type Credit = {
  id: number;
  type: string;
  date: string;
  days: number;
  reason: string;
  kind: "Opening" | "Accrual" | "Carry forward" | "Manual";
  expiry?: string;
};
export type Request = {
  id: number;
  type: string;
  from: string;
  to: string;
  reason: string;
  status: "Pending" | "Approved" | "Rejected" | "Cancelled";
};
export type Shift = { name: string; start: string; end: string; off: number[] };
export type Row = {
  code: string;
  date: string;
  status: string;
  start: string;
  end: string;
  shift: string;
  remarks: string;
  reason: string;
  worked: boolean;
};
export type Extra = {
  code: string;
  date: string;
  start: string;
  end: string;
  hours: string;
  reason: string;
  choice: string;
};
export type Draft = {
  rows: Row[];
  extras: Extra[];
  source: string;
  file?: File;
  reason: string;
  grid?: string;
};
export type Saved = { id: number; date: string; row?: Row; extra?: Extra; expiry?: string };
type Change = { key: string; before?: Saved; after?: Saved; adjust?: string };
export type Batch = {
  changes: Change[];
  source: string;
  file?: File;
  reason: string;
  stamp: string;
  undone?: boolean;
  undo?: boolean;
};
export type TimeData = {
  days: Record<string, Saved>;
  requests: Request[];
  credits: Credit[];
  policies: Policy[];
  codes: Record<string, string>;
  shifts: Shift[];
  schedule: Record<string, string>;
  expiry: number;
  history: Batch[];
  closed: Record<string, "Approved" | "Locked">;
  draft?: Draft;
};
export const key = (id: number, date: string) => `${id}:${date}`;
export const add = (date: string, n: number) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export function range(from: string, to: string) {
  const count = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  if (!Number.isInteger(count) || count < 1 || count > 366) return [];
  return Array.from({ length: count }, (_, i) => add(from, i));
}
export function monthDates(month: string) {
  return range(
    month + "-01",
    new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).toISOString().slice(0, 10),
  );
}
export const holiday = (date: string) => ["01-26", "08-15", "10-02"].includes(date.slice(5));
export function emptyRow(code: string, date: string): Row {
  return {
    code,
    date,
    status: "Present",
    start: "",
    end: "",
    shift: "",
    remarks: "",
    reason: "",
    worked: false,
  };
}
export function emptyExtra(code: string, date: string): Extra {
  return { code, date, start: "", end: "", hours: "", reason: "", choice: "Pay" };
}
export function setup(day: string): TimeData {
  const data: TimeData = {
    days: {},
    history: [],
    closed: {},
    credits: [],
    schedule: {},
    expiry: 0,
    codes: Object.fromEntries(base.map((s, i) => [s, ["P", "A", "HD", "WO", "H"][i]])),
    policies: [
      ["Casual leave", "CL"],
      ["Sick leave", "SL"],
      ["Earned leave", "EL"],
      [pending, "PO"],
    ].map(([name, code]) => ({ name, code, paid: true, annual: 0, carry: 0 })),
    shifts: [{ name: "General", start: "09:00", end: "18:00", off: [0] }],
    requests: leave.map(([id, n]) => ({
      id,
      type: "Casual leave",
      from: day,
      to: add(day, n - 1),
      reason: "",
      status: "Approved",
    })),
  };
  // Seed the original fictional dashboard examples, not company entitlements.
  for (const p of people) {
    for (const year of new Set([
      day.slice(0, 4),
      add(day, -1).slice(0, 4),
      add(day, 6).slice(0, 4),
    ])) {
      for (const type of ["Casual leave", "Sick leave", "Earned leave"])
        data.credits.push({
          id: p.id,
          type,
          days: 10,
          date: year + "-01-01",
          kind: "Opening",
          reason: "Sample opening balance",
        });
    }
    attendance.forEach((groups, i) => {
      const date = add(day, -i);
      const idx = groups.findIndex((ids) => ids.includes(p.id));
      if (idx === 0 && i === 0) return;
      const status = ["Present", "Sick leave", "Weekly off", "Absent"][idx + 1];
      data.days[key(p.id, date)] = {
        id: p.id,
        date,
        row: { ...emptyRow(p.code, date), status, shift: "General" },
      };
    });
  }
  return data;
}
export function names(data: TimeData) {
  return [...base, ...data.policies.map((p) => p.name)];
}
export function decode(data: TimeData, value: string) {
  return (
    names(data).find(
      (name) =>
        norm(name) === norm(value) ||
        norm(data.codes[name] || data.policies.find((p) => p.name === name)?.code) === norm(value),
    ) || value.trim()
  );
}
export function approved(data: TimeData, id: number, date: string) {
  return data.requests.find(
    (r) => r.id === id && r.status === "Approved" && r.from <= date && r.to >= date,
  );
}
export function status(data: TimeData, id: number, date: string) {
  return approved(data, id, date)?.type || data.days[key(id, date)]?.row?.status || "Not recorded";
}
export function category(data: TimeData, id: number, date: string) {
  const name = status(data, id, date);
  if (data.policies.some((p) => p.name === name)) return 1;
  if (name === "Weekly off" || name === "Holiday") return 2;
  return name === "Absent" ? 3 : name === "Not recorded" ? 4 : name === "Half day" ? 5 : 0;
}
export function onLeave(data: TimeData, day: string, list: Employee[]) {
  return list
    .filter((p) => active(p) && category(data, p.id, day) === 1)
    .map((p) => {
      let n = 1;
      while (n < 732 && category(data, p.id, add(day, n)) === 1) n++;
      return [p.id, n];
    });
}
export function shiftName(data: TimeData, id: number, date: string) {
  return (
    data.days[key(id, date)]?.row?.shift ||
    data.schedule[key(id, date)] ||
    data.schedule[id] ||
    data.shifts[0].name
  );
}
export function weeklyOff(data: TimeData, shift: string, date: string) {
  return data.shifts.find((s) => s.name === shift)?.off.includes(new Date(date).getUTCDay());
}
export function minutes(start: string, end: string) {
  const parse = (s: string) =>
    /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : NaN;
  return parse(end) - parse(start);
}
export function overtime(extra?: Extra) {
  if (!extra) return 0;
  return extra.hours.trim()
    ? Number(extra.hours)
    : Math.round((minutes(extra.start, extra.end) / 60) * 100) / 100;
}
export function earned(saved: Saved) {
  if (saved.extra?.choice !== pending) return 0;
  return saved.row?.status === "Half day" ? 0.5 : 1;
}

// One debit per employee/date. Approved leave and a matching attendance row never stack.
export function ledger(data: TimeData, id: number, type: string) {
  const events = data.credits.filter((c) => c.id === id && c.type === type);
  const used = new Set<string>();
  for (const r of data.requests)
    if (r.id === id && r.type === type && r.status === "Approved")
      range(r.from, r.to).forEach((d) => used.add(d));
  for (const s of Object.values(data.days)) {
    if (s.id !== id) continue;
    if (type === pending && earned(s))
      events.push({
        id,
        type,
        days: earned(s),
        date: s.date,
        kind: "Accrual",
        reason: s.extra!.reason,
        expiry: s.expiry,
      });
    if (s.row?.status === type && !approved(data, id, s.date)) used.add(s.date);
  }
  for (const date of used)
    events.push({ id, type, date, kind: "Manual", reason: "Leave used", days: -1 });
  return events.sort((a, b) => a.date.localeCompare(b.date) || b.days - a.days);
}
export function balance(data: TimeData, id: number, type: string, asOf: string) {
  const credits: { left: number; expiry?: string }[] = [];
  let gained = 0,
    used = 0,
    expired = 0,
    short = 0;
  const expire = (date: string) => {
    for (const c of credits)
      if (c.expiry && c.expiry < date) {
        expired += c.left;
        c.left = 0;
      }
  };
  for (const event of ledger(data, id, type)) {
    if (event.date > asOf || (type !== pending && event.date.slice(0, 4) !== asOf.slice(0, 4)))
      continue;
    expire(event.date);
    if (event.days > 0) {
      credits.push({ left: event.days, expiry: event.expiry });
      gained += event.days;
    } else {
      let need = -event.days;
      used += need;
      for (const c of credits) {
        const take = Math.min(need, c.left);
        need -= take;
        c.left -= take;
        if (!need) break;
      }
      short += need;
    }
  }
  expire(asOf);
  return { gained, used, expired, short, left: gained - used - expired };
}
function sufficient(data: TimeData, id: number, type: string, date: string) {
  const limit = type === pending ? "9999-12-31" : date.slice(0, 4) + "-12-31";
  return !balance(data, id, type, limit).short;
}
export function credit(data: TimeData, c: Credit) {
  const policy = data.policies.find((p) => p.name === c.type);
  if (
    !policy ||
    !normalDate(c.date) ||
    !c.reason.trim() ||
    !Number.isFinite(c.days) ||
    !c.days ||
    !Number.isInteger(c.days * 2)
  )
    throw Error("Enter a date, reason and days in half-day units.");
  const year = c.date.slice(0, 4);
  const prior = data.credits.filter(
    (v) => v.id === c.id && v.type === c.type && v.kind === c.kind && v.date.startsWith(year),
  );
  if (c.type !== pending) {
    if (c.days < 0) throw Error("Use a positive number of days.");
    if (c.kind === "Opening" && prior.length)
      throw Error("An opening balance already exists for this year.");
    if (c.kind === "Accrual" && prior.reduce((sum, v) => sum + v.days, c.days) > policy.annual)
      throw Error("Accrual exceeds this policy’s annual limit.");
    if (c.kind === "Carry forward") {
      const available = balance(data, c.id, c.type, `${+year - 1}-12-31`).left;
      if (prior.length || c.days > Math.min(policy.carry, available))
        throw Error("Check prior year balance, carry limit or duplicate carry.");
    }
  }
  const next = {
    ...data,
    credits: [
      ...data.credits,
      {
        ...c,
        expiry:
          c.type === pending && data.expiry && c.days > 0 ? add(c.date, data.expiry) : undefined,
      },
    ],
  };
  if (!sufficient(next, c.id, c.type, c.date))
    throw Error("Insufficient balance on the selected date.");
  return next;
}
export function leaveChange(data: TimeData, p: Employee, r: Request, index = -1) {
  const dates = range(r.from, r.to);
  if (!dates.length || !normalDate(r.from) || !normalDate(r.to))
    throw Error("Check the date range (maximum 366 days).");
  if (["Approved", "Pending"].includes(r.status)) {
    if (
      !active(p) ||
      r.from < p.fields["Date of Joining"] ||
      (p.fields["Date of Leaving"] && r.to > p.fields["Date of Leaving"])
    )
      throw Error("Outside active employment.");
    if (
      data.requests.some(
        (q, i) =>
          i !== index &&
          q.id === p.id &&
          ["Pending", "Approved"].includes(q.status) &&
          q.from <= r.to &&
          q.to >= r.from,
      )
    )
      throw Error("Overlaps an existing request.");
    if (dates.some((d) => data.days[key(p.id, d)]?.row))
      throw Error("Attendance already exists. Correct the day in Time instead.");
  }
  if (
    (r.status === "Approved" || data.requests[index]?.status === "Approved") &&
    dates.some((d) => data.closed[d.slice(0, 7)])
  )
    throw Error("Payroll closed. Use a Time correction instead.");
  const requests = data.requests.slice();
  requests[index < 0 ? requests.length : index] = r;
  const next: TimeData = { ...data, requests };
  if (r.status === "Cancelled" && data.requests[index]?.status === "Approved") {
    // A matching uploaded mark mirrors the request, not an independent second leave.
    const changes: Change[] = [];
    next.days = { ...data.days };
    for (const date of dates) {
      const k = key(p.id, date),
        s = next.days[k];
      if (s?.row?.status === r.type) {
        changes.push({ key: k, before: s });
        delete next.days[k];
      }
    }
    if (changes.length)
      next.history = [
        {
          changes,
          source: "Leave cancellation",
          reason: "Released linked attendance",
          stamp: new Date().toISOString(),
          undo: true,
        },
        ...data.history,
      ];
  }
  if (r.status === "Approved" && [r.from, r.to].some((d) => !sufficient(next, p.id, r.type, d)))
    throw Error("Insufficient leave balance. Review credits first.");
  return next;
}

export function totals(data: TimeData, id: number, month: string, day: string) {
  const result = {
    present: 0,
    absent: 0,
    leave: 0,
    unpaid: 0,
    off: 0,
    ot: 0,
    earned: 0,
    recorded: 0,
  };
  for (const date of monthDates(month)) {
    if (date > day) break;
    const name = status(data, id, date);
    const s = data.days[key(id, date)];
    const policy = data.policies.find((t) => t.name === name);
    if (name !== "Not recorded") result.recorded++;
    if (policy) {
      result.leave++;
      if (!policy.paid) result.unpaid++;
    }
    if (name === "Present") result.present++;
    if (name === "Absent") result.absent++;
    if (name === "Half day") {
      result.present += 0.5;
      result.absent += 0.5;
    }
    if (name === "Holiday" || name === "Weekly off") result.off++;
    if (s?.extra?.choice === "Pay") result.ot += overtime(s.extra);
    if (s) result.earned += earned(s);
  }
  result.ot = Math.round(result.ot * 100) / 100;
  return result;
}

export function nextOpen(data: TimeData, date: string) {
  let month = date.slice(0, 7);
  if (!data.closed[month]) return;
  while (data.closed[month]) month = add(monthDates(month).at(-1)!, 1).slice(0, 7);
  return month;
}
export function assess(data: TimeData, list: Employee[], draft: Draft, day: string) {
  const days = { ...data.days },
    errors: string[] = [],
    warnings = new Set<string>();
  const employees = new Map(list.map((p) => [norm(p.code), p]));
  const touched = new Set<string>(),
    seen = new Set<string>(),
    months = new Map<string, { id: number; month: string }>();
  const balances = new Map<string, { id: number; type: string; date: string }>();
  const issues: Record<string, string[]> = {};
  const lines = [
    ...draft.rows.map((row, i) => ({ row, ot: false, i })),
    ...draft.extras.map((row, i) => ({ row, ot: true, i })),
  ];
  for (const { row, ot, i } of lines) {
    const line = `${ot ? "OT" : "Day"} ${i + 1}`;
    const fail = (s: string) => {
      errors.push(`${line}: ${s}`);
      (issues[line] ??= []).push(s);
    };
    const warn = (s: string) => {
      warnings.add(`${line}: ${s}`);
      (issues[line] ??= []).push(s);
    };
    const p = employees.get(norm(row.code));
    const date = row.date;
    if (!p || !active(p))
      fail(
        p?.fields["Date of Leaving"] && date > p.fields["Date of Leaving"]
          ? "After leaving"
          : "Unknown or inactive employee",
      );
    if (draft.grid && !ot && !date.startsWith(draft.grid)) fail("Date outside grid month");
    if (!date || normalDate(date) !== date || date > day) fail("Invalid or future date");
    if (!p || !date || normalDate(date) !== date) continue;
    const id = p.id,
      k = key(id, date),
      month = date.slice(0, 7);
    if (
      date < p.fields["Date of Joining"] ||
      (p.fields["Date of Leaving"] && date > p.fields["Date of Leaving"])
    )
      fail("Outside employment dates");
    if (seen.has(line.split(" ")[0] + k)) fail("Duplicate employee and date");
    seen.add(line.split(" ")[0] + k);
    if (
      (row.start && isNaN(minutes(row.start, "00:00"))) ||
      (row.end && (!row.start || !(minutes(row.start, row.end) > 0)))
    )
      fail("Check times (24-hour HH:mm)");
    const before = data.days[k];
    const s: Saved = { ...days[k], id, date };
    if ("status" in row) {
      const status = decode(data, row.status);
      if (!names(data).includes(status)) fail("Unknown status code");
      const shift = row.shift || shiftName(data, id, date);
      if (!data.shifts.some((sh) => sh.name === shift)) fail("Unknown shift");
      const approvedDay = approved(data, id, date);
      if (approvedDay && approvedDay.type !== status)
        fail("Approved leave clash. Cancel the request first.");
      if (!row.worked && holiday(date) && status !== "Holiday") warn("Public holiday clash");
      if (row.worked && !holiday(date) && !weeklyOff(data, shift, date))
        warn("Confirm this was an off day");
      if (!row.worked && weeklyOff(data, shift, date) && ["Present", "Half day"].includes(status))
        warn("Scheduled weekly off");
      if (row.start && !row.end) warn("Clock-out not yet recorded");
      if (row.worked && !["Present", "Half day"].includes(status))
        fail("Worked off day needs Present or Half day");
      s.row = { ...row, code: p.code, status, shift };
    } else {
      if (!s.row || !["Present", "Half day"].includes(s.row.status))
        fail("Overtime needs worked attendance");
      if (!row.reason.trim()) fail("Enter an overtime reason");
      if (!["Pay", pending, "Remove"].includes(row.choice)) fail("Choose Pay or Pending off");
      if (row.choice === "Remove") {
        if (!before?.extra) fail("No saved overtime to remove");
        delete s.extra;
        delete s.expiry;
      } else {
        const hours = overtime(row);
        if (!(hours > 0 && hours <= 24) || !!row.start !== !!row.end)
          fail("Enter valid overtime hours or a time range");
        if (row.start && row.hours && Math.abs(hours - minutes(row.start, row.end) / 60) > 0.02)
          fail("Hours differ from the time range");
        if (hours > 8) warn("Unusually long overtime");
        s.extra = { ...row, code: p.code };
        s.expiry =
          row.choice === pending
            ? before?.extra?.choice === pending
              ? before.expiry
              : data.expiry
                ? add(date, data.expiry)
                : undefined
            : undefined;
      }
    }
    touched.add(k);
    days[k] = s;
    months.set(key(id, month), { id, month });
    for (const type of [before?.row?.status, s.row?.status, pending]) {
      if (type && data.policies.some((t) => t.name === type))
        balances.set(`${id}:${type}:${date.slice(0, 4)}`, { id, type, date });
    }
  }
  const next = { ...data, days };
  const changes: Change[] = [];
  for (const k of touched) {
    const after = days[k],
      before = data.days[k];
    const { row, extra, date, id } = after;
    if (row?.worked && !extra)
      errors.push(`${list[id].code} ${date}: select overtime pay or pending off`);
    if (extra && (!row || !["Present", "Half day"].includes(row.status)))
      errors.push(`${list[id].code} ${date}: remove conflicting overtime`);
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    const adjust = nextOpen(data, date);
    if (adjust)
      warnings.add(
        `${date.slice(0, 7)} is closed. Queue a correction for ${adjust}; original payroll stays unchanged.`,
      );
    changes.push({ key: k, before, after, adjust });
  }
  const correction = changes.some((c) => c.before || c.adjust);
  if (correction && !draft.reason.trim()) errors.push("Enter a correction reason.");
  for (const { id, type, date } of balances.values()) {
    if (!sufficient(next, id, type, date))
      errors.push(`${list[id].code}: insufficient ${type} balance`);
  }
  if (draft.grid)
    for (const { id } of months.values()) {
      const missing = monthDates(draft.grid).filter(
        (d) =>
          d <= day &&
          (!list[id].fields["Date of Joining"] || d >= list[id].fields["Date of Joining"]) &&
          status(next, id, d) === "Not recorded",
      );
      if (missing.length)
        warnings.add(
          `${list[id].code}: missing ${missing.map((d) => d.slice(-2)).join(", ")}. Not counted as absent.`,
        );
    }
  const summary = Array.from(months.values(), ({ id, month }) => {
    const through = month === day.slice(0, 7) ? day : monthDates(month).at(-1)!;
    const impacts = data.policies.flatMap(({ name }) => {
      if (!balances.has(`${id}:${name}:${month.slice(0, 4)}`)) return [];
      const before = balance(data, id, name, through).left,
        after = balance(next, id, name, through).left;
      return before === after ? [] : [`${name}: ${before} → ${after}`];
    });
    return {
      id,
      month,
      old: totals(data, id, month, day),
      next: totals(next, id, month, day),
      impacts,
    };
  });
  return { errors, warnings: [...warnings], issues, summary, changes, days, correction };
}
export function saveDraft(
  data: TimeData,
  list: Employee[],
  draft: Draft,
  day: string,
  confirmed = false,
): TimeData {
  const review = assess(data, list, draft, day);
  if (review.errors.length) throw Error(review.errors[0]);
  if (review.warnings.length && !confirmed) throw Error("Confirm warnings first.");
  if (!review.changes.length) throw Error("No changes to save.");
  const batch: Batch = {
    changes: review.changes,
    source: draft.source,
    file: draft.file,
    reason: draft.reason,
    stamp: new Date().toISOString(),
  };
  return { ...data, days: review.days, draft: undefined, history: [batch, ...data.history] };
}
export function undoBatch(data: TimeData, index: number, confirmed = false): TimeData {
  const batch = data.history[index];
  if (!batch || batch.undone || batch.undo) throw Error("This upload cannot be undone.");
  const days = { ...data.days };
  const changes = batch.changes.map((change) => {
    if (days[change.key] !== change.after)
      throw Error("A newer change affects this upload. Undo it first.");
    const { id, date } = change.after!;
    const adjust = nextOpen(data, date);
    if (adjust && !confirmed) throw Error("Confirm next-period adjustments first.");
    const request = approved(data, id, date);
    if (request && change.before?.row && change.before.row.status !== request.type)
      throw Error("Undo conflicts with approved leave.");
    if (change.before) days[change.key] = change.before;
    else delete days[change.key];
    return { key: change.key, before: change.after, after: change.before, adjust };
  });
  for (const { before } of changes) {
    for (const { name } of data.policies)
      if (!sufficient({ ...data, days }, before!.id, name, before!.date))
        throw Error(`Undo would overdraw ${name}.`);
  }
  const entry: Batch = {
    changes,
    source: `Undo · ${batch.source}`,
    reason: "Undo saved batch",
    stamp: new Date().toISOString(),
    undo: true,
  };
  return {
    ...data,
    days,
    history: [entry, ...data.history.map((b, i) => (i === index ? { ...b, undone: true } : b))],
  };
}
