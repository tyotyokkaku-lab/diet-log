import Anthropic from "../vendor/anthropic-sdk-1.3.0.js";
import { normName, parseTime, fmtTime, parseCount, sum, order, tidy, diff, merge, split, columns, cutCount, DEFAULT_MARKS, resolveMarks, autoMark, markOf, peopleOf, needPeople } from "./logic.js?v=2027-01-01a";

const APP_VERSION = "2027-01-01a";
const MODEL = "claude-opus-5-6"; // スクショの読み取りに使うAIのモデル
const SAVE_KEY = "route.state";
const MARKS_KEY = "route.marks"; // シフトタイムのマーク。リストを消しても残る
const KEY_KEY = "route.apiKey";
const OTHER_KEYS = ["dietlog.apiKey", "shiftcal.apiKey", "mahjong.apiKey", "meibo.apiKey"]; // 同じサイトのほかのアプリに入れたキーも使う
const SORT_LABEL = { time: "シフトタイム長い順", count: "個数の多い順", added: "入れた順" };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const md = (iso) => { const [, m, d] = iso.split("-"); return `${+m}/${+d}`; };
const num = (n) => n.toLocaleString("ja-JP");

// ---------- 状態
let state = { date: today(), routes: [], sort: "time", dspLast: false, cut: 0 };
try {
  const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
  if (Array.isArray(s?.routes)) state = { ...state, ...s };
} catch {}
if (!state.routes.length) state.date = today();
function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); }
  catch { setStatus("保存できませんでした。アプリを閉じるとリストが消えるかもしれません。", true); }
}
const remaining = () => order(state.routes, state.sort, state.dspLast);
const doneRoutes = () => state.routes.filter((r) => r.done).sort((a, b) => b.done - a.done || a.no - b.no); // 新しく渡した順
const find = (name) => state.routes.find((r) => r.name === name);

// 直前の状態を1つだけ覚えて「元に戻す」で戻す
let snap = null, toastTimer = 0;
function hideToast() { clearTimeout(toastTimer); $("toast").hidden = true; snap = null; }
function change(fn, text) {
  const before = JSON.stringify(state);
  hideToast();
  fn();
  state.cut = Math.max(0, Math.min(state.cut, remaining().length));
  save(); render();
  if (!text) return;
  snap = before;
  $("toastText").textContent = text; $("toast").hidden = false;
  toastTimer = setTimeout(hideToast, 7000);
}
$("undo").onclick = () => { if (!snap) return; state = JSON.parse(snap); hideToast(); save(); render(); };

// 渡した分だけ「先に出す」の数も減らす
function cutAfter(goneNames) {
  if (!state.cut) return;
  state.cut -= remaining().slice(0, state.cut).filter((r) => goneNames.has(r.name)).length;
}

// ---------- シフトタイムのマーク
let markRows = DEFAULT_MARKS.map((m) => ({ ...m }));
try {
  const m = JSON.parse(localStorage.getItem(MARKS_KEY) || "null");
  if (Array.isArray(m)) markRows = m;
} catch {}
let marks = resolveMarks(markRows);
function markHtml(r) {
  const m = markOf(marks, r);
  return `<span class="mk${r.mark && m?.label === r.mark ? " hand" : ""}${m ? ` m${marks.indexOf(m) % 6}` : ""}">${m ? esc(m.label) : ""}</span>`;
}
function saveMarks() {
  marks = resolveMarks(markRows);
  try { localStorage.setItem(MARKS_KEY, JSON.stringify(markRows)); $("markMsg").textContent = ""; }
  catch { $("markMsg").textContent = "保存できませんでした。"; }
  renderRanges(); render();
}
// 入力中の欄を作り直さないように、範囲の表示だけを書きかえる
function renderRanges() {
  const named = markRows.filter((r) => r.label), last = named[named.length - 1];
  markRows.forEach((r, i) => {
    const el = $("markRows").children[i], k = marks.findIndex((m) => m.row === i), m = marks[k], isLast = r === last;
    const time = el.querySelector("[data-k=min]");
    time.disabled = isLast; time.placeholder = isLast ? "以下" : "449"; time.value = isLast || r.min == null ? "" : fmtTime(r.min);
    el.querySelector("[data-k=people]").value = peopleOf(r);
    const lack = !r.label ? "名前を入れてください" : !m ? "何時間以上か入れてください" : m.to != null && m.to < m.from ? "ほかの行と同じ時間です" : "";
    el.classList.toggle("uns", !!lack);
    const out = el.querySelector(".range");
    out.className = "range mk" + (lack ? "" : ` m${k % 6}`);
    out.textContent = lack || (m.to == null ? (m.from ? `${fmtTime(m.from)} 以上` : "全部") : m.from ? `${fmtTime(m.from)}〜${fmtTime(m.to)}` : `${fmtTime(m.to)} 以下`);
  });
}
function renderMarks() {
  $("markRows").innerHTML = markRows.map((r, i) => `<div class="mrow" data-i="${i}"><input data-k="label" value="${esc(r.label)}" maxlength="6" placeholder="名前" aria-label="マークの名前" autocomplete="off"><input data-k="min" inputmode="numeric" aria-label="何時間以上か" autocomplete="off"><input data-k="people" inputmode="numeric" maxlength="1" aria-label="1ルートの人数" autocomplete="off"><span class="range"></span><button aria-label="このマークを消す">×</button></div>`).join("");
  renderRanges();
}
$("markRows").onchange = (ev) => {
  const r = markRows[+ev.target.closest("[data-i]").dataset.i], v = ev.target.value.trim();
  if (ev.target.dataset.k === "label") {
    // 手で変えたルートも新しい名前についていく
    if (r.label && v) for (const x of state.routes) if (x.mark === r.label) x.mark = v;
    r.label = v; save();
  }
  else if (ev.target.dataset.k === "people") {
    const n = parseCount(v);
    if (v && !n) { renderRanges(); $("markMsg").textContent = "人数は1以上の数字で入れてください。"; return; }
    r.people = n; // 空にすると、名前から決まる人数に戻る
  }
  else {
    const min = parseTime(v);
    if (v && min == null) { renderRanges(); $("markMsg").textContent = "時間は 449 か 4:49 のように入れてください。"; return; }
    r.min = min;
  }
  saveMarks();
};
$("markRows").onclick = (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  markRows.splice(+b.closest("[data-i]").dataset.i, 1);
  saveMarksAll();
};
function saveMarksAll() { marks = resolveMarks(markRows); renderMarks(); saveMarks(); }
$("markTop").onclick = () => { markRows.unshift({ label: "", min: null }); saveMarksAll(); };
$("markBottom").onclick = () => { markRows.push({ label: "", min: null }); saveMarksAll(); };
$("markReset").onclick = () => {
  if (!confirm("マークを最初の4つに戻しますか？")) return;
  markRows = DEFAULT_MARKS.map((m) => ({ ...m })); saveMarksAll();
};

// ---------- 表示
function setStatus(t, err) { $("status").textContent = t; $("status").hidden = !t; $("status").classList.toggle("err", !!err); if (t) scrollTo(0, 0); fit(); }
function rowHtml(r) {
  const tags = (r.dsp ? `<span class="tag dsp">DSP</span>` : "") + (!r.done && r.prio < 0 ? `<span class="tag">後回し</span>` : "");
  const sub = [r.memo, r.area].filter(Boolean).join("　");
  return `<li><button class="tick" data-tick="${esc(r.name)}" aria-label="${esc(r.name)}を${r.done ? "残りに戻す" : "渡したにする"}"><i>${r.done ? "戻す" : "渡す"}</i></button>
    <button class="r" data-edit="${esc(r.name)}" aria-label="${esc(r.name)}、${fmtTime(r.min)}、${r.count ?? "—"}個。直す"><span class="nm">${esc(r.name)}${tags}</span><span class="sub">${esc(sub)}</span>${markHtml(r)}<span class="num">${fmtTime(r.min)}</span><span class="num">(${r.count ?? "—"})</span></button></li>`;
}
function render() {
  const list = remaining(), done = doneRoutes(), any = state.routes.length > 0;
  const noCount = list.filter((r) => r.count == null).length;
  $("total").innerHTML = any
    ? `<span>残り<b>${list.length}</b>ルート</span><span><b>${num(sum(list))}</b>個${noCount ? `<small>（不明${noCount}）</small>` : ""}</span>` : "残りルート";
  $("controls").hidden = $("image").hidden = $("copy").hidden = $("copyFull").hidden = !list.length;
  for (const b of $("sort").children) b.setAttribute("aria-pressed", b.dataset.sort === state.sort);
  $("dspLast").checked = state.dspLast;
  const cut = cutCount(list, state.cut), marked = cutCount(list, 0);
  $("cut").textContent = cut || "なし";
  $("cutDown").disabled = cut <= marked; $("cutUp").disabled = cut >= list.length; // 印を付けた分より少なくはできない
  $("need").hidden = !list.length;
  $("need").innerHTML = `必要 <b>${needPeople(list, marks)}</b> 人`;
  const groups = split(list, cutCount(list, state.cut));
  $("list").innerHTML = list.length
    ? groups.map((g) => (g.title ? `<h3 class="grp"><span>${g.title} ${g.list.length}ルート・${needPeople(g.list, marks)}人</span><span>${num(sum(g.list))}個</span></h3>` : "") + `<ul class="routes">${g.list.map(rowHtml).join("")}</ul>`).join("")
    : `<p class="empty">${any ? "残りのルートはありません。全部渡しました。" : "下の「スクショ」でルートの表の画像を選ぶと、ルート名・時間・個数を読み取ってリストにします。横に長くて2枚に分かれた表は、2枚いっしょに選んでください。"}</p>`;
  $("doneBox").hidden = !done.length;
  $("doneN").textContent = `${done.length}ルート`;
  $("doneList").innerHTML = done.map(rowHtml).join("");
  $("reset").hidden = !any;
  fit();
}
// 残りのルートが1画面に収まるように、行の高さをルートの数に合わせる（小さくしすぎない）
function fit() {
  const n = remaining().length;
  if (!n) return;
  const rows = $("list").querySelectorAll(".routes"), heads = $("list").querySelectorAll(".grp");
  const top = $("list").getBoundingClientRect().top + scrollY;
  const other = [...heads].reduce((a, h) => a + h.offsetHeight, 0) + rows.length * 2 + ($("doneBox").hidden ? 0 : $("doneBox").querySelector("summary").offsetHeight + 22);
  const space = innerHeight - top - other - $("bar").offsetHeight - 6;
  $("list").style.setProperty("--row", Math.max(26, Math.min(44, Math.floor(space / n * 2) / 2)) + "px");
}
addEventListener("resize", fit);
function onRow(ev) {
  const t = ev.target.closest("[data-tick]"), e = ev.target.closest("[data-edit]");
  if (e) {
    // マークのあたりを押したときは、マークを変える画面
    const mk = e.querySelector(".mk").getBoundingClientRect(), r = find(e.dataset.edit);
    return !r.done && ev.clientX >= mk.left - 6 && ev.clientX <= mk.right + 4 ? openMark(r) : openEdit(r);
  }
  if (!t) return;
  const r = find(t.dataset.tick);
  if (r.done) change(() => { r.done = 0; }, `${r.name} を残りに戻しました`);
  else change(() => { cutAfter(new Set([r.name])); r.done = Date.now(); }, `${r.name} を渡した`);
}
$("list").onclick = $("doneList").onclick = onRow;
$("sort").onclick = (ev) => { const b = ev.target.closest("[data-sort]"); if (b) change(() => { state.sort = b.dataset.sort; }); };
$("dspLast").onchange = (ev) => change(() => { state.dspLast = ev.target.checked; });
$("cutUp").onclick = () => change(() => { state.cut = cutCount(remaining(), state.cut) + 1; });
$("cutDown").onclick = () => change(() => { state.cut = cutCount(remaining(), state.cut) - 1; });
$("reset").onclick = () => {
  if (!confirm("渡したルートも含めて全部消して、新しいリストにしますか？")) return;
  change(() => { state.routes = []; state.cut = 0; state.date = today(); }, "リストを消しました");
  setStatus(""); scrollTo(0, 0);
};
document.querySelectorAll("dialog").forEach((d) => {
  // 外側を押したら閉じる。指を置いたところも離したところも外のときだけ
  const outside = (ev) => { const b = d.getBoundingClientRect(); return ev.target === d && (ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom); };
  let downOut = false;
  d.addEventListener("pointerdown", (ev) => { downOut = outside(ev); });
  d.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-close]")) return d.close();
    if (!downOut || !outside(ev)) return;
    if (d.id === "importDlg" && !confirm("読み取った内容を入れずに閉じますか？")) return; // 読み取り直しは時間も料金もかかるため
    d.close();
  });
});

// ---------- マークを途中で変える
let marking = null;
const sameMark = () => { const m = markOf(marks, marking); return remaining().filter((r) => markOf(marks, r) === m); };
function openMark(r) {
  if (!marks.length) return openEdit(r);
  marking = r;
  const now = markOf(marks, r), same = sameMark(), auto = autoMark(marks, r.min);
  $("markH").textContent = `${r.name} のマーク`;
  $("markNow").textContent = `シフトタイム ${fmtTime(r.min)}・いまは ${now?.label ?? "なし"}`;
  $("markPick").innerHTML = marks.map((m, i) => `<button class="mk m${i % 6}" data-mark="${esc(m.label)}" aria-pressed="${m === now}">${esc(m.label)}</button>`).join("");
  $("markAll").checked = false; $("markAllBox").hidden = same.length < 2;
  $("markAllText").textContent = `${now?.label ?? "マークなし"}の ${same.length}ルート全部を変える`;
  $("markAuto").textContent = `時間どおりに戻す（${auto?.label ?? "なし"}）`;
  $("markAuto").hidden = !same.some((x) => x.mark);
  $("markDlg").showModal();
}
function setMark(label) {
  const list = $("markAll").checked ? sameMark() : [marking], before = needPeople(remaining(), marks);
  change(() => { for (const r of list) r.mark = label && label !== autoMark(marks, r.min)?.label ? label : ""; }, " ");
  const after = needPeople(remaining(), marks);
  $("toastText").textContent = `${list.length > 1 ? `${list.length}ルート` : list[0].name}を${label || "時間どおり"}に（必要 ${before === after ? after : `${before}→${after}`}人）`;
  $("markDlg").close();
}
$("markPick").onclick = (ev) => { const b = ev.target.closest("[data-mark]"); if (b) setMark(b.dataset.mark); };
$("markAuto").onclick = () => setMark("");

// ---------- 先に出すルートをまとめて選ぶ
const picks = () => [...$("pickRows").querySelectorAll("input")];
function pickSum() {
  const l = picks().filter((i) => i.checked).map((i) => find(i.value));
  $("pickSum").textContent = l.length ? `先に出す ${l.length}ルート・${needPeople(l, marks)}人・${num(sum(l))}個` : "先に出す なし";
}
$("pick").onclick = () => {
  const list = remaining(), cut = cutCount(list, state.cut);
  $("pickRows").innerHTML = list.map((r, i) => `<label class="prow"><input type="checkbox" value="${esc(r.name)}"${i < cut ? " checked" : ""}><span class="nm">${esc(r.name)}${r.dsp ? `<span class="tag dsp">DSP</span>` : ""}${r.prio < 0 ? `<span class="tag">後回し</span>` : ""}</span>${markHtml(r)}<span class="num">${fmtTime(r.min)}</span><span class="num">(${r.count ?? "—"})</span></label>`).join("");
  pickSum();
  $("pickDlg").showModal(); $("pickDlg").scrollTop = 0;
};
$("pickRows").onchange = pickSum;
$("pickAll").onclick = () => { for (const i of picks()) i.checked = true; pickSum(); };
$("pickNone").onclick = () => { for (const i of picks()) i.checked = false; pickSum(); };
$("pickOk").onclick = () => {
  const on = new Set(picks().filter((i) => i.checked).map((i) => i.value));
  // 「後回し」のルートは、チェックしなければ後回しのまま
  change(() => { for (const r of remaining()) r.prio = on.has(r.name) ? 1 : Math.min(r.prio, 0); state.cut = 0; },
    on.size ? `先に出すを ${on.size}ルートにしました` : "先に出すをなしにしました");
  $("pickDlg").close();
};

// ---------- 手で足す・直す
let editing = null, prio = 0;
function setPrio(p) { prio = p; for (const b of $("ePrio").children) b.setAttribute("aria-pressed", +b.dataset.p === p); }
function openEdit(r) {
  editing = r ? r.name : null;
  $("editH").textContent = r ? `${r.name} を直す` : "ルートを足す";
  $("eName").value = r?.name ?? ""; $("eTime").value = r?.min != null ? fmtTime(r.min) : ""; $("eCount").value = r?.count ?? "";
  $("eArea").value = r?.area ?? ""; $("eMemo").value = r?.memo ?? ""; $("eDsp").checked = !!r?.dsp;
  $("eMark").innerHTML = `<option value="">時間どおり</option>` + marks.map((m) => `<option>${esc(m.label)}</option>`).join("");
  $("eMark").value = marks.some((m) => m.label === r?.mark) ? r.mark : "";
  setPrio(r?.prio ?? 0); $("editErr").textContent = ""; $("eDel").hidden = !r;
  $("editDlg").showModal(); $("editDlg").scrollTop = 0;
}
$("manual").onclick = () => openEdit(null);
$("ePrio").onclick = (ev) => { const b = ev.target.closest("[data-p]"); if (b) setPrio(+b.dataset.p); };
$("eSave").onclick = () => {
  const name = normName($("eName").value), min = parseTime($("eTime").value), count = parseCount($("eCount").value);
  const err = !name ? "ルート名を入れてください。"
    : name !== editing && find(name) ? `${name} はもうリストにあります${find(name).done ? "（渡したルート）" : ""}。`
    : $("eTime").value.trim() && min == null ? "時間は 418 か 4:18 のように入れてください。"
    : $("eCount").value.trim() && count == null ? "個数は数字で入れてください。" : "";
  $("editErr").textContent = err;
  if (err) return;
  const v = { name, min, count, area: $("eArea").value.trim(), memo: $("eMemo").value.trim(), dsp: $("eDsp").checked, prio, mark: $("eMark").value };
  change(() => {
    if (editing) Object.assign(find(editing), v);
    else state.routes.push({ ...v, done: 0, no: Math.max(0, ...state.routes.map((r) => r.no)) + 1 });
  });
  $("editDlg").close();
};
$("eDel").onclick = () => {
  const name = editing;
  change(() => { if (!find(name).done) cutAfter(new Set([name])); state.routes = state.routes.filter((r) => r.name !== name); }, `${name} を消しました`);
  $("editDlg").close();
};

// ---------- スクショの読み取り
function readKey(k) { try { return localStorage.getItem(k) || ""; } catch { return ""; } }
const otherKey = () => OTHER_KEYS.map(readKey).find(Boolean) || "";
const getKey = () => readKey(KEY_KEY) || otherKey();

const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const str = (description) => ({ type: "string", description });
const SCHEMA = obj({
  routes: { type: "array", items: obj({
    name: str("ルート名（例 CX12）。かっこや DSP の文字は入れない"),
    time: str("かかる時間を 時:分 で（例 4:18）。写っていなければ空文字"),
    count: str("個数の数字だけ。写っていなければ空文字"),
    area: str("主要地域・主要地区。写っていなければ空文字"),
    note: str("備考の列の文字。空欄や列がなければ空文字"),
    dsp: { type: "boolean", description: "ルート名の横か備考に DSP と書いてあるとき true" },
    marked: { type: "boolean", description: "その行かセルが、ほかの行と違う色（黄色など）で塗って目立たせてあるとき true" },
    unsure: { type: "boolean", description: "字が読みにくい、または2枚の行の対応に自信がないとき true" },
  }) },
  total: str("表に個数の合計の行があれば、その数字。なければ空文字"),
});
const PROMPT = `配達ルートの表が写ったスマホのスクリーンショットです。全部の画像をあわせて、ルートごとに1件ずつ routes に入れてください。
- 列は画像によって違います。ルート名（Route など。同じルート名の列が2つ並ぶこともある）、かかる時間（RouteTime、シフトタイム。「4h 18m」「4:18」のような長さ）、個数（Ship など）、主要地域（主要地区）、備考を読み取ってください。
- 「06:45:00 JST」のような時刻の列は、かかる時間ではありません。無視してください。
- 横に長い表は、左側と右側が別の画像に分かれていることがあります。ルート名のない画像は、ルート名のある画像の続き（右側）です。同じ行数の画像どうしを、上から同じ順番の行で組み合わせてください。両方に写っている列があれば、それで合っているか確かめてください。どの画像の続きかわからないときは、時間と個数を空文字にして unsure を true にしてください。
- 縦に長い表も、何枚かに分かれていることがあります。同じ画像や同じ行が重なっていたら、1件だけにしてください。
- 見出しが切れて、1行目が太字になっていることがあります。1行目がルートなら、忘れずに入れてください。
- marked は、人が目立たせるために塗った色だけを見てください。見出しや合計の行の色、1行おきの縞模様、選択中のセルの枠は数えません。
- 途中に空の行があっても、その下のルートも続けて入れてください。「12/25 CYCLE 1」のようなファイル名の列は無視してください。
- 上から順に、1行も飛ばさずに入れてください。合計の行は routes に入れず total に入れてください。端で切れて読めない合計は空文字にしてください。
- 写っているとおりに書き写し、写っていない値を想像で入れないでください。少しでも迷ったら unsure を true にしてください。
- ルートの表が写っていなければ routes を空にしてください。`;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("画像を読み込めませんでした。別の画像で試してください。")); };
    img.src = url;
  });
}
function toJpeg(img) {
  const w = img.naturalWidth, h = img.naturalHeight, sc = Math.min(1, 2000 / Math.max(w, h));
  const cv = document.createElement("canvas");
  cv.width = Math.round(w * sc); cv.height = Math.round(h * sc);
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  const url = cv.toDataURL("image/jpeg", 0.9);
  if (!url.startsWith("data:image/jpeg")) throw new Error("画像の変換に失敗しました。");
  return url.split(",")[1];
}
async function readShots(images) {
  const client = new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });
  let res;
  try {
    res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: [
        ...images.flatMap((data, i) => [
          { type: "text", text: `画像${i + 1}` },
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data } },
        ]),
        { type: "text", text: PROMPT },
      ] }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("APIキーが正しくないようです。「設定」で確認してください。");
    if (e instanceof Anthropic.RateLimitError) throw new Error("混み合っています。少し待ってからもう一度試してください。");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("通信できませんでした。電波の状態を確認してください。");
    if (e instanceof Anthropic.APIError && e.status === 400 && /credit|balance/i.test(e.message)) throw new Error("APIのクレジット残高が足りないようです。");
    if (e instanceof Anthropic.APIError) throw new Error(`AIの呼び出しに失敗しました（${e.status ?? ""}）：${e.message}`);
    throw e;
  }
  if (res.stop_reason === "refusal") throw new Error("AIが読み取れませんでした。別のスクショで試してください。");
  if (res.stop_reason === "max_tokens") throw new Error("行が多すぎて途中で切れました。スクショを分けて試してください。");
  if (res.stop_reason !== "end_turn") throw new Error("AIの回答の形が崩れていました。もう一度試してください。");
  let out;
  try { out = JSON.parse([...res.content].reverse().find((b) => b.type === "text").text); }
  catch { throw new Error("AIの回答を受け取れませんでした。もう一度試してください。"); }
  const t = tidy(out.routes.map((r) => ({ name: r.name, min: parseTime(r.time), count: parseCount(r.count), area: r.area.trim(), note: r.note.trim(), dsp: r.dsp, first: r.marked, unsure: r.unsure })));
  if (!t.rows.length) throw new Error("ルートの表が見つかりませんでした。ルート名が写ったスクショもいっしょに選んでください。");
  return { ...t, total: parseCount(out.total) };
}
$("shot").onclick = () => {
  if (getKey()) return $("file").click();
  setStatus("スクショの読み取りには Claude の APIキーが必要です。「設定」で入れてください。", true);
  openSettings();
};
$("file").onchange = async (ev) => {
  const files = [...ev.target.files];
  ev.target.value = "";
  if (!files.length) return;
  $("shot").disabled = true; $("shot").textContent = "読取中…";
  setStatus(`${files.length}枚を読み取り中です。1分ほどかかることがあります。`);
  try {
    const images = [];
    for (const f of files) images.push(toJpeg(await loadImage(f)));
    openImport(await readShots(images));
    setStatus("");
  } catch (e) { setStatus(e.message || "読み取りに失敗しました。", true); }
  $("shot").disabled = false; $("shot").textContent = "スクショ";
};

// ---------- 読み取った内容の確認
let imp = null; // { rows, conflicts, total }
const mode = () => document.querySelector("[name=mode]:checked")?.value;
function openImport(data) {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  imp = data;
  const has = state.routes.length > 0;
  $("modeBox").hidden = !has;
  // 今のリストと重なるルートがあれば最新版、なければ続きの表とみて選んでおく
  const overlap = imp.rows.some((r) => find(r.name));
  document.querySelector(`[name=mode][value=${has && overlap ? "replace" : "add"}]`).checked = true;
  // 色の付いた行が全部備考つき（DSP欠車分など）なら、先に出す印ではなさそうなので外しておく
  $("useFirst").checked = imp.rows.some((r) => r.first && !r.note);
  $("importRows").innerHTML = imp.rows.map((r, i) => `<div class="grid${r.unsure || r.min == null || r.count == null ? " uns" : ""}" data-i="${i}">
    <input data-k="name" value="${esc(r.name)}" aria-label="ルート名" autocomplete="off" autocapitalize="characters"><input data-k="min" value="${r.min == null ? "" : fmtTime(r.min)}" aria-label="${esc(r.name)}の時間" inputmode="numeric" autocomplete="off"><input data-k="count" value="${r.count ?? ""}" aria-label="${esc(r.name)}の個数" inputmode="numeric" autocomplete="off"><button aria-label="${esc(r.name)}を外す">×</button>${r.note || r.area ? `<small>${esc([r.note, r.area].filter(Boolean).join("　"))}</small>` : ""}</div>`).join("");
  renderImport();
  $("importDlg").showModal(); $("importDlg").scrollTop = 0;
}
const impRows = () => tidy(imp.rows.filter((r) => !r.removed)).rows;
function renderImport() {
  const rows = impRows(), d = diff(state.routes, rows), w = [], replace = mode() === "replace";
  if (imp.total != null && imp.total !== sum(rows)) w.push(`表の合計は ${num(imp.total)}個ですが、読み取った個数を足すと ${num(sum(rows))}個です。抜けや読み違いがないか見てください。`);
  if (imp.conflicts.length) w.push(`画像によって数字が違うルート：${imp.conflicts.join("、")}`);
  const lack = rows.filter((r) => r.min == null || r.count == null);
  if (lack.length) w.push(`時間か個数がないルート：${lack.map((r) => r.name).join("、")}`);
  $("importWarn").innerHTML = w.map((t) => `<p class="note">${esc(t)}</p>`).join("");
  $("importSum").textContent = `合計 ${rows.length}ルート・${num(sum(rows))}個`;
  $("importOk").disabled = !rows.length;
  const first = rows.filter((r) => r.first);
  $("firstBox").hidden = !first.length;
  $("firstText").innerHTML = `<b>色の付いた ${first.length}ルート（${num(sum(first))}個）を「先に出す」にする</b><br><small>${first.map((r) => esc(r.name)).join("・")}</small>`;
  if (!state.routes.length) { $("importDiff").innerHTML = ""; return; }
  const line = (t, list) => list.length ? `<p><b>${t} ${list.length}ルート（${num(sum(list))}個）</b><br>${list.map((r) => esc(r.name)).join("・")}</p>` : "";
  $("importDiff").innerHTML = line("新しく増える", d.added) + (replace ? line("「渡した」にする", d.gone) : "") +
    (d.changed.length ? `<p><b>数字が変わる ${d.changed.length}ルート</b><br>${d.changed.map(({ from, to }) => `${esc(to.name)}（${[
      to.min != null && to.min !== from.min ? `${fmtTime(from.min)}→${fmtTime(to.min)}` : "", to.count != null && to.count !== from.count ? `${from.count ?? "—"}個→${to.count}個` : ""].filter(Boolean).join("、")}）`).join("・")}</p>` : "") +
    line("もう渡したのに表に残っている（渡したままにします）", d.doneStill) || "<p>今のリストと同じです。</p>";
}
$("importRows").onchange = (ev) => {
  const g = ev.target.closest("[data-i]"), r = imp.rows[+g.dataset.i], k = ev.target.dataset.k, v = ev.target.value;
  r[k] = k === "name" ? normName(v) : k === "min" ? parseTime(v) : parseCount(v);
  ev.target.value = k === "min" ? (r.min == null ? "" : fmtTime(r.min)) : r[k] ?? "";
  r.unsure = false;
  g.classList.toggle("uns", r.min == null || r.count == null);
  renderImport();
};
$("importRows").onclick = (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  const g = b.closest("[data-i]");
  imp.rows[+g.dataset.i].removed = true; g.remove(); renderImport();
};
$("modeBox").onchange = renderImport;
$("importOk").onclick = () => {
  const rows = impRows(), replace = state.routes.length > 0 && mode() === "replace", useFirst = $("useFirst").checked && rows.some((r) => r.first);
  change(() => {
    if (replace) cutAfter(new Set(diff(state.routes, rows).gone.map((r) => r.name)));
    state.routes = merge(state.routes, rows, replace, Date.now(), useFirst);
    if (useFirst) state.cut = 0;
    state.date = today(); // 「画像」に出る日付
  }, "リストに入れました");
  $("importDlg").close();
};

// ---------- 画像・コピー
function drawTable() {
  const list = remaining(), groups = split(list, cutCount(list, state.cut));
  const W = 1080, P = 48, RH = 64, HH = 64, TH = 82, GH = 66, top = 150;
  const H = top + HH + groups.reduce((a, g) => a + (g.title ? GH : 0) + g.list.length * RH, 0) + TH + 40;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const c = cv.getContext("2d"), F = `"Hiragino Sans","Yu Gothic","Noto Sans CJK JP",sans-serif`, NAVY = "#2c4560", FG = "#17212b";
  const X = [P + (W - 2 * P) * 0.2, P + (W - 2 * P) * 0.56, P + (W - 2 * P) * 0.86];
  const text = (t, x, y, size, { bold, color = FG, align = "center", max } = {}) => {
    c.font = `${bold ? 700 : 400} ${size}px ${F}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = "middle"; c.fillText(t, x, y, max);
  };
  const bar = (y, h, r) => { c.fillStyle = NAVY; c.beginPath(); c.roundRect(P, y, W - 2 * P, h, r); c.fill(); };
  c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);
  text(`残り${list.length}ルート`, P, 62, 50, { bold: true, align: "left" });
  text(md(state.date), W - P, 62, 36, { align: "right" });
  text(SORT_LABEL[state.sort], P, 116, 31, { color: "#566471", align: "left" });
  let y = top;
  bar(y, HH, [12, 12, 0, 0]);
  ["ルート", "シフトタイム", "個数"].forEach((t, i) => text(t, X[i], y + HH / 2, 32, { bold: true, color: "#fff" }));
  y += HH;
  for (const g of groups) {
    if (g.title) {
      c.fillStyle = "#cfdae4"; c.fillRect(P, y, W - 2 * P, GH);
      text(`${g.title} ${g.list.length}ルート`, P + 24, y + GH / 2, 34, { bold: true, align: "left" });
      text(`${num(sum(g.list))}個`, W - P - 24, y + GH / 2, 34, { bold: true, align: "right" });
      y += GH;
    }
    g.list.forEach((r, i) => {
      if (i % 2 === 0) { c.fillStyle = "#eff3f7"; c.fillRect(P, y, W - 2 * P, RH); }
      const m = y + RH / 2, name = r.dsp ? `(${r.name})` : r.name;
      text(name, X[0], m, 40, { bold: true, max: 300 });
      if (r.dsp) { const w = Math.min(300, c.measureText(name).width); text("DSP", X[0] + w / 2 + 14, m, 23, { bold: true, color: NAVY, align: "left" }); }
      text(fmtTime(r.min), X[1], m, 40); text(r.count == null ? "—" : num(r.count), X[2], m, 40);
      y += RH;
    });
  }
  bar(y, TH, [0, 0, 12, 12]);
  text("合計", X[0], y + TH / 2, 38, { bold: true, color: "#fff" });
  text(num(sum(list)), X[2], y + TH / 2, 44, { bold: true, color: "#fff" });
  return cv;
}
let png = null;
$("image").onclick = () => {
  // toBlob は返事が来ないことがあった（画面が開かない）ので、その場で変換する toDataURL を使う
  const url = drawTable().toDataURL("image/png");
  const blob = url.startsWith("data:image/png") ? new Blob([Uint8Array.from(atob(url.split(",")[1]), (c) => c.charCodeAt(0))], { type: "image/png" }) : null;
  if (!blob) { setStatus("画像を作れませんでした。もう一度試してください。", true); return; }
  if (png) URL.revokeObjectURL($("png").src);
  png = new File([blob], `残りルート_${state.date}.png`, { type: "image/png" });
  $("png").src = URL.createObjectURL(blob);
  $("share").hidden = !navigator.canShare?.({ files: [png] });
  $("imageDlg").showModal(); $("imageDlg").scrollTop = 0;
};
$("share").onclick = async () => {
  try { await navigator.share({ files: [png] }); } catch {} // やめたとき
};
// LINE などと同じ、スマホの標準の字で測る
const measure = document.createElement("canvas").getContext("2d");
measure.font = "100px -apple-system, system-ui, sans-serif";
const textWidth = (t) => measure.measureText(t).width;
// 1ルート1行でコピーする。ふつうはルート名だけ
async function copyRoutes(btn, list, toLines = (l) => l.map((r) => r.name)) {
  const label = btn.dataset.label ||= btn.textContent;
  try { await navigator.clipboard.writeText(toLines(list).join("\n")); btn.textContent = "コピー済み"; }
  catch { btn.textContent = "失敗"; }
  setTimeout(() => { btn.textContent = label; }, 1800);
}
// コピーの1行目。個数が読めていないルートがあれば、合計に入っていないことを書く
const head = (l) => { const no = l.filter((r) => r.count == null).length; return `残り${l.length}ルート　計 ${num(sum(l))}個${no ? `（不明${no}）` : ""}`; };
$("copy").onclick = (ev) => copyRoutes(ev.currentTarget, remaining(), (l) => [head(l), ...l.map((r) => r.name)]);
$("copyFull").onclick = (ev) => copyRoutes(ev.currentTarget, remaining(), (l) => [head(l), ...columns(l, textWidth)]);
$("copyDone").onclick = (ev) => copyRoutes(ev.currentTarget, doneRoutes());

// ---------- 設定
function renderKey() {
  const own = readKey(KEY_KEY);
  $("keyStatus").textContent = own ? `設定済み（最後の4文字：${own.slice(-4)}）` : otherKey() ? "ほかのアプリに入れたキーを使います" : "未設定";
  $("checkKey").hidden = !getKey(); $("delKey").hidden = !own;
}
function openSettings() { renderKey(); renderMarks(); $("markMsg").textContent = ""; $("keyMsg").textContent = ""; $("settings").showModal(); $("settings").scrollTop = 0; }
$("openSettings").onclick = openSettings;
$("saveKey").onclick = () => {
  const v = $("apiKey").value.replace(/[\s\u200b-\u200d\ufeff]/g, "");
  if (!v) return;
  if (!/^sk-ant-[A-Za-z0-9_-]{80,}$/.test(v)) { $("keyMsg").textContent = "APIキーの形ではないようです。sk-ant- で始まる長いキーを全部コピーして貼り付けてください。"; return; }
  try { localStorage.setItem(KEY_KEY, v); } catch { $("keyMsg").textContent = "保存できませんでした。"; return; }
  $("apiKey").value = ""; setStatus(""); renderKey(); $("checkKey").click();
};
$("delKey").onclick = () => { try { localStorage.removeItem(KEY_KEY); } catch {} $("keyMsg").textContent = "このアプリのキーを消しました。"; renderKey(); };
$("checkKey").onclick = async () => {
  $("checkKey").disabled = true; $("keyMsg").textContent = "確認中…";
  try {
    await new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true }).models.list({ limit: 1 }); // 料金はかからない
    $("keyMsg").textContent = "このAPIキーは使えます。";
  } catch (e) {
    $("keyMsg").textContent = e instanceof Anthropic.AuthenticationError ? "このAPIキーは使えません（間違っているか、無効になったキーです）。"
      : e instanceof Anthropic.APIConnectionError ? "通信できませんでした。電波の状態を確認してください。" : "確認できませんでした：" + e.message;
  }
  $("checkKey").disabled = false;
};
$("appVersion").textContent = APP_VERSION;
$("forceUpdate").onclick = () => location.replace(location.pathname + "?v=" + Date.now());
render();

// 公開中の最新版と違えば読み込み直す（Safariが古いページを覚えていることがあるため）
(async () => {
  try {
    const r = await fetch("version.txt?t=" + Date.now(), { cache: "no-store" });
    const v = (await r.text()).trim();
    if (r.ok && v && v !== APP_VERSION && !sessionStorage.getItem("route.reloaded." + v)) {
      sessionStorage.setItem("route.reloaded." + v, "1");
      location.replace(location.pathname + "?v=" + Date.now());
    }
  } catch {}
})();
