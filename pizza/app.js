import { R, M, planCut, split, judge, targets, orders, layout, TOPS } from "./logic.js?v=2026-12-29a";
import { TAU, INK, mk, rr, el, topping, pizza, cutPizza, pieceImage, CLOTHS, CUTTERS, cloth, board, cutter, GUESTS, guest } from "./art.js?v=2026-12-29a";
import { unlock, setMute, rolling, sfx } from "./sound.js?v=2026-12-29a";
const APP_VERSION = "2026-12-29a", STORE = "pizza.v1", W = 390, RES = 2.5, FONT = '"Hiragino Maru Gothic ProN","Noto Sans JP",sans-serif';
const $ = (id) => document.getElementById(id);
let S = { coins: 0, day: 1, stars: {}, own: ["mint", "red"], cloth: "mint", cutter: "red", mute: false };
try { S = { ...S, ...JSON.parse(localStorage.getItem(STORE) || "{}") }; } catch {}
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch {} };
const starText = (n) => "★".repeat(n) + "☆".repeat(3 - n);

let page = "menu", G = null, H = 520, dpr = 2, scale = 1, T = 0, last = 0;
const cv = $("c"), g = cv.getContext("2d"), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (t) => 1 - (1 - clamp(t, 0, 1)) ** 3;

// ---------- ページ ----------
function go(p) {
  page = p; for (const x of ["menu", "shop", "end"]) $(x).hidden = x !== p;
  $("c").hidden = $("foot").hidden = p !== "game"; $("back").hidden = p === "menu" || p === "end"; $("back").textContent = p === "shop" ? "もどる" : "やめる";
  $("title").textContent = p === "shop" ? "もようがえ" : p === "game" ? `${G.day}日目` : ""; rolling(0); coins();
  if (p === "menu") menu(); if (p === "shop") shop(); if (p === "game") resize();
}
const coins = () => { $("coins").textContent = `${S.coins.toLocaleString()}円`; };
function menu() {
  $("start").textContent = S.day === 1 ? "お店をあける" : `${S.day}日目をはじめる`;
  $("days").innerHTML = "";
  for (let d = Math.max(1, S.day - 10); d < S.day; d++) { const b = document.createElement("button"); b.innerHTML = `${d}日目<br><small>${starText(S.stars[d] || 0)}</small>`; b.setAttribute("aria-label", `${d}日目をもう一度 星${S.stars[d] || 0}`); b.onclick = () => { sfx.tap(); startDay(d); }; $("days").append(b); }
  const h = $("hero"); h.width = 1050; h.height = 810; const x = h.getContext("2d"); x.scale(3, 3); cloth(x, S.cloth, 0, 0, 350, 270, 39);
  const cuts = [0.3, 0.3 + TAU / 6, 0.3 + TAU / 3].map((a) => ({ x1: Math.cos(a) * 250, y1: Math.sin(a) * 250, x2: -Math.cos(a) * 250, y2: -Math.sin(a) * 250 })), res = split(cuts), im = cutPizza(HERO, cuts, RES);
  x.save(); x.translate(158, 140); x.scale(0.74, 0.74); board(x, 0, 0, 172); for (const p of res.pieces) { const d = Math.hypot(p.x, p.y), k = p.x > 0 && p.y < 0 && p.x > 60 ? 34 : 4; x.drawImage(pieceImage(im, res.lab, p.id), p.x / d * k - M, p.y / d * k - M, M * 2, M * 2); } x.restore();
  cutter(x, 292, 196, 0.5, 0, S.cutter, 1);
}
const HERO = pizza({ phi: 0, tops: [...Array(6)].flatMap((_, i) => { const a = 0.3 + TAU / 12 + i * TAU / 6; return [{ k: "salami", x: Math.cos(a) * 92, y: Math.sin(a) * 92, rot: i }, { k: i % 2 ? "olive" : "mushroom", x: Math.cos(a) * 48, y: Math.sin(a) * 48, rot: i * 2 }]; }) }, false, RES);
function shop() {
  coins();
  for (const [id, set, key] of [["cutters", CUTTERS, "cutter"], ["cloths", CLOTHS, "cloth"]]) {
    $(id).innerHTML = "";
    for (const k in set) {
      const own = S.own.includes(k), b = document.createElement("button"), [c, x] = mk(150, 100); b.className = "item"; b.setAttribute("aria-pressed", S[key] === k); b.disabled = !own && S.coins < set[k][3];
      cloth(x, key === "cloth" ? k : S.cloth, 0, 0, 150, 100, 25); if (key === "cutter") cutter(x, 48, 68, 1.05, 0, k, 0.72);
      b.append(c, set[k][0]); const s = document.createElement("small"); s.textContent = S[key] === k ? "つかっているよ" : own ? "もっているよ" : `${set[k][3]}円`; b.append(s);
      b.onclick = () => { if (!own) { S.coins -= set[k][3]; S.own.push(k); sfx.coin(); } else sfx.tap(); S[key] = k; save(); shop(); };
      $(id).append(b);
    }
  }
}
$("start").onclick = () => { sfx.tap(); startDay(S.day); };
$("toShop").onclick = () => { sfx.tap(); go("shop"); };
$("back").onclick = () => { if (page === "game" && !confirm("今日の営業をやめて、メニューにもどる？")) return; G = null; go("menu"); };
$("endMenu").onclick = () => { sfx.tap(); go("menu"); };
$("endNext").onclick = () => { sfx.tap(); startDay(G.day + 1); };
const showMute = () => { $("mute").textContent = S.mute ? "音なし" : "音あり"; $("mute").setAttribute("aria-pressed", S.mute); setMute(S.mute); };
$("mute").onclick = () => { S.mute = !S.mute; save(); showMute(); };
addEventListener("pointerdown", unlock, true); addEventListener("pointerup", unlock, true);
document.addEventListener("visibilitychange", () => document.hidden && rolling(0));

function resize() {
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  dpr = Math.min(3, devicePixelRatio || 1); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); scale = w / W; H = h / scale;
}
new ResizeObserver(() => page === "game" && resize()).observe(cv);
const TOP = () => clamp(H * 0.3, 128, 178); // カウンターの高さ
const P = () => { const t = TOP() + 12, s = Math.min(1.04, (H - t - 14) / 2 / 176); return { x: W / 2, y: t + (H - t) / 2, s }; };

// ---------- 営業 ----------
function startDay(day) { G = { day, list: orders(day), i: -1, log: [], guests: GUESTS.map((_, i) => i).sort(() => Math.random() - 0.5) }; go("game"); nextOrder(); }
function nextOrder() {
  G.i++; if (G.i >= G.list.length) return endDay();
  const o = G.list[G.i]; Object.assign(G, { o, who: G.guests[G.i % 7], lay: layout(o), cuts: [], res: null, drag: null, out: null, t: 0, wait: 1, limit: 30 + o.n * 5, mood: "wait" });
  G.base = pizza(G.lay, o.t === "mix", RES); recut(); $("play").hidden = false; $("result").hidden = true; sfx.bell();
}
function recut() {
  G.img = G.cuts.length ? cutPizza(G.base, G.cuts, RES) : G.base; G.res = split(G.cuts); G.count = G.res.pieces.filter((p) => !p.crumb).length;
  $("serve").disabled = $("redo").disabled = !G.cuts.length; $("serve").textContent = G.cuts.length ? `できあがり（${G.count}ピース）` : "できあがり"; hint();
}
function hint() {
  const o = G.o, half = o.n % 2 || o.t === "ratio";
  $("hint").textContent = G.cuts.length > 1 ? "切りおわったら「できあがり」" : half ? "まんなかで指を止めると、そこまでだけ切れるよ" : o.t === "fair" ? "具の数をかぞえて、切る向きを決めよう" : o.t === "mix" ? "まず、色のさかい目を切ろう" : G.cuts.length ? "切りおわったら「できあがり」" : "ピザの上を、指でまっすぐなぞって切ろう";
}
function orderText() {
  const o = G.o, n = TOPS[G.lay.k][0];
  if (o.t === "fair") return [`${o.n}等分にして！`, `${n}は${o.k}つずつね`];
  if (o.t === "mix") return [`${o.n}等分にして！`, "味はまぜないでね"];
  if (o.t === "ratio") { const a = [...o.r].sort((x, y) => y - x); return ["大きさをかえて", `${o.n}つに切って！`, a.join("：")]; }
  return [`${o.n}等分に`, "切ってください！"];
}
$("redo").onclick = () => { sfx.tap(); G.cuts = []; G.wait = Math.max(0, G.wait - 0.15); G.t = 0; recut(); };
$("serve").onclick = () => {
  if (G.out || !G.cuts.length) return;
  const r = G.out = judge(G.o, G.res, G.lay.tops), pay = Math.round(r.score * (0.4 + G.o.n * 0.05)), tip = r.stars >= 2 ? Math.round(30 * G.wait) : 0;
  G.outT = 0; G.drag = null; rolling(0); G.mood = r.stars >= 2 ? "happy" : r.stars ? "wait" : "sad"; S.coins += pay + tip; save(); coins();
  G.parts = G.res.pieces.map((p) => ({ p, im: pieceImage(G.img, G.res.lab, p.id) }));
  G.log.push({ who: GUESTS[G.who].n, score: r.score, stars: r.stars, pay: pay + tip });
  $("stars").textContent = starText(r.stars); $("stars").setAttribute("aria-label", `星${r.stars}`); $("score").textContent = `${r.score}点　+${pay + tip}円`;
  $("note").textContent = r.score >= 99 ? "かんぺき！ ぴったり同じだよ" : r.why || (tip ? `きれいに切れたね。はやくできたのでチップ${tip}円` : "きれいに切れたね");
  if (r.score >= 99 && G.o.t === "ratio") $("note").textContent = "かんぺき！ 注文どおりだよ";
  $("next").textContent = G.i + 1 < G.list.length ? "つぎのお客さん" : "今日はおしまい";
  $("play").hidden = true; $("result").hidden = false;
  r.stars === 3 ? sfx.yay() : r.stars ? sfx.ok() : sfx.bad();
  if (r.stars === 3) for (let i = 0; i < 46; i++) conf.push({ x: W / 2, y: P().y, vx: (Math.random() - 0.5) * 520, vy: -Math.random() * 520 - 60, c: ["#d9482f", "#f2cb59", "#1f8a88", "#7fb457", "#fff"][i % 5], t: 0, r: Math.random() * 6 });
};
$("next").onclick = () => { sfx.tap(); nextOrder(); };
function endDay() {
  const sum = G.log.reduce((a, l) => a + l.pay, 0), avg = Math.round(G.log.reduce((a, l) => a + l.score, 0) / G.log.length), st = avg >= 90 ? 3 : avg >= 75 ? 2 : avg >= 50 ? 1 : 0;
  S.stars[G.day] = Math.max(S.stars[G.day] || 0, st); S.day = Math.max(S.day, G.day + 1); save();
  $("endTitle").textContent = `${G.day}日目 おつかれさま！`; $("endStars").textContent = starText(st); $("endList").innerHTML = G.log.map((l) => `<li><span>${l.who}</span><span>${starText(l.stars)} ${l.score}点</span></li>`).join("");
  $("endSum").textContent = `平均${avg}点　売上${sum}円`; $("endNext").textContent = `${G.day + 1}日目へ`; go("end");
}

// ---------- 指 ----------
const pt = (e) => { const b = cv.getBoundingClientRect(), p = P(); return { x: ((e.clientX - b.left) / scale - p.x) / p.s, y: ((e.clientY - b.top) / scale - p.y) / p.s }; };
// なぞった直後のボタンのタップが無視されないように、ブラウザのスクロール判定を止める
for (const n of ["touchstart", "touchmove", "touchend"]) cv.addEventListener(n, (e) => e.cancelable && e.preventDefault(), { passive: false });
cv.addEventListener("pointerdown", (e) => { if (!G || G.out || G.drag || G.t < 0.35) return; const a = pt(e); if (Math.hypot(a.x, a.y) > 260) return; try { cv.setPointerCapture(e.pointerId); } catch {} G.drag = { id: e.pointerId, a, b: a, roll: 0 }; });
cv.addEventListener("pointermove", (e) => { const d = G?.drag; if (!d || d.id !== e.pointerId) return; const b = pt(e), v = Math.hypot(b.x - d.b.x, b.y - d.b.y); d.roll += v / 27; d.b = b; d.v = T; rolling(Math.hypot(b.x, b.y) < R ? Math.min(0.25, v * 0.03) : 0); });
cv.addEventListener("pointerup", (e) => {
  const d = G?.drag; if (!d || d.id !== e.pointerId) return; G.drag = null; rolling(0);
  const c = planCut(d.a, pt(e), G.cuts); if (!c || G.cuts.length >= 14) return;
  G.cuts.push(c); G.hit = T; sfx.cut(); recut();
});
cv.addEventListener("pointercancel", () => { if (G) G.drag = null; rolling(0); });

// ---------- 描く ----------
const conf = [];
const text = (s, x, y, z, c = INK, al = "center") => { g.font = `700 ${z}px ${FONT}`; g.textAlign = al; g.textBaseline = "middle"; g.fillStyle = c; g.fillText(s, x, y); };
function pie(x, y, r) { // 注文の見本
  let a = -TAU / 4; for (const f of targets(G.o)) { g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a, a + f * TAU); g.closePath(); g.fillStyle = "#f5c65a"; g.fill(); g.strokeStyle = "#b9692c"; g.lineWidth = 2; g.stroke(); a += f * TAU; }
  el(g, x, y, r); g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke();
}
function draw(dt) {
  g.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0); G.t += dt;
  const top = TOP(), p = P(), inn = ease(G.t / 0.45);
  if (!G.out && G.t > 1) G.wait = Math.max(0, G.wait - dt / G.limit);
  // お店のかべとお客さん
  g.fillStyle = "#f8dcae"; g.fillRect(0, 0, W, top); g.fillStyle = "#f1cf98"; for (let i = 0; i < 10; i++) g.fillRect(i * 44 + 8, 0, 14, top);
  guest(g, G.who, 78 - (G.cuts.length || G.out ? 0 : (1 - inn) * 170), top - 4, Math.min(1, top / 172), G.mood, T);
  g.fillStyle = "#8d5636"; g.fillRect(0, top - 10, W, 14); g.fillStyle = INK; g.fillRect(0, top - 12, W, 3); g.fillRect(0, top + 3, W, 3);
  // 注文のふきだし
  const by = 10, bh = top - 38, bx = 144; rr(g, bx, by, W - bx - 12, bh, 18); g.fillStyle = "#fffaf0"; g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
  g.beginPath(); g.moveTo(bx + 1, by + bh * 0.5 - 8); g.lineTo(bx - 14, by + bh * 0.5 + 8); g.lineTo(bx + 1, by + bh * 0.5 + 11); g.fillStyle = "#fffaf0"; g.fill(); g.stroke();
  const ls = G.out ? (G.out.stars === 3 ? ["わあ、ぴったり！", "ありがとう！"] : G.out.stars === 2 ? ["おいしそう！", "ありがとう！"] : G.out.stars ? ["うーん…", "ちょっとおしい！"] : ["あれれ…", "注文とちがうよ"]) : orderText();
  const pr = Math.min(26, bh * 0.25), cy = by + bh / 2 - 6, big = G.o.t === "ratio" && !G.out;
  ls.forEach((s, i) => text(s, bx + 14, cy + (i - (ls.length - 1) / 2) * (big ? 23 : 25), i === 2 ? 18 : i || big ? 15 : 17, i ? "#b0341f" : INK, "left"));
  pie(W - 12 - pr - 12, G.o.t === "fair" && !G.out ? cy - 12 : cy, pr); if (G.o.t === "fair" && !G.out) { for (let i = 0; i < G.o.k; i++) topping(g, G.lay.k, W - 50 + (i - (G.o.k - 1) / 2) * 19, cy + pr + 4, 0, 0.55); }
  if (!G.out) { rr(g, bx + 14, by + bh - 15, W - bx - 40, 7, 3.5); g.fillStyle = "#ead8bd"; g.fill(); if (G.wait > 0.03) { rr(g, bx + 14, by + bh - 15, (W - bx - 40) * G.wait, 7, 3.5); g.fillStyle = G.wait > 0.35 ? "#1f8a88" : "#d9482f"; g.fill(); } }
  // テーブル
  g.save(); g.beginPath(); g.rect(0, top + 6, W, H); g.clip(); cloth(g, S.cloth, 0, top + 6, W, H, 48.75);
  g.save(); g.translate(p.x, p.y); g.scale(p.s, p.s); board(g, 0, 0, 176);
  if (!G.out) {
    const hit = G.hit && T - G.hit < 0.18 ? 1 - Math.sin((T - G.hit) / 0.18 * Math.PI) * 0.018 : 1;
    g.save(); g.translate((1 - inn) * 420, 0); g.scale(hit, hit); el(g, 3, 6, R - 1); g.fillStyle = "rgba(60,25,20,.3)"; if (!G.cuts.length) g.fill(); g.drawImage(G.img, -M, -M, M * 2, M * 2);
    if (G.o.g) { g.setLineDash([9, 9]); g.lineCap = "round"; for (let i = 0; i < G.o.n; i++) { const a = -TAU / 4 + i / G.o.n * TAU; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * (R + 10), Math.sin(a) * (R + 10)); g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 5; g.stroke(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); } g.setLineDash([]); }
    el(g, 0, 0, 5); g.fillStyle = "#fffaf0"; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); g.restore();
    const d = G.drag;
    if (d) {
      const c = planCut(d.a, d.b, G.cuts);
      if (c) { g.save(); el(g, 0, 0, R + 14); g.clip(); g.beginPath(); g.moveTo(c.x1, c.y1); g.lineTo(c.x2, c.y2); g.setLineDash([7, 8]); g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 6; g.stroke(); g.strokeStyle = "#d9482f"; g.lineWidth = 3; g.stroke(); g.setLineDash([]); g.restore(); }
      cutter(g, d.b.x, d.b.y, 0.45, d.roll, S.cutter, 0.9);
    } else if (!G.cuts.length && G.day === 1 && G.i === 0 && G.t > 1) { const k = (G.t % 2.2) / 1.5; if (k < 1) cutter(g, 0, -R - 10 + (R * 2 + 20) * k, 0.45, k * 11, S.cutter, 0.9); }
  } else {
    G.outT += dt; const k = ease(G.outT / 0.5), o = G.o, ps = G.out.pieces;
    for (const { p: q, im } of G.parts) { const d = Math.hypot(q.x, q.y) || 1, m = q.f > 0.9 ? 0 : 13 * k; g.drawImage(im, q.x / d * m - M, q.y / d * m - M, M * 2, M * 2); }
    if (k > 0.6) for (const q of ps) {
      const d = Math.hypot(q.x, q.y) || 1, far = ps.length > 5 ? 1.18 : 1, x = q.x * far + q.x / d * 13, y = q.y * far + q.y / d * 13, bad = Math.abs(q.err) > 0.1 || q.good === false, sub = o.t === "fair", w = 48, h = sub ? 42 : 26;
      rr(g, x - w / 2, y - h / 2, w, h, 11); g.fillStyle = bad ? "#b0341f" : "#fffaf0"; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke();
      text(`${(q.f * 100).toFixed(0)}%`, x, y - (sub ? 9 : -1), 16, bad ? "#fff" : INK); if (sub) text(`${q.cnt}こ`, x, y + 10, 14, bad ? "#fff" : INK);
    }
  }
  g.restore();
  for (let i = conf.length; i--;) { const c = conf[i]; c.t += dt; if (c.t > 1.6) { conf.splice(i, 1); continue; } c.vy += 760 * dt; c.x += c.vx * dt; c.y += c.vy * dt; g.save(); g.translate(c.x, c.y); g.rotate(c.r + c.t * 7); g.fillStyle = c.c; g.fillRect(-5, -3, 10, 6); g.restore(); }
  g.restore();
}
function frame(t) { const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; T += dt; if (page === "game" && G) draw(dt); requestAnimationFrame(frame); }

$("ver").textContent = APP_VERSION; showMute(); go("menu"); requestAnimationFrame(frame);
// 古いページが残っていたら1回だけ読み込み直す
fetch("version.txt?t=" + Date.now(), { cache: "no-store" }).then((r) => r.ok ? r.text() : "").then((v) => { v = v.trim(); if (/^[\w-]+$/.test(v) && v !== APP_VERSION && sessionStorage.getItem("pizza.reload") !== v) { sessionStorage.setItem("pizza.reload", v); location.replace("?v=" + v); } }).catch(() => {});
