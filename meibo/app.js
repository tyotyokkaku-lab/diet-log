import Anthropic from "../vendor/anthropic-sdk-1.3.0.js";
import { compare, gaps, pairKey } from "./match.js?v=2027-01-02c";

const APP_VERSION = "2027-01-02c";
const MODEL = "claude-opus-5-6"; // 写真の読み取りに使うAIのモデル
const KEY_KEY = "meibo.apiKey";
const OTHER_KEYS = ["dietlog.apiKey", "shiftcal.apiKey", "mahjong.apiKey"]; // 同じサイトのほかのアプリに入れたキーも使う
const SAVE_KEY = "meibo.state"; // sessionStorage：アプリを閉じると消える
const MEMO_KEY = "meibo.same"; // localStorage：「同じ人」と選んだ組 { "紙|シート": { p, s } }
const SIDES = ["paper", "sheet"];
const LABEL = { paper: "紙の名簿", sheet: "スプレッドシート" };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// photos = [{ side, thumb, base64, rows, error }]。side（紙かシートか）は読み取ったときに決まる。rows が null の写真はまだ読み取っていない
const empty = () => ({ photos: [], decided: {} });
let state = empty();
let busy = false;
try {
  const s = JSON.parse(sessionStorage.getItem(SAVE_KEY) || "null");
  if (Array.isArray(s?.photos)) state = s;
} catch {}
const of = (side) => state.photos.filter((p) => p.rows && p.side === side);
function save() {
  // 大きい写真は残さず、読み取り済みの分だけ残す
  const photos = state.photos.filter((p) => p.rows).map(({ side, thumb, rows }) => ({ side, thumb, rows }));
  try { sessionStorage.setItem(SAVE_KEY, JSON.stringify({ photos, decided: state.decided })); } catch {}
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
$("add").onclick = () => $("file").click();
$("file").onchange = async (ev) => {
  const files = [...ev.target.files];
  ev.target.value = "";
  try {
    for (const f of files) {
      const img = await loadImage(f);
      // 小さい漢字まで読めるように、AIが見られる一番大きいサイズ（長辺2576px）にする
      state.photos.push({ side: "", thumb: draw(img, 240, 0.7), base64: draw(img, 2576, 0.88).split(",")[1], rows: null, error: "" });
    }
    setStatus("");
  } catch (e) { setStatus(e.message, true); }
  render();
};
$("thumbs").onclick = (ev) => {
  if (busy) return;
  const rm = ev.target.closest("[data-rm]"), sw = ev.target.closest("[data-sw]");
  if (rm) state.photos.splice(+rm.dataset.rm, 1);
  else if (sw) { const p = state.photos[+sw.dataset.sw]; p.side = p.side === "paper" ? "sheet" : "paper"; } // 見分けを間違えたとき
  else return;
  setStatus(""); save(); render();
};

// ---------- 読み取り
const str = (description) => ({ type: "string", description });
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const SCHEMA = obj({
  kind: { type: "string", enum: ["paper", "sheet", "other"], description: "写真の種類" },
  rows: { type: "array", items: obj({
    no: { type: "integer", description: "paper は左端の No、sheet は左端の灰色の行番号。読めなければ 0" },
    name: str("paper は Transporter Name、sheet は DP名 の名前。空欄や「0」の行は空文字"),
    id: str("sheet の DP ID。なければ空文字"),
    time: str("開始時刻を24時間表記の HH:MM で（例 13:30）。paper は Start Time の列。sheet は開始時刻の列があれば。なければ空文字"),
    route: str("paper の Route（例 MX5、緑ベスト）。なければ空文字"),
    unsure: { type: "boolean", description: "名前の文字に自信がないとき true" },
  }) },
});
const PROMPT = `配達ドライバーの一覧が写った写真です。まず、どちらの表かを kind に入れてください。
- paper：紙の名簿。No・Transporter Name・Start Time・Route・Dock の列がある表（紙を撮った写真。見出しが切れていることもある）
- sheet：スプレッドシートの画面。DP ID・DP名・ステータス・サービスタイプ などの列がある表
- other：どちらでもない。このときは rows を空にしてください

次に、表の各行を読み取ってください。手書きの書き込みは無視してください。
- 上から順に、1行も飛ばさずに rows に入れてください。名前が空の行も、番号を入れて name を空文字にして出してください。
- 名前は写っている字のとおりに書き写してください。姓と名の順番や間の空白もそのままにします。よくある名前に直したり、異体字（邊・邉・辺、嶋・島、埜・野、薗・園など）を別の字に置き換えたりしないでください。
- 端で一部が切れている行も、名前が読めれば入れてください。名前の字に少しでも迷ったら unsure を true にしてください。
- time は開始の時刻だけです。sheet の「6 時間」のようなシフトの長さは時刻ではないので入れないでください。画面の一番上に出ているスマホの時計も入れないでください。開始時刻の列が写っていないか切れているときは空文字にし、推測で入れないでください。
- id はそのまま貼り付けて使うので、1文字ずつ正確に書き写してください。0 と O、1 と I、5 と S、8 と B に気をつけてください。
- 見出しの行は入れないでください。写っていない行を想像で足さないでください。`;

async function readPhoto(client, photo) {
  let res;
  try {
    res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: photo.base64 } },
        { type: "text", text: PROMPT },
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
  let kind, rows;
  try { ({ kind, rows } = JSON.parse([...res.content].reverse().find((b) => b.type === "text").text)); }
  catch { throw new Error("AIの回答を受け取れませんでした。もう一度押してください。"); }
  if (!SIDES.includes(kind)) throw new Error("名簿でもスプレッドシートでもない写真があります。×で外してください。");
  // 名前の欄の「0」は人がいない行
  rows = rows.map((r) => ({ ...r, name: /^[0０]?$/.test(r.name.trim()) ? "" : r.name.trim(), time: r.time.match(/^\s*(\d{1,2}:\d{2})/)?.[1] || "" }));
  if (!rows.some((r) => r.name)) throw new Error("名前が見つかりませんでした。表がはっきり写った写真で試してください。");
  return { side: kind, rows };
}

$("go").onclick = async () => {
  if (busy) return;
  const apiKey = getKey();
  if (!apiKey) {
    setStatus("写真の読み取りには Claude の APIキーが必要です。下の「設定」で入力してください。", true);
    $("settings").open = true; $("settings").scrollIntoView({ behavior: "smooth" });
    return;
  }
  const jobs = state.photos.filter((p) => !p.rows);
  busy = true;
  let done = 0;
  const progress = () => setStatus(`読み取り中… ${done} / ${jobs.length} 枚（1分ほどかかることがあります）`);
  progress(); render();
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  await Promise.all(jobs.map(async (photo) => {
    photo.error = "";
    try { Object.assign(photo, await readPhoto(client, photo)); photo.base64 = ""; }
    catch (e) { photo.error = e.message || "読み取りに失敗しました。"; }
    done++; progress(); render();
  }));
  busy = false;
  const errs = [...new Set(jobs.map((j) => j.error).filter(Boolean))];
  setStatus(errs.length ? `読み取れなかった写真があるので、まだくらべていません。${errs.join(" ")}` : "", errs.length > 0);
  save(); render();
  if (ready()) $("result").scrollIntoView({ behavior: "smooth", block: "start" });
};

// ---------- 表示
function setStatus(t, err) { $("status").textContent = t; $("status").hidden = !t; $("status").classList.toggle("err", !!err); }
const all = (side) => of(side).flatMap((p) => p.rows);
const allRead = () => state.photos.length > 0 && state.photos.every((p) => p.rows);
const ready = () => allRead() && SIDES.every((s) => of(s).length);
const paperMeta = (r) => [r.no ? "No." + r.no : "", r.route].filter(Boolean).join("　");
const sheetMeta = (r) => [r.id, r.no ? r.no + "行目" : ""].filter(Boolean).join("　");

const cpBtn = (text, what) => `<button class="cp" data-cp="${esc(text)}" aria-label="${what}「${esc(text)}」をコピー">📋</button>`;

function warnings(r) {
  const w = [];
  of("paper").forEach((p, i) => {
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
  renderDps();
  if (busy || !ready()) { last = null; $("result").innerHTML = ""; return; }
  const r = last = compare(all("paper"), all("sheet"), decisions());
  const w = warnings(r);
  const group = (cls, title, sub, list, meta) => `<section class="group ${cls}"><h2><span>${title}${cls === "can" && list.length ? `<button class="cp" id="copyCan" aria-label="キャンセルDP全員の名前をコピー">📋</button>` : ""}</span><b>${list.length}<small>人</small></b></h2><p class="hint">${sub}</p>${
    list.length ? `<ul>${list.map((x) => `<li><div class="who"><div class="name" data-copy>${esc(x.name)}</div>${cls === "add" ? cpBtn(x.name, "名前") : ""}${x.time ? `<div class="time">${esc(x.time)}</div>` : ""}</div>${cls === "add" && x.id ? `<div class="who"><div class="meta" data-copy>${esc(x.id)}</div>${cpBtn(x.id, "DP ID")}${x.no ? `<div class="meta">${x.no}行目</div>` : ""}</div>` : `<div class="meta" data-copy>${esc(meta(x))}</div>`}</li>`).join("")}</ul>` : ""}</section>`;
  $("result").innerHTML =
    (r.check.length ? `<section class="group chk"><h2>要確認<b>${r.check.length}<small>組</small></b></h2><p class="hint">名前が少しだけ違います。同じ人か選んでください。「同じ人」は覚えて、次からは聞きません。</p><ul>${r.check.map((c, i) =>
      `<li><div class="pair"><span>紙</span><div class="name">${esc(c.p.name)}</div><span>シート</span><div class="name">${esc(c.s.name)}</div></div>
       <div class="row"><button class="btn" data-dec="same" data-i="${i}">同じ人</button><button class="btn" data-dec="diff" data-i="${i}">別の人</button></div></li>`).join("")}</ul></section>` : "") +
    group("add", "追加DP", "スプレッドシートにいて、紙の名簿にいない", r.added, sheetMeta) +
    group("can", "キャンセルDP", "紙の名簿にいて、スプレッドシートにいない", r.canceled, paperMeta) +
    `<p class="sum">紙 ${r.paperCount}人・スプレッドシート ${r.sheetCount}人・両方にいる ${r.same}人</p>${r.joined.length ? `<p class="sum">記憶から同じ人にした組：${r.joined.map((j) => esc(`${j.p.name} ＝ ${j.s.name}`)).join("、")}</p>` : ""}
     ${w.length ? `<p class="hint">読み取りの注意<br>${w.map((t) => "・" + esc(t)).join("<br>")}</p>` : ""}
     <button class="btn" id="copy">結果をコピー</button>`;
}
async function copyText(btn, text, ok = "コピーしました", ng = "コピーできませんでした") {
  const label = btn.dataset.label ||= btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = ok; }
  catch { btn.textContent = ng; }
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
  if (ev.target.id === "copyCan") copyText(ev.target, last.canceled.map((x) => x.name).join("\n"), "✅", "❌"); // 名前だけを1行ずつ
  if (ev.target.id === "copy") {
    // 貼り付け先の様式：「●Noshow」の下にキャンセルDPの名前を1行ずつ
    copyText(ev.target, "●Noshow\n" + (last.canceled.map((x) => x.name).join("\n") || "なし"));
  }
};

// ---------- DP一覧：紙とシートで読み取った人を、1人1行で時間の早い順に
function renderDps() {
  const r = compare(all("paper"), all("sheet"), decisions());
  const cmp = ready(); // 片方しか読めていないうちは、追加・キャンセルの印を付けない
  const pair = (tag) => ({ p, s }) => ({ name: s.name, time: p.time || s.time, meta: paperMeta(p), tag });
  const mins = (t) => { const [h, m] = (t || "99:0").split(":"); return h * 60 + +m; };
  const list = [
    ...r.both.map(pair("")), ...r.check.map(pair("chk")),
    ...r.canceled.map((p) => ({ name: p.name, time: p.time, meta: paperMeta(p), tag: cmp ? "can" : "" })),
    ...r.added.map((s) => ({ name: s.name, time: s.time, meta: "", tag: cmp ? "add" : "" })),
  ].map((x, i) => ({ ...x, i })).sort((a, b) => mins(a.time) - mins(b.time) || a.i - b.i);
  const TAG = { add: "追加", can: "キャンセル", chk: "要確認" };
  $("dp-n").textContent = list.length ? `（${list.length}人）` : "";
  $("dp-empty").hidden = list.length > 0;
  $("dp-list").innerHTML = list.map((x) => `<li><span class="name" data-copy>${esc(x.name)}</span>${x.tag ? `<span class="tag ${x.tag}">${TAG[x.tag]}</span>` : ""}<span class="meta">${esc(x.meta)}</span><span class="time">${esc(x.time)}</span>${cpBtn(x.name, "名前")}</li>`).join("");
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-cp]");
  if (b) copyText(b, b.dataset.cp, "✅", "❌");
});
function showTab(t) {
  for (const k of ["check", "list"]) {
    $("pane-" + k).hidden = k !== t;
    $("tab-" + k).setAttribute("aria-selected", k === t);
  }
  scrollTo(0, 0);
}
$("tab-check").onclick = () => showTab("check");
$("tab-list").onclick = () => showTab("list");

function renderLists() {
  $("lists").hidden = !ready() || busy;
  if ($("lists").hidden) { $("list-body").innerHTML = ""; return; }
  $("list-body").innerHTML = SIDES.map((side) => of(side).map((p, i) =>
    `<h3>${LABEL[side]} ${i + 1}枚目（${p.rows.filter((r) => r.name).length}人）</h3>` + p.rows.map((r, j) => (r.name || r.edited)
      ? `<label class="ed${r.unsure ? " uns" : ""}"><span>${r.no || "-"}</span><input value="${esc(r.name)}" data-at="${side},${i},${j}" autocomplete="off"></label>` : "").join("")).join("")).join("");
}
$("list-body").onchange = (ev) => {
  const [side, i, j] = ev.target.dataset.at.split(",");
  const r = of(side)[i].rows[j];
  r.name = ev.target.value.trim(); r.unsure = false; r.edited = true;
  ev.target.closest(".ed").classList.remove("uns");
  save(); renderCounts(); renderResult(); // 入力中の一覧は作り直さない
};
function renderCounts() {
  $("n").textContent = state.photos.length ? state.photos.length + "枚" : "";
  $("thumbs").innerHTML = state.photos.map((p, i) => {
    const label = p.rows
      ? `<button class="kind ${p.side}" data-sw="${i}" aria-label="${i + 1}枚目は${LABEL[p.side]}。押すと入れ替え"${busy ? " disabled" : ""}>${p.side === "paper" ? "紙" : "シート"} ⇄</button><small>${p.rows.filter((r) => r.name).length}人</small>`
      : `<small class="${p.error ? "err" : ""}">${p.error ? "失敗" : busy ? "読取中…" : "未読取"}</small>`;
    return `<div class="thumb"><img src="${esc(p.thumb)}" alt="写真 ${i + 1}枚目"><button class="rm" data-rm="${i}" aria-label="写真 ${i + 1}枚目を外す"${busy ? " disabled" : ""}><i>×</i></button>${label}</div>`;
  }).join("");
  $("kind-hint").hidden = !of("paper").length && !of("sheet").length;
  $("add").textContent = state.photos.length ? "写真を足す" : "写真を選ぶ・撮る";
  $("add").disabled = busy;
}
function render() {
  renderCounts();
  $("go").disabled = busy || !state.photos.length;
  $("go").hidden = !busy && allRead();
  $("go").textContent = busy ? "読み取り中…" : "読み取ってくらべる";
  $("reset").hidden = busy || !state.photos.length;
  // 全部読めたのに片方しかないとき
  const lack = !busy && allRead() && SIDES.find((s) => !of(s).length);
  $("lack").hidden = !lack;
  $("lack").textContent = lack ? `${LABEL[lack]}の写真がまだありません。「写真を足す」から入れてください。` : "";
  renderResult(); renderLists();
}
$("reset").onclick = () => {
  if (!confirm("写真と結果を消して、最初からにしますか？")) return;
  state = empty();
  try { sessionStorage.removeItem(SAVE_KEY); } catch {}
  setStatus(""); render(); showTab("check");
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
