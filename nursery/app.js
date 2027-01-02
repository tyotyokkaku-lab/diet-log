import { search, parse, cleanId, cleanName, looseId, queryId } from "./store.js?v=2027-01-02k";
import { level, LEVEL, readText, readFile } from "./sheet.js?v=2027-01-02k";

const APP_VERSION = "2027-01-02k";
const BACKUP_KEY = "nursery.backupAt";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const LEAF = `<svg class="leaf" viewBox="0 0 100 115" aria-hidden="true"><path class="y" d="M50 27 4 0v79l46 36z"/><path class="g" d="M50 27 96 0v79l-46 36z"/></svg>`;
const pad = (n) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const jp = (d) => d.split("-").map(Number).join("/");

// ---------- データ（毎日入れ替えるシート）と、ずっと残す名前
let names = {}; // ずっと残す名前 { DP ID: { name, d: 登録した日 } }
let sheet = null, sheetFilter = "all";
// 5万人分あると localStorage（約5MB）に入りきらないことがあるので、IndexedDB に入れる
function sheetDb(mode, fn) {
  return new Promise((resolve, reject) => {
    const o = indexedDB.open("nursery", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("sheet");
    o.onerror = () => reject(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction("sheet", mode), r = fn(t.objectStore("sheet"));
      t.oncomplete = () => { o.result.close(); resolve(r.result); };
      t.onerror = t.onabort = () => { o.result.close(); reject(t.error); };
    };
  });
}
// いま保存されている中身を読んでから足すので、前からある人は消えない
async function changeNames(fn) {
  let next;
  await sheetDb("readwrite", (st) => {
    const g = st.get("names");
    g.onsuccess = () => { next = g.result || {}; fn(next); st.put(next, "names"); };
    return g;
  });
  names = next;
  navigator.storage?.persist?.().catch(() => {});
  renderNames(); renderSheet(); renderFind();
}
// まだいない人だけ足す。もういる人には触らない（手で直した名前もそのまま）
async function keepNames(list) {
  const n = { added: 0, known: 0 };
  await changeNames((m) => {
    for (const { id, name } of list) {
      if (m[id]) { n.known++; continue; }
      m[id] = { name, d: today() }; n.added++;
    }
  });
  return n;
}
async function loadNames() {
  try {
    const m = await sheetDb("readonly", (st) => st.get("names"));
    if (m) { names = m; renderNames(); renderSheet(); renderFind(); }
  } catch { $("nameMsg").textContent = "名前のデータを読み込めませんでした。アプリを開き直してください。"; }
}
const nameOf = (id) => names[id]?.name || "";
const nameRows = () => Object.entries(names).map(([id, v]) => ({ id, name: v.name }));
function renderNames() {
  const q = $("nq").value.trim(), all = nameRows(), list = (q ? search(all, q) : all).sort((a, b) => a.name.localeCompare(b.name, "ja"));
  $("name-n").textContent = `${num(all.length)}人`; $("total").textContent = `名前 ${num(all.length)}人`;
  $("nq").hidden = !all.length;
  $("nameList").innerHTML = list.length ? `<ul class="list">${list.slice(0, 300).map((r) => `<li><button data-id="${esc(r.id)}"><span class="who"><span class="name">${esc(r.name)}</span><span class="meta">${esc(r.id)}</span></span></button></li>`).join("")}</ul>${list.length > 300 ? `<p class="hint">ほかに${num(list.length - 300)}人います。上の欄でしぼれます。</p>` : ""}`
    : `<p class="hint">${all.length ? "あてはまる人はいません。" : "まだだれもいません。"}</p>`;
}
$("nq").oninput = renderNames;
$("nameList").onclick = (e) => {
  const b = e.target.closest("[data-id]");
  if (!b) return;
  $("n-id").textContent = b.dataset.id; $("n-name").value = names[b.dataset.id].name; $("n-msg").textContent = "";
  $("ndlg").showModal();
};
$("n-cancel").onclick = () => $("ndlg").close();
const nameFail = () => { $("n-msg").textContent = "保存できませんでした。もう一度試してください。"; };
$("nform").onsubmit = async (e) => {
  e.preventDefault();
  const id = $("n-id").textContent, name = cleanName($("n-name").value);
  if (!name) { $("n-msg").textContent = "名前を入れてください。"; return; }
  try {
    await changeNames((m) => { m[id] = { name, d: today() }; });
    $("ndlg").close();
  } catch { nameFail(); }
};
$("n-del").onclick = async () => {
  if (!confirm(`「${$("n-name").value}」を「名前」から消しますか？`)) return;
  try { await changeNames((m) => { delete m[$("n-id").textContent]; }); $("ndlg").close(); } catch { nameFail(); }
};
const kept = (n) => `名前は 新しく${num(n.added)}人 登録しました（登録ずみ ${num(n.known)}人）。`;
async function addNames(list, from = []) {
  const say = (t) => { $("nameMsg").textContent = t; };
  if (!list.length) return say("名前と DP ID が一緒になった表が見つかりませんでした。");
  try { say(kept(await keepNames(list)) + (from.length ? `読んだシート：${from.join("、")}` : "")); $("nameText").value = ""; } catch { say("保存できませんでした。もう一度試してください。"); }
}
$("nameAdd").onclick = () => {
  const t = $("nameText").value, { names: n } = readText(t);
  addNames(n.length ? n : parse(t)); // 表でなければ1行ずつ読む
};
$("namePick").onclick = () => $("nameFile").click();
$("nameFile").onchange = async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  $("nameMsg").textContent = "読み込み中…";
  await new Promise((r) => setTimeout(r, 50));
  try { const r = await readFile(f); await addNames(r.names, r.from); }
  catch (e) { $("nameMsg").textContent = /[ぁ-ん]/.test(e.message) ? e.message : "ファイルを読み込めませんでした。"; }
  ev.target.value = "";
};
function useSheet(s) { sheet = s; if (s) for (const r of s.rows) r.q = looseId(r.id); } // q は検索用
async function loadSheet() {
  try {
    let s = await sheetDb("readonly", (st) => st.get("now"));
    if (!s) s = JSON.parse(localStorage.getItem("nursery.sheet") || "null"); // 前の版で入れたもの
    if (!sheet && Array.isArray(s?.rows)) { useSheet(s); renderSheet(); renderFind(); }
  } catch {}
}
const LV_CLS = { day1: "yes", lv1: "yes", lv2: "yes", done: "no", blank: "unk" };
const LV_ANS = { day1: "Day1", lv1: "nursery Lv1", lv2: "nursery Lv2", done: "nursery ではない", blank: "回数が空欄です" };
const isToday = () => sheet?.date === today();
const turn = (r) => (r.n === null ? "" : `${isToday() ? "今日" : sheet.date ? jp(sheet.date) : "シートの日"}で${r.n + 1}回目`);
const past = (r) => (r.n === null ? "" : `今まで${num(r.n)}回受託`);
const stale = () => (!sheet || isToday() ? "" : `<p class="old">${sheet.date ? `${jp(sheet.date)} のシートです。今日のシートではありません。` : "シートに日付がありません。今日のものか確かめてください。"}</p>`);
function renderSheet() {
  if (!sheet) { $("sheetView").innerHTML = `<p class="hint">まだシートが入っていません。</p>`; return; }
  const n = {};
  for (const r of sheet.rows) n[level(r.n)] = (n[level(r.n)] || 0) + 1;
  if (sheetFilter !== "all" && !n[sheetFilter]) sheetFilter = "all";
  const list = sheet.rows.filter((r) => sheetFilter === "all" || level(r.n) === sheetFilter);
  $("sheetView").innerHTML = `${stale()}<h2>${sheet.date ? jp(sheet.date) + " のシート" : "入っているシート"}　${num(sheet.rows.length)}人</h2>
    <div class="chips">${[["all", "すべて", sheet.rows.length], ...Object.keys(LEVEL).filter((k) => n[k]).map((k) => [k, LEVEL[k], n[k]])].map(([k, t, c]) => `<button data-lv="${k}" aria-pressed="${sheetFilter === k}">${t} ${num(c)}</button>`).join("")}</div>
    <ul class="list">${list.slice(0, 300).map((r) => { const lv = level(r.n), name = nameOf(r.id); return `<li><div class="li"><span class="who"><span class="name" data-copy>${esc(name || r.id)}</span><span class="meta">${esc([name && r.id, r.st, r.rg, turn(r), past(r)].filter(Boolean).join("　"))}</span></span><span class="tag ${LV_CLS[lv]}">${LV_CLS[lv] === "yes" ? LEAF : ""}${LEVEL[lv]}</span></div></li>`; }).join("")}</ul>
    ${list.length > 300 ? `<p class="hint">ほかに${num(list.length - 300)}人います。「さがす」でさがせます。</p>` : ""}`;
}
$("sheetView").onclick = (e) => { const b = e.target.closest("[data-lv]"); if (b) { sheetFilter = b.dataset.lv; renderSheet(); } };
const num = (n) => n.toLocaleString("ja-JP");
function sheetMsg(t, err) { $("sheetMsg").textContent = t; $("sheetMsg").classList.toggle("err", !!err); }
// 読めなかったときは、前のシートをそのまま残す
async function setSheet({ sheet: s, names: list, from = [] }) {
  let tail = "";
  if (list.length) try { tail = kept(await keepNames(list)) + (from.length ? `（${from.join("、")}）` : ""); } catch { tail = "名前は保存できませんでした。"; }
  if (!s) return sheetMsg(tail + "シートを読み取れませんでした。dp_id と 365days_blocks_attended の列があるシートか確かめてください。", true);
  let saved = true;
  try { await sheetDb("readwrite", (st) => st.put(s, "now")); localStorage.removeItem("nursery.sheet"); } catch { saved = false; }
  useSheet(s); sheetFilter = "all";
  sheetMsg(`${num(s.rows.length)}人分を入れました。「さがす」で調べられます。` + (saved ? "" : "ただしシートは保存できなかったので、アプリを閉じると消えます。") + (tail || "名前と DP ID の表は、ありませんでした。"), !saved);
  renderSheet(); renderFind();
}
const pasteSheet = (text) => setSheet(readText(text));
$("sheetPaste").onclick = async () => {
  let text;
  try { text = await navigator.clipboard.readText(); } catch { return sheetMsg("貼り付けできませんでした。下の欄を長押しして「ペースト」してください。", true); }
  text.trim() ? pasteSheet(text) : sheetMsg("コピーされた文字がありません。Excelでコピーしてから押してください。", true);
};
$("sheetText").onpaste = (e) => { const t = e.clipboardData?.getData("text/plain"); if (t) { e.preventDefault(); pasteSheet(t); } };
$("sheetText").onchange = (e) => { if (e.target.value.trim()) { pasteSheet(e.target.value); e.target.value = ""; } };
$("sheetPick").onclick = () => $("sheetFile").click();
$("sheetFile").onchange = async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  sheetMsg("読み込み中…");
  await new Promise((r) => setTimeout(r, 50)); // 「読み込み中」を先に出す
  try { await setSheet(await readFile(f)); }
  catch (e) { sheetMsg(/[ぁ-ん]/.test(e.message) ? e.message : "ファイルを読み込めませんでした。コピーして貼り付けてください。", true); }
  ev.target.value = "";
};

// ---------- さがす
// コピーするのは「ID 名前」の順。名前が分からなければ ID だけ
const copyBtn = (id, name) => `<button class="btn cp" data-cp="${esc([id, name].filter(Boolean).join(" "))}">${id && name ? "IDと名前を" : id ? "IDを" : "名前を"}コピー</button>`;
async function copyText(b, text) {
  const label = b.dataset.label ||= b.textContent;
  try { await navigator.clipboard.writeText(text); b.textContent = "✅ コピーしました"; } catch { b.textContent = "コピーできませんでした"; }
  setTimeout(() => { b.textContent = label; }, 1800);
}
const MAX = 50;
const more = (n) => (n > MAX ? `<p class="hint">ほかに${num(n - MAX)}人います。もう少し長く入れてください。</p>` : "");
function renderFind() {
  const q = $("q").value.trim();
  $("clear").hidden = !$("q").value;
  if (!q) {
    $("hits").innerHTML = sheet ? `${stale()}<div class="none"><b>${num(sheet.rows.length)}人のシートからさがせます</b><p>上に DP ID か名前を入れてください。一部だけでもさがせます。</p></div>`
      : `<div class="none"><b>まだシートが入っていません</b><p>「データ」に今日のシートを入れると、DP ID でさがせます。</p><button class="btn primary" id="first">シートを入れる</button></div>`;
    return;
  }
  const qid = queryId(q), known = search(nameRows(), q).sort((a, b) => a.name.localeCompare(b.name, "ja")), ids = new Set(known.map((r) => r.id));
  const inSheet = (sheet?.rows || []).filter((r) => (qid && r.q.includes(qid)) || ids.has(r.id));
  const sheetIds = new Set(inSheet.map((r) => r.id)), rest = known.filter((r) => !sheetIds.has(r.id)); // 名前は分かるがシートにいない人
  $("hits").innerHTML = (inSheet.length ? stale() : "") + inSheet.slice(0, MAX).map((r) => {
    const lv = level(r.n), name = nameOf(r.id);
    return `<div class="hit ${LV_CLS[lv]}">${LV_CLS[lv] === "yes" ? LEAF : ""}<div>
      <span class="ans">${LV_ANS[lv]}</span>${turn(r) ? `<span class="turn">${turn(r)}</span><span class="past">${past(r)}</span>` : ""}
      <span class="name" data-copy>${esc(name || r.id)}</span>
      <span class="meta">${esc([name && r.id, r.st, r.rg].filter(Boolean).join("　"))}</span>${copyBtn(r.id, name)}</div></div>`;
  }).join("") + more(inSheet.length) + rest.slice(0, MAX).map((r) => `<div class="hit unk"><div><span class="ans">${sheet ? "シートにいません" : "シートがまだです"}</span><span class="name" data-copy>${esc(r.name)}</span><span class="meta">${r.id}</span>${copyBtn(r.id, r.name)}</div></div>`).join("") + more(rest.length) ||
    `<div class="none"><b>見つかりません</b><p>${sheet ? "シートにも「名前」にもいないので、" : "シートがまだ入っていないので、"}nursery かどうかは分かりません。</p></div>`;
}
// 貼り付けたらキーボードを閉じて、結果とコピーのボタンが見えるようにする。
// キーボードアプリの履歴などから入れると貼り付けと分からないことがあるので、一度に8文字以上増えたときも閉じる
let qLen = 0;
$("q").oninput = (e) => {
  const grew = $("q").value.length - qLen;
  qLen = $("q").value.length;
  renderFind();
  if (e.inputType === "insertFromPaste" || (!e.isComposing && grew >= 8)) setTimeout(() => $("q").blur(), 0);
};
$("q").onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) $("q").blur(); };
$("clear").onclick = () => { $("q").value = ""; qLen = 0; renderFind(); $("q").focus(); };
$("hits").onclick = (e) => {
  const b = e.target.closest("button");
  if (b?.id === "first") showTab("data");
  else if (b) copyText(b, b.dataset.cp);
};

// ---------- バックアップ
const backupAt = () => { try { return localStorage.getItem(BACKUP_KEY); } catch { return ""; } };
function renderBackup() { const d = backupAt(); $("backupAt").textContent = d ? jp(d) : "まだしていません"; }
$("export").onclick = async () => {
  const n = Object.keys(names).length;
  if (!n) { $("backupMsg").textContent = "まだデータがありません。"; return; }
  const file = new File([JSON.stringify({ app: "nursery", at: today(), names }, null, 1)], `nursery-${today()}.txt`, { type: "text/plain" });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
    try { localStorage.setItem(BACKUP_KEY, today()); } catch {}
    $("backupMsg").textContent = `${num(n)}人分を書き出しました。`; renderBackup();
  } catch (e) { $("backupMsg").textContent = e.name === "AbortError" ? "書き出しをやめました。" : "書き出せませんでした。"; }
};
$("import").onclick = () => $("importFile").click();
$("importFile").onchange = async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    let d;
    try { d = JSON.parse(await f.text()); } catch {}
    if (d?.app !== "nursery") throw new Error("このアプリで書き出したファイルではないようです。");
    const list = [...Object.entries(d.names || {}).map(([id, v]) => ({ id, name: v?.name })), ...(Array.isArray(d.drivers) ? d.drivers : [])] // drivers は前の版の「登録」
      .filter((r) => r?.id && cleanId(r.id) === r.id && typeof r.name === "string" && cleanName(r.name)).map((r) => ({ id: r.id, name: cleanName(r.name) }));
    const n = await keepNames(list);
    $("backupMsg").textContent = `戻しました（足した人 ${num(n.added)}人・もういた人 ${num(n.known)}人）。`;
  } catch (e) { $("backupMsg").textContent = /[ぁ-ん]/.test(e.message) ? e.message : "戻せませんでした。もう一度試してください。"; }
  ev.target.value = "";
};

// ---------- 設定
$("appVersion").textContent = APP_VERSION;
$("forceUpdate").onclick = () => location.replace(location.pathname + "?v=" + Date.now());

function showTab(t) {
  if (t === "find" || t === "data") { renderFind(); renderSheet(); } // 日付が変わっていたら出しなおす
  for (const k of ["find", "data", "name", "set"]) { $("pane-" + k).hidden = k !== t; $("tab-" + k).setAttribute("aria-selected", k === t); }
  scrollTo(0, 0);
}
for (const k of ["find", "data", "name", "set"]) $("tab-" + k).onclick = () => showTab(k);

try { localStorage.removeItem("nursery.apiKey"); } catch {} // 前の版の写真読み取り用。もう使わない
loadSheet(); loadNames(); renderNames(); renderSheet(); renderFind(); renderBackup();

// 公開中の最新版と違えば読み込み直す（Safariが古いページを覚えていることがあるため）
(async () => {
  try {
    const r = await fetch("version.txt?t=" + Date.now(), { cache: "no-store" });
    const v = (await r.text()).trim();
    if (r.ok && v && v !== APP_VERSION && !sessionStorage.getItem("nursery.reloaded." + v)) {
      sessionStorage.setItem("nursery.reloaded." + v, "1");
      location.replace(location.pathname + "?v=" + Date.now());
    }
  } catch {}
})();
document.addEventListener("visibilitychange", () => { if (!document.hidden) { renderFind(); renderSheet(); } });
