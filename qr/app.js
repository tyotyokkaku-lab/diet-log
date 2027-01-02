"use strict";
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
  $("empty").textContent = text ? "文字が多すぎてQRコードにできません" : "文字を入れると、ここにQRコードが出ます";
  $("msg").textContent = text && !q ? "文字を減らしてください。日本語は約980文字までです。"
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

// ホーム画面への入れ方（ホーム画面から開いているときは出さない）
const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
if (!installed) {
  $("install").hidden = false;
  if (/\bLine\//.test(ua)) {
    $("inLine").hidden = false;
    $("openOut").href = "./?openExternalBrowser=1";
  } else $(isIOS ? "ios" : "android").hidden = false;
}
let prompt = null;
addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  prompt = e;
  $("how").textContent = "圏外でも使えます。";
  $("add").hidden = false;
});
$("add").addEventListener("click", async () => {
  if (!prompt) return;
  prompt.prompt();
  await prompt.userChoice;
  prompt = null;
  $("add").hidden = true;
  $("how").textContent = "ブラウザの「︙」からも追加できます。";
});
addEventListener("appinstalled", () => { $("install").hidden = true; });

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
update();
