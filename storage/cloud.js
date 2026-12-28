// Wraps a remote adapter (Google Drive or OneDrive) with the local IndexedDB copy:
// every save lands on the phone first, then is pushed to the customer's own drive.
// Works offline; pushes again when signal comes back.
import { createLocalBackend, kvGet, kvSet } from "./local.js";

export class NeedsSignIn extends Error {}

const RETRY_MS = 60000;
const PUSH_DELAY_MS = 2000;
const MIRROR_GAP_MS = 120000; // job folder copies: at most once every 2 minutes, unless forced

/**
 * remote = { kind, label, signIn(interactive) -> {name,email}, readData() -> doc|null,
 *            writeData(doc), writePhoto(id, blob), readPhoto(id) -> blob|null, signOut(),
 *            mirror?(doc, synced) -> { synced, ok } (optional: readable job folders) }
 */
export function createCloudBackend(remote, onStatus = () => {}) {
  const local = createLocalBackend();
  let state = "saved";
  let timer = null;
  let pushing = null;
  let mirrorTimer = null;
  let mirroring = null;
  let lastMirror = 0;
  let mirrorOk = false;
  let mirrorAgain = false;

  const setState = (s) => { state = s; onStatus(s); };
  const pending = async () => (await kvGet("pendingPhotos")) || [];

  async function pushNow() {
    clearTimeout(timer);
    const dirty = await kvGet("dirty");
    if (!dirty && !(await pending()).length) { scheduleMirror(); return setState("saved"); }
    setState("saving");
    try {
      for (const id of await pending()) {
        const blob = await local.getPhoto(id);
        if (blob) await remote.writePhoto(id, blob);
        await kvSet("pendingPhotos", (await pending()).filter((p) => p !== id));
      }
      const doc = await local.load();
      if (doc) await remote.writeData(doc);
      // Only clear if nothing newer was saved while we were uploading.
      if ((await kvGet("dirty")) === dirty) await kvSet("dirty", null);
      setState("saved");
      scheduleMirror();
    } catch (err) {
      console.warn("Tradie Desk sync failed", err);
      setState(err instanceof NeedsSignIn ? "signin" : navigator.onLine ? "error" : "offline");
      if (!(err instanceof NeedsSignIn)) timer = setTimeout(push, RETRY_MS);
    }
  }

  function push() {
    pushing ??= pushNow().finally(() => { pushing = null; });
    return pushing;
  }

  // The job folders are only a readable copy: failures are logged and retried, never shown or allowed to block saving.
  function scheduleMirror(force = false) {
    if (!remote.mirror) return;
    clearTimeout(mirrorTimer);
    mirrorTimer = setTimeout(mirror, force ? 0 : Math.max(0, lastMirror + MIRROR_GAP_MS - Date.now()));
  }

  function mirror() {
    if (mirroring) { mirrorAgain = true; return mirroring; } // a newer change arrived mid-copy: go again after
    mirroring = (async () => {
      lastMirror = Date.now();
      const doc = await local.load();
      if (!doc) return;
      const res = await remote.mirror(doc, (await kvGet("mirrorSynced")) || {});
      await kvSet("mirrorSynced", res.synced);
      mirrorOk = res.ok;
      if (!res.ok) scheduleMirror();
      onStatus(state);
    })().catch((err) => { mirrorOk = false; console.warn("Tradie Desk folder copy failed", err); scheduleMirror(); })
      .finally(() => {
        mirroring = null;
        if (mirrorAgain) { mirrorAgain = false; scheduleMirror(true); }
      });
    return mirroring;
  }

  /** Push now, then bring the job folders up to date straight away (finish/reopen, app going to background). */
  const flush = () => push().then(() => (state === "saved" ? scheduleMirror(true) : undefined));

  window.addEventListener("online", () => push());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && navigator.onLine) flush();
  });

  return {
    kind: remote.kind,
    label: remote.label,
    signIn: () => remote.signIn(true),
    async reconnect() {
      await remote.signIn(true);
      await push();
    },
    async load() {
      const mine = await local.load();
      try {
        await remote.signIn(false);
        const theirs = await remote.readData();
        const dirty = await kvGet("dirty");
        if (theirs && (!mine || (!dirty && (theirs.savedAt || 0) > (mine.savedAt || 0)))) {
          // shortcut: whole-file last-save-wins; two phones editing at once can overwrite each other. Merge per record in v2.
          await local.save(theirs);
          setState("saved");
          scheduleMirror();
          return theirs;
        }
        if (dirty) push();
        else scheduleMirror();
      } catch (err) {
        console.warn("Tradie Desk could not read the cloud copy", err);
        setState(err instanceof NeedsSignIn ? "signin" : "offline");
      }
      return mine;
    },
    async save(doc) {
      await local.save(doc);
      await kvSet("dirty", doc.savedAt || Date.now());
      mirrorOk = false;
      clearTimeout(timer);
      timer = setTimeout(push, PUSH_DELAY_MS);
    },
    async putPhoto(id, blob) {
      await local.putPhoto(id, blob);
      await kvSet("pendingPhotos", [...(await pending()), id]);
    },
    async getPhoto(id) {
      const mine = await local.getPhoto(id);
      if (mine) return mine;
      try {
        const blob = await remote.readPhoto(id);
        if (blob) await local.putPhoto(id, blob);
        return blob;
      } catch (err) {
        console.warn("Photo not available offline", err);
        return null;
      }
    },
    flush,
    status: () => ({
      saved: `Saved to ${remote.label}${mirrorOk ? " · job folders up to date" : ""}`,
      saving: "Saving…",
      offline: "No signal: saved on phone, will sync",
      error: `Couldn't reach ${remote.label}: will retry`,
      signin: `Tap to reconnect ${remote.label}`,
    })[state],
    needsReconnect: () => state === "signin",
    signOut: () => remote.signOut(),
  };
}
