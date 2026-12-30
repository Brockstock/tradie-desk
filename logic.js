// Pure logic: no DOM, no storage. Column names and header rows match the Excel packs
// (~/tradie-kit/build_new3.py) so data moves Excel -> app -> Excel without retyping.

export const WEATHER = ["Fine", "Hot", "Windy", "Showers", "Rain - no work"];
export const STATUSES = ["Open", "Fixed", "Signed off"];
export const CATS = ["Materials", "Subcontractors", "Fuel", "Vehicle", "Tools & equipment", "Insurance",
  "Phone & internet", "Accountant & fees", "Advertising", "Workwear & PPE", "Licences & training", "Bank fees", "Other"];

export const COLUMNS = {
  diary: ["Date", "Weather", "Hours lost", "Who was on site", "Work done today",
    "Client instructions / changes", "Delays / problems", "Photos", "Variation needed?"],
  defects: ["No.", "Room / area", "What's wrong", "Who fixes it", "Found on", "Fix by",
    "Status", "Fixed on", "Days open", "Late?"],
  trips: ["Date", "Odometer start", "Odometer end", "Where to", "Km", "Why (business reason)", "Check"],
  receipts: ["Date", "Supplier", "What for", "Category", "Amount paid", "Has GST? (blank = Yes)", "GST credit", "Job"],
};
// 1-based Excel row of each table's header, same as the packs.
export const HEADER_ROW = { diary: 7, defects: 7, trips: 4, receipts: 4 };
export const SHEET = { diary: "Diary", defects: "Defects", trips: "Trips", receipts: "Money Out" };

const DATE_FMT = "dd/mm/yyyy";
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const DAY_MS = 86400000;

// ---------------------------------------------------------------- dates
export const today = () => new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
export const isYmd = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function ymdToSerial(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  return (Date.UTC(y, m - 1, d) - EXCEL_EPOCH) / DAY_MS;
}

export function serialToYmd(serial) {
  return new Date(EXCEL_EPOCH + Math.round(serial) * DAY_MS).toISOString().slice(0, 10);
}

/** Accepts an Excel serial, a JS Date, "YYYY-MM-DD" or "dd/mm/yyyy"; returns "YYYY-MM-DD" or "". */
export function toYmd(v) {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number" && v > 0) return serialToYmd(v);
  if (v instanceof Date && !isNaN(v)) return v.toLocaleDateString("en-CA");
  const s = String(v).trim();
  if (isYmd(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return "";
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

export const showDate = (ymd) => (isYmd(ymd) ? ymd.split("-").reverse().join("/") : "");
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Date as people say it, for the screens only: "24 Dec", "Thu 24 Dec", "8 Jan 2027". The year shows when it isn't this year, or when asked. */
export function niceDate(ymd, { weekday = false, year = "auto" } = {}, now = today()) {
  if (!isYmd(ymd)) return "";
  const [y, m, d] = ymd.split("-").map(Number);
  if (!MONTH_NAMES[m - 1]) return "";
  const day = weekday ? `${DAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ` : "";
  const withYear = year === true || (year === "auto" && y !== Number(now.slice(0, 4)));
  return `${day}${d} ${MONTH_NAMES[m - 1]}${withYear ? ` ${y}` : ""}`;
}
/** Splits a calc's answer into the key figure (the start of the first line, shown big) and the rest (shown as rows). */
export function resultParts(lines = []) {
  const [head = "", ...more] = lines;
  const [key, ...tail] = String(head).split(/ · | — /);
  return { key, rest: [...tail, ...more] };
}
const daysBetween = (a, b) => (ymdToSerial(b) - ymdToSerial(a));

// ---------------------------------------------------------------- rules
export const round2 = (n) => Math.round(n * 100) / 100;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

export const tripKm = (t) => (isNum(t.odoStart) && isNum(t.odoEnd) ? Math.max(0, t.odoEnd - t.odoStart) : 0);

/** Business-use % like the pack: business km / (logbook end odo - start odo), capped at 100%. */
export function businessUse(trips, ute = {}) {
  const bizKm = trips.reduce((sum, t) => sum + tripKm(t), 0);
  const lastOdo = Math.max(0, ...trips.map((t) => (isNum(t.odoEnd) ? t.odoEnd : 0)));
  const endOdo = isNum(ute.endOdo) ? ute.endOdo : lastOdo; // logbook still running: use latest reading
  const totalKm = isNum(ute.startOdo) ? Math.max(0, endOdo - ute.startOdo) : 0;
  const pct = totalKm > 0 ? Math.min(1, bizKm / totalKm) : 0;
  return { bizKm, totalKm, pct };
}

/** Places driven to before, newest first, each with the km and reason of its latest trip: one tap repeats a trip. */
export function pastTrips(trips, max = 6) {
  const seen = new Set();
  return [...trips].sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .filter((t) => t.where && tripKm(t) > 0 && !seen.has(t.where.trim().toLowerCase()) && seen.add(t.where.trim().toLowerCase()))
    .slice(0, max).map((t) => ({ where: t.where.trim(), km: tripKm(t), why: t.why || "" }));
}

/** Values typed before for one field, most used first (spelling as last typed), with that latest record. */
export function pastValues(list, key, max = 6) {
  const when = (r) => String(r.date || r.foundOn || "");
  const by = new Map();
  for (const r of [...list].sort((a, b) => when(a).localeCompare(when(b)))) {
    const value = String(r[key] || "").trim();
    if (!value) continue;
    const n = (by.get(value.toLowerCase())?.n || 0) + 1;
    by.set(value.toLowerCase(), { value, n, latest: r });
  }
  return [...by.values()].sort((a, b) => b.n - a.n).slice(0, max);
}

/** Names in a "who was on site" line: "Me, Dave and Jono" -> ["Me", "Dave", "Jono"]. */
export const crewNames = (who) => String(who || "").split(/\s*(?:,|&|\+|\band\b)\s*/i).map((s) => s.trim()).filter(Boolean);

export const jobSpend = (receipts, jobId) =>
  receipts.filter((m) => jobId && m.jobId === jobId).reduce((s, m) => s + (typeof m.amount === "number" ? m.amount : 0), 0);

export const gstOf = (amount, hasGst) => (hasGst && isNum(amount) ? round2(amount / 11) : 0);

export const isLate = (d, now = today()) => d.status === "Open" && isYmd(d.fixBy) && now > d.fixBy;

export function daysOpen(d, now = today()) {
  if (!isYmd(d.foundOn)) return "";
  return daysBetween(d.foundOn, isYmd(d.fixedOn) ? d.fixedOn : now);
}

export const nextStatus = (s) => STATUSES[(STATUSES.indexOf(s) + 1) % STATUSES.length];

/** Returns a new defect with the next status; fills/clears "fixed on" to match. */
export function cycleDefect(d, now = today()) {
  const status = nextStatus(d.status);
  const fixedOn = status === "Open" ? "" : d.fixedOn || now;
  return { ...d, status, fixedOn };
}

// ---------------------------------------------------------------- validation
const REQUIRED = {
  jobs: { name: "Give the job a name" },
  diary: { date: "Pick the date" },
  defects: { room: "Which room or area?", what: "What's wrong?", foundOn: "When was it found?" },
  trips: { date: "Pick the date", odoStart: "Odometer at the start", odoEnd: "Odometer at the end" },
  receipts: { date: "Pick the date", supplier: "Who was it from?", amount: "How much was it?" },
  ute: {},
};
const NUMBERS = { diary: ["hoursLost"], trips: ["odoStart", "odoEnd"], receipts: ["amount"], ute: ["startOdo", "endOdo"] };

/** Returns { field: friendly message } — empty object means OK. */
export function validate(kind, rec) {
  const errs = {};
  for (const [k, msg] of Object.entries(REQUIRED[kind] || {})) {
    const v = rec[k];
    if (v === undefined || v === null || (typeof v === "string" && !v.trim())) errs[k] = msg;
  }
  for (const k of NUMBERS[kind] || []) {
    if (errs[k] || rec[k] === undefined || rec[k] === null || rec[k] === "") continue;
    if (!isNum(rec[k])) errs[k] = "Numbers only";
    else if (rec[k] < 0) errs[k] = "Can't be less than zero";
  }
  if (kind === "diary" && !errs.hoursLost && rec.hoursLost > 24) errs.hoursLost = "There are only 24 hours in a day";
  if (kind === "diary" && rec.weather !== "Rain - no work" && !String(rec.work || "").trim()) errs.work = "What got done today?";
  if (kind === "trips" && !errs.odoStart && !errs.odoEnd && rec.odoEnd < rec.odoStart) {
    errs.odoEnd = "End reading is less than the start. Check the numbers.";
  }
  if (kind === "ute" && isNum(rec.startOdo) && isNum(rec.endOdo) && rec.endOdo < rec.startOdo) {
    errs.endOdo = "End reading is less than the start. Check the numbers.";
  }
  return errs;
}

// ---------------------------------------------------------------- export (array-of-arrays for SheetJS)
const dateCell = (ymd) => (isYmd(ymd) ? { t: "n", v: ymdToSerial(ymd), z: DATE_FMT } : null);
const num = (v) => (isNum(v) ? v : null);
const str = (v) => (v === undefined || v === null || v === "" ? null : String(v));
const fx = (f, v) => ({ t: typeof v === "number" ? "n" : "s", v, f });

/** Pads with empty rows so the header lands on the pack's header row. */
function table(titleText, sub, kind, rows) {
  const top = [[titleText], [sub]];
  while (top.length < HEADER_ROW[kind] - 1) top.push([]);
  return [...top, COLUMNS[kind], ...rows];
}

export const photoNames = (ids = []) => ids.map((id) => `photo-${id}.jpg`);

export function diaryAoa(entries) {
  const rows = [...entries].sort((a, b) => a.date.localeCompare(b.date)).map((e) => [
    dateCell(e.date), str(e.weather), num(e.hoursLost), str(e.who), str(e.work), str(e.instructions),
    str(e.delays), str([e.photoNote, ...photoNames(e.photos)].filter(Boolean).join(", ")), e.variation ? "Yes" : null,
  ]);
  return table("Site Diary", "One line per day.", "diary", rows);
}

export function defectsAoa(defects, now = today()) {
  const first = HEADER_ROW.defects + 1;
  const rows = [...defects].sort((a, b) => a.no - b.no).map((d, i) => {
    const r = first + i;
    return [d.no, str(d.room), str(d.what), str(d.who), dateCell(d.foundOn), dateCell(d.fixBy), str(d.status),
      dateCell(d.fixedOn),
      fx(`IF(E${r}="","",IF(ISNUMBER(H${r}),H${r},TODAY())-E${r})`, daysOpen(d, now)),
      fx(`IF(OR(F${r}="",G${r}<>"Open"),"",IF(TODAY()>F${r},"Late",""))`, isLate(d, now) ? "Late" : "")];
  });
  return table("Defects List", "Everything to fix before handover.", "defects", rows);
}

export function jobAoa(job, profile = {}) {
  return [["Job"], ["Fill in once."], [], ["Job name", str(job.name)], ["Client", str(job.client)],
    ["Site address", str(job.address)], ["Builder / contractor", str(profile.name)],
    ["Start date", dateCell(job.startDate)]];
}

export function tripsAoa(trips) {
  const first = HEADER_ROW.trips + 1;
  const rows = [...trips].sort((a, b) => a.date.localeCompare(b.date) || a.odoStart - b.odoStart).map((t, i) => {
    const r = first + i;
    return [dateCell(t.date), num(t.odoStart), num(t.odoEnd), str(t.where),
      fx(`IF(AND(ISNUMBER(B${r}),ISNUMBER(C${r})),MAX(0,C${r}-B${r}),"")`, tripKm(t)), str(t.why), null];
  });
  return table("Trips", "Business trips only. One line per trip.", "trips", rows);
}

export function uteAoa(ute = {}, trips = []) {
  const { bizKm, totalKm, pct } = businessUse(trips, ute);
  return [["Your Ute"], ["Fill in the yellow cells."], [],
    ["Vehicle (make, model, rego)", str(ute.vehicle)],
    ["Logbook start date", dateCell(ute.startDate)],
    ["Odometer at start", num(ute.startOdo)],
    ["Logbook end date", dateCell(ute.endDate)],
    ["Odometer at end", num(ute.endOdo)],
    ["Total km in logbook period", fx("MAX(0,B8-B6)", totalKm)],
    ["Business km (from Trips)", fx(`SUM(Trips!E${HEADER_ROW.trips + 1}:E${HEADER_ROW.trips + 400})`, bizKm)],
    ["Weeks covered", fx('IF(OR(B5="",B7=""),0,ROUND((B7-B5+1)/7,1))', 0)],
    ["BUSINESS-USE %", { ...fx("IFERROR(MIN(1,B10/B9),0)", pct), z: "0.0%" }]];
}

export function receiptsAoa(receipts, jobs = []) {
  const first = HEADER_ROW.receipts + 1;
  const jobName = (id) => jobs.find((j) => j.id === id)?.name || "";
  const rows = [...receipts].sort((a, b) => a.date.localeCompare(b.date)).map((m, i) => {
    const r = first + i;
    return [dateCell(m.date), str(m.supplier), str(m.whatFor), str(m.category), num(m.amount),
      m.hasGst ? null : "No",
      fx(`IF(E${r}="","",IF(AND(Setup!$B$6="Yes",F${r}<>"No"),ROUND(E${r}/11,2),0))`, gstOf(m.amount, m.hasGst)),
      str(jobName(m.jobId))];
  });
  return table("Money Out", "Receipts and bills, amounts incl. GST. Keep the receipt.", "receipts", rows);
}

export function setupAoa(profile = {}) {
  // shortcut: GST registered defaults to Yes; ask once in-app when the BAS screen is built (v2).
  return [["Setup"], ["Fill in once."], [], ["Business name", str(profile.name)],
    ["Financial year starts", dateCell(`${fyStartYear()}-07-01`)], ["GST registered? (Yes / No)", "Yes"],
    ["Put aside for income tax (% of profit)", { t: "n", v: 0.25, z: "0%" }]];
}

const fyStartYear = (ymd = today()) => Number(ymd.slice(0, 4)) - (Number(ymd.slice(5, 7)) < 7 ? 1 : 0);

// ---------------------------------------------------------------- import (rows from sheet_to_json header:1)
/** Finds the pack's header row (by its first column name) and returns the data rows under it. */
export function dataRows(aoa, kind) {
  const h = aoa.findIndex((row) => row && String(row[0] ?? "").trim() === COLUMNS[kind][0]);
  if (h < 0) return [];
  return aoa.slice(h + 1).filter((row) => row && row.some((c) => c !== null && c !== undefined && c !== ""));
}

const text = (v) => (v === null || v === undefined ? "" : String(v).trim());
const numOrNull = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));

export function rowsToDiary(aoa) {
  return dataRows(aoa, "diary").map((r) => ({
    date: toYmd(r[0]), weather: WEATHER.includes(text(r[1])) ? text(r[1]) : "Fine", hoursLost: numOrNull(r[2]) ?? 0,
    who: text(r[3]), work: text(r[4]), instructions: text(r[5]), delays: text(r[6]), photoNote: text(r[7]),
    variation: text(r[8]).toLowerCase() === "yes", photos: [],
  })).filter((e) => e.date);
}

export function rowsToDefects(aoa) {
  return dataRows(aoa, "defects").map((r, i) => ({
    no: numOrNull(r[0]) ?? i + 1, room: text(r[1]), what: text(r[2]), who: text(r[3]), foundOn: toYmd(r[4]),
    fixBy: toYmd(r[5]), status: STATUSES.includes(text(r[6])) ? text(r[6]) : "Open", fixedOn: toYmd(r[7]), photos: [],
  })).filter((d) => d.what);
}

export function rowsToTrips(aoa) {
  return dataRows(aoa, "trips").map((r) => ({
    date: toYmd(r[0]), odoStart: numOrNull(r[1]), odoEnd: numOrNull(r[2]), where: text(r[3]), why: text(r[5]),
  })).filter((t) => t.date && t.odoStart !== null && t.odoEnd !== null);
}

export function rowsToReceipts(aoa, jobs = []) {
  const jobId = (name) => jobs.find((j) => j.name.trim().toLowerCase() === name.trim().toLowerCase())?.id || "";
  return dataRows(aoa, "receipts").map((r) => ({
    date: toYmd(r[0]), supplier: text(r[1]), whatFor: text(r[2]),
    category: CATS.includes(text(r[3])) ? text(r[3]) : "Other", amount: numOrNull(r[4]),
    hasGst: text(r[5]).toLowerCase() !== "no", photos: [], jobId: jobId(text(r[7])),
  })).filter((m) => m.date && m.amount !== null);
}

/** Reads label/value pairs (column A label, column B value) from a Job / Your Ute / Setup sheet. */
export function labelValues(aoa) {
  return Object.fromEntries(aoa.filter((r) => r && r[0]).map((r) => [text(r[0]), r[1]]));
}

/** Key used to skip rows already in the app, so importing the same file twice adds nothing. */
export const dedupeKey = {
  diary: (e) => `${e.date}|${e.work}`,
  defects: (d) => `${d.room}|${d.what}`,
  trips: (t) => `${t.date}|${t.odoStart}|${t.odoEnd}`,
  receipts: (m) => `${m.date}|${m.supplier}|${m.amount}`,
};

export function mergeNew(existing, incoming, kind) {
  const seen = new Set(existing.map(dedupeKey[kind]));
  return incoming.filter((r) => !seen.has(dedupeKey[kind](r)));
}

// ---------------------------------------------------------------- finished jobs (no finishedAt = open, so old data stays open)
export const isFinished = (job) => Boolean(job?.finishedAt);
export const openJobs = (jobs) => jobs.filter((j) => !isFinished(j));
export const finishedJobs = (jobs) => jobs.filter(isFinished).sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));

/** Returns a new jobs list with that job marked finished (finishedAt = YYYY-MM-DD) or reopened (finishedAt removed). */
export function setFinished(jobs, id, finished, now = today()) {
  return jobs.map((j) => {
    if (j.id !== id) return j;
    const { finishedAt, ...rest } = j;
    return finished ? { ...rest, finishedAt: now } : rest;
  });
}

/** After finishing a job: the job to switch to (first open job by name) or null when none are left. */
export function nextOpenJobId(jobs, finishedId) {
  const open = openJobs(jobs).filter((j) => j.id !== finishedId).sort((a, b) => a.name.localeCompare(b.name));
  return open[0]?.id ?? null;
}

// ---------------------------------------------------------------- Drive job folders (a readable copy; the data file stays the source of truth)
/** Makes text safe for a Drive file/folder name: no slashes or odd characters, one line, not too long. */
export const driveSafe = (s, max = 80) =>
  String(s ?? "").replace(/[\u0000-\u001f\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max).trim();

const dmy = (ymd) => (isYmd(ymd) ? ymd.split("-").reverse().join("-") : "");

/** "Smith reno - 12 Main St" or "Smith reno - 12 Main St (Finished 28-12-2026)". */
export function jobFolderName(job) {
  const base = [driveSafe(job.name) || "Job", driveSafe(job.address)].filter(Boolean).join(" - ");
  return isFinished(job) ? `${base} (Finished ${dmy(job.finishedAt)})` : base;
}

export const jobXlsxName = (job) => `Site Diary & Defects - ${driveSafe(job.name) || "Job"}.xlsx`;

/** Readable names for a job's photos: "2026-12-28 Diary 1.jpg", "Defect 3 - Kitchen.jpg". Returns [{ photoId, name }]. */
export function jobPhotoNames(doc, jobId) {
  const out = [];
  const used = new Set();
  const add = (photoId, stem) => {
    let name = `${stem}.jpg`;
    for (let n = 2; used.has(name); n++) name = `${stem} (${n}).jpg`;
    used.add(name);
    out.push({ photoId, name });
  };
  (doc.jobs?.find((j) => j.id === jobId)?.photos || []).forEach((id) => add(id, "Job photo"));
  const perDay = {};
  [...doc.diary].filter((e) => e.jobId === jobId).sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach((e) => (e.photos || []).forEach((id) => {
      perDay[e.date] = (perDay[e.date] || 0) + 1;
      add(id, `${driveSafe(e.date) || "Undated"} Diary ${perDay[e.date]}`);
    }));
  [...doc.defects].filter((d) => d.jobId === jobId).sort((a, b) => (a.no || 0) - (b.no || 0))
    .forEach((d) => (d.photos || []).forEach((id) => add(id, ["Defect " + (d.no ?? ""), driveSafe(d.room, 40)].filter(Boolean).join(" - ").trim())));
  return out;
}

// Small string hash (FNV-1a) so we remember what was last copied without storing whole copies.
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

/** One fingerprint per Drive copy: each job id, plus "ute" and "money" when they have rows. */
export function mirrorFingerprints(doc) {
  const name = doc.profile?.name || "";
  const out = {};
  for (const job of doc.jobs) {
    const calcs = (doc.calcs || []).filter((c) => c.jobId === job.id);
    // calcs only join the hash when there are some, so older jobs don't all re-copy after this update
    out[job.id] = hash(JSON.stringify([job, name, doc.diary.filter((e) => e.jobId === job.id),
      doc.defects.filter((d) => d.jobId === job.id), ...(calcs.length ? [calcs] : [])]));
  }
  if (doc.trips.length) out.ute = hash(JSON.stringify([doc.ute, doc.trips]));
  if (doc.receipts.length) out.money = hash(JSON.stringify([name, doc.receipts]));
  return out;
}

/** Which copies changed since they were last written to Drive. synced = { key: fingerprint }. */
export const changedMirrors = (doc, synced = {}) =>
  Object.entries(mirrorFingerprints(doc)).filter(([k, h]) => synced[k] !== h).map(([k]) => k);

// ---------------------------------------------------------------- saved calcs (doc.calcs)
/** Adds a saved calc to the doc (new doc, nothing mutated). Older docs without calcs work. */
export const addCalc = (doc, saved) => ({ ...doc, calcs: [...(doc.calcs || []), saved] });
export const removeCalc = (doc, id) => ({ ...doc, calcs: (doc.calcs || []).filter((c) => c.id !== id) });
export const calcsForJob = (doc, jobId) =>
  (doc.calcs || []).filter((c) => c.jobId === jobId).sort((a, b) => b.savedAt - a.savedAt);

/** "Calcs" sheet for the job's Excel copy: date, calculator, inputs, result. Oldest first. */
export function calcsAoa(calcs) {
  const rows = [...calcs].sort((a, b) => a.savedAt - b.savedAt)
    .map((c) => [new Date(c.savedAt).toLocaleDateString("en-CA"), c.name, c.inputsText || "", c.summary || ""]);
  return [["Date", "Calculator", "Inputs", "Result"], ...rows];
}

// ---------------------------------------------------------------- home / jobs screen figures (pure, for the cards)
/** "Dave" from "Dave Example"; falls back to the start of the email; "" when neither. */
export const firstName = (profile) =>
  String(profile?.name || "").trim().split(/\s+/)[0] || String(profile?.email || "").split("@")[0] || "";

/** Card figures for one job. Late uses the same rule as the Defects list. lastPhoto = newest diary photo id or null. */
export function jobStats(doc, jobId, now = today()) {
  const diary = doc.diary.filter((e) => e.jobId === jobId);
  const defects = doc.defects.filter((d) => d.jobId === jobId);
  const n = (s) => defects.filter((d) => d.status === s).length;
  const withPhoto = diary.filter((e) => e.photos?.length).sort((a, b) => b.date.localeCompare(a.date))[0];
  return { diaryDays: new Set(diary.map((e) => e.date)).size, open: n("Open"), fixed: n("Fixed"), signedOff: n("Signed off"),
    late: defects.filter((d) => isLate(d, now)).length, total: defects.length, lastPhoto: withPhoto ? withPhoto.photos[0] : null };
}

/** Share of defects signed off (0–1), or null when the job has none (so no bar is drawn). */
export const defectProgress = (s) => (s.total ? s.signedOff / s.total : null);

/** Job search: name, address or client contains the words typed (any case). */
export function jobMatches(job, query) {
  const q = String(query ?? "").trim().toLowerCase();
  return !q || [job.name, job.address, job.client].some((v) => String(v ?? "").toLowerCase().includes(q));
}

/** A job's latest diary days and defects together, newest first: [{ kind, rec, date }]. */
export function recentEntries(doc, jobId, max = 4) {
  const rows = [
    ...doc.diary.filter((e) => e.jobId === jobId).map((rec) => ({ kind: "diary", rec, date: rec.date || "" })),
    ...doc.defects.filter((d) => d.jobId === jobId).map((rec) => ({ kind: "defects", rec, date: rec.foundOn || "" })),
  ];
  return rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, max);
}
