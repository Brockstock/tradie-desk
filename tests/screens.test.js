import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../logic.js";

const doc = {
  diary: [
    { id: "d1", jobId: "a", date: "2026-12-20", photos: ["p1"] },
    { id: "d2", jobId: "a", date: "2026-12-22", photos: [] },
    { id: "d3", jobId: "b", date: "2026-12-23", photos: ["p9"] },
  ],
  defects: [
    { id: "f1", jobId: "a", status: "Open", fixBy: "2026-12-01", foundOn: "2026-12-21", photos: ["p2"] },
    { id: "f2", jobId: "a", status: "Fixed", foundOn: "2026-12-19" },
    { id: "f3", jobId: "a", status: "Signed off", foundOn: "2026-12-18" },
  ],
};

test("firstName: first word of the name, else the email's start, else blank", () => {
  assert.equal(L.firstName({ name: "Dave Example", email: "x@y.com" }), "Dave");
  assert.equal(L.firstName({ name: "", email: "mick.jones@gmail.com" }), "mick.jones");
  assert.equal(L.firstName({}), "");
  assert.equal(L.firstName(undefined), "");
});

test("jobStats counts diary days, defects by status, late, and the latest diary photo", () => {
  const s = L.jobStats(doc, "a", "2026-12-28");
  assert.deepEqual(s, { diaryDays: 2, open: 1, fixed: 1, signedOff: 1, late: 1, total: 3, lastPhoto: "p1" });
  const b = L.jobStats(doc, "b", "2026-12-28");
  assert.deepEqual([b.diaryDays, b.total, b.lastPhoto], [1, 0, "p9"]);
  assert.equal(L.jobStats({ diary: [], defects: [] }, "a").lastPhoto, null);
});

test("defect progress is signed off / total, null when there are no defects", () => {
  assert.equal(L.defectProgress({ signedOff: 1, total: 4 }), 0.25);
  assert.equal(L.defectProgress({ signedOff: 0, total: 0 }), null);
});

test("jobMatches searches name, address and client, any case; blank matches all", () => {
  const j = { name: "Ashgrove reno", address: "12 Example St, Ashgrove", client: "Sam Smith" };
  assert.equal(L.jobMatches(j, ""), true);
  assert.equal(L.jobMatches(j, "  example st "), true);
  assert.equal(L.jobMatches(j, "SMITH"), true);
  assert.equal(L.jobMatches(j, "paddington"), false);
  assert.equal(L.jobMatches({ name: "X" }, "x"), true);
});

test("recentEntries mixes a job's diary and defects, newest first, capped", () => {
  const r = L.recentEntries(doc, "a", 3);
  assert.deepEqual(r.map((e) => [e.kind, e.rec.id]), [["diary", "d2"], ["defects", "f1"], ["diary", "d1"]]);
  assert.equal(L.recentEntries(doc, "zzz").length, 0);
});
