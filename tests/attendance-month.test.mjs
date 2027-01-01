import { test } from "node:test";
import assert from "node:assert/strict";
import { attendanceExportRows, isAttendanceMonth, monthlyTotals } from "../src/attendance-month.ts";

test("accepts only canonical months", () => {
  assert.equal(isAttendanceMonth("2024-02"), true);
  for (const input of [null, "2024-2", "2024-02-01", "2024-13", "1999-12", ["2024-02"]])
    assert.equal(isAttendanceMonth(input), false);
});

test("sums report categories without converting half days into payroll values", () => {
  const a = { code: "0007", name: "=Fixture", present: 2, half_days: 1, absent: 1, weekly_off: 0, holiday: 0, leave_days: 2 };
  const b = { ...a, code: "0008", half_days: 4, present: 1, leave_days: 0 };
  assert.deepEqual(monthlyTotals([a, b]), { present: 3, half_days: 5, absent: 2, weekly_off: 0, holiday: 0, leave_days: 2 });
  assert.deepEqual(attendanceExportRows([a]), [["0007", "=Fixture", 2, 1, 1, 0, 0, 2]]);
});
