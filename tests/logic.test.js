import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../logic.js";

test("trip km and business-use %", () => {
  assert.equal(L.tripKm({ odoStart: 1000, odoEnd: 1085 }), 85);
  assert.equal(L.tripKm({ odoStart: 1000, odoEnd: 900 }), 0);
  const trips = [{ odoStart: 1000, odoEnd: 1100 }, { odoStart: 1200, odoEnd: 1300 }];
  assert.deepEqual(L.businessUse(trips, { startOdo: 1000, endOdo: 1400 }), { bizKm: 200, totalKm: 400, pct: 0.5 });
  // logbook still running: end = latest trip reading
  assert.equal(L.businessUse(trips, { startOdo: 1000 }).pct, 200 / 300);
  assert.equal(L.businessUse(trips, {}).pct, 0);
  assert.equal(L.businessUse([{ odoStart: 0, odoEnd: 500 }], { startOdo: 0, endOdo: 100 }).pct, 1);
  const log = [
    { date: "2026-01-02", where: "Bunnings Oxley", odoStart: 100, odoEnd: 130, why: "Pick up materials" },
    { date: "2026-01-05", where: "12 Main St", odoStart: 130, odoEnd: 164, why: "Work on job" },
    { date: "2026-01-09", where: "bunnings oxley ", odoStart: 164, odoEnd: 190, why: "Pick up materials" },
    { date: "2026-01-10", where: "", odoStart: 190, odoEnd: 200, why: "" },
    { date: "2026-01-11", where: "Dump", odoStart: 200, odoEnd: null, why: "" },
  ];
  assert.deepEqual(L.pastTrips(log), [{ where: "bunnings oxley", km: 26, why: "Pick up materials" }, { where: "12 Main St", km: 34, why: "Work on job" }]);
  assert.deepEqual(L.pastTrips([]), []);
});

test("pastValues: most used first, last spelling wins, latest record attached; crewNames splits a crew line; jobSpend sums a job", () => {
  const receipts = [
    { date: "2026-01-01", supplier: "Bunnings", category: "Materials", hasGst: true, amount: 50, jobId: "a" },
    { date: "2026-01-03", supplier: "BP Oxley", category: "Fuel", hasGst: true, amount: 90 },
    { date: "2026-01-05", supplier: "bunnings", category: "Tools & equipment", hasGst: false, amount: 20.5, jobId: "a" },
    { date: "2026-01-06", supplier: "", amount: 5, jobId: "a" },
  ];
  const past = L.pastValues(receipts, "supplier");
  assert.deepEqual(past.map((p) => [p.value, p.n, p.latest.category]), [["bunnings", 2, "Tools & equipment"], ["BP Oxley", 1, "Fuel"]]);
  assert.deepEqual(L.pastValues([{ foundOn: "2026-02-01", room: "Bathroom" }, { foundOn: "2026-02-02", room: " Kitchen " }], "room").map((p) => p.value), ["Bathroom", "Kitchen"]);
  assert.deepEqual(L.crewNames("Me, Dave and Jono & Sam + Kel"), ["Me", "Dave", "Jono", "Sam", "Kel"]);
  assert.deepEqual(L.crewNames(""), []);
  assert.equal(L.jobSpend(receipts, "a"), 75.5);
  assert.equal(L.jobSpend(receipts, ""), 0);
  const back = L.rowsToReceipts(L.receiptsAoa(receipts.slice(0, 2), [{ id: "a", name: "Smith reno" }]).map((row) => row.map((c) => (c && typeof c === "object" ? c.v : c))), [{ id: "a", name: "smith reno" }]);
  assert.deepEqual(back.map((m) => m.jobId), ["a", ""]);
});

test("late defect rule: open and past fix-by date only", () => {
  const d = { status: "Open", fixBy: "2026-12-01", foundOn: "2026-11-20" };
  assert.equal(L.isLate(d, "2026-12-02"), true);
  assert.equal(L.isLate(d, "2026-12-01"), false);
  assert.equal(L.isLate({ ...d, status: "Fixed" }, "2026-12-30"), false);
  assert.equal(L.isLate({ ...d, fixBy: "" }, "2026-12-30"), false);
  assert.equal(L.daysOpen(d, "2026-11-25"), 5);
  assert.equal(L.daysOpen({ ...d, fixedOn: "2026-11-22" }, "2026-12-25"), 2);
});

test("status cycles Open -> Fixed -> Signed off -> Open and keeps fixed-on in step", () => {
  const a = { status: "Open", fixedOn: "" };
  const b = L.cycleDefect(a, "2026-12-28");
  assert.deepEqual([b.status, b.fixedOn], ["Fixed", "2026-12-28"]);
  const c = L.cycleDefect(b, "2026-12-29");
  assert.deepEqual([c.status, c.fixedOn], ["Signed off", "2026-12-28"]);
  assert.deepEqual([L.cycleDefect(c).status, L.cycleDefect(c).fixedOn], ["Open", ""]);
  assert.equal(a.status, "Open"); // not mutated
});

test("GST is amount / 11 only when the receipt has GST", () => {
  assert.equal(L.gstOf(110, true), 10);
  assert.equal(L.gstOf(99.99, true), 9.09);
  assert.equal(L.gstOf(110, false), 0);
});

test("validation: required, non-negative, odometer end >= start", () => {
  assert.deepEqual(L.validate("trips", { date: "2026-12-01", odoStart: 100, odoEnd: 150 }), {});
  assert.match(L.validate("trips", { date: "2026-12-01", odoStart: 150, odoEnd: 100 }).odoEnd, /less than the start/);
  assert.ok(L.validate("trips", {}).date);
  assert.equal(L.validate("receipts", { date: "2026-12-01", supplier: "X", amount: -5 }).amount, "Can't be less than zero");
  assert.ok(L.validate("diary", { date: "2026-12-01", weather: "Fine", work: "" }).work);
  assert.deepEqual(L.validate("diary", { date: "2026-12-01", weather: "Rain - no work", work: "" }), {});
  assert.ok(L.validate("defects", { room: " ", what: "x", foundOn: "2026-12-01" }).room);
});

test("dates round-trip through Excel serials and dd/mm/yyyy", () => {
  assert.equal(L.ymdToSerial("2026-11-02"), 46328);
  assert.equal(L.serialToYmd(46328), "2026-11-02");
  assert.equal(L.toYmd("2/11/2026"), "2026-11-02");
  assert.equal(L.toYmd(46328), "2026-11-02");
  assert.equal(L.showDate("2026-11-02"), "02/11/2026");
});

const headerOf = (aoa, kind) => aoa[L.HEADER_ROW[kind] - 1];

test("export column order and header row match the Excel packs", () => {
  assert.deepEqual(headerOf(L.diaryAoa([]), "diary"), ["Date", "Weather", "Hours lost", "Who was on site",
    "Work done today", "Client instructions / changes", "Delays / problems", "Photos", "Variation needed?"]);
  assert.deepEqual(headerOf(L.defectsAoa([]), "defects"), ["No.", "Room / area", "What's wrong", "Who fixes it",
    "Found on", "Fix by", "Status", "Fixed on", "Days open", "Late?"]);
  assert.deepEqual(headerOf(L.tripsAoa([]), "trips"),
    ["Date", "Odometer start", "Odometer end", "Where to", "Km", "Why (business reason)", "Check"]);
  assert.deepEqual(headerOf(L.receiptsAoa([]), "receipts"),
    ["Date", "Supplier", "What for", "Category", "Amount paid", "Has GST? (blank = Yes)", "GST credit", "Job"]);
  assert.equal(L.HEADER_ROW.diary, 7);
  assert.equal(L.HEADER_ROW.trips, 4);
});

test("export rows put values in the right columns, with pack formulas", () => {
  const aoa = L.receiptsAoa([{ date: "2026-12-01", supplier: "Bunnings", whatFor: "Screws", category: "Materials",
    amount: 110, hasGst: true, jobId: "j1" }, { date: "2026-11-01", supplier: "Bank", whatFor: "Fee", category: "Bank fees", amount: 30, hasGst: false }], [{ id: "j1", name: "Smith reno" }]);
  const [first, second] = aoa.slice(L.HEADER_ROW.receipts);
  assert.equal(first[1], "Bank"); // sorted by date
  assert.deepEqual([first[7], second[7]], [null, "Smith reno"]);
  assert.equal(first[5], "No");
  assert.equal(second[6].v, 10);
  assert.match(second[6].f, /E6\/11/); // second data row is Excel row 6
  const d = L.defectsAoa([{ no: 1, room: "Bathroom", what: "Grout", status: "Open", foundOn: "2026-11-20", fixBy: "2026-11-21" }], "2026-12-01");
  assert.equal(d[L.HEADER_ROW.defects][9].v, "Late");
});

test("import reads pack rows under the header and skips duplicates", () => {
  const aoa = [["Site Diary"], [], [], [], [], [], L.COLUMNS.diary,
    [46328, "Fine", 0, "Us x2", "Strip out", "", "", "IMG_1", ""],
    [46330, "Rain - no work", 8, "", "", "", "Rain", "", ""], [null, null]];
  const rows = L.rowsToDiary(aoa);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].date, "2026-11-02");
  assert.equal(rows[1].hoursLost, 8);
  assert.equal(L.mergeNew([rows[0]], rows, "diary").length, 1);
  const trips = L.rowsToTrips([[], [], [], L.COLUMNS.trips, [46328, 100, 160, "Supplier", { f: "x" }, "Pick up"]]);
  assert.deepEqual(trips[0], { date: "2026-11-02", odoStart: 100, odoEnd: 160, where: "Supplier", why: "Pick up" });
});

test("finish job: open/finished split, old jobs without finishedAt stay open", () => {
  const jobs = [{ id: "a", name: "Smith reno" }, { id: "b", name: "Acre deck", finishedAt: "2026-12-01" },
    { id: "c", name: "Bray bathroom", finishedAt: "2026-12-20" }];
  assert.deepEqual(L.openJobs(jobs).map((j) => j.id), ["a"]);
  assert.deepEqual(L.finishedJobs(jobs).map((j) => j.id), ["c", "b"]); // newest finished first
  assert.equal(L.isFinished(jobs[0]), false);
});

test("finish and reopen return new lists and keep everything else", () => {
  const jobs = [{ id: "a", name: "Smith reno", client: "Smith" }];
  const done = L.setFinished(jobs, "a", true, "2026-12-28");
  assert.deepEqual(done[0], { id: "a", name: "Smith reno", client: "Smith", finishedAt: "2026-12-28" });
  assert.equal(jobs[0].finishedAt, undefined); // original untouched
  assert.deepEqual(L.setFinished(done, "a", false)[0], jobs[0]);
});

test("next job after finishing: first other open job by name, or null", () => {
  const jobs = [{ id: "a", name: "Zed st" }, { id: "b", name: "Acre deck" }, { id: "c", name: "Bray", finishedAt: "2026-12-01" }];
  assert.equal(L.nextOpenJobId(jobs, "a"), "b");
  assert.equal(L.nextOpenJobId(jobs, "b"), "a");
  assert.equal(L.nextOpenJobId([{ id: "a", name: "Only" }], "a"), null);
});

test("saved calcs: add/remove are immutable and old docs without calcs work", () => {
  const old = { jobs: [{ id: "j" }], diary: [], defects: [] }; // a doc from before Calcs existed
  const c = { id: "c1", calcId: "paint", name: "Paint", inputs: { perimeterMm: 16000 }, summary: "8 L", savedAt: 2, jobId: "j" };
  const a = L.addCalc(old, c);
  assert.equal(old.calcs, undefined);
  assert.deepEqual(a.calcs, [c]);
  const b = L.addCalc(a, { ...c, id: "c2", savedAt: 5 });
  assert.deepEqual(L.calcsForJob(b, "j").map((x) => x.id), ["c2", "c1"]); // newest first
  assert.deepEqual(L.removeCalc(b, "c1").calcs.map((x) => x.id), ["c2"]);
  assert.equal(b.calcs.length, 2);
  assert.deepEqual(L.removeCalc(old, "x").calcs, []);
});

test("Calcs sheet rows and fingerprints", () => {
  const savedAt = new Date("2026-12-28T09:00").getTime();
  const aoa = L.calcsAoa([{ name: "Concrete slab", inputsText: "Length 6 m", summary: "2.4 m³", savedAt }]);
  assert.deepEqual(aoa, [["Date", "Calculator", "Inputs", "Result"], ["2026-12-28", "Concrete slab", "Length 6 m", "2.4 m³"]]);
  const doc = { profile: {}, jobs: [{ id: "j" }], diary: [], defects: [], trips: [], receipts: [] };
  const before = L.mirrorFingerprints(doc).j;
  assert.equal(L.mirrorFingerprints({ ...doc, calcs: [] }).j, before); // no calcs → no forced re-copy
  assert.notEqual(L.mirrorFingerprints(L.addCalc(doc, { id: "c", jobId: "j", savedAt })).j, before);
});
