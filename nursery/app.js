import { search, cleanId, cleanName, looseId, queryId } from "./store.js?v=2027-01-02t";
import { level, LEVEL, readText, readFile } from "./sheet.js?v=2027-01-02t";

const APP_VERSION = "2027-01-02t";
const BACKUP_KEY = "nursery.backupAt";
const MODEL = "claude-opus-5-6"; // スクショの読み取りに使うAIのモデル
const KEY_KEY = "nursery.apiKey";
const OTHER_KEYS = ["meibo.apiKey", "dietlog.apiKey", "shiftcal.apiKey", "mahjong.apiKey"]; // 同じサイトのほかのアプリに入れたキーも使う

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
  const n = { added: 0, known: 0, list: [] }; // list：今回足した人
  await changeNames((m) => {
    for (const { id, name, unsure } of list) {
      if (m[id]) { n.known++; continue; }
      m[id] = { name, d: today() }; n.added++; n.list.push({ id, name, unsure });
    }
  });
  return n;
}
async function loadNames() {
  try {
    const m = await sheetDb("readonly", (st) => st.get("names"));
    if (m) { names = m; renderNames(); renderSheet(); renderFind(); refreshShot(); }
  } catch { $("nameMsg").textContent = "名前のデータを読み込めませんでした。アプリを開き直してください。"; }
}
const nameOf = (id) => names[id]?.name || "";
const nameRows = () => Object.entries(names).map(([id, v]) => ({ id, name: v.name }));
function renderNames() {
  const q = $("nq").value.trim(), all = nameRows(), list = (q ? search(all, q) : all).sort((a, b) => a.name.localeCompare(b.name, "ja"));
  $("name-n").textContent = `${num(all.length)}人`; $("total").textContent = `名前 ${num(all.length)}人`;
  $("nq").hidden = !all.length;
  $("nameList").innerHTML = list.length ? `<ul class="list">${list.slice(0, 300).map((r) => `<li class="two"><button data-id="${esc(r.id)}"><span class="who"><span class="name">${esc(r.name)}</span><span class="meta">${esc(r.id)}</span></span></button><button class="lcp" data-cp="${esc(`${r.id} ${r.name}`)}" aria-label="${esc(r.name)} のIDと名前をコピー">コピー</button></li>`).join("")}</ul>${list.length > 300 ? `<p class="hint">ほかに${num(list.length - 300)}人います。上の欄でしぼれます。</p>` : ""}`
    : `<p class="hint">${all.length ? "あてはまる人はいません。" : "まだだれもいません。"}</p>`;
}
$("nq").oninput = renderNames;
$("nameList").onclick = (e) => {
  const cp = e.target.closest("[data-cp]");
  if (cp) return copyText(cp, cp.dataset.cp); // 「ID 名前」の順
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
    const o = shotNew.find((r) => r.id === id);
    if (o) { Object.assign(o, { name, unsure: false }); showShotNew(shotNew); }
    $("ndlg").close();
  } catch { nameFail(); }
};
$("n-del").onclick = async () => {
  if (!confirm(`「${$("n-name").value}」を「名前」から消しますか？`)) return;
  try { await changeNames((m) => { delete m[$("n-id").textContent]; }); showShotNew(shotNew = shotNew.filter((r) => r.id !== $("n-id").textContent)); $("ndlg").close(); } catch { nameFail(); }
};
const kept = (n) => `名前は 新しく${num(n.added)}人 登録しました（登録ずみ ${num(n.known)}人）。`;
function useSheet(s) { sheet = s; if (s) for (const r of s.rows) r.q = looseId(r.id); } // q は検索用
async function loadSheet() {
  try {
    let s = await sheetDb("readonly", (st) => st.get("now"));
    if (!s) s = JSON.parse(localStorage.getItem("nursery.sheet") || "null"); // 前の版で入れたもの
    if (!sheet && Array.isArray(s?.rows)) { useSheet(s); renderSheet(); renderFind(); }
  } catch {}
}
const LV_CLS = { day1: "yes", lv1: "yes", lv2: "yes", done: "no", blank: "unk" };
const LV_ANS = { day1: "Day1", lv1: "Nursery Lv1", lv2: "Nursery Lv2", done: "通常DP", blank: "回数が空欄です" };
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
// 今回のファイルで新しく登録した人（見るだけ。アプリを閉じると消える）
// 「データ」と「名前」の両方で使う。box の中身を作って、出す人を入れ替える関数を返す
function freshList(box) {
  let list = [], open = true;
  const draw = () => {
    box.hidden = !list.length;
    // 名前の字に自信がない人（unsure）は、その場で直して登録できるようにする
    const row = (r, i) => (r.unsure ? `<li><div class="fix" data-i="${i}"><span class="note">${esc(r.err || "名前の字を確かめてください")}</span><input value="${esc(r.draft ?? r.name)}" aria-label="${esc(r.id)} の名前" autocomplete="off" enterkeyhint="done"><button class="btn primary" data-fix>登録</button><span class="meta" data-copy>${esc(r.id)}</span></div></li>`
      : `<li><div class="li"><span class="who"><span class="name" data-copy>${esc(r.name)}</span><span class="meta" data-copy>${esc(r.id)}</span></span></div></li>`);
    box.innerHTML = `<div class="fresh-h"><h2>新しく登録した人　${num(list.length)}人</h2><button class="btn" data-open aria-expanded="${open}">${open ? "隠す" : "出す"}</button></div>` +
      (open ? `<ul class="list">${list.slice(0, 300).map(row).join("")}${list.length > 300 ? `<li class="hint">ほかに${num(list.length - 300)}人います。「名前」で見られます。</li>` : ""}</ul>` : "");
  };
  const at = (e) => list[+e.target.closest(".fix").dataset.i];
  const fix = async (r) => {
    const name = cleanName(r.draft ?? r.name);
    if (!name) r.err = "名前を入れてください";
    else try { await changeNames((m) => { m[r.id] = { name, d: today() }; }); Object.assign(r, { name, unsure: false }); } catch { r.err = "保存できませんでした。もう一度押してください"; }
    draw();
  };
  box.onclick = (e) => {
    if (e.target.closest("[data-open]")) { open = !open; draw(); }
    else if (e.target.closest("[data-fix]")) fix(at(e));
  };
  box.oninput = (e) => { at(e).draft = e.target.value; };
  box.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing && e.target.matches("input")) fix(at(e)); };
  return (l) => { list = l; open = true; draw(); };
}
const showFresh = freshList($("fresh")), showShotNew = freshList($("shotNew"));
async function setSheet({ sheet: s, names: list, from = [] }) {
  let tail = "";
  showFresh([]);
  if (list.length) try { const n = await keepNames(list); showFresh(n.list); tail = kept(n) + (from.length ? `（${from.join("、")}）` : ""); } catch { tail = "名前は保存できませんでした。"; }
  if (!s && tail) return sheetMsg(`${tail}受託回数のシートはこのファイルにないので、${sheet ? `前のシート${sheet.date ? `（${jp(sheet.date)}）` : ""}のままです。` : "まだ入っていません。"}`, tail.includes("できません"));
  if (!s) return sheetMsg("シートを読み取れませんでした。dp_id と 365days_blocks_attended の列があるシートか確かめてください。", true);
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
  unsure: { type: "boolean", description: "名前かIDの文字に自信がないとき true" },
}) } });
const PROMPT = `配達ドライバーの一覧が写った写真です。表の各行を、上から順に1行も飛ばさずに書き写してください。手書きの書き込みは無視してください。
- 名前と DP ID は写っている字のとおりに書き写してください。姓と名の順番や間の空白もそのままにします。よくある名前に直したり、異体字を別の字に置き換えたりしないでください。
- DP ID は英数字です。0 と O、1 と I などに注意し、少しでも迷ったら unsure を true にしてください。IDの一部が切れているときは空文字にしてください。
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
  return out.map((r) => ({ name: cleanName(r.name), id: cleanId(r.id), unsure: r.unsure })).filter((r) => !/^0?$/.test(r.name));
}

// 読み取ったIDを、入っているシートのIDと照らし合わせる（1文字でも違うと別の人になるため）
function checkId(id) {
  if (!sheet || !id ) return { id, note: "", ok: true, hit: false };
  if (sheet.rows.some((r) => r.id === id)) return { id, note: "", ok: true, hit: true };
  const q = looseId(id), same = sheet.rows.filter((r) => r.q === q);
  if (same.length === 1) return { id: same[0].id, note: "O と 0、I と 1 などの読み違いを、シートのIDに合わせて直しました", ok: true, hit: true };
  const near = sheet.rows.filter((r) => { // 1文字だけ違うID
    if (r.q.length !== q.length) return false;
    let d = 0;
    for (let i = 0; i < q.length && d < 2; i++) if (r.q[i] !== q[i]) d++;
    return d === 1;
  });
  if (near.length === 1) return { id: near[0].id, note: `「${id}」と読めましたが、シートにある近いIDにしました。合っていたらチェックしてください`, ok: false };
  return { id, note: "シートにないIDです。合っていたらチェックしてください", ok: false };
}
// 登録する前の確認。[{ id, name, note, on }]
const DRAFT_KEY = "nursery.shot";
let shot = null, shotNew = []; // shotNew：今回のスクショで登録した人
try { const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null"); if (Array.isArray(d)) shot = d; } catch {}
function saveShot() { try { shot ? sessionStorage.setItem(DRAFT_KEY, JSON.stringify(shot)) : sessionStorage.removeItem(DRAFT_KEY); } catch {} }
const shotOk = (r) => /^[A-Z0-9]{8,20}$/.test(r.id) && !!r.name && !names[r.id];
const shotNote = (r) => (!r.name ? "名前を入れてください" : !shotOk(r) ? (names[r.id] ? `登録ずみです（${names[r.id].name}）` : "DP ID を入れてください") : r.note);
function renderShot() {
  saveShot();
  $("shot").hidden = !shot; $("photo").hidden = !!shot;
  $("shotRows").innerHTML = (shot || []).map((r, i) => `<li data-i="${i}"><label class="pick"><input type="checkbox" data-p="on" aria-label="${esc(r.name)} を登録する"></label>
    <div><input data-p="name" value="${esc(r.name)}" aria-label="名前" placeholder="名前" autocomplete="off"><input data-p="id" value="${esc(r.id)}" aria-label="DP ID" placeholder="DP ID" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"><p class="note"></p></div></li>`).join("");
  refreshShot();
}
// 入力中の欄は作り直さず、チェックと説明だけ直す
function refreshShot() {
  if (!shot) return;
  let n = 0;
  for (const li of $("shotRows").children) {
    const r = shot[+li.dataset.i], c = li.querySelector("[type=checkbox]"), ok = shotOk(r);
    c.checked = ok && r.on; c.disabled = !ok; n += c.checked;
    li.querySelector(".note").textContent = shotNote(r);
  }
  $("shotGo").textContent = `${n}人を登録する`; $("shotGo").disabled = !n;
}
$("shotRows").onchange = (e) => {
  const k = e.target.dataset.p, r = shot[+e.target.closest("li").dataset.i];
  if (k === "on") r.on = e.target.checked;
  else {
    r[k] = e.target.value = k === "id" ? cleanId(e.target.value) : cleanName(e.target.value);
    r.on = true;
    if (k === "id") { const c = !sheet || sheet.rows.some((x) => x.id === r.id); r.on = c; r.note = c ? "" : "シートにないIDです。合っていたらチェックしてください"; }
  }
  saveShot(); refreshShot();
};
function shotMsg(t, err) { $("shotMsg").textContent = t; $("shotMsg").classList.toggle("err", !!err); }
$("shotCancel").onclick = () => { if (confirm("登録せずにやめますか？")) { shot = null; shotMsg(""); renderShot(); } };
$("shotGo").onclick = async () => {
  try {
    const n = await keepNames(shot.filter((r) => r.on && shotOk(r)));
    shot = null; renderShot(); shotNew = [...shotNew, ...n.list.map(({ id, name }) => ({ id, name }))]; showShotNew(shotNew); shotMsg(`新しく${num(n.added)}人 登録しました。`);
  } catch { shotMsg("保存できませんでした。もう一度試してください。", true); }
};
$("photo").onclick = () => {
  if (getKey()) return $("file").click();
  showTab("set");
  $("keyMsg").textContent = "スクショの読み取りには Claude の APIキーが必要です。ここに入れてください。";
};
$("file").onchange = async (ev) => {
  const files = [...ev.target.files];
  ev.target.value = "";
  if (!files.length) return;
  $("photo").disabled = true;
  const got = [], errs = new Set();
  let done = 0;
  const progress = () => shotMsg(`読み取り中… ${done} / ${files.length} 枚（1分ほどかかることがあります）`);
  progress();
  try {
    const { default: Anthropic } = await import("../vendor/anthropic-sdk-1.3.0.js");
    const client = new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });
    await Promise.all(files.map(async (f, i) => {
      try { got[i] = await readPhoto(Anthropic, client, await toJpeg(f)); } catch (e) { errs.add(e.message || "読み取りに失敗しました。"); }
      done++; progress();
    }));
  } catch { errs.add("読み取りの準備に失敗しました。電波の状態を確認してください。"); }
  $("photo").disabled = false;
  const all = got.flat().filter(Boolean), seen = new Set(), rows = [], sure = []; // sure：IDがシートと一致した人。聞かずにそのまま入れる
  let known = 0, noId = 0;
  for (const r of all) {
    if (!r.id) { noId++; continue; }
    const c = checkId(r.id);
    if (seen.has(c.id)) continue; // 重なって写っている人
    seen.add(c.id);
    if (names[c.id] && (c.ok || names[c.id].name === r.name)) { known++; continue; }
    if (c.hit) { sure.push({ id: c.id, name: r.name, unsure: r.unsure }); continue; }
    const unsure = r.unsure ? "字に自信がありません。確かめてからチェックしてください" : "";
    rows.push({ id: c.id, name: r.name, note: [c.note, unsure].filter(Boolean).join("。"), on: c.ok && !r.unsure });
  }
  let n = { added: 0, list: [] }, lost = false;
  if (sure.length) try { n = await keepNames(sure); } catch { lost = true; rows.unshift(...sure.map((r) => ({ ...r, on: true }))); }
  showShotNew(shotNew = n.list.sort((a, b) => !!b.unsure - !!a.unsure)); // 確かめてほしい人を上に
  const failed = files.filter((_, i) => !got[i]).length, t = [];
  if (failed) t.push(`${failed}枚は読み取れませんでした。${[...errs].join(" ")}`);
  if (n.added) t.push(`新しく${num(n.added)}人 登録しました。`);
  if (lost) t.push("保存できなかった人がいます。下からもう一度登録してください。");
  if (rows.length) t.push(`${rows.length}人は${sheet ? "IDがシートと一致しないので" : "シートが入っていなくてIDを照らし合わせられないので"}、下で確かめてください。`);
  if (all.length) { if (!n.added && !rows.length) t.push("新しい人はいませんでした。"); }
  else if (!failed) t.push("名前が見つかりませんでした。DP ID と名前がはっきり写ったスクショで試してください。");
  if (known) t.push(`登録ずみの${known}人はスルーしました。`);
  if (noId) t.push(`DP ID が写っていない${noId}人は登録できません。`);
  shotMsg(t.join(""), !!failed || lost || !all.length);
  if (rows.length) { shot = rows; renderShot(); }
};

// ---------- さがす
// 「ID+名前」は「ID 名前」の順でコピーする。名前が分からなければ ID だけ
const copyBtn = (id, name) => `<div class="cps"><span>コピー</span><div>${[["ID", id], ...(name ? [["名前", name], ["ID+名前", `${id} ${name}`]] : [])].map(([t, v]) => `<button class="btn cp" data-cp="${esc(v)}" aria-label="${t}をコピー">${t}</button>`).join("")}</div></div>`;
async function copyText(b, text) {
  const label = b.dataset.label ||= b.textContent;
  try { await navigator.clipboard.writeText(text); b.textContent = "✅"; } catch { b.textContent = "失敗"; }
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
    `<div class="none"><b>見つかりません</b><p>${sheet ? "シートにも「名前」にもいないので、" : "シートがまだ入っていないので、"}Nursery かどうかは分かりません。</p></div>`;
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
  for (const k of ["find", "data", "name", "set"]) { $("pane-" + k).hidden = k !== t; $("tab-" + k).setAttribute("aria-selected", k === t); }
  scrollTo(0, 0);
}
for (const k of ["find", "data", "name", "set"]) $("tab-" + k).onclick = () => showTab(k);

loadSheet(); loadNames(); renderNames(); renderSheet(); renderFind(); renderBackup(); renderKey(); renderShot();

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
