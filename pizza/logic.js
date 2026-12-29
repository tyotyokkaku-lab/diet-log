// 切り方の計算と採点（画面なしで動く）。座標はピザの中心が 0,0
export const R = 150, M = 170, N = M * 2; // 半径、計算に使うマス目の半分、マス目の一辺
const CRUMB = 0.015; // これより小さいかけらはピース数に数えない

// 指の動き a→b から、実際に切る線を決める。
// ふつうは端から端まで。真ん中か前の切れ目で指を止めたら、そこまで
export function planCut(a, b, cuts) {
  const len = Math.hypot(b.x - a.x, b.y - a.y); if (len < 40) return null;
  const end = (p) => {
    const d = Math.hypot(p.x, p.y);
    if (d > R - 26) return { ...p, far: true };
    if (d < 24) return { x: 0, y: 0 };
    let best = null, bd = 13;
    for (const c of cuts) { const q = nearest(p, c), e = Math.hypot(p.x - q.x, p.y - q.y); if (e < bd) { bd = e; best = q; } }
    return best || { ...p, far: true };
  };
  let p = end(a), q = end(b), ux = q.x - p.x, uy = q.y - p.y; const l = Math.hypot(ux, uy); if (l < 30) return null; ux /= l; uy /= l;
  if (p.far && q.far) { // 端から端まで：真ん中のすぐそばを通るときは真ん中に合わせる
    const off = p.x * uy - p.y * ux; if (Math.abs(off) > R - 8) return null;
    if (Math.abs(off) < 9) for (const e of [p, q]) { e.x -= off * uy; e.y += off * ux; }
  }
  const reach = (e, s) => { if (!e.far) return e; const t = -(e.x * ux + e.y * uy), cx = e.x + ux * t, cy = e.y + uy * t, h = Math.sqrt(Math.max(0, M * M * 2 - cx * cx - cy * cy)); return { x: cx + ux * h * s, y: cy + uy * h * s }; };
  const A = reach(p, -1), B = reach(q, 1);
  return { x1: A.x, y1: A.y, x2: B.x, y2: B.y };
}
function nearest(p, c) { const dx = c.x2 - c.x1, dy = c.y2 - c.y1, t = Math.max(0, Math.min(1, ((p.x - c.x1) * dx + (p.y - c.y1) * dy) / (dx * dx + dy * dy))); return { x: c.x1 + dx * t, y: c.y1 + dy * t }; }

// 切れ目を壁にして塗り分け、つながっているところを1ピースにする
export function split(cuts) {
  const lab = new Int16Array(N * N), st = new Int32Array(N * N);
  for (const c of cuts) {
    const x0 = Math.max(0, Math.floor(Math.min(c.x1, c.x2) + M - 2)), x1 = Math.min(N - 1, Math.ceil(Math.max(c.x1, c.x2) + M + 2));
    const y0 = Math.max(0, Math.floor(Math.min(c.y1, c.y2) + M - 2)), y1 = Math.min(N - 1, Math.ceil(Math.max(c.y1, c.y2) + M + 2));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const p = { x: x + 0.5 - M, y: y + 0.5 - M }, q = nearest(p, c); if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 < 2.3) lab[y * N + x] = -1; }
  }
  const pieces = []; let wall = [];
  const nb = (i, f) => { const x = i % N; if (x) f(i - 1); if (x < N - 1) f(i + 1); if (i >= N) f(i - N); if (i < N * N - N) f(i + N); };
  for (let i = 0; i < N * N; i++) {
    if (lab[i] === -1) { wall.push(i); continue; } if (lab[i]) continue;
    const id = pieces.length + 1; pieces.push({ id, area: 0, x: 0, y: 0 }); let n = 0; st[n++] = i; lab[i] = id;
    while (n) nb(st[--n], (j) => { if (!lab[j]) { lab[j] = id; st[n++] = j; } });
  }
  while (wall.length) { // 壁のマスはとなりのピースに返す
    const set = [], rest = []; for (const i of wall) { let v = 0; nb(i, (j) => { if (lab[j] > 0) v = lab[j]; }); v ? set.push([i, v]) : rest.push(i); }
    if (!set.length) break; for (const [i, v] of set) lab[i] = v; wall = rest;
  }
  let sum = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x + 0.5 - M, Y = y + 0.5 - M, v = lab[y * N + x]; if (v > 0 && X * X + Y * Y < R * R) { const p = pieces[v - 1]; p.area++; p.x += X; p.y += Y; sum++; } }
  for (const p of pieces) { if (p.area) { p.x /= p.area; p.y /= p.area; } p.f = p.area / sum; p.crumb = p.f < CRUMB; }
  return { lab, pieces: pieces.filter((p) => p.area > 0) };
}
export const at = (lab, x, y) => lab[Math.floor(y + M) * N + Math.floor(x + M)];

export const targets = (o) => { if (o.t !== "ratio") return Array(o.n).fill(1 / o.n); const s = o.r.reduce((a, b) => a + b, 0); return o.r.map((v) => v / s).sort((a, b) => b - a); };

// 採点：大きさ → ピース数 → 具の数・味のまざり
export function judge(o, res, tops) {
  const want = targets(o), ps = res.pieces.filter((p) => !p.crumb).sort((a, b) => b.f - a.f), n = Math.max(want.length, ps.length);
  let e = 0; for (let i = 0; i < n; i++) e += i < want.length ? Math.abs((ps[i]?.f || 0) - want[i]) / want[i] : 1;
  e /= want.length;
  ps.forEach((p, i) => { p.err = want[i] ? (p.f - want[i]) / want[i] : 1; p.cnt = 0; p.kinds = new Set(); });
  for (const t of tops) { const p = ps.find((q) => q.id === at(res.lab, t.x, t.y)); if (p) { p.cnt++; p.kinds.add(t.k); } }
  let score = 100 * (1 - Math.max(0, e - 0.02) * 1.6), why = "";
  if (score < 92) why = "大きさに差があるよ";
  if (ps.length !== want.length) { score = Math.min(40, score); why = `${want.length}ピースの注文だったよ（いまは${ps.length}ピース）`; }
  else if (o.t === "fair") { const ok = ps.filter((p) => (p.good = p.cnt === o.k)).length / ps.length; if (ok < 1) { score *= 0.5 + 0.4 * ok; why = "のっている具の数がちがうよ"; } }
  else if (o.t === "mix") { const ok = ps.filter((p) => (p.good = p.kinds.size < 2)).length / ps.length; if (ok < 1) { score *= 0.5 + 0.4 * ok; why = "味がまざったピースがあるよ"; } }
  score = Math.max(0, Math.min(100, Math.round(score)));
  return { score, stars: starsOf(score), why, pieces: ps };
}

// ---------- 作る ----------
// ぬったところを数えるマス目。円の中のマスだけを使う
export const CELL = 12, SPREAD = R * 0.8;
export function grid() { const cells = []; for (let y = -SPREAD; y <= SPREAD; y += CELL) for (let x = -SPREAD; x <= SPREAD; x += CELL) if (x * x + y * y < SPREAD * SPREAD) cells.push({ x, y, on: false }); return cells; }
export function rub(cells, x, y, r) { return cells.filter((c) => !c.on && (c.x - x) ** 2 + (c.y - y) ** 2 < r * r && (c.on = true)); }
export const cover = (cells) => cells.filter((c) => c.on).length / cells.length;

// 注文にあわせて、のせる具と数を決める
export function plan(o, rnd = Math.random) {
  const names = Object.keys(TOPS), k = o.t === "fair" && o.n > 5 ? "olive" : names[Math.floor(rnd() * names.length)], rest = names.filter((x) => x !== k), k2 = rest[Math.floor(rnd() * rest.length)];
  if (o.t === "fair") return { k, want: { [k]: o.n * o.k } };
  if (o.t === "mix") { const n = o.n === 2 ? 3 : o.n; return { k, k2, want: { [k]: n, [k2]: n } }; }
  const n = 4 + Math.floor(rnd() * 3); return n > 4 ? { k, want: { [k]: n - 2, [k2]: 3 } } : { k, want: { [k]: n + 2 } };
}
export const GOOD = [0.42, 0.72]; // 焼きかげんのちょうどいいところ
// 作り方の点数と、いちばん直したいところ
export function judgeMake(o, m) {
  const paint = (v) => Math.min(100, Math.round(v / 0.95 * 100)), kinds = new Set([...Object.keys(m.want), ...m.tops.map((t) => t.k)]), total = Object.values(m.want).reduce((a, b) => a + b, 0);
  let miss = 0; for (const k of kinds) miss += Math.abs(m.tops.filter((t) => t.k === k).length - (m.want[k] || 0));
  let top = Math.max(0, 100 - miss / total * 100), topWhy = "具の数が注文とちがうよ";
  if (!miss && o.t === "eq") { const n = m.tops.length, d = Math.hypot(m.tops.reduce((a, t) => a + t.x, 0) / n, m.tops.reduce((a, t) => a + t.y, 0) / n); if (d > R * 0.3) { top = 75; topWhy = "具がかたよっているよ"; } }
  const off = Math.max(GOOD[0] - m.bake, m.bake - GOOD[1], 0), bake = Math.round(100 - Math.min(60, off * 220));
  const parts = [[paint(m.sauce), "ソースのぬりのこしがあるよ"], [paint(m.cheese), "チーズがたりないところがあるよ"], [top, topWhy], [bake, m.bake < GOOD[0] ? "もうすこし焼きたかったね" : "ちょっと焼きすぎたね"]];
  const low = parts.reduce((a, b) => b[0] < a[0] ? b : a);
  return { score: Math.round(parts[0][0] * 0.2 + parts[1][0] * 0.2 + parts[2][0] * 0.35 + parts[3][0] * 0.25), why: low[0] < 90 ? low[1] : "" };
}
export const starsOf = (s) => s >= 92 ? 3 : s >= 78 ? 2 : s >= 50 ? 1 : 0;

// ---------- 注文 ----------
const E = (n, g) => ({ t: "eq", n, g }), F = (n, k) => ({ t: "fair", n, k }), X = (n) => ({ t: "mix", n }), Q = (...r) => ({ t: "ratio", r, n: r.length });
const DAYS = [
  [E(2, 1), E(4, 1), E(4), E(6, 1), E(6)],
  [E(4), E(3, 1), E(8, 1), E(3), E(8)],
  [E(6), F(2, 3), E(3), F(4, 2), E(8)],
  [X(2), E(6), Q(2, 1, 1), X(4), F(3, 2)],
  [E(5, 1), Q(2, 1, 1), F(6, 1), X(4), E(5)],
];
export function orders(day) {
  if (DAYS[day - 1]) return DAYS[day - 1].map((o) => ({ ...o }));
  const pool = [E(3), E(5), E(6), E(8), E(10), F(3, 2), F(4, 2), F(4, 3), F(5, 2), F(6, 2), X(4), X(6), Q(2, 1, 1), Q(3, 2, 1), Q(4, 2, 1, 1), Q(2, 2, 1, 1), Q(3, 1, 1, 1)], out = [];
  while (out.length < 5) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out;
}
export const TOPS = { salami: ["サラミ", 17], mushroom: ["きのこ", 17], olive: ["オリーブ", 11], tomato: ["トマト", 14], shrimp: ["エビ", 16] };

// 具の置き場所。fair と mix は「正しい切り方」が必ず1つはあるように置く
export function layout(o, rnd = Math.random) {
  const tops = [], names = Object.keys(TOPS), pick = () => names[Math.floor(rnd() * names.length)], phi = rnd() * Math.PI * 2;
  const put = (k, a0, a1, rmin, sr) => {
    const tr = sr || TOPS[k][1];
    for (let i = 0; i < 400; i++) {
      const r = rmin + rnd() * (R * 0.76 - rmin), m = a1 - a0 >= 6.28 ? 0 : Math.asin(Math.min(1, (tr + 4) / r)); if (m * 2 >= a1 - a0) continue;
      const a = a0 + m + rnd() * (a1 - a0 - 2 * m), x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (tops.every((t) => Math.hypot(t.x - x, t.y - y) > tr + TOPS[t.k][1] + (i < 250 ? 5 : -3))) { tops.push({ k, x, y, rot: rnd() * 6.28 }); return; }
    }
  };
  if (o.t === "fair") { const k = o.n > 5 ? "olive" : pick(), w = Math.PI * 2 / o.n; for (let i = 0; i < o.n; i++) for (let j = 0; j < o.k; j++) put(k, phi + i * w, phi + (i + 1) * w, 38); return { tops, k, phi }; }
  if (o.t === "mix") { const a = pick(); let b; do b = pick(); while (b === a); for (let j = 0; j < 6; j++) { put(a, phi, phi + Math.PI, 30); put(b, phi + Math.PI, phi + Math.PI * 2, 30); } return { tops, k: a, k2: b, phi }; }
  const a = pick(), b = rnd() < 0.5 ? pick() : a; for (let j = 0; j < 12; j++) put(j % 2 ? a : b, 0, Math.PI * 2, 20);
  return { tops, k: a, phi };
}
