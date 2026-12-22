// モデル比較ページ（アプリ本体とは別。アプリの設定・記録は変更しない）
// 同じ写真・同じ指示を2つのモデルに送り、結果・時間・料金を並べる
import Anthropic from "./vendor/anthropic-sdk-1.3.0.js";

const MODELS = [
  { id: "claude-opus-5-5", label: "Opus 5.5（前のモデル）" },
  { id: "claude-sonnet-5-6", label: "Sonnet 5.6（今のモデル）" },
];
// 100万トークンあたりの料金（ドル）。フォールバックで別モデルが答えたとき用に候補も入れておく
const PRICE = {
  "claude-opus-5-5": [4, 20], "claude-opus-5-6": [4, 20], "claude-opus-5": [5, 25], "claude-opus-4-8": [5, 25],
  "claude-sonnet-5-6": [2, 10], "claude-sonnet-5-5": [2, 10], "claude-sonnet-5": [2, 10],
};
const YEN = 150; // 円の目安（1ドル=150円で計算）

// ↓ ここから app.js と同じ指示・形式・画像の縮小（比較を公平にするため、そのまま写している）
const SYSTEM_PROMPT = `あなたは日本の食事の栄養計算アシスタントです。ユーザーが入力した「食べたもの」の、エネルギー(kcal)・たんぱく質(P, g)・脂質(F, g)・炭水化物(C, g)を推定します。

ルール:
- 入力に複数の料理が含まれていれば、料理ごとに分けて items に入れてください（例:「牛丼並と味噌汁」→2件）。1品なら1件です。
- 値はその料理の「1人前」あたりで出してください。「大盛」「半分」などサイズの指定があれば、そのサイズを1人前として反映します。
- チェーン店（すき家、吉野家、松屋、マクドナルド、コンビニ各社など）の商品は、その店が公式に公開している栄養成分の値をできるだけ使ってください。わからない場合は一般的な値で推定し、note にその旨を書きます。
- 一般的な料理や食品は、日本食品標準成分表や一般的な分量をもとに推定してください。
- name は、記録に残す短い料理名にしてください（例:「すき家 牛丼 並盛」）。
- confidence は、公式値をもとにしたなら "high"、一般的な推定なら "medium"、量や中身が曖昧なら "low" にします。
- note は日本語で1〜2文。前提にした量や、公式値かどうかを書きます。`;

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          kcal: { type: "number" },
          protein_g: { type: "number" },
          fat_g: { type: "number" },
          carbs_g: { type: "number" },
        },
        required: ["name", "kcal", "protein_g", "fat_g", "carbs_g"],
        additionalProperties: false,
      },
    },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    note: { type: "string" },
  },
  required: ["items", "confidence", "note"],
  additionalProperties: false,
};

const PHOTO_PROMPT = `写真に写っている食事の栄養を推定してください。

- 写真が複数あるときは、すべて同じ1回の食事です。全部の写真に写っている料理・食品を見分けて、品ごとに items に入れてください。
- 同じ料理が別の写真や別の角度で写っていても、1品として数え、二重に数えないでください。
- 写真から見える量（器の大きさ、ご飯の盛り、枚数・個数など）をもとに、写っている量そのものを1人前として値を出します。
- 栄養成分表示（ラベル・パッケージ裏面の「熱量」「たんぱく質」「脂質」「炭水化物」など）が読み取れる場合は、推定せずにその数値をそのまま使い、confidence を "high" にしてください。「1包装当り」「100g当り」など、表示の単位にも注意します。name は商品名にします。
- チェーン店の商品やパッケージ（コンビニ商品など）だと判断できる場合は、その公式の栄養成分を使い、name に店名・商品名を入れてください。
- 写真だけでは量や中身が確実にわからないので、confidence は確信がない限り "medium" か "low" にしてください。
- note には、何と判断したか・前提にした量を短く書いてください。`;

// 写真を長辺1024pxのJPEGに縮小してbase64にする（通信量と料金を抑えるため）
// iPhoneのSafariでも確実に動くよう、<img> で読み込んでから canvas に描く
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("画像を読み込めませんでした")); };
    img.src = url;
  });
}
async function photoToJpeg(file, maxSide = 1024) {
  const img = await loadImage(file);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (!iw || !ih) throw new Error("画像のサイズを読み取れませんでした");
  const scale = Math.min(1, maxSide / Math.max(iw, ih));
  const w = Math.round(iw * scale), h = Math.round(ih * scale);
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  cv.getContext("2d").drawImage(img, 0, 0, w, h);
  const dataUrl = cv.toDataURL("image/jpeg", 0.85);
  if (!dataUrl.startsWith("data:image/jpeg")) throw new Error("画像の変換に失敗しました");
  return { dataUrl, base64: dataUrl.split(",")[1] };
}
// ↑ ここまで app.js と同じ

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const r1 = (n) => Math.round(n * 10) / 10;
const num = (v) => { const n = parseFloat(String(v).replace(/,/g, "")); return Number.isFinite(n) ? n : null; };

function getKey() { try { return localStorage.getItem("dietlog.apiKey") || ""; } catch { return ""; } }

let photos = []; // {dataUrl, base64}
const runs = []; // 比較した結果（このページを開いている間だけ）

function renderPhotos() {
  $("thumbs").innerHTML = photos.map((p, i) => `<div class="th"><img src="${p.dataUrl}" alt="写真${i + 1}"><button type="button" data-rm="${i}" aria-label="写真${i + 1}を外す">×</button></div>`).join("");
  $("photoCount").textContent = photos.length ? `${photos.length}枚` : "";
}

async function callModel(model, text) {
  const client = new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });
  const t0 = performance.now();
  const out = { model, ms: 0 };
  try {
    const res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
      system: SYSTEM_PROMPT,
      messages: [{
        role: "user",
        content: photos.length
          ? [
              ...photos.flatMap((ph, i) => [
                { type: "text", text: `写真${i + 1}` },
                { type: "image", source: { type: "base64", media_type: "image/jpeg", data: ph.base64 } },
              ]),
              { type: "text", text: PHOTO_PROMPT + (text ? `\n\n本人からの補足: ${text}` : "") },
            ]
          : `食べたもの: ${text}`,
      }],
    });
    out.ms = performance.now() - t0;
    out.served = res.model;
    out.stop = res.stop_reason;
    out.usage = res.usage;
    const pr = PRICE[res.model] || PRICE[model];
    out.usd = (res.usage.input_tokens * pr[0] + res.usage.output_tokens * pr[1]) / 1e6;
    if (res.stop_reason === "refusal") { out.error = "AIが回答を断りました（refusal）"; return out; }
    if (res.stop_reason === "schema_enforcement_failed") { out.error = "回答が指定の形に収まりませんでした（schema_enforcement_failed）"; return out; }
    if (res.stop_reason === "max_tokens") { out.error = "回答が途中で切れました（max_tokens）"; return out; }
    const tb = res.content.find((b) => b.type === "text");
    if (!tb) { out.error = "回答に文章がありませんでした"; return out; }
    try { out.data = JSON.parse(tb.text); } catch { out.error = "回答のJSONを読めませんでした"; }
  } catch (e) {
    out.ms = performance.now() - t0;
    out.error = e instanceof Anthropic.APIError ? `APIエラー（${e.status ?? ""}）：${e.message}` : (e.message || String(e));
  }
  return out;
}

function totals(data) {
  const t = { kcal: 0, p: 0, f: 0, c: 0 };
  for (const it of data?.items || []) { t.kcal += it.kcal || 0; t.p += it.protein_g || 0; t.f += it.fat_g || 0; t.c += it.carbs_g || 0; }
  return t;
}
// 正解との差（%）。正解が0のときはgで表示
function diff(v, ans, unit) {
  if (ans == null) return "";
  if (ans === 0) return `<small class="df">${v === 0 ? "±0" : (v > 0 ? "+" : "") + r1(v) + unit}</small>`;
  const pct = ((v - ans) / ans) * 100;
  const cls = Math.abs(pct) <= 5 ? "ok" : Math.abs(pct) <= 15 ? "mid" : "bad";
  return `<small class="df ${cls}">${pct >= 0 ? "+" : ""}${Math.round(pct)}%</small>`;
}

function answer() {
  const a = { kcal: num($("aKcal").value), p: num($("aP").value), f: num($("aF").value), c: num($("aC").value) };
  return Object.values(a).some((v) => v != null) ? a : null;
}

function resultCard(o, ans) {
  const m = MODELS.find((x) => x.id === o.model);
  const fb = o.served && o.served !== o.model ? `<p class="warn">※ フォールバックで ${esc(o.served)} が回答</p>` : "";
  const head = `<h3>${esc(m.label)}</h3><p class="meta">${(o.ms / 1000).toFixed(1)} 秒${o.usd != null ? `・約 ${o.usd.toFixed(4)} ドル（約${(o.usd * YEN).toFixed(1)}円）` : ""}${o.usage ? `<br>入力 ${o.usage.input_tokens.toLocaleString()} / 出力 ${o.usage.output_tokens.toLocaleString()} トークン` : ""}</p>${fb}`;
  if (o.error) return `<div class="res">${head}<p class="err">${esc(o.error)}</p></div>`;
  const t = totals(o.data);
  return `<div class="res">${head}
    <table class="items"><thead><tr><th>品名</th><th>kcal</th><th>P</th><th>F</th><th>C</th></tr></thead><tbody>
    ${o.data.items.map((it) => `<tr><td>${esc(it.name)}</td><td>${Math.round(it.kcal)}</td><td>${r1(it.protein_g)}</td><td>${r1(it.fat_g)}</td><td>${r1(it.carbs_g)}</td></tr>`).join("")}
    <tr class="sum"><td>合計（${o.data.items.length}品）</td><td>${Math.round(t.kcal)}${diff(t.kcal, ans?.kcal, "kcal")}</td><td>${r1(t.p)}${diff(t.p, ans?.p, "g")}</td><td>${r1(t.f)}${diff(t.f, ans?.f, "g")}</td><td>${r1(t.c)}${diff(t.c, ans?.c, "g")}</td></tr>
    </tbody></table>
    <p class="note">確からしさ：${esc({ high: "公式値・表示どおり", medium: "一般的な推定", low: "大まかな推定" }[o.data.confidence] || o.data.confidence)}<br>${esc(o.data.note)}</p></div>`;
}

// これまでの比較の平均
function renderSummary() {
  if (!runs.length) { $("summary").innerHTML = ""; return; }
  const rows = MODELS.map((m) => {
    const rs = runs.map((r) => r.results.find((x) => x.model === m.id));
    const okRs = rs.filter((o) => !o.error);
    const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
    const sec = avg(rs.map((o) => o.ms / 1000));
    const usd = avg(rs.filter((o) => o.usd != null).map((o) => o.usd));
    // 正解を入れた回だけ、kcalの誤差（絶対値の平均）
    const errs = runs.map((r, i) => (r.ans?.kcal ? rs[i] : null) && !rs[i].error ? Math.abs((totals(rs[i].data).kcal - r.ans.kcal) / r.ans.kcal) * 100 : null).filter((v) => v != null);
    const e = avg(errs);
    return `<tr><td>${esc(m.label)}</td><td>${e == null ? "—" : `${e.toFixed(1)}%<small>（${errs.length}回）</small>`}</td><td>${sec == null ? "—" : sec.toFixed(1) + "秒"}</td><td>${usd == null ? "—" : `${usd.toFixed(4)}ドル<br><small>約${(usd * YEN).toFixed(1)}円</small>`}</td><td>${rs.length - okRs.length}</td></tr>`;
  }).join("");
  $("summary").innerHTML = `<div class="card"><h2>まとめ（${runs.length}回の平均）</h2>
    <table class="sumtable"><thead><tr><th>モデル</th><th>kcalの誤差</th><th>時間</th><th>料金/回</th><th>失敗</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="hint">誤差は「正解」にkcalを入れた回だけで計算します。円は1ドル=${YEN}円の目安です。このまとめはページを閉じると消えます。</p></div>`;
}

async function run() {
  if (!getKey()) { alert("APIキーが見つかりません。「‹ 戻る」で食事ログに戻り、「設定」でAPIキーを保存してから、もう一度このページを開いてください。"); return; }
  const text = $("note").value.trim();
  if (!photos.length && !text) { alert("写真を選ぶか、食べたものを入力してください。"); return; }
  const ans = answer();
  const btn = $("runBtn");
  btn.disabled = true; btn.textContent = "比較中…（2つ同時に計算しています）";
  $("results").insertAdjacentHTML("afterbegin", `<div class="card" id="pending"><p>計算中…</p></div>`);
  try {
    const results = await Promise.all(MODELS.map((m) => callModel(m.id, text)));
    runs.push({ results, ans });
    const n = runs.length;
    $("pending").outerHTML = `<div class="card run"><h2>${n}回目${photos.length ? `（写真${photos.length}枚）` : ""}</h2>
      ${photos.length ? `<div class="mini">${photos.map((p) => `<img src="${p.dataUrl}" alt="">`).join("")}</div>` : ""}
      ${text ? `<p class="hint">補足・入力：${esc(text)}</p>` : ""}
      ${ans ? `<p class="hint">正解：${["kcal", "p", "f", "c"].map((k) => `${{ kcal: "kcal", p: "P", f: "F", c: "C" }[k]} ${ans[k] ?? "—"}`).join(" / ")}</p>` : ""}
      <div class="pair">${results.map((o) => resultCard(o, ans)).join("")}</div></div>`;
    renderSummary();
  } catch (e) {
    $("pending")?.remove();
    alert(e.message || String(e));
  } finally {
    btn.disabled = false; btn.textContent = "2つのモデルで比較する";
  }
}

$("photoInput").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  for (const f of files) {
    if (photos.length >= 6) { alert("写真は6枚までです（アプリと同じ）。"); break; }
    try { photos.push(await photoToJpeg(f)); } catch (err) { alert(err.message); }
  }
  renderPhotos();
});
$("thumbs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-rm]");
  if (!b) return;
  photos.splice(+b.dataset.rm, 1);
  renderPhotos();
});
$("clearPhotos").addEventListener("click", () => { photos = []; renderPhotos(); });
$("runBtn").addEventListener("click", run);
$("keyState").textContent = getKey() ? "APIキー：保存済み（食事ログの設定のキーを使います）" : "APIキー：未設定（「‹ 戻る」で食事ログに戻り、「設定」で保存してください）";
