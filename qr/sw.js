// 前のURL（diet-log/qr/）は閉じた。前に開いた携帯に残っている保存分を消して、もう開けないようにするためだけのファイル。
// 今のアプリは _qr/（公開先は moji-qr.pages.dev）。このファイルは消さない
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("qr-")) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url).catch(() => {});
})()));
