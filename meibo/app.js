import Anthropic from "../vendor/anthropic-sdk-1.3.0.js";
import { compare, gaps, pairKey } from "./match.js?v=2026-12-24d";

const APP_VERSION = "2026-12-24d";
const MODEL = "claude-opus-5-6"; // 写真の読み取りに使うAIのモデル
const KEY_KEY = "meibo.apiKey";
const OTHER_KEYS = ["dietlog.apiKey", "shiftcal.apiKey", "mahjong.apiKey"]; // 同じサイトのほかのアプリに入れたキーも使う
const SAVE_KEY = "meibo.state"; // sessionStorage：アプリを閉じると消える
const MEMO_KEY = "meibo.same"; // localStorage：「同じ人」と選んだ組 { "紙|シート": { p, s } }
const SIDES = ["paper", "sheet"];
const LABEL = { paper: "紙の名簿", sheet: "スプレッドシート" };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// photos[side] = [{ thumb, base64, rows, error }]。rows が null の写真はまだ読み取っていない
let state = { photos: { paper: [], sheet: [] }, decided: {} };
let busy = false;
try {
  const s = JSON.parse(sessionStorage.getItem(SAVE_KEY) || "null");
  if (s?.photos?.paper && s.photos.sheet) state = s;
} catch {}
function save() {
  // 大きい写真は残さず、読み取り済みの分だけ残す
  const slim = (l) => l.filter((p) => p.rows).map(({ thumb, rows }) => ({ thumb, rows }));
  try { sessionStorage.setItem(SAVE_KEY, JSON.stringify({ photos: { paper: slim(state.photos.paper), sheet: slim(state.photos.sheet) }, decided: state.decided })); } catch {}
}

// ---------- 名前の記憶（「別の人」は覚えない）
let memo = {};
try { memo = JSON.parse(localStorage.getItem(MEMO_KEY) || "{}") || {}; } catch {}
function saveMemo() { try { localStorage.setItem(MEMO_KEY, JSON.stringify(memo)); } catch {} }
const decisions = () => ({ ...Object.fromEntries(Object.keys(memo).map((k) => [k, "same"])), ...state.decided });
function renderMemo() {
  const ks = Object.keys(memo);
  $("memo-n").textContent = ks.length + "組";
  $("memo-list").innerHTML = ks.map((k) => `<li><span>紙 <b>${esc(memo[k].p)}</b><br>シート <b>${esc(memo[k].s)}</b></span><button class="btn" data-forget="${esc(k)}" aria-label="${esc(memo[k].p)} の記憶を消す">消す</button></li>`).join("");
}
$("memo-list").onclick = (ev) => {
  const b = ev.target.closest("[data-forget]");
  if (!b) return;
  delete memo[b.dataset.forget];
  saveMemo(); renderMemo(); renderResult();
};

// ---------- APIキー
function readKey(k) { try { return localStorage.getItem(k) || ""; } catch { return ""; } }
const otherKey = () => OTHER_KEYS.map(readKey).find(Boolean) || "";
const getKey = () => readKey(KEY_KEY) || otherKey();

// ---------- 写真
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("画像を読み込めませんでした。別の写真で試してください。")); };
    img.src = url;
  });
}
function draw(img, maxSide, q) {
  const w = img.naturalWidth, h = img.naturalHeight, sc = Math.min(1, maxSide / Math.max(w, h));
  const cv = document.createElement("canvas");
  cv.width = Math.round(w * sc); cv.height = Math.round(h * sc);
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  const url = cv.toDataURL("image/jpeg", q);
  if (!url.startsWith("data:image/jpeg")) throw new Error("画像の変換に失敗しました。");
  return url;
}
for (const side of SIDES) {
  $(side + "-add").onclick = () => $(side + "-file").click();
  $(side + "-file").onchange = async (ev) => {
    const files = [...ev.target.files];
    ev.target.value = "";
    try {
      for (const f of files) {
        const img = await loadImage(f);
        // 小さい漢字まで読めるように、AIが見られる一番大きいサイズ（長辺2576px）にする
        state.photos[side].push({ thumb: draw(img, 240, 0.7), base64: draw(img, 2576, 0.88).split(",")[1], rows: null, error: "" });
      }
      setStatus("");
    } catch (e) { setStatus(e.message, true); }
    render();
  };
  $(side + "-thumbs").onclick = (ev) => {
    const b = ev.target.closest("[data-rm]");
    if (!b || busy) return;
    state.photos[side].splice(+b.dataset.rm, 1);
    save(); render();
  };
}

// ---------- 読み取り
const str = (description) => ({ type: "string", description });
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const SCHEMA = {
  paper: obj({ rows: { type: "array", items: obj({
    no: { type: "integer", description: "左端の No の番号。読めなければ 0" },
    name: str("Transporter Name の名前。空欄や「0」の行は空文字"),
    time: str("Start Time（例 13:30）。なければ空文字"),
    route: str("Route（例 MX5、緑ベスト）。なければ空文字"),
    unsure: { type: "boolean", description: "名前の文字に自信がないとき true" },
  }) } }),
  sheet: obj({ rows: { type: "array", items: obj({
    no: { type: "integer", description: "左端の灰色の行番号。読めなければ 0" },
    name: str("DP名 の名前。空欄の行は空文字"),
    id: str("DP ID。なければ空文字"),
    unsure: { type: "boolean", description: "名前の文字に自信がないとき true" },
  }) } }),
};
const COMMON = `
- 上から順に、1行も飛ばさずに rows に入れてください。名前が空の行も、番号を入れて name を空文字にして出してください。
- 名前は写っている字のとおりに書き写してください。姓と名の順番や間の空白もそのままにします。よくある名前に直したり、異体字（邊・邉・辺、嶋・島、埜・野、薗・園など）を別の字に置き換えたりしないでください。
- 端で一部が切れている行も、名前が読めれば入れてください。名前の字に少しでも迷ったら unsure を true にしてください。
- 見出しの行は入れないでください。写っていない行を想像で足さないでください。`;
const PROMPT = {
  paper: "配達ドライバーの紙の名簿を撮った写真です。表の各行を読み取ってください。手書きの書き込みは無視してください。" + COMMON,
  sheet: "配達ドライバーの一覧が写ったスプレッドシートの画面です。各行の DP ID と DP名 を読み取ってください。" + COMMON,
};

async function readPhoto(client, side, photo) {
  let res;
  try {
    res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA[side] } },
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: photo.base64 } },
        { type: "text", text: PROMPT[side] },
      ] }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("APIキーが正しくないようです。下の「設定」で確認してください。");
    if (e instanceof Anthropic.RateLimitError) throw new Error("混み合っています。少し待ってからもう一度押してください。");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("通信できませんでした。電波の状態を確認してください。");
    if (e instanceof Anthropic.APIError && e.status === 400 && /credit|balance/i.test(e.message)) throw new Error("APIのクレジット残高が足りないようです。");
    if (e instanceof Anthropic.APIError) throw new Error(`AIの呼び出しに失敗しました（${e.status ?? ""}）：${e.message}`);
    throw e;
  }
  // 途中で切れた答えなどで比べると、いる人が「いない」ことになるので使わない
  if (res.stop_reason === "refusal") throw new Error("AIが読み取れませんでした。別の写真で試してください。");
  if (res.stop_reason === "max_tokens") throw new Error("行が多すぎて途中で切れました。写真を分けて試してください。");
  if (res.stop_reason !== "end_turn") throw new Error("AIの回答の形が崩れていました。もう一度押してください。");
  let rows;
  try { rows = JSON.parse([...res.content].reverse().find((b) => b.type === "text").text).rows; }
  catch { throw new Error("AIの回答を受け取れませんでした。もう一度押してください。"); }
  // 名前の欄の「0」は人がいない行
  rows = rows.map((r) => ({ ...r, name: /^[0０]?$/.test(r.name.trim()) ? "" : r.name.trim() }));
  if (!rows.some((r) => r.name)) throw new Error("名前が見つかりませんでした。表がはっきり写った写真で試してください。");
  return rows;
}

$("go").onclick = async () => {
  if (busy) return;
  const apiKey = getKey();
  if (!apiKey) {
    setStatus("写真の読み取りには Claude の APIキーが必要です。下の「設定」で入力してください。", true);
    $("settings").open = true; $("settings").scrollIntoView({ behavior: "smooth" });
    return;
  }
  const jobs = SIDES.flatMap((side) => state.photos[side].filter((p) => !p.rows).map((photo) => ({ side, photo })));
  busy = true;
  let done = 0;
  const progress = () => setStatus(`読み取り中… ${done} / ${jobs.length} 枚（1分ほどかかることがあります）`);
  progress(); render();
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  await Promise.all(jobs.map(async ({ side, photo }) => {
    photo.error = "";
    try { photo.rows = await readPhoto(client, side, photo); photo.base64 = ""; }
    catch (e) { photo.error = e.message || "読み取りに失敗しました。"; }
    done++; progress(); render();
  }));
  busy = false;
  const errs = [...new Set(jobs.map((j) => j.photo.error).filter(Boolean))];
  setStatus(errs.length ? `読み取れなかった写真があるので、まだくらべていません。${errs.join(" ")}` : "", errs.length > 0);
  save(); render();
  if (ready()) $("result").scrollIntoView({ behavior: "smooth", block: "start" });
};

// ---------- 表示
function setStatus(t, err) { $("status").textContent = t; $("status").hidden = !t; $("status").classList.toggle("err", !!err); }
const all = (side) => state.photos[side].flatMap((p) => p.rows || []);
const ready = () => SIDES.every((s) => state.photos[s].length && state.photos[s].every((p) => p.rows));
const paperMeta = (r) => [r.no ? "No." + r.no : "", r.time, r.route].filter(Boolean).join("　");
const sheetMeta = (r) => [r.id, r.no ? r.no + "行目" : ""].filter(Boolean).join("　");

function warnings(r) {
  const w = [];
  state.photos.paper.forEach((p, i) => {
    const g = gaps(p.rows.map((x) => x.no));
    if (g.length) w.push(`紙の名簿 ${i + 1}枚目：No.${g.join("、")} の行が読めていません`);
  });
  const nos = all("sheet").map((x) => x.no), g = gaps(nos), min = Math.min(...nos.filter((n) => n > 0));
  if (min > 2 && min < Infinity) w.push(`スプレッドシート：${min}行目より上が写っていません`);
  if (g.length) w.push(`スプレッドシート：${g.length > 8 ? `${g[0]}〜${g[g.length - 1]}行目のうち${g.length}行` : g.join("、") + "行目"}が読めていません`);
  if (r.dupPaper.length) w.push(`紙の名簿に同じ名前が2つ以上：${r.dupPaper.join("、")}`);
  if (r.dupSheet.length) w.push(`スプレッドシートに同じ名前でIDの違う人：${r.dupSheet.join("、")}`);
  const uns = SIDES.flatMap((s) => all(s).filter((x) => x.unsure && x.name).map((x) => x.name));
  if (uns.length) w.push(`字に自信がない名前：${[...new Set(uns)].join("、")}`);
  return w;
}
let last = null;
function renderResult() {
  if (busy || !ready()) { last = null; $("result").innerHTML = ""; return; }
  const r = last = compare(all("paper"), all("sheet"), decisions());
  const w = warnings(r);
  const group = (cls, title, sub, list, meta) => `<section class="group ${cls}"><h2><span>${title}${cls === "can" && list.length ? `<button class="btn copy" id="copyCan" aria-label="キャンセルDP全員の名前をコピー">コピー</button>` : ""}</span><b>${list.length}<small>人</small></b></h2><p class="hint">${sub}</p>${
    list.length ? `<ul>${list.map((x) => `<li><div class="name" data-copy>${esc(x.name)}</div><div class="meta" data-copy>${esc(meta(x))}</div></li>`).join("")}</ul>` : ""}</section>`;
  $("result").innerHTML =
    (r.check.length ? `<section class="group chk"><h2>要確認<b>${r.check.length}<small>組</small></b></h2><p class="hint">名前が少しだけ違います。同じ人か選んでください。「同じ人」は覚えて、次からは聞きません。</p><ul>${r.check.map((c, i) =>
      `<li><div class="pair"><span>紙</span><div class="name">${esc(c.p.name)}</div><span>シート</span><div class="name">${esc(c.s.name)}</div></div>
       <div class="row"><button class="btn" data-dec="same" data-i="${i}">同じ人</button><button class="btn" data-dec="diff" data-i="${i}">別の人</button></div></li>`).join("")}</ul></section>` : "") +
    group("add", "追加DP", "スプレッドシートにいて、紙の名簿にいない", r.added, sheetMeta) +
    group("can", "キャンセルDP", "紙の名簿にいて、スプレッドシートにいない", r.canceled, paperMeta) +
    (w.length ? `<section class="group warn"><h2>読み取りの注意</h2><ul>${w.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></section>` : "") +
    `<p class="sum">紙 ${r.paperCount}人・スプレッドシート ${r.sheetCount}人・両方にいる ${r.same}人</p>${r.joined.length ? `<p class="sum">記憶から同じ人にした組：${r.joined.map((j) => esc(`${j.p.name} ＝ ${j.s.name}`)).join("、")}</p>` : ""}
     <button class="btn" id="copy">結果をコピー</button>`;
}
async function copyText(btn, text) {
  const label = btn.dataset.label ||= btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = "コピーしました"; }
  catch { btn.textContent = "コピーできませんでした"; }
  setTimeout(() => { btn.textContent = label; }, 1800);
}
$("result").onclick = (ev) => {
  const d = ev.target.closest("[data-dec]");
  if (d) {
    const c = last.check[+d.dataset.i];
    const k = pairKey(c.p, c.s);
    if (d.dataset.dec === "same") { memo[k] = { p: c.p.name, s: c.s.name }; saveMemo(); renderMemo(); }
    else { state.decided[k] = "diff"; save(); }
    render();
    return;
  }
  if (ev.target.id === "copyCan") copyText(ev.target, last.canceled.map((x) => x.name).join("\n")); // 名前だけを1行ずつ
  if (ev.target.id === "copy") {
    // 貼り付け先の様式：「●Noshow」の下にキャンセルDPの名前を1行ずつ
    copyText(ev.target, "●Noshow\n" + (last.canceled.map((x) => x.name).join("\n") || "なし"));
  }
};

function renderLists() {
  $("lists").hidden = !ready() || busy;
  if ($("lists").hidden) { $("list-body").innerHTML = ""; return; }
  $("list-body").innerHTML = SIDES.map((side) => state.photos[side].map((p, i) =>
    `<h3>${LABEL[side]} ${i + 1}枚目（${p.rows.filter((r) => r.name).length}人）</h3>` + p.rows.map((r, j) => (r.name || r.edited)
      ? `<label class="ed${r.unsure ? " uns" : ""}"><span>${r.no || "-"}</span><input value="${esc(r.name)}" data-at="${side},${i},${j}" autocomplete="off"></label>` : "").join("")).join("")).join("");
}
$("list-body").onchange = (ev) => {
  const [side, i, j] = ev.target.dataset.at.split(",");
  const r = state.photos[side][i].rows[j];
  r.name = ev.target.value.trim(); r.unsure = false; r.edited = true;
  ev.target.closest(".ed").classList.remove("uns");
  save(); renderCounts(); renderResult(); // 入力中の一覧は作り直さない
};
function renderCounts() {
  for (const side of SIDES) {
    const ps = state.photos[side];
    $(side + "-n").textContent = ps.length ? ps.length + "枚" : "";
    $(side + "-thumbs").innerHTML = ps.map((p, i) => `<div class="thumb"><img src="${esc(p.thumb)}" alt="${LABEL[side]} ${i + 1}枚目"><button class="rm" data-rm="${i}" aria-label="${LABEL[side]} ${i + 1}枚目を外す"${busy ? " disabled" : ""}><i>×</i></button><small class="${p.error ? "err" : ""}">${
      p.rows ? p.rows.filter((r) => r.name).length + "人" : p.error ? "失敗" : busy ? "読取中…" : "未読取"}</small></div>`).join("");
    $(side + "-add").textContent = ps.length ? "写真を足す" : "写真を選ぶ・撮る";
    $(side + "-add").disabled = busy;
  }
}
function render() {
  renderCounts();
  const both = SIDES.every((s) => state.photos[s].length);
  $("go").disabled = busy || !both;
  $("go").hidden = !busy && ready();
  $("go").textContent = busy ? "読み取り中…" : both || !SIDES.some((s) => state.photos[s].length) ? "読み取ってくらべる" : state.photos.paper.length ? "スプレッドシートの写真も入れてください" : "紙の名簿の写真も入れてください";
  $("reset").hidden = busy || !SIDES.some((s) => state.photos[s].length);
  renderResult(); renderLists();
}
$("reset").onclick = () => {
  if (!confirm("写真と結果を消して、最初からにしますか？")) return;
  state = { photos: { paper: [], sheet: [] }, decided: {} };
  try { sessionStorage.removeItem(SAVE_KEY); } catch {}
  setStatus(""); render(); scrollTo(0, 0);
};

// ---------- 設定
function renderKey() {
  const own = readKey(KEY_KEY);
  $("keyStatus").textContent = own ? `設定済み（最後の4文字：${own.slice(-4)}）` : otherKey() ? "ほかのアプリに入れたキーを使います" : "未設定";
  $("checkKey").hidden = !getKey(); $("delKey").hidden = !own;
}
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
renderKey(); renderMemo(); render();

// 公開中の最新版と違えば読み込み直す（Safariが古いページを覚えていることがあるため）
(async () => {
  try {
    const r = await fetch("version.txt?t=" + Date.now(), { cache: "no-store" });
    const v = (await r.text()).trim();
    if (r.ok && v && v !== APP_VERSION && !sessionStorage.getItem("meibo.reloaded." + v)) {
      sessionStorage.setItem("meibo.reloaded." + v, "1");
      location.replace(location.pathname + "?v=" + Date.now());
    }
  } catch {}
})();
