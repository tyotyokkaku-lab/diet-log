import { TAU, clamp, rnd, mix, rr, dot, blob, mk, VW, VH, FOODS, TOPS, paintFood, edges, piece, topping, cat, plate, nPlates, dough, food, sample } from "./art.js?v=2026-12-29b";
import { unlock, setMute, say, loop, stopLoops, sfx } from "./sound.js?v=2026-12-29b";
const APP_VERSION = "2026-12-29b", STORE = "ryori.v1", W = 390, MAXPHOTO = 24;
const $ = (id) => document.getElementById(id);

// 年長さん向け：食材は3つ、文字はひらがな、失敗なし
const DISHES = {
  salad: { name: "さらだ", rec: ["tomato", "cucumber", "egg"], season: [["ごま", "#d9b27a"], ["とまと", "#e8604a"], ["みどり", "#8fbf4d"]] },
  stir: { name: "いためもの", rec: ["cabbage", "carrot", "meat"], heat: 7, season: [["しお", "#ffffff"], ["しょうゆ", "#7a4322"], ["けちゃっぷ", "#e0402c"]] },
  curry: { name: "かれー", rec: ["carrot", "potato", "meat"], heat: 7, liquid: "#cfe6ea", season: [["あまくち", "#c98a3a"], ["ちゅうから", "#b06a24"], ["からくち", "#a03c18"]] },
  soup: { name: "すーぷ", rec: ["tomato", "onion", "carrot"], heat: 7, liquid: "#cfe6ea", season: [["とまと", "#e2673a"], ["みるく", "#f7ecd0"], ["みそ", "#c98a4a"]] },
  pizza: { name: "ぴざ", rec: ["tomato", "pepper", "meat"], heat: 7, both: true, season: [["そーす", "#d9452c"], ["ちーず", null]] },
};
let S = { mute: false, album: [] };
try { S = { ...S, ...JSON.parse(localStorage.getItem(STORE) || "{}") }; } catch {}
function save() { while (true) { try { localStorage.setItem(STORE, JSON.stringify(S)); return; } catch { if (!S.album.length) return; S.album.pop(); } } } // 入りきらないときは古い写真から消す

let G = null, page = "menu", H = 560, scale = 1, T = 0, last = 0;
const cv = $("c"), g = cv.getContext("2d");

// ---------- ページ ----------
function go(p) {
  page = p;
  for (const x of ["menu", "album"]) $(x).hidden = x !== p;
  $("c").hidden = p !== "game"; $("foot").hidden = p !== "game";
  $("back").hidden = p === "menu"; stopLoops();
  $("title").textContent = p === "menu" ? "ねこの きっちん" : p === "album" ? "つくった ごはん" : DISHES[G.dish].name;
  $("chips").innerHTML = ""; if ($(p)) $(p).scrollTop = 0;
  if (p === "game") resize();
}
function hint(t) { if ($("hint").textContent !== t) { $("hint").textContent = t; say(t); } }
function next(t, on = true) { const b = $("next"); b.style.visibility = t ? "" : "hidden"; if (t && b.textContent !== t) b.textContent = t; b.disabled = !on; }
function card(html, draw, w, h) { const b = document.createElement("button"), [c, x] = mk(w, h); b.className = "card"; draw(x); b.append(c); b.insertAdjacentHTML("beforeend", html); return b; }

for (const k in DISHES) {
  const b = card(DISHES[k].name, (x) => { plate(x, 80, 60, 56, k === "soup" ? 1 : 0); food(x, sample(k), 80, 60, 56); }, 160, 120);
  b.onclick = () => { sfx.pop(); G = { dish: k, pick: DISHES[k].rec }; startPrep(); };
  $("dishes").append(b);
}
{ // さいごの1枠は「おまかせ」
  const b = card("おまかせ", (x) => cat(x, 80, 62, 0.62, "happy"), 160, 120);
  b.onclick = () => { sfx.pop(); const ds = Object.keys(DISHES), fs = Object.keys(FOODS).sort(() => Math.random() - 0.5); G = { dish: ds[Math.floor(Math.random() * ds.length)], pick: fs.slice(0, 3) }; startPrep(); };
  $("dishes").append(b);
}
$("toAlbum").onclick = () => { sfx.pop(); go("album"); $("photos").innerHTML = ""; for (const p of S.album) { const d = document.createElement("div"), i = new Image(); d.className = "card"; i.src = p.img; i.alt = p.name; d.append(i, p.name); const s = document.createElement("span"); s.textContent = p.d; d.append(s); $("photos").append(d); } if (!S.album.length) $("photos").innerHTML = '<p class="empty">まだ なにも ないよ。<br>つくると ここに しゃしんが のこるよ。</p>'; };
$("back").onclick = () => { if (page === "game" && G.scene !== "eat" && !confirm("つくっている とちゅうだよ。\nやめて もどる？")) return; G = null; go("menu"); };
const showMute = () => { $("mute").textContent = S.mute ? "おと なし" : "おと あり"; $("mute").setAttribute("aria-pressed", S.mute); setMute(S.mute); };
$("mute").onclick = () => { S.mute = !S.mute; save(); showMute(); };
addEventListener("pointerdown", unlock, true); addEventListener("pointerup", unlock, true);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopLoops(); });

function resize() {
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  const d = Math.min(3, devicePixelRatio || 1); cv.width = Math.round(w * d); cv.height = Math.round(h * d);
  scale = w / W; H = h / scale; g.setTransform(scale * d, 0, 0, scale * d, 0, 0);
}
new ResizeObserver(() => page === "game" && resize()).observe(cv);

// ---------- つぶ・きらきら ----------
const fx = [];
function puff(x, y, n, c, o = {}) { for (let i = 0; i < n; i++) fx.push({ x, y, vx: rnd(-1, 1) * (o.v || 90), vy: rnd(-1, 0.4) * (o.v || 90), g: o.g ?? 260, r: rnd(2, o.r || 4), c, t: 0, l: rnd(0.4, o.l || 0.8), k: o.k }); if (fx.length > 260) fx.splice(0, fx.length - 260); }
function drawFx(dt) {
  for (let i = fx.length; i--;) {
    const p = fx[i]; p.t += dt; if (p.t > p.l) { fx.splice(i, 1); continue; }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; g.globalAlpha = 1 - p.t / p.l;
    if (p.k === "star") { g.fillStyle = p.c; g.beginPath(); for (let j = 0; j < 8; j++) { const r = j % 2 ? p.r * 0.7 : p.r * 2.3; g.lineTo(p.x + Math.cos(j * TAU / 8) * r, p.y + Math.sin(j * TAU / 8) * r); } g.fill(); }
    else if (p.k === "heart") { g.fillStyle = p.c; const r = p.r * 2; g.beginPath(); g.moveTo(p.x, p.y + r); g.bezierCurveTo(p.x - r * 2, p.y - r * 0.4, p.x - r * 0.9, p.y - r * 1.5, p.x, p.y - r * 0.5); g.bezierCurveTo(p.x + r * 0.9, p.y - r * 1.5, p.x + r * 2, p.y - r * 0.4, p.x, p.y + r); g.fill(); }
    else if (p.k === "peel") { g.save(); g.translate(p.x, p.y); g.rotate(p.t * 5 + p.r); g.strokeStyle = p.c; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.arc(0, 0, 9, 0, 2.4); g.stroke(); g.restore(); }
    else dot(g, p.x, p.y, p.k === "smoke" ? p.r * (1 + p.t * 3) : p.r, p.c);
    g.globalAlpha = 1;
  }
}
const label = (t, x, y, s = 14, c = "#5a3a28", al = "center") => { g.font = `700 ${s}px "Hiragino Maru Gothic ProN","Noto Sans JP",sans-serif`; g.textAlign = al; g.textBaseline = "middle"; g.fillStyle = c; g.fillText(t, x, y); };

// ---------- したごしらえ ----------
const COL = ["#8fcf8a", "#f7b6c2", "#cfe38a", "#b79be0", "#ff9d86", "#ffcf87"];
const dry = (k) => FOODS[k].raw || FOODS[k].egg; // 洗わないもの
const sink = () => ({ x: 12, y: H * 0.085, w: G.pick.some((k) => FOODS[k].raw) ? 252 : 366, h: H * 0.29 });
const boardR = () => ({ x: 14, y: H * 0.42, w: 362, h: H * 0.34 });
const trayR = (i) => ({ x: 14 + i * 123, y: H * 0.8, w: 116, h: H * 0.17 });
const FS = 0.52; // 流しの中での大きさ
const homePos = (it) => { const s = sink(); if (dry(it.k)) return [322, s.y + s.h / 2]; const w = G.items.filter((i) => !dry(i.k)); return [s.x + s.w * (w.indexOf(it) + 0.5) / w.length, s.y + s.h * 0.56]; };
const boardScale = () => Math.min(1.45, boardR().h * 0.95 / 110);
const cutting = () => G.board?.fly === 1 && (!FOODS[G.board.k].peel || G.board.body);
const CUTS = 5;

function startPrep() {
  G.scene = "prep"; G.water = true; G.level = 0; G.board = null; G.wait = 0; G.trays = []; $("chips").innerHTML = ""; fx.length = 0;
  G.items = G.pick.map((k, i) => {
    const F = FOODS[k], it = { k, i, state: "sink", dirt: [], cuts: [], skin: paintFood(k), body: null, rot: rnd(-0.3, 0.3), seen: new Set() };
    if (F.egg) { it.state = "tray"; G.trays.push({ k, n: 1, s: 30, i: G.trays.length }); return it; }
    it.edge = edges(k); it.flesh = F.peel ? paintFood(k, true) : null;
    if (F.raw) it.state = "rack";
    else for (let j = 0; j < 5; j++) { const x = Math.round(rnd(65, 160)), e = it.edge[x]; it.dirt.push({ x, y: rnd(e[0] + 10, e[1] - 10), r: rnd(13, 19), a: 1 }); }
    return it;
  });
  go("game"); $("next").hidden = true; resize();
}
function drawFood(it, x, y, s, rot = 0) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); g.translate(-VW / 2, -VH / 2);
  if (it.body) g.drawImage(it.body, 0, 0, VW, VH); else { if (it.flesh) g.drawImage(it.flesh, 0, 0, VW, VH); g.drawImage(it.skin, 0, 0, VW, VH); }
  for (const d of it.dirt) if (d.a > 0.05) { g.globalAlpha = d.a * 0.85; blob(g, d.x, d.y, d.r, "#6b4a2c", d.r * 0.8, 5, 0.1); g.globalAlpha = 1; }
  g.restore();
}
function drawSlices(it) {
  const b = boardR(), s = boardScale(), F = FOODS[it.k], xs = [0, ...it.cuts, VW], n = xs.length - 1, gap = Math.min(5, 34 / n), src = it.body || it.skin;
  g.save(); g.translate(b.x + b.w / 2, b.y + b.h / 2); g.scale(s, s);
  for (let i = 0; i < n; i++) {
    const a = xs[i], w = xs[i + 1] - a, ox = (i - (n - 1) / 2) * gap - VW / 2;
    if (i < n - 1) { const e = it.edge[clamp(Math.round(xs[i + 1]), 0, VW - 1)]; if (e) { const m = (e[0] + e[1]) / 2 - VH / 2, h = (e[1] - e[0]) / 2; dot(g, a + w + ox, m, 5, mix(F.skin, "#5a2a10", 0.2), h); dot(g, a + w + ox, m, 4, F.flesh, h - 2.5); dot(g, a + w + ox + 0.5, m, 2, F.core, h * 0.45); } }
    g.drawImage(src, a * 2, 0, w * 2, VH * 2, a + ox, -VH / 2, w, VH);
  }
  g.restore();
}
function drawTray(r, i, t, small) {
  const c = COL[i % 6]; rr(g, r.x, r.y + 4, r.w, r.h, 18); g.fillStyle = "rgba(0,0,0,.2)"; g.fill(); rr(g, r.x, r.y, r.w, r.h, 18); g.fillStyle = c; g.fill(); rr(g, r.x + 5, r.y + 5, r.w - 10, r.h - 10, 14); g.fillStyle = mix(c, "#ffffff", 0.45); g.fill();
  if (!t || t.used) return;
  const m = Math.min(t.n, small ? 7 : 12), ps = t.k === "egg" ? 0 : 1;
  if (!ps) { g.drawImage(paintCache("egg"), r.x + r.w / 2 - r.h * 0.6, r.y + r.h / 2 - r.h * 0.38, r.h * 1.2, r.h * 0.76); return; }
  for (let j = 0; j < m; j++) { const q = Math.sqrt((j + 0.5) / m); piece(g, { k: t.k, s: small ? t.s * 0.62 : t.s * 0.95, x: r.x + r.w / 2 + Math.cos(j * 2.4) * q * (r.w / 2 - 20), y: r.y + r.h / 2 + Math.sin(j * 2.4) * q * (r.h / 2 - 16), a: j * 1.3, e: j % 6 }); }
}
const PC = {}; const paintCache = (k) => (PC[k] ||= paintFood(k));
function drawKitchen() {
  g.fillStyle = "#cfeadf"; g.fillRect(0, 0, W, H * 0.08); g.strokeStyle = "#b5dccd"; g.lineWidth = 1.5; for (let x = 0; x < W; x += 30) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H * 0.08); g.stroke(); }
  g.fillStyle = "#f6ead6"; g.fillRect(0, H * 0.05, W, H * 0.74); for (let i = 0; i < 60; i++) dot(g, (i * 97) % W, H * 0.05 + ((i * 61) % (H * 0.73)), 1.6, i % 2 ? "#e3cfae" : "#d9bd98");
  g.fillStyle = "#c98f5c"; g.fillRect(0, H * 0.785, W, H * 0.215); g.strokeStyle = "#b57d4c"; for (let y = H * 0.785; y < H; y += 30) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
}
function prep(dt) {
  drawKitchen();
  const s = sink(), b = boardR(), washing = G.items.some((i) => i.state === "sink");
  rr(g, s.x - 6, s.y - 6, 382, s.h + 12, 18); g.fillStyle = "#c3cad6"; g.fill(); rr(g, s.x - 3, s.y - 3, 376, s.h + 6, 16); g.fillStyle = "#e4e9f0"; g.fill();
  rr(g, s.x, s.y, s.w, s.h, 16); g.fillStyle = "#8e98a8"; g.fill(); rr(g, s.x + 4, s.y + 6, s.w - 8, s.h - 8, 14); g.fillStyle = "#aab4c3"; g.fill();
  if (s.w < 300) { dot(g, 322, s.y + s.h / 2 + 3, 50, "#c3cad6", s.h * 0.4); dot(g, 322, s.y + s.h / 2, 50, "#ffffff", s.h * 0.4); }
  G.water = washing; G.level = clamp(G.level + (washing ? dt * 1.2 : -dt * 0.9), 0, 1);
  const here = G.items.filter((i) => i.state === "sink" || i.state === "rack");
  for (const it of here) { [it.x, it.y] = homePos(it); drawFood(it, it.x, it.y + Math.sin(T * 2 + it.i) * 3 * G.level, dry(it.k) ? 0.42 : FS, it.rot); }
  if (G.level > 0) { rr(g, s.x + 4, s.y + 6, s.w - 8, s.h - 8, 14); g.fillStyle = `rgba(110,195,235,${G.level * 0.3})`; g.fill(); g.strokeStyle = `rgba(255,255,255,${G.level * 0.6})`; g.lineWidth = 2; for (let i = 0; i < 3; i++) { const q = (T * 0.5 + i / 3) % 1; g.globalAlpha = 1 - q; g.beginPath(); g.ellipse(s.x + s.w / 2, s.y + s.h * 0.4, 12 + q * 60, 6 + q * 28, 0, 0, TAU); g.stroke(); } g.globalAlpha = 1; }
  const f = s.x + s.w / 2; if (G.water) { g.fillStyle = "rgba(150,215,245,.75)"; g.fillRect(f - 6 + Math.sin(T * 30), s.y + 14, 12, s.h * 0.4 - 14); }
  rr(g, f - 18, s.y - 26, 36, 14, 7); g.fillStyle = "#98a2b2"; g.fill(); rr(g, f - 9, s.y - 20, 18, 38, 9); g.fillStyle = "#b8c1ce"; g.fill(); rr(g, f - 5, s.y - 16, 5, 28, 3); g.fillStyle = "#e8edf3"; g.fill();
  rr(g, b.x, b.y + 6, b.w, b.h, 18); g.fillStyle = "#b9793d"; g.fill(); rr(g, b.x, b.y, b.w, b.h, 18); g.fillStyle = "#eab26e"; g.fill(); rr(g, b.x + 9, b.y + 9, b.w - 18, b.h - 18, 12); g.strokeStyle = "#d99d58"; g.lineWidth = 3; g.stroke();
  for (let i = 0; i < G.pick.length; i++) drawTray(trayR(i), i, G.trays[i]);
  // 洗いおわったら、ひとつずつ自動でまな板へ。切りおわったら自動でトレーへ
  const it = G.board; G.wait += dt;
  if (it) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2; it.fly = Math.min(1, (it.fly || 0) + dt * 2.2); const q = 1 - (1 - it.fly) ** 2, s0 = dry(it.k) ? 0.42 : FS;
    if (it.cuts.length) drawSlices(it); else drawFood(it, it.x + (cx - it.x) * q, it.y + (cy - it.y) * q, s0 + (boardScale() - s0) * q, it.rot * (1 - q));
    if (it.fly === 1) cutting() ? drawKnife(dt) : drawPeeler();
    if (it.cuts.length < CUTS) G.wait = 0; else if (G.wait > 0.9) return toTray();
    const n = FOODS[it.k].name;
    if (it.fly === 1) cutting() ? it.cuts.length < CUTS && hint(`${n}を おして きろう`) : hint(`${n}を こすって かわを むこう`);
    if (it.fly === 1 && it.cuts.length < CUTS) { if (cutting()) hand(cx + (it.cuts.length % 2 ? 60 : -40), cy, "tap"); else hand(cx, cy, "rub", 80); }
  } else if (washing) {
    G.wait = 0; hint("ごしごし こすって あらおう"); const d = here.find((i) => i.state === "sink"); hand(d.x, d.y, "rub", 34);
  } else if (here.length) { if (G.wait > 0.7) { G.board = here[0]; G.board.state = "board"; G.board.fly = 0; sfx.pop(); } }
  else { hint("じょうずに できたね！"); if (G.wait > 1.3) return startCook(); }
  loop("water", G.water ? 0.1 : 0);
}
// つぎに さわるところを 指で教える（さわっている間は出さない）
function hand(x, y, how, w = 0) {
  if (ptr.down || T - (G.touch ?? T - 9) < 1.4) return;
  const k = Math.sin(T * (how === "rub" ? 4 : 5)), dy = how === "rub" ? 0 : k * 7; if (how === "rub") x += k * w;
  g.globalAlpha = 0.35; dot(g, x, y, how === "rub" ? 20 : 20 + k * 6, "#ffffff"); g.globalAlpha = 1;
  g.save(); g.translate(x, y + 12 + dy); g.rotate(-0.25); g.lineWidth = 3; g.strokeStyle = "#7a5236"; g.lineJoin = "round"; g.fillStyle = "#fffaf0"; // ねこの手
  rr(g, -15, 14, 30, 48, 14); g.fill(); g.stroke(); g.beginPath(); g.ellipse(0, 12, 23, 20, 0, 0, TAU); g.fill(); g.stroke();
  dot(g, 0, 17, 9, "#ffb7b0", 7); for (const [a, b] of [[-12, 5], [0, 0], [12, 5]]) dot(g, a, b, 4.5, "#ffb7b0"); g.restore();
}
function drawPeeler() { const b = boardR(), x = ptr.down && ptr.on ? ptr.x : b.x + b.w - 40, y = ptr.down && ptr.on ? ptr.y : b.y + b.h - 34; g.save(); g.translate(x, y); g.rotate(-0.3); rr(g, -7, 10, 14, 48, 7); g.fillStyle = "#3f9fd0"; g.fill(); g.strokeStyle = "#3f9fd0"; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 14, 0.4, Math.PI - 0.4); g.stroke(); rr(g, -16, -6, 32, 7, 3); g.fillStyle = "#dfe6ee"; g.fill(); g.restore(); }
function drawKnife(dt) { const b = boardR(); G.kn = Math.max(0, (G.kn || 0) - dt * 7); const x = (G.kx ?? b.x + b.w - 34), y = b.y + b.h * 0.5 - 6 + (1 - G.kn) * -20; g.save(); g.translate(x, y); g.shadowColor = "rgba(0,0,0,.25)"; g.shadowBlur = 6; g.beginPath(); g.moveTo(-3, -58); g.lineTo(4, -48); g.lineTo(5, 50); g.lineTo(-3, 50); g.closePath(); g.fillStyle = "#e9eef4"; g.fill(); g.shadowBlur = 0; g.fillStyle = "#b9c3d0"; g.fillRect(-3, -56, 2.5, 106); rr(g, -6, 49, 13, 48, 5); g.fillStyle = "#6a4128"; g.fill(); g.restore(); }
// どこを押しても切れる。もう切ってあるところなら、いちばん大きいかたまりを切る
function cutAt(px, drag) {
  const it = G.board, b = boardR(), s = boardScale(), n = it.cuts.length + 1;
  if (n > 11) return;
  const lo = it.edge.findIndex(Boolean), hi = VW - 1 - [...it.edge].reverse().findIndex(Boolean), all = [lo, ...it.cuts, hi];
  let x = clamp((px - b.x - b.w / 2) / s * (VW / (VW + (n - 1) * Math.min(5, 34 / n))) + VW / 2, lo, hi);
  if (all.some((c) => Math.abs(c - x) < 13)) {
    if (drag) return;
    let best = 0; for (let i = 1; i < all.length; i++) if (all[i] - all[i - 1] > all[best + 1] - all[best]) best = i - 1;
    x = (all[best] + all[best + 1]) / 2;
  }
  it.cuts.push(x); it.cuts.sort((p, q) => p - q); G.wait = 0; G.kn = 1; G.kx = b.x + b.w / 2 + (x - VW / 2) * s; sfx.chop(); puff(G.kx, b.y + b.h / 2, 5, FOODS[it.k].flesh, { r: 3, v: 80, l: 0.45 });
}
function peelAt(x0, y0, x, y) {
  const it = G.board, b = boardR(), s = boardScale(), loc = (px, py) => [(px - b.x - b.w / 2) / s + VW / 2, (py - b.y - b.h / 2) / s + VH / 2], k = it.skin.getContext("2d"), [ax, ay] = loc(x0, y0), [bx, by] = loc(x, y);
  k.save(); k.globalCompositeOperation = "destination-out"; k.lineCap = "round"; k.lineWidth = 50; k.beginPath(); k.moveTo(ax, ay); k.lineTo(bx + 0.1, by); k.stroke(); k.restore();
  let all = 0; const before = it.seen.size;
  for (let i = 10; i < VW; i += 10) { const e = it.edge[i]; if (!e) continue; for (let j = e[0] + 6; j < e[1] - 2; j += 10) { all++; const dx = bx - ax, dy = by - ay, t = clamp(((i - ax) * dx + (j - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1); if (Math.hypot(i - ax - dx * t, j - ay - dy * t) < 25) it.seen.add(i * 1000 + Math.round(j)); } }
  if (it.seen.size > before) { it.pl = (it.pl || 0) + Math.hypot(x - x0, y - y0); if (it.pl > 34) { it.pl = 0; sfx.peel(); puff(x, y, 1, FOODS[it.k].skin, { k: "peel", v: 60, l: 1 }); } }
  if (it.seen.size / all > 0.7) { it.body = it.flesh; sfx.clean(); puff(b.x + b.w / 2, b.y + b.h / 2, 10, "#ffe27a", { k: "star", v: 160, g: 60 }); }
}
function toTray() {
  const it = G.board, n = it.cuts.length + 1, t = { k: it.k, n: clamp(n, 5, 13), s: clamp(150 / n * 0.62, 9, 20), i: G.trays.length }, r = trayR(t.i); G.wait = 0;
  G.trays.push(t); it.state = "tray"; G.board = null; G.kx = undefined; sfx.drop(); puff(r.x + r.w / 2, r.y + r.h / 2, 8, "#ffe27a", { k: "star", v: 120, g: 40 });
}

// ---------- つくる ----------
const pan = () => ({ x: W / 2, y: H * 0.42, r: Math.min(150, H * 0.3) });
const shelf = (i) => { const n = G.trays.length, w = Math.min(116, (W - 20 - (n - 1) * 5) / n); return { x: W / 2 - (n * w + (n - 1) * 5) / 2 + i * (w + 5), y: H * 0.835, w, h: Math.min(H * 0.145, 74) }; };
function startCook() {
  const D = DISHES[G.dish]; G.scene = "cook"; G.pieces = []; G.cook = 0; G.fire = false; G.liquid = D.liquid || null; G.goal = null; G.sauce = null; G.water = false; fx.length = 0; stopLoops(); G.used = new Set(); G.wait = 0; $("next").hidden = false; next("");
  chips(D.season.map(([n]) => n), (i) => season(i), undefined, D.season.map(([, c]) => c || "#ffdc6a"));
}
function chips(names, fn, on, cols) { $("chips").innerHTML = ""; names.forEach((n, i) => { const b = document.createElement("button"); b.textContent = n; if (cols) { const d = document.createElement("i"); d.style.background = cols[i]; b.prepend(d); } if (on !== undefined) b.setAttribute("aria-pressed", i === on); b.onclick = () => fn(i); $("chips").append(b); }); }
function season(i) {
  const D = DISHES[G.dish], [name, c] = D.season[i], p = pan(); sfx.shake(); if (!G.used.has(i)) G.wait = 0; G.used.add(i); G.touch = T;
  if (!c) { if (G.pieces.filter((q) => q.k === "cheese").length > 110) return; for (let j = 0; j < 28; j++) { const a = rnd(0, TAU), q = Math.sqrt(Math.random()) * 0.8; G.pieces.push({ k: "cheese", x: p.x + Math.cos(a) * q * p.r, y: p.y + Math.sin(a) * q * p.r, vx: 0, vy: 0, a, e: 0, s: 9, z: rnd(0.4, 1) }); } return; }
  for (let j = 0; j < 26; j++) fx.push({ x: p.x + rnd(-0.6, 0.6) * p.r, y: p.y - p.r * 0.6 + rnd(-20, 20), vx: 0, vy: 40, g: 300, r: rnd(1.5, 3.5), c, t: 0, l: rnd(0.4, 0.8) });
  if (D.liquid) G.goal = G.goal ? mix(G.goal, c, 0.55) : c; else if (name !== "しお") G.sauce = G.sauce ? mix(G.sauce, c, 0.5) : c;
}
function addTray(t) {
  const p = pan(), r = shelf(t.i); t.used = true; G.wait = 0; t.k === "egg" ? sfx.crack() : sfx.drop();
  for (let j = 0; j < t.n; j++) { const a = rnd(0, TAU), q = Math.sqrt(Math.random()) * 0.72; G.pieces.push({ k: t.k, s: t.s * (t.k === "egg" || G.dish === "pizza" ? 1 : 1.2), a: rnd(0, TAU), e: rnd(0, 6), vx: 0, vy: 0, x: p.x + Math.cos(a) * q * p.r, y: p.y + Math.sin(a) * q * p.r, fx: r.x + r.w / 2, fy: r.y, z: -j * 0.05 }); }
}
function cookScene(dt) {
  const D = DISHES[G.dish], p = pan(), pz = G.dish === "pizza", hot = G.fire;
  g.fillStyle = "#d9efe6"; g.fillRect(0, 0, W, H); g.strokeStyle = "#c3e2d5"; g.lineWidth = 1.5; for (let x = 0; x < W; x += 39) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += 39) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.fillStyle = "#c98f5c"; g.fillRect(0, H * 0.81, W, H * 0.19);
  if (D.heat) G.cook = Math.min(1.3, G.cook + (hot ? dt / D.heat * (ptr.down && ptr.on ? 1.4 : 1) : 0));
  if (G.goal) G.liquid = mix(G.liquid, G.goal, Math.min(1, Math.max(0.02, dt * 2.5)));
  // いれもの
  if (D.heat && !pz) {
    rr(g, p.x - p.r - 14, p.y - p.r * 0.7, (p.r + 14) * 2, p.r * 1.9, 24); g.fillStyle = "#59606e"; g.fill();
    if (hot) for (let i = 0; i < 26; i++) { const a = i * TAU / 26, f = 9 + Math.sin(T * 14 + i * 2) * 4; g.save(); g.translate(p.x + Math.cos(a) * (p.r + 3), p.y + Math.sin(a) * (p.r + 3)); g.rotate(a); dot(g, 3, 0, f, "#4aa3f0", 6); dot(g, 1, 0, f * 0.55, "#c5e8ff", 3); g.restore(); }
  }
  if (G.dish === "stir") { rr(g, p.x + p.r * 0.6, p.y - p.r * 1.06, 24, 24, 8); g.save(); g.translate(p.x, p.y); g.rotate(-0.7); rr(g, p.r - 6, -12, 90, 24, 12); g.fillStyle = "#3c3430"; g.fill(); g.restore(); dot(g, p.x, p.y, p.r, "#3a3d45"); dot(g, p.x, p.y, p.r * 0.93, "#555a65"); dot(g, p.x, p.y + 3, p.r * 0.89, "#4a4e58"); }
  else if (D.liquid) { rr(g, p.x - p.r - 16, p.y - 16, p.r * 2 + 32, 32, 10); g.fillStyle = "#c9553f"; g.fill(); dot(g, p.x, p.y, p.r, "#e2705a"); dot(g, p.x, p.y, p.r * 0.93, "#b9482f"); dot(g, p.x, p.y + 3, p.r * 0.89, G.liquid); }
  else if (pz) { rr(g, p.x - p.r - 18, p.y - p.r - 12, p.r * 2 + 36, p.r * 2 + 24, 22); g.fillStyle = hot ? "#7a3a24" : "#6a6f7b"; g.fill(); for (let i = 1; i < 9; i++) { g.fillStyle = hot ? "#e8743a" : "#868c99"; g.fillRect(p.x - p.r - 10, p.y - p.r - 12 + i * (p.r * 2 + 24) / 9, p.r * 2 + 20, 3); } dough(g, p.x, p.y, p.r * 0.95, G.cook); if (G.sauce) blob(g, p.x, p.y, p.r * 0.78, G.sauce); }
  else { dot(g, p.x, p.y + 6, p.r, "rgba(0,0,0,.15)"); dot(g, p.x, p.y, p.r, "#7cc4c0"); dot(g, p.x, p.y, p.r * 0.93, "#a9dedb"); dot(g, p.x, p.y + 3, p.r * 0.88, "#c9ecea"); }
  if (G.sauce && !pz) { g.globalAlpha = 0.4; blob(g, p.x, p.y, p.r * 0.75, G.sauce); g.globalAlpha = 1; }
  // なかみ
  const max = p.r * (pz ? 0.76 : 0.84), boil = D.liquid && hot;
  if (!pz) { // 具どうしは少し離し、ふちに寄ったものはまん中へ戻す
    const L = G.pieces.filter((q) => q.z >= 1);
    for (let i = 0; i < L.length; i++) { const a = L[i], far = Math.max(0, Math.hypot(a.x - p.x, a.y - p.y) / p.r - 0.5) * dt * 26; a.vx += (p.x - a.x) * far; a.vy += (p.y - a.y) * far;
      for (let j = i + 1; j < L.length; j++) { const b = L[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, m = (a.s + b.s) * 0.95; if (d < m) { const f = (m - d) / d * Math.min(0.4, dt * 14); a.x -= dx * f; a.y -= dy * f; b.x += dx * f; b.y += dy * f; } } }
  }
  for (const q of G.pieces) {
    q.x += q.vx * dt; q.y += q.vy * dt; const f = Math.exp(-dt * 5); q.vx *= f; q.vy *= f;
    if (boil) { q.x += Math.sin(T * 3 + q.e * 5) * 0.25; q.y += Math.cos(T * 4 + q.e * 7) * 0.25; }
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy); if (d > max - q.s * 0.4) { const m = (max - q.s * 0.4) / d; q.x = p.x + dx * m; q.y = p.y + dy * m; }
    q.z = Math.min(1, q.z + dt * 2.6); if (q.z < 1) { const z = Math.max(0, q.z), sx = q.fx ?? q.x, sy = q.fy ?? q.y - 60; piece(g, { ...q, x: sx + (q.x - sx) * z, y: sy + (q.y - sy) * z - Math.sin(z * Math.PI) * 60 }, G.cook); } else piece(g, q, G.cook);
  }
  if (D.liquid) { g.save(); g.globalAlpha = 0.3; dot(g, p.x, p.y + 3, p.r * 0.89, G.liquid); g.restore(); if (boil) for (let i = 0; i < 9; i++) { const q = (T * 1.3 + i * 0.37) % 1, a = i * 2.4 + Math.floor(T * 1.3 + i * 0.37); g.globalAlpha = 1 - q; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(p.x + Math.cos(a) * p.r * 0.6, p.y + Math.sin(a) * p.r * 0.6, 3 + q * 9, 0, TAU); g.stroke(); g.globalAlpha = 1; } }
  if (pz && hot) { rr(g, p.x - p.r - 18, p.y - p.r - 12, p.r * 2 + 36, p.r * 2 + 24, 22); g.fillStyle = `rgba(255,130,40,${0.14 + Math.sin(T * 4) * 0.04})`; g.fill(); }
  if (hot && Math.random() < dt * 7) fx.push({ x: p.x + rnd(-0.6, 0.6) * p.r, y: p.y - rnd(0, 0.5) * p.r, vx: rnd(-8, 8), vy: -40, g: -20, r: rnd(5, 9), c: "rgba(255,255,255,.55)", t: 0, l: 1.3, k: "smoke" });
  if (hot && G.dish === "stir" && Math.random() < dt * 14) puff(p.x + rnd(-0.6, 0.6) * p.r, p.y + rnd(-0.6, 0.6) * p.r, 1, "#fff3c0", { r: 2, v: 70, l: 0.4 });
  if (D.heat) { const x = 40, w = W - 100, y = 14; rr(g, x - 3, y - 3, w + 6, 20, 10); g.fillStyle = "#fff"; g.fill(); const q = Math.min(1, G.cook); if (q > 0.02) { rr(g, x, y, Math.max(14, w * q), 14, 7); g.fillStyle = q < 1 ? "#ff9d47" : "#7cc45c"; g.fill(); } topping(g, "star", x + w + 10, y + 7, q < 1 ? 1.2 : 1.7 + Math.sin(T * 6) * 0.15); }
  G.trays.forEach((t, i) => drawTray(shelf(i), i, t, true));
  if (ptr.down && ptr.on && !pz) { g.save(); g.translate(ptr.x, ptr.y); g.rotate(0.5); rr(g, -5, 10, 10, 90, 5); g.fillStyle = "#a8713f"; g.fill(); dot(g, 0, 0, 16, "#c98f5c", 22); dot(g, 0, -2, 10, "#dba876", 15); g.restore(); }
  // トレー → 味 → 火（自動でつく）→ まぜる の順に、ひとつずつ案内する
  const t = G.trays.find((q) => !q.used), seasoned = D.both ? G.used.size === 2 : G.used.size > 0, ready = !t && seasoned; G.wait += dt;
  $("chips").classList.toggle("call", !t && !seasoned);
  if (t) { const q = shelf(t.i); hint(pz ? "とれーを おして のせよう" : "とれーを おして いれよう"); hand(q.x + q.w / 2, q.y + 14, "tap"); }
  else if (!seasoned) hint(pz ? "そーすと ちーずを おしてね" : "すきな あじを おしてね");
  else if (D.heat && !hot) { hint(pz ? "おーぶんで やくよ" : "ひを つけるよ"); if (G.wait > 1.2) { G.fire = true; sfx.pop(); } }
  else if (D.heat ? G.cook < 1 : (G.mix || 0) < 500) { hint(pz ? "やけるまで まっててね" : "ぐるぐる まぜよう"); if (!pz) hand(p.x, p.y, "rub", 60); }
  else hint("できたよ！ したの ぼたんを おしてね");
  if (D.heat && ready && G.cook >= 1 && !G.rang) { G.rang = true; sfx.clean(); puff(p.x, p.y, 18, "#ffcf4a", { k: "star", v: 220, g: 100, l: 1 }); }
  next(ready && (D.heat ? G.cook >= 1 : G.mix >= 500) ? "おさらに のせる" : "");
  loop("fry", hot && !D.liquid ? (G.pieces.length ? 0.07 : 0.02) : 0); loop("boil", boil ? 0.35 : 0);
}
function stir(dx, dy) {
  if (G.dish === "pizza") { // ピザは混ぜずに、ゆびの下の具だけ動かす
    if (!G.fire) for (const q of G.pieces) if (Math.hypot(q.x - ptr.x + dx, q.y - ptr.y + dy) < 24) { q.x += dx; q.y += dy; }
    return;
  }
  for (const q of G.pieces) { const d = Math.hypot(q.x - ptr.x, q.y - ptr.y); if (d < 52) { const f = (1 - d / 52) * 7; q.vx = clamp(q.vx + dx * f, -420, 420); q.vy = clamp(q.vy + dy * f, -420, 420); q.a += (dx - dy) * 0.02 * (1 - d / 52); } }
  G.mix = (G.mix || 0) + Math.hypot(dx, dy); G.st = (G.st || 0) + Math.hypot(dx, dy); if (G.st > 60) { G.st = 0; sfx.rub(); }
}

// ---------- もりつけ ----------
const dishAt = () => ({ x: W / 2, y: H * 0.5, r: Math.min(172, H * 0.4) });
function startPlate() {
  const p = pan(); G.scene = "plate"; stopLoops(); fx.length = 0; G.tops = []; G.plate = G.dish === "soup" ? 1 : 0; G.top = 0; $("chips").classList.remove("call");
  G.pieces = G.pieces.map(({ k, s, a, e, x, y }) => ({ k, s, a, e, x: (x - p.x) / (p.r * 0.84), y: (y - p.y) / (p.r * 0.84) })); topChips(); sfx.pop();
  if (G.dish !== "pizza") { // こんもり盛る
    const L = G.pieces.sort((a, b) => (a.k === "egg") - (b.k === "egg") || Math.random() - 0.5), n = L.length, dry = !DISHES[G.dish].liquid, R = dry ? clamp(Math.sqrt(n) * 0.14, 0.4, 0.95) : 0.88;
    L.forEach((q, i) => { const e = q.k === "egg", m = e ? 0.15 : Math.sqrt((n - i) / n) * R; q.x = Math.cos(i * 2.4) * m; q.y = Math.sin(i * 2.4) * m; if (dry && !e) q.s *= 1.05; });
  }
}
const TK = Object.keys(TOPS);
function topChips() {
  chips(["おさら", "もどす"], (i) => { if (i === 0) G.plate = (G.plate + 1) % nPlates; else G.tops.pop(); sfx.pop(); });
}
const topPos = (i) => [W / 2 + (i - 2.5) * 62, Math.max(34, H * 0.07)];
function plateScene(dt) {
  g.fillStyle = "#ffe3b8"; g.fillRect(0, 0, W, H); g.fillStyle = "#ffd8a0"; for (let x = 0; x < W; x += 52) g.fillRect(x, 0, 26, H); g.fillStyle = "rgba(255,190,120,.35)"; for (let y = 0; y < H; y += 52) g.fillRect(0, y, W, 26);
  TK.forEach((k, i) => { const [x, y] = topPos(i); dot(g, x, y + 2, 27, "rgba(120,70,20,.2)"); dot(g, x, y, 27, i === G.top ? "#e0622b" : "#fff"); dot(g, x, y, 23, i === G.top ? "#fff0d0" : "#fff8ea"); topping(g, k, x, k === "flag" ? y + 12 : y, k === "flag" ? 0.8 : 1); });
  const d = dishAt(); plate(g, d.x, d.y + 14, d.r, G.plate); food(g, G, d.x, d.y + 14, d.r);
  hint(`${TOPS[TK[G.top]]}を おさらに のせよう`); if (!G.tops.length) hand(d.x + 40, d.y, "tap"); next("できあがり！");
}

// ---------- たべる ----------
function startEat() {
    G.scene = "eat"; G.bites = 0; G.mood = "normal"; $("chips").innerHTML = "";
  [G.foodC, G.foodG] = mk(300, 300); food(G.foodG, G, 150, 150, 140);
  G.say = G.tops.length >= 4 ? "かざりが かわいい にゃ！" : G.pieces.some((p) => p.k === "meat") ? "おにく！ うれしい にゃ" : "やさいが しゃきしゃき にゃ";
  const [c, x] = mk(260, 200, 1.5), gr = x.createLinearGradient(0, 0, 0, 200); gr.addColorStop(0, "#ffe9c4"); gr.addColorStop(1, "#ffd09a"); x.fillStyle = gr; x.fillRect(0, 0, 260, 200); plate(x, 130, 102, 88, G.plate); food(x, G, 130, 102, 88);
  S.album.unshift({ img: c.toDataURL("image/jpeg", 0.82), name: DISHES[G.dish].name, d: new Date().toLocaleDateString("ja-JP") }); S.album.length = Math.min(S.album.length, MAXPHOTO); save();
  sfx.yay(); puff(W / 2, H * 0.6, 26, "#ffcf4a", { k: "star", v: 260, g: 160, l: 1.4 });
}
const eatAt = () => ({ x: W / 2, y: H * 0.71, r: Math.min(130, H * 0.255) });
function eatScene() {
  g.fillStyle = "#ffeccb"; g.fillRect(0, 0, W, H); g.save(); g.translate(W / 2, H * 0.32); g.rotate(T * 0.08); g.fillStyle = "#ffe0a8"; for (let i = 0; i < 12; i++) { g.rotate(TAU / 12); g.beginPath(); g.moveTo(0, 0); g.lineTo(-45, -600); g.lineTo(45, -600); g.fill(); } g.restore();
  const d = eatAt(), s = Math.min(1.35, H / 430), done = G.bites >= 4; if (G.eatT > 0) G.eatT -= 1 / 60;
  cat(g, W / 2, H * 0.31, s, G.eatT > 0 ? "eat" : G.bites ? "happy" : "normal", T);
  g.fillStyle = "#d99d62"; g.fillRect(0, H * 0.52, W, H); g.fillStyle = "#c98a4f"; g.fillRect(0, H * 0.52, W, 7);
  plate(g, d.x, d.y, d.r, G.plate); g.drawImage(G.foodC, d.x - d.r * 150 / 140, d.y - d.r * 150 / 140, d.r * 300 / 140, d.r * 300 / 140);
  const t = done ? "ごちそうさま にゃ！" : G.bites ? G.say : "わあ、おいしそう！"; g.font = '700 16px "Hiragino Maru Gothic ProN","Noto Sans JP",sans-serif'; const w = g.measureText(t).width + 32; rr(g, W / 2 - w / 2, 8, w, 36, 18); g.fillStyle = "#fff"; g.fill(); label(t, W / 2, 27, 16);
  hint(done ? "ぜんぶ たべたよ！ ありがとう" : "ねこさんに たべさせてあげよう"); if (!done) hand(d.x, d.y, "tap"); next(done ? "また つくる" : "");
}
function bite(px, py) {
  if (G.bites >= 4) return; const d = eatAt(), k = 140 / d.r, x = G.foodG; G.bites++; G.eatT = 0.55; sfx.munch(); setTimeout(sfx.munch, 170); setTimeout(sfx.munch, 340);
  puff(px, py, 8, "#e8a860", { r: 4, v: 120 }); puff(W / 2 + rnd(-60, 60), H * 0.3, 3, "#ff7f8a", { k: "heart", v: 60, g: -40, l: 1.3, r: 5 });
  x.globalCompositeOperation = "destination-out"; if (G.bites >= 4) x.fillRect(0, 0, 300, 300); else blob(x, 150 + (px - d.x) * k, 150 + (py - d.y) * k, 72, "#000", 72, 7, 0.08); x.globalCompositeOperation = "source-over"; if (G.bites >= 4) sfx.yay();
}

// ---------- ゆび ----------
const ptr = { id: null, down: false, on: false, x: 0, y: 0 };
const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; };
cv.addEventListener("pointerdown", (e) => {
  if (!G) return; e.preventDefault(); G.touch = T; // 手のひらが先に触れていても、あとから触れた指で遊べる
  try { cv.setPointerCapture(e.pointerId); } catch {}
  const [x, y] = at(e); Object.assign(ptr, { id: e.pointerId, down: true, on: false, x, y, lx: x });
  if (G.scene === "prep") {
    if (cutting()) { ptr.on = true; ptr.mode = "cut"; cutAt(x); }
    else if (G.board?.fly === 1) { ptr.on = true; ptr.mode = "peel"; peelAt(x, y, x, y); }
    else if (!G.board) { ptr.on = true; ptr.mode = "wash"; wash(x, y, 24); }
  } else if (G.scene === "cook") {
    const t = G.trays.find((q) => { const s = shelf(q.i); return !q.used && x > s.x - 4 && x < s.x + s.w + 4 && y > s.y - 14; }); if (t) return addTray(t);
    const p = pan(); ptr.on = Math.hypot(x - p.x, y - p.y) < p.r + 20;
  } else if (G.scene === "plate") {
    const i = TK.findIndex((_, j) => { const [a, b] = topPos(j); return Math.hypot(a - x, b - y) < 31; }); if (i >= 0) { G.top = i; return sfx.pop(); }
    const d = dishAt(); if (Math.hypot(x - d.x, y - d.y - 14) < d.r * 0.95 && G.tops.length < 60) { G.tops.push({ k: TK[G.top], x: (x - d.x) / d.r, y: (y - d.y - 14) / d.r }); sfx.pop(); puff(x, y, 5, "#fff3b0", { k: "star", v: 80, g: 30, l: 0.5 }); }
  } else if (G.scene === "eat") { const d = eatAt(); if (Math.hypot(x - d.x, y - d.y) < d.r) bite(x, y); }
});
function wash(x, y, len) {
  G.rub = (G.rub || 0) + len; let hit = false;
  for (const it of G.items) if (it.state === "sink" && Math.hypot(it.x - x, it.y - y) < 72) {
    const c = Math.cos(-it.rot), s = Math.sin(-it.rot), dx = (x - it.x) / FS, dy = (y - it.y) / FS, lx = dx * c - dy * s + VW / 2, ly = dx * s + dy * c + VH / 2;
    for (const d of it.dirt) if (d.a > 0 && Math.hypot(d.x - lx, d.y - ly) < 80) { d.a -= len * 0.009; hit = true; }
    if (it.dirt.every((d) => d.a <= 0.15)) { it.dirt = []; it.state = "rack"; sfx.clean(); puff(it.x, it.y, 14, "#ffffff", { k: "star", v: 150, g: 20 }); }
  }
  if (hit && G.rub > 22) { G.rub = 0; sfx.rub(); puff(x, y, 4, "rgba(255,255,255,.85)", { r: 7, v: 50, g: -20 }); }
}
cv.addEventListener("pointermove", (e) => {
  if (!ptr.down || e.pointerId !== ptr.id || !G) return; const [x, y] = at(e), ox = ptr.x, oy = ptr.y; ptr.x = x; ptr.y = y; G.touch = T; if (!ptr.on) return;
  if (G.scene === "cook") return stir(x - ox, y - oy);
  if (G.scene !== "prep") return;
  if (ptr.mode === "wash") { if (!G.board) wash(x, y, Math.hypot(x - ox, y - oy)); }
  else if (ptr.mode === "peel") { if (G.board && !G.board.body) peelAt(ox, oy, x, y); }
  else if (ptr.mode === "cut" && cutting() && Math.abs(x - ptr.lx) > 24) { ptr.lx = x; cutAt(x, true); }
});
const up = (e) => { if (e.pointerId === ptr.id) { ptr.down = ptr.on = false; ptr.id = null; ptr.mode = null; } };
cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);

$("next").onclick = () => {
  if (!G) return;
  if (G.scene === "cook") return startPlate();
  if (G.scene === "plate") return startEat(); G = null; go("menu");
};

// ---------- くりかえし ----------
const SCENE = { prep, cook: cookScene, plate: plateScene, eat: eatScene };
const hero = $("hero"), hg = hero.getContext("2d");
function drawHero() {
  const w = hero.clientWidth, h = 170, d = Math.min(3, devicePixelRatio || 1); if (!w) return; if (hero.width !== Math.round(w * d)) { hero.width = Math.round(w * d); hero.height = h * d; } hg.setTransform(d, 0, 0, d, 0, 0); hg.clearRect(0, 0, w, h);
  cat(hg, w / 2, 90, 0.95, Math.sin(T) > 0.4 ? "happy" : "normal", T); rr(hg, 0, 146, w, 24, 12); hg.fillStyle = "#e0a56a"; hg.fill();
  [["carrot", -136], ["cabbage", -84], ["tomato", 84], ["eggplant", 136]].forEach(([k, x]) => hg.drawImage(paintCache(k), w / 2 + x - 42, 100, 84, 53));
}
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; T += dt;
  if (page === "menu") drawHero(); else if (page === "game" && G) { SCENE[G.scene](dt); drawFx(dt); }
  requestAnimationFrame(frame);
}
$("ver").textContent = APP_VERSION; showMute(); go("menu"); requestAnimationFrame(frame);

// 古いページが残っていたら読み込み直す
(async () => { try { const r = await fetch("version.txt?t=" + Date.now(), { cache: "no-store" }), v = (await r.text()).trim(); if (r.ok && v && v !== APP_VERSION && !G && !sessionStorage.getItem("ryori.reloaded." + v)) { sessionStorage.setItem("ryori.reloaded." + v, "1"); location.replace(location.pathname + "?v=" + Date.now()); } } catch {} })();
