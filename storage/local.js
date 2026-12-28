// IndexedDB backend: everything stays on this device. Also the offline cache for the cloud backends.
const DB_NAME = "tradie-desk";
const DOC_KEY = "doc";

let dbPromise = null;
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("kv");
      req.result.createObjectStore("photos");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Save was cancelled — the phone may be out of space"));
  });
}

export const kvGet = (key) => run("kv", "readonly", (s) => s.get(key));
export const kvSet = (key, value) => run("kv", "readwrite", (s) => s.put(value, key));

export function createLocalBackend() {
  return {
    kind: "local",
    label: "Saved on this phone",
    async signIn() { return null; },
    load: () => kvGet(DOC_KEY),
    save: (doc) => kvSet(DOC_KEY, doc),
    putPhoto: (id, blob) => run("photos", "readwrite", (s) => s.put(blob, id)),
    getPhoto: (id) => run("photos", "readonly", (s) => s.get(id)),
    status: () => "Saved on this phone",
    async signOut() {},
  };
}
