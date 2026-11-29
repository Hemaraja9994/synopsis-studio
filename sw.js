/* Synopsis Studio service worker: offline app shell + cached libraries */
const VERSION = "ss-v2.0.1";
const SHELL = [
  "/", "/index.html", "/styles.css", "/app.js", "/data.js", "/data-tools.js", "/manifest.webmanifest",
  "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png", "/icons/favicon-64.png",
  "/vendor/jszip.min.js", "/vendor/jspdf.umd.min.js", "/vendor/jspdf.plugin.autotable.min.js"
];
const LAZY = ["/vendor/pdf.min.js", "/vendor/pdf.worker.min.js", "/vendor/mammoth.browser.min.js",
  "/vendor/tesseract.min.js", "/vendor/tesseract.worker.min.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() =>
    caches.open(VERSION).then(c => Promise.allSettled(LAZY.map(u => c.add(u))))));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== "ss-runtime").map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("message", e => { if (e.data === "skipWaiting") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Pages: network first so updates arrive, cache as fallback for offline use
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put("/index.html", copy)); return r; })
      .catch(() => caches.match("/index.html")));
    return;
  }
  // Same-origin assets: cache first
  if (url.origin === location.origin) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return r;
    })));
    return;
  }
  // Fonts, OCR engine and language data: cache after first download
  if (/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net|tessdata\.projectnaptha\.com/.test(url.host)) {
    e.respondWith(caches.open("ss-runtime").then(c => c.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok || r.type === "opaque") c.put(req, r.clone());
      return r;
    }))));
  }
});
