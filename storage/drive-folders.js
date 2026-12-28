// Google Drive job folders: a readable copy of each job (Excel file + named photos) under "Tradie Desk/Jobs".
// The data file stays the source of truth. Files are tagged with appProperties (hidden labels), so they are
// found again by tag, updated in place and renamed rather than duplicated. Nothing here ever deletes.
import * as L from "../logic.js";
import { NeedsSignIn } from "./cloud.js";

const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const SAFE_ID = /^[\w-]{1,100}$/; // tag values go into a Drive query, so only plain ids are allowed
const ROOT_FILES = { ute: "Ute Logbook.xlsx", money: "Money Out.xlsx" };

/**
 * call(url, opts) -> Response (throws on error), appFolder() -> "Tradie Desk" folder id,
 * photoSourceId(photoId) -> id of the app's own stored photo or null.
 */
export function createDriveFolders({ call, appFolder, photoSourceId }) {
  const cache = new Map(); // "parent|key=value" -> { id, name }
  const json = (body) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  async function list(parent, extra = "") {
    const q = `'${parent}' in parents and trashed=false${extra}`;
    const res = await call(`${API}?q=${encodeURIComponent(q)}&fields=files(id,name,appProperties)&pageSize=1000&spaces=drive`);
    return (await res.json()).files || [];
  }

  async function tagged(parent, key, value) {
    if (!SAFE_ID.test(value)) throw new Error(`Unusable id for Drive: ${value}`);
    const k = `${parent}|${key}=${value}`;
    if (!cache.has(k)) {
      const [hit] = await list(parent, ` and appProperties has { key='${key}' and value='${value}' }`);
      if (hit) cache.set(k, { id: hit.id, name: hit.name });
    }
    return [k, cache.get(k)];
  }

  async function rename(k, hit, name) {
    if (hit.name === name) return;
    await call(`${API}/${hit.id}`, { method: "PATCH", ...json({ name }) });
    cache.set(k, { ...hit, name });
  }

  /** Finds (by tag) or makes a folder or file, keeping its name up to date. Returns its id. */
  async function ensure(parent, key, value, name, mimeType) {
    const [k, hit] = await tagged(parent, key, value);
    if (hit) { await rename(k, hit, name); return hit.id; }
    const made = await (await call(API, { method: "POST",
      ...json({ name, parents: [parent], mimeType, appProperties: { [key]: value } }) })).json();
    cache.set(k, { id: made.id, name });
    return made.id;
  }

  async function putFile(parent, key, value, name, bytes) {
    const id = await ensure(parent, key, value, name, XLSX_TYPE);
    await call(`${UPLOAD}/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": XLSX_TYPE }, body: bytes });
  }

  /** Copies each photo into the job's Photos folder once (copy happens inside Drive, nothing re-uploaded from the phone). */
  async function putPhotos(parent, photos) {
    const have = new Map((await list(parent)).filter((f) => f.appProperties?.tdPhoto).map((f) => [f.appProperties.tdPhoto, f]));
    for (const { photoId, name } of photos) {
      if (!SAFE_ID.test(photoId)) continue;
      const hit = have.get(photoId);
      if (hit) { await rename(`${parent}|tdPhoto=${photoId}`, hit, name); continue; }
      const src = await photoSourceId(photoId);
      // shortcut: a photo missing from Drive is skipped until that job changes again; fine while pushes run before copies.
      if (!src) { console.warn("Tradie Desk: photo not in Drive yet, skipped", photoId); continue; }
      await call(`${API}/${src}/copy`, { method: "POST", ...json({ name, parents: [parent], appProperties: { tdPhoto: photoId } }) });
    }
  }

  async function writeJob(doc, job, bytes) {
    const jobs = await ensure(await appFolder(), "td", "jobs", "Jobs", FOLDER);
    const folder = await ensure(jobs, "tdJob", job.id, L.jobFolderName(job), FOLDER);
    await putFile(folder, "td", "xlsx", L.jobXlsxName(job), bytes);
    await putPhotos(await ensure(folder, "td", "photos", "Photos", FOLDER), L.jobPhotoNames(doc, job.id));
  }

  /**
   * Brings every changed copy up to date. build(doc, key) -> xlsx bytes (key = job id, "ute" or "money").
   * Returns { synced, ok }: synced = fingerprints now in Drive; ok = false if anything failed (retry later).
   */
  async function sync(doc, synced = {}, build) {
    const prints = L.mirrorFingerprints(doc);
    let next = synced;
    let ok = true;
    for (const key of L.changedMirrors(doc, synced)) {
      try {
        const job = doc.jobs.find((j) => j.id === key);
        if (job) await writeJob(doc, job, build(doc, key));
        else await putFile(await appFolder(), "td", key, ROOT_FILES[key], build(doc, key));
        next = { ...next, [key]: prints[key] };
      } catch (err) {
        ok = false;
        console.warn("Tradie Desk: job folder copy failed, will retry", key, err);
        if (err instanceof NeedsSignIn) break;
      }
    }
    return { synced: next, ok };
  }

  return { sync };
}
