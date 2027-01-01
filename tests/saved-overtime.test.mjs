import { test } from "node:test";
import assert from "node:assert/strict";
import { elapsedOvertime, readableMinutes } from "../src/saved-overtime.ts";

test("same-day overtime uses exact minutes without inventing rates", () => {
  assert.equal(elapsedOvertime("16:30", "18:15"), 105);
  assert.equal(elapsedOvertime("00:00", "00:01"), 1);
  assert.equal(readableMinutes(105), "1h 45m");
  assert.equal(readableMinutes(120), "2h");
  assert.equal(readableMinutes(0), "0m");
});

test("rejects overnight, invalid, reversed and zero-duration intervals", () => {
  for (const [start, end] of [["22:00", "06:00"], ["18:00", "18:00"], ["12:00", "24:00"], ["08:00", "08:60"], ["8:00", "09:00"], ["", "09:00"], [undefined, "18:00"]])
    assert.equal(elapsedOvertime(start, end), null);
});
