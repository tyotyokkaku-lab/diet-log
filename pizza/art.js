// 絵はすべて Canvas で描く（画像ファイルは使わない）
import { R, M, TOPS } from "./logic.js?v=2026-12-29b";
export const TAU = Math.PI * 2, INK = "#4a2a2a";
export function mk(w, h, s = 2) { const c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s); const g = c.getContext("2d"); g.scale(s, s); return [c, g]; }
export function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
export function el(g, x, y, rx, ry = rx, rot = 0) { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); }
const ink = (g, w = 2.4, c = INK) => { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = g.lineCap = "round"; g.stroke(); };
const fill = (g, c) => { g.fillStyle = c; g.fill(); };
function blob(g, r, amp, seed) { g.beginPath(); for (let i = 0; i < 180; i++) { const a = i / 180 * TAU, q = r + amp * (Math.sin(a * 5 + seed) + 0.7 * Math.sin(a * 9 + seed * 2.3) + 0.5 * Math.sin(a * 17 + seed * 4.1)); g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); }

// ---------- 具 ----------
export function topping(g, k, x, y, rot = 0, s = 1) {
  g.save(); g.translate(x, y); g.scale(s, s);
  el(g, 1.5, 3, TOPS[k][1], TOPS[k][1] * 0.95); fill(g, "rgba(120,50,20,.28)"); g.rotate(rot);
  if (k === "salami") {
    el(g, 0, 0, 17, 16.4); fill(g, "#b5302a"); ink(g, 2.2); el(g, 0, 0, 13.4, 12.8); fill(g, "#d14a3a");
    for (const [a, b, r] of [[-6, -4, 2], [4, -7, 1.6], [7, 3, 2.1], [-2, 5, 1.7], [-8, 4, 1.2], [1, -1, 1.3]]) { el(g, a, b, r, r * 0.8); fill(g, "#ef9a80"); }
    g.beginPath(); g.arc(0, 0, 11, 3.5, 4.6); ink(g, 2, "rgba(255,225,200,.6)");
  } else if (k === "mushroom") {
    g.beginPath(); g.moveTo(-16, 1); g.bezierCurveTo(-16, -18, 16, -18, 16, 1); g.bezierCurveTo(15, 7, 7, 6, 5, 3); g.bezierCurveTo(4, 8, 6, 12, 6, 14); g.quadraticCurveTo(0, 18, -6, 14); g.bezierCurveTo(-6, 12, -4, 8, -5, 3); g.bezierCurveTo(-7, 6, -15, 7, -16, 1); g.closePath(); fill(g, "#f3e3cb"); ink(g, 2.2);
    g.beginPath(); g.moveTo(-10, -1); g.bezierCurveTo(-8, -9, 8, -9, 10, -1); ink(g, 2.4, "#b98f6c");
  } else if (k === "olive") {
    el(g, 0, 0, 11, 10.4); fill(g, "#54603a"); ink(g, 2.2); el(g, 0, 0, 4.4); fill(g, "#e9b64e"); ink(g, 1.8); g.beginPath(); g.arc(0, 0, 7.8, 3.4, 4.8); ink(g, 1.8, "#93a266");
  } else if (k === "tomato") {
    el(g, 0, 0, 14, 13.4); fill(g, "#e0432e"); ink(g, 2.2); for (let i = 0; i < 3; i++) { g.save(); g.rotate(i * TAU / 3); el(g, 0, -6.4, 4.6, 3.6); fill(g, "#f59a63"); el(g, -1.4, -6.6, 1, 1.5); fill(g, "#ffe3a0"); el(g, 1.6, -6.2, 1, 1.5); fill(g, "#ffe3a0"); g.restore(); }
  } else {
    g.beginPath(); g.arc(0, 0, 11, -2.7, 1.5); ink(g, 13, INK); g.beginPath(); g.arc(0, 0, 11, -2.7, 1.5); ink(g, 8.6, "#ff9c7c");
    for (const a of [-2, -1.2, -0.4, 0.4, 1.1]) { g.beginPath(); g.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); g.lineTo(Math.cos(a) * 14, Math.sin(a) * 14); ink(g, 1.8, "#ffe0d0"); }
    g.beginPath(); g.moveTo(0, 12); g.lineTo(-9, 8); g.lineTo(-9, 17); g.closePath(); fill(g, "#e4553c"); ink(g, 2);
  }
  g.restore();
}

// ---------- ピザ ----------
const rd = (a, b) => a + Math.random() * (b - a);
export const layer = (res) => { const [c, g] = mk(M * 2, M * 2, res); g.translate(M, M); return [c, g]; };
function crust(g, seed, cs, n) {
  blob(g, R - 1, 0.9, seed); const q = g.createRadialGradient(0, 0, R * 0.78, 0, 0, R); [0, 0.35, 0.75, 1].forEach((p, i) => q.addColorStop(p, cs[i])); fill(g, q);
  g.save(); g.clip(); for (let i = 0; i < n; i++) { const a = rd(0, TAU), r = R * rd(0.87, 0.98); el(g, Math.cos(a) * r, Math.sin(a) * r, rd(2, 9), rd(1.5, 4), a + TAU / 4); fill(g, Math.random() < 0.6 ? "rgba(140,70,25,.28)" : "rgba(255,232,180,.5)"); } g.restore();
  blob(g, R - 1, 0.9, seed); ink(g, 3);
}
export function dough(seed, res) { // 焼く前の生地
  const [c, g] = layer(res); crust(g, seed, ["#f3dfb9", "#fbeed2", "#f4e0ba", "#dcbc8a"], 0); el(g, 0, 0, R * 0.86); ink(g, 2, "rgba(170,120,70,.35)");
  for (let i = 0; i < 40; i++) { const a = rd(0, TAU), r = R * Math.sqrt(Math.random()) * 0.9; el(g, Math.cos(a) * r, Math.sin(a) * r, rd(1, 5), rd(1, 3), rd(0, 3)); fill(g, "rgba(255,255,255,.6)"); } return c;
}
export function sauceDab(g, seed, x0, y0, x, y) {
  g.save(); blob(g, R * 0.845, 1.8, seed + 2); g.clip(); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x + 0.1, y); ink(g, 58, "#bf3c26");
  for (let i = 0; i < 2; i++) { const a = rd(0, TAU), r = rd(0, 22); el(g, x + Math.cos(a) * r, y + Math.sin(a) * r, rd(2, 7), rd(1, 3), rd(0, 3)); fill(g, i ? "rgba(232,104,72,.5)" : "rgba(140,35,25,.3)"); } g.restore();
}
export function cheeseDab(g, mask, seed, x, y) { // g は焼く前の見た目、mask は焼いたあとに溶けるところ
  g.save(); blob(g, R * 0.8, 2.6, seed + 5); g.clip();
  for (let i = 0; i < 4; i++) { const a = rd(0, 3.14), l = rd(6, 11), X = x + rd(-9, 9), Y = y + rd(-9, 9), dx = Math.cos(a) * l, dy = Math.sin(a) * l; g.beginPath(); g.moveTo(X - dx, Y - dy); g.quadraticCurveTo(X + rd(-4, 4), Y + rd(-4, 4), X + dx, Y + dy); ink(g, 5.4, "#b98a35"); ink(g, 3.6, i % 2 ? "#ffe59a" : "#f9d26c"); }
  g.restore(); el(mask, x, y, 15); fill(mask, "#000");
}
// made を渡すと、自分でぬったソースとチーズで焼きあがる
export function pizza(lay, half, res = 2, made = null) {
  const [c, main] = layer(res), seed = made ? made.seed : Math.random() * 9; let g = main;
  crust(g, seed, ["#d18a3e", "#f3c57a", "#e3a04d", "#b9692c"], 46);
  if (made) { el(g, 0, 0, R * 0.86); fill(g, "#efc684"); g.drawImage(made.sauce, -M, -M, M * 2, M * 2); } else { blob(g, R * 0.845, 1.8, seed + 2); fill(g, "#bf3c26"); ink(g, 1.6, "#8f2b1f"); }
  const cheese = (base, hi, toast) => {
    blob(g, R * 0.8, 2.6, seed + 5); fill(g, base); g.save(); g.clip();
    for (let i = 0; i < 40; i++) { const a = rd(0, TAU), r = R * 0.76 * Math.sqrt(Math.random()); el(g, Math.cos(a) * r, Math.sin(a) * r, rd(8, 22), rd(5, 13), rd(0, 3)); fill(g, hi); }
    for (let i = 0; i < 24; i++) { const a = rd(0, TAU), r = R * 0.78 * Math.sqrt(Math.random()); el(g, Math.cos(a) * r, Math.sin(a) * r, rd(3, 10), rd(2, 6), rd(0, 3)); fill(g, toast); }
    for (let i = 0; i < 34; i++) { const a = rd(0, TAU), r = R * 0.78 * Math.sqrt(Math.random()); el(g, Math.cos(a) * r, Math.sin(a) * r, rd(1, 3.6), rd(0.8, 2), rd(0, 3)); fill(g, "rgba(191,60,38,.75)"); }
    g.restore();
  };
  let melt; if (made) [melt, g] = layer(res);
  cheese("#f5c65a", "rgba(255,226,140,.6)", "rgba(208,120,40,.42)");
  if (half) { g.save(); g.beginPath(); g.arc(0, 0, R, lay.phi + Math.PI, lay.phi + TAU); g.closePath(); g.clip(); cheese("#a9bf5c", "rgba(208,220,130,.6)", "rgba(80,110,40,.4)"); g.restore(); }
  if (made) { g.globalCompositeOperation = "destination-in"; g.drawImage(made.cheese, -M, -M, M * 2, M * 2); g = main; g.drawImage(melt, -M, -M, M * 2, M * 2); }
  for (const t of lay.tops) topping(g, t.k, t.x, t.y, t.rot);
  for (let i = 0; i < 40; i++) { const a = rd(0, TAU), r = R * 0.78 * Math.sqrt(Math.random()); g.save(); g.translate(Math.cos(a) * r, Math.sin(a) * r); g.rotate(rd(0, 3)); g.fillStyle = "#4f7a35"; g.fillRect(-2, -0.8, 4, 1.6); g.restore(); }
  return c;
}
// 焼きかげん（lv は 0〜1、ちょうどいいときは色を変えない）
export function browning(lv, good) { return lv < good[0] ? `rgba(255,243,212,${((good[0] - lv) * 1.1).toFixed(2)})` : lv > good[1] ? `rgba(45,22,14,${((lv - good[1]) * 2.3).toFixed(2)})` : null; }
export function tint(c, col) { if (!col) return; const g = c.getContext("2d"); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-atop"; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); g.restore(); }
// 切れ目を入れたピザ
export function cutPizza(base, cuts, res) {
  const c = document.createElement("canvas"); c.width = c.height = base.width; const g = c.getContext("2d"); g.drawImage(base, 0, 0); g.scale(res, res); g.translate(M, M); g.lineCap = "round";
  const ln = (w, s) => { g.strokeStyle = s; g.lineWidth = w; for (const k of cuts) { g.beginPath(); g.moveTo(k.x1, k.y1); g.lineTo(k.x2, k.y2); g.stroke(); } };
  g.globalCompositeOperation = "source-atop"; ln(8.5, "rgba(110,45,25,.55)"); g.globalCompositeOperation = "destination-out"; ln(4.4, "#000");
  return c;
}
export function pieceImage(cut, lab, id) {
  const n = M * 2, m = document.createElement("canvas"); m.width = m.height = n; const h = m.getContext("2d"), d = h.createImageData(n, n); for (let i = 0; i < n * n; i++) if (lab[i] === id) d.data[i * 4 + 3] = 255; h.putImageData(d, 0, 0);
  const c = document.createElement("canvas"); c.width = c.height = cut.width; const g = c.getContext("2d"); g.drawImage(cut, 0, 0); g.globalCompositeOperation = "destination-in"; g.imageSmoothingEnabled = false; g.drawImage(m, 0, 0, c.width, c.height); return c;
}

// ---------- お店 ----------
export const CLOTHS = { mint: ["ミント", "#8fc9bd", "#f6efdc", 0], sun: ["レモン", "#f2cb59", "#fff6dd", 300], sky: ["そらいろ", "#86b7dd", "#f3f4ee", 600], grape: ["ぶどう", "#8a76b3", "#efe6ee", 1000] };
export const CUTTERS = { red: ["トマト", "#d9482f", "#e3e6ea", 0], teal: ["うみ", "#1f8a88", "#e3e6ea", 300], cat: ["くろねこ", "#3b3340", "#d5d3de", 700], gold: ["ゴールド", "#d79a1c", "#ffe07a", 1500] };
export function cloth(g, k, x, y, w, h, s = 46) { const [, a, b] = CLOTHS[k]; g.fillStyle = b; g.fillRect(x, y, w, h); g.fillStyle = a; for (let j = 0; j * s < h; j++) for (let i = 0; i * s < w; i++) if ((i + j) % 2) g.fillRect(x + i * s, y + j * s, Math.min(s, w - i * s), Math.min(s, h - j * s)); }
export function board(g, x, y, r) {
  g.save(); g.translate(x, y); el(g, 4, 10, r, r); fill(g, "rgba(60,30,30,.25)");
  el(g, 0, 0, r, r); fill(g, "#b57a4a"); ink(g, 3); g.clip();
  for (let i = -7; i < 8; i++) { g.beginPath(); g.moveTo(-r, i * r / 7); g.bezierCurveTo(-r / 3, i * r / 7 + 6, r / 3, i * r / 7 - 6, r, i * r / 7 + 2); ink(g, 1.6, "rgba(90,45,25,.3)"); }
  el(g, 0, 0, r - 7, r - 7); ink(g, 2, "rgba(255,225,180,.35)"); g.restore();
}
export function cutter(g, x, y, ang, roll, k, s = 1) {
  const [, col, steel] = CUTTERS[k]; g.save(); g.translate(x, y); g.scale(s, s); g.rotate(ang);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -54); ink(g, 15); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -54); ink(g, 10, "#b9bec8");
  rr(g, -12, -122, 24, 72, 12); fill(g, col); ink(g, 3); g.beginPath(); g.moveTo(-5, -110); g.lineTo(-5, -70); ink(g, 4, "rgba(255,255,255,.4)");
  if (k === "cat") for (const a of [-1, 1]) { g.beginPath(); g.moveTo(a * 11, -114); g.lineTo(a * 11, -131); g.lineTo(a * 1, -121); g.closePath(); fill(g, col); ink(g, 3); }
  el(g, 0, 0, 27); fill(g, steel); ink(g, 3); el(g, 0, 0, 21); ink(g, 1.6, "rgba(74,42,42,.3)");
  g.save(); g.rotate(roll); for (let i = 0; i < 3; i++) { g.rotate(TAU / 3); el(g, 0, -13, 3); fill(g, "rgba(74,42,42,.3)"); } g.restore();
  el(g, 0, 0, 7); fill(g, col); ink(g, 2.4); g.restore();
}

export function ladle(g, x, y) {
  g.save(); g.translate(x, y); g.beginPath(); g.moveTo(14, -14); g.lineTo(66, -92); ink(g, 13); g.beginPath(); g.moveTo(14, -14); g.lineTo(66, -92); ink(g, 8, "#b9bec8");
  el(g, 0, 0, 25, 22); fill(g, "#d5d9e0"); ink(g, 3); el(g, 0, 0, 18, 15); fill(g, "#bf3c26"); ink(g, 2); el(g, -5, -5, 6, 3, -0.5); fill(g, "rgba(255,190,160,.6)"); g.restore();
}
export function pinch(g, x, y, t) { // ふりかけるチーズ
  g.save(); g.translate(x, y - 30); for (let i = 0; i < 9; i++) { const p = (t * 2.6 + i / 9) % 1, X = Math.sin(i * 7.3) * 24, Y = p * 40; g.beginPath(); g.moveTo(X - 5, Y - 3); g.lineTo(X + 5, Y + 3); ink(g, 5.4, "#b98a35"); ink(g, 3.4, "#ffe59a"); }
  for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 5 + i * 1.1; g.beginPath(); g.moveTo(Math.cos(a) * r - 7, Math.sin(a) * r * 0.6 - 12); g.lineTo(Math.cos(a) * r + 7, Math.sin(a) * r * 0.6 - 7); ink(g, 6.4, "#b98a35"); ink(g, 4.2, i % 2 ? "#ffe59a" : "#f9d26c"); } g.restore();
}
export function tub(g, k, w, h) { rr(g, 2, 2, w - 4, h - 4, 9); fill(g, "#cfd5da"); ink(g, 2.4); rr(g, 7, 7, w - 14, h - 14, 5); fill(g, "#77808c"); ink(g, 1.8); g.save(); g.clip(); for (const [i, [x, y]] of [[0.25, 0.3], [0.74, 0.3], [0.5, 0.52], [0.24, 0.76], [0.76, 0.78]].entries()) topping(g, k, x * w, y * h, i * 1.7, 0.72); g.restore(); }
export function oven(g, t) { // 中心が 0,0、だいたい 340×300
  rr(g, -168, -146, 336, 270, 26); fill(g, "#b4553c"); ink(g, 3.4);
  g.save(); g.clip(); for (let j = 0; j < 8; j++) for (let i = -5; i < 5; i++) { rr(g, i * 44 + (j % 2) * 22, -146 + j * 34, 41, 31, 5); g.strokeStyle = "rgba(74,42,42,.28)"; g.lineWidth = 2; g.stroke(); } g.restore();
  rr(g, -140, -124, 280, 226, 60); fill(g, "#3a1f1f"); ink(g, 3.4); g.save(); g.clip();
  const q = g.createRadialGradient(0, 40, 20, 0, 40, 170); q.addColorStop(0, "#ff9d3c"); q.addColorStop(1, "rgba(120,30,20,0)"); g.globalAlpha = 0.75 + Math.sin(t * 7) * 0.1; fill(g, "#3a1f1f"); g.fillStyle = q; g.fillRect(-140, -124, 280, 226);
  g.globalAlpha = 1; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const h = 34 + Math.sin(t * 9 + i * 2 + s) * 9, x = s * (122 - i * 13); g.beginPath(); g.moveTo(x - 11, 104); g.quadraticCurveTo(x - 9, 104 - h * 0.6, x, 104 - h); g.quadraticCurveTo(x + 11, 104 - h * 0.5, x + 11, 104); fill(g, i % 2 ? "#ffd05a" : "#f2742e"); } g.restore();
}

// ---------- お客さん ----------
export const GUESTS = [
  { n: "くまさん", c: "#a8693f", b: "#e6c49a", ear: "round", w: "#3f7f8c" }, { n: "うさぎさん", c: "#f4eee6", b: "#ffffff", ear: "long", w: "#dd7f8f" },
  { n: "ねこさん", c: "#8c8794", b: "#ece8ea", ear: "tri", w: "#e0a52e" }, { n: "かえるさん", c: "#7fb457", b: "#dcebb0", ear: "frog", w: "#c8553d" },
  { n: "きつねさん", c: "#e08a3c", b: "#fff1dc", ear: "tri", w: "#4d7a4a" }, { n: "いぬさん", c: "#e2bd8a", b: "#fff4e0", ear: "flop", w: "#5b6fa8" }, { n: "ペンギンさん", c: "#3f4c63", b: "#f7f3ea", ear: "none", w: "#d9a02e" },
];
export function guest(g, k, x, y, s, mood = "wait", t = 0) { // y は首の下（カウンターの線）
  const o = GUESTS[k]; g.save(); g.translate(x, y); g.scale(s, s); const hop = mood === "happy" ? -Math.abs(Math.sin(t * 7)) * 9 : 0; g.translate(0, hop);
  rr(g, -44, -26, 88, 90, 34); fill(g, o.w); ink(g, 3);
  const head = -66; g.translate(0, head); g.rotate(mood === "sad" ? 0.08 : Math.sin(t * 1.6) * 0.03);
  const pair = (f) => { for (const a of [-1, 1]) { g.save(); g.scale(a, 1); f(); g.restore(); } };
  if (o.ear === "round") pair(() => { el(g, 36, -34, 16); fill(g, o.c); ink(g, 3); el(g, 36, -33, 8); fill(g, o.b); });
  if (o.ear === "long") pair(() => { el(g, 20, -62, 12, 34, 0.14); fill(g, o.c); ink(g, 3); el(g, 20, -60, 5.5, 24, 0.14); fill(g, "#f4b6b8"); });
  if (o.ear === "tri") pair(() => { g.beginPath(); g.moveTo(14, -38); g.lineTo(44, -62); g.lineTo(48, -18); g.closePath(); fill(g, o.c); ink(g, 3); g.beginPath(); g.moveTo(27, -38); g.lineTo(40, -50); g.lineTo(42, -29); g.closePath(); fill(g, o.b); });
  if (o.ear === "frog") pair(() => { el(g, 24, -36, 15); fill(g, o.c); ink(g, 3); });
  el(g, 0, 0, 52, 43); fill(g, o.c); ink(g, 3);
  if (o.ear === "none") { g.save(); el(g, 0, 0, 50.5, 41.5); g.clip(); pair(() => { el(g, 18, 8, 25, 27); fill(g, o.b); }); g.restore(); }
  else { el(g, 0, 15, 24, 18); fill(g, o.b); }
  if (o.ear === "flop") pair(() => { el(g, 48, -4, 12, 27, -0.25); fill(g, "#a8703f"); ink(g, 3); });
  const ey = o.ear === "frog" ? -36 : -6, ex = o.ear === "frog" ? 24 : 22, blink = mood === "wait" && t % 3.4 < 0.12;
  pair(() => {
    if (mood === "happy" || blink) { g.beginPath(); g.arc(ex, ey + (blink ? -2 : 3), 6, blink ? 0.3 : Math.PI + 0.2, blink ? Math.PI - 0.3 : TAU - 0.2); ink(g, 3.4); }
    else { el(g, ex, ey, 4.6, 5.8); fill(g, INK); el(g, ex + 1.4, ey - 2, 1.6); fill(g, "#fff"); }
    if (mood === "sad") { g.beginPath(); g.moveTo(ex - 8, ey - 9); g.lineTo(ex + 6, ey - 13 + 8); ink(g, 3); }
    el(g, 35, 10, 7, 4.6); fill(g, "rgba(235,110,100,.45)");
  });
  if (o.ear === "none") { g.beginPath(); g.moveTo(-10, 4); g.quadraticCurveTo(0, -3, 10, 4); g.lineTo(0, 14); g.closePath(); fill(g, "#f0a030"); ink(g, 2.4); }
  else if (o.ear !== "frog") { el(g, 0, 6, 5.5, 4); fill(g, INK); }
  g.beginPath(); if (mood === "happy") { g.moveTo(-11, 16); g.quadraticCurveTo(0, 19, 11, 16); g.quadraticCurveTo(8, 31, 0, 31); g.quadraticCurveTo(-8, 31, -11, 16); fill(g, "#b83a35"); ink(g, 2.6); }
  else if (mood === "sad") { g.arc(0, 28, 9, Math.PI + 0.4, TAU - 0.4); ink(g, 3); } else { g.arc(-5, 15, 5, 0.1, Math.PI - 0.1); g.moveTo(10, 15.5); g.arc(5, 15, 5, 0.1, Math.PI - 0.1); ink(g, 2.8); }
  g.restore();
}
