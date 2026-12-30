// Excel in and out, using the vendored SheetJS (global XLSX from vendor/xlsx.full.min.js).
// Files match the Excel packs' sheet names and column order, so the customer can step up or down any time.
import * as L from "./logic.js";

const WIDTHS = {
  diary: [12, 15, 9, 24, 32, 32, 28, 16, 11], defects: [6, 16, 34, 16, 12, 12, 13, 12, 10, 8],
  trips: [12, 15, 15, 32, 9, 26, 22], receipts: [12, 18, 24, 20, 14, 14, 13, 24], labels: [40, 44], calcs: [12, 24, 60, 70],
};

function book(sheets) {
  const wb = XLSX.utils.book_new();
  for (const [name, aoa, widths] of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return wb;
}

const safeName = (s) => String(s || "Job").replace(/[^\w .-]+/g, "").trim().slice(0, 40) || "Job";

// Saved calcs go on a trailing "Calcs" sheet (only when there are some); importPack never reads it.
const jobBook = (doc, job) => {
  const calcs = (doc.calcs || []).filter((c) => c.jobId === job.id);
  return book([
    ["Job", L.jobAoa(job, doc.profile), WIDTHS.labels],
    ["Diary", L.diaryAoa(doc.diary.filter((e) => e.jobId === job.id)), WIDTHS.diary],
    ["Defects", L.defectsAoa(doc.defects.filter((d) => d.jobId === job.id)), WIDTHS.defects],
    ...(calcs.length ? [["Calcs", L.calcsAoa(calcs), WIDTHS.calcs]] : []),
  ]);
};
const uteBook = (doc) => book([
  ["Your Ute", L.uteAoa(doc.ute, doc.trips), WIDTHS.labels],
  ["Trips", L.tripsAoa(doc.trips), WIDTHS.trips],
]);
const moneyBook = (doc) => book([
  ["Setup", L.setupAoa(doc.profile), WIDTHS.labels],
  ["Money Out", L.receiptsAoa(doc.receipts, doc.jobs), WIDTHS.receipts],
]);

/** Builds every export the app offers. Returns [{ file, wb, label }]. */
export function buildExports(doc) {
  const out = doc.jobs.map((job) => ({
    label: `Site Diary & Defects: ${job.name}`,
    file: `Site-Diary-Defects - ${safeName(job.name)}.xlsx`,
    wb: jobBook(doc, job),
  }));
  out.push({ label: "Ute Logbook", file: "Ute-Logbook.xlsx", wb: uteBook(doc) });
  out.push({ label: "Money Out (Bookkeeping & BAS)", file: "Bookkeeping-BAS-Helper.xlsx", wb: moneyBook(doc) });
  return out;
}

/** The .xlsx bytes for one Drive folder copy: key = a job id, "ute" or "money". */
export function mirrorBytes(doc, key) {
  const job = doc.jobs.find((j) => j.id === key);
  const wb = job ? jobBook(doc, job) : key === "ute" ? uteBook(doc) : moneyBook(doc);
  return XLSX.write(wb, { type: "array", bookType: "xlsx" });
}

export const download = ({ wb, file }) => XLSX.writeFile(wb, file);

const sheetAoa = (wb, name) => (wb.Sheets[name] ? XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "" }) : null);
const withIds = (rows, extra = {}) => rows.map((r) => ({ id: crypto.randomUUID(), ...r, ...extra }));

/**
 * Reads a pack .xlsx (Site Diary & Defects, Ute Logbook or Bookkeeping) and returns
 * { doc: new doc with the rows added, added: { diary, defects, trips, receipts } }.
 * Rows already in the app are skipped, so importing twice is safe.
 */
export async function importPack(file, doc) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const added = { diary: 0, defects: 0, trips: 0, receipts: 0 };
  let next = doc;

  const diaryAoa = sheetAoa(wb, "Diary");
  const defectsAoa = sheetAoa(wb, "Defects");
  if (diaryAoa || defectsAoa) {
    const info = L.labelValues(sheetAoa(wb, "Job") || []);
    const name = String(info["Job name"] || file.name.replace(/\.xlsx$/i, "")).trim();
    let job = next.jobs.find((j) => j.name.toLowerCase() === name.toLowerCase());
    if (!job) {
      job = { id: crypto.randomUUID(), name, client: String(info.Client || ""), address: String(info["Site address"] || ""),
        startDate: L.toYmd(info["Start date"]) };
      next = { ...next, jobs: [...next.jobs, job] };
    }
    const scope = (list) => list.filter((r) => r.jobId === job.id);
    const diary = withIds(L.mergeNew(scope(next.diary), L.rowsToDiary(diaryAoa || []), "diary"), { jobId: job.id });
    const maxNo = Math.max(0, ...scope(next.defects).map((d) => Number(d.no) || 0));
    const defects = withIds(L.mergeNew(scope(next.defects), L.rowsToDefects(defectsAoa || []), "defects"), { jobId: job.id })
      .map((d, i) => ({ ...d, no: maxNo + i + 1 })); // carry on the job's numbering, no clashes
    next = { ...next, diary: [...next.diary, ...diary], defects: [...next.defects, ...defects], currentJobId: job.id };
    added.diary = diary.length;
    added.defects = defects.length;
  }

  const tripsAoa = sheetAoa(wb, "Trips");
  if (tripsAoa) {
    const trips = withIds(L.mergeNew(next.trips, L.rowsToTrips(tripsAoa), "trips"));
    const u = L.labelValues(sheetAoa(wb, "Your Ute") || []);
    const n = (v) => (typeof v === "number" ? v : null);
    const ute = {
      vehicle: next.ute.vehicle || String(u["Vehicle (make, model, rego)"] || ""),
      startDate: next.ute.startDate || L.toYmd(u["Logbook start date"]),
      startOdo: next.ute.startOdo ?? n(u["Odometer at start"]),
      endDate: next.ute.endDate || L.toYmd(u["Logbook end date"]),
      endOdo: next.ute.endOdo ?? n(u["Odometer at end"]),
    };
    next = { ...next, trips: [...next.trips, ...trips], ute };
    added.trips = trips.length;
  }

  const moneyAoa = sheetAoa(wb, "Money Out");
  if (moneyAoa) {
    const receipts = withIds(L.mergeNew(next.receipts, L.rowsToReceipts(moneyAoa, next.jobs), "receipts"));
    next = { ...next, receipts: [...next.receipts, ...receipts] };
    added.receipts = receipts.length;
  }
  return { doc: next, added };
}
