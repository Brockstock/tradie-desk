// Tradie Desk — the screens. Plain JS, hash routes, one data "doc" saved through storage/index.js.
import * as L from "./logic.js";
import { available, chosenKind, forget, openStorage, openDemoStorage } from "./storage/index.js";
import { buildExports, download, importPack } from "./excel.js";
import { checkCode, isLicensed, withLicence } from "./licence.js";
import { CALCS, findCalc, inputsText, plural, runCalc, summaryText, toMm, withDefaults } from "./calc.js";
import { drawCalc } from "./calc-draw.js";
import { CONFIG } from "./config.js";
import { DEMO, demoDoc, drawHouse, HOUSE_PHOTO } from "./demo.js";
import { brandMark, icon } from "./icons.js";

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
const dayDate = (ymd) => L.niceDate(ymd, { weekday: true });
const stampDate = (ms) => L.niceDate(new Date(ms).toLocaleDateString("en-CA"));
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

function bar(title, { back, sub } = {}) {
  return `<header class="bar bleed ${back ? "has-back" : ""}">
    ${back ? `<button class="icon-btn" data-action="back" data-to="${esc(back)}" aria-label="Back">${icon("back", 24)}</button>` : ""}
    <div class="bar-txt"><h1>${esc(title)}</h1>${sub ? `<p class="sub">${esc(sub)}</p>` : ""}</div></header>`;
}

/** Bottom tab bar. The raised + adds whatever the screen is about (a defect on Defects, a job on Jobs), else opens the Add menu. */
function tabbar(active, addKind) {
  const tab = (key, href, label) => `<a class="tab ${active === key ? "on" : ""}" href="${href}"${active === key ? ` aria-current="page"` : ""}>
    <span class="tab-ic">${icon(key, 22)}</span><span>${label}</span></a>`;
  const add = addKind
    ? `<button class="tab-add" data-action="new" data-kind="${esc(addKind)}" aria-label="Add ${esc(AREAS[addKind].one)}">${icon("plus", 28)}</button>`
    : `<a class="tab-add" href="#/add" aria-label="Add">${icon("plus", 28)}</a>`;
  return `<nav class="tabbar" aria-label="Main">${tab("home", "#/", "Home")}${tab("jobs", "#/jobs", "Jobs")}
    <span class="tab-mid">${add}</span>${tab("calcs", "#/calcs", "Calcs")}${tab("menu", "#/menu", "More")}</nav>`;
}

/** Small square photo for a list row, or the area's icon when there's no photo. showPhotos() fills the img. */
const thumb = (kind, photos) => (photos?.length
  ? `<span class="thumb"><img data-photo="${esc(photos[0])}" alt=""></span>`
  : `<span class="thumb none">${icon(kind, 24)}</span>`);

const tile = (name) => `<span class="tile">${icon(name, 22)}</span>`;
const lateTag = (text = "Late") => `<span class="tag late">${icon("clock", 12)}${text}</span>`;

/** Friendly "nothing here yet" block: a picture, a line or two, and one clear button. */
const emptyState = (ic, title, line, action = "") => `<div class="empty"><span class="empty-ic ${action ? "can-add" : ""}">${icon(ic, 34)}</span>
  <h2>${title}</h2><p>${line}</p>${action}</div>`;
const loadingHtml = (text) => `<div class="loading"><span class="spinner"></span><p>${text}</p></div>`;

// ---------------------------------------------------------------- screens
function welcome(title, line, body, extra = "") {
  return `<section class="welcome bleed">
    <div class="welcome-top"><img class="logo" src="icons/icon-192.png" alt="" width="84" height="84"><h1>${title}</h1><p class="lede">${line}</p>${extra}</div>
    <div class="welcome-card">${body}</div></section>`;
}

function signInScreen(message = "") {
  const a = available();
  const any = a.google || a.microsoft;
  const features = [["diary", "Site diary &amp; defects"], ["trips", "Ute logbook &amp; receipts"], ["calcs", `${CALCS.length} trade calculators`]];
  const drive = [a.google && "Google Drive", a.microsoft && "OneDrive"].filter(Boolean).join(" or ");
  return welcome("Tradie Desk", "Site paperwork, done on the spot.", `
    ${message ? `<p class="err">${esc(message)}</p>` : ""}
    ${a.google ? `<button class="btn brand" data-action="signin" data-kind="google">${brandMark("google")}<span>Sign in with Google</span></button>` : ""}
    ${a.microsoft ? `<button class="btn brand" data-action="signin" data-kind="microsoft">${brandMark("microsoft")}<span>Sign in with Microsoft</span></button>` : ""}
    ${any ? `<p class="trust">${icon("lock", 16)}<span>Step 1 of 2. Your records save to your own ${drive}, so you need that account.</span></p>`
      : `<button class="btn gold" data-action="signin" data-kind="local">Try it now: Demo mode</button>
      <p class="note">Demo mode saves on this phone only. Google sign-in switches on once Tradie Desk is set up.</p>`}
    <p class="note fine">${icon("shield", 15)} We hold none of your data. <a href="privacy.html">Privacy</a></p>`,
    `<ul class="features">${features.map(([ic, text]) => `<li><span class="f-ic">${icon(ic, 20)}</span>${text}</li>`).join("")}</ul>`);
}

function licenceScreen(message = "") {
  return welcome("Step 2 of 2: licence code", "Type the code from your Tradie Desk download.", `
    <label class="label-sm" for="licence-code">${icon("key", 18)} Licence code</label>
    <input type="text" id="licence-code" class="code-input" autocomplete="off" autocapitalize="characters" spellcheck="false"
      placeholder="TD-XXXX-XXXX-XXXX">
    ${message ? `<p class="err">${esc(message)}</p>` : ""}
    <button class="btn primary" data-action="licence">Unlock Tradie Desk</button>
    <p class="trust">${icon("lock", 16)}<span>You only do this once.</span></p>
    <p class="note">Where is my code? On the first page of your Tradie Desk download. Etsy: Purchases, then Download files. Shopify: your order email.</p>
    <p class="note fine"><a href="privacy.html">Privacy</a></p>`);
}

async function unlock() {
  const channel = await checkCode(document.getElementById("licence-code")?.value);
  if (!channel) { app.innerHTML = licenceScreen("That code didn't match. Check it against your download and try again."); return; }
  if (await commit(withLicence(doc, channel, L.today()))) { toast("Unlocked. Welcome to Tradie Desk."); render(); }
}

function jobCard(job) {
  if (!job) {
    const some = doc.jobs.length > 0;
    return `<section class="card job-card">${emptyState("jobs", some ? "Pick today's job" : "Add your first job",
      some ? "Choose the job you're on to see its diary and defects." : "A job holds its own site diary and defects list.",
      `<a class="btn primary auto" href="${some ? "#/jobs" : "#/edit/jobs/new"}">${some ? "Pick a job" : `${icon("plus", 20)} Add a job`}</a>`)}</section>`;
  }
  const s = L.jobStats(doc, job.id);
  const done = L.isFinished(job);
  const cover = job.photos?.[0]; // the house photo taken when the job was set up
  const spend = L.jobSpend(doc.receipts, job.id);
  return `<section class="card job-card">
    ${cover ? `<a class="job-cover" href="#/jobs" tabindex="-1" aria-hidden="true"><img data-photo="${esc(cover)}" alt=""></a>` : ""}
    <a class="job-head" href="#/jobs" aria-label="Current job: ${esc(job.name)}. Change job">
      <span class="job-txt"><span class="eyebrow">Current job <span class="chip ${done ? "grey" : "teal"}">${done ? `Finished ${L.niceDate(job.finishedAt)}` : "Open"}</span></span>
        <b>${esc(job.name)}</b>
        ${job.address ? `<span class="addr">${icon("pin", 15)}<span>${esc(job.address)}</span></span>` : ""}</span>
      ${!cover && s.lastPhoto ? `<span class="thumb big"><img data-photo="${esc(s.lastPhoto)}" alt="Latest diary photo"></span>` : ""}
    </a>
    <div class="stats">
      <a href="#/list/diary" class="${s.diaryDays ? "" : "zero"}"><b>${s.diaryDays}</b><span>Diary ${s.diaryDays === 1 ? "day" : "days"}</span></a>
      <a href="#/list/defects" class="${s.open ? "" : "zero"}"><b>${s.open}</b><span>Open ${s.open === 1 ? "defect" : "defects"}</span></a>
      <a href="#/list/defects" class="${s.late ? "warn" : "zero"}"><b>${s.late}</b><span>Late</span></a>
    </div>
    ${spend ? `<a class="spent" href="#/list/receipts">${icon("receipts", 16)}<span>Spent on this job</span><b>${money(spend)}</b></a>` : ""}
    <div class="job-acts"><a class="btn quiet sm" href="#/jobs">${icon("swap", 18)} Change job</a>
    ${done ? `<button class="btn finish sm" data-action="reopen-job" data-id="${esc(job.id)}">${icon("reopen", 18)} Reopen job</button>`
      : `<button class="btn finish sm" data-action="finish-job" data-id="${esc(job.id)}">${icon("check", 18)} Finish job</button>`}</div>
  </section>`;
}

function recentRow({ kind, rec }) {
  const isDiary = kind === "diary";
  const title = isDiary ? `${dayDate(rec.date)}<span class="soft"> · ${esc(rec.weather)}</span>` : `${esc(rec.room)}: ${esc(rec.what)}`;
  const sub = isDiary ? esc(rec.work || rec.delays || "No work") : `${esc(rec.status)}${rec.fixBy ? ` · Fix by ${L.niceDate(rec.fixBy)}` : ""}`;
  return `<li><a class="row" href="#/edit/${kind}/${esc(rec.id)}">${thumb(kind, rec.photos)}
    <span class="txt"><span class="kind">${icon(kind, 13)}${isDiary ? "Diary" : `Defect #${esc(rec.no)}`}${!isDiary && L.isLate(rec) ? lateTag() : ""}</span>
      <span class="t one">${title}</span><span class="s one">${sub}</span></span>
    ${icon("chevron", 18)}</a></li>`;
}

function homeScreen() {
  const job = currentJob();
  const attn = store.needsReconnect?.();
  const date = new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
  const name = L.firstName(doc.profile);
  const quick = [["diary", "#/list/diary"], ["defects", "#/list/defects"], ["trips", "#/list/trips"], ["receipts", "#/list/receipts"], ["calcs", "#/calcs"]];
  const recent = job ? L.recentEntries(doc, job.id, 4) : [];
  return `<header class="hero bleed"><div class="hero-row"><img src="icons/icon-192.png" alt="" width="28" height="28"><span>Tradie Desk</span></div>
      <h1>G'day${name ? ` ${esc(name)}` : ""}</h1><p>${esc(date)}</p></header>
    ${attn ? `<button class="banner" data-action="reconnect">${icon("cloud", 20)}<span><b>Drive backup paused.</b> Your work is safe on this phone. Tap to reconnect.</span></button>` : ""}
    ${installCard()}
    ${jobCard(job)}
    <h2 class="sec-h">Quick access</h2>
    <nav class="quick" aria-label="Quick access">${quick.map(([k, href]) =>
      `<a href="${href}"><span class="q-ic">${icon(k, 24)}</span><span>${k === "calcs" ? "Calcs" : AREAS[k].short}</span></a>`).join("")}</nav>
    ${recent.length ? `<h2 class="sec-h">Recent on this job</h2><ul class="list group card">${recent.map(recentRow).join("")}</ul>` : ""}
    <button class="status-line ${attn ? "attn" : ""}" data-action="reconnect">${icon("cloud", 16)}<span id="status">${esc(store.status())}</span></button>
    ${tabbar("home")}`;
}

const INSTALL_KEY = "td-install-card-seen";
const seenInstallCard = () => { try { return Boolean(localStorage.getItem(INSTALL_KEY)); } catch { return true; } };
/** Until the app is on the home screen, a phone browser can throw its stored data away: say so once. */
function installCard() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (DEMO || standalone || !(ios || /Android/.test(ua)) || seenInstallCard()) return "";
  const how = ios ? "Tap Share, then Add to Home Screen." : "Tap the menu (three dots), then Install app.";
  return `<section class="card install"><span class="q-ic">${icon("download", 24)}</span><span class="txt"><b>Put Tradie Desk on your home screen</b>
    <span>It opens like an app and keeps working with no signal. ${how}</span></span>
    <button class="btn quiet sm" data-action="hide-install">Got it</button></section>`;
}

function addScreen() {
  return `${bar("Add", { back: "#/", sub: "What are you adding?" })}
    <div class="add-grid">${["diary", "defects", "trips", "receipts"].map((k) =>
      `<button class="card add-card" data-action="new" data-kind="${k}"><span class="q-ic">${icon(k, 26)}</span>${AREAS[k].one}</button>`).join("")}
    <button class="card add-card wide" data-action="new" data-kind="jobs"><span class="q-ic">${icon("jobs", 26)}</span>New job</button></div>
    ${tabbar("")}`;
}

function listItem(kind, r) {
  const txt = (t, sub, extra = "") => `<span class="txt"><span class="t">${t}</span><span class="s">${sub}</span>${extra}</span>`;
  const card = (inner, cls = "", foot = "") => `<li class="card entry ${cls}"><a class="entry-main" href="#/edit/${kind}/${esc(r.id)}">${inner}</a>${foot}</li>`;
  if (kind === "diary") {
    const tags = [r.variation && `<span class="tag">Variation</span>`, r.hoursLost > 0 && `<span class="tag plain">${icon("clock", 12)}${esc(r.hoursLost)} h lost</span>`,
      r.photos?.length > 1 && `<span class="tag plain">${icon("images", 12)}${r.photos.length} photos</span>`].filter(Boolean);
    return card(`${thumb(kind, r.photos)}${txt(`${dayDate(r.date)}<span class="soft"> · ${esc(r.weather)}</span>`,
      esc(r.work || r.delays || "No work"), tags.length ? `<span class="tags">${tags.join("")}</span>` : "")}`);
  }
  if (kind === "defects") {
    const late = L.isLate(r);
    const when = r.status !== "Open" && r.fixedOn ? `Fixed ${L.niceDate(r.fixedOn)}` : r.fixBy ? `Fix by ${L.niceDate(r.fixBy)}` : "";
    return card(`${thumb(kind, r.photos)}${txt(`<span class="soft">#${esc(r.no)}</span> ${esc(r.room)}: ${esc(r.what)}`,
      `${esc(r.who || "Who fixes it?")}${when ? ` · ${when}` : ""}`)}`, late ? "late" : "",
      `<div class="entry-foot"><button class="status-chip" data-action="cycle" data-id="${esc(r.id)}" data-s="${esc(r.status)}" aria-label="Status ${esc(r.status)}, tap to change">
        <span class="pill">${r.status === "Signed off" ? icon("check", 14) : `<i class="dot"></i>`}${esc(r.status)}${icon("chevron", 14)}</span></button>${late ? lateTag() : ""}</div>`);
  }
  if (kind === "trips") {
    return card(`${thumb(kind)}${txt(esc(r.where), `${dayDate(r.date)} · ${esc(r.why)}`)}<span class="amt">${L.tripKm(r).toLocaleString()} km</span>`);
  }
  return card(`${thumb(kind, r.photos)}${txt(esc(r.supplier), `${dayDate(r.date)} · ${esc(r.category)}`)}<span class="amt">${money(r.amount)}</span>`);
}

function summary(kind) {
  const col = (value, label) => `<span class="sum-col"><b>${value}</b><small>${label}</small></span>`;
  if (kind === "trips") {
    const u = L.businessUse(doc.trips, doc.ute);
    return `<a class="summary" href="#/edit/ute/ute">
      ${col(`${(u.pct * 100).toFixed(1)}%`, "Business use")}${col(`${u.bizKm.toLocaleString()} km`, `Work km of ${u.totalKm.toLocaleString()}`)}
      <span class="sum-foot"><span>${icon("trips", 16)} ${esc(doc.ute.vehicle || "Your ute")}</span>
        <span class="sum-link">${doc.ute.startOdo == null ? "Set logbook start" : "Logbook"} ${icon("chevron", 16)}</span></span></a>`;
  }
  if (kind === "receipts") {
    const month = L.today().slice(0, 7);
    const mine = doc.receipts.filter((m) => m.date.startsWith(month));
    const total = mine.reduce((s, m) => s + (m.amount || 0), 0);
    const gst = mine.reduce((s, m) => s + L.gstOf(m.amount, m.hasGst), 0);
    return `<div class="summary">${col(money(total), "Spent this month")}${col(money(L.round2(gst)), "GST in it")}</div>`;
  }
  if (kind === "defects") {
    const list = forJob("defects");
    const n = (s) => list.filter((d) => d.status === s).length;
    return `<div class="summary">${col(n("Open"), "Open")}${col(n("Fixed"), "Fixed")}${col(n("Signed off"), "Signed off")}</div>`;
  }
  return "";
}

function jobCardRow(j) {
  const s = L.jobStats(doc, j.id);
  const prog = L.defectProgress(s);
  const cur = j.id === doc.currentJobId;
  const done = L.isFinished(j);
  const when = done ? `Finished ${L.niceDate(j.finishedAt)}` : j.startDate ? `Started ${L.niceDate(j.startDate)}` : "";
  return `<li class="card jcard ${cur ? "current" : ""}" data-job="${esc(j.id)}">
    <button class="jcard-main" data-action="pick-job" data-id="${esc(j.id)}" aria-label="${cur ? "Current job: " : "Switch to "}${esc(j.name)}">
      <span class="jcard-top"><span class="chip ${done ? "grey" : cur ? "gold" : "teal"}">${done ? "Finished" : cur ? "Current" : "Open"}</span>
        ${s.late ? lateTag(`${s.late} late`) : ""}${when ? `<span class="when">${when}</span>` : ""}</span>
      <span class="jcard-name">${j.photos?.length ? `<span class="thumb"><img data-photo="${esc(j.photos[0])}" alt=""></span>` : ""}<span><b>${esc(j.name)}</b>
      ${j.address ? `<span class="addr">${icon("pin", 15)}<span>${esc(j.address)}</span></span>` : ""}</span></span>
      <span class="jcard-counts"><span>${icon("diary", 15)}${plural(s.diaryDays, "diary day")}</span><span>${icon("defects", 15)}${plural(s.open, "open defect")}</span></span>
      ${prog === null ? "" : `<span class="prog"><span class="prog-bar"><span style="width:${Math.round(prog * 100)}%"></span></span>
        <span class="prog-lbl"><span>${s.signedOff} of ${plural(s.total, "defect")} signed off</span><span>${Math.round(prog * 100)}%</span></span></span>`}
    </button>
    <a class="icon-btn jcard-edit" href="#/edit/jobs/${esc(j.id)}" aria-label="Edit ${esc(j.name)}">${icon("edit", 18)}</a>
    ${done ? `<div class="jcard-acts"><button class="btn quiet sm" data-action="reopen-job" data-id="${esc(j.id)}">${icon("reopen", 18)} Reopen job</button></div>`
      : cur ? `<div class="jcard-acts"><button class="btn finish sm" data-action="finish-job" data-id="${esc(j.id)}">${icon("check", 18)} Finish job</button></div>` : ""}
  </li>`;
}

function jobsScreen() {
  const open = [...L.openJobs(doc.jobs)].sort((a, b) => a.name.localeCompare(b.name));
  const done = L.finishedJobs(doc.jobs);
  const addJob = `<a class="btn primary auto" href="#/edit/jobs/new">${icon("plus", 20)} Add a job</a>`;
  return `${bar("Jobs", { sub: `${open.length} open · ${done.length} finished` })}
    ${doc.jobs.length > 1 ? `<label class="search">${icon("search", 20)}<input type="search" id="job-search" placeholder="Search jobs or addresses" aria-label="Search jobs" autocomplete="off"></label>` : ""}
    ${open.length ? `<ul class="list jobs">${open.map(jobCardRow).join("")}</ul>`
      : doc.jobs.length ? emptyState("jobs", "No open jobs", "Every job is finished. Start a new one, or reopen one below.", addJob)
        : emptyState("jobs", "No jobs yet", "A job holds its own site diary and defects list.", addJob)}
    <p class="hint center" id="no-match" hidden>No jobs match that.</p>
    ${done.length ? `<details class="fold finished"><summary><span>Finished jobs</span><span class="count">${done.length}</span>${icon("down", 20)}</summary>
      <ul class="list jobs">${done.map(jobCardRow).join("")}</ul></details>` : ""}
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

const EMPTY_LIST = {
  diary: ["No diary days yet", "Jot down today's work, the weather and a photo. It takes a minute."],
  defects: ["No defects yet", "Snap a photo, say who fixes it and by when."],
  trips: ["No trips yet", "Log each work trip and your business use adds itself up."],
  receipts: ["No receipts yet", "Photograph a receipt and the GST is worked out for you."],
};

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
    : kind === "defects" && rows.length ? `<p class="hint">Tap a status: Open → Fixed → Signed off.</p>` : "";
  const [emptyTitle, emptyLine] = EMPTY_LIST[kind];
  return `${bar(area.title, { back: "#/", sub: area.perJob ? job?.name : "" })}
    ${rows.length ? summary(kind) : ""}${hint}
    ${rows.length ? `<ul class="list">${rows.map((r) => listItem(kind, r)).join("")}</ul>`
      : emptyState(kind, emptyTitle, closed ? "Nothing was added to this job." : emptyLine,
        closed ? "" : `<button class="btn primary auto" data-action="new" data-kind="${kind}">${icon("plus", 20)} Add a ${area.one.toLowerCase()}</button>`)}
    ${tabbar(kind === "trips" || kind === "receipts" ? "" : "home", closed ? "" : kind)}`;
}

// ---------------------------------------------------------------- forms
function fields(kind) {
  const rooms = uniq(doc.defects.map((d) => d.room));
  const whos = uniq(doc.defects.map((d) => d.who));
  const places = uniq(doc.trips.map((t) => t.where));
  const reasons = uniq(["Pick up materials", "Work on job", "Quote visit", "Dump site waste", ...doc.trips.map((t) => t.why)]);
  const suppliers = uniq(doc.receipts.map((m) => m.supplier));
  // One-tap buttons above a box: what was typed before on this job, most used first.
  const taps = (list, k, extra = () => ({})) => L.pastValues(list, k).map((p) => ({ label: p.value, set: { [k]: p.value, ...extra(p.latest) } }));
  const lastDiary = last(forJob("diary"));
  const crew = [...(lastDiary?.who ? [{ label: `Same crew as last time: ${lastDiary.who}`, set: { who: lastDiary.who } }] : []),
    ...L.pastValues(forJob("diary").flatMap((e) => L.crewNames(e.who).map((name) => ({ date: e.date, name }))), "name")
      .map((p) => ({ label: p.value, set: { who: p.value }, append: true }))];
  const jobOptions = [["", "No job"], ...[...doc.jobs].sort((a, b) => Number(L.isFinished(a)) - Number(L.isFinished(b)) || a.name.localeCompare(b.name)).map((j) => [j.id, j.name])];
  const F = {
    diary: [
      { k: "date", label: "Date", type: "date" },
      { k: "weather", label: "Weather", type: "chips", options: L.WEATHER },
      { k: "work", label: "Work done today", type: "area" },
      { k: "photos", label: "Photos", type: "photos" },
      { k: "who", label: "Who was on site", type: "text", taps: crew },
      { more: true, k: "hoursLost", label: "Hours lost", type: "num", step: "0.5" },
      { more: true, k: "instructions", label: "Client instructions / changes", type: "area" },
      { more: true, k: "delays", label: "Delays / problems", type: "area" },
      { more: true, k: "variation", label: "Variation needed?", type: "yesno" },
    ],
    defects: [
      { k: "room", label: "Room / area", type: "text", list: rooms, taps: taps(forJob("defects"), "room") },
      { k: "what", label: "What's wrong", type: "area" },
      { k: "photos", label: "Photos", type: "photos" },
      { k: "who", label: "Who fixes it", type: "text", list: whos, taps: taps(forJob("defects"), "who") },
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
      { k: "supplier", label: "Supplier", type: "text", list: suppliers, taps: taps(doc.receipts, "supplier", (m) => ({ category: m.category, hasGst: m.hasGst })) },
      { k: "category", label: "Category", type: "chips", options: L.CATS },
      { k: "hasGst", label: "Has GST?", type: "yesno" },
      { k: "jobId", label: "Job", type: "select", options: jobOptions },
      { more: true, k: "date", label: "Date", type: "date" },
      { more: true, k: "whatFor", label: "What for", type: "text" },
    ],
    jobs: [
      { k: "name", label: "Job name", type: "text" },
      { k: "client", label: "Client", type: "text" },
      { k: "address", label: "Site address", type: "text" },
      { k: "photos", label: "Photo of the house (optional)", type: "photos" },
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
  if (kind === "diary") {
    const todays = last(doc.diary.filter((e) => e.date === today));
    return { date: today, weather: todays?.weather || "Fine", hoursLost: 0, who: last(forJob("diary"))?.who || "", variation: false, photos: [] };
  }
  if (kind === "defects") {
    const no = Math.max(0, ...forJob("defects").map((d) => Number(d.no) || 0)) + 1;
    const same = nextDefect; nextDefect = {};
    return { no, foundOn: today, status: "Open", fixedOn: "", photos: [], ...same };
  }
  if (kind === "trips") return { date: today, odoStart: last(doc.trips, "odoEnd")?.odoEnd ?? null, odoEnd: null };
  if (kind === "receipts") return { date: today, category: last(doc.receipts)?.category || "Materials", hasGst: true, photos: [], jobId: doc.currentJobId || "" };
  if (kind === "jobs") return { startDate: today, photos: [] };
  return {};
}

function input(f, v) {
  const id = `f-${f.k}`;
  const list = f.list?.length ? ` list="${id}-list"` : "";
  const datalist = f.list?.length ? `<datalist id="${id}-list">${f.list.map((o) => `<option value="${esc(o)}">`).join("")}</datalist>` : "";
  if (f.type === "date") return `<input type="date" id="${id}" name="${f.k}" value="${esc(v)}">`;
  if (f.type === "num") {
    return `<input type="number" id="${id}" name="${f.k}" value="${esc(v)}" min="0" step="${f.step || "1"}" inputmode="${f.step ? "decimal" : "numeric"}">`;
  }
  if (f.type === "area") return `<textarea id="${id}" name="${f.k}" rows="3">${esc(v)}</textarea>`;
  if (f.type === "select") return `<select id="${id}" name="${f.k}">${f.options.map(([val, text]) => `<option value="${esc(val)}" ${val === (v ?? "") ? "selected" : ""}>${esc(text)}</option>`).join("")}</select>`;
  if (f.type === "chips" || f.type === "yesno") {
    const opts = f.type === "yesno" ? [["yes", "Yes"], ["no", "No"]] : f.options.map((o) => [o, o]);
    const cur = f.type === "yesno" ? (v ? "yes" : "no") : v;
    return `<div class="chips ${opts.length <= 3 ? "seg" : ""}" role="radiogroup" aria-labelledby="${id}">${opts.map(([val, text], i) =>
      `<input type="radio" id="${id}-${i}" name="${f.k}" value="${esc(val)}" ${val === cur ? "checked" : ""}><label for="${id}-${i}">${esc(text)}</label>`).join("")}</div>`;
  }
  if (f.type === "photos") {
    return `<div class="photos">${(v || []).map((pid) => `<div class="photo"><img data-photo="${esc(pid)}" alt="Photo">
      <button type="button" data-action="rm-photo" data-id="${esc(pid)}" aria-label="Remove photo"><span>${icon("x", 16)}</span></button></div>`).join("")}
      <label class="add-photo">${icon("camera", 26)}<span>Add photo</span><input class="vh" type="file" accept="image/*" capture="environment" data-action="add-photo"></label></div>`;
  }
  return `<input type="text" id="${id}" name="${f.k}" value="${esc(v)}"${list} autocomplete="off">${datalist}`;
}

function field(f, rec, errs) {
  const labelTag = ["chips", "yesno", "photos"].includes(f.type) ? `<div class="label" id="f-${f.k}">` : `<label for="f-${f.k}">`;
  const close = labelTag.startsWith("<div") ? "</div>" : "</label>";
  const taps = f.taps?.length ? `<div class="chips taps">${f.taps.map((t, i) =>
    `<button class="btn quiet sm" type="button" data-action="fill" data-k="${esc(f.k)}" data-i="${i}">${esc(t.label)}</button>`).join("")}</div>` : "";
  return `<div class="field ${errs[f.k] ? "bad" : ""}">${labelTag}${esc(f.label)}${close}${taps}${input(f, rec[f.k])}
    ${errs[f.k] ? `<div class="err">${esc(errs[f.k])}</div>` : ""}</div>`;
}

function formScreen(kind, id, errs = {}) {
  const r = `#/edit/${kind}/${id}`;
  if (!draft || draft.route !== r) {
    const existing = kind === "ute" ? doc.ute : doc[kind].find((x) => x.id === id);
    if (id !== "new" && !existing) return `${bar("Not found", { back: "#/" })}${emptyState("search", "That item has gone", "It may have been deleted on another phone.")}`;
    draft = { route: r, kind, rec: structuredClone(existing || defaults(kind)), dirty: false };
  }
  const fs = fields(kind);
  const main = fs.filter((f) => !f.more);
  const more = fs.filter((f) => f.more);
  const moreOpen = more.some((f) => errs[f.k]);
  const isNew = id === "new";
  const backTo = kind === "jobs" ? "#/jobs" : kind === "ute" ? "#/list/trips" : `#/list/${kind}`;
  return `${bar(isNew ? `New ${AREAS[kind].one.toLowerCase()}` : AREAS[kind].one, { back: backTo, sub: AREAS[kind].perJob ? currentJob()?.name : "" })}
    <form id="form" novalidate>
      <div class="card form-card">${kind === "trips" && isNew ? pastTripButtons() : ""}${main.map((f) => field(f, draft.rec, errs)).join("")}
      ${more.length ? `<details class="fold more" ${moreOpen ? "open" : ""}><summary><span>More details</span>${icon("down", 20)}</summary>${more.map((f) => field(f, draft.rec, errs)).join("")}</details>` : ""}</div>
      ${kind === "defects" ? `<button class="btn quiet" type="button" data-action="save-another">${icon("plus", 18)} Save &amp; add another in this room</button>` : ""}
      ${!isNew && kind !== "ute" ? `<button class="btn text" type="button" data-action="delete">${icon("trash", 18)} Delete this ${AREAS[kind].one.toLowerCase()}</button>` : ""}
      <div class="savebar"><button class="btn primary" type="submit">${icon("check", 20)} Save</button></div>
    </form>`;
}

/** "Same trip as last time" buttons: one tap fills where, why and the odometer end from the previous run. */
function pastTripButtons() {
  const past = L.pastTrips(doc.trips);
  if (!past.length) return "";
  return `<div class="field"><div class="label">Same trip as before?</div><div class="chips">${past.map((t, i) =>
    `<button class="btn quiet sm" type="button" data-action="use-trip" data-i="${i}">${esc(t.where)} · ${t.km.toLocaleString()} km</button>`).join("")}</div></div>`;
}

let nextDefect = {}; // room and trade carried into the next defect after "Save & add another"

function fillField(k, i) {
  const tap = fields(draft.kind).find((f) => f.k === k)?.taps?.[i];
  if (!tap) return;
  const rec = readForm();
  const have = L.crewNames(rec[k]);
  const set = tap.append && have.length ? { [k]: have.includes(tap.set[k]) ? rec[k] : `${rec[k]}, ${tap.set[k]}` } : tap.set;
  draft = { ...draft, rec: { ...rec, ...set }, dirty: true };
  render();
}

function useTrip(i) {
  const t = L.pastTrips(doc.trips)[i];
  if (!t) return;
  const rec = readForm();
  const odoEnd = typeof rec.odoStart === "number" ? rec.odoStart + t.km : rec.odoEnd;
  draft = { ...draft, rec: { ...rec, where: t.where, why: t.why || rec.why, odoEnd }, dirty: true };
  render();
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

async function saveForm(another = false) {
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
  if (another) {
    nextDefect = { room: rec.room, who: rec.who };
    draft = null;
    return location.hash === "#/edit/defects/new" ? render() : go("#/edit/defects/new");
  }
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
const CALC_GROUPS = [["Concrete", ["concreteSlab", "concreteFooting", "concretePiers", "concreteSteps"]],
  ["Carpentry", ["wallFraming", "spacing", "stairs", "decking", "roofPitch", "balusters", "checkSquare"]],
  ["Walls and finishes", ["paint", "bricks", "tiles"]], ["Outdoor", ["fencing", "retainingWall", "bulkFill", "fall"]]];
const CALC_ICONS = { concreteSlab: "layers", concreteFooting: "footing", concretePiers: "cylinder", concreteSteps: "steps", stairs: "stairs",
  decking: "deck", roofPitch: "pitch", balusters: "fence", paint: "roller", bricks: "brick", wallFraming: "fence", spacing: "deck",
  checkSquare: "pitch", tiles: "brick", fencing: "fence", retainingWall: "layers", bulkFill: "layers", fall: "pitch" };
const calcIcon = (id) => CALC_ICONS[id] || "calcs";


function calcsScreen() {
  const job = currentJob();
  const saved = job ? L.calcsForJob(doc, job.id) : [];
  const grouped = CALC_GROUPS.flatMap(([, ids]) => ids);
  const groups = [...CALC_GROUPS, ["More", CALCS.map((c) => c.id).filter((id) => !grouped.includes(id))]]
    .map(([name, ids]) => [name, ids.map(findCalc).filter(Boolean)]).filter(([, list]) => list.length);
  const savedHtml = job ? `<h2 class="sec-h">Saved for ${esc(job.name)}</h2>
    ${saved.length ? `<ul class="list group card">${saved.map((c) => `<li class="row-wrap"><a class="row" href="#/calc/${esc(c.calcId)}/${esc(c.id)}">${tile(calcIcon(c.calcId))}
      <span class="txt"><span class="t one">${esc(c.name)}<span class="soft"> · ${stampDate(c.savedAt)}</span></span><span class="s">${esc(c.summary)}</span></span></a>
      <button class="icon-btn quiet" data-action="rm-calc" data-id="${esc(c.id)}" aria-label="Delete saved ${esc(c.name)}">${icon("trash", 20)}</button></li>`).join("")}</ul>`
      : `<div class="card empty-row">${tile("calcs")}<span class="txt"><span class="t">Nothing saved yet</span><span class="s">Open a calc and tap "Save to job".</span></span>
        <a class="btn quiet sm" href="#/calc/${esc(CALCS[0].id)}">Try one</a></div>`}` : "";
  return `${bar("Calcs", { sub: "Answers update as you type" })}${savedHtml}
    ${groups.map(([name, list]) => `<h2 class="sec-h">${esc(name)}</h2><ul class="list group card">${list.map((c) => `<li><a class="row" href="#/calc/${c.id}">${tile(calcIcon(c.id))}
      <span class="txt"><span class="t">${esc(c.name)}</span><span class="s">${esc(c.description)}</span></span>${icon("chevron", 18)}</a></li>`).join("")}</ul>`).join("")}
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
  if (calc.fields.some((fl) => fl.required && inputs[fl.key] === undefined)) return `<p class="calc-wait">${icon("calcs", 20)}<span>Type your sizes above. The answer shows here as you type.</span></p>`;
  const r = runCalc(calc, inputs);
  if (!r.ok) return `<p class="err">${esc(r.error)}</p>`;
  const { key, rest } = L.resultParts(r.lines);
  const drawing = drawCalc(calc.id, withDefaults(calc, inputs), r.raw);
  return `<div class="calc-result"><small>Answer</small><b>${esc(key)}</b>${rest.length ? `<ul>${rest.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div>
    ${r.warnings.map((w) => `<p class="err">${esc(w)}</p>`).join("")}
    ${drawing ? `<figure class="card dg-card">${drawing}</figure>` : ""}
    ${r.table?.rows.length ? `<div class="card table-card"><table class="calc-table"><thead><tr>${r.table.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${r.table.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}`;
}

function calcScreen(id, savedId) {
  const calc = findCalc(id);
  if (!calc) return `${bar("Not found", { back: "#/calcs" })}${emptyState("calcs", "That calc has gone", "Pick another one from the Calcs list.", `<a class="btn primary auto" href="#/calcs">All calcs</a>`)}`;
  const saved = savedId ? doc.calcs.find((c) => c.id === savedId) : null;
  const inputs = (saved && toMm(saved.inputs)) || Object.fromEntries(calc.fields.filter((fl) => fl.default !== undefined).map((fl) => [fl.key, fl.default]));
  const job = currentJob();
  const field = (fl) => {
    const v = inputs[fl.key];
    if (fl.options) {
      return `<div class="calc-field"><div class="label" id="c-${fl.key}">${esc(fl.label)}</div><div class="chips seg" role="radiogroup" aria-labelledby="c-${fl.key}">
        ${fl.options.map(([val, text], i) => `<input type="radio" id="c-${fl.key}-${i}" name="${fl.key}" value="${esc(val)}" ${val === (v ?? fl.default) ? "checked" : ""}>
        <label for="c-${fl.key}-${i}">${esc(text)}</label>`).join("")}</div></div>`;
    }
    return `<div class="calc-field"><label for="c-${fl.key}">${esc(fl.label)}${fl.required ? "" : ` <small>optional</small>`}</label>
      <div class="unit-input"><input type="text" inputmode="decimal" autocomplete="off" id="c-${fl.key}" name="${fl.key}" value="${esc(v ?? "")}">
      <span>${esc(fl.unit || "")}</span></div></div>`;
  };
  return `${bar(calc.name, { back: "#/calcs", sub: saved ? `Saved ${stampDate(saved.savedAt)}` : "" })}
    <form id="calc-form" class="card calc-card" data-calc="${esc(calc.id)}" novalidate>${calc.fields.map(field).join("")}</form>
    <div id="calc-out" aria-live="polite">${calcResults(calc, inputs)}</div>
    ${job && !L.isFinished(job) ? `<button class="btn primary gap-top" data-action="save-calc" data-id="${esc(calc.id)}">Save to job: ${esc(job.name)}</button>` : ""}
    <p class="hint foot">${esc(calc.notes)}</p>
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
  const local = store.kind === "local";
  return `${bar("More")}<section class="menu">
    <div class="card acct"><span class="avatar">${icon("user", 24)}</span>
      <span class="txt"><span class="t">${local ? "Demo mode" : esc(who || "Signed in")}</span><span class="s">${DEMO ? "Sample jobs. Nothing goes to Google Drive." : local ? "Saved on this phone only." : `${esc(store.status())}.`}</span></span>
      ${local ? "" : `<button class="btn quiet sm" data-action="signout">Sign out</button>`}</div>
    ${DEMO ? `<h2 class="sec-h">Excel in and out</h2>
    <ul class="list group card">${exports.map((x) => { const [name, sub] = x.label.split(": "); return `<li><a class="row locked" href="${esc(CONFIG.shopUrl)}" target="_blank" rel="noopener">${tile("sheet")}
      <span class="txt"><span class="t">${esc(name)}</span><span class="s one">${esc(sub || "Excel file")}</span></span>${icon("lock", 18)}</a></li>`; }).join("")}</ul>
    <p class="hint">Excel export and import are in the full app.</p>` : `<h2 class="sec-h">Export to Excel</h2>
    <ul class="list group card">${exports.map((x, i) => { const [name, sub] = x.label.split(": "); return `<li><button class="row" data-action="export" data-i="${i}">${tile("sheet")}
      <span class="txt"><span class="t">${esc(name)}</span><span class="s one">${esc(sub || "Excel file")}</span></span>${icon("download", 20)}</button></li>`; }).join("")}</ul>
    <p class="hint">Same layout as the Tradie Desk Excel packs.</p>
    <h2 class="sec-h">Import from Excel</h2>
    <ul class="list group card"><li><label class="row">${tile("upload")}<span class="txt"><span class="t">Choose an Excel file</span>
      <span class="s">A Site Diary &amp; Defects, Ute Logbook or Bookkeeping pack.</span></span>${icon("chevron", 18)}<input class="vh" type="file" accept=".xlsx" data-action="import"></label></li></ul>
    <p class="hint">Rows you already have are skipped.</p>`}
    <h2 class="sec-h">About</h2>
    <ul class="list group card"><li><a class="row" href="privacy.html">${tile("shield")}<span class="txt"><span class="t">Privacy</span>
      <span class="s">We hold none of your data.</span></span>${icon("chevron", 18)}</a></li></ul>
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
let lastAttn; // Home's backup banner only redraws with Home, so redraw it when the sign-in state flips
function showStatus() {
  const attn = Boolean(store.needsReconnect?.());
  const was = lastAttn;
  lastAttn = attn;
  if (doc && was !== undefined && was !== attn && (location.hash === "" || location.hash === "#/")) return render();
  const el = document.getElementById("status");
  if (el) { el.textContent = store.status(); el.parentElement.classList.toggle("attn", attn); }
}

async function start(kind) {
  store ??= openStorage(kind, showStatus);
  doc = { ...EMPTY, ...((await store.load()) || {}) };
}

async function signIn(kind) {
  try {
    app.innerHTML = loadingHtml("Connecting…");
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
  const [, page, kind, rawId] = (location.hash || "#/").split("/");
  let id;
  try { id = rawId && decodeURIComponent(rawId); } catch { return location.replace("#/"); } // mangled address
  if (!page) app.innerHTML = homeScreen();
  else if (page === "add") app.innerHTML = addScreen();
  else if (page === "menu") app.innerHTML = menuScreen();
  else if (page === "jobs") app.innerHTML = jobsScreen();
  else if (page === "calcs") app.innerHTML = calcsScreen();
  else if (page === "calc" && kind) app.innerHTML = calcScreen(kind, id);
  else if (page === "list" && ["diary", "defects", "trips", "receipts"].includes(kind)) {
    if (AREAS[kind].perJob && !currentJob()) { toast("Pick or add a job first"); return location.replace("#/jobs"); }
    app.innerHTML = listScreen(kind);
  } else if (page === "edit" && AREAS[kind] && id) app.innerHTML = formScreen(kind, id, errs);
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
  if (action === "use-trip") return useTrip(Number(el.dataset.i));
  if (action === "fill") return fillField(el.dataset.k, Number(el.dataset.i));
  if (action === "save-another") return saveForm(true);
  if (action === "hide-install") { try { localStorage.setItem(INSTALL_KEY, "1"); } catch { /* private mode: card comes back next open */ } return render(); }
  if (action === "rm-photo") {
    draft = { ...draft, rec: { ...readForm(), photos: draft.rec.photos.filter((p) => p !== el.dataset.id) }, dirty: true };
    return render();
  }
  if (action === "finish-job") return finishJob(el.dataset.id);
  if (action === "reopen-job") return reopenJob(el.dataset.id);
  if (action === "delete") return deleteRecord();
  if (action === "save-calc") return saveCalc(el.dataset.id);
  if (action === "rm-calc") return deleteCalc(el.dataset.id);
  if (action === "export" && !DEMO) return download(buildExports(doc)[Number(el.dataset.i)]);
  if (action === "signout") return signOut();
  if (action === "reconnect" && store.needsReconnect?.()) {
    return store.reconnect().then(() => toast("Reconnected")).catch(() => toast("Couldn't reconnect. Try again."));
  }
});

app.addEventListener("change", (e) => {
  const action = e.target.dataset.action;
  const file = e.target.files?.[0];
  if (action === "add-photo" && file) addPhoto(file);
  else if (action === "import" && file && !DEMO) doImport(file);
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

/** The free demo: sample jobs in their own box on this phone, with a strip across the top pointing at the shop. */
async function bootDemo() {
  try {
    store = openDemoStorage();
    doc = { ...EMPTY, ...((await store.load()) || demoDoc(L.today())) };
    if (!doc.savedAt) {
      await store.putPhoto(HOUSE_PHOTO, await drawHouse());
      await commit(doc);
    }
  } catch (err) {
    console.error("Demo couldn't start", err);
    app.innerHTML = `<p class="err">The demo couldn't start in this browser. Try turning off private browsing.</p>`;
    return;
  }
  app.insertAdjacentHTML("beforebegin", `<a class="demo-bar" href="${esc(CONFIG.shopUrl)}" target="_blank" rel="noopener"><span><b>Demo</b> with sample jobs. Nothing is saved to Drive.</span><span class="demo-buy">Get the full app</span></a>`);
  render();
}

async function boot() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Offline mode not available", e));
  if (DEMO) return bootDemo();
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
