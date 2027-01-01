import { test } from "node:test";
import assert from "node:assert/strict";
import { validShift, shiftHours, scheduleLabel, scheduleHorizon } from "../src/staff-schedule.ts";

const night = { id: "fixture", name: "Night", starts_at: "22:00", ends_at: "06:00", weekly_off: [0] };

test("shift inputs accept overnight hours but reject equal times and duplicate days", () => {
  assert.equal(validShift(" Night ", "22:00", "06:00", [0, 6]), true);
  assert.equal(validShift("Day", "09:00", "18:00", []), true);
  for (const off of [[0, 0], [7], [null], [0, 1, 2, 3, 4, 5, 6]]) assert.equal(validShift("Day", "09:00", "18:00", off), false);
  assert.equal(validShift("Day", "09:00", "09:00", []), false);
  assert.equal(validShift("Day", "24:00", "09:00", []), false);
});

test("schedule labels distinguish work, weekly off, one-day overrides and legacy records", () => {
  assert.equal(shiftHours(night), "22:00–06:00 next day IST");
  assert.equal(scheduleLabel({ source: "recurring", shift: night, off: true }), "Weekly off · Night");
  assert.equal(scheduleLabel({ source: "override", shift: night, off: false }), "Night · 22:00–06:00 next day IST · date override");
  assert.equal(scheduleLabel({ source: "override", shift: null, off: true }), "Day off · date override");
  assert.equal(scheduleLabel({ source: "legacy", shift: null, off: false }), "Legacy schedule · not managed here");
  assert.equal(scheduleLabel(null), "No saved shift");
  assert.equal(scheduleHorizon("2024-01-01"), "2025-01-01");
});
