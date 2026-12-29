import { BASE } from "./recipes.js?v=2026-12-29a";

const APP_VERSION = "2026-12-29a";
const MODEL = "claude-opus-5-6";
const KEY_KEY = "gohan.apiKey", STORE = "gohan.v1";
const OTHER_KEYS = ["dietlog.apiKey", "shiftcal.apiKey", "mahjong.apiKey", "meibo.apiKey", "route.apiKey"]; // 同じサイトのほかのアプリに入れたキーも使う
const QUICK = ["卵", "豚肉", "鶏肉", "ひき肉", "鮭", "豆腐", "玉ねぎ", "ねぎ", "キャベツ", "にんじん", "じゃがいも", "もやし", "トマト", "きゅうり", "なす", "ピーマン", "ほうれん草", "大根", "しめじ", "ごはん", "スパゲッティ"];
const OPTS = {
  people: [[1, "1人"], [2, "2人"], [3, "3人"], [4, "4人"], [5, "5人"]],
  time: [[15, "15分"], [30, "30分"], [0, "気にしない"]],
  mood: ["おまかせ", "がっつり", "さっぱり", "ヘルシー"].map((x) => [x, x]),
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- 保存データ ----------
let S = { foods: [], people: 2, time: 0, mood: "おまかせ", wish: "", avoid: "", ai: [], saved: [], shop: [] };
try { S = { ...S, ...JSON.parse(localStorage.getItem(STORE) || "{}") }; } catch {}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(S)); }
  catch { alert("保存できませんでした。スマホの空き容量を確認してください。"); }
}
const readKey = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const otherKey = () => OTHER_KEYS.map(readKey).find(Boolean) || "";
const getKey = () => readKey(KEY_KEY) || otherKey();

// ---------- 食材の名前合わせ ----------
// 「ねぎ」と「玉ねぎ」のような別物を混ぜないよう、部分一致ではなく決まった言いかえだけを同じとみなす
const ALIAS = {
  卵: "たまご 玉子 鶏卵", 玉ねぎ: "たまねぎ 玉葱 タマネギ 新玉ねぎ", ねぎ: "長ねぎ 長ネギ ネギ 葱 青ねぎ 万能ねぎ 小ねぎ 白ねぎ",
  豚肉: "豚 豚こま 豚こま肉 豚こま切れ 豚こま切れ肉 豚バラ 豚バラ肉 豚バラ薄切り肉 豚ロース 豚ロース肉 豚薄切り肉 豚切り落とし 豚もも肉",
  鶏肉: "鶏 とり肉 鳥肉 鶏もも 鶏もも肉 鶏むね 鶏むね肉 鶏胸肉", 牛肉: "牛 牛こま 牛こま切れ肉 牛切り落とし 牛切り落とし肉 牛バラ肉",
  ひき肉: "挽き肉 挽肉 ミンチ 合いびき肉 合い挽き肉 合挽き肉 豚ひき肉 鶏ひき肉 牛ひき肉 豚挽き肉 鶏挽き肉",
  鮭: "さけ サケ 生鮭 塩鮭 サーモン", 豆腐: "とうふ 木綿豆腐 絹豆腐 絹ごし豆腐", にんじん: "人参 ニンジン", じゃがいも: "ジャガイモ じゃが芋 馬鈴薯 新じゃが",
  キャベツ: "きゃべつ 春キャベツ", トマト: "とまと", きゅうり: "キュウリ 胡瓜", なす: "ナス 茄子", ピーマン: "ぴーまん", ほうれん草: "ほうれんそう ホウレンソウ",
  大根: "だいこん ダイコン", しめじ: "シメジ ぶなしめじ", えのき: "エノキ えのきだけ えのき茸", もやし: "モヤシ", ごはん: "ご飯 白米 米 お米 白ごはん 温かいごはん 温かいご飯",
  スパゲッティ: "パスタ スパゲティ", ツナ缶: "ツナ", ウインナー: "ウィンナー ソーセージ", しいたけ: "椎茸 シイタケ", えび: "エビ 海老",
};
const CANON = new Map();
for (const [k, v] of Object.entries(ALIAS)) for (const a of [k, ...v.split(" ")]) CANON.set(a, k);
const clean = (s) => String(s).normalize("NFKC").replace(/\(.*?\)/g, "").replace(/\s+/g, "");
const canon = (s) => { const c = clean(s); return CANON.get(c) || c; };
const splitNames = (s) => s.split(/[、,，・\n\s]+/).map((x) => x.trim()).filter(Boolean);
const hasFood = (name) => S.foods.some((f) => canon(f) === canon(name));
function addFoods(names) {
  let n = 0;
  for (const x of names) if (x && !hasFood(x)) { S.foods.push(x.slice(0, 30)); n++; }
  return n;
}
const missing = (r) => r.ingredients.filter((i) => !i.seasoning && !hasFood(i.name));
const avoided = (r) => splitNames(S.avoid).some((a) => r.ingredients.some((i) => canon(i.name) === canon(a) || clean(i.name).includes(clean(a))));

// ---------- 分量 ----------
const FRAC = [[0, ""], [0.25, "1/4"], [1 / 3, "1/3"], [0.5, "1/2"], [2 / 3, "2/3"], [0.75, "3/4"], [1, ""]];
function amountText(i, k) {
  const v = i.amount * k, u = i.unit || "";
  if (!(v > 0)) return u || "適量";
  let t;
  if (/^(g|ml|cc|mL|グラム)$/i.test(u)) t = String(v >= 50 ? Math.round(v / 5) * 5 : Math.max(1, Math.round(v)));
  else {
    let w = Math.floor(v), f = FRAC.reduce((a, b) => (Math.abs(b[0] - (v - w)) < Math.abs(a[0] - (v - w)) ? b : a));
    if (f[0] === 1) { w++; f = FRAC[0]; }
    if (!w && !f[1]) f = FRAC[1];
    t = w && f[1] ? `${w}と${f[1]}` : f[1] || String(w);
  }
  return /^(大さじ|小さじ|カップ)$/.test(u) ? u + t : t + u;
}

// ---------- 画面の切り替え ----------
let tab = "make", cur = null, scrollY0 = 0, people = 2, doneSteps = new Set(), wake = null;
function show(v) {
  for (const x of ["make", "saved", "shop", "set", "recipe"]) $("v-" + x).hidden = x !== v;
  document.querySelectorAll("#tabs button").forEach((b) => (b.dataset.v === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
}
function render() {
  $("shopN").hidden = !S.shop.some((x) => !x.done);
  $("shopN").textContent = S.shop.filter((x) => !x.done).length;
  if (cur) return renderRecipe();
  ({ make: renderMake, saved: renderSaved, shop: renderShop, set: renderSet })[tab]();
}
$("tabs").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (cur) { tab = b.dataset.v; scrollY0 = 0; history.back(); return; }
  tab = b.dataset.v; show(tab); render(); scrollTo(0, 0);
};
function openRecipe(r) {
  cur = r; people = S.people; doneSteps = new Set(); scrollY0 = window.scrollY;
  history.pushState({ recipe: 1 }, "");
  show("recipe"); render(); scrollTo(0, 0); keepAwake();
}
addEventListener("popstate", () => {
  if (!cur) return;
  cur = null; wake?.release().catch(() => {}); wake = null;
  show(tab); render(); scrollTo(0, scrollY0);
});
// レシピを見ている間は画面を暗くしない（対応していないスマホでは何もしない）
async function keepAwake() {
  try {
    const w = await navigator.wakeLock?.request("screen");
    if (cur) wake = w; else w?.release();
  } catch {}
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && cur) keepAwake(); });

// ---------- つくる ----------
function itemHtml(r) {
  const m = missing(r).map((i) => i.name);
  const st = !S.foods.length ? "" : m.length ? `足りない：${esc(m.join("、"))}` : `<span class="ok">いまある食材で作れる</span>`;
  return `<button class="item" data-id="${esc(r.id)}"><b>${esc(r.name)}</b><small>${r.minutes}分・1人分 ${Math.round(r.kcal)}kcal</small>${st ? `<small>${st}</small>` : ""}</button>`;
}
const allRecipes = () => [...S.ai, ...S.saved, ...BASE];
for (const id of ["aiList", "baseList", "savedList"]) $(id).onclick = (e) => {
  const b = e.target.closest("[data-id]"), r = b && allRecipes().find((x) => x.id === b.dataset.id);
  if (r) openRecipe(r);
};
function renderMake() {
  $("foods").innerHTML = S.foods.map((f, i) => `<button class="chip" data-i="${i}" aria-label="${esc(f)}を外す">${esc(f)}<span>×</span></button>`).join("") || `<span class="hint">下のボタンか入力欄から、冷蔵庫にあるものを入れてください。</span>`;
  $("clearFoods").hidden = !S.foods.length;
  $("quick").innerHTML = QUICK.filter((q) => !hasFood(q)).map((q) => `<button class="chip" data-q="${q}">＋${q}</button>`).join("");
  for (const k in OPTS) $("o-" + k).innerHTML = OPTS[k].map(([v, l], i) => `<button data-i="${i}" aria-pressed="${S[k] === v}">${l}</button>`).join("");
  $("wish").value = S.wish;
  $("aiBox").hidden = !S.ai.length;
  $("aiList").innerHTML = S.ai.map(itemHtml).join("");
  const list = BASE.filter((r) => (!S.time || r.minutes <= S.time) && (S.mood === "おまかせ" || r.mood === S.mood) && !avoided(r))
    .map((r) => { const total = r.ingredients.filter((i) => !i.seasoning).length; return { r, miss: missing(r).length, hit: total - missing(r).length }; });
  if (S.foods.length) list.sort((a, b) => (b.hit > 0) - (a.hit > 0) || a.miss - b.miss || b.hit - a.hit);
  $("baseHint").textContent = S.foods.length ? "足りない食材が少ない順です。調味料は数えていません。" : "食材を入れると、作れるものから順に並びます。";
  $("baseList").innerHTML = list.map((x) => itemHtml(x.r)).join("") || `<p class="empty">この条件に合う定番レシピはありません。時間か気分を変えてみてください。</p>`;
}
$("foods").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) { S.foods.splice(+b.dataset.i, 1); save(); render(); } };
$("quick").onclick = (e) => { const b = e.target.closest("[data-q]"); if (b) { addFoods([b.dataset.q]); save(); render(); } };
$("clearFoods").onclick = () => { if (confirm("いまある食材を全部消しますか？")) { S.foods = []; save(); render(); } };
$("foodForm").onsubmit = (e) => { e.preventDefault(); addFoods(splitNames($("foodInput").value)); $("foodInput").value = ""; save(); render(); };
for (const k in OPTS) $("o-" + k).onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) { S[k] = OPTS[k][+b.dataset.i][0]; save(); render(); } };
$("wish").oninput = () => { S.wish = $("wish").value; save(); };

// ---------- Claude API ----------
const obj = (properties) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
const str = { type: "string" }, numb = { type: "number" }, arr = (items) => ({ type: "array", items });
const RECIPE_SCHEMA = obj({ recipes: arr(obj({
  name: str, point: str, minutes: numb, kcal: numb, p: numb, f: numb, c: numb,
  ingredients: arr(obj({ name: str, amount: numb, unit: str, seasoning: { type: "boolean" } })), steps: arr(str),
})) });
const FOOD_SCHEMA = obj({ foods: arr(str) });

async function ask(schema, content, effort) {
  const apiKey = getKey();
  if (!apiKey) throw new Error("Claude の APIキーが必要です。「設定」で入れてください。下の定番レシピはキーなしで使えます。");
  let Anthropic;
  try { ({ default: Anthropic } = await import("../vendor/anthropic-sdk-1.3.0.js")); }
  catch { throw new Error("通信できませんでした。電波の状態を確認してください。"); }
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  let res;
  try {
    res = await client.beta.messages.create({
      model: MODEL, max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort, format: { type: "json_schema", schema } },
      messages: [{ role: "user", content }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("APIキーが正しくないようです。「設定」で確認してください。");
    if (e instanceof Anthropic.RateLimitError) throw new Error("混み合っています。少し待ってからもう一度試してください。");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("通信できませんでした。電波の状態を確認してください。");
    if (e instanceof Anthropic.APIError && e.status === 400 && /credit|balance/i.test(e.message)) throw new Error("APIのクレジット残高が足りないようです。");
    if (e instanceof Anthropic.APIError) throw new Error(`AIの呼び出しに失敗しました（${e.status ?? ""}）：${e.message}`);
    throw e;
  }
  if (res.stop_reason === "refusal") throw new Error("AIが答えられませんでした。リクエストの書き方を変えてみてください。");
  if (res.stop_reason !== "end_turn") throw new Error("AIの答えをうまく受け取れませんでした。もう一度試してください。");
  try { return JSON.parse(res.content.filter((b) => b.type === "text").map((b) => b.text).join("")); }
  catch { throw new Error("AIの答えをうまく受け取れませんでした。もう一度試してください。"); }
}
function msg(id, t, err) { const m = $(id); m.hidden = !t; m.textContent = t; m.classList.toggle("err", !!err); }

const recipePrompt = () => `日本の家庭で作るごはんのレシピを、違う種類で3つ考えてください。

いまある食材: ${S.foods.join("、") || "（指定なし。スーパーで手に入る普通の食材で）"}
人数: ${S.people}人分
調理時間: ${S.time ? `${S.time}分以内` : "指定なし"}
気分: ${S.mood}
リクエスト: ${S.wish || "なし"}
使いたくない食材: ${S.avoid || "なし"}

- いまある食材をなるべく使い、買い足しは少なくします。全部を使い切る必要はありません。
- 使いたくない食材は、それを原料に含む調味料や加工品も含めて使いません。
- 料理に慣れていない人でも作れるように、手順には火加減と時間を書きます。肉・魚・卵は中まで火が通ったかの確かめ方も書きます。手順の文に番号は付けません。
- ingredients は${S.people}人分の量です。amount は数値、unit は単位（g、ml、個、本、大さじ、小さじ など）。「少々」「適量」のときは amount を 0 にして unit にその言葉を入れます。いまある食材を使うときは、name を上の書き方とまったく同じにします。
- seasoning は、調味料・油・水・だしなら true、それ以外は false です。
- kcal・p（たんぱく質g）・f（脂質g）・c（炭水化物g）は1人分の推定値です。
- point は、このレシピをすすめる理由かコツを一言で書きます。`;

let busy = false;
$("think").onclick = async () => {
  if (busy) return;
  busy = true; $("think").disabled = true;
  msg("aiMsg", "考えています…（30秒〜1分ほどかかることがあります）");
  try {
    const n = S.people, d = await ask(RECIPE_SCHEMA, recipePrompt(), "low");
    const list = d.recipes.filter((r) => r.name && r.ingredients.length && r.steps.length);
    if (!list.length) throw new Error("レシピを受け取れませんでした。もう一度試してください。");
    S.ai = list.map((r) => ({ ...r, id: uid(), servings: n, minutes: Math.round(r.minutes) }));
    save(); msg("aiMsg", ""); render();
    if (!cur && tab === "make") $("aiBox").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) { msg("aiMsg", e.message, true); }
  finally { busy = false; $("think").disabled = false; }
};

// 写真から食材を入れる（写真は保存しない）
async function toJpeg(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    try { await img.decode(); } catch { throw new Error("画像を読み込めませんでした。別の写真で試してください。"); }
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement("canvas");
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally { URL.revokeObjectURL(url); }
}
$("photoBtn").onclick = () => (getKey() ? $("photo").click() : msg("photoMsg", "写真の読み取りには Claude の APIキーが必要です。「設定」で入れてください。", true));
$("photo").onchange = async () => {
  const f = $("photo").files[0]; $("photo").value = "";
  if (!f) return;
  $("photoBtn").disabled = true; msg("photoMsg", "写真を見ています…");
  try {
    const data = await toJpeg(f);
    const d = await ask(FOOD_SCHEMA, [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data } },
      { type: "text", text: "この写真に写っている、料理に使える食材を挙げてください。「玉ねぎ」「豚肉」のような短い一般的な日本語の名前で、同じものは1回だけにします。調味料・飲み物・お菓子と、何かはっきり分からないものは入れません。" },
    ], "low");
    const n = addFoods(d.foods.map((x) => x.trim()));
    save(); render();
    msg("photoMsg", d.foods.length ? `${n}個の食材を入れました。${n < d.foods.length ? "すでにあるものは飛ばしました。" : ""}違うものは押すと外せます。` : "食材を見つけられませんでした。明るいところで近くから撮ってみてください。", !d.foods.length);
  } catch (e) { msg("photoMsg", e.message, true); }
  finally { $("photoBtn").disabled = false; }
};

// ---------- レシピ ----------
const inShop = (name) => S.shop.some((x) => !x.done && canon(x.name) === canon(name));
const buyItem = (i) => ({ id: uid(), name: i.name, qty: amountText(i, people / cur.servings), seasoning: i.seasoning, done: false });
function renderRecipe() {
  const r = cur, k = people / r.servings, isSaved = S.saved.some((x) => x.id === r.id);
  const need = missing(r).filter((i) => !inShop(i.name));
  const used = S.foods.filter((f) => r.ingredients.some((i) => canon(i.name) === canon(f)));
  $("v-recipe").innerHTML = `
    <button class="back" data-a="back">‹ もどる</button>
    <h1>${esc(r.name)}</h1>
    <p class="meta">${r.minutes}分・1人分の目安 ${Math.round(r.kcal)}kcal<br>たんぱく質 ${Math.round(r.p)}g・脂質 ${Math.round(r.f)}g・炭水化物 ${Math.round(r.c)}g</p>
    ${r.point ? `<p>${esc(r.point)}</p>` : ""}
    <button class="btn wide" data-a="save" style="margin:0 0 24px">${isSaved ? "保存をやめる" : "このレシピを保存する"}</button>
    <section>
      <div class="head"><h2>材料</h2><div class="count"><button data-a="less" aria-label="人数を減らす" ${people <= 1 ? "disabled" : ""}>−</button><b>${people}人分</b><button data-a="more" aria-label="人数を増やす" ${people >= 10 ? "disabled" : ""}>＋</button></div></div>
      <ul class="ing" style="margin-top:8px">${r.ingredients.map((i, n) => `<li><span class="n">${esc(i.name)}${!i.seasoning && hasFood(i.name) ? "<em>ある</em>" : ""}</span><span class="q">${esc(amountText(i, k))}</span><button class="buy" data-buy="${n}" aria-pressed="${inShop(i.name)}" aria-label="${esc(i.name)}を買い物リストに">${inShop(i.name) ? "入れた" : "買う"}</button></li>`).join("")}</ul>
      ${need.length ? `<button class="btn wide" data-a="buyall">足りない${need.length}つを買い物リストに入れる</button>` : ""}
      ${people !== r.servings ? `<p class="hint">元は${r.servings}人分です。量を変えたときは、火の通りを見て時間を加減してください。</p>` : ""}
    </section>
    <section><h2>作り方</h2><p class="hint">終わった手順は押すと線が付きます。</p>${r.steps.map((s, n) => `<button class="step" data-step="${n}" aria-pressed="${doneSteps.has(n)}"><i>${n + 1}</i><span>${esc(s)}</span></button>`).join("")}</section>
    ${used.length ? `<section><h2>使い切った食材</h2><p class="hint">押すと「いまある食材」から消えます。</p><div class="chips">${used.map((f) => `<button class="chip" data-used="${esc(f)}">${esc(f)}<span>×</span></button>`).join("")}</div></section>` : ""}`;
}
$("v-recipe").onclick = (e) => {
  const b = e.target.closest("button"); if (!b || !cur) return;
  const d = b.dataset;
  if (d.a === "back") return history.back();
  if (d.a === "save") {
    const i = S.saved.findIndex((x) => x.id === cur.id);
    i >= 0 ? S.saved.splice(i, 1) : S.saved.unshift(cur);
  }
  if (d.a === "less") people--;
  if (d.a === "more") people++;
  if (d.a === "buyall") for (const i of missing(cur)) if (!inShop(i.name)) S.shop.push(buyItem(i));
  if (d.buy) {
    const i = cur.ingredients[+d.buy];
    if (inShop(i.name)) S.shop = S.shop.filter((x) => x.done || canon(x.name) !== canon(i.name));
    else S.shop.push(buyItem(i));
  }
  if (d.step) doneSteps.has(+d.step) ? doneSteps.delete(+d.step) : doneSteps.add(+d.step);
  if (d.used) S.foods = S.foods.filter((f) => f !== d.used);
  save(); render();
};

// ---------- 保存・買い物・設定 ----------
function renderSaved() {
  $("savedList").innerHTML = S.saved.map(itemHtml).join("") || `<p class="empty">まだありません。レシピを開いて「このレシピを保存する」を押すと、ここに並びます。</p>`;
}
function renderShop() {
  $("shopList").innerHTML = S.shop.map((x) => `<div class="shop ${x.done ? "done" : ""}"><label><input type="checkbox" data-id="${esc(x.id)}" ${x.done ? "checked" : ""}><span>${esc(x.name)} ${esc(x.qty)}</span></label><button class="link" data-del="${esc(x.id)}" aria-label="${esc(x.name)}を消す">消す</button></div>`).join("") || `<p class="empty">買うものはありません。レシピの「買う」からも入れられます。</p>`;
  $("shopDone").hidden = !S.shop.some((x) => x.done);
}
$("shopList").onchange = (e) => { const x = S.shop.find((y) => y.id === e.target.dataset.id); if (x) { x.done = e.target.checked; save(); render(); } };
$("shopList").onclick = (e) => { const b = e.target.closest("[data-del]"); if (b) { S.shop = S.shop.filter((x) => x.id !== b.dataset.del); save(); render(); } };
$("shopForm").onsubmit = (e) => {
  e.preventDefault();
  for (const n of splitNames($("shopInput").value)) if (!inShop(n)) S.shop.push({ id: uid(), name: n.slice(0, 30), qty: "", seasoning: false, done: false });
  $("shopInput").value = ""; save(); render();
};
// 調味料は食材に入れず、リストから消すだけ
$("shopDone").onclick = () => { addFoods(S.shop.filter((x) => x.done && !x.seasoning).map((x) => x.name)); S.shop = S.shop.filter((x) => !x.done); save(); render(); };

function renderSet() {
  const own = readKey(KEY_KEY);
  $("avoid").value = S.avoid;
  $("keyStatus").textContent = own ? `設定済み（最後の4文字：${own.slice(-4)}）` : otherKey() ? "ほかのアプリに入れたキーを使います" : "未設定";
  $("delKey").hidden = !own;
}
$("avoid").oninput = () => { S.avoid = $("avoid").value; save(); };
$("saveKey").onclick = () => {
  const v = $("apiKey").value.trim();
  if (!v.startsWith("sk-ant-")) return msg("keyMsg", "「sk-ant-」で始まるキーを貼り付けてください。", true);
  try { localStorage.setItem(KEY_KEY, v); } catch { return msg("keyMsg", "保存できませんでした。", true); }
  $("apiKey").value = ""; msg("keyMsg", "保存しました。"); msg("aiMsg", ""); msg("photoMsg", ""); render();
};
$("delKey").onclick = () => { if (confirm("APIキーを消しますか？")) { localStorage.removeItem(KEY_KEY); msg("keyMsg", "消しました。"); render(); } };

$("ver").textContent = APP_VERSION;
if (history.state?.recipe) history.replaceState(null, "");
show(tab); render();

// 古いページが残っていたら読み込み直す
(async () => {
  try {
    const r = await fetch("version.txt?t=" + Date.now(), { cache: "no-store" }), v = (await r.text()).trim();
    if (r.ok && v && v !== APP_VERSION && !sessionStorage.getItem("gohan.reloaded." + v)) {
      sessionStorage.setItem("gohan.reloaded." + v, "1");
      location.replace(location.pathname + "?v=" + Date.now());
    }
  } catch {}
})();
