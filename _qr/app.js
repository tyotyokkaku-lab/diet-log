"use strict";
const APP_VERSION = "2027-01-02a"; // 直したら sw.js の CACHE と一緒に上げる
const $ = id => document.getElementById(id);
const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

// 日本語も絵文字も読めるように UTF-8 で入れる
qrcode.stringToBytes = s => Array.from(new TextEncoder().encode(s));

function makeQR(text) {
  // ふだんは汚れに強めの M。入りきらないときだけ L
  for (const level of ["M", "L"]) {
    try {
      const q = qrcode(0, level);
      q.addData(text, "Byte");
      q.make();
      return q;
    } catch (e) { /* 入りきらない */ }
  }
  return null;
}

function draw(q) {
  const n = q.getModuleCount(), quiet = 4, all = n + quiet * 2;
  const cell = Math.max(4, Math.ceil(1000 / all));
  const c = document.createElement("canvas");
  c.width = c.height = all * cell;
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#000";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (q.isDark(y, x)) g.fillRect((x + quiet) * cell, (y + quiet) * cell, cell, cell);
  }
  return c.toDataURL("image/png");
}

function toFile(url) {
  const bin = atob(url.split(",")[1]);
  const d = new Date(), p = v => String(v).padStart(2, "0");
  const name = `qr-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
  return new File([Uint8Array.from(bin, ch => ch.charCodeAt(0))], name, { type: "image/png" });
}

let current = "";

function update() {
  const raw = $("text").value;
  const text = raw.trim(); // 貼り付けで付いた前後の空白・改行は入れない
  $("count").textContent = `${Array.from(text).length}文字`;
  $("clear").hidden = !raw;
  const q = text ? makeQR(text) : null;
  current = q ? draw(q) : "";
  if (current) $("img").src = current; else $("img").removeAttribute("src");
  $("img").hidden = !current;
  $("empty").hidden = !!current;
  $("msg").textContent = text && !q ? "文字が多すぎてQRコードにできません。減らしてください。日本語は約980文字までです。"
    : q && q.getModuleCount() > 97 ? "文字が多いので、読み取りにくいことがあります。" : "";
  $("save").disabled = $("send").disabled = !current;
}

function canShareFile() {
  try { return !!navigator.canShare && navigator.canShare({ files: [new File(["x"], "x.png", { type: "image/png" })] }); }
  catch (e) { return false; }
}
const shareOK = canShareFile();

async function share() {
  try { await navigator.share({ files: [toFile(current)] }); }
  catch (e) {
    if (e.name !== "AbortError") $("msg").textContent = "開けませんでした。QRコードを長押しして保存してください。";
  }
}

function download() {
  const f = toFile(current), a = document.createElement("a");
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  $("msg").textContent = "保存しました。「ダウンロード」か写真アプリに入っています。";
}

$("text").addEventListener("input", update);
$("clear").addEventListener("click", () => { $("text").value = ""; update(); $("text").focus(); });
// iPhone は共有の画面から「画像を保存」で写真に入る
$("save").addEventListener("click", () => {
  if (!isIOS) download();
  else if (shareOK) share();
  else $("msg").textContent = "QRコードを長押しして「写真に保存」を選んでください。";
});
$("send").addEventListener("click", share);
if (isIOS) $("save").textContent = "画像を保存・送る";
else $("send").hidden = !shareOK;

// 画面がスクロールしないので、完了キーか入力欄の外を押したらキーボードを閉じて全体を見せる
$("text").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); $("text").blur(); }
});
document.addEventListener("click", e => { if (!e.target.closest("textarea, button")) $("text").blur(); });
// iPhone はキーボードを出すと画面がずれたままになることがある
$("text").addEventListener("blur", () => setTimeout(() => scrollTo(0, 0), 50));

// 設定：圏外用に保存した画面を消して、最新を取り直す
$("appVersion").textContent = APP_VERSION;
$("openSet").addEventListener("click", () => { $("updMsg").textContent = ""; $("set").showModal(); });
$("closeSet").addEventListener("click", () => $("set").close());
$("set").addEventListener("click", e => { if (e.target === $("set")) $("set").close(); });
$("forceUpdate").addEventListener("click", async () => {
  $("forceUpdate").disabled = true;
  $("updMsg").textContent = "更新しています…";
  try {
    // つながらないときに消すと開けなくなるので、先に確かめる
    const r = await fetch("sw.js?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error(r.status);
    if ("serviceWorker" in navigator) for (const g of await navigator.serviceWorker.getRegistrations()) await g.unregister();
    if ("caches" in window) for (const k of await caches.keys()) if (k.startsWith("qr-")) await caches.delete(k);
    location.reload();
  } catch (e) {
    $("updMsg").textContent = "更新できませんでした。電波のあるところでもう一度押してください。";
    $("forceUpdate").disabled = false;
  }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
update();
