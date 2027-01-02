import { LABEL, search, match, setDriver, add, apply, uniq, parse, merge, valid, cleanId, cleanName, sameName, looseId, queryId } from "./store.js?v=2027-01-02h";
import { level, LEVEL, readText, readFile } from "./sheet.js?v=2027-01-02h";

const APP_VERSION = "2027-01-02h";
const MODEL = "claude-opus-5-6"; // 写真の読み取りに使うAIのモデル
const DB_KEY = "nursery.drivers";
const DRAFT_KEY = "nursery.draft"; // sessionStorage：登録前の確認の途中
const BACKUP_KEY = "nursery.backupAt";
const KEY_KEY = "nursery.apiKey";
const OTHER_KEYS = ["meibo.apiKey", "dietlog.apiKey", "shiftcal.apiKey", "mahjong.apiKey"]; // 同じサイトのほかのアプリに入れたキーも使う

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const LEAF = `<svg class="leaf" viewBox="0 0 100 115" aria-hidden="true"><path class="y" d="M50 27 4 0v79l46 36z"/><path class="g" d="M50 27 96 0v79l-46 36z"/></svg>`;
const CLS = { yes: "yes", no: "no", "": "unk" };
const pad = (n) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const jp = (d) => d.split("-").map(Number).join("/");

// ---------- 保存
let drivers = [], broken = false;
function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(DB_KEY);
    const d = JSON.parse(raw || "[]");
    if (!Array.isArray(d)) throw 0;
    drivers = d; broken = false;
  } catch { broken = true; } // 読めないデータは上書きしない
}
// 別の画面で変えた分を消さないように、毎回読み直してから変える
function change(fn) {
  load();
  if (broken) throw new Error("保存されたデータを読み込めないため、上書きしないように止めました。");
  const next = structuredClone(drivers), r = fn(next);
  try { localStorage.setItem(DB_KEY, JSON.stringify(next)); }
  catch { throw new Error("保存できませんでした。スマホの空き容量か、プライベートモードでないかを確認してください。"); }
  // 名前か DP ID が新しくなった人は「名前」にも残す
  const old = new Map(drivers.map((d) => [d.k, d]));
  const fresh = next.filter((d) => d.id && (old.get(d.k)?.id !== d.id || old.get(d.k)?.name !== d.name));
  drivers = next; renderSheet();
  if (fresh.length) keepNames(fresh).catch(() => {});
  navigator.storage?.persist?.().catch(() => {});
  renderFind();
  return r;
}
addEventListener("storage", (e) => { if (e.key === DB_KEY) { load(); renderFind(); if (rows) renderRows(); } });

// ---------- データ（毎日入れ替えるシート）
let names = {}; // ずっと残す名前 { DP ID: { name, d: 最後に確かめた日 } }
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
async function keepNames(list) {
  const n = { added: 0, changed: 0 };
  await changeNames((m) => {
    for (const { id, name } of list) {
      const o = m[id];
      if (!o) n.added++; else if (!sameName(o.name, name)) n.changed++;
      m[id] = { name, d: today() };
    }
  });
  return n;
}
async function loadNames() {
  try {
    const m = await sheetDb("readonly", (st) => st.get("names"));
    if (m) { names = m; renderNames(); renderSheet(); renderFind(); }
    else { const l = drivers.filter((d) => d.id); if (l.length) await keepNames(l); } // この機能ができる前に登録した人
  } catch { $("nameMsg").textContent = "名前のデータを読み込めませんでした。アプリを開き直してください。"; }
}
const nameOf = (id) => drivers.find((d) => d.id === id)?.name || names[id]?.name || "";
const nameRows = () => Object.entries(names).map(([id, v]) => ({ id, name: v.name }));
function renderNames() {
  const q = $("nq").value.trim(), all = nameRows(), list = (q ? search(all, q) : all).sort((a, b) => a.name.localeCompare(b.name, "ja"));
  $("name-n").textContent = `${num(all.length)}人`;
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
    if (drivers.some((d) => d.id === id && d.name !== name)) change((l) => { const d = l.find((x) => x.id === id); setDriver(d, { name }, today()); });
    $("ndlg").close();
  } catch { nameFail(); }
};
$("n-del").onclick = async () => {
  if (!confirm(`「${$("n-name").value}」を「名前」から消しますか？`)) return;
  try { await changeNames((m) => { delete m[$("n-id").textContent]; }); $("ndlg").close(); } catch { nameFail(); }
};
const kept = (n) => `名前は ${num(n.added)}人 増えました${n.changed ? `（名前が変わった人 ${num(n.changed)}人）` : ""}。`;
async function addNames(list, from = []) {
  const say = (t) => { $("nameMsg").textContent = t; };
  if (!list.length) return say("名前と DP ID が一緒になった表が見つかりませんでした。");
  try { say(kept(await keepNames(list)) + (from.length ? `読んだシート：${from.join("、")}` : "")); $("nameText").value = ""; } catch { say("保存できませんでした。もう一度試してください。"); }
}
$("nameAdd").onclick = () => {
  const t = $("nameText").value, { names: n } = readText(t);
  addNames(n.length ? n : parse(t).filter((r) => r.id && r.name).map(({ id, name }) => ({ id, name }))); // 表でなければ1行ずつ読む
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
  const reg = new Map(drivers.filter((d) => d.id).map((d) => [d.id, d.name]));
  $("sheetView").innerHTML = `${stale()}<h2>${sheet.date ? jp(sheet.date) + " のシート" : "入っているシート"}　${num(sheet.rows.length)}人</h2>
    <div class="chips">${[["all", "すべて", sheet.rows.length], ...Object.keys(LEVEL).filter((k) => n[k]).map((k) => [k, LEVEL[k], n[k]])].map(([k, t, c]) => `<button data-lv="${k}" aria-pressed="${sheetFilter === k}">${t} ${num(c)}</button>`).join("")}</div>
    <ul class="list">${list.slice(0, 300).map((r) => { const lv = level(r.n), name = reg.get(r.id) || names[r.id]?.name; return `<li><div class="li"><span class="who"><span class="name" data-copy>${esc(name || r.id)}</span><span class="meta">${esc([name && r.id, r.st, r.rg, turn(r), past(r)].filter(Boolean).join("　"))}</span></span><span class="tag ${LV_CLS[lv]}">${LV_CLS[lv] === "yes" ? LEAF : ""}${LEVEL[lv]}</span></div></li>`; }).join("")}</ul>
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
let filter = "all";
const since = (d) => { const l = d.log[d.log.length - 1]; return l ? `${jp(l.d)} に記録` : ""; };
// コピーするのは「ID 名前」の順。名前が分からなければ ID だけ
const copyBtn = (id, name) => `<button class="btn cp" data-cp="${esc([id, name].filter(Boolean).join(" "))}">${id && name ? "IDと名前を" : id ? "IDを" : "名前を"}コピー</button>`;
async function copyText(b, text) {
  const label = b.dataset.label ||= b.textContent;
  try { await navigator.clipboard.writeText(text); b.textContent = "✅ コピーしました"; } catch { b.textContent = "コピーできませんでした"; }
  setTimeout(() => { b.textContent = label; }, 1800);
}
function renderFind() {
  const q = $("q").value.trim(), count = (s) => drivers.filter((d) => d.st === s).length;
  $("total").textContent = `登録 ${drivers.length}人`;
  $("clear").hidden = !$("q").value;
  $("chips").hidden = !!q || !drivers.length;
  $("chips").innerHTML = [["all", "すべて", drivers.length], ["yes", "nursery", count("yes")], ["no", "ではない", count("no")], ["", "未確認", count("")]]
    .map(([k, t, n]) => `<button data-f="${k}" aria-pressed="${filter === k}">${t} ${n}</button>`).join("");
  if (broken) { $("hits").innerHTML = `<div class="none"><b>データを読み込めません</b><p>保存されたデータが壊れているようです。中身はそのまま残してあります。</p></div>`; return; }
  const byName = (a, b) => a.name.localeCompare(b.name, "ja");
  if (q) {
    const found = search(drivers, q).sort(byName), qid = queryId(q), known = search(nameRows(), q).sort(byName), ids = new Set([...found, ...known].map((d) => d.id).filter(Boolean));
    // シートにいる人はシートの回数で答える。名前は、同じ DP ID で登録した人から付ける
    const inSheet = (sheet?.rows || []).filter((r) => (qid && r.q.includes(qid)) || ids.has(r.id));
    const sheetIds = new Set(inSheet.map((r) => r.id)), hits = found.filter((d) => !sheetIds.has(d.id)), rest = known.filter((r) => !sheetIds.has(r.id) && !drivers.some((d) => d.id === r.id));
    const top = inSheet.slice(0, 50).map((r) => {
      const lv = level(r.n), d = drivers.find((x) => x.id === r.id);
      return `<div class="hit ${LV_CLS[lv]}">${LV_CLS[lv] === "yes" ? LEAF : ""}<div>
      <span class="ans">${LV_ANS[lv]}</span>${turn(r) ? `<span class="turn">${turn(r)}</span><span class="past">${past(r)}</span>` : ""}
      <span class="name" data-copy>${esc(nameOf(r.id) || r.id)}</span>
      <span class="meta">${esc([nameOf(r.id) && r.id, r.st, r.rg, d?.memo].filter(Boolean).join("　"))}</span>${copyBtn(r.id, nameOf(r.id))}</div></div>`;
    }).join("") + (inSheet.length > 50 ? `<p class="hint">ほかに${num(inSheet.length - 50)}人います。もう少し長く入れてください。</p>` : "");
    if (inSheet.length) { $("hits").innerHTML = stale() + top + (hits.length ? `<h2>シートにいない、登録した人</h2>` : ""); } else $("hits").innerHTML = sheet && hits.length ? `<p class="hint">シートにはいません。登録した内容を出しています。</p>` : "";
    $("hits").innerHTML += hits.slice(0, 50).map((d) => `<div class="hit ${CLS[d.st]}">${d.st === "yes" ? LEAF : ""}<div>
      <span class="ans">${{ yes: "nursery です", no: "nursery ではない", "": "まだ未確認" }[d.st]}</span>
      <span class="name">${esc(d.name)}</span>
      <span class="meta">${[d.id, since(d), d.memo].filter(Boolean).map(esc).join("　")}</span>${copyBtn(d.id, d.name)}</div></div>`).join("") +
      (hits.length > 50 ? `<p class="hint">ほかに${hits.length - 50}人います。もう少し長く入れてください。</p>` : "") +
      rest.slice(0, 50).map((r) => `<div class="hit unk"><div><span class="ans">${sheet ? "シートにいません" : "シートがまだです"}</span><span class="name">${esc(r.name)}</span><span class="meta">${r.id}</span>${copyBtn(r.id, r.name)}</div></div>`).join("") +
      (hits.length || inSheet.length || rest.length ? "" : `<div class="none"><b>${sheet ? "シートにも登録にもいません" : "登録がありません"}</b><p>nursery かどうかは、まだ分かりません。</p></div>`);
    return;
  }
  const list = drivers.filter((d) => filter === "all" || d.st === filter).sort(byName);
  $("hits").innerHTML = list.length
    ? `<ul class="list">${list.map((d) => `<li><button data-k="${esc(d.k)}"><span class="who"><span class="name">${esc(d.name)}</span><span class="meta">${esc([d.id, d.memo].filter(Boolean).join("　"))}</span></span><span class="tag ${CLS[d.st]}">${d.st === "yes" ? LEAF : ""}${{ yes: "nursery", no: "ではない", "": "未確認" }[d.st]}</span></button></li>`).join("")}</ul>`
    : drivers.length ? `<p class="hint">あてはまる人はいません。</p>`
    : sheet ? `${stale()}<div class="none"><b>${num(sheet.rows.length)}人のシートからさがせます</b><p>上に DP ID を入れてください。一部だけでもさがせます。</p></div>`
    : `<div class="none"><b>まだだれも登録されていません</b><p>「データ」に今日のシートを入れると、DP ID でさがせます。</p><button class="btn primary" id="first">シートを入れる</button></div>`;
}
$("q").oninput = renderFind;
$("q").onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) $("q").blur(); };
$("clear").onclick = () => { $("q").value = ""; renderFind(); $("q").focus(); };
$("chips").onclick = (e) => { const b = e.target.closest("[data-f]"); if (b) { filter = b.dataset.f; renderFind(); } };
$("hits").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "first") return showTab("data");
  if (b.dataset.cp) return copyText(b, b.dataset.cp);
  openForm(drivers.find((d) => d.k === b.dataset.k));
};

// ---------- 1人の登録・変更
let editing = null;
function openForm(d, v = d || {}) {
  editing = d?.k || null;
  $("dlg-h").textContent = d ? "登録の変更" : "ドライバーを登録";
  $("f-name").value = v.name || ""; $("f-id").value = v.id || ""; $("f-memo").value = v.memo || "";
  $("form").elements.st.value = d ? d.st : v.st || "yes";
  $("f-log").innerHTML = d?.log.length ? "履歴<br>" + d.log.map((l) => `${jp(l.d)}　${LABEL[l.st]}`).join("<br>") : "";
  $("f-msg").textContent = ""; $("f-del").hidden = !d;
  $("dlg").showModal();
  if (d) $("dlg").focus();
}
$("f-cancel").onclick = () => $("dlg").close();
$("form").onsubmit = (e) => {
  e.preventDefault();
  const v = { name: cleanName($("f-name").value), id: cleanId($("f-id").value), st: $("form").elements.st.value, memo: $("f-memo").value };
  const fail = (t) => { $("f-msg").textContent = t; };
  if (!v.name) return fail("名前を入れてください。");
  try {
    change((list) => {
      const others = list.filter((d) => d.k !== editing);
      const dup = v.id && others.find((d) => d.id === v.id);
      if (dup) throw new Error(`この DP ID は「${dup.name}」で登録済みです。`);
      if (others.some((d) => sameName(d.name, v.name) && (!v.id || !d.id))) throw new Error("同じ名前の人が登録済みです。別の人なら、両方に DP ID を入れて区別してください。");
      const d = list.find((x) => x.k === editing);
      if (editing && !d) throw new Error("この人はもう消されています。");
      d ? setDriver(d, v, today()) : add(list, v, today());
    });
    $("dlg").close();
  } catch (err) { fail(err.message); }
};
$("f-del").onclick = () => {
  if (!confirm(`「${$("f-name").value}」を消しますか？ 履歴も消えます。`)) return;
  try { change((list) => { const i = list.findIndex((d) => d.k === editing); if (i >= 0) list.splice(i, 1); }); $("dlg").close(); }
  catch (e) { $("f-msg").textContent = e.message; }
};
$("one").onclick = () => openForm(null);

// ---------- まとめて登録：確認
let rows = null; // [{ name, id, st, unsure, on }]。on は自分でチェックを変えたときだけ入る
try { const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null"); if (Array.isArray(d)) rows = d; } catch {}
const picked = (r, m = match(drivers, r)) => !m.block && (r.on ?? !m.warn);
function note(r, m) {
  if (m.warn) return m.warn;
  if (!m.target) return "新しく登録";
  const d = m.target, ch = [];
  if (r.st && r.st !== d.st) ch.push(`${LABEL[d.st]} → ${LABEL[r.st]}`);
  if (!d.id && cleanId(r.id)) ch.push("DP ID を追加");
  return ch.length ? "登録済み：" + ch.join("、") : `登録済み（${LABEL[d.st]}）：変更なし`;
}
function setRows(r) {
  rows = r;
  renderRows();
  if (r) $("review").scrollIntoView({ block: "start" });
  else scrollTo(0, 0);
}
function renderRows() {
  try { rows ? sessionStorage.setItem(DRAFT_KEY, JSON.stringify(rows)) : sessionStorage.removeItem(DRAFT_KEY); } catch {}
  $("review").hidden = !rows; $("inputs").hidden = !!rows;
  $("rows").innerHTML = (rows || []).map((r, i) => `<li data-i="${i}">
    <label class="pick"><input type="checkbox" data-p="on" aria-label="${esc(r.name)} を登録する"></label>
    <div class="f"><input class="nm${r.unsure ? " uns" : ""}" data-p="name" value="${esc(r.name)}" aria-label="名前" autocomplete="off">
      <input data-p="id" value="${esc(r.id)}" placeholder="DP ID" aria-label="DP ID" autocomplete="off" autocapitalize="characters">
      <select data-p="st" aria-label="nursery かどうか">${["yes", "no", ""].map((s) => `<option value="${s}"${s === r.st ? " selected" : ""}>${{ yes: "nursery", no: "ではない", "": "未確認" }[s]}</option>`).join("")}</select>
      <p class="note"></p></div></li>`).join("");
  refreshRows();
}
// 入力中の欄は作り直さず、チェックと説明だけ直す
function refreshRows() {
  if (!rows) return;
  let n = 0;
  for (const li of $("rows").children) {
    const r = rows[+li.dataset.i], m = match(drivers, r), c = li.querySelector("[type=checkbox]"), p = li.querySelector(".note");
    c.checked = picked(r, m); c.disabled = !!m.block; n += c.checked;
    p.textContent = note(r, m) + (r.unsure ? "　※名前の字に自信がありません" : ""); p.classList.toggle("w", !!m.warn || !!r.unsure);
  }
  $("commit").textContent = `${n}人を登録する`; $("commit").disabled = !n;
}
$("rows").onchange = (e) => {
  const p = e.target.dataset.p, r = rows[+e.target.closest("li").dataset.i];
  r[p] = p === "on" ? e.target.checked : e.target.value;
  if (p === "name") { r.unsure = false; e.target.classList.remove("uns"); }
  if (p !== "on") delete r.on; // 内容を直したら、チェックは判定しなおす
  try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(rows)); } catch {}
  refreshRows();
};
$("review").onclick = (e) => {
  const b = e.target.closest("[data-all]");
  if (!b) return;
  for (const r of rows) { r.st = b.dataset.all; delete r.on; }
  renderRows();
};
$("cancel").onclick = () => { if (confirm("登録せずにやめますか？")) { setStatus(""); setRows(null); } };
$("commit").onclick = () => {
  try {
    const list = rows.filter((r) => picked(r));
    const n = change((db) => apply(db, list, today()));
    $("paste").value = "";
    setRows(null);
    setStatus(`登録しました（新しい人 ${n.added}人・変更 ${n.updated}人${n.skipped ? `・登録できなかった人 ${n.skipped}人` : ""}）`);
  } catch (e) { setStatus(e.message, true); }
};
$("parse").onclick = () => {
  const r = uniq(parse($("paste").value));
  if (!r.length) return setStatus("名前が見つかりませんでした。1行に1人ずつ入れてください。", true);
  setStatus(""); setRows(r);
};
function setStatus(t, err) { $("status").textContent = t; $("status").hidden = !t; $("status").classList.toggle("err", !!err); }

// ---------- 写真の読み取り
const readKey = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const otherKey = () => OTHER_KEYS.map(readKey).find(Boolean) || "";
const getKey = () => readKey(KEY_KEY) || otherKey();
function toJpeg(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      // 小さい漢字まで読めるように、AIが見られる一番大きいサイズ（長辺2576px）にする
      const sc = Math.min(1, 2576 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement("canvas");
      cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc);
      const c = cv.getContext("2d");
      c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(img, 0, 0, cv.width, cv.height);
      const out = cv.toDataURL("image/jpeg", 0.88);
      out.startsWith("data:image/jpeg") ? resolve(out.split(",")[1]) : reject(new Error("画像の変換に失敗しました。"));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("画像を読み込めませんでした。別の写真で試してください。")); };
    img.src = url;
  });
}
const str = (description) => ({ type: "string", description });
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const SCHEMA = obj({ rows: { type: "array", items: obj({
  name: str("DP名・Transporter Name などの名前。空欄や「0」の行は空文字"),
  id: str("DP ID・Transporter ID。なければ空文字"),
  service: str("サービスタイプの列の文字（例 Nursery Route Level 1）。列がない・読めないときは空文字"),
  unsure: { type: "boolean", description: "名前かIDの文字に自信がないとき true" },
}) } });
const PROMPT = `配達ドライバーの一覧が写った写真です。表の各行を、上から順に1行も飛ばさずに書き写してください。手書きの書き込みは無視してください。
- 名前と DP ID は写っている字のとおりに書き写してください。姓と名の順番や間の空白もそのままにします。よくある名前に直したり、異体字を別の字に置き換えたりしないでください。
- DP ID は英数字です。0 と O、1 と I などに注意し、少しでも迷ったら unsure を true にしてください。IDの一部が切れているときは空文字にしてください。
- service はサービスタイプの列に書いてある文字だけです。途中で切れていても、読めるところまでをそのまま入れてください。ステータスや時間など別の列の文字を入れたり、推測で入れたりしないでください。
- 見出しの行は入れないでください。写っていない行を想像で足さないでください。ドライバーの一覧でなければ rows を空にしてください。`;
async function readPhoto(Anthropic, client, data) {
  let res;
  try {
    res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data } }, { type: "text", text: PROMPT }] }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("APIキーが正しくないようです。「設定」で確認してください。");
    if (e instanceof Anthropic.RateLimitError) throw new Error("混み合っています。少し待ってからもう一度試してください。");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("通信できませんでした。電波の状態を確認してください。");
    if (e instanceof Anthropic.APIError && e.status === 400 && /credit|balance/i.test(e.message)) throw new Error("APIのクレジット残高が足りないようです。");
    if (e instanceof Anthropic.APIError) throw new Error(`AIの呼び出しに失敗しました（${e.status ?? ""}）：${e.message}`);
    throw e;
  }
  if (res.stop_reason === "max_tokens") throw new Error("行が多すぎて途中で切れました。写真を分けて試してください。");
  if (res.stop_reason !== "end_turn") throw new Error("AIが読み取れませんでした。別の写真で試してください。");
  let out;
  try { out = JSON.parse([...res.content].reverse().find((b) => b.type === "text").text).rows; }
  catch { throw new Error("AIの回答を受け取れませんでした。もう一度試してください。"); }
  return out.filter((r) => !/^[0０]?$/.test(r.name.trim())).map((r) => ({
    name: cleanName(r.name), id: cleanId(r.id), unsure: r.unsure,
    st: /nurs|ナーサリ|初心者/i.test(r.service) ? "yes" : r.service.trim() ? "no" : "", // サービスタイプが写っていなければ未確認
  }));
}
$("photo").onclick = () => {
  if (getKey()) return $("file").click();
  showTab("set");
  $("keyMsg").textContent = "写真の読み取りには APIキーが必要です。ここに入れてください。";
};
$("file").onchange = async (ev) => {
  const files = [...ev.target.files];
  ev.target.value = "";
  if (!files.length) return;
  const btns = [...$("inputs").querySelectorAll("button")];
  btns.forEach((b) => { b.disabled = true; });
  const got = [], errs = new Set();
  let done = 0;
  const progress = () => setStatus(`読み取り中… ${done} / ${files.length} 枚（1分ほどかかることがあります）`);
  progress();
  try {
    const { default: Anthropic } = await import("../vendor/anthropic-sdk-1.3.0.js");
    const client = new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });
    await Promise.all(files.map(async (f, i) => {
      try { got[i] = await readPhoto(Anthropic, client, await toJpeg(f)); } catch (e) { errs.add(e.message || "読み取りに失敗しました。"); }
      done++; progress();
    }));
  } catch { errs.add("読み取りの準備に失敗しました。電波の状態を確認してください。"); }
  btns.forEach((b) => { b.disabled = false; });
  const r = uniq(got.flat().filter(Boolean)), failed = files.filter((_, i) => !got[i]).length;
  setStatus(failed ? `${failed}枚は読み取れませんでした。${[...errs].join(" ")}` : r.length ? "" : "名前が見つかりませんでした。一覧がはっきり写った写真で試してください。", true);
  if (r.length) setRows(r);
};

// ---------- バックアップ
function renderBackup() { const d = readKey(BACKUP_KEY); $("backupAt").textContent = d ? jp(d) : "まだしていません"; }
$("export").onclick = async () => {
  load();
  const nn = Object.keys(names).length;
  if (broken || !(drivers.length || nn)) { $("backupMsg").textContent = broken ? "データを読み込めないため書き出せません。" : "まだデータがありません。"; return; }
  const file = new File([JSON.stringify({ app: "nursery", at: today(), drivers, names }, null, 1)], `nursery-${today()}.txt`, { type: "text/plain" });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
    localStorage.setItem(BACKUP_KEY, today());
    $("backupMsg").textContent = `登録 ${drivers.length}人・名前 ${num(nn)}人を書き出しました。`; renderBackup();
  } catch (e) { $("backupMsg").textContent = e.name === "AbortError" ? "書き出しをやめました。" : "書き出せませんでした。"; }
};
$("import").onclick = () => $("importFile").click();
$("importFile").onchange = async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    let d;
    try { d = JSON.parse(await f.text()); } catch {}
    if (d?.app !== "nursery" || !Array.isArray(d.drivers) || !d.drivers.every(valid)) throw new Error("このアプリで書き出したファイルではないようです。");
    const n = change((list) => merge(list, d.drivers));
    let more = 0;
    await changeNames((m) => {
      for (const [id, v] of Object.entries(d.names || {})) {
        if (cleanId(id) !== id || typeof v?.name !== "string" || !cleanName(v.name)) continue;
        const o = m[id], day = /^\d{4}-\d{2}-\d{2}$/.test(v.d) ? v.d : "";
        if (!o) more++;
        if (!o || day > o.d) m[id] = { name: cleanName(v.name), d: day };
      }
    });
    refreshRows();
    $("backupMsg").textContent = `戻しました（足した人 ${n.added}人・新しくした人 ${n.updated}人・名前 ${num(more)}人）。`;
  } catch (e) { $("backupMsg").textContent = e.message; }
  ev.target.value = "";
};

// ---------- 設定
function renderKey() {
  const own = readKey(KEY_KEY);
  $("keyStatus").textContent = own ? `設定済み（最後の4文字：${own.slice(-4)}）` : otherKey() ? "ほかのアプリに入れたキーを使います" : "未設定";
  $("delKey").hidden = !own;
}
$("saveKey").onclick = () => {
  const v = $("apiKey").value.replace(/[\s\u200b-\u200d\ufeff]/g, "");
  if (!/^sk-ant-[A-Za-z0-9_-]{80,}$/.test(v)) { $("keyMsg").textContent = "APIキーの形ではないようです。sk-ant- で始まる長いキーを全部コピーして貼り付けてください。"; return; }
  try { localStorage.setItem(KEY_KEY, v); } catch { $("keyMsg").textContent = "保存できませんでした。"; return; }
  $("apiKey").value = ""; $("keyMsg").textContent = "保存しました。"; renderKey();
};
$("delKey").onclick = () => { try { localStorage.removeItem(KEY_KEY); } catch {} $("keyMsg").textContent = "このアプリのキーを消しました。"; renderKey(); };
$("appVersion").textContent = APP_VERSION;
$("forceUpdate").onclick = () => location.replace(location.pathname + "?v=" + Date.now());

function showTab(t) {
  if (t === "find" || t === "data") { renderFind(); renderSheet(); } // 日付が変わっていたら出しなおす
  for (const k of ["find", "data", "name", "add", "set"]) { $("pane-" + k).hidden = k !== t; $("tab-" + k).setAttribute("aria-selected", k === t); }
  scrollTo(0, 0);
}
for (const k of ["find", "data", "name", "add", "set"]) $("tab-" + k).onclick = () => showTab(k);

load(); loadSheet(); loadNames(); renderNames(); renderSheet(); renderFind(); renderRows(); renderKey(); renderBackup();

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
