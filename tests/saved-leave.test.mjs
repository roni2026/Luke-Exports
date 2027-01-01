import { test } from "node:test";
import assert from "node:assert/strict";
import { annualBalance, leaveId, leaveYear } from "../src/saved-leave.ts";

test("unbooked balance uses only the selected type and approved days", () => {
  const credits = [{ code: "CL", days: 2.5 }, { code: "SL", days: 10 }];
  const requests = [
    { code: "CL", days: 1, status: "Approved" },
    { code: "CL", days: 3, status: "Pending" },
    { code: "CL", days: 2, status: "Cancelled" },
    { code: "CL", days: 1, status: "Rejected" },
    { code: "SL", days: 1, status: "Approved" },
  ];
  assert.deepEqual(annualBalance({ credits, requests }, "CL"), { credited: 2.5, booked: 1, unbooked: 1.5 });
  assert.deepEqual(annualBalance({ credits, requests }, "EL"), { credited: 0, booked: 0, unbooked: 0 });
});

test("selection only accepts supported years and UUID-shaped IDs", () => {
  assert.equal(leaveYear("2030"), 2030);
  for (const input of ["1999", "2200", "24", "2030.0", ["2030"], null]) assert.equal(leaveYear(input), null);
  assert.equal(leaveId("00000000-0000-4000-8000-000000000009"), true);
  assert.equal(leaveId("LV01"), false);
});
