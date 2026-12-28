// Tradie Desk — the screens. Plain JS, hash routes, one data "doc" saved through storage/index.js.
import * as L from "./logic.js";
import { available, chosenKind, forget, openStorage } from "./storage/index.js";
import { buildExports, download, importPack } from "./excel.js";
import { checkCode, isLicensed, withLicence } from "./licence.js";
import { CALCS, findCalc, inputsText, runCalc, summaryText } from "./calc.js";
import { icon } from "./icons.js";

const EMPTY = { v: 1, savedAt: 0, profile: { name: "", email: "" }, currentJobId: null,
  jobs: [], diary: [], defects: [], trips: [], receipts: [], calcs: [], ute: {} };

const AREAS = {
  diary: { title: "Site Diary", one: "Diary entry", short: "Diary", perJob: true },
  defects: { title: "Defects", one: "Defect", short: "Defects", perJob: true },
  trips: { title: "Ute Trips", one: "Trip", short: "Trips" },
  receipts: { title: "Receipts", one: "Receipt", short: "Receipts" },
  jobs: { title: "Jobs", one: "Job" },
  ute: { title: "Your Ute", one: "Your Ute" },
};

const app = document.getElementById("app");
let store = null;
let doc = EMPTY;
let draft = null;        // { route, kind, rec, dirty } while a form is open
let navigated = false;
const photoUrls = new Map();

// ---------------------------------------------------------------- helpers
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const money = (n) => (typeof n === "number" ? n.toLocaleString("en-AU", { style: "currency", currency: "AUD" }) : "");
const dayName = (ymd) => (L.isYmd(ymd) ? new Date(`${ymd}T12:00`).toLocaleDateString("en-AU", { weekday: "short" }) : "");
const currentJob = () => doc.jobs.find((j) => j.id === doc.currentJobId) || null;
const forJob = (kind) => doc[kind].filter((r) => r.jobId === doc.currentJobId);
const last = (list, key = "date") => [...list].sort((a, b) => String(b[key]).localeCompare(String(a[key])))[0];
const uniq = (vals) => [...new Set(vals.filter(Boolean))].slice(0, 30);

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3000);
}

function go(hash) { location.hash = hash; }
function goBack(fallback = "#/") {
  draft = null;
  if (navigated) history.back();
  else location.replace(fallback);
}

async function commit(next, msg) {
  const saved = { ...next, savedAt: Date.now() };
  try {
    await store.save(saved);
    doc = saved;
    if (msg) toast(msg);
    return true;
  } catch (err) {
    console.error("Save failed", err);
    alert("Couldn't save that. Your phone may be out of space. Nothing was changed.");
    return false;
  }
}

function bar(title, { back, sub, right = "" } = {}) {
  return `<header class="bar">
    ${back ? `<button class="icon-btn" data-action="back" data-to="${esc(back)}" aria-label="Back">${icon("back", 26)}</button>` : ""}
    <h1>${esc(title)}${sub ? `<span class="sub">${esc(sub)}</span>` : ""}</h1>${right}</header>`;
}

/** Bottom tab bar. The raised + adds whatever the screen is about (a defect on Defects, a job on Jobs), else opens the Add menu. */
function tabbar(active, addKind) {
  const tab = (key, href, label) => `<a class="tab ${active === key ? "on" : ""}" href="${href}"${active === key ? ` aria-current="page"` : ""}>${icon(key)}<span>${label}</span></a>`;
  const add = addKind
    ? `<button class="tab-add" data-action="new" data-kind="${esc(addKind)}" aria-label="Add ${esc(AREAS[addKind].one)}">${icon("plus", 30)}</button>`
    : `<a class="tab-add" href="#/add" aria-label="Add">${icon("plus", 30)}</a>`;
  return `<nav class="tabbar" aria-label="Main">${tab("home", "#/", "Home")}${tab("jobs", "#/jobs", "Jobs")}
    <span class="tab-mid">${add}</span>${tab("calcs", "#/calcs", "Calcs")}${tab("menu", "#/menu", "More")}</nav>`;
}

/** Small square photo for a list row, or the area's icon when there's no photo. showPhotos() fills the img. */
const thumb = (kind, photos) => (photos?.length
  ? `<span class="thumb"><img data-photo="${esc(photos[0])}" alt=""></span>`
  : `<span class="thumb none">${icon(kind)}</span>`);

// ---------------------------------------------------------------- screens
function welcome(title, line, body) {
  return `<section class="welcome">
    <div class="welcome-top"><img class="logo" src="icons/icon-192.png" alt=""><h1>${title}</h1><p>${line}</p></div>
    <div class="welcome-card">${body}</div></section>`;
}

function signInScreen(message = "") {
  const a = available();
  const any = a.google || a.microsoft;
  return welcome("Tradie Desk", "Diary, defects, ute trips and receipts.<br>Saved in your own Google or Microsoft account.", `
    ${a.google ? `<button class="btn primary" data-action="signin" data-kind="google">Sign in with Google (Gmail)</button>` : ""}
    ${a.microsoft ? `<button class="btn primary" data-action="signin" data-kind="microsoft">Sign in with Microsoft (Outlook)</button>` : ""}
    ${any ? "" : `<button class="btn gold" data-action="signin" data-kind="local">Try it now: Demo mode</button>
      <p class="note">Demo mode saves on this phone only. Google and Microsoft sign-in switch on once Tradie Desk is set up.</p>`}
    ${message ? `<p class="err">${esc(message)}</p>` : ""}
    <p class="note">${icon("shield", 16)} We hold none of your data. <a href="privacy.html">Privacy</a></p>`);
}

function licenceScreen(message = "") {
  return welcome("One last step", "Type the licence code from your Tradie Desk download.<br>You only do this once. It's saved in your account.", `
    <label class="label-sm" for="licence-code">${icon("key", 18)} Licence code</label>
    <input id="licence-code" class="code-input" autocomplete="off" autocapitalize="characters" spellcheck="false"
      placeholder="TD-XXXX-XXXX-XXXX">
    <button class="btn primary" data-action="licence">Unlock Tradie Desk</button>
    ${message ? `<p class="err">${esc(message)}</p>` : ""}
    <p class="note">No code yet? <a href="https://f50b1q-kg.myshopify.com/collections/all">Get Tradie Desk</a> · <a href="privacy.html">Privacy</a></p>`);
}

async function unlock() {
  const channel = await checkCode(document.getElementById("licence-code")?.value);
  if (!channel) { app.innerHTML = licenceScreen("That code didn't match. Check it against your download and try again."); return; }
  if (await commit(withLicence(doc, channel, L.today()))) { toast("Unlocked. Welcome to Tradie Desk."); render(); }
}

function jobCard(job) {
  if (!job) {
    return `<section class="card job-card empty-job"><p>${doc.jobs.length ? "Pick the job you're on today." : "Add your first job to start a diary and defects list."}</p>
      <a class="btn primary" href="${doc.jobs.length ? "#/jobs" : "#/edit/jobs/new"}">${doc.jobs.length ? "Pick a job" : "Add a job"}</a></section>`;
  }
  const s = L.jobStats(doc, job.id);
  const done = L.isFinished(job);
  return `<section class="card job-card">
    <a class="job-head" href="#/jobs">
      <span class="job-txt"><small>Current job</small><b>${esc(job.name)}</b>
        ${job.address ? `<span class="addr">${icon("pin", 16)}${esc(job.address)}</span>` : ""}</span>
      ${s.lastPhoto ? `<span class="thumb big"><img data-photo="${esc(s.lastPhoto)}" alt="Latest diary photo"></span>` : ""}
    </a>
    <div class="job-meta"><span class="chip ${done ? "grey" : "teal"}">${done ? `Finished ${L.showDate(job.finishedAt)}` : "Open"}</span>
      <a class="link-sm" href="#/jobs">Change job ${icon("chevron", 16)}</a></div>
    <div class="stats">
      <a href="#/list/diary"><b>${s.diaryDays}</b><span>Diary days</span></a>
      <a href="#/list/defects"><b>${s.open}</b><span>Open defects</span></a>
      <a href="#/list/defects" class="${s.late ? "warn" : ""}"><b>${s.late}</b><span>Late</span></a>
    </div>
    ${done ? `<button class="btn quiet" data-action="reopen-job" data-id="${esc(job.id)}">${icon("reopen", 20)} Reopen job</button>`
      : `<button class="btn finish" data-action="finish-job" data-id="${esc(job.id)}">${icon("check", 20)} Finish job</button>`}
  </section>`;
}

function recentRow({ kind, rec }) {
  const title = kind === "diary" ? `${dayName(rec.date)} ${L.showDate(rec.date)} · ${esc(rec.weather)}` : `#${esc(rec.no)} ${esc(rec.room)}: ${esc(rec.what)}`;
  const sub = kind === "diary" ? esc(rec.work || rec.delays || "No work") : `${esc(rec.status)}${rec.fixBy ? ` · fix by ${L.showDate(rec.fixBy)}` : ""}`;
  const late = kind === "defects" && L.isLate(rec);
  return `<li><a class="item" href="#/edit/${kind}/${esc(rec.id)}">${thumb(kind, rec.photos)}
    <span class="txt"><span class="t">${title}</span><span class="s">${late ? `<span class="tag late">${icon("clock", 13)} Late</span> ` : ""}${sub}</span></span>
    ${icon("chevron", 20)}</a></li>`;
}

function homeScreen() {
  const job = currentJob();
  const attn = store.needsReconnect?.();
  const date = new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
  const name = L.firstName(doc.profile);
  const quick = [["diary", "#/list/diary"], ["defects", "#/list/defects"], ["trips", "#/list/trips"], ["receipts", "#/list/receipts"], ["calcs", "#/calcs"]];
  const recent = job ? L.recentEntries(doc, job.id, 4) : [];
  return `<header class="hero"><div class="hero-row"><img src="icons/icon-192.png" alt=""><span>Tradie Desk</span></div>
      <h1>G'day${name ? ` ${esc(name)}` : ""}</h1><p>${esc(date)}</p></header>
    ${jobCard(job)}
    <h2 class="sec-h">Quick access</h2>
    <nav class="quick" aria-label="Quick access">${quick.map(([k, href]) =>
      `<a href="${href}"><span class="q-ic">${icon(k, 26)}</span>${k === "calcs" ? "Calcs" : AREAS[k].short}</a>`).join("")}</nav>
    ${recent.length ? `<h2 class="sec-h">Recent on this job</h2><ul class="list">${recent.map(recentRow).join("")}</ul>` : ""}
    <button class="status-line ${attn ? "attn" : ""}" data-action="reconnect" id="status">${esc(store.status())}</button>
    ${tabbar("home")}`;
}

function addScreen() {
  return `${bar("Add", { back: "#/" })}
    <div class="add-grid">${["diary", "defects", "trips", "receipts"].map((k) =>
      `<button class="card add-card" data-action="new" data-kind="${k}"><span class="q-ic">${icon(k, 28)}</span>${AREAS[k].one}</button>`).join("")}
    <button class="card add-card wide" data-action="new" data-kind="jobs"><span class="q-ic">${icon("jobs", 28)}</span>New job</button></div>
    ${tabbar("")}`;
}

function listItem(kind, r) {
  const href = `#/edit/${kind}/${r.id}`;
  const row = (inner, cls = "", extra = "") => `<li class="item ${cls}"><a class="main with-thumb" href="${href}">${inner}</a>${extra}</li>`;
  const txt = (t, sub) => `<span class="txt"><span class="t">${t}</span><span class="s">${sub}</span></span>`;
  if (kind === "diary") {
    return row(`${thumb(kind, r.photos)}${txt(`${dayName(r.date)} ${L.showDate(r.date)} · ${esc(r.weather)}`,
      `${esc(r.work || r.delays || "No work")}${r.photos?.length > 1 ? ` · ${r.photos.length} photos` : ""}`)}`,
      "", r.variation ? `<span class="tag">Variation</span>` : "");
  }
  if (kind === "defects") {
    const late = L.isLate(r);
    return row(`${thumb(kind, r.photos)}${txt(`#${esc(r.no)} ${esc(r.room)}: ${esc(r.what)}`,
      `${late ? `<span class="tag late">${icon("clock", 13)} Late</span> ` : ""}${esc(r.who || "Who fixes it?")}${r.fixBy ? ` · fix by ${L.showDate(r.fixBy)}` : ""}`)}`,
      `${late ? "late" : ""} ${r.status === "Signed off" ? "done" : ""}`,
      `<button class="status-chip" data-action="cycle" data-id="${esc(r.id)}" data-s="${esc(r.status)}" aria-label="Status ${esc(r.status)}, tap to change">${esc(r.status)}</button>`);
  }
  if (kind === "trips") {
    return row(`${thumb(kind)}${txt(`${L.showDate(r.date)} · ${esc(r.where)}`, esc(r.why))}`, "", `<span class="amt">${L.tripKm(r).toLocaleString()} km</span>`);
  }
  return row(`${thumb(kind, r.photos)}${txt(esc(r.supplier), `${L.showDate(r.date)} · ${esc(r.category)}`)}`, "", `<span class="amt">${money(r.amount)}</span>`);
}

function summary(kind) {
  if (kind === "trips") {
    const u = L.businessUse(doc.trips, doc.ute);
    return `<a class="summary" style="display:block;text-decoration:none;color:#fff" href="#/edit/ute/ute">
      <div class="row"><span>Business use</span><b>${(u.pct * 100).toFixed(1)}%</b></div>
      <div class="row"><span>${u.bizKm.toLocaleString()} work km of ${u.totalKm.toLocaleString()} km</span>
      <span class="sum-link">${doc.ute.startOdo == null ? "Set logbook start" : "Logbook"} ${icon("chevron", 16)}</span></div></a>`;
  }
  if (kind === "receipts") {
    const month = L.today().slice(0, 7);
    const mine = doc.receipts.filter((m) => m.date.startsWith(month));
    const total = mine.reduce((s, m) => s + (m.amount || 0), 0);
    const gst = mine.reduce((s, m) => s + L.gstOf(m.amount, m.hasGst), 0);
    return `<div class="summary"><div class="row"><span>This month</span><b>${money(total)}</b></div>
      <div class="row"><span>GST in it</span><span>${money(L.round2(gst))}</span></div></div>`;
  }
  if (kind === "defects") {
    const list = forJob("defects");
    const n = (s) => list.filter((d) => d.status === s).length;
    return `<div class="summary"><div class="row"><span>Open <b>${n("Open")}</b></span><span>Fixed <b>${n("Fixed")}</b></span>
      <span>Signed off <b>${n("Signed off")}</b></span></div></div>`;
  }
  return "";
}

function jobCardRow(j) {
  const s = L.jobStats(doc, j.id);
  const prog = L.defectProgress(s);
  const cur = j.id === doc.currentJobId;
  const done = L.isFinished(j);
  return `<li class="card jcard ${cur ? "current" : ""}" data-job="${esc(j.id)}">
    <button class="jcard-main" data-action="pick-job" data-id="${esc(j.id)}" aria-label="${cur ? "Current job: " : "Switch to "}${esc(j.name)}">
      <span class="jcard-top"><b>${esc(j.name)}</b><span class="chip ${done ? "grey" : "teal"}">${done ? "Finished" : cur ? "Current" : "Open"}</span></span>
      ${j.address ? `<span class="addr">${icon("pin", 16)}${esc(j.address)}</span>` : ""}
      <span class="jcard-counts"><span>${icon("diary", 16)} ${s.diaryDays} diary</span><span>${icon("defects", 16)} ${s.open} open</span>
        ${s.late ? `<span class="tag late">${icon("clock", 13)} ${s.late} late</span>` : ""}
        ${done ? `<span>${icon("check", 16)} Finished ${L.showDate(j.finishedAt)}</span>` : j.startDate ? `<span>${icon("calendar", 16)} Started ${L.showDate(j.startDate)}</span>` : ""}</span>
      ${prog === null ? "" : `<span class="prog"><span class="prog-bar"><span style="width:${Math.round(prog * 100)}%"></span></span>
        <small>${s.signedOff} of ${s.total} defects signed off</small></span>`}
    </button>
    <div class="jcard-acts">${done ? `<button class="btn quiet sm" data-action="reopen-job" data-id="${esc(j.id)}">${icon("reopen", 18)} Reopen job</button>` : ""}
      <a class="btn quiet sm" href="#/edit/jobs/${esc(j.id)}">${icon("edit", 18)} Edit</a></div>
  </li>`;
}

function jobsScreen() {
  const cur = currentJob();
  const open = [...L.openJobs(doc.jobs)].sort((a, b) => a.name.localeCompare(b.name));
  const done = L.finishedJobs(doc.jobs);
  return `${bar("Jobs", { sub: `${open.length} open · ${done.length} finished` })}
    ${doc.jobs.length > 1 ? `<label class="search">${icon("search", 20)}<input type="search" id="job-search" placeholder="Search jobs or addresses" aria-label="Search jobs" autocomplete="off"></label>` : ""}
    ${open.length ? `<ul class="list jobs">${open.map(jobCardRow).join("")}</ul>`
      : `<p class="empty">No open jobs.<br>Tap + to add a job.</p>`}
    <p class="empty" id="no-match" hidden>No jobs match that.</p>
    ${cur && !L.isFinished(cur) ? `<button class="btn finish" data-action="finish-job" data-id="${esc(cur.id)}">${icon("check", 20)} Finish job: ${esc(cur.name)}</button>` : ""}
    ${done.length ? `<details class="more finished"><summary>Finished jobs (${done.length})</summary><ul class="list jobs">${done.map(jobCardRow).join("")}</ul></details>` : ""}
    ${tabbar("jobs", "jobs")}`;
}

/** Hides job cards that don't match the search box (no re-render, so the keyboard stays up). */
function filterJobs(query) {
  let shown = 0;
  for (const li of app.querySelectorAll("[data-job]")) {
    const job = doc.jobs.find((j) => j.id === li.dataset.job);
    li.hidden = !job || !L.jobMatches(job, query);
    if (!li.hidden) shown += 1;
  }
  const none = document.getElementById("no-match");
  if (none) none.hidden = shown > 0;
  if (query.trim()) app.querySelector("details.finished")?.setAttribute("open", "");
}

async function finishJob(id) {
  const job = doc.jobs.find((j) => j.id === id);
  if (!job || !confirm(`Finish ${job.name}? It moves to Finished jobs. You can reopen it any time.`)) return;
  const nextId = doc.currentJobId === id ? L.nextOpenJobId(doc.jobs, id) : doc.currentJobId;
  if (!(await commit({ ...doc, jobs: L.setFinished(doc.jobs, id, true), currentJobId: nextId }, "Job finished"))) return;
  store.flush?.(); // write the final Excel copy and rename the Drive folder straight away
  if (!nextId && confirm("No open jobs left. Make a new job now?")) return go("#/edit/jobs/new");
  render();
}

async function reopenJob(id) {
  const job = doc.jobs.find((j) => j.id === id);
  if (!job) return;
  const next = { ...doc, jobs: L.setFinished(doc.jobs, id, false), currentJobId: doc.currentJobId || id };
  if (!(await commit(next, `${job.name} reopened`))) return;
  store.flush?.();
  render();
}

function listScreen(kind) {
  const area = AREAS[kind];
  const job = currentJob();
  let rows = area.perJob ? forJob(kind) : doc[kind];
  if (kind === "defects") {
    const rank = (d) => (L.isLate(d) ? 0 : L.STATUSES.indexOf(d.status) + 1);
    rows = [...rows].sort((a, b) => rank(a) - rank(b) || a.no - b.no);
  } else {
    rows = [...rows].sort((a, b) => b.date.localeCompare(a.date));
  }
  const closed = area.perJob && L.isFinished(job);
  const hint = closed ? `<p class="hint">This job is finished. To add more, reopen it in Jobs.</p>`
    : kind === "defects" && rows.length ? `<p class="hint">Tap the status to move it along: Open → Fixed → Signed off.</p>` : "";
  return `${bar(area.title, { back: "#/", sub: area.perJob ? job?.name : "" })}
    ${summary(kind)}${hint}
    ${rows.length ? `<ul class="list">${rows.map((r) => listItem(kind, r)).join("")}</ul>`
      : `<p class="empty">Nothing here yet.${closed ? "" : `<br>Tap + to add ${kind === "jobs" ? "a job" : `a ${area.one.toLowerCase()}`}.`}</p>`}
    ${tabbar(kind === "trips" || kind === "receipts" ? "" : "home", closed ? "" : kind)}`;
}

// ---------------------------------------------------------------- forms
function fields(kind) {
  const rooms = uniq(doc.defects.map((d) => d.room));
  const whos = uniq(doc.defects.map((d) => d.who));
  const places = uniq(doc.trips.map((t) => t.where));
  const reasons = uniq(["Pick up materials", "Work on job", "Quote visit", "Dump site waste", ...doc.trips.map((t) => t.why)]);
  const suppliers = uniq(doc.receipts.map((m) => m.supplier));
  const F = {
    diary: [
      { k: "date", label: "Date", type: "date" },
      { k: "weather", label: "Weather", type: "chips", options: L.WEATHER },
      { k: "work", label: "Work done today", type: "area" },
      { k: "photos", label: "Photos", type: "photos" },
      { k: "who", label: "Who was on site", type: "text" },
      { more: true, k: "hoursLost", label: "Hours lost", type: "num", step: "0.5" },
      { more: true, k: "instructions", label: "Client instructions / changes", type: "area" },
      { more: true, k: "delays", label: "Delays / problems", type: "area" },
      { more: true, k: "variation", label: "Variation needed?", type: "yesno" },
    ],
    defects: [
      { k: "room", label: "Room / area", type: "text", list: rooms },
      { k: "what", label: "What's wrong", type: "area" },
      { k: "photos", label: "Photos", type: "photos" },
      { k: "who", label: "Who fixes it", type: "text", list: whos },
      { k: "fixBy", label: "Fix by", type: "date" },
      { k: "status", label: "Status", type: "chips", options: L.STATUSES },
      { more: true, k: "foundOn", label: "Found on", type: "date" },
      { more: true, k: "fixedOn", label: "Fixed on", type: "date" },
    ],
    trips: [
      { k: "date", label: "Date", type: "date" },
      { k: "odoStart", label: "Odometer start", type: "num" },
      { k: "odoEnd", label: "Odometer end", type: "num" },
      { k: "where", label: "Where to", type: "text", list: places },
      { k: "why", label: "Why (business reason)", type: "text", list: reasons },
    ],
    receipts: [
      { k: "photos", label: "Photo of the receipt", type: "photos" },
      { k: "amount", label: "Amount paid (incl. GST)", type: "num", step: "0.01" },
      { k: "supplier", label: "Supplier", type: "text", list: suppliers },
      { k: "category", label: "Category", type: "chips", options: L.CATS },
      { k: "hasGst", label: "Has GST?", type: "yesno" },
      { more: true, k: "date", label: "Date", type: "date" },
      { more: true, k: "whatFor", label: "What for", type: "text" },
    ],
    jobs: [
      { k: "name", label: "Job name", type: "text" },
      { k: "client", label: "Client", type: "text" },
      { k: "address", label: "Site address", type: "text" },
      { more: true, k: "startDate", label: "Start date", type: "date" },
    ],
    ute: [
      { k: "vehicle", label: "Vehicle (make, model, rego)", type: "text" },
      { k: "startDate", label: "Logbook start date", type: "date" },
      { k: "startOdo", label: "Odometer at start", type: "num" },
      { k: "endDate", label: "Logbook end date", type: "date" },
      { k: "endOdo", label: "Odometer at end", type: "num" },
    ],
  };
  return F[kind];
}

function defaults(kind) {
  const today = L.today();
  if (kind === "diary") return { date: today, weather: "Fine", hoursLost: 0, who: last(forJob("diary"))?.who || "", variation: false, photos: [] };
  if (kind === "defects") {
    const no = Math.max(0, ...forJob("defects").map((d) => Number(d.no) || 0)) + 1;
    return { no, foundOn: today, status: "Open", fixedOn: "", photos: [] };
  }
  if (kind === "trips") return { date: today, odoStart: last(doc.trips, "odoEnd")?.odoEnd ?? null, odoEnd: null };
  if (kind === "receipts") return { date: today, category: last(doc.receipts)?.category || "Materials", hasGst: true, photos: [] };
  if (kind === "jobs") return { startDate: today };
  return {};
}

function input(f, v) {
  const id = `f-${f.k}`;
  const list = f.list?.length ? ` list="${id}-list"` : "";
  const datalist = f.list?.length ? `<datalist id="${id}-list">${f.list.map((o) => `<option value="${esc(o)}">`).join("")}</datalist>` : "";
  if (f.type === "date") return `<input type="date" id="${id}" name="${f.k}" value="${esc(v)}">`;
  if (f.type === "num") {
    return `<input type="number" id="${id}" name="${f.k}" value="${v ?? ""}" min="0" step="${f.step || "1"}" inputmode="${f.step ? "decimal" : "numeric"}">`;
  }
  if (f.type === "area") return `<textarea id="${id}" name="${f.k}" rows="3">${esc(v)}</textarea>`;
  if (f.type === "chips" || f.type === "yesno") {
    const opts = f.type === "yesno" ? [["yes", "Yes"], ["no", "No"]] : f.options.map((o) => [o, o]);
    const cur = f.type === "yesno" ? (v ? "yes" : "no") : v;
    return `<div class="chips" role="radiogroup" aria-labelledby="${id}">${opts.map(([val, text], i) =>
      `<input type="radio" id="${id}-${i}" name="${f.k}" value="${esc(val)}" ${val === cur ? "checked" : ""}><label for="${id}-${i}">${esc(text)}</label>`).join("")}</div>`;
  }
  if (f.type === "photos") {
    return `<div class="photos">${(v || []).map((pid) => `<div class="photo"><img data-photo="${esc(pid)}" alt="Photo">
      <button type="button" data-action="rm-photo" data-id="${esc(pid)}" aria-label="Remove photo">×</button></div>`).join("")}
      <label class="add-photo">${icon("camera", 30)}Add photo<input type="file" accept="image/*" capture="environment" data-action="add-photo"></label></div>`;
  }
  return `<input type="text" id="${id}" name="${f.k}" value="${esc(v)}"${list} autocomplete="off">${datalist}`;
}

function field(f, rec, errs) {
  const labelTag = ["chips", "yesno", "photos"].includes(f.type) ? `<div class="label" id="f-${f.k}">` : `<label for="f-${f.k}">`;
  const close = labelTag.startsWith("<div") ? "</div>" : "</label>";
  return `<div class="field ${errs[f.k] ? "bad" : ""}">${labelTag}${esc(f.label)}${close}${input(f, rec[f.k])}
    ${errs[f.k] ? `<div class="err">${esc(errs[f.k])}</div>` : ""}</div>`;
}

function formScreen(kind, id, errs = {}) {
  const r = `#/edit/${kind}/${id}`;
  if (!draft || draft.route !== r) {
    const existing = kind === "ute" ? doc.ute : doc[kind].find((x) => x.id === id);
    if (id !== "new" && !existing) return `${bar("Not found", { back: "#/" })}<p class="empty">That item has gone.</p>`;
    draft = { route: r, kind, rec: structuredClone(existing || defaults(kind)), dirty: false };
  }
  const fs = fields(kind);
  const main = fs.filter((f) => !f.more);
  const more = fs.filter((f) => f.more);
  const moreOpen = more.some((f) => errs[f.k]);
  const isNew = id === "new";
  const backTo = kind === "jobs" ? "#/jobs" : kind === "ute" ? "#/list/trips" : `#/list/${kind}`;
  return `${bar(`${isNew ? "New" : ""} ${AREAS[kind].one}`.trim(), { back: backTo, sub: AREAS[kind].perJob ? currentJob()?.name : "" })}
    <form id="form" class="card form-card" novalidate>
      ${main.map((f) => field(f, draft.rec, errs)).join("")}
      ${more.length ? `<details class="more" ${moreOpen ? "open" : ""}><summary>More details</summary>${more.map((f) => field(f, draft.rec, errs)).join("")}</details>` : ""}
      <button class="btn primary" type="submit">Save</button>
      ${!isNew && kind !== "ute" ? `<button class="btn quiet" type="button" data-action="delete">Delete this ${AREAS[kind].one.toLowerCase()}</button>` : ""}
    </form>`;
}

/** Reads the form into a new record (draft.rec is never mutated). */
function readForm() {
  const form = document.getElementById("form");
  const rec = { ...draft.rec };
  for (const f of fields(draft.kind)) {
    if (f.type === "photos") continue;
    if (f.type === "chips") { rec[f.k] = form.elements[f.k]?.value || rec[f.k]; continue; }
    if (f.type === "yesno") { rec[f.k] = form.elements[f.k]?.value === "yes"; continue; }
    const raw = form.elements[f.k]?.value ?? "";
    rec[f.k] = f.type === "num" ? (raw.trim() === "" ? null : Number(raw)) : raw.trim();
  }
  return rec;
}

async function saveForm() {
  const { kind } = draft;
  const rec = readForm();
  draft = { ...draft, rec };
  const errs = L.validate(kind, rec);
  if (Object.keys(errs).length) {
    render(errs);
    document.querySelector(".field.bad")?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  let next;
  if (kind === "ute") {
    next = { ...doc, ute: rec };
  } else {
    const isNew = !rec.id;
    const saved = { ...rec, id: rec.id || crypto.randomUUID(), ...(AREAS[kind].perJob && isNew ? { jobId: doc.currentJobId } : {}) };
    next = { ...doc, [kind]: isNew ? [...doc[kind], saved] : doc[kind].map((x) => (x.id === saved.id ? saved : x)) };
    if (kind === "jobs" && (isNew || !doc.currentJobId)) next = { ...next, currentJobId: saved.id };
  }
  if (!(await commit(next, "Saved"))) return;
  if (kind === "jobs" && !draft.rec.id) { draft = null; return location.replace("#/"); } // new job: straight to its tiles
  goBack();
}

async function deleteRecord() {
  const { kind, rec } = draft;
  const what = AREAS[kind].one.toLowerCase();
  if (kind === "jobs") {
    const n = doc.diary.filter((e) => e.jobId === rec.id).length + doc.defects.filter((d) => d.jobId === rec.id).length;
    if (n && !confirm(`Delete job "${rec.name}" AND its ${n} diary/defect entries? This can't be undone.`)) return;
    if (!n && !confirm(`Delete job "${rec.name}"?`)) return;
    const next = { ...doc, jobs: doc.jobs.filter((j) => j.id !== rec.id), diary: doc.diary.filter((e) => e.jobId !== rec.id),
      defects: doc.defects.filter((d) => d.jobId !== rec.id), calcs: doc.calcs.filter((c) => c.jobId !== rec.id), currentJobId: doc.currentJobId === rec.id ? null : doc.currentJobId };
    if (await commit(next, "Job deleted")) goBack("#/jobs");
    return;
  }
  if (!confirm(`Delete this ${what}? This can't be undone.`)) return;
  // shortcut: the photo files stay in storage after a delete (harmless clutter); clean up in v2.
  if (await commit({ ...doc, [kind]: doc[kind].filter((x) => x.id !== rec.id) }, "Deleted")) goBack();
}

/** Shrinks a camera photo to max 1600px JPEG so storage and upload stay small. */
async function shrink(file) {
  const MAX = 1600;
  const img = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Photo failed"))), "image/jpeg", 0.82));
}

async function addPhoto(file) {
  try {
    const blob = await shrink(file);
    const id = crypto.randomUUID();
    await store.putPhoto(id, blob);
    photoUrls.set(id, URL.createObjectURL(blob));
    draft = { ...draft, rec: { ...readForm(), photos: [...(draft.rec.photos || []), id] }, dirty: true };
    render();
  } catch (err) {
    console.error("Photo failed", err);
    toast("Couldn't use that photo. Try again.");
  }
}

async function showPhotos() {
  for (const img of app.querySelectorAll("img[data-photo]")) {
    const id = img.dataset.photo;
    if (!photoUrls.has(id)) {
      const blob = await store.getPhoto(id);
      if (blob) photoUrls.set(id, URL.createObjectURL(blob));
    }
    if (photoUrls.has(id)) img.src = photoUrls.get(id);
    else img.alt = "Photo not on this phone yet";
  }
}

// ---------------------------------------------------------------- calcs (work without a job)
function calcsScreen() {
  const job = currentJob();
  const saved = job ? L.calcsForJob(doc, job.id) : [];
  const savedHtml = job ? `<h2 class="calc-h">Saved for ${esc(job.name)}</h2>
    ${saved.length ? `<ul class="list">${saved.map((c) => `<li class="item"><a class="main" href="#/calc/${esc(c.calcId)}/${esc(c.id)}">
      <div class="t">${esc(c.name)} · ${L.showDate(new Date(c.savedAt).toLocaleDateString("en-CA"))}</div><div class="s">${esc(c.summary)}</div></a>
      <button class="btn quiet" style="width:auto;margin:0" data-action="rm-calc" data-id="${esc(c.id)}" aria-label="Delete saved ${esc(c.name)}">Delete</button></li>`).join("")}</ul>`
      : `<p class="hint">Nothing saved yet. Open a calc and tap "Save to job".</p>`}<h2 class="calc-h">All calcs</h2>` : "";
  return `${bar("Calcs", { sub: "Answers update as you type" })}${savedHtml}
    <ul class="list">${CALCS.map((c) => `<li class="item"><a class="main" href="#/calc/${c.id}"><div class="t">${esc(c.name)}</div>
      <div class="s">${esc(c.description)}</div></a>${icon("chevron", 20)}</li>`).join("")}</ul>
    ${tabbar("calcs")}`;
}

/** Inputs as typed on the calc screen. Blank boxes are left out so the calc uses its own default or asks. */
function readCalcInputs(calc) {
  const form = document.getElementById("calc-form");
  const out = {};
  for (const fl of calc.fields) {
    const raw = String(form?.elements[fl.key]?.value ?? "").trim();
    if (raw !== "") out[fl.key] = fl.options ? raw : Number(raw.replace(",", "."));
  }
  return out;
}

function calcResults(calc, inputs) {
  if (calc.fields.some((fl) => fl.required && inputs[fl.key] === undefined)) return `<p class="hint calc-wait">Type your sizes above. The answer shows here as you type.</p>`;
  const r = runCalc(calc, inputs);
  if (!r.ok) return `<p class="err">${esc(r.error)}</p>`;
  const [head, ...rest] = r.lines;
  return `<div class="summary calc-result"><b>${esc(head)}</b>${rest.map((x) => `<div>${esc(x)}</div>`).join("")}</div>
    ${r.warnings.map((w) => `<p class="err">${esc(w)}</p>`).join("")}
    ${r.table?.rows.length ? `<table class="calc-table"><thead><tr>${r.table.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${r.table.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : ""}`;
}

function calcScreen(id, savedId) {
  const calc = findCalc(id);
  if (!calc) return `${bar("Not found", { back: "#/calcs" })}<p class="empty">That calc has gone.</p>`;
  const saved = savedId ? doc.calcs.find((c) => c.id === savedId) : null;
  const inputs = saved?.inputs || Object.fromEntries(calc.fields.filter((fl) => fl.default !== undefined).map((fl) => [fl.key, fl.default]));
  const job = currentJob();
  const field = (fl) => {
    const v = inputs[fl.key];
    if (fl.options) {
      return `<div class="field"><div class="label" id="c-${fl.key}">${esc(fl.label)}</div><div class="chips" role="radiogroup" aria-labelledby="c-${fl.key}">
        ${fl.options.map(([val, text], i) => `<input type="radio" id="c-${fl.key}-${i}" name="${fl.key}" value="${esc(val)}" ${val === (v ?? fl.default) ? "checked" : ""}>
        <label for="c-${fl.key}-${i}">${esc(text)}</label>`).join("")}</div></div>`;
    }
    return `<div class="field"><label for="c-${fl.key}">${esc(fl.label)}${fl.required ? "" : ` <small>(optional)</small>`}</label>
      <div class="unit-input"><input type="text" inputmode="decimal" autocomplete="off" id="c-${fl.key}" name="${fl.key}" value="${esc(v ?? "")}">
      ${fl.unit ? `<span>${esc(fl.unit)}</span>` : ""}</div></div>`;
  };
  return `${bar(calc.name, { back: "#/calcs", sub: saved ? `Saved ${L.showDate(new Date(saved.savedAt).toLocaleDateString("en-CA"))}` : "" })}
    <form id="calc-form" class="card form-card" data-calc="${esc(calc.id)}" novalidate>${calc.fields.map(field).join("")}</form>
    <div id="calc-out" aria-live="polite">${calcResults(calc, inputs)}</div>
    <p class="hint">${esc(calc.notes)}</p>
    ${job && !L.isFinished(job) ? `<button class="btn primary" data-action="save-calc" data-id="${esc(calc.id)}">Save to job: ${esc(job.name)}</button>` : ""}
    ${tabbar("calcs")}`;
}

async function saveCalc(id) {
  const calc = findCalc(id);
  const job = currentJob();
  if (!calc || !job || L.isFinished(job)) return;
  const inputs = readCalcInputs(calc);
  if (!runCalc(calc, inputs).ok) return toast("Fill in the boxes first.");
  const rec = { id: crypto.randomUUID(), calcId: calc.id, name: calc.name, inputs, inputsText: inputsText(calc, inputs),
    summary: summaryText(calc, inputs), savedAt: Date.now(), jobId: job.id };
  await commit(L.addCalc(doc, rec), `Saved to ${job.name}. Find it in Calcs.`);
}

async function deleteCalc(id) {
  const c = doc.calcs.find((x) => x.id === id);
  if (!c || !confirm(`Delete this saved ${c.name}? This can't be undone.`)) return;
  if (await commit(L.removeCalc(doc, id), "Deleted")) render();
}

// ---------------------------------------------------------------- menu: Excel in/out, account
function menuScreen() {
  const exports = buildExports(doc);
  const who = doc.profile.email || doc.profile.name;
  return `${bar("More")}<section class="menu">
    <div class="card"><h2>${icon("user", 20)} Account</h2>
    <p>${store.kind === "local" ? "Demo mode: saved on this phone only." : `Signed in${who ? ` as ${esc(who)}` : ""}. ${esc(store.status())}.`}</p>
    ${store.kind === "local" ? "" : `<button class="btn quiet" data-action="signout">Sign out</button>`}</div>
    <div class="card"><h2>${icon("download", 20)} Export to Excel</h2><p>Same layout as the Tradie Desk Excel packs.</p>
    ${exports.map((x, i) => `<button class="btn" data-action="export" data-i="${i}">${icon("download", 20)} ${esc(x.label)}</button>`).join("")}</div>
    <div class="card"><h2>${icon("upload", 20)} Import from Excel</h2><p>Pick a Site Diary &amp; Defects, Ute Logbook or Bookkeeping pack file. Rows you already have are skipped.</p>
    <label class="btn">${icon("upload", 20)} Choose an Excel file<input type="file" accept=".xlsx" data-action="import" hidden></label></div>
    <a class="btn quiet" href="privacy.html">${icon("shield", 20)} Privacy</a>
  </section>${tabbar("menu")}`;
}

async function doImport(file) {
  try {
    const { doc: next, added } = await importPack(file, doc);
    const total = added.diary + added.defects + added.trips + added.receipts;
    if (!total) return toast("Nothing new in that file.");
    const parts = [["diary", "diary day"], ["defects", "defect"], ["trips", "trip"], ["receipts", "receipt"]]
      .filter(([k]) => added[k]).map(([k, w]) => `${added[k]} ${w}${added[k] === 1 ? "" : "s"}`);
    if (await commit(next)) toast(`Added ${parts.join(", ")}`);
  } catch (err) {
    console.error("Import failed", err);
    toast("Couldn't read that file. Is it a Tradie Desk pack (.xlsx)?");
  }
}

async function signOut() {
  if (!confirm("Sign out? Your work stays safe in your account. This phone's copy is cleared.")) return;
  await store.signOut().catch((e) => console.warn(e));
  forget();
  indexedDB.deleteDatabase("tradie-desk");
  location.replace("#/");
  location.reload();
}

// ---------------------------------------------------------------- sign-in + start
function showStatus() {
  const el = document.getElementById("status");
  if (el) { el.textContent = store.status(); el.classList.toggle("attn", Boolean(store.needsReconnect?.())); }
}

async function start(kind) {
  store ??= openStorage(kind, showStatus);
  doc = { ...EMPTY, ...((await store.load()) || {}) };
}

async function signIn(kind) {
  try {
    app.innerHTML = `<p class="loading">Connecting…</p>`;
    store = openStorage(kind, showStatus);
    const profile = await store.signIn();
    await start(kind);
    if (profile && !doc.profile.email) await commit({ ...doc, profile });
    else if (!doc.savedAt) await commit(doc);
    location.replace("#/");
    render();
  } catch (err) {
    console.error("Sign-in failed", err);
    forget();
    store = null;
    app.innerHTML = signInScreen("Sign-in didn't finish. Please try again.");
  }
}

// ---------------------------------------------------------------- routing + events
function render(errs) {
  if (!store) { app.innerHTML = signInScreen(); return; }
  // Demo mode (only when no sign-in is set up) needs no code; signed-in accounts do, once.
  if (store.kind !== "local" && !isLicensed(doc)) { app.innerHTML = licenceScreen(); return; }
  const [, page, kind, id] = (location.hash || "#/").split("/");
  if (!page) app.innerHTML = homeScreen();
  else if (page === "add") app.innerHTML = addScreen();
  else if (page === "menu") app.innerHTML = menuScreen();
  else if (page === "jobs") app.innerHTML = jobsScreen();
  else if (page === "calcs") app.innerHTML = calcsScreen();
  else if (page === "calc" && kind) app.innerHTML = calcScreen(kind, id && decodeURIComponent(id));
  else if (page === "list" && ["diary", "defects", "trips", "receipts"].includes(kind)) {
    if (AREAS[kind].perJob && !currentJob()) { toast("Pick or add a job first"); return location.replace("#/jobs"); }
    app.innerHTML = listScreen(kind);
  } else if (page === "edit" && AREAS[kind] && id) app.innerHTML = formScreen(kind, decodeURIComponent(id), errs);
  else return location.replace("#/");
  if (page !== "edit") draft = null;
  showPhotos();
}

window.addEventListener("hashchange", () => {
  if (draft?.dirty && draft.route !== location.hash && !confirm("Leave without saving?")) {
    location.hash = draft.route;
    return;
  }
  if (draft && draft.route !== location.hash) draft = null;
  navigated = true;
  render();
  window.scrollTo(0, 0);
});

app.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el || el.tagName === "INPUT") return;
  const { action } = el.dataset;
  if (action === "signin") return signIn(el.dataset.kind);
  if (action === "licence") return unlock();
  if (action === "nav") return go(el.dataset.to);
  if (action === "back") {
    if (draft?.dirty && !confirm("Leave without saving?")) return;
    return goBack(el.dataset.to);
  }
  if (action === "new") {
    const kind = el.dataset.kind;
    if (AREAS[kind].perJob && !currentJob()) { toast("Add a job first"); return go("#/edit/jobs/new"); }
    if (AREAS[kind].perJob && L.isFinished(currentJob())) return toast("This job is finished. Reopen it in Jobs first.");
    return go(`#/edit/${kind}/new`);
  }
  if (action === "pick-job") {
    if (await commit({ ...doc, currentJobId: el.dataset.id })) goBack();
    return;
  }
  if (action === "cycle") {
    const next = doc.defects.map((d) => (d.id === el.dataset.id ? L.cycleDefect(d) : d));
    if (await commit({ ...doc, defects: next })) render();
    return;
  }
  if (action === "rm-photo") {
    draft = { ...draft, rec: { ...readForm(), photos: draft.rec.photos.filter((p) => p !== el.dataset.id) }, dirty: true };
    return render();
  }
  if (action === "finish-job") return finishJob(el.dataset.id);
  if (action === "reopen-job") return reopenJob(el.dataset.id);
  if (action === "delete") return deleteRecord();
  if (action === "save-calc") return saveCalc(el.dataset.id);
  if (action === "rm-calc") return deleteCalc(el.dataset.id);
  if (action === "export") return download(buildExports(doc)[Number(el.dataset.i)]);
  if (action === "signout") return signOut();
  if (action === "reconnect" && store.needsReconnect?.()) {
    return store.reconnect().then(() => toast("Reconnected")).catch(() => toast("Couldn't reconnect. Try again."));
  }
});

app.addEventListener("change", (e) => {
  const action = e.target.dataset.action;
  const file = e.target.files?.[0];
  if (action === "add-photo" && file) addPhoto(file);
  else if (action === "import" && file) doImport(file);
  if (action) e.target.value = ""; // lets the same file be picked again
});
app.addEventListener("input", (e) => {
  if (e.target.id === "job-search") return filterJobs(e.target.value);
  const form = e.target.closest("#calc-form");
  if (form) {
    const calc = findCalc(form.dataset.calc);
    document.getElementById("calc-out").innerHTML = calcResults(calc, readCalcInputs(calc));
    return;
  }
  if (draft && !draft.dirty) draft = { ...draft, dirty: true };
});
app.addEventListener("submit", (e) => { e.preventDefault(); saveForm(); });

async function boot() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Offline mode not available", e));
  let kind = chosenKind();
  // A phone that used Demo mode before sign-in existed: show the sign-in screen. Its entries stay on the phone and go up with the first sign-in.
  if (kind === "local" && (available().google || available().microsoft)) { forget(); kind = null; }
  if (kind) {
    try {
      await start(kind);
    } catch (err) {
      console.error("Couldn't open saved data", err);
      app.innerHTML = `<p class="err">Couldn't open your saved data. Close the app and open it again.</p>`;
      return;
    }
  }
  render();
}

boot();
