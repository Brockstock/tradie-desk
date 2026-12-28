// Google Drive adapter. Permission asked: drive.file = only files this app made, plus basic profile.
// Files live in a "Tradie Desk" folder in the customer's own Drive.
import { NeedsSignIn } from "./cloud.js";
import { createDriveFolders } from "./drive-folders.js";
import { mirrorBytes } from "../excel.js";

const SCOPES = "https://www.googleapis.com/auth/drive.file openid email profile";
const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";
const DATA_FILE = "tradie-desk-data.json";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("Couldn't load Google sign-in. Check your signal."));
    document.head.append(s);
  });
}

export function createGoogleRemote(clientId) {
  let token = null;
  let expiresAt = 0;
  let client = null;
  let pending = { resolve() {}, reject() {} }; // the sign-in currently waiting for Google's answer
  const ids = new Map(); // "parent/name" -> Drive file id

  async function getClient() {
    if (client) return client;
    if (!window.google?.accounts?.oauth2) await loadScript("https://accounts.google.com/gsi/client");
    client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      callback: (r) => (r.error ? pending.reject(new Error(r.error_description || r.error)) : pending.resolve(r)),
      error_callback: (e) => pending.reject(new Error(e.message || e.type || "Google sign-in was closed")),
    });
    return client;
  }

  async function requestToken() {
    const c = await getClient();
    const res = await new Promise((resolve, reject) => {
      pending = { resolve, reject };
      c.requestAccessToken({ prompt: "" });
    });
    token = res.access_token;
    expiresAt = Date.now() + (Number(res.expires_in) - 60) * 1000;
  }

  async function call(url, opts = {}) {
    // shortcut: Google browser tokens last ~1 hour with no silent refresh; the user taps "reconnect". A tiny token server fixes this (v2).
    if (!token || Date.now() > expiresAt) throw new NeedsSignIn("Google sign-in expired");
    const res = await fetch(url, { ...opts, headers: { ...opts.headers, Authorization: `Bearer ${token}` } });
    if (res.status === 401) { token = null; throw new NeedsSignIn("Google sign-in expired"); }
    if (!res.ok) throw new Error(`Google Drive said ${res.status}`);
    return res;
  }

  // Names are our own constants or random ids, so they are safe inside the query string.
  async function find(name, parent, create = false, mimeType) {
    const key = `${parent}/${name}`;
    if (ids.has(key)) return ids.get(key);
    const q = `name='${name}' and trashed=false and '${parent}' in parents` + (mimeType ? ` and mimeType='${mimeType}'` : "");
    const found = await (await call(`${API}?q=${encodeURIComponent(q)}&fields=files(id)&spaces=drive`)).json();
    let id = found.files?.[0]?.id;
    if (!id && create) {
      const made = await call(API, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, parents: [parent], ...(mimeType && { mimeType }) }) });
      id = (await made.json()).id;
    }
    if (id) ids.set(key, id);
    return id;
  }

  const folder = () => find("Tradie Desk", "root", true, FOLDER);
  const photoFolder = async () => find("Photos", await folder(), true, FOLDER);

  async function write(name, parent, body, type) {
    const id = await find(name, parent, true);
    await call(`${UPLOAD}/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": type }, body });
  }

  async function read(name, parent) {
    const id = await find(name, parent);
    return id ? call(`${API}/${id}?alt=media`) : null;
  }

  const folders = createDriveFolders({
    call, appFolder: folder,
    photoSourceId: async (id) => (await find(`photo-${id}.jpg`, await photoFolder())) || null,
  });

  return {
    kind: "google",
    label: "Google Drive",
    async signIn(interactive) {
      if (!token || Date.now() > expiresAt) {
        if (!interactive) throw new NeedsSignIn("Google sign-in needed");
        await requestToken();
      }
      const me = await (await call("https://www.googleapis.com/oauth2/v3/userinfo")).json();
      await folder();
      return { name: me.name || "", email: me.email || "" };
    },
    async readData() {
      const res = await read(DATA_FILE, await folder());
      return res ? res.json() : null;
    },
    writeData: async (doc) => write(DATA_FILE, await folder(), JSON.stringify(doc), "application/json"),
    writePhoto: async (id, blob) => write(`photo-${id}.jpg`, await photoFolder(), blob, "image/jpeg"),
    async readPhoto(id) {
      const res = await read(`photo-${id}.jpg`, await photoFolder());
      return res ? res.blob() : null;
    },
    mirror: (doc, synced) => folders.sync(doc, synced, mirrorBytes),
    async signOut() {
      if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {});
      token = null;
    },
  };
}
