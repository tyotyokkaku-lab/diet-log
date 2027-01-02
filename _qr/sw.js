// 圏外でも開けるようにする。直したら CACHE の番号を上げる（全ファイルを取り直し、次に開いたときに新しくなる）
const CACHE = "qr-3";
const FILES = ["./", "app.js", "qrcode-generator-2.0.4.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith("qr-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(req.mode === "navigate" ? "./" : req, { ignoreSearch: true }))
    .then(r => r || fetch(req)));
});
