import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../logic.js";
import { createDriveFolders } from "../storage/drive-folders.js";

const doc0 = () => ({
  profile: { name: "Keys Building" }, ute: {}, trips: [], receipts: [],
  jobs: [{ id: "j1", name: "Smith reno", address: "12 Main St, Woolloongabba" }, { id: "j2", name: "Deck/Pergola?" }],
  diary: [{ id: "d1", jobId: "j1", date: "2026-12-28", work: "Strip out", photos: ["p1", "p2"] },
    { id: "d2", jobId: "j1", date: "2026-12-27", work: "Set up", photos: ["p3"] }],
  defects: [{ id: "x1", jobId: "j1", no: 3, room: "Kitchen", what: "Chip", photos: ["p4", "p5"] }],
});

test("folder names: job + address, sanitised, finished date added", () => {
  assert.equal(L.jobFolderName({ name: "Smith reno", address: "12 Main St, Woolloongabba" }), "Smith reno - 12 Main St, Woolloongabba");
  assert.equal(L.jobFolderName({ name: "Deck/Pergola?" }), "Deck Pergola");
  assert.equal(L.jobFolderName({ name: "  ", address: "" }), "Job");
  assert.equal(L.jobFolderName({ name: "A", address: "B", finishedAt: "2026-12-28" }), "A - B (Finished 28-12-2026)");
  assert.equal(L.driveSafe("a\nb\\c:d*e\"f<g>h|i"), "a b c d e f g h i");
  assert.equal(L.driveSafe("x".repeat(200)).length, 80);
  assert.equal(L.jobXlsxName({ name: "Smith: reno" }), "Site Diary & Defects - Smith reno.xlsx");
});

test("photo names are readable and unique", () => {
  assert.deepEqual(L.jobPhotoNames(doc0(), "j1").map((p) => [p.photoId, p.name]), [
    ["p3", "2026-12-27 Diary 1.jpg"], ["p1", "2026-12-28 Diary 1.jpg"], ["p2", "2026-12-28 Diary 2.jpg"],
    ["p4", "Defect 3 - Kitchen.jpg"], ["p5", "Defect 3 - Kitchen (2).jpg"]]);
  assert.deepEqual(L.jobPhotoNames(doc0(), "j2"), []);
});

test("only changed jobs need a new copy; ute/money only when they have rows", () => {
  const doc = doc0();
  assert.deepEqual(L.changedMirrors(doc, {}), ["j1", "j2"]);
  const synced = L.mirrorFingerprints(doc);
  assert.deepEqual(L.changedMirrors(doc, synced), []);
  const edited = { ...doc, diary: [...doc.diary, { id: "d3", jobId: "j2", date: "2026-12-28", work: "Posts", photos: [] }] };
  assert.deepEqual(L.changedMirrors(edited, synced), ["j2"]);
  const finished = { ...doc, jobs: L.setFinished(doc.jobs, "j1", true, "2026-12-28") };
  assert.deepEqual(L.changedMirrors(finished, synced), ["j1"]);
  assert.deepEqual(L.changedMirrors({ ...doc, receipts: [{ date: "2026-12-01", amount: 5 }] }, synced), ["money"]);
});

// ---------------------------------------------------------------- fake Google Drive (in memory) for end-to-end checks
function fakeDrive() {
  const files = new Map();
  let n = 0;
  const calls = [];
  const add = (f) => { const id = `f${++n}`; files.set(id, { trashed: false, appProperties: {}, ...f, id }); return id; };
  const ok = (body) => ({ ok: true, json: async () => body });
  const call = async (url, opts = {}) => {
    const method = opts.method || "GET";
    const u = new URL(url);
    calls.push(`${method} ${u.pathname.replace(/.*\/files/, "")}`);
    const body = opts.headers?.["Content-Type"] === "application/json" ? JSON.parse(opts.body) : opts.body;
    if (method === "GET") {
      const q = u.searchParams.get("q");
      const parent = q.match(/'([^']+)' in parents/)[1];
      const tag = q.match(/key='([^']+)' and value='([^']+)'/);
      return ok({ files: [...files.values()].filter((f) => f.parents[0] === parent && !f.trashed
        && (!tag || f.appProperties[tag[1]] === tag[2])) });
    }
    const id = u.pathname.match(/files\/([^/]+)/)?.[1];
    if (method === "POST" && u.pathname.endsWith("/copy")) {
      return ok({ id: add({ ...files.get(id), ...body }) });
    }
    if (method === "POST") return ok({ id: add(body) });
    if (method === "PATCH" && u.pathname.startsWith("/upload")) { files.set(id, { ...files.get(id), content: body }); return ok({}); }
    if (method === "PATCH") { files.set(id, { ...files.get(id), ...body }); return ok({}); }
    throw new Error(`fake drive: unhandled ${method} ${url}`);
  };
  const root = add({ name: "Tradie Desk", parents: ["root"] });
  const store = add({ name: "Photos", parents: [root] });
  for (const p of ["p1", "p2", "p3", "p4", "p5"]) add({ name: `photo-${p}.jpg`, parents: [store], content: `img-${p}` });
  const byName = (name, parent) => [...files.values()].filter((f) => f.name === name && (!parent || f.parents[0] === parent));
  const children = (parent) => [...files.values()].filter((f) => f.parents[0] === parent).map((f) => f.name).sort();
  return { files, calls, call, root, store, byName, children };
}

function setup(drive) {
  return createDriveFolders({
    call: drive.call,
    appFolder: async () => drive.root,
    photoSourceId: async (id) => drive.byName(`photo-${id}.jpg`, drive.store)[0]?.id || null,
  });
}

const build = (doc, key) => `xlsx:${key}:${JSON.stringify(L.mirrorFingerprints(doc)[key])}`;

test("Drive copy: makes Jobs/<job> with the Excel file and named photos", async () => {
  const drive = fakeDrive();
  const doc = doc0();
  const res = await setup(drive).sync(doc, {}, build);
  assert.equal(res.ok, true);
  assert.deepEqual(res.synced, L.mirrorFingerprints(doc));
  const [jobs] = drive.byName("Jobs", drive.root);
  assert.deepEqual(drive.children(jobs.id), ["Deck Pergola", "Smith reno - 12 Main St, Woolloongabba"]);
  const [smith] = drive.byName("Smith reno - 12 Main St, Woolloongabba");
  assert.deepEqual(drive.children(smith.id), ["Photos", "Site Diary & Defects - Smith reno.xlsx"]);
  const [photos] = drive.byName("Photos", smith.id);
  assert.deepEqual(drive.children(photos.id), ["2026-12-27 Diary 1.jpg", "2026-12-28 Diary 1.jpg", "2026-12-28 Diary 2.jpg",
    "Defect 3 - Kitchen (2).jpg", "Defect 3 - Kitchen.jpg"]);
  assert.equal(drive.byName("Defect 3 - Kitchen.jpg")[0].content, "img-p4"); // copied inside Drive
  assert.match(drive.byName("Site Diary & Defects - Smith reno.xlsx")[0].content, /^xlsx:j1:/);
});

test("Drive copy: updates in place, renames on finish and reopen, never duplicates or deletes", async () => {
  const drive = fakeDrive();
  const folders = setup(drive);
  const doc = doc0();
  let { synced } = await folders.sync(doc, {}, build);
  const count = drive.files.size;
  const xlsxId = drive.byName("Site Diary & Defects - Smith reno.xlsx")[0].id;

  // nothing changed: no Drive calls at all
  drive.calls.length = 0;
  ({ synced } = await folders.sync(doc, synced, build));
  assert.deepEqual(drive.calls, []);

  // new diary entry: same file id gets the new content, no new files apart from the new photo
  const edited = { ...doc, diary: [...doc.diary, { id: "d3", jobId: "j1", date: "2026-12-29", work: "Frame", photos: [] }] };
  ({ synced } = await folders.sync(edited, synced, build));
  assert.equal(drive.files.size, count);
  assert.equal(drive.files.get(xlsxId).content, build(edited, "j1"));

  // finish: folder renamed, same folder id
  const smithId = drive.byName("Smith reno - 12 Main St, Woolloongabba")[0].id;
  const finished = { ...edited, jobs: L.setFinished(edited.jobs, "j1", true, "2026-12-28") };
  ({ synced } = await folders.sync(finished, synced, build));
  assert.equal(drive.files.get(smithId).name, "Smith reno - 12 Main St, Woolloongabba (Finished 28-12-2026)");
  assert.equal(drive.files.get(xlsxId).content, build(finished, "j1"));

  // reopen with a fresh app (empty cache, e.g. another phone): found by tag, renamed back, still no duplicates
  const reopened = { ...finished, jobs: L.setFinished(finished.jobs, "j1", false) };
  await setup(drive).sync(reopened, {}, build);
  assert.equal(drive.files.get(smithId).name, "Smith reno - 12 Main St, Woolloongabba");
  assert.equal(drive.files.size, count);
  assert.equal(drive.calls.filter((c) => c.startsWith("DELETE")).length, 0);
});

test("Drive copy: a failure is reported for retry and keeps the jobs that worked", async () => {
  const drive = fakeDrive();
  const real = drive.call;
  let fail = true;
  const folders = createDriveFolders({
    call: async (url, opts) => {
      if (fail && opts?.body && String(opts.body).includes("Deck Pergola")) throw new Error("network");
      return real(url, opts);
    },
    appFolder: async () => drive.root,
    photoSourceId: async () => null,
  });
  const doc = doc0();
  const first = await folders.sync(doc, {}, build);
  assert.equal(first.ok, false);
  assert.deepEqual(Object.keys(first.synced), ["j1"]);
  fail = false;
  const second = await folders.sync(doc, first.synced, build);
  assert.equal(second.ok, true);
  assert.deepEqual(second.synced, L.mirrorFingerprints(doc));
});

test("Drive copy: ute and money files go in the Tradie Desk folder", async () => {
  const drive = fakeDrive();
  const doc = { ...doc0(), jobs: [], trips: [{ date: "2026-12-01", odoStart: 1, odoEnd: 2 }], receipts: [{ date: "2026-12-01", amount: 5 }] };
  await setup(drive).sync(doc, {}, build);
  assert.deepEqual(drive.children(drive.root), ["Money Out.xlsx", "Photos", "Ute Logbook.xlsx"]);
});

test("the job's own house photo goes in its Drive folder as Job photo", () => {
  const doc = { ...doc0(), jobs: [{ id: "j2", name: "Deck", photos: ["h1"] }] };
  assert.deepEqual(L.jobPhotoNames(doc, "j2"), [{ photoId: "h1", name: "Job photo.jpg" }]);
});
