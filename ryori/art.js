// 絵はすべて Canvas で描く（画像ファイルは使わない）
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rnd = (a, b) => a + Math.random() * (b - a);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function mix(a, b, t) { const x = hex(a), y = hex(b); t = clamp(t, 0, 1); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); }
export function mk(w, h, s = 2) { const c = document.createElement("canvas"); c.width = w * s; c.height = h * s; const g = c.getContext("2d"); g.scale(s, s); return [c, g]; }
export function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
export function dot(g, x, y, r, c, ry = r, rot = 0) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, rot, 0, TAU); g.fill(); }
const line = (g, c, w, pts) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 4) g.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]); g.stroke(); };

// ---------- 食材（220×140 の中に横向きに描く） ----------
export const VW = 220, VH = 140;
export const FOODS = {
  carrot: { name: "にんじん", peel: true, skin: "#e8742a", flesh: "#ff9d47", core: "#ffc27a", path: "M14 72C40 48 120 34 180 40C206 44 206 100 180 104C120 110 40 94 14 72Z" },
  potato: { name: "じゃがいも", peel: true, skin: "#b98a55", flesh: "#f7e08f", core: "#fdf0b8", path: "M40 70C38 34 80 24 116 30C156 26 190 44 186 78C184 112 146 118 108 112C70 120 42 104 40 70Z" },
  onion: { name: "たまねぎ", peel: true, skin: "#cf8a45", flesh: "#f6f3dc", core: "#dfe8b8", path: "M22 70C44 64 56 20 110 20C164 20 188 44 190 70C188 96 164 120 110 120C56 120 44 76 22 70Z" },
  tomato: { name: "トマト", skin: "#e8402f", flesh: "#f4654d", core: "#ffb08a", path: "M52 72C50 36 80 24 110 28C142 22 170 38 168 74C166 108 138 118 110 116C80 118 54 106 52 72Z" },
  cucumber: { name: "きゅうり", skin: "#3f8f3c", flesh: "#d8efb0", core: "#eef9d2", path: "M16 70C18 48 40 48 110 46C180 44 204 50 204 70C204 92 180 94 110 94C40 94 18 92 16 70Z" },
  cabbage: { name: "キャベツ", skin: "#9fd36a", flesh: "#e6f5bf", core: "#f6fbe0", path: "M34 74C30 30 74 14 114 18C160 16 190 42 188 78C186 112 150 126 110 122C70 126 38 112 34 74Z" },
  eggplant: { name: "なす", skin: "#5b2f7d", flesh: "#f1ebcd", core: "#dccf9d", path: "M44 58C80 46 116 26 156 28C194 32 206 54 202 78C196 108 160 116 126 108C94 102 70 90 44 82C34 76 34 64 44 58Z" },
  pepper: { name: "ピーマン", skin: "#3fa045", flesh: "#8fd07a", core: "#cdeeb0", path: "M48 70C44 36 70 26 92 34C112 22 150 28 170 42C192 54 190 88 170 98C150 114 112 118 92 106C70 114 48 104 48 70Z" },
  meat: { name: "おにく", raw: true, skin: "#d9534f", flesh: "#e06a62", core: "#ffd9cf", path: "M34 82C28 48 66 30 104 36C130 22 184 28 190 62C194 96 164 116 128 108C96 120 42 118 34 82Z" },
  egg: { name: "たまご", egg: true, skin: "#fbe6cf", flesh: "#ffffff", core: "#ffc02e", path: "M52 70C54 40 90 30 124 34C156 38 168 54 168 70C168 86 156 102 124 106C90 110 54 100 52 70Z" },
};
const P = {}; for (const k in FOODS) P[k] = new Path2D(FOODS[k].path);

export function paintFood(k, peeled) {
  const F = FOODS[k], [c, g] = mk(VW, VH), base = peeled ? F.flesh : F.skin, p = P[k];
  if (!peeled) { // 葉っぱ・へた
    if (k === "carrot") for (const a of [-0.55, -0.2, 0.15, 0.5]) { g.save(); g.translate(192, 72); g.rotate(a); dot(g, 14, 0, 17, a > 0 ? "#4a9b3f" : "#62b552", 5); g.restore(); }
    if (k === "pepper") { line(g, "#2f7a35", 11, [54, 70, 40, 68, 32, 58]); }
  }
  const gr = g.createLinearGradient(0, 20, 0, 120); gr.addColorStop(0, mix(base, "#ffffff", 0.22)); gr.addColorStop(0.45, base); gr.addColorStop(1, mix(base, "#5a2a10", 0.28));
  g.fillStyle = gr; g.fill(p);
  g.save(); g.clip(p);
  const dk = mix(base, "#4a2208", 0.3), lt = mix(base, "#ffffff", 0.4);
  if (k === "carrot") for (const [x, y, l] of [[50, 66, 12], [80, 90, 15], [104, 52, 14], [130, 82, 18], [160, 56, 13], [168, 92, 12]]) line(g, peeled ? lt : dk, 2, [x, y, x + 2, y + l / 2, x, y + l]);
  if (k === "potato" && !peeled) for (const [x, y] of [[70, 52], [100, 84], [128, 48], [154, 80], [84, 100], [168, 60]]) dot(g, x, y, 4, dk, 2.5, 0.4);
  if (k === "onion") for (const d of [-40, -22, 0, 22, 40]) line(g, peeled ? "#cfd9a5" : dk, 1.8, [24, 70, 110, 70 + d * 1.7, 190, 70]);
  if (k === "cucumber") { for (let i = 0; i < 26; i++) dot(g, 24 + i * 7, 54 + ((i * 17) % 34), 1.8, "#7cc268"); line(g, "#2f7431", 3, [20, 82, 110, 88, 200, 82]); }
  if (k === "cabbage") { line(g, "#eaf7cb", 7, [186, 76, 120, 74, 50, 66]); for (const [a, b] of [[150, 28], [118, 24], [88, 28], [150, 118], [118, 120], [84, 114]]) line(g, "#d7efaa", 3, [a + 18, 74, a + 8, (74 + b) / 2, a - 6, b]); line(g, "#7dba4d", 3, [44, 100, 60, 40, 118, 24]); }
  if (k === "eggplant") { g.fillStyle = "#4a8f3d"; g.beginPath(); g.moveTo(30, 50); g.lineTo(72, 44); g.lineTo(62, 58); g.lineTo(82, 68); g.lineTo(62, 78); g.lineTo(74, 98); g.lineTo(30, 90); g.fill(); }
  if (k === "pepper") { line(g, dk, 4, [60, 62, 120, 50, 180, 66]); line(g, lt, 3, [70, 52, 120, 38, 166, 52]); }
  if (k === "meat") { for (const a of [[52, 60, 90, 74, 78, 100], [96, 46, 130, 64, 116, 96], [146, 40, 150, 70, 172, 92], [70, 90, 110, 84, 140, 70]]) line(g, "#ffd9cf", 4, a); g.strokeStyle = "#fff0e6"; g.lineWidth = 13; g.stroke(p); }
  if (k === "tomato") line(g, dk, 2, [110, 30, 84, 70, 100, 114]);
  g.globalAlpha = k === "meat" ? 0.15 : 0.35; dot(g, 100, 44, 46, "#ffffff", 7, -0.08); g.globalAlpha = 1;
  g.restore();
  if (k === "tomato") for (let i = 0; i < 5; i++) { g.save(); g.translate(112, 36); g.rotate(i * TAU / 5); dot(g, 11, 0, 12, "#4c9a41", 4); g.restore(); }
  g.strokeStyle = mix(base, "#5a2a10", 0.45); g.lineWidth = 2.2; g.stroke(p);
  return c;
}
// 切り口の高さを知るため、横位置ごとの上端と下端を調べる
export function edges(k) {
  const [c, g] = mk(VW, VH, 1); g.fill(P[k]);
  const d = g.getImageData(0, 0, VW, VH).data, out = [];
  for (let x = 0; x < VW; x++) { let t = -1, b = -1; for (let y = 0; y < VH; y++) if (d[(y * VW + x) * 4 + 3] > 100) { if (t < 0) t = y; b = y; } out.push(t < 0 ? null : [t, b]); }
  return out;
}

// 切ったひとかけら。cook: 0=なま 1=ちょうどいい 2=こげ
export function piece(g, p, cook = 0, scale = 1) {
  const F = FOODS[p.k], s = p.s * scale, c = (col) => mix(mix(col, "#b8742c", clamp(cook, 0, 1) * (p.k === "meat" ? 0.62 : 0.22)), "#2a1c14", clamp(cook - 1.6, 0, 0.8));
  g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.lineJoin = "round";
  const ol = (col, w = 1.4) => { g.strokeStyle = c(col); g.lineWidth = w; g.stroke(); };
  dot(g, 1, 2.5, s, "rgba(60,30,10,.16)", s * 0.85);
  if (p.k === "egg") {
    g.fillStyle = c("#ffffff"); g.beginPath();
    for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, r = s * (1 + 0.09 * Math.sin(a * 5 + p.e) + 0.05 * Math.sin(a * 3)); g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.9); }
    g.closePath(); g.fill(); ol(cook > 0.6 ? "#e0b070" : "#e8e2d6"); dot(g, 0, 0, s * 0.42, c("#ffb920")); dot(g, -s * 0.13, -s * 0.14, s * 0.12, "#fff0b0");
  } else if (p.k === "carrot" || p.k === "eggplant" || p.k === "cucumber" || p.k === "tomato") {
    dot(g, 0, 0, s, c(F.skin)); dot(g, 0, 0, s * (p.k === "tomato" ? 0.9 : 0.82), c(F.flesh));
    if (p.k === "carrot") { dot(g, 0, 0, s * 0.42, c(F.core)); }
    if (p.k === "tomato") for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * TAU / 4); dot(g, s * 0.48, 0, s * 0.3, c("#ffa45c"), s * 0.2); dot(g, s * 0.5, 0, s * 0.08, c("#ffe9a8")); g.restore(); }
    if (p.k === "cucumber") { dot(g, 0, 0, s * 0.5, c(F.core)); for (let i = 0; i < 6; i++) dot(g, Math.cos(i * TAU / 6) * s * 0.36, Math.sin(i * TAU / 6) * s * 0.36, s * 0.1, c("#c5dd92")); }
    if (p.k === "eggplant") for (let i = 0; i < 5; i++) dot(g, Math.cos(i * 1.9) * s * 0.4, Math.sin(i * 1.9) * s * 0.4, s * 0.08, c("#b9a86c"));
  } else if (p.k === "potato") {
    rr(g, -s * 0.9, -s * 0.75, s * 1.8, s * 1.5, s * 0.4); g.fillStyle = c(F.flesh); g.fill(); ol("#d9b75c"); rr(g, -s * 0.65, -s * 0.55, s * 1.1, s * 0.4, s * 0.2); g.fillStyle = c(F.core); g.fill();
  } else if (p.k === "onion") {
    for (const r of [1, 0.66]) { g.beginPath(); g.arc(0, s * 0.35, s * r, Math.PI * 1.08, Math.PI * 1.92); g.lineCap = "round"; g.strokeStyle = c("#cfd6a2"); g.lineWidth = s * 0.36; g.stroke(); g.strokeStyle = c("#fbf9e8"); g.lineWidth = s * 0.24; g.stroke(); }
  } else if (p.k === "cabbage") {
    g.beginPath(); for (let i = 0; i <= 20; i++) { const a = i / 20 * TAU, r = s * (1 + 0.13 * Math.sin(a * 6 + p.e)); g.lineTo(Math.cos(a) * r * 1.1, Math.sin(a) * r * 0.75); } g.closePath();
    g.fillStyle = c(p.e > 3 ? "#b5de7c" : "#d9f0a8"); g.fill(); ol("#7fb850"); line(g, c("#f2fadb"), s * 0.15, [-s * 0.8, 0, 0, s * 0.12, s * 0.8, 0]);
  } else if (p.k === "pepper") {
    g.beginPath(); for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, r = s * (0.8 + 0.14 * Math.cos(a * 4)); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath();
    g.lineWidth = s * 0.42; g.strokeStyle = c("#2f8538"); g.stroke(); g.lineWidth = s * 0.24; g.strokeStyle = c("#6cc05c"); g.stroke();
  } else if (p.k === "meat") {
    g.beginPath(); for (let i = 0; i <= 14; i++) { const a = i / 14 * TAU, r = s * (1 + 0.13 * Math.sin(a * 3 + p.e)); g.lineTo(Math.cos(a) * r * 1.15, Math.sin(a) * r * 0.8); } g.closePath();
    g.fillStyle = c("#dc625a"); g.fill(); ol("#a8463c", 1.8); line(g, c("#ffd9cf"), s * 0.16, [-s * 0.7, -s * 0.1, 0, s * 0.35, s * 0.7, -s * 0.15]);
  } else if (p.k === "cheese") {
    const m = clamp(cook, 0, 1); g.globalAlpha = 0.95; rr(g, -s * (0.8 + m * 0.5), -s * (0.18 + m * 0.6), s * (1.6 + m), s * (0.36 + m * 1.2), s * (0.15 + m)); g.fillStyle = c("#ffdc6a"); g.fill();
  }
  g.restore();
}

// ---------- かざり ----------
export const TOPS = { parsley: "パセリ", sesame: "ごま", flag: "はた", heart: "ハート", mini: "ミニトマト", star: "チーズほし" };
export function topping(g, k, x, y, s = 1) {
  g.save(); g.translate(x, y); g.scale(s, s);
  if (k === "parsley") for (const [a, b, r] of [[-5, 1, 6], [5, 1, 6], [0, -6, 6.5], [0, 2, 5]]) dot(g, a, b, r, r > 6 ? "#5cb84c" : "#3f9a3a");
  if (k === "sesame") for (let i = 0; i < 9; i++) dot(g, Math.cos(i * 2.4) * (4 + i * 1.6), Math.sin(i * 2.4) * (4 + i * 1.3), 2.2, i % 3 ? "#f7e6c0" : "#4a3a30", 1.4, i);
  if (k === "flag") { line(g, "#a8794a", 2.5, [0, 6, 0, -14, 0, -34]); g.fillStyle = "#ff6f61"; g.beginPath(); g.moveTo(1, -35); g.lineTo(27, -27); g.lineTo(1, -18); g.fill(); dot(g, 9, -27, 3.4, "#fff"); }
  if (k === "heart") { g.fillStyle = "#ff8a3c"; g.strokeStyle = "#d9601c"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 10); g.bezierCurveTo(-20, -4, -9, -16, 0, -6); g.bezierCurveTo(9, -16, 20, -4, 0, 10); g.fill(); g.stroke(); }
  if (k === "mini") { dot(g, 0, 0, 10, "#ee4232"); dot(g, -3, -4, 3, "#ff9d8c", 2); for (let i = 0; i < 5; i++) { g.save(); g.translate(0, -7); g.rotate(i * TAU / 5); dot(g, 4, 0, 4.5, "#4c9a41", 1.6); g.restore(); } }
  if (k === "star") { g.fillStyle = "#ffd447"; g.strokeStyle = "#e0a51c"; g.lineWidth = 1.5; g.lineJoin = "round"; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 5.5 : 12, a = i * TAU / 10 - TAU / 4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke(); }
  g.restore();
}

// ---------- ねこ ----------
export function cat(g, x, y, s, mood = "normal", t = 0) {
  g.save(); g.translate(x, y + Math.sin(t * 2.4) * 1.5); g.scale(s, s);
  const O = "#7a5236", W = "#fffaf0", B = "#8d8a94"; g.lineWidth = 3; g.lineJoin = "round"; g.strokeStyle = O;
  g.beginPath(); g.moveTo(-42, 96); g.bezierCurveTo(-48, 40, -30, 30, 0, 30); g.bezierCurveTo(30, 30, 48, 40, 42, 96); g.closePath(); g.fillStyle = W; g.fill(); g.stroke();
  rr(g, -24, 50, 48, 50, 12); g.fillStyle = "#7cc4c0"; g.fill(); g.stroke(); rr(g, -12, 68, 24, 15, 5); g.fillStyle = "#a9dedb"; g.fill();
  for (const d of [-1, 1]) { g.beginPath(); g.moveTo(d * 46, -14); g.lineTo(d * 44, -56); g.lineTo(d * 14, -36); g.closePath(); g.fillStyle = d < 0 ? B : W; g.fill(); g.stroke(); g.beginPath(); g.moveTo(d * 40, -26); g.lineTo(d * 39, -44); g.lineTo(d * 24, -34); g.fillStyle = "#ffb7b0"; g.fill(); }
  g.beginPath(); g.ellipse(0, 0, 53, 41, 0, 0, TAU); g.fillStyle = W; g.fill(); g.save(); g.clip(); dot(g, -36, -24, 32, B, 26, 0.5); g.restore(); g.beginPath(); g.ellipse(0, 0, 53, 41, 0, 0, TAU); g.stroke();
  // ぼうし
  g.beginPath(); g.moveTo(-22, -38); g.bezierCurveTo(-46, -50, -34, -78, -14, -70); g.bezierCurveTo(-8, -88, 14, -88, 17, -70); g.bezierCurveTo(38, -76, 44, -48, 22, -38); g.closePath(); g.fillStyle = "#fff"; g.fill(); g.stroke(); rr(g, -23, -46, 46, 12, 4); g.fillStyle = "#ffd98a"; g.fill(); g.stroke();
  dot(g, -33, 12, 8, "#ffb7b0", 5); dot(g, 33, 12, 8, "#ffb7b0", 5);
  g.lineWidth = 3.2; g.lineCap = "round";
  for (const d of [-1, 1]) {
    if (mood === "happy") { g.beginPath(); g.arc(d * 20, 2, 7, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    else { const blink = Math.sin(t * 1.3) > 0.985; dot(g, d * 20, 0, 5, "#4a3020", blink ? 1 : 6.5); if (!blink) dot(g, d * 20 + 1.6, -2.5, 1.9, "#fff"); }
    line(g, O, 1.8, [d * 40, 8, d * 52, 6, d * 63, 4]); line(g, O, 1.8, [d * 40, 15, d * 52, 16, d * 62, 18]);
  }
  dot(g, 0, 8, 4, "#f0857c", 2.8);
  if (mood === "eat") { dot(g, 0, 20, 9, "#c4524a", 8 + Math.sin(t * 18) * 3); }
  else { g.lineWidth = 2.6; g.beginPath(); g.arc(-5.5, 13, 5.5, 0.1, Math.PI * 0.95); g.stroke(); g.beginPath(); g.arc(5.5, 13, 5.5, 0.05, Math.PI * 0.9); g.stroke(); }
  g.restore();
}

// ---------- できあがり ----------
const PLATES = [["#ffffff", "#8fc7e8"], ["#fff6e0", "#ff9f7a"], ["#e7f5ec", "#6fb98f"], ["#4a5568", "#7f8da5"]];
export const nPlates = PLATES.length;
export function plate(g, x, y, r, n) {
  const [a, b] = PLATES[n % nPlates]; dot(g, x, y + r * 0.08, r, "rgba(90,50,20,.18)", r * 0.94);
  dot(g, x, y, r, b); dot(g, x, y, r * 0.95, a); dot(g, x, y, r * 0.78, mix(a, "#7a5a40", 0.1)); dot(g, x, y + r * 0.015, r * 0.76, a);
  for (let i = 0; i < 20; i++) dot(g, x + Math.cos(i * TAU / 20) * r * 0.865, y + Math.sin(i * TAU / 20) * r * 0.865, r * 0.022, b);
}
export function blob(g, x, y, r, c, ry = r, k = 9, amp = 0.035) { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU, m = 1 + amp * Math.sin(a * k) + amp * Math.sin(a * 4 + 1); g.lineTo(x + Math.cos(a) * r * m, y + Math.sin(a) * ry * m); } g.fill(); }
export function dough(g, x, y, r, cook) { const c = mix(mix("#f8e3b4", "#d99a4e", cook * 0.75), "#33211a", cook - 1.6); blob(g, x, y, r, mix(c, "#7a4a1c", 0.25), r, 9, 0.012); blob(g, x, y - 1, r * 0.98, c, r * 0.98, 9, 0.012); blob(g, x, y, r * 0.85, mix(c, "#fff2cf", 0.35), r * 0.85, 9, 0.012); }
// 盛りつけた中身。pieces の位置は半径1の円の中の座標
export function food(g, d, x, y, r) {
  const { dish, pieces, cook, liquid, sauce } = d, k = r / 130;
  let at = (p) => [x + p.x * r * 0.62, y + p.y * r * 0.56];
  if (dish === "curry") {
    blob(g, x + r * 0.14, y + r * 0.05, r * 0.6, liquid, r * 0.54);
    blob(g, x - r * 0.34, y - r * 0.02, r * 0.36, "#e9dfc9", r * 0.52, 11); blob(g, x - r * 0.35, y - r * 0.05, r * 0.345, "#fffdf6", r * 0.5, 11);
    for (let i = 0; i < 34; i++) { const a = i * 2.4, q = Math.sqrt(i / 34); dot(g, x - r * 0.35 + Math.cos(a) * q * r * 0.28, y - r * 0.05 + Math.sin(a) * q * r * 0.42, 3.4 * k, "#efe6d2", 1.7 * k, a); }
    at = (p) => [x + r * 0.32 + p.x * r * 0.33, y + r * 0.05 + p.y * r * 0.42];
  } else if (dish === "soup") { dot(g, x, y, r * 0.74, mix(liquid, "#5a2a10", 0.2)); dot(g, x, y + r * 0.02, r * 0.71, liquid); }
  else if (dish === "pizza") { dough(g, x, y, r * 0.8, cook); if (sauce) blob(g, x, y, r * 0.64, sauce); at = (p) => [x + p.x * r * 0.7, y + p.y * r * 0.7]; }
  else if (sauce) { g.globalAlpha = 0.35; blob(g, x, y, r * 0.66, sauce); g.globalAlpha = 1; }
  const ps = r / 160 * (dish === "curry" ? 0.75 : 1);
  for (const p of pieces) { const [px, py] = at(p); piece(g, { ...p, x: px, y: py }, cook, ps); }
  if (sauce && dish !== "pizza") for (const p of pieces.slice(0, 14)) { const [px, py] = at(p); g.globalAlpha = 0.45; dot(g, px + 4 * k, py + 3 * k, 5 * k, sauce, 3 * k); g.globalAlpha = 1; }
  for (const t of d.tops || []) topping(g, t.k, x + t.x * r, y + t.y * r, k);
}
// メニュー用の見本
export function sample(dish) {
  const L = { salad: ["cabbage", "tomato", "cucumber", "egg"], curry: ["carrot", "potato", "meat", "onion"], stir: ["cabbage", "meat", "pepper", "carrot"], soup: ["tomato", "potato", "onion", "carrot"], pizza: ["tomato", "pepper", "meat", "eggplant"] }[dish], pieces = [];
  if (dish === "pizza") for (let i = 0; i < 50; i++) { const q = Math.sqrt(i / 50) * 0.8; pieces.push({ k: "cheese", x: Math.cos(i * 2.4) * q, y: Math.sin(i * 2.4) * q, s: 9, a: i, e: 0 }); }
  const n = dish === "pizza" ? 14 : 20;
  for (let i = 0; i < n; i++) { const q = Math.sqrt((i + 0.5) / n) * 0.85, k = L[i % 4]; if (k === "egg" && i > 4) continue; pieces.push({ k, x: Math.cos(i * 2.4) * q, y: Math.sin(i * 2.4) * q, s: k === "egg" ? 26 : 19, a: i * 1.7, e: i % 6 }); }
  return { dish, pieces, cook: dish === "salad" ? 0 : 1, liquid: dish === "curry" ? "#b06a24" : "#e2673a", sauce: dish === "pizza" ? "#d9452c" : null, tops: [{ k: "parsley", x: 0.12, y: -0.2 }] };
}
