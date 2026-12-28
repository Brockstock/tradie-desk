import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../logic.js";
import { CALCS } from "../calc.js";
import { calcLocked, DEMO, DEMO_CALCS, demoDoc } from "../demo.js";

test("the demo is off unless the address says ?demo, and only unlocks a few calcs", () => {
  assert.equal(DEMO, false);
  assert.equal(calcLocked("decking"), false); // the real app locks nothing
  assert.equal(calcLocked("decking", true), true);
  assert.equal(calcLocked("stairs", true), false);
  for (const id of DEMO_CALCS) assert.ok(CALCS.some((c) => c.id === id), `${id} is a real calc`);
});

test("demo sample jobs are valid records dated around today", () => {
  const doc = demoDoc("2026-12-28");
  const jobIds = doc.jobs.map((j) => j.id);
  assert.ok(jobIds.includes(doc.currentJobId));
  for (const kind of ["jobs", "diary", "defects", "trips", "receipts"]) {
    assert.ok(doc[kind].length, kind);
    for (const rec of doc[kind]) assert.deepEqual(L.validate(kind, rec), {}, `${kind} ${rec.id}`);
  }
  for (const rec of [...doc.diary, ...doc.defects]) assert.ok(jobIds.includes(rec.jobId), rec.id);
  const s = L.jobStats(doc, doc.currentJobId, "2026-12-28");
  assert.deepEqual([s.diaryDays, s.open, s.late], [3, 2, 1]);
  assert.equal(doc.diary[0].date, "2026-12-24");
  assert.equal(new Set([...doc.jobs, ...doc.diary, ...doc.defects, ...doc.trips, ...doc.receipts].map((r) => r.id)).size, 17);
});
