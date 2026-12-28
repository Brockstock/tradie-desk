// Offline: keep the app's own files on the phone. Bump VERSION whenever any file below changes.
const VERSION = "td-v19";
const FILES = ["./", "index.html", "privacy.html", "styles.css", "app.js", "logic.js", "excel.js", "config.js", "licence.js", "calc.js", "calc-draw.js", "demo.js", "icons.js",
  "storage/index.js", "storage/local.js", "storage/cloud.js", "storage/google.js", "storage/microsoft.js", "storage/drive-folders.js",
  "vendor/xlsx.full.min.js", "vendor/msal-browser.min.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Own files: cache first. Google / Microsoft calls go straight to the network (never cached).
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
