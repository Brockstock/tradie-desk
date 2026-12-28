import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// excel.js uses the vendored SheetJS as a browser global; load it the same way here.
const sandbox = {};
vm.runInNewContext(readFileSync(new URL("../vendor/xlsx.full.min.js", import.meta.url), "utf8"), sandbox);
globalThis.XLSX = sandbox.XLSX;
const { buildExports, importPack, mirrorBytes } = await import("../excel.js");

const doc = { profile: { name: "Brock" }, jobs: [{ id: "j", name: "Smith reno" }], ute: {}, trips: [], receipts: [],
  diary: [{ id: "d", jobId: "j", date: "2026-12-01", weather: "Fine", work: "Frame" }], defects: [],
  calcs: [{ id: "c", jobId: "j", name: "Concrete slab", inputsText: "Length 6 m", summary: "2.4 m³", savedAt: Date.now() }] };
const fileOf = (bytes) => ({ name: "x.xlsx", arrayBuffer: async () => bytes });

test("job copy keeps the pack sheets and adds Calcs last", () => {
  const wb = XLSX.read(mirrorBytes(doc, "j"), { type: "array" });
  assert.deepEqual([...wb.SheetNames], ["Job", "Diary", "Defects", "Calcs"]);
  const noCalcs = XLSX.read(mirrorBytes({ ...doc, calcs: undefined }, "j"), { type: "array" });
  assert.deepEqual([...noCalcs.SheetNames], ["Job", "Diary", "Defects"]);
  const plain = XLSX.read(mirrorBytes({ ...doc, calcs: [] }, "j"), { type: "array" });
  for (const name of ["Job", "Diary", "Defects"]) {
    assert.deepEqual(XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1 }), XLSX.utils.sheet_to_json(plain.Sheets[name], { header: 1 }));
  }
  assert.equal(buildExports(doc)[0].wb.SheetNames.at(-1), "Calcs");
});

test("import ignores the Calcs sheet", async () => {
  const empty = { ...doc, jobs: [], diary: [], calcs: [] };
  const { doc: next, added } = await importPack(fileOf(mirrorBytes(doc, "j")), empty);
  assert.equal(added.diary, 1);
  assert.deepEqual(next.calcs, []);
});
