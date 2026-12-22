import Anthropic from "../vendor/anthropic-sdk-1.3.0.js";
import { syncConfigured, startSync, stopSync, pushDiff, pushField, syncConnected, createSync } from "./sync.js?v=2026-12-22a";

// ---------- 定数 ----------
// スクショ読み取りに使うAIのモデル（設定で切り替えられる）
const MODELS = [
  { id: "claude-opus-5-5", name: "Opus 5.5", note: "今まで" },
  { id: "claude-opus-5-6", name: "Opus 5.6", note: "新しい" },
];
const PRICE = { in: 4, out: 20 }; // 1Mトークンあたりのドル（Opus 5.5・5.6とも同じ）
const MODEL_KEY = "shiftcal.model";
function getModel() { try { const m = localStorage.getItem(MODEL_KEY); return MODELS.some((x) => x.id === m) ? m : MODELS[0].id; } catch { return MODELS[0].id; } }
const modelName = (id) => MODELS.find((m) => m.id === id)?.name || id;
const STORE_KEY = "shiftcal.v1";
const KEY_KEY = "shiftcal.apiKey";
const DIET_KEY_KEY = "dietlog.apiKey"; // 同じサイトの食事ログに入れたキーも使えるように
const APP_VERSION = "2026-12-22a";
const PEOPLE = ["him", "her"]; // 同期するふたり
const FRIEND = "fr"; // 友達（このスマホの中だけに保存し、同期には送らない）
const hasFriend = () => !!state.names.fr;
// 友達との共有（あなたと友達の2人だけの合言葉）。role: "owner"＝作った側 / "guest"＝友達から届いた合言葉でつないだ側
const PAIR_KEY = "shiftcal.pair";
function getPair() { try { return JSON.parse(localStorage.getItem(PAIR_KEY) || "null"); } catch { return null; } }
function setPair(v) { try { v ? localStorage.setItem(PAIR_KEY, JSON.stringify(v)) : localStorage.removeItem(PAIR_KEY); } catch {} }
const pairOn = () => !!getPair();
// 友達から届いた合言葉だけで使っている（ふたりの合言葉はない）＝彼女の欄は出さない
const guestOnly = () => getPair()?.role === "guest" && !localStorage.getItem("shiftcal.room");
// 共有中は、相手（友達タブの人）のシフトは相手が入れる（こちらでは見るだけ）
const readOnlyView = (v) => v === FRIEND && pairOn();
const isPersonView = (v) => v === "him" || (v === "her" && !guestOnly()) || (v === FRIEND && hasFriend());
const TYPES = [
  { id: "off", label: "休み" },
  { id: "work", label: "仕事" },
  { id: "plan", label: "予定" },
  { id: "none", label: "未設定" },
];
const WD = ["日", "月", "火", "水", "木", "金", "土"];

// ---------- 保存データ ----------
// shifts[person][YYYY-MM-DD] = { type: off|work|plan|none, label, start, end, note, u(更新時刻) }
// type "none" は「消した」記録（共有したときに相手側でも消えるように残しておく）
const defaultState = () => ({
  names: { him: "彼氏", her: "彼女" },
  shifts: { him: {}, her: {}, fr: {} },
  labelColors: {}, // シフト名 → 色（#rrggbb）。スクショの色や手で選んだ色
  avail: { him: {}, her: {} }, // avail[person][date] = { v: "ok"|"ng"|"", u }  会える○ / 無理✕
  types: { him: {}, her: {}, fr: {} }, // シフトの種類 types[person][名前] = { start, end, u, del? }
});
function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return defaultState();
    const s = JSON.parse(raw);
    const d = defaultState();
    return {
      names: { ...d.names, ...s.names },
      shifts: { him: s.shifts?.him || {}, her: s.shifts?.her || {}, fr: s.shifts?.fr || {} },
      avail: { him: s.avail?.him || {}, her: s.avail?.her || {} },
      labelColors: s.labelColors || {},
      types: { him: s.types?.him || {}, her: s.types?.her || {}, fr: s.types?.fr || {} },
    };
  } catch {
    return defaultState();
  }
}
let state = load();
const OFF_WORD = /^(休|休み|公休|有給|有休|希望休|OFF|オフ|×)$/i;
// これまでに入っているシフトから「シフトの種類」を作る（よく使われている時間をその種類の時間にする）
function typesFromShifts(p) {
  const by = {};
  const all = Object.values(state.shifts[p]).flatMap((e) => (e.extra ? [e, e.extra] : [e]));
  for (const e of all) {
    if ((e.type !== "work" && e.type !== "plan") || !e.label || OFF_WORD.test(e.label)) continue;
    const k = `${e.start}|${e.end}|${e.type}`;
    ((by[e.label] ||= {})[k] = (by[e.label][k] || 0) + 1);
  }
  for (const [label, times] of Object.entries(by)) {
    if (state.types[p][label]) continue;
    const [start, end, kind] = Object.entries(times).sort((a, b) => b[1] - a[1])[0][0].split("|");
    state.types[p][label] = { start, end, u: 1, ...(kind === "plan" ? { kind: "plan" } : {}) };
  }
}
for (const p of ["him", "her", "fr"]) typesFromShifts(p);
// 一度入れた名前を「シフトの種類」に覚える（kind: 仕事 "work" か 予定 "plan"）
function ensureType(p, label, start, end, kind = "work") {
  if (!label || OFF_WORD.test(label)) return;
  const t = state.types[p][label];
  if (!t || t.del) state.types[p][label] = { start: start || "", end: end || "", u: Date.now(), ...(kind === "plan" ? { kind: "plan" } : {}) };
}
const typeKind = (t) => (t?.kind === "plan" ? "plan" : "work");
function typeList(p, kind = null) {
  const count = {};
  for (const e of Object.values(state.shifts[p])) if ((e.type === "work" || e.type === "plan") && e.label) count[e.label] = (count[e.label] || 0) + 1;
  return Object.entries(state.types[p]).filter(([, t]) => !t.del && (!kind || typeKind(t) === kind))
    .sort((a, b) => (count[b[0]] || 0) - (count[a[0]] || 0) || a[0].localeCompare(b[0], "ja"))
    .map(([label, t]) => ({ label, ...t }));
}
function saveLocal() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { alert("保存できませんでした：" + e.message); }
}
let pushTimer = null;
function save() {
  saveLocal();
  // 自動同期中なら、少しまとめてからサーバーに送る
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { pushDiff(state, PEOPLE); pairPush(); }, 300);
}
const SHARED_KEY_KEY = "shiftcal.sharedKey"; // 合言葉の場所で共有されたAPIキー
function getKey() {
  try { return localStorage.getItem(KEY_KEY) || localStorage.getItem(SHARED_KEY_KEY) || localStorage.getItem(DIET_KEY_KEY) || ""; } catch { return ""; }
}
function setKey(v) {
  try { v ? localStorage.setItem(KEY_KEY, v) : localStorage.removeItem(KEY_KEY); } catch {}
}

// ---------- ユーティリティ ----------
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const todayStr = () => { const t = new Date(); return ymd(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
function parseDate(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function dateLabel(s) { const dt = parseDate(s); return `${dt.getMonth() + 1}/${dt.getDate()}(${WD[dt.getDay()]})`; }
const nm = (p) => state.names[p] || (p === "him" ? "彼氏" : "彼女");

function getShift(p, date) {
  const e = state.shifts[p][date];
  return e && e.type !== "none" ? e : null;
}
// 2つ目の予定を整える（名前も時間もなければ「なし」）
function cleanExtra(x) {
  if (!x || typeof x !== "object") return null;
  const v = { type: x.type === "work" ? "work" : "plan", label: String(x.label || "").slice(0, 20), start: String(x.start || ""), end: String(x.end || "") };
  return v.label || v.start || v.end ? v : null;
}
function setShift(p, date, e) {
  const before = state.shifts[p][date] && state.shifts[p][date].type !== "none" ? JSON.parse(JSON.stringify(state.shifts[p][date])) : null;
  const extra = e.type === "none" ? null : cleanExtra(e.extra);
  state.shifts[p][date] = { type: e.type, label: e.label || "", start: e.start || "", end: e.end || "", note: e.note || "", ...(extra ? { extra } : {}), u: Date.now() };
  recordHistory(p, date, before, e.type === "none" ? null : state.shifts[p][date]);
}

// ---------- 変更の履歴（このスマホで変えた分。あとから「戻す」ができる） ----------
const HIST_KEY = "shiftcal.history";
let history = (() => { try { return JSON.parse(localStorage.getItem(HIST_KEY) || "[]"); } catch { return []; } })();
function saveHistory() { try { localStorage.setItem(HIST_KEY, JSON.stringify(history)); } catch {} }
function recordHistory(who, date, before, after) {
  if (JSON.stringify(before) === JSON.stringify(after && { ...after, u: before?.u })) return; // 変わっていない
  history.push({ who, date, before, after: after ? JSON.parse(JSON.stringify(after)) : null, at: Date.now() });
  if (history.length > 50) history = history.slice(-50);
  saveHistory();
  if (typeof updateUndoBtn === "function") updateUndoBtn();
}
// 履歴の i 番目を戻す（変える前の状態にする）
function undoHistory(i) {
  const h = history[i];
  if (!h) return null;
  state.shifts[h.who][h.date] = h.before
    ? { ...h.before, u: Date.now() }
    : { type: "none", label: "", start: "", end: "", note: "", u: Date.now() };
  history.splice(i, 1);
  saveHistory();
  save();
  return h;
}

const getAvail = (p, date) => state.avail[p][date]?.v || "";
function toggleAvail(p, date, v) {
  state.avail[p][date] = { v: getAvail(p, date) === v ? "" : v, u: Date.now() };
}

// "09:00" → "9"、"09:30" → "9:30"
function hm(t) {
  if (!t) return "";
  const [h, m] = t.split(":");
  return m === "00" ? String(+h) : `${+h}:${m}`;
}
function timeText(e) {
  if (!e.start && !e.end) return "";
  return `${hm(e.start)}-${hm(e.end)}`;
}
function chipHtml(e) {
  if (!e) return `<span class="chip empty">–</span>`;
  if (e.type === "off") return `<span class="chip off">${esc(e.label && e.label.length <= 3 ? e.label : "休み")}</span>` + extraChipHtml(e);
  const main = e.label || (e.type === "work" ? (timeText(e) ? "" : "仕事") : "予定");
  const t = timeText(e);
  // ふたりタブと同じ色（シフト名ごとの色）
  // 名前が長いときは文字を小さくして全部見えるようにする（全角1文字=1、半角=0.55で数える）
  const w = [...(main || "")].reduce((n, ch) => n + (/[\x20-\x7e]/.test(ch) ? 0.55 : 1), 0);
  const fit = w <= 3 ? "" : w <= 4 ? "fit4" : w <= 5 ? "fit5" : "fit6";
  return `<span class="chip ${e.type}" style="--pc:${pillColor(e.label || t || e.type)}">${main ? `<b class="${fit}">${esc(main)}</b>` : ""}${t ? `<small>${esc(t)}</small>` : ""}</span>` + extraChipHtml(e);
}
// 2つ目の予定（カレンダーでは小さく下に出す）
function extraChipHtml(e) {
  // 2つ目の予定もメインと同じ大きさで表示する
  const x = e?.extra;
  if (!x) return "";
  return `<span class="chip-gap"></span>` + chipHtml({ type: x.type === "work" ? "work" : "plan", label: x.label, start: x.start, end: x.end });
}
function describe(e) {
  if (!e) return "未設定";
  const t = timeText(e);
  const base = e.type === "off" ? (e.label || "休み") : (e.label || (e.type === "work" ? "仕事" : "予定"));
  const x = e.extra ? ` ＋ ${[e.extra.label || (e.extra.type === "work" ? "仕事" : "予定"), timeText(e.extra)].filter(Boolean).join(" ")}` : "";
  return [base, t].filter(Boolean).join(" ") + x + (e.note ? `（${e.note}）` : "");
}

// ---------- 表示中の月・画面 ----------
let cur = (() => { const t = new Date(); return { y: t.getFullYear(), m: t.getMonth() + 1 }; })();
let view = "us";

function monthDays(y, m) {
  const first = new Date(y, m - 1, 1).getDay();
  const n = new Date(y, m, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(null);
  for (let d = 1; d <= n; d++) cells.push(ymd(y, m, d));
  while (cells.length % 7) cells.push(null);
  return cells;
}

function calendarHtml(cellFn) {
  const today = todayStr();
  const head = WD.map((w, i) => `<div class="wd ${i === 0 ? "sun" : i === 6 ? "sat" : ""}">${w}</div>`).join("");
  const body = monthDays(cur.y, cur.m).map((date) => {
    if (!date) return `<div class="day blank"></div>`;
    const dow = parseDate(date).getDay();
    const { cls = "", inner = "" } = cellFn(date);
    return `<button type="button" class="day ${cls} ${date === today ? "today" : ""}" data-date="${date}">
      <span class="dn ${dow === 0 ? "sun" : dow === 6 ? "sat" : ""}">${+date.slice(8)}</span>${inner}</button>`;
  }).join("");
  return `<div class="cal">${head}${body}</div>`;
}

const bothOff = (date) => getShift("him", date)?.type === "off" && getShift("her", date)?.type === "off";

function typeBtnHtml(t, attrs = "") {
  const time = t.start || t.end ? `${hm(t.start)}〜${hm(t.end)}` : "";
  return `<button type="button" class="type-btn ${typeKind(t) === "plan" ? "plan" : ""}" style="--pc:${pillColor(t.label)}" ${attrs}><b>${esc(t.label)}</b>${time ? `<small>${esc(time)}</small>` : ""}</button>`;
}
function renderTypes(p) {
  const list = typeList(p);
  $("typeList").innerHTML = list.map((t) => typeBtnHtml(t, `data-tl="${esc(t.label)}"`)).join("")
    + `<button type="button" class="type-add" id="typeAdd">＋ 追加</button>`;
}
function renderPerson(p) {
  renderTypes(p);
  const ro = readOnlyView(p);
  $("typesCard").hidden = ro; $("ocrCard").hidden = ro; $("histBtn").hidden = ro;
  $("personHint").textContent = ro
    ? `${nm(p)}が自分のスマホで入れたシフトが、ここに自動で反映されます（見るだけ）。`
    : "日にちをタップすると下にボタンが出ます。押すとその日に入って、次の日へ進みます。";
  $("personTitle").innerHTML = `<i class="dot ${p}"></i>${esc(nm(p))}のシフト`;
  $("ocrWho").textContent = nm(p);
  $("personCal").innerHTML = calendarHtml((date) => {
    const e = getShift(p, date);
    return { cls: pick && pick.who === p && pick.date === date ? "picked" : "", inner: chipHtml(e) };
  });
}

// シフト名ごとに決まった色をつける（同じ名前はいつも同じ色）
const PILL_COLORS = ["#3fae80", "#e0703f", "#a39c63", "#3f95e0", "#9d7bd8", "#5c7aa6", "#d39a2a", "#2f9e9e", "#c45f8f", "#7a8f3a"];
// 初めて出てきたシフト名から順に色を割り当てて覚えておく（色かぶりを防ぐ）
let colorMap = (() => { try { return JSON.parse(localStorage.getItem("shiftcal.colors") || "{}"); } catch { return {}; } })();
// 元のシフトアプリの色（送ってもらったスクショから）
const PRESET_COLORS = { "2t": "#b2ad7b", 明け: "#a784d2", 新町: "#6882a5" };
// 固定の色（スクショの色や手で選んだ色より優先。遅番＝夜勤の青、中番＝日勤のオレンジ）
const FIXED_COLORS = { 遅番: "#49a3ed", 夜勤: "#49a3ed", 中番: "#e47548", 日勤: "#e47548" };
const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c || "");
function pillColor(key) {
  if (FIXED_COLORS[key]) return FIXED_COLORS[key];
  if (isHex(state.labelColors[key])) return state.labelColors[key];
  if (PRESET_COLORS[key]) return PRESET_COLORS[key];
  if (!(key in colorMap)) {
    const used = new Set(Object.values(colorMap));
    let i = PILL_COLORS.findIndex((_, k) => !used.has(k));
    if (i < 0) i = Object.keys(colorMap).length % PILL_COLORS.length;
    colorMap[key] = i;
    try { localStorage.setItem("shiftcal.colors", JSON.stringify(colorMap)); } catch {}
  }
  return PILL_COLORS[colorMap[key]];
}
let usMode = (() => { try { return localStorage.getItem("shiftcal.usMode") || "name"; } catch { return "name"; } })();
// 1日に予定が複数あるときは、欄を等分して全部の名前を並べる（2つなら半分、3つなら3等分）
function pillHtml(e) {
  const items = e ? [e, ...(e.extra ? [e.extra] : [])] : [];
  if (items.length <= 1) return pillMain(e);
  return `<span class="pill-split n${items.length}">${items.map((x) => pillMain(x, items.length)).join("")}</span>`;
}
function pillMain(e, parts = 1) {
  if (!e) return `<span class="pill none">–</span>`;
  if (e.type === "off") return `<span class="pill off">${esc(e.label && e.label.length <= 3 ? e.label : "休み")}</span>`;
  const t = e.start || e.end ? `${hm(e.start)}〜${hm(e.end)}` : "";
  const name = e.label || (e.type === "work" ? "" : "予定");
  const showTime = usMode === "time" ? !!t : !name && !!t;
  const text = showTime ? t : (name || "仕事");
  const color = pillColor(e.label || timeText(e) || e.type);
  // 分けて並べるときは、名前の長さに合わせて文字を小さくして全部見せる
  let fit = "";
  if (parts > 1) {
    const w = [...text].reduce((n, ch) => n + (/[\x20-\x7e]/.test(ch) ? 0.55 : 1), 0) * parts;
    fit = w <= 6 ? "" : w <= 9 ? "fit-a" : w <= 12 ? "fit-b" : "fit-c";
  }
  return `<span class="pill ${e.type} ${showTime ? "time" : ""} ${fit}" style="--pc:${color}">${esc(text)}</span>`;
}

let usPeople = (() => { try { return localStorage.getItem("shiftcal.usPeople") || "2"; } catch { return "2"; } })();
function renderUs3(withHer = true) {
  const today = todayStr();
  const n = new Date(cur.y, cur.m, 0).getDate();
  const shift = (p, date) => `<div class="us-shift">${pillHtml(getShift(p, date))}</div>`;
  const off = (p, date) => getShift(p, date)?.type === "off";
  let rows = "";
  for (let d = 1; d <= n; d++) {
    const date = ymd(cur.y, cur.m, d);
    const dow = parseDate(date).getDay();
    const meFr = off("him", date) && off(FRIEND, date);
    const all = withHer && meFr && off("her", date);
    const cls = [all ? "all-off" : meFr && "me-fr-off", date === today && "today", date < today && "past", dow === 0 && "sun", dow === 6 && "sat"].filter(Boolean).join(" ");
    rows += `<div class="us-row three ${withHer ? "" : "two"} ${cls}">
      <div class="us-date"><b>${pad(d)}</b><small>(${WD[dow]})</small></div>
      ${shift("him", date)}${shift(FRIEND, date)}${withHer ? shift("her", date) : ""}
    </div>`;
  }
  $("usHead").innerHTML = `<div class="us-head three ${withHer ? "" : "two"}"><span></span><span><i class="dot him"></i>${esc(nm("him"))}</span><span><i class="dot fr"></i>${esc(nm(FRIEND))}</span>${withHer ? `<span><i class="dot her"></i>${esc(nm("her"))}</span>` : ""}</div>`;
  $("usCal").innerHTML = `<div class="us-list">${rows}</div>`;
}
function renderUs() {
  const solo = guestOnly(); // 友達から届いた合言葉だけ：自分と友達の2人を並べる
  const three = solo || (hasFriend() && usPeople === "3");
  $("usPeople").hidden = !hasFriend() || solo;
  $("legendAll3").hidden = solo;
  document.querySelectorAll("#usPeople button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.people === (three ? "3" : "2")));
  $("legend2").hidden = three; $("legend3").hidden = !three;
  $("us3Note").hidden = !three || solo;
  if (three) {
    renderUs3(!solo);
    document.querySelectorAll("#usMode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === usMode));
    return;
  }
  const today = todayStr();
  const n = new Date(cur.y, cur.m, 0).getDate();
  const ox = (p, date) => {
    const a = getAvail(p, date);
    return `<div class="ox">
        <button type="button" class="ok" data-av="ok" data-who="${p}" data-d="${date}" aria-pressed="${a === "ok"}" aria-label="${esc(nm(p))}：行ける">○</button>
        <button type="button" class="ng" data-av="ng" data-who="${p}" data-d="${date}" aria-pressed="${a === "ng"}" aria-label="${esc(nm(p))}：無理">✕</button>
      </div>`;
  };
  // ふたりタブは見るだけ（シフトの変更はそれぞれのカレンダーで）
  const shift = (p, date) => `<div class="us-shift">${pillHtml(getShift(p, date))}</div>`;
  let rows = "";
  for (let d = 1; d <= n; d++) {
    const date = ymd(cur.y, cur.m, d);
    const dow = parseDate(date).getDay();
    const bothOk = getAvail("him", date) === "ok" && getAvail("her", date) === "ok";
    const cls = [bothOff(date) && "both-off", bothOk && "both-ok", date === today && "today", date < today && "past", dow === 0 && "sun", dow === 6 && "sat"].filter(Boolean).join(" ");
    rows += `<div class="us-row ${cls}">
      <div class="us-date"><b>${pad(d)}</b><small>(${WD[dow]})</small></div>
      ${shift("him", date)}${ox("him", date)}
      <div class="us-mid">${bothOk ? `<span class="heart" aria-label="2人とも○">♡</span>` : ""}</div>
      ${shift("her", date)}${ox("her", date)}
    </div>`;
  }
  $("usHead").innerHTML = `<div class="us-head"><span></span><span class="h-him"><i class="dot him"></i>${esc(nm("him"))}</span><span></span><span class="h-her"><i class="dot her"></i>${esc(nm("her"))}</span></div>`;
  $("usCal").innerHTML = `<div class="us-list">${rows}</div>`;
  document.querySelectorAll("#usMode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === usMode));
}
$("usPeople").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-people]");
  if (!b) return;
  usPeople = b.dataset.people;
  try { localStorage.setItem("shiftcal.usPeople", usPeople); } catch {}
  renderUs();
});
$("usMode").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-mode]");
  if (!b) return;
  usMode = b.dataset.mode;
  try { localStorage.setItem("shiftcal.usMode", usMode); } catch {}
  renderUs();
});

function renderNames() {
  document.querySelectorAll(".nm-him").forEach((el) => (el.textContent = nm("him")));
  document.querySelectorAll(".nm-her").forEach((el) => (el.textContent = nm("her")));
  document.querySelectorAll(".nm-fr").forEach((el) => (el.textContent = state.names.fr || "友達"));
}

function render() {
  $("monthLabel").textContent = `${cur.y}年${cur.m}月`;
  { const t = new Date(); $("todayBtn").hidden = cur.y === t.getFullYear() && cur.m === t.getMonth() + 1; } // 今月以外を見ているときだけ出す
  renderNames();
  document.body.dataset.view = view;
  if (view === FRIEND && !hasFriend()) view = "us";
  $("view-person").hidden = !isPersonView(view);
  $("view-us").hidden = view !== "us";
  $("view-settings").hidden = view !== "settings";
  document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  if (isPersonView(view)) renderPerson(view);
  document.querySelector('.tabbar [data-view="fr"]').hidden = !hasFriend();
  document.querySelector('.tabbar [data-view="her"]').hidden = guestOnly();
  document.querySelector('.tabbar [data-view="us"]').textContent = guestOnly() ? "照らし合わせ" : "ふたり";
  document.querySelector(".tabbar").classList.toggle("five", hasFriend() && !guestOnly());
  if (view === "us") renderUs();
}

// ---------- 日にちの編集 ----------
let editing = null; // { date, who }
function openDay(date, who) {
  editing = { date, who, fixed: isPersonView(view) };
  $("dTitle").textContent = dateLabel(date);
  $("dWho").hidden = editing.fixed;
  $("dWho").innerHTML = PEOPLE.map((p) =>
    `<button type="button" data-who="${p}"><i class="dot ${p}"></i>${esc(nm(p))}<small>${esc(describe(getShift(p, date)))}</small></button>`).join("");
  fillDayForm();
  $("dayDialog").showModal();
}
function fillDayForm() {
  const e = getShift(editing.who, editing.date);
  editing.type = e?.type || "none";
  $("dLabel").value = e?.type === "off" ? "" : (e?.label || ""); // 休みの名前（「休み」「公休」など）は仕事の名前に持ち越さない
  $("dStart").value = e?.start || "";
  $("dEnd").value = e?.end || "";
  $("dNote").value = e?.note || "";
  editing.extra = e?.extra ? { ...e.extra } : null;
  fillExtra();
  updateColorField();
  document.querySelectorAll("#dWho button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.who === editing.who));
  renderTypeSeg();
}
// ---- 2つ目の予定 ----
function fillExtra() {
  const x = editing.extra;
  $("dExtraBox").hidden = !x;
  $("dExtraAdd").hidden = !!x || editing.type === "none";
  if (!x) return;
  $("xLabel").value = x.label || "";
  $("xStart").value = x.start || "";
  $("xEnd").value = x.end || "";
  renderExtraSeg();
}
function renderExtraSeg() {
  const x = editing.extra;
  $("xType").innerHTML = [["plan", "予定"], ["work", "仕事"]].map(([id, l]) =>
    `<button type="button" data-xt="${id}" aria-checked="${x.type === id}" class="t-${id}">${l}</button>`).join("");
  const cur = $("xLabel").value.trim();
  const list = typeList(editing.who, x.type);
  $("xQuick").hidden = !list.length;
  $("xQuick").innerHTML = list.map((t) => typeBtnHtml(t, `data-xq="${esc(t.label)}" aria-pressed="${t.label === cur}"`)).join("");
}
function readExtra() {
  if (!editing.extra) return null;
  return cleanExtra({ type: editing.extra.type, label: $("xLabel").value.trim(), start: $("xStart").value, end: $("xEnd").value });
}
$("dExtraAdd").addEventListener("click", () => { editing.extra = { type: "plan", label: "", start: "", end: "" }; fillExtra(); $("xLabel").focus(); });
$("dExtraDel").addEventListener("click", () => { editing.extra = null; fillExtra(); });
$("xType").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-xt]");
  if (!b) return;
  editing.extra.type = b.dataset.xt;
  renderExtraSeg();
});
$("xQuick").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-xq]");
  if (!b) return;
  const t = state.types[editing.who][b.dataset.xq];
  $("xLabel").value = b.dataset.xq;
  $("xStart").value = t?.start || "";
  $("xEnd").value = t?.end || "";
  renderExtraSeg();
});
$("xLabel").addEventListener("input", () => renderExtraSeg());
function updateColorField() {
  const label = $("dLabel").value.trim();
  $("dColorField").hidden = !label || !!FIXED_COLORS[label]; // 固定の色のシフトは色を選ばせない
  if (label) {
    const c = pillColor(label);
    $("dColor").value = isHex(c) ? c : "#888888";
  }
}
$("dLabel").addEventListener("input", updateColorField);
function renderQuick() {
  // 開いた時点から仕事の種類（遅番など）を出しておく。「予定」を選んでいるときは予定の種類
  const list = typeList(editing.who, editing.type === "plan" ? "plan" : "work");
  $("dQuick").hidden = !list.length;
  $("dQuickHint").hidden = !list.length;
  const cur = $("dLabel").value.trim();
  $("dQuick").innerHTML = list.map((t) => typeBtnHtml(t, `data-q="${esc(t.label)}" aria-pressed="${t.label === cur}"`)).join("");
}
$("dQuick").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-q]");
  if (!b) return;
  const t = state.types[editing.who][b.dataset.q];
  editing.type = typeKind(t); // 休み・未設定の状態から押しても、その種類（仕事／予定）で入れる
  renderTypeSeg();
  $("dLabel").value = b.dataset.q;
  $("dStart").value = t?.start || "";
  $("dEnd").value = t?.end || "";
  updateColorField(); renderQuick();
  quickCommit(); // 種類のボタンを押したら、そのまま入れて閉じる
});
$("dLabel").addEventListener("input", () => renderQuick());
function renderTypeSeg() {
  $("dType").innerHTML = TYPES.map((t) =>
    `<button type="button" role="radio" data-type="${t.id}" aria-checked="${t.id === editing.type}" class="t-${t.id}">${t.label}</button>`).join("");
  $("dWorkFields").hidden = editing.type === "off" || editing.type === "none";
  $("dExtraAdd").hidden = !!editing.extra || editing.type === "none";
  if (editing.type === "none") { editing.extra = null; $("dExtraBox").hidden = true; }
  renderQuick();
}
$("dWho").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-who]");
  if (!b) return;
  editing.who = b.dataset.who;
  fillDayForm();
});
$("dType").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-type]");
  if (!b) return;
  editing.type = b.dataset.type;
  // 名前欄に休みを表す言葉が残っていたら消す
  if (/^(休|休み|公休|有給|有休|希望休|OFF|オフ|×)$/i.test($("dLabel").value.trim())) $("dLabel").value = "";
  updateColorField();
  renderTypeSeg();
  if (editing.type === "off" || editing.type === "none") quickCommit(); // 休み・未設定は押しただけで入れる
});
$("dayDialog").addEventListener("close", () => {
  if ($("dayDialog").returnValue === "save" && editing) commitDay();
});
// ワンタッチで入れる：今の内容で保存して閉じ、「元に戻す」を少しだけ出す
function quickCommit() {
  const { who, date } = editing;
  const n = history.length;
  commitDay();
  $("dayDialog").close("quick");
  const idx = history.length > n ? history.length - 1 : -1;
  showToast(`${dateLabel(date)}：${describe(getShift(who, date))}`, () => {
    if (idx >= 0 && history[idx]?.who === who && history[idx]?.date === date) { undoHistory(idx); render(); }
  });
}
let toastTimer = null, toastUndo = null;
function showToast(text, undo) {
  $("toastText").textContent = text;
  toastUndo = undo;
  $("toastUndo").hidden = !undo;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; toastUndo = null; }, 8000);
}
$("toastUndo").addEventListener("click", () => {
  if (!toastUndo) { $("toast").hidden = true; return; }
  if (toastUndo) toastUndo();
  toastUndo = null; $("toast").hidden = true;
});
function commitDay() {
  const isOff = editing.type === "off";
  setShift(editing.who, editing.date, {
    type: editing.type,
    label: isOff ? "" : $("dLabel").value.trim(),
    start: isOff ? "" : $("dStart").value,
    end: isOff ? "" : $("dEnd").value,
    note: editing.type === "none" ? "" : $("dNote").value.trim(),
    extra: readExtra(),
  });
  const xe = readExtra();
  if (xe?.label) ensureType(editing.who, xe.label, xe.start, xe.end, xe.type);
  const label = $("dLabel").value.trim();
  if (!isOff && editing.type !== "none" && label && $("dColor").value.toLowerCase() !== pillColor(label).toLowerCase()) {
    state.labelColors[label] = $("dColor").value.toLowerCase();
  }
  if (editing.type === "work" || editing.type === "plan") ensureType(editing.who, label, $("dStart").value, $("dEnd").value, editing.type);
  save();
  render();
}
document.querySelector("main").addEventListener("click", (ev) => {
  const av = ev.target.closest("[data-av]");
  if (av) {
    toggleAvail(av.dataset.who, av.dataset.d, av.dataset.av);
    save(); render();
    return;
  }
  const tb = ev.target.closest("[data-tl], #typeAdd");
  if (tb) { openType(tb.dataset.tl || ""); return; }
  const b = ev.target.closest("[data-date]");
  if (!b || !isPersonView(view)) return;
  if (readOnlyView(view)) { showToast(`${nm(view)}のシフトは${nm(view)}が自分で入れます`, null); return; }
  openPicker(b.dataset.date);
});

// ---------- 連続入力（画面下の欄。押すと入って次の日へ進む） ----------
let pick = null; // { who, date, extra: 2つ目を入れるモードか }
let pkHtml = ""; // 下の欄のボタンの中身（同じなら作り直さない）
function addDays(date, n) {
  const d = parseDate(date); d.setDate(d.getDate() + n);
  return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate());
}
function openPicker(date) {
  pick = { who: view, date, extra: false };
  showPickDate();
}
function closePicker() {
  pick = null;
  $("picker").hidden = true;
  document.body.classList.remove("picking");
  render();
}
function showPickDate() {
  const [y, m] = pick.date.split("-").map(Number);
  if (y !== cur.y || m !== cur.m) cur = { y, m }; // 月をまたいだらカレンダーも移動
  render();
  renderPicker();
  // 入力中の日が下の欄に隠れているときだけ、すぐに（アニメーションなしで）スクロールする。
  // なめらかに動かすと、動いている間のタップがiPhoneで「スクロールを止める」だけに使われ、ボタンが反応しないため
  const cell = document.querySelector(`#personCal [data-date="${pick.date}"]`);
  if (cell) {
    const r = cell.getBoundingClientRect();
    const top = $("picker").getBoundingClientRect().top;
    const head = document.querySelector(".topbar").getBoundingClientRect().bottom;
    if (r.bottom > top - 8 || r.top < head + 4) cell.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
}
function renderPicker() {
  if (!pick) return;
  const { who, date } = pick;
  document.body.classList.add("picking");
  $("picker").hidden = false;
  $("pkDate").textContent = dateLabel(date);
  $("pkNow").textContent = getShift(who, date) ? describe(getShift(who, date)) : "未設定";
  const work = typeList(who, "work"), plan = typeList(who, "plan");
  const main = getShift(who, date);
  const ex = !!pick.extra;
  $("picker").classList.toggle("extra-mode", ex);
  $("pkMsg").textContent = ex ? "2つ目に入れる予定を押してください" : "押すと入って次の日へ進みます";
  const html =
    (ex ? "" : `<button type="button" class="pk-off" data-pk="off">休み</button>`) +
    (ex ? plan.concat(work) : work.concat(plan)).map((t) => typeBtnHtml(t, `data-pk="t" data-l="${esc(t.label)}"`)).join("") +
    (ex ? (main?.extra ? `<button type="button" class="pk-none" data-pk="none">2つ目を消す</button>` : "")
        : `<button type="button" class="pk-none" data-pk="none">消す</button>`) +
    // メインが入っている日だけ「＋2つ目」を出す（2つ目はメインの予定に付けて入れるため）
    (main ? `<button type="button" class="pk-extra" data-pk="extra" aria-pressed="${ex}">${ex ? "やめる" : "＋2つ目"}</button>` : "");
  // 中身が変わらないときは作り直さない（指が触れている間にボタンを作り直すと、iPhoneでタップが消えることがあるため）
  if (html !== pkHtml) { pkHtml = html; $("pkBtns").innerHTML = html; }
}
$("pkBtns").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-pk]");
  if (!b || !pick) return;
  const { who, date } = pick;
  const old = state.shifts[who][date];
  if (b.dataset.pk === "extra") { pick.extra = !pick.extra; renderPicker(); return; }
  if (pick.extra) {
    // 2つ目の予定として入れる（メインはそのまま。日にちは進めない）
    const t = state.types[who][b.dataset.l];
    const extra = b.dataset.pk === "none" ? null : { type: typeKind(t), label: b.dataset.l, start: t?.start || "", end: t?.end || "" };
    setShift(who, date, { ...old, extra });
    save();
    pick.extra = false;
    render(); renderPicker();
    return;
  }
  const keep = { note: old?.note || "", extra: old?.extra || null }; // メモと2つ目の予定は残す
  if (b.dataset.pk === "off") setShift(who, date, { type: "off", ...keep });
  else if (b.dataset.pk === "none") setShift(who, date, { type: "none" });
  else {
    const t = state.types[who][b.dataset.l];
    setShift(who, date, { type: typeKind(t), label: b.dataset.l, start: t?.start || "", end: t?.end || "", ...keep });
  }
  save();
  pick.date = addDays(date, 1); // 次の日へ
  showPickDate();
});
// ---- 戻す（直前の変更を1つずつ前の状態に戻す。履歴を使う） ----
function updateUndoBtn() {
  $("pkUndo").disabled = !history.length;
}
$("pkUndo").addEventListener("click", () => {
  const h = undoHistory(history.length - 1);
  if (!h) return;
  if (pick && pick.who === h.who) { pick.date = h.date; pick.extra = false; showPickDate(); } else render(); // 戻した日に移る
  updateUndoBtn();
});

// ---- 最近の変更の一覧 ----
function timeLabel(t) {
  const d = new Date(t), now = new Date();
  const hm2 = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === now.toDateString() ? `今日 ${hm2}` : `${d.getMonth() + 1}/${d.getDate()} ${hm2}`;
}
function renderHistory() {
  $("histList").innerHTML = history.length
    ? history.map((h, i) => ({ h, i })).reverse().map(({ h, i }) => `
      <div class="hist-row">
        <div class="hist-main">
          <b>${dateLabel(h.date)}</b> <span class="hist-who"><i class="dot ${h.who}"></i>${esc(nm(h.who))}</span>
          <div class="hist-change"><span>${esc(describe(h.before))}</span> → <b>${esc(describe(h.after))}</b></div>
          <small>${timeLabel(h.at)}に変更</small>
        </div>
        <button type="button" data-hist="${i}">戻す</button>
      </div>`).join("")
    : `<p class="empty">まだ変更はありません</p>`;
}
$("histBtn").addEventListener("click", () => { renderHistory(); $("histDialog").showModal(); });
$("histList").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-hist]");
  if (!b) return;
  const h = undoHistory(+b.dataset.hist);
  if (h) {
    const [y, m] = h.date.split("-").map(Number); cur = { y, m }; // 戻した日の月を表示
    render(); renderPicker(); updateUndoBtn(); renderHistory();
    showToast(`${dateLabel(h.date)} を「${describe(h.before)}」に戻しました`, null);
  }
});
$("pkPrev").addEventListener("click", () => { if (pick) { pick.date = addDays(pick.date, -1); pick.extra = false; showPickDate(); } });
$("pkNext").addEventListener("click", () => { if (pick) { pick.date = addDays(pick.date, 1); pick.extra = false; showPickDate(); } });
$("pkClose").addEventListener("click", closePicker);
$("pkDetail").addEventListener("click", () => { if (pick) { const d = pick.date; closePicker(); openDay(d, view); } });

// ---------- スクショ読み取り ----------
let shots = []; // {dataUrl, base64}
let ocr = null; // { who, entries: [{date,type,label,start,end,on}], note }

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("画像を読み込めませんでした")); };
    img.src = url;
  });
}
// 文字が読めるよう長辺1600pxまでのJPEGにする
async function toJpeg(file, maxSide = 1600) {
  const img = await loadImage(file);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (!iw || !ih) throw new Error("画像のサイズを読み取れませんでした");
  const scale = Math.min(1, maxSide / Math.max(iw, ih));
  const cv = document.createElement("canvas");
  cv.width = Math.round(iw * scale); cv.height = Math.round(ih * scale);
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  const dataUrl = cv.toDataURL("image/jpeg", 0.9);
  if (!dataUrl.startsWith("data:image/jpeg")) throw new Error("画像の変換に失敗しました");
  return { dataUrl, base64: dataUrl.split(",")[1] };
}
function renderThumbs() {
  $("thumbs").innerHTML = shots.map((s, i) =>
    `<div class="thumb"><img src="${s.dataUrl}" alt="スクショ${i + 1}"><button type="button" data-rm="${i}" aria-label="外す">×</button></div>`).join("");
  $("ocrBtn").disabled = !shots.length;
}
$("shotInput").addEventListener("change", async (ev) => {
  const files = [...ev.target.files].slice(0, 6 - shots.length);
  ev.target.value = "";
  $("shotBtn").classList.add("busy");
  try {
    for (const f of files) shots.push(await toJpeg(f));
  } catch (e) { alert(e.message); }
  $("shotBtn").classList.remove("busy");
  renderThumbs();
});
$("thumbs").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-rm]");
  if (!b) return;
  shots.splice(+b.dataset.rm, 1);
  renderThumbs();
});

const OCR_SCHEMA = {
  type: "object",
  properties: {
    entries: {
      type: "array",
      items: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD" },
          type: { type: "string", enum: ["work", "off", "plan"] },
          label: { type: "string", description: "画像に書かれていたシフト名・予定名（例：早番、A、飲み会）。なければ空文字" },
          start: { type: "string", description: "開始時刻 HH:MM（24時間）。わからなければ空文字" },
          end: { type: "string", description: "終了時刻 HH:MM（24時間）。わからなければ空文字" },
          color: { type: "string", description: "画像でそのシフト名に付いている背景色（文字色ではなく）を #rrggbb で。色が付いていなければ空文字" },
        },
        required: ["date", "type", "label", "start", "end", "color"],
        additionalProperties: false,
      },
    },
    note: { type: "string", description: "読み取りで迷った点・前提にしたことを短く。なければ空文字" },
  },
  required: ["entries", "note"],
  additionalProperties: false,
};

function ocrPrompt(who, hint) {
  return `これは「${nm(who)}」の勤務シフトや予定が写ったスクリーンショットです（シフト表、カレンダーアプリ、勤務管理アプリ、LINEのメッセージなど）。
読み取れる日ごとの予定を entries に入れてください。

- 今日は ${todayStr()}、アプリで今表示している月は ${cur.y}年${cur.m}月 です。画像に年や月が書かれていなければ、表示中の月かその近くとして解釈してください。
- type：仕事・出勤・シフト勤務は "work"。「明け」（夜勤明け）も仕事のシフトとして "work" にしてください。休み・公休・有給・希望休・「休」「×」「OFF」「/」などは "off"。仕事以外の予定（遊び・用事など）は "plan"。
- シフト表で複数人が並んでいる場合は「${nm(who)}」本人の行・列だけを読んでください。どれが本人か判断できない場合は、note にそう書いてください。
- シフト表で、空欄が明らかに「休み」を意味している場合は "off" にしてください。カレンダーで単に何も書かれていない日は出力しないでください。
- 時刻は24時間表記の HH:MM（例 "09:00"、"22:30"）。「9-18」なら start "09:00" end "18:00"。日をまたぐ場合も end はそのまま（例 "02:00"）。
- 同じ日に複数の予定がある場合は1件にまとめ、仕事があれば type は "work" にしてください。
- シフト名に色（背景色）が付いている場合は、その色を color に #rrggbb でできるだけ正確に入れてください。同じシフト名なら同じ色にしてください。
- 推測しすぎず、読み取れたものだけを入れてください。${hint ? `\n\n本人からの補足：${hint}` : ""}`;
}

async function readShots(who, hint, model = getModel(), images = shots) {
  const t0 = performance.now();
  const apiKey = getKey();
  if (!apiKey) throw new Error("APIキーが未設定です。「設定」画面で入力してください。");
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  let res;
  try {
    res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: OCR_SCHEMA } },
      messages: [{
        role: "user",
        content: [
          ...images.flatMap((s, i) => [
            { type: "text", text: `画像${i + 1}` },
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: s.base64 } },
          ]),
          { type: "text", text: ocrPrompt(who, hint) },
        ],
      }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("APIキーが正しくないようです。設定画面で確認してください。");
    if (e instanceof Anthropic.RateLimitError) throw new Error("混み合っています。少し待ってからもう一度試してください。");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("通信できませんでした。電波の状態を確認してください。");
    if (e instanceof Anthropic.APIError && e.status === 400 && /credit|balance/i.test(e.message)) throw new Error("APIのクレジット残高が足りないようです。");
    if (e instanceof Anthropic.APIError) throw new Error(`AIの呼び出しに失敗しました（${e.status ?? ""}）：${e.message}`);
    throw e;
  }
  if (res.stop_reason === "refusal") throw new Error("AIが読み取れませんでした。別の画像で試してください。");
  if (res.stop_reason === "max_tokens") throw new Error("AIの回答が途中で切れました。画像を減らしてもう一度試してください。");
  // Opus 5.6 は、決めた形（JSON）どおりに書けなかったときにこの理由で止まる。そのときの中身は使わない
  if (res.stop_reason === "schema_enforcement_failed") throw new Error("AIの回答の形が崩れていました。もう一度「読み取る」を押してください。");
  const tb = [...res.content].reverse().find((b) => b.type === "text"); // 最後の text に答えが入る
  if (!tb) throw new Error("AIの回答を読み取れませんでした。");
  const data = JSON.parse(tb.text);
  const okTime = (t) => (/^\d{1,2}:\d{2}$/.test(t) ? t.padStart(5, "0") : "");
  const entries = (data.entries || [])
    .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date) && !isNaN(parseDate(e.date)))
    .map((e) => ({ date: e.date, type: e.type === "off" && isWorkLabel(e.label) ? "work" : e.type, label: e.label || "", start: okTime(e.start), end: okTime(e.end), color: isHex(e.color) ? e.color.toLowerCase() : "", on: true }))
    .sort((a, b) => a.date.localeCompare(b.date));
  // 同じ日が重複したら後のものを使う
  const byDate = new Map(entries.map((e) => [e.date, e]));
  const u = res.usage || {};
  const inTok = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  const outTok = u.output_tokens || 0;
  return { who, entries: [...byDate.values()], note: data.note || "",
    stats: { model: res.model || model, ms: Math.round(performance.now() - t0), inTok, outTok, usd: (inTok * PRICE.in + outTok * PRICE.out) / 1e6 } };
}

function renderOcr(msg) {
  if (msg) { $("ocrResult").innerHTML = msg; return; }
  if (!ocr) { $("ocrResult").innerHTML = ""; return; }
  if (!ocr.entries.length) {
    $("ocrResult").innerHTML = `<p class="error">予定を読み取れませんでした。${esc(ocr.note)}</p>`;
    return;
  }
  const n = ocr.entries.filter((e) => e.on).length;
  $("ocrResult").innerHTML = `
    <div class="ocr">
      <p class="note">${esc(nm(ocr.who))}の予定として ${ocr.entries.length}件 読み取りました。入れない日はチェックを外してください。${ocr.note ? `<br>AIのメモ：${esc(ocr.note)}` : ""}</p>
      ${ocr.entries.map((e, i) => {
        const old = getShift(ocr.who, e.date);
        return `<label class="ocr-row">
          <input type="checkbox" data-i="${i}" ${e.on ? "checked" : ""}>
          <b>${dateLabel(e.date)}</b>
          <span class="t-${e.type}">${esc(describe(e))}</span>
          ${old ? `<small>上書き（今：${esc(describe(old))}）</small>` : ""}
        </label>`;
      }).join("")}
      <button type="button" class="primary wide" id="applyOcr" ${n ? "" : "disabled"}>${n}件をカレンダーに入れる</button>
    </div>`;
}
$("ocrResult").addEventListener("change", (ev) => {
  const cb = ev.target.closest("input[data-i]");
  if (!cb) return;
  ocr.entries[+cb.dataset.i].on = cb.checked;
  renderOcr();
});
$("ocrResult").addEventListener("click", (ev) => {
  if (ev.target.id !== "applyOcr") return;
  const picked = ocr.entries.filter((e) => e.on);
  for (const e of picked) {
    setShift(ocr.who, e.date, { ...e, note: "", extra: state.shifts[ocr.who][e.date]?.extra });
    // 元のアプリの色を引き継ぐ。ただし一度決まったシフト名の色は変えない（同じ名前は同じ色に固定）
    if (e.label && e.type !== "off" && e.color && !isHex(state.labelColors[e.label]) && !PRESET_COLORS[e.label] && !FIXED_COLORS[e.label]) state.labelColors[e.label] = e.color;
    if (e.type === "work" || e.type === "plan") ensureType(ocr.who, e.label, e.start, e.end, e.type);
  }
  save();
  // 入れた予定の月を表示する
  if (picked.length) { const [y, m] = picked[0].date.split("-").map(Number); cur = { y, m }; }
  ocr = null; shots = [];
  renderThumbs(); renderOcr();
  $("ocrHint").value = "";
  render();
  $("personCal").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("ocrBtn").addEventListener("click", async () => {
  const who = view;
  const btn = $("ocrBtn");
  btn.disabled = true; btn.textContent = "読み取り中…";
  renderOcr(`<p class="note">AIが画像を読んでいます（十数秒〜1分ほど）…</p>`);
  try {
    ocr = await readShots(who, $("ocrHint").value.trim());
    renderOcr();
  } catch (e) {
    ocr = null;
    renderOcr(`<p class="error">${esc(e.message)}</p>`);
  } finally {
    btn.textContent = "読み取る";
    btn.disabled = !shots.length;
  }
});

// 一度シフト（仕事）として使った名前か（休みの言葉は除く）
function isWorkLabel(label) {
  if (!label || OFF_WORD.test(label)) return false;
  if (FIXED_COLORS[label] || PRESET_COLORS[label]) return true;
  return PEOPLE.some((p) => state.types[p][label] && !state.types[p][label].del && typeKind(state.types[p][label]) === "work");
}
// 休みとして入ってしまったシフト名（例：明け）を仕事に直す。同じ名前はいつも同じ見た目にするため
function fixOffLabels() {
  let changed = false;
  const now = Date.now();
  for (const p of PEOPLE) {
    for (const [date, e] of Object.entries(state.shifts[p])) {
      if (e.type === "off" && isWorkLabel(e.label)) {
        state.shifts[p][date] = { ...e, type: "work", u: now };
        changed = true;
      }
    }
  }
  return changed;
}

// ---------- 読み取りの比較（AIのモデル） ----------
let cmpShots = [];
function renderModelPick() {
  const cur = getModel();
  $("modelNow").textContent = `今使っているモデル：${modelName(cur)}`;
  $("modelPick").innerHTML = MODELS.map((m) => `<button type="button" data-model="${m.id}" aria-pressed="${m.id === cur}">${m.name}<small>${m.note}</small></button>`).join("");
  $("cmpWho").innerHTML = ["him", "her", FRIEND].filter((p) => p !== "her" || !guestOnly()).filter((p) => p !== FRIEND || hasFriend())
    .map((p) => `<option value="${p}">${esc(nm(p))}</option>`).join("");
}
function setModel(id) {
  try { localStorage.setItem(MODEL_KEY, id); } catch {}
  renderModelPick();
  showToast(`スクショの読み取りを ${modelName(id)} にしました`, null);
}
$("modelPick").addEventListener("click", (ev) => { const b = ev.target.closest("[data-model]"); if (b) setModel(b.dataset.model); });
$("cmpInput").addEventListener("change", async (ev) => {
  const files = [...ev.target.files].slice(0, 6);
  ev.target.value = "";
  cmpShots = [];
  try { for (const f of files) cmpShots.push(await toJpeg(f)); } catch (e) { alert(e.message); }
  $("cmpThumbs").innerHTML = cmpShots.map((s, i) => `<div class="thumb"><img src="${s.dataUrl}" alt="スクショ${i + 1}"></div>`).join("");
  $("cmpRun").disabled = !cmpShots.length;
});
const yen = (usd) => `約${Math.max(1, Math.round(usd * 150))}円`;
$("cmpRun").addEventListener("click", async () => {
  if (!cmpShots.length) return;
  const who = $("cmpWho").value, hint = $("cmpHint").value.trim();
  const btn = $("cmpRun");
  btn.disabled = true; btn.textContent = "2つのモデルで読み取り中…";
  $("cmpResult").innerHTML = `<p class="note">同じスクショを ${MODELS.map((m) => m.name).join(" と ")} で同時に読み取っています（十数秒〜1分ほど）…</p>`;
  const results = await Promise.allSettled(MODELS.map((m) => readShots(who, hint, m.id, cmpShots)));
  btn.disabled = false; btn.textContent = "2つのモデルで読み取る";
  renderCompare(results);
});
function renderCompare(results) {
  const ok = results.map((r) => (r.status === "fulfilled" ? r.value : null));
  const maps = ok.map((r) => new Map((r?.entries || []).map((e) => [e.date, e])));
  const dates = [...new Set(maps.flatMap((m) => [...m.keys()]))].sort();
  const cell = (e) => (e ? esc(describe(e)) : `<span class="cmp-none">なし</span>`);
  let diff = 0;
  const rows = dates.map((d) => {
    const vals = maps.map((m) => m.get(d));
    const same = vals.every((v) => describe(v || null) === describe(vals[0] || null));
    if (!same) diff++;
    return { same, html: `<tr class="${same ? "" : "diff"}"><th>${dateLabel(d)}</th>${vals.map((v) => `<td>${cell(v)}</td>`).join("")}</tr>` };
  });
  const table = (list) => `<div class="cmp-table-wrap"><table class="cmp-table"><thead><tr><th></th>${MODELS.map((m) => `<th>${m.name}</th>`).join("")}</tr></thead><tbody>${list.map((r) => r.html).join("")}</tbody></table></div>`;
  const head = MODELS.map((m, i) => {
    const r = results[i];
    if (r.status === "rejected") return `<div class="cmp-card err"><b>${m.name}</b><p class="error">${esc(r.reason?.message || String(r.reason))}</p></div>`;
    const st = r.value.stats;
    return `<div class="cmp-card"><b>${m.name}</b><span class="cmp-sub">${m.note}</span>
      <dl><dt>読み取った日</dt><dd>${r.value.entries.length}日</dd><dt>かかった時間</dt><dd>${(st.ms / 1000).toFixed(1)}秒</dd><dt>料金の目安</dt><dd>${yen(st.usd)}</dd></dl>
      ${r.value.note ? `<p class="note">AIのメモ：${esc(r.value.note)}</p>` : ""}
      <button type="button" class="${getModel() === m.id ? "" : "primary"}" data-use="${m.id}">${getModel() === m.id ? "使用中" : `${m.name}を使う`}</button></div>`;
  }).join("");
  $("cmpResult").innerHTML = `
    <div class="cmp-cards">${head}</div>
    ${dates.length ? `<p class="note">${diff ? `<b>${diff}日</b>で読み取りが違いました。` : "全部の日で同じ読み取りでした。"}カレンダーには何も入れていません。</p>
    ${diff ? `<h3 class="cmp-h">違った日</h3>${table(rows.filter((r) => !r.same))}` : ""}
    <details class="cmp-all"><summary>全部の日を見る（${dates.length}日）</summary>${table(rows)}</details>` : ""}
    <p class="hint">料金は1ドル150円で計算した目安です。</p>`;
}
$("cmpResult").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-use]");
  if (!b) return;
  setModel(b.dataset.use);
  $("cmpResult").querySelectorAll("[data-use]").forEach((x) => { const me = x.dataset.use === getModel(); x.className = me ? "" : "primary"; x.textContent = me ? "使用中" : `${modelName(x.dataset.use)}を使う`; });
});

// ---------- シフトの種類（名前・色・時間） ----------
let typeEditing = null; // { who, label }
function openType(label) {
  const who = view;
  typeEditing = { who, label };
  const t = label ? state.types[who][label] : null;
  $("tTitle").textContent = label ? `${nm(who)}のシフト「${label}」` : `${nm(who)}のシフトを追加`;
  $("tName").value = label;
  $("tKind").value = typeKind(t);
  $("tStart").value = t?.start || "";
  $("tEnd").value = t?.end || "";
  $("tColor").value = label ? pillColor(label) : "#3f95e0";
  updateTypeColorField();
  $("tDelete").hidden = !label;
  // 追加のときは、相手の種類のうち自分にまだないものを並べて、押すだけでコピーできるようにする
  const other = who === "her" ? "him" : "him" === who ? "her" : "him";
  const copyable = label ? [] : typeList(other).filter((t) => !state.types[who][t.label] || state.types[who][t.label].del);
  $("tCopyBox").hidden = !copyable.length;
  $("tCopyTitle").textContent = `${nm(other)}の種類から押して追加`;
  $("tCopy").innerHTML = copyable.map((t) => typeBtnHtml(t, `data-copy-l="${esc(t.label)}"`)).join("");
  $("typeDialog").returnValue = "";
  $("typeDialog").showModal();
}
$("tCopy").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-copy-l]");
  if (!b || !typeEditing) return;
  const { who } = typeEditing;
  const other = who === "her" ? "him" : "him" === who ? "her" : "him";
  const t = state.types[other][b.dataset.copyL];
  if (!t) return;
  state.types[who][b.dataset.copyL] = { start: t.start || "", end: t.end || "", u: Date.now(), ...(typeKind(t) === "plan" ? { kind: "plan" } : {}) };
  save(); render(); renderPicker();
  $("typeDialog").close("copied");
});
function updateTypeColorField() {
  const fixed = FIXED_COLORS[$("tName").value.trim()];
  $("tColor").disabled = !!fixed;
  if (fixed) $("tColor").value = fixed;
  $("tColorNote").hidden = !fixed;
}
$("tName").addEventListener("input", updateTypeColorField);
$("typeDialog").addEventListener("close", () => {
  const rv = $("typeDialog").returnValue;
  if (!typeEditing || (rv !== "save" && rv !== "delete")) return;
  const { who, label: old } = typeEditing;
  const now = Date.now();
  if (rv === "delete") {
    state.types[who][old] = { ...state.types[who][old], del: true, u: now };
    save(); render(); return;
  }
  const name = $("tName").value.trim().slice(0, 12);
  if (!name || OFF_WORD.test(name)) { alert("シフトの名前を入れてください（「休み」は種類にできません）"); return; }
  const prev = old ? state.types[who][old] : null;
  const start = $("tStart").value, end = $("tEnd").value;
  // この種類が入っている日をまとめて直す（名前を変えたとき、時間を変えたとき）
  for (let [date, e] of Object.entries(state.shifts[who])) {
    if (old && e.extra && e.extra.label === old) {
      const same = !prev || (e.extra.start === prev.start && e.extra.end === prev.end) || (!e.extra.start && !e.extra.end);
      state.shifts[who][date] = { ...e, extra: { ...e.extra, type: $("tKind").value, label: name, start: same ? start : e.extra.start, end: same ? end : e.extra.end }, u: now };
      e = state.shifts[who][date];
    }
    if (!old || e.type !== typeKind(prev) || e.label !== old) continue;
    const sameTime = !prev || (e.start === prev.start && e.end === prev.end) || (!e.start && !e.end);
    state.shifts[who][date] = { ...e, type: $("tKind").value, label: name, start: sameTime ? start : e.start, end: sameTime ? end : e.end, u: now };
  }
  if (old && old !== name) state.types[who][old] = { ...prev, del: true, u: now };
  state.types[who][name] = { start, end, u: now, ...($("tKind").value === "plan" ? { kind: "plan" } : {}) };
  state.labelColors[name] = $("tColor").value.toLowerCase();
  save(); render();
});

// 画面の外（暗いところ）を押したら、保存せずに閉じる
for (const d of document.querySelectorAll("dialog")) {
  d.addEventListener("click", (ev) => {
    if (ev.target !== d) return;
    const r = d.getBoundingClientRect();
    const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    if (!inside) d.close("cancel");
  });
}

// ---------- 長押しで色を変える（シフトの種類のボタン） ----------
const SWATCHES = ["#49a3ed", "#3f7fd8", "#5c6bc0", "#6882a5", "#2f9e9e", "#3fae80", "#66c8a0", "#9ccc65", "#7a8f3a", "#b2ad7b",
  "#d39a2a", "#e47548", "#e05a6b", "#c45f8f", "#e573b5", "#a784d2", "#8e5bd0", "#8d6e63", "#78909c", "#455a64"];
let lpTimer = null, lpStart = null, eatClick = false, colorLabel = "";
function labelOf(el) { return el.dataset.l ?? el.dataset.tl ?? el.dataset.q ?? el.dataset.xq ?? null; }
document.addEventListener("pointerdown", (ev) => {
  const el = ev.target.closest("[data-l], [data-tl], [data-q], [data-xq]");
  if (!el || labelOf(el) === null) return;
  lpStart = { x: ev.clientX, y: ev.clientY };
  clearTimeout(lpTimer);
  lpTimer = setTimeout(() => {
    lpTimer = null;
    eatClick = true; // 指を離したときのタップ（入力）は無視する
    setTimeout(() => (eatClick = false), 800);
    try { navigator.vibrate?.(15); } catch {}
    openColor(labelOf(el));
  }, 500);
});
const lpCancel = () => { clearTimeout(lpTimer); lpTimer = null; };
document.addEventListener("pointerup", lpCancel);
document.addEventListener("pointercancel", lpCancel);
document.addEventListener("pointermove", (ev) => {
  if (lpTimer && lpStart && Math.hypot(ev.clientX - lpStart.x, ev.clientY - lpStart.y) > 10) lpCancel();
});
document.addEventListener("click", (ev) => {
  if (eatClick) { eatClick = false; ev.stopPropagation(); ev.preventDefault(); }
}, true);

function openColor(label) {
  colorLabel = label;
  const fixed = FIXED_COLORS[label];
  const curC = pillColor(label);
  $("cTitle").textContent = `「${label}」の色`;
  $("cFixed").hidden = !fixed;
  $("cSwatches").hidden = !!fixed;
  $("cOtherRow").hidden = !!fixed;
  $("cSwatches").innerHTML = SWATCHES.map((c) =>
    `<button type="button" class="swatch" data-c="${c}" style="--sw:${c}" aria-pressed="${c.toLowerCase() === curC.toLowerCase()}" aria-label="${c}"></button>`).join("");
  $("cOther").value = isHex(curC) ? curC : "#888888";
  $("cPreview").innerHTML = typeBtnHtml({ label, ...(state.types[view]?.[label] || {}) });
  $("cEdit").hidden = !isPersonView(view) || !state.types[view]?.[label];
  $("colorDialog").returnValue = "";
  $("colorDialog").showModal();
}
function setLabelColor(c) {
  state.labelColors[colorLabel] = c.toLowerCase();
  save(); render(); renderPicker();
  if ($("dayDialog").open) { renderQuick(); if (editing?.extra) renderExtraSeg(); updateColorField(); }
  $("cPreview").innerHTML = typeBtnHtml({ label: colorLabel, ...(state.types[view]?.[colorLabel] || {}) });
  document.querySelectorAll("#cSwatches .swatch").forEach((b) => b.setAttribute("aria-pressed", b.dataset.c === c));
}
$("cSwatches").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-c]");
  if (!b) return;
  setLabelColor(b.dataset.c);
  setTimeout(() => $("colorDialog").close("ok"), 180);
});
$("cOther").addEventListener("input", () => setLabelColor($("cOther").value));
$("cEdit").addEventListener("click", () => { const l = colorLabel; $("colorDialog").close("edit"); openType(l); });

// ---------- 画面切り替え・設定 ----------
document.querySelector(".tabbar").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-view]");
  if (!b) return;
  if (b.dataset.view !== view && ocr) { ocr = null; renderOcr(); }
  if (b.dataset.view !== view && pick) { pick = null; $("picker").hidden = true; document.body.classList.remove("picking"); }
  view = b.dataset.view;
  render();
  window.scrollTo(0, 0);
});
$("prevMonth").addEventListener("click", () => { cur = cur.m === 1 ? { y: cur.y - 1, m: 12 } : { y: cur.y, m: cur.m - 1 }; render(); });
$("nextMonth").addEventListener("click", () => { cur = cur.m === 12 ? { y: cur.y + 1, m: 1 } : { y: cur.y, m: cur.m + 1 }; render(); });
// カレンダーを左右にスワイプして月を移動（左へ＝次の月、右へ＝前の月）
let swipe = null;
for (const id of ["personCal", "usCal"]) {
  const el = $(id);
  el.addEventListener("touchstart", (ev) => {
    if (ev.touches.length !== 1) { swipe = null; return; }
    const t = ev.touches[0];
    swipe = { x: t.clientX, y: t.clientY, time: Date.now() };
  }, { passive: true });
  el.addEventListener("touchend", (ev) => {
    if (!swipe) return;
    const t = ev.changedTouches[0];
    const dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
    const fast = Date.now() - swipe.time < 800;
    swipe = null;
    // 横にはっきり動かしたときだけ（縦スクロールと区別する）
    if (!fast || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const box = el;
    $(dx < 0 ? "nextMonth" : "prevMonth").click();
    box.classList.remove("slide-l", "slide-r");
    void box.offsetWidth; // アニメーションをやり直すため
    box.classList.add(dx < 0 ? "slide-l" : "slide-r");
  }, { passive: true });
}
function goThisMonth() { const t = new Date(); cur = { y: t.getFullYear(), m: t.getMonth() + 1 }; render(); window.scrollTo(0, 0); }
$("monthLabel").addEventListener("click", goThisMonth);
$("todayBtn").addEventListener("click", goThisMonth);

for (const p of PEOPLE) {
  const input = $(p === "him" ? "nameHim" : "nameHer");
  input.value = state.names[p];
  input.addEventListener("change", () => {
    state.names[p] = input.value.trim().slice(0, 20) || defaultState().names[p];
    input.value = state.names[p];
    save(); renderNames();
  });
}
$("nameFr").value = state.names.fr || "";
$("nameFr").addEventListener("change", () => {
  state.names.fr = $("nameFr").value.trim().slice(0, 20);
  $("nameFr").value = state.names.fr;
  saveLocal(); // 友達は相手（彼女）との同期には送らない
  renderNames(); render(); renderPair(); pairPush();
});
let keyShared = false; // 合言葉の場所にAPIキーが共有されているか
$("shareKey").addEventListener("change", () => {
  const on = $("shareKey").checked;
  let own = "";
  try { own = localStorage.getItem(KEY_KEY) || ""; } catch {}
  if (on && !own) { $("shareKey").checked = false; return; }
  if (!on && !confirm("キーの共有をやめますか？相手のスマホでは、自分でキーを入れるまでスクショの読み取りが使えなくなります。")) { $("shareKey").checked = true; return; }
  if (!pushField("apiKey", { v: on ? own : "", u: Date.now() })) { alert("同期につながっていないため変更できませんでした。"); $("shareKey").checked = !on; return; }
  applySharedKey(on ? own : "");
});
function applySharedKey(v) {
  keyShared = !!v;
  try { v ? localStorage.setItem(SHARED_KEY_KEY, v) : localStorage.removeItem(SHARED_KEY_KEY); } catch {}
  renderKeyStatus();
}
function renderKeyStatus() {
  let own = "", shared = "", diet = "";
  try { own = localStorage.getItem(KEY_KEY) || ""; shared = localStorage.getItem(SHARED_KEY_KEY) || ""; diet = localStorage.getItem(DIET_KEY_KEY) || ""; } catch {}
  // 最後の4文字を出して、Claude Console のキー一覧と見比べられるようにする
  $("keyStatus").textContent = own ? `設定済み（最後の4文字：${own.slice(-4)}）`
    : shared ? `共有されたキーを使っています（最後の4文字：${shared.slice(-4)}）`
    : diet ? "食事ログのキーを使います" : "未設定";
  $("checkKey").hidden = !getKey();
  // 共有のスイッチ（同期中だけ使える）
  const connected = !!getRoom() && syncConfigured;
  $("shareKeyBox").hidden = !connected;
  $("shareKey").checked = keyShared;
  $("shareKey").disabled = !syncConnected() || (!keyShared && !own);
  $("shareKeyNote").textContent = keyShared
    ? "オン：合言葉でつながっているスマホは、このキーでスクショを読み取れます。アプリのデータが消えても、つなぎ直せばキーも戻ります。"
    : own ? "オンにすると、合言葉でつながっている相手のスマホでもこのキーが使えるようになります（合言葉を知っている人はキーも使えるようになるので、合言葉はほかの人に教えないでください）。"
    : "このスマホでキーを保存すると、相手のスマホと共有できるようになります。";
}
$("saveKey").addEventListener("click", () => {
  // 貼り付けで混ざりやすい空白・改行・見えない文字を取り除く
  const v = $("apiKey").value.replace(/[\s\u200b-\u200d\ufeff]/g, "");
  if (!v) return;
  if (!/^sk-ant-[A-Za-z0-9_-]{80,}$/.test(v)) {
    alert(v.includes("...") || v.includes("…")
      ? "一覧に表示されている省略されたキー（…が入ったもの）はコピーしても使えません。新しくキーを作って、作った直後に表示されるキーを全部コピーしてください。"
      : "APIキーの形ではないようです（途中で切れているかもしれません）。sk-ant- で始まる長いキーを全部コピーして貼り付けてください。");
    return;
  }
  setKey(v);
  $("apiKey").value = "";
  if (keyShared) pushField("apiKey", { v, u: Date.now() }); // 共有中なら新しいキーを相手にも送る
  renderKeyStatus();
  $("checkKey").click();
});
$("checkKey").addEventListener("click", async () => {
  const btn = $("checkKey");
  btn.disabled = true; btn.textContent = "確認中…";
  try {
    const client = new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });
    await client.models.list({ limit: 1 }); // 料金のかからない呼び出しでキーを確かめる
    alert("このAPIキーは使えます。");
  } catch (e) {
    alert(e instanceof Anthropic.AuthenticationError ? "このAPIキーは使えません（間違っているか、削除・無効化されたキーです）。"
      : e instanceof Anthropic.APIConnectionError ? "通信できませんでした。電波の状態を確認してください。"
      : "確認できませんでした：" + e.message);
  } finally {
    btn.disabled = false; btn.textContent = "キーが使えるか確認する";
  }
});

// ---------- 友達との共有（あなたと友達の2人だけの合言葉） ----------
const pairSync = createSync();
let pairStatus = { text: "", ok: false };
// ローカルの人 → 合言葉の場所の人。作った側（owner）は自分＝him・友達＝fr。友達側（guest）は逆
const pairMap = () => (getPair()?.role === "guest" ? { him: FRIEND, [FRIEND]: "him" } : { him: "him", [FRIEND]: FRIEND });
// 友達に送る「あなたの分」：仕事のシフトと休みだけ。
// 予定（type plan）・2つ目の予定・メモは送らない（相手〈彼女〉の名前や、彼女との予定が入っていることがあるため）
function forFriend(e) {
  if (!e) return e;
  if (e.type === "plan" || e.type === "none") return { type: "none", label: "", start: "", end: "", note: "", u: e.u || 0 };
  if (e.type === "off") return { type: "off", label: "", start: "", end: "", note: "", u: e.u || 0 };
  return { type: "work", label: e.label || "", start: e.start || "", end: e.end || "", note: "", u: e.u || 0 };
}
// 友達との合言葉の場所に送る。送るのは「あなたと友達の2人分」だけ。彼女（her）の分はここでは一切扱わない
// 中身が同じかを、項目の並び順に関係なく比べる（Firebaseから戻る内容は並び順が変わるため）
const sameJSON = (a, b) => {
  const norm = (v) => v && typeof v === "object" ? Object.keys(v).sort().reduce((o, k) => (v[k] === undefined ? o : ((o[k] = norm(v[k])), o)), Array.isArray(v) ? [] : {}) : v;
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
};
function pairPush() {
  const pr = getPair();
  if (!pr || !pairSync.connected()) return;
  const remote = pairSync.remote();
  const map = pairMap(); // ローカル → 合言葉の場所（彼女の her は含まない）
  const patch = {};
  const put = (path, v) => { let o = patch; for (const k of path.slice(0, -1)) o = o[k] ||= {}; o[path[path.length - 1]] = v; };
  const used = new Set();
  for (const [p, rp] of Object.entries(map)) {
    if (p !== "him" && p !== FRIEND) continue; // 念のため：自分と友達以外は送らない
    const mine = p === "him"; // このスマホの持ち主の分
    const filter = mine && pr.role === "owner"; // 作った側（彼女とも使っている人）の分は、仕事と休みだけにする
    for (const [date, e0] of Object.entries(state.shifts[p] || {})) {
      const e = filter ? forFriend(e0) : e0;
      if (e.label) used.add(e.label);
      if (e.extra?.label) used.add(e.extra.label);
      const r = remote.shifts?.[rp]?.[date];
      if (mine) {
        // 自分の分は自分だけが書く：中身が違えば送る
        if (!r || !sameJSON(r, e)) put(["shifts", rp, date], e);
      } else if (!r) {
        put(["shifts", rp, date], e); // 友達の分は、まだ向こうにないものだけ（最初に手で入れていた分）
      }
    }
    for (const [label, t] of Object.entries(state.types[p] || {})) {
      if (filter && typeKind(t) === "plan") continue; // 予定の種類（旅行・結花ちゃんなど）は送らない
      used.add(label);
      const r = remote.types?.[rp]?.[label];
      if (mine ? (!r || !sameJSON(r, t)) : !r) put(["types", rp, label], t);
    }
    if (state.names[p] && !(p === "him" && state.names.him === "彼氏") && remote.names?.[rp] !== state.names[p]) put(["names", rp], state.names[p]);
  }
  for (const [label, c] of Object.entries(state.labelColors || {})) {
    if (used.has(label) && remote.labelColors?.[label] !== c) put(["labelColors", label], c);
  }
  pairSync.pushPatch(patch);
}
function pairApply(data) {
  const map = pairMap();
  for (const [p, rp] of Object.entries(map)) {
    for (const [date, e] of Object.entries(data.shifts?.[rp] || {})) {
      if (!e || typeof e !== "object") continue;
      const mine = state.shifts[p][date];
      if (!mine || (e.u || 0) > (mine.u || 0)) {
        state.shifts[p][date] = {
          type: TYPES.some((t) => t.id === e.type) ? e.type : "none",
          label: String(e.label || ""), start: String(e.start || ""), end: String(e.end || ""), note: String(e.note || ""), u: e.u || 0,
          ...(cleanExtra(e.extra) ? { extra: cleanExtra(e.extra) } : {}),
        };
      }
    }
    for (const [label, t] of Object.entries(data.types?.[rp] || {})) {
      if (!t || typeof t !== "object") continue;
      const mine = state.types[p][label];
      if (!mine || (t.u || 0) > (mine.u || 0)) state.types[p][label] = { start: String(t.start || ""), end: String(t.end || ""), u: t.u || 0, ...(t.kind === "plan" ? { kind: "plan" } : {}), ...(t.del ? { del: true } : {}) };
    }
  }
  // 名前は相手（友達タブの人）の分だけもらう
  const otherName = data.names?.[map[FRIEND]];
  if (otherName) { state.names[FRIEND] = String(otherName).slice(0, 20); $("nameFr").value = state.names[FRIEND]; }
  for (const [label, c] of Object.entries(data.labelColors || {})) {
    if (/^#[0-9a-f]{6}$/i.test(c) && !isHex(state.labelColors[label])) state.labelColors[label] = c;
  }
  typesFromShifts(FRIEND);
  saveLocal();
  pairPush(); // こちらにしかない・こちらの方が新しいものを送る
  renderNames();
  if (!$("dayDialog").open) render();
}
function connectPair() {
  const pr = getPair();
  if (!syncConfigured || !pr) { pairSync.stop(); renderPair(); return; }
  pairSync.start(pr.code, { onRemote: pairApply, onStatus: (text, ok) => { pairStatus = { text, ok }; renderPair(); } });
}
function renderPair() {
  const pr = getPair();
  $("pairOff").hidden = !syncConfigured || !!pr;
  $("pairOn").hidden = !pr;
  $("pairCreate").hidden = !hasFriend();
  if (pr) {
    $("pairRoom").textContent = pr.code;
    $("pairState").textContent = (pairStatus.ok ? "● " : "○ ") + (pairStatus.text || "接続中…") + `（${nm(FRIEND)}と共有）`;
    $("pairState").className = "sync-state " + (pairStatus.ok ? "ok" : "");
    $("pairInvite").hidden = pr.role !== "owner";
  }
}
$("pairCreate").addEventListener("click", () => {
  if (!hasFriend()) { alert("先に友達の名前を入れてください"); return; }
  setPair({ code: newRoom(), role: "owner" });
  connectPair(); renderPair(); render();
  $("pairInvite").click();
});
$("pairJoin").addEventListener("click", () => {
  const code = normRoom($("pairCode").value);
  const me = $("pairMyName").value.trim().slice(0, 20);
  if (!me) { alert("あなたの名前を入れてください"); return; }
  if (code.length < 20) { alert("合言葉が短いようです。届いた合言葉をそのまま貼り付けてください。"); return; }
  state.names.him = me;
  $("nameHim").value = me;
  if (!state.names[FRIEND]) state.names[FRIEND] = "友達"; // 相手の名前はつながると届く
  saveLocal();
  setPair({ code, role: "guest" });
  $("pairCode").value = "";
  connectPair(); renderPair(); renderNames();
  view = "us"; render(); window.scrollTo(0, 0);
});
$("pairInvite").addEventListener("click", async () => {
  const pr = getPair();
  const url = `${location.origin}${location.pathname}`;
  const text = `${nm("him")}とシフトを照らし合わせるアプリだよ。\n① Safariで開いて「ホーム画面に追加」：\n${url}\n② アプリの「設定」→「友達」の「友達から合言葉が届いた方」に、自分の名前とこの合言葉を入れて「つなぐ」：\n${pr.code}`;
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); alert("友達に送る文をコピーしました。LINEなどに貼り付けて送ってください。"); }
  catch { prompt("この文をコピーして友達に送ってください", text); }
});
$("pairStop").addEventListener("click", () => {
  if (!confirm(`${nm(FRIEND)}との共有をやめますか？（このスマホのシフトは残ります）`)) return;
  setPair(null); pairSync.stop(); pairStatus = { text: "", ok: false };
  renderPair(); render();
});

// ---------- 自動同期（Firebase） ----------
const ROOM_KEY = "shiftcal.room";
function getRoom() { try { return localStorage.getItem(ROOM_KEY) || ""; } catch { return ""; } }
function setRoom(v) { try { v ? localStorage.setItem(ROOM_KEY, v) : localStorage.removeItem(ROOM_KEY); } catch {} }
const normRoom = (s) => (s || "").replace(/^.*room=/, "").replace(/[^A-Za-z0-9]/g, "");
function newRoom() {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789"; // 見間違えやすい文字は使わない
  const b = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(b, (x) => chars[x % chars.length]).join("");
}
let syncStatus = { text: "", ok: false };

function applyRemote(data) {
  for (const p of PEOPLE) {
    for (const [date, e] of Object.entries(data.shifts?.[p] || {})) {
      if (!e || typeof e !== "object") continue;
      const mine = state.shifts[p][date];
      if (!mine || (e.u || 0) > (mine.u || 0)) {
        state.shifts[p][date] = {
          type: TYPES.some((t) => t.id === e.type) ? e.type : "none",
          label: String(e.label || ""), start: String(e.start || ""), end: String(e.end || ""), note: String(e.note || ""), u: e.u || 0,
          ...(cleanExtra(e.extra) ? { extra: cleanExtra(e.extra) } : {}),
        };
      }
    }
    for (const [date, a] of Object.entries(data.avail?.[p] || {})) {
      if (!a || typeof a !== "object") continue;
      const mine = state.avail[p][date];
      if (!mine || (a.u || 0) > (mine.u || 0)) state.avail[p][date] = { v: ["ok", "ng"].includes(a.v) ? a.v : "", u: a.u || 0 };
    }
    for (const [label, t] of Object.entries(data.types?.[p] || {})) {
      if (!t || typeof t !== "object") continue;
      const mine = state.types[p][label];
      if (!mine || (t.u || 0) > (mine.u || 0)) state.types[p][label] = { start: String(t.start || ""), end: String(t.end || ""), u: t.u || 0, ...(t.kind === "plan" ? { kind: "plan" } : {}), ...(t.del ? { del: true } : {}) };
    }
    if (data.names?.[p]) state.names[p] = String(data.names[p]).slice(0, 20);
  }
  for (const [label, c] of Object.entries(data.labelColors || {})) {
    if (/^#[0-9a-f]{6}$/i.test(c)) state.labelColors[label] = c;
  }
  for (const p of PEOPLE) typesFromShifts(p);
  fixOffLabels();
  // 共有されたAPIキー（{ v, u }。v が空なら共有なし）
  const sk = data.apiKey && typeof data.apiKey.v === "string" && /^sk-ant-[A-Za-z0-9_-]{80,}$/.test(data.apiKey.v) ? data.apiKey.v : "";
  applySharedKey(sk);
  saveLocal();
  pushDiff(state, PEOPLE); // こちらにしかない・こちらの方が新しいものを送る
  for (const p of PEOPLE) $(p === "him" ? "nameHim" : "nameHer").value = state.names[p];
  if (!$("dayDialog").open) render();
}

function connectSync() {
  const room = getRoom();
  if (!syncConfigured || !room) { stopSync(); renderSync(); return; }
  startSync(room, {
    onRemote: applyRemote,
    onStatus: (text, ok) => { syncStatus = { text, ok }; renderSync(); },
  });
}

function renderSync() {
  const room = getRoom();
  const on = syncConfigured && !!room;
  $("syncNotReady").hidden = syncConfigured;
  $("syncOff").hidden = !syncConfigured || !!room;
  $("syncOn").hidden = !on;
  $("usSyncLine").hidden = !on;
  $("syncHint").hidden = !syncConfigured || !!room || guestOnly(); // つながっていないときは、ふたりタブの上で知らせる
  if (on) {
    $("syncRoom").textContent = room;
    $("syncState").textContent = syncStatus.text;
    $("syncState").className = "sync-state " + (syncStatus.ok ? "ok" : "");
    $("usSyncLine").textContent = (syncStatus.ok ? "● " : "○ ") + syncStatus.text;
    $("usSyncLine").className = "sync-line " + (syncStatus.ok ? "ok" : "");
  }
}

$("syncCreate").addEventListener("click", () => {
  setRoom(newRoom());
  connectSync(); renderSync();
  $("syncInvite").click();
});
$("syncJoin").addEventListener("click", () => {
  const code = normRoom($("syncCode").value);
  if (code.length < 20) { alert("合言葉が短いようです。届いた合言葉をそのまま貼り付けてください。"); return; }
  setRoom(code);
  $("syncCode").value = "";
  connectSync(); renderSync();
});
$("syncInvite").addEventListener("click", async () => {
  const room = getRoom();
  const text = `ふたりのシフトの合言葉：\n${room}\n\nアプリの「設定」→「自動で同期する」の「合言葉を入れる」に貼り付けてね`;
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(room); alert("合言葉をコピーしました。LINEなどで相手に送ってください。"); }
  catch { prompt("この合言葉を相手に送ってください", room); }
});
$("syncStop").addEventListener("click", () => {
  if (!confirm("自動同期をやめますか？（このスマホのシフトは残ります。相手のアプリには影響しません）")) return;
  setRoom(""); stopSync(); syncStatus = { text: "", ok: false };
  applySharedKey(""); // 同期をやめたら共有のキーも使わない
  renderSync();
});
$("appVersion").textContent = APP_VERSION;
$("forceUpdate").addEventListener("click", () => { location.replace(location.pathname + "?v=" + Date.now()); });

// 名前の見出しを、上のバーのすぐ下に貼り付けるため実際の高さを測る（ホーム画面アプリだと上の余白が変わる）
function measureTopbar() {
  document.documentElement.style.setProperty("--topbar-h", document.querySelector(".topbar").offsetHeight + "px");
}
measureTopbar();
addEventListener("resize", measureTopbar);
addEventListener("orientationchange", () => setTimeout(measureTopbar, 300));

if (fixOffLabels()) save();
renderKeyStatus();
render();
renderSync();
connectSync();
renderModelPick();
renderPair();
connectPair();

// iPhoneが空き容量を作るためにアプリのデータを消さないよう、保存を続けてほしいとお願いする
try { navigator.storage?.persist?.(); } catch {}
$("syncHintBtn").addEventListener("click", () => {
  view = "settings"; render(); renderSync();
  $("syncOff").scrollIntoView({ block: "center" });
  setTimeout(() => $("syncCode").focus(), 300);
});

// 公開中の最新版と違えば、自動で読み込み直す（Safariが古いページを覚えていることがあるため）
(async () => {
  try {
    const r = await fetch("version.txt?t=" + Date.now(), { cache: "no-store" });
    const v = (await r.text()).trim();
    if (r.ok && v && v !== APP_VERSION && !sessionStorage.getItem("shiftcal.reloaded." + v)) {
      sessionStorage.setItem("shiftcal.reloaded." + v, "1");
      location.replace(location.pathname + "?v=" + Date.now() + location.hash);
    }
  } catch {}
})();
