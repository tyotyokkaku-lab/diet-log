// プリンセスの絵（すべてSVGの文字列）。座標は 400×640 の紙。画面にも、しゃしんにも同じ関数を使う
const hx = (c) => (c.length === 4 ? c = "#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : 0, [1, 3, 5]).map((i) => parseInt(c.slice(i, i + 2), 16));
export const mix = (a, b, t) => { const p = hx(a), q = hx(b); return "#" + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
const lt = (c, t = 0.45) => mix(c, "#ffffff", t), dk = (c, t = 0.25) => mix(c, "#4a1f4f", t);
const range = (n) => [...Array(n).keys()];
const P = (d, f, x = "") => `<path d="${d}" fill="${f}" ${x}/>`;
const L = (d, s, w, x = "") => `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const C = (x, y, r, f, o = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${o}/>`;
const E = (x, y, a, b, f, o = "") => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${f}" ${o}/>`;
const at = (x, y, s, r, body) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${body}</g>`;
const flip = (s) => `<g transform="translate(400 0) scale(-1 1)">${s}</g>`, both = (s) => s + flip(s);
const out = (c, w = 1.6) => `stroke="${dk(c, 0.38)}" stroke-width="${w}" stroke-linejoin="round"`;

// ---------- 小さな形 ----------
export const star = (r, f, o = "") => P("M" + range(10).map((i) => { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.48 : r; return `${(Math.cos(a) * q).toFixed(1)} ${(Math.sin(a) * q).toFixed(1)}`; }).join("L") + "Z", f, o);
export const heart = (r, f, o = "") => P(`M0 ${r * 0.9}C${-r * 1.7} ${-r * 0.2} ${-r * 0.8} ${-r * 1.3} 0 ${-r * 0.45}C${r * 0.8} ${-r * 1.3} ${r * 1.7} ${-r * 0.2} 0 ${r * 0.9}Z`, f, o);
export const twinkle = (r, f, o = "") => P(`M0 ${-r}Q${r * 0.14} ${-r * 0.14} ${r} 0Q${r * 0.14} ${r * 0.14} 0 ${r}Q${-r * 0.14} ${r * 0.14} ${-r} 0Q${-r * 0.14} ${-r * 0.14} 0 ${-r}Z`, f, o);
export const flower = (r, f, m = "#ffd75e", o = "") => range(5).map((i) => `<ellipse cx="0" cy="${-r * 0.58}" rx="${r * 0.42}" ry="${r * 0.5}" fill="${f}" transform="rotate(${i * 72})" ${o}/>`).join("") + C(0, 0, r * 0.3, m);
const bow = (r, c) => `<g ${out(c, 1.3)}>${P(`M0 0L${-r * 0.5} ${r * 1.15}L${-r * 0.1} ${r * 0.95}Z M0 0L${r * 0.5} ${r * 1.15}L${r * 0.1} ${r * 0.95}Z`, dk(c, 0.12))}${P(`M0 0C${-r * 0.4} ${-r * 0.8} ${-r * 1.2} ${-r * 0.7} ${-r} 0C${-r * 1.2} ${r * 0.7} ${-r * 0.4} ${r * 0.6} 0 0C${r * 0.4} ${-r * 0.8} ${r * 1.2} ${-r * 0.7} ${r} 0C${r * 1.2} ${r * 0.7} ${r * 0.4} ${r * 0.6} 0 0Z`, c)}${E(0, 0, r * 0.22, r * 0.26, lt(c, 0.25))}</g>`;
const gem = (r, c) => C(0, 0, r, c, out(c, 1)) + C(-r * 0.3, -r * 0.35, r * 0.32, "#fff", 'opacity=".85"');
const pearls = (pts, r) => pts.map(([x, y]) => C(x, y, r, "#fffaf2", 'stroke="#d9c3b0" stroke-width=".8"') + C(x - r * 0.3, y - r * 0.3, r * 0.3, "#fff")).join("");
const arc = (n, x0, y0, cx, cy, x1, y1) => range(n).map((i) => { const t = i / (n - 1), u = 1 - t; return [u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1].map((v) => +v.toFixed(1)); });

// ---------- かみ ----------
const STRAY = [[136, 120, 96, 96], [131, 145, 92, 140], [128, 175, 94, 188], [150, 90, 122, 52], [178, 77, 164, 34], [205, 74, 214, 30], [232, 80, 254, 42], [254, 98, 292, 66], [266, 122, 308, 108], [270, 150, 310, 156], [272, 182, 306, 204], [122, 230, 84, 246], [278, 232, 318, 250], [116, 290, 78, 306], [284, 292, 322, 312]];
export const strayAt = STRAY.map((s) => [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2]);
const strays = (list, c) => list.map((i) => { const [a, b, x, y] = STRAY[i], nx = (y - b) * 0.2, ny = (a - x) * 0.2; return P(`M${a - nx * 0.6} ${b - ny * 0.6}Q${(a + x) / 2 + nx} ${(b + y) / 2 + ny} ${x} ${y}Q${(a + x) / 2 + nx * 1.7} ${(b + y) / 2 + ny * 1.7} ${a + nx} ${b + ny}Z`, c, out(c, 1.2)); }).join("");
function hairBack(s, f, c) {
  const o = out(c), d = dk(c, 0.18);
  const base = P("M133 158C116 56 284 56 267 158C264 178 250 184 200 184C150 184 136 178 133 158Z", d, o);
  if (s === "long") return P("M134 140C118 62 282 62 266 140C286 200 270 250 296 318C312 362 286 396 256 376C240 398 216 392 200 380C184 392 160 398 144 376C114 396 88 362 104 318C130 250 114 200 134 140Z", d, o) + both(L("M136 200C130 260 116 300 122 356M150 230C146 290 138 320 146 366", lt(c, 0.15), 3, 'opacity=".5"'));
  if (s === "twin") return base + both(P("M148 112C92 74 56 140 74 204C84 244 48 280 78 330C92 336 86 312 100 300C130 278 132 238 126 204C120 166 124 138 148 112Z", f, o) + L("M128 116C86 122 84 180 94 220C100 256 72 280 80 314M136 122C108 140 104 180 110 216C114 250 96 270 92 288", d, 2, 'opacity=".7"'));
  if (s === "bun") return C(200, 58, 34, f, o) + L("M174 60C180 34 220 34 226 60M182 70C190 48 212 48 218 72M190 78C196 64 206 64 210 78", d, 2.2, 'opacity=".7"') + base;
  if (s === "bob") return P("M132 150C112 56 288 56 268 150C284 186 282 214 268 232C250 246 236 236 232 224L168 224C164 236 150 246 132 232C118 214 116 186 132 150Z", d, o);
  if (s === "pony") return P("M232 82C296 44 338 108 318 176C308 214 344 250 316 318C304 328 308 300 296 290C262 262 270 214 274 180C278 142 262 112 232 82Z", f, o) + L("M252 84C304 84 312 140 300 184C292 226 322 250 314 296M256 100C290 118 292 160 286 194C282 232 300 250 304 272", d, 2, 'opacity=".7"') + base;
  return base; // braid
}
function hairFront(s, f, c, tie) {
  const o = out(c), d = dk(c, 0.2);
  const straight = "M136 170C118 58 282 58 264 170C262 158 260 148 255 136Q243 143 229 134Q215 143 200 134Q185 143 171 134Q157 143 145 136C140 148 138 158 136 170Z", swept = "M136 172C118 58 282 58 264 172C262 146 250 124 228 104C212 126 176 138 152 134C144 144 139 156 136 172Z", part = "M136 172C118 58 282 58 264 172C262 146 240 124 200 100C160 124 138 146 136 172Z";
  let r = P(s === "twin" || s === "bob" ? straight : s === "bun" || s === "braid" ? part : swept, f, o);
  r += s === "twin" || s === "bob" ? L("M171 134Q170 118 176 104M200 134V108M229 134Q230 118 224 104", d, 1.8, 'opacity=".55"') : s === "bun" || s === "braid" ? L("M200 100V80M186 108Q160 118 146 142M214 108Q240 118 254 142", d, 1.8, 'opacity=".55"') : L("M228 104Q218 90 206 84M214 114Q196 104 188 88M196 124Q166 118 150 126M236 112Q252 122 258 142", d, 1.8, 'opacity=".55"');
  r += L("M152 106Q172 87 192 84", lt(c, 0.65), 6, 'opacity=".6"');
  const lock = P("M139 138C128 160 130 190 138 214C143 206 146 190 144 172C143 160 144 150 146 140Z", f, o);
  if (s === "long") r += both(P("M139 138C126 166 134 200 124 236C118 262 128 284 142 296C140 276 152 262 150 236C150 204 143 178 147 142Z", f, o) + L("M138 170C142 210 132 240 136 270", d, 1.6, 'opacity=".5"'));
  if (s === "twin" || s === "bun" || s === "pony") r += both(lock);
  if (s === "twin") r += at(136, 112, 1, -35, bow(15, tie)) + at(264, 112, 1, 35, bow(15, tie));
  if (s === "bun") r += L("M172 82Q200 94 228 82", tie, 7) + pearls(arc(7, 172, 82, 200, 94, 228, 82), 2.6);
  if (s === "pony") r += at(254, 86, 1, 38, bow(15, tie));
  if (s === "braid") r += both(range(6).map((i) => { const x = 136 - i * 1.6, y = 206 + i * 21; return P(`M${x} ${y - 14}C${x - 19} ${y - 10} ${x - 14} ${y + 10} ${x} ${y + 15}C${x + 14} ${y + 10} ${x + 19} ${y - 10} ${x} ${y - 14}Z`, f, o) + L(`M${x} ${y - 9}Q${x - 7} ${y} ${x} ${y + 10}M${x} ${y - 9}Q${x + 7} ${y} ${x} ${y + 10}`, d, 1.3, 'opacity=".55"'); }).join("") + P("M126 330C114 344 118 356 126 366C136 356 138 344 128 330Z", f, o) + at(127, 329, 1, 0, bow(12, tie)));
  return r;
}

// ---------- どれす ----------
const BODICE = "M157 257Q176 250 185 266Q200 277 215 266Q224 250 243 257C242 285 235 305 229 329L171 329C165 305 158 285 157 257Z";
const scal = (x0, x1, y, n, d) => { const w = (x1 - x0) / n; return range(n).map((i) => `Q${(x0 + w * (i + 0.5)).toFixed(1)} ${y + d} ${(x0 + w * (i + 1)).toFixed(1)} ${y}`).join(""); };
function dress(k, c, id, pat) {
  const f = `url(#${id}d)`, o = out(c), D = dk(c, 0.2), l = lt(c, 0.5), w = lt(c, 0.78);
  const cloth = (d) => P(d, f, o) + (pat ? P(d, `url(#${id}p)`) : "");
  const puff = both(cloth("M176 254C160 238 132 246 131 270C130 288 146 295 160 290C172 284 180 268 176 254Z") + L("M142 262Q148 272 144 286M156 254Q160 268 156 288", D, 1.5, 'opacity=".5"') + L("M137 287Q148 297 163 290", w, 4));
  const sash = (y = 326, t = l) => P(`M169 ${y - 6}Q200 ${y + 4} 231 ${y - 6}L232 ${y + 7}Q200 ${y + 17} 168 ${y + 7}Z`, t, o);
  const trim = L("M158 258Q176 251 185 267Q200 278 215 267Q224 251 242 258", w, 4);
  if (k === "ball") return { front: cloth("M172 326C130 346 80 440 64 584Q98 606 132 592Q166 610 200 594Q234 610 268 592Q302 606 336 584C320 440 270 346 228 326Z") + L("M132 592Q138 520 152 470M200 594V460M268 592Q262 520 248 470M98 594Q104 540 116 490M302 594Q296 540 284 490", D, 2, 'opacity=".4"') + P("M172 328C140 346 100 408 86 476Q124 496 150 452Q182 486 200 446Q218 486 250 452Q276 496 314 476C300 408 260 346 228 328Z", w, `opacity=".9" ${o}`) + L("M88 473Q124 491 150 448Q182 481 200 441Q218 481 250 448Q276 491 312 473", l, 3) + at(150, 452, 1, 0, bow(15, c)) + at(250, 452, 1, 0, bow(15, c)) + pearls(range(5).flatMap((i) => [[98 + i * 51, 574 + (i % 2) * 6]]), 3.4) + cloth(BODICE) + trim + L("M200 276V322M184 268Q184 300 188 322M216 268Q216 300 212 322", D, 1.4, 'opacity=".45"') + sash() + at(200, 331, 1, 0, bow(13, c)), over: puff };
  if (k === "frill") return { front: [4, 3, 2, 1, 0].map((i) => { const y = 382 + i * 52, h = 52 + i * 19, t = 32 + i * 17, x0 = 200 - h, x1 = 200 + h, q = `M${200 - t} ${y - 62}L${x0} ${y}${scal(x0, x1, y, 5 + i, 15)}L${200 + t} ${y - 62}Z`; return (i % 2 ? P(q, w, o) : cloth(q)) + L(`M${x0} ${y - 2}${scal(x0, x1, y - 2, 5 + i, 15)}`, i % 2 ? c : w, 3.5) + range(4 + i).map((j) => { const x = x0 + (x1 - x0) / (5 + i) * (j + 1); return L(`M${x} ${y}L${(200 + (x - 200) * 0.86).toFixed(1)} ${y - 26}`, D, 1.4, 'opacity=".35"'); }).join(""); }).join("") + cloth(BODICE) + trim + sash(326, c) + at(200, 262, 1, 0, bow(12, w)), over: both(L("M152 262Q132 266 128 282Q136 280 140 288Q148 282 154 290Q160 280 170 282", w, 1) + P("M172 254C150 246 130 262 126 282Q134 280 139 288Q147 281 154 290Q160 281 172 284Z", w, o)) };
  if (k === "fairy") { const pt = (a, len, col, wd = 34) => `<g transform="rotate(${a} 200 322)">${P(`M200 318C${200 - wd} ${322 + len * 0.45} ${200 - wd} ${322 + len * 0.78} 200 ${322 + len}C${200 + wd} ${322 + len * 0.78} ${200 + wd} ${322 + len * 0.45} 200 318Z`, col, o)}${L(`M200 340V${322 + len * 0.8}`, D, 1.5, 'opacity=".35"')}</g>`; const g = "#8cc474"; return { front: [-34, 34, -12, 12].map((a) => pt(a, 226, D, 40)).join("") + [-44, 44, -23, 23, 0].map((a) => pt(a, 204, f, 42) + (pat ? pt(a, 204, `url(#${id}p)`, 42) : "")).join("") + [-40, 40, -14, 14].map((a) => pt(a, 92, g, 17)).join("") + cloth(BODICE) + trim + sash(326, lt(g, 0.2)) + at(200, 268, 1, 0, flower(11, w)) + at(182, 328, 1, 0, flower(9, l)) + at(200, 332, 1, 0, flower(11, w)) + at(218, 328, 1, 0, flower(9, l)), over: both(P("M176 252C150 236 130 252 122 278C142 292 164 286 176 252Z", g, out(g)) + P("M178 254C160 248 146 258 142 278C158 286 172 276 178 254Z", f, o)) }; }
  if (k === "tutu") return { legs: 1, front: [3, 2, 1, 0].map((i) => { const y = 432 - i * 17, x = 92 + i * 9; return P(`M172 322C150 330 ${x + 8} ${y - 50} ${x} ${y}${scal(x, 400 - x, y, 9 - i, 17)}C${392 - x} ${y - 50} 250 330 228 322Z`, i % 2 ? w : f, `opacity=".93" ${o}`) + (pat && !(i % 2) ? P(`M172 322C150 330 ${x + 8} ${y - 50} ${x} ${y}${scal(x, 400 - x, y, 9 - i, 17)}C${392 - x} ${y - 50} 250 330 228 322Z`, `url(#${id}p)`) : ""); }).join("") + range(9).map((i) => L(`M${180 + i * 5} 338L${132 + i * 17} 382`, D, 1.3, 'opacity=".3"')).join("") + cloth(BODICE) + trim + sash() + at(200, 294, 1, 0, heart(9, w)), over: both(P("M170 252C152 246 136 256 133 274Q146 284 160 278Q172 270 170 252Z", w, `opacity=".92" ${o}`)) };
  if (k === "umi") return { front: P("M172 498C140 540 96 566 74 600Q106 588 126 604Q148 588 170 606Q186 592 200 608Q214 592 230 606Q252 588 274 604Q294 588 326 600C304 566 260 540 228 498Z", w, o) + L("M180 510Q150 560 126 600M190 512Q178 560 170 602M200 512V604M210 512Q222 560 230 602M220 510Q250 560 274 600", c, 2, 'opacity=".6"') + cloth("M172 324C140 356 146 440 170 508Q200 522 230 508C254 440 260 356 228 324Z") + `<g fill="none" stroke="${w}" stroke-width="2" opacity=".7">${range(9).map((r) => { const y = 356 + r * 17, h = [38, 44, 46, 46, 44, 41, 37, 33, 29][r], n = r % 2 ? 4 : 5; return `<path d="M${200 - h} ${y}${scal(200 - h, 200 + h, y, n, 13)}"/>`; }).join("")}</g>` + cloth(BODICE) + trim + sash(326, "#ffe3a3") + pearls(arc(11, 170, 328, 200, 342, 230, 328), 3.4) + at(200, 270, 1, 0, P("M0 12C-20 6 -20 -12 -9 -13Q-5 -18 0 -15Q5 -18 9 -13C20 -12 20 6 0 12Z", "#fff1d6", out("#f0bf9a", 1.2)) + L("M0 10V-12M0 10L-9 -9M0 10L9 -9", "#e8b48f", 1.3)), over: both(P("M172 254C150 244 128 258 118 286Q132 282 140 292Q150 280 172 278Z", w, `opacity=".9" ${o}`)) };
  if (k === "kimono") { const obi = mix(c, "#ffd35c", 0.72), blooms = [[150, 420, 15], [232, 470, 18], [168, 520, 19], [226, 556, 13], [150, 566, 11], [238, 400, 10], [190, 458, 9]]; return { back: at(200, 312, 1, 0, bow(52, obi)), front: cloth("M158 250L242 250L250 330C256 420 258 520 254 596Q200 606 146 596C142 520 144 420 150 330Z") + P("M146 580Q200 590 254 580L254 597Q200 607 146 597Z", D) + L("M228 250C196 300 190 460 176 598", D, 2.4, 'opacity=".6"') + blooms.map(([x, y, r], i) => at(x, y, 1, i * 31, flower(r, i % 3 ? "#ffffff" : lt(obi, 0.3), "#ff9db0"))).join("") + P("M164 249L204 296L236 249L226 247L200 278L174 247Z", "#fff", out(c, 1.2)) + P("M157 250L200 305L243 250L236 248L201 292L164 248Z", D, out(c, 1.2)) + P("M150 298Q200 308 250 298L252 350Q200 360 148 350Z", obi, out(obi)) + L("M149 316Q200 326 251 316M149 334Q200 344 251 334", lt(obi, 0.6), 2) + L("M149 325Q200 335 251 325", "#e8557a", 6) + at(200, 330, 1, 0, flower(9, "#fff", "#e8557a")), over: both(P("M170 250C150 252 138 268 126 300L106 344L82 452Q102 472 134 462L146 356L164 312Z", f, o) + (pat ? P("M170 250C150 252 138 268 126 300L106 344L82 452Q102 472 134 462L146 356L164 312Z", `url(#${id}p)`) : "") + P("M85 440Q104 458 136 448L134 463Q102 473 82 453Z", D) + at(116, 420, 1, 10, flower(14, "#fff", "#ff9db0")) + at(128, 372, 1, 40, flower(9, lt(obi, 0.3), "#ff9db0"))) }; }
  // ふだんぎ（はじめの服）
  const b = "#d9c6ad", bo = out(b); return { front: P("M172 322C150 380 122 480 112 570Q156 586 200 580Q244 586 288 570C278 480 250 380 228 322Z", b, bo) + P("M157 250Q200 262 243 250C242 285 235 305 229 330L171 330C165 305 158 285 157 250Z", b, bo) + P("M178 332C168 400 158 460 154 526Q200 538 246 526C242 460 232 400 222 332Z", "#f6eee0", out("#e6d9c4", 1.2)) + at(222, 470, 1, 12, `<rect x="-14" y="-14" width="28" height="28" rx="3" fill="#a9bfd0" stroke="#7b93a6" stroke-width="2" stroke-dasharray="4 3"/>`) + at(136, 540, 1, -10, `<rect x="-12" y="-12" width="24" height="24" rx="3" fill="#dba9a0" stroke="#a9746c" stroke-width="2" stroke-dasharray="4 3"/>`) + P("M168 322Q200 332 232 322L233 334Q200 344 167 334Z", "#a98c6c") + P("M176 250Q200 276 224 250Q212 246 200 254Q188 246 176 250Z", "#f6eee0", bo), over: both(L("M160 264C146 288 134 316 124 342", dk(b, 0.38), 25) + L("M160 264C146 288 134 316 124 342", b, 22) + L("M118 336L132 344", "#f6eee0", 7)) };
}
const PAT = {
  dot: (c) => [26, C(6, 6, 3.4, c) + C(19, 19, 3.4, c)], hosi: (c) => [40, at(11, 11, 1, 10, star(6.5, c)) + at(31, 31, 1, -12, star(5, c))],
  heart: (c) => [38, at(10, 10, 1, -10, heart(5.5, c)) + at(29, 29, 1, 10, heart(5.5, c))], hana: (c) => [44, at(12, 12, 1, 0, flower(8.5, c)) + at(34, 34, 1, 30, flower(7, c))],
  kira: (c) => [44, at(10, 12, 1, 0, twinkle(8, c)) + at(33, 32, 1, 0, twinkle(10, c)) + C(30, 8, 1.6, c) + C(12, 34, 1.6, c)],
};

// ---------- かざり ----------
function head(k, a) {
  const G = "#ffd257", o = out("#e0a52c", 1.4);
  if (k === "tiara") return P("M156 103Q157 84 152 74Q166 86 172 84Q176 66 184 62Q188 72 192 74Q194 56 200 42Q206 56 208 74Q212 72 216 62Q224 66 228 84Q234 86 248 74Q243 84 244 103Q200 82 156 103Z", G, o) + at(200, 70, 1, 0, gem(6.5, a)) + at(179, 81, 1, 0, gem(4.2, a)) + at(221, 81, 1, 0, gem(4.2, a)) + pearls([[152, 73], [184, 60], [200, 40], [216, 60], [248, 73], [162, 95], [238, 95], [186, 88], [214, 88]], 3);
  if (k === "crown") return P("M158 98L148 44L176 68L200 32L224 68L252 44L242 98Q200 80 158 98Z", G, o) + P("M158 98Q200 80 242 98L241 86Q200 68 159 86Z", dk(G, 0.12)) + at(200, 78, 1, 0, gem(6, a)) + at(174, 83, 1, 0, gem(4, "#fff")) + at(226, 83, 1, 0, gem(4, "#fff")) + at(200, 32, 1, 0, gem(6, a)) + at(148, 44, 1, 0, gem(5, a)) + at(252, 44, 1, 0, gem(5, a));
  if (k === "ribbon") return at(200, 78, 1, 0, bow(40, a));
  if (k === "hana") return arc(9, 140, 124, 200, 44, 260, 124).map(([x, y], i) => at(x + 8, y + 7, 1, 40, E(0, 0, 9, 4, "#8cc474")) + at(x, y, 1, i * 25, flower(i % 2 ? 10 : 14, i % 2 ? "#fff" : a))).join("");
  if (k === "neko") return both(P("M146 108Q138 66 146 46Q168 54 184 80Q162 88 146 108Z", a, out(a)) + P("M152 94Q148 72 151 60Q164 66 173 80Q160 86 152 94Z", lt(a, 0.7))) + at(238, 88, 1, 20, bow(14, G));
  return "";
}
function neck(k, a) {
  const G = "#f3bd3f";
  if (k === "pearl") return pearls(arc(13, 176, 238, 200, 268, 224, 238), 3.7);
  if (k === "heart") return L("M180 236Q200 262 220 236", G, 2) + at(200, 253, 1, 0, heart(8, a, out(a, 1.2))) + C(197, 250, 1.8, "#fff");
  if (k === "gem") return L("M172 240Q200 266 228 240", G, 4) + [[182, 248, 4], [218, 248, 4], [190, 252, 4], [210, 252, 4]].map(([x, y, r]) => at(x, y, 1, 0, gem(r, "#fff"))).join("") + at(200, 257, 1, 0, gem(8, a));
  if (k === "ribbon") return L("M186 228Q200 235 214 228", a, 6) + at(200, 234, 1, 0, bow(13, a));
  if (k === "star") return L("M180 236Q200 262 220 236", G, 2) + at(200, 253, 1, 0, star(9, G, out(G, 1.2))) + at(187, 246, 1, 0, star(4.5, a)) + at(213, 246, 1, 0, star(4.5, a));
  return "";
}
function ear(k, a) {
  const G = "#f3bd3f", p = { pearl: pearls([[0, 4]], 5.5), heart: at(0, 7, 1, 0, heart(7, a, out(a, 1.1))), gem: at(0, 2, 1, 0, gem(3.5, G)) + P("M0 6C-8 18 -6 25 0 25C6 25 8 18 0 6Z", a, out(a, 1.1)) + C(-2, 18, 1.7, "#fff"), star: at(0, 7, 1, 0, star(8, G, out(G, 1.1))), hana: at(0, 5, 1, 0, flower(9, a)) }[k];
  return p ? both(at(141, 184, 1, 0, p)) : "";
}
function back(k, a, id) {
  if (k === "wing") return `<g opacity=".88">${both(P("M186 262C150 170 60 130 34 172C20 210 70 262 186 276Z", `url(#${id}w)`, out(a)) + P("M186 276C120 268 58 300 66 344C84 376 150 340 188 284Z", `url(#${id}w)`, out(a)) + L("M176 260C130 206 80 176 52 180M176 268C130 244 90 224 58 220M176 280C140 290 100 310 84 336", "#fff", 2.4) + C(66, 196, 4, "#fff") + C(92, 326, 4, "#fff"))}</g>`;
  if (k === "angel") return both(P("M184 262C160 190 90 150 40 164C52 178 40 184 36 196C54 200 46 210 50 222C68 222 64 236 74 244C90 240 92 256 104 260C130 254 150 290 184 288Z", "#fff", out("#cfd8ec")) + L("M60 182C104 180 146 214 168 250M66 210C104 208 136 230 158 256M88 238C112 236 134 248 152 264", "#cfd8ec", 2));
  if (k === "cape") return P("M160 250C110 330 70 480 52 602Q200 640 348 602C330 480 290 330 240 250Z", a, out(a)) + P("M52 602Q200 640 348 602L344 584Q200 622 56 584Z", "#fff", out("#d8cfd0", 1.2)) + range(9).map((i) => E(74 + i * 31.5, 598 + 14 * (1 - ((i - 4) / 4) ** 2), 2.6, 4.5, "#4a3a44")).join("");
  if (k === "bow") return at(200, 330, 1, 0, bow(76, a));
  return "";
}
function hand(k, a) { // 右手(286,360)に持つもの
  const G = "#ffd257";
  if (k === "wand") return L("M280 378L314 272", dk(G, 0.3), 7) + L("M280 378L314 272", "#fff3c9", 4.4) + at(320, 254, 1, 14, star(27, G, out("#e0a52c")) + star(13, a)) + at(350, 222, 1, 0, twinkle(12, "#fff")) + at(292, 222, 1, 0, twinkle(8, "#fff"));
  if (k === "flower") return P("M284 384L262 340L322 336L296 384Z", "#fff", out(a)) + [[266, 330], [290, 336], [316, 330], [276, 312], [304, 312], [290, 296]].map(([x, y], i) => at(x + 9, y + 8, 1, 45, E(0, 0, 12, 5, "#8cc474")) + at(x, y, 1, i * 20, flower(17, i % 2 ? "#fff" : a))).join("") + at(290, 374, 1, 0, bow(13, a));
  if (k === "fan") return at(290, 356, 1, 22, P("M0 14L-62 -44A76 76 0 0 1 62 -44Z", a, out(a)) + P("M-62 -44A76 76 0 0 1 62 -44L52 -34A62 62 0 0 0 -52 -34Z", "#fff", 'opacity=".75"') + range(6).map((i) => L(`M0 14L${-48 + i * 19.2} ${-48 - 13 * (1 - ((i - 2.5) / 2.5) ** 2)}`, "#fff", 1.8, 'opacity=".8"')).join("") + at(0, -34, 1, 0, flower(13, "#fff")) + C(0, 13, 4, G));
  if (k === "bear") { const b = "#c98f5c", o = out(b); return C(276, 326, 9, b, o) + C(316, 326, 9, b, o) + E(296, 384, 21, 25, b, o) + E(278, 400, 9, 11, b, o) + E(314, 400, 9, 11, b, o) + E(320, 376, 8, 13, b, o + ' transform="rotate(-30 320 376)"') + E(296, 384, 12, 15, lt(b)) + C(296, 342, 25, b, o) + E(296, 350, 11, 8.5, lt(b, 0.6)) + C(287, 339, 2.8, "#4a2c20") + C(305, 339, 2.8, "#4a2c20") + E(296, 346, 3.6, 2.6, "#4a2c20") + L("M291 352Q296 356 301 352", "#4a2c20", 1.5) + at(296, 366, 1, 0, bow(11, a)); }
  if (k === "bag") return L("M272 372Q290 332 308 372", G, 4) + P("M262 370H318L324 410Q290 420 256 410Z", a, out(a)) + P("M262 370H318L314 390Q290 402 266 390Z", lt(a, 0.35), out(a, 1.2)) + at(290, 393, 1, 0, heart(7, G, out("#e0a52c", 1)));
  return "";
}

// ---------- かお ----------
function face(D, id) {
  const s = D.skin, m = D.mk, e = D.eye, ol = out(s, 1.5), lash = "#4a2b3a";
  let r = both(E(141, 170, 8, 11, s, ol) + E(142, 171, 4, 6, dk(s, 0.12))) + P("M142 140C142 88 258 88 258 140C260 184 228 216 200 216C172 216 140 184 142 140Z", s, ol);
  // ほっぺ・まぶた（ぬった濃さで濃くなる）
  r += [[160, 187], [240, 187]].map(([x, y], i) => E(x, y, 17, 12, `url(#${id}c)`, `opacity="${(0.35 + m.cheek.a[i] * 0.65).toFixed(2)}"`)).join("");
  const eye = (i) => {
    const x0 = 172; let q = "";
    if (m.lid.a[i] > 0) q += `<g opacity="${(m.lid.a[i] * 0.9).toFixed(2)}">${P("M152 160C151 138 166 131 178 135C190 139 192 150 191 158C184 146 164 144 152 160Z", `url(#${id}l)`)}</g>`;
    q += `<g class="open">${P("M157 163C158 148 168 143 175 143.5C184 144 189 153 188 164C187 175 181 180 172 180C163 180 157 174 157 163Z", "#fff")}<clipPath id="${id}k${i}"><path d="M157 163C158 148 168 143 175 143.5C184 144 189 153 188 164C187 175 181 180 172 180C163 180 157 174 157 163Z"/></clipPath><g clip-path="url(#${id}k${i})">${E(x0 + 1, 164, 13.4, 17.5, `url(#${id}e)`)}${E(x0 + 1, 164, 6.6, 9.5, "#2d1a2e")}${E(x0 + 1, 175, 8, 4.5, lt(e, 0.6), 'opacity=".75"')}</g></g>`;
    const len = 1 + m.lash[i] * 0.9;
    q += `<g class="open">${P("M153 162C156 146 168 139 177 140C186 141 191 150 190 160C186 148 178 145.5 172 146C164 147 158 152 153 162Z", lash)}${L(`M155 158l${-5 * len} ${-2.6 * len}M158.5 152l${-4.6 * len} ${-4.6 * len}M164 146.500l${-2.8 * len} ${-5.4 * len}`, lash, 1.8 + m.lash[i] * 0.4)}${m.lash[i] > 0.15 ? L(`M171 142l${-0.6 * len} ${-5 * len}M179 142l${1.6 * len} ${-4.5 * len}M160 176l${-3 * len} ${2 * len}`, lash, 1.7) : ""}</g>`;
    q += `<g class="shut" display="none">${L("M154 164Q172 178 189 164M156 168l-5 3M163 172l-3 5M172 173.500v5", lash, 3)}</g>`; return q;
  };
  r += eye(0) + flip(eye(1));
  r += `<g class="open">${[[178, 157], [234, 157]].map(([x, y]) => C(x, y, 4.6, "#fff") + C(x - 9, y + 13, 2.2, "#fff", 'opacity=".9"')).join("")}</g>`;
  r += L("M198 183Q200 186 203 183", dk(s, 0.35), 2);
  const la = m.lip.a, lc = mix("#e58b8b", m.lip.c, Math.min(1, la * 1.2)), lip = 1 + la * 0.25;
  r += at(200, 198, lip, 0, P("M-12 -2.500Q-5 -5 0 -2.500Q5 -5 12 -2.500Q7 7.5 0 7.500Q-7 7.5 -12 -2.500Z", lc) + P("M-9 -1.200Q0 1.5 9 -1.200Q5 3.2 0 3.200Q-5 3.2 -9 -1.200Z", la > 0.25 ? "#fff" : "#fff6f4") + L("M-13 -3Q0 1 13 -3", dk(lc, 0.35), 1.5) + (la > 0.5 ? L("M-3 5.200Q0 6 3 5.2", "#fff", 1.6, 'opacity=".8"') : ""));
  r += D.dirt.map((d) => `<g opacity="${d.a}">${E(d.x, d.y, d.r, d.r * 0.7, "#8a6a50", 'opacity=".5"')}${E(d.x + d.r * 0.4, d.y - 3, d.r * 0.5, d.r * 0.4, "#6d5140", 'opacity=".5"')}${L(`M${d.x - d.r} ${d.y + 3}l${d.r * 0.9} 4`, "#6d5140", 2, 'opacity=".5"')}</g>`).join("");
  r += D.gl.map(([x, y, c], i) => at(x, y, 1, 0, twinkle(3.4 + (i % 3) * 1.3, c === "#ffffff" ? c : lt(c, 0.2)) + C(4, 4, 0.9, "#fff"))).join("");
  r += D.st.map(([x, y, k, c]) => at(x, y, 1, 0, k === 0 ? heart(6, c, 'stroke="#fff" stroke-width="1.6"') : k === 1 ? star(7.5, c, 'stroke="#fff" stroke-width="1.6"') : flower(8, c, "#fff", 'stroke="#fff" stroke-width=".7"'))).join("");
  return r;
}
export const bubble = (x, y, r) => C(x, y, r, "#fff", 'opacity=".88" stroke="#a9d6ee" stroke-width="1.2"') + C(x - r * 0.3, y - r * 0.35, r * 0.24, "#cbeafa");

// ---------- ひとりぶん ----------
export function princess(D, id = "a") {
  const s = D.skin, c = D.hc, hf = `url(#${id}h)`, dr = dress(D.ds, D.dc, id, D.dp && D.ds !== "plain"), ol = dk(s, 0.38);
  const pt = PAT[D.dp]?.(lt(D.dc, 0.72)), grad = (n, a, b, x = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}${n}" ${x}><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  const defs = `<defs>${grad("d", lt(D.dc, 0.18), dk(D.dc, 0.08))}${grad("h", lt(c, 0.14), dk(c, 0.06), 'gradientUnits="userSpaceOnUse" x1="0" y1="60" x2="0" y2="330"')}${grad("e", dk(D.eye, 0.4), lt(D.eye, 0.25))}${grad("w", lt(D.ac, 0.75), lt(D.ac, 0.3))}${grad("l", D.mk.lid.c, lt(D.mk.lid.c, 0.25))}<radialGradient id="${id}c"><stop offset="0" stop-color="${D.mk.cheek.a[0] + D.mk.cheek.a[1] ? D.mk.cheek.c : "#f7a8a0"}"/><stop offset=".5" stop-color="${D.mk.cheek.a[0] + D.mk.cheek.a[1] ? D.mk.cheek.c : "#f7a8a0"}" stop-opacity=".6"/><stop offset="1" stop-color="${D.mk.cheek.c}" stop-opacity="0"/></radialGradient>${pt ? `<pattern id="${id}p" width="${pt[0]}" height="${pt[0]}" patternUnits="userSpaceOnUse">${pt[1]}</pattern>` : ""}</defs>`;
  const leg = dr.legs ? "#fff3f1" : s, shoe = D.ds === "plain" ? "#a98c6c" : D.dc;
  const legs = both(L("M184 330V584", dk(leg, 0.3), 21) + L("M184 330V584", leg, 18) + (dr.legs ? L("M175 552L193 566M193 552L175 566M175 534L193 548M193 534L175 548", shoe, 3) : "") + P("M172 580Q184 590 196 580C198 600 194 612 180 612C166 612 164 602 172 580Z", shoe, out(shoe)));
  const arm = L("M161 264C146 288 134 318 122 348", ol, 18) + L("M161 264C146 288 134 318 122 348", s, 15.2);
  const palm = P("M126 340C116 340 108 350 109 362C110 374 122 376 126 366C131 368 134 356 131 346Z", s, `stroke="${ol}" stroke-width="1.5"`);
  return defs + E(200, 610, 120, 14, "#5a2f56", 'opacity=".16"') + back(D.back, D.ac, id) + (dr.back || "") + hairBack(D.hs, hf, c) + legs
    + P("M187 200V232Q184 246 160 251L156 275H244L240 251Q216 246 213 232V200Z", s, `stroke="${ol}" stroke-width="1.5"`) + P("M187 213Q200 226 213 213V222Q200 234 187 222Z", dk(s, 0.14)) + dr.front + both(arm) + dr.over + both(palm)
    + neck(D.neck, D.ac) + face(D, id) + hairFront(D.hs, hf, c, D.ac) + both(L("M157 135Q168 127 181 131", dk(c, 0.4), 2.6, 'opacity=".7"')) + strays(D.mess, c) + ear(D.ear, D.ac) + head(D.head, D.ac) + hand(D.hand, D.ac) + (D.hand !== "none" ? flip(P("M112 356C108 366 116 376 124 370C128 362 122 354 112 356Z", s, `stroke="${ol}" stroke-width="1.4"`)) : "");
}

// ---------- ばしょ（x -300〜700, y -200〜840 まで描く） ----------
const R = (x, y, w, h, f, o = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${o}/>`;
const rnd = (i, n) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5; return v - Math.floor(v); };
export function scene(k, id = "a") {
  const G = (a, b) => `<defs><linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>` + R(-300, -200, 1000, 1040, `url(#${id}bg)`);
  if (k === "siro") return G("#fff0d2", "#f7cfa4") + [-190, -30, 130, 290, 450].map((x) => P(`M${x} 480V190A70 78 0 0 1 ${x + 140} 190V480Z`, "#a9c8ee", 'stroke="#e8b45c" stroke-width="7"') + P(`M${x + 4} 470V380Q${x + 60} 350 ${x + 136} 390V470Z`, "#8db98a") + L(`M${x + 70} 114V480M${x} 260H${x + 140}M${x} 370H${x + 140}`, "#e8b45c", 4) + P(`M${x - 14} 110H${x + 154}V130Q${x + 70} 200 ${x - 14} 130Z`, "#c94b68") + P(`M${x - 16} 120C${x + 20} 240 ${x + 16} 380 ${x - 6} 484H${x - 16}Z M${x + 156} 120C${x + 120} 240 ${x + 124} 380 ${x + 146} 484H${x + 156}Z`, "#d95f7b")).join("") + R(-300, 480, 1000, 360, "#e9b98a") + range(9).map((i) => P(`M${-300 + i * 125} 480L${-520 + i * 180} 840H${-430 + i * 180}L${-238 + i * 125} 480Z`, "#f5d5ad")).join("") + R(-300, 474, 1000, 10, "#e8b45c") + E(200, 616, 190, 34, "#d95f7b") + E(200, 616, 170, 27, "#ee8ba0") + L("M200 -200V6", "#e8b45c", 5) + L("M120 20Q200 70 280 20M150 14Q200 40 250 14", "#e8b45c", 6) + [120, 150, 200, 250, 280].map((x, i) => C(x, i === 2 ? 6 : 8, 20, "#fff6c8", 'opacity=".55"') + E(x, 8, 5, 9, "#fffbe0")).join("");
  if (k === "hana") return G("#aee0ff", "#fff6d8") + C(330, 60, 44, "#fff3b0") + C(330, 60, 62, "#fff3b0", 'opacity=".4"') + [[40, 60, 1], [-150, 140, 1.3], [500, 150, 1.2]].map(([x, y, z]) => at(x, y, z, 0, C(-30, 6, 20, "#fff") + C(0, -6, 28, "#fff") + C(32, 6, 20, "#fff") + R(-44, 6, 90, 20, "#fff", 'rx="10"'))).join("") + E(40, 560, 330, 170, "#a9d98c") + E(430, 580, 340, 180, "#93cc7c") + R(-300, 560, 1000, 280, "#86c270") + range(64).map((i) => { const y = 470 + (i / 64) * 330, x = -260 + rnd(i, 1) * 920; return L(`M${x} ${y}v16`, "#5fa052", 3) + at(x, y, 0.7 + (y - 460) / 330, rnd(i, 2) * 70, flower(12, ["#ff9dbb", "#fff", "#ffc65c", "#c3a2f2", "#ff7d86"][i % 5])); }).join("");
  if (k === "hosi") return G("#2a2560", "#8a63b8") + range(70).map((i) => at(-280 + rnd(i, 3) * 960, -180 + rnd(i, 4) * 680, 1, 0, i % 5 ? C(0, 0, 1 + rnd(i, 5) * 1.8, "#fff") : twinkle(6 + rnd(i, 6) * 8, "#fff3b8"))).join("") + P("M330 30A44 44 0 1 0 372 92A36 36 0 1 1 330 30Z", "#ffe9a0") + P("M-300 520V430H-60V360L-40 320L-20 360V420H20V300L45 250L70 300V430H330V310L355 262L380 310V420H420V370L440 330L460 370V430H700V840H-300Z", "#3c2f74", 'opacity=".8"') + [[45, 330], [355, 340], [-40, 384], [440, 390]].map(([x, y]) => P(`M${x - 6} ${y + 12}V${y}A6 7 0 0 1 ${x + 6} ${y}V${y + 12}Z`, "#ffe08a")).join("") + E(200, 640, 420, 130, "#b99be0") + range(9).map((i) => C(-160 + i * 90, 560 + (i % 2) * 26, 56, "#cdb6ee")).join("") + R(-300, 600, 1000, 240, "#cdb6ee");
  if (k === "umi") return G("#8fe0ee", "#1f7fb5") + range(5).map((i) => P(`M${-160 + i * 160} -200L${-220 + i * 150} 700H${-120 + i * 170}L${-100 + i * 160} -200Z`, "#fff", 'opacity=".13"')).join("") + P("M-300 590Q-100 540 100 580T500 570T700 590V840H-300Z", "#f8e2b4") + [[10, 590, "#ff8b8b"], [392, 584, "#ffb0d0"], [-140, 600, "#c79bf0"], [520, 600, "#ff9c6b"]].map(([x, y, c]) => L(`M${x} ${y}V${y - 90}M${x} ${y - 30}Q${x - 34} ${y - 44} ${x - 32} ${y - 82}M${x} ${y - 44}Q${x + 32} ${y - 56} ${x + 32} ${y - 100}`, c, 13)).join("") + both([[44, 200, "#ffd35c", 1], [-40, 330, "#ff9ac0", 1.2], [66, 420, "#ffa95c", 0.8]].map(([x, y, c, z]) => at(x, y, z, 0, P("M-22 0L-40 -13V13Z", c) + E(0, 0, 25, 16, c) + P("M-4 -15Q6 14 -2 15", "#fff", 'opacity=".5"') + C(12, -4, 3.5, "#3a2540"))).join("")) + range(22).map((i) => C(-200 + rnd(i, 7) * 800, -80 + rnd(i, 8) * 600, 4 + rnd(i, 9) * 9, "#fff", 'opacity=".35" stroke="#fff" stroke-width="1.5"')).join("") + at(98, 616, 1.2, 12, star(16, "#ff9a76", out("#ff9a76"))) + at(330, 622, 1, -10, P("M0 14C-24 8 -22 -14 -10 -15Q-5 -20 0 -17Q5 -20 10 -15C22 -14 24 8 0 14Z", "#fff1e6", out("#f0bfae")));
  if (k === "niji") return G("#c9b6ff", "#ffe0ef") + ["#ff9aa8", "#ffc48a", "#fff0a0", "#b6ecb0", "#a6d6ff", "#d0b4ff"].map((c, i) => `<circle cx="200" cy="470" r="${370 - i * 22}" fill="none" stroke="${c}" stroke-width="23"/>`).join("") + range(24).map((i) => at(-200 + rnd(i, 1) * 800, -150 + rnd(i, 2) * 600, 1, 0, twinkle(5 + rnd(i, 3) * 9, "#fff"))).join("") + range(14).map((i) => C(-260 + i * 72, 575 + (i % 3) * 18, 62, "#fff")).join("") + R(-300, 600, 1000, 240, "#fff") + range(7).map((i) => at(-60 + i * 88, 640 + (i % 2) * 22, 1, 0, heart(10, ["#ffc1d6", "#d8c6ff", "#bfe3ff"][i % 3]))).join("");
  // おへや
  return G("#ffe6ec", "#ffd3de") + range(26).map((i) => R(-300 + i * 40, -200, 18, 700, "#fff", 'opacity=".28"')).join("") + R(-300, 498, 1000, 12, "#fff") + R(-300, 510, 1000, 330, "#e8b99a") + range(6).map((i) => L(`M-300 ${536 + i * 50}H700`, "#d9a584", 2)).join("") + E(200, 612, 180, 32, "#fff", 'opacity=".75"') + E(200, 612, 160, 26, "#ffc2d2") + E(62, 210, 74, 108, "#f3bd5c") + E(62, 210, 62, 96, "#dff3fb") + P("M20 230L70 130L86 130L30 262Z", "#fff", 'opacity=".7"') + at(62, 100, 1, 0, heart(17, "#ff8fab", out("#ff8fab"))) + R(296, 60, 150, 190, "#fff", 'rx="10"') + R(306, 70, 130, 170, "#bfe6fb") + C(350, 200, 40, "#a8d99a") + C(404, 210, 46, "#92cc88") + R(306, 228, 130, 12, "#92cc88") + L("M371 70V240M306 154H436", "#fff", 7) + P("M280 46H460V66Q440 90 414 70Q392 94 370 70Q346 94 324 70Q300 90 280 66Z", "#ff9db5") + P("M284 60C300 150 296 210 280 262H270V60Z M456 60C440 150 444 210 460 262H472V60Z", "#ffb3c6");
}

// ---------- 指についてくる道具 ----------
export function tool(k, c = "#ffffff", x, y) {
  const b = { foam: E(4, 6, 20, 14, "#ffd86b", out("#ffd86b")) + bubble(-10, -4, 8) + bubble(6, -8, 10) + bubble(18, 0, 7), water: P("M10 -6L34 -40L48 -30L20 2Z", "#b9c7d8", out("#b9c7d8")) + E(8, 2, 15, 8, "#dfe8f2", out("#b9c7d8") + ' transform="rotate(35 8 2)"') + L("M-4 10l-6 14M6 14l-4 16M-12 2l-8 10", "#6cc3ee", 4), comb: at(6, 8, 1, 38, P("M-8 -14H8Q14 0 8 26L5 62Q0 68 -5 62L-8 26Q-14 0 -8 -14Z", "#ff9db5", out("#ff9db5")) + L("M-8 -8h16M-9 0h18M-9 8h18M-8 16h16", "#fff", 2)), lip: at(2, 4, 1, -35, P("M-7 0Q-6 -14 7 -16V8H-7Z", c, out(c)) + R(-9, 8, 18, 14, "#ffd257") + R(-11, 22, 22, 26, "#5b3a63", 'rx="3"')) };
  const brush = at(2, 2, 1, -40, P("M-9 14C-14 0 -8 -12 0 -16C8 -12 14 0 9 14Z", c, out(c)) + R(-7, 14, 14, 14, "#ffd257") + R(-5, 28, 10, 42, "#ff8fab", 'rx="5"')), lash = at(2, 2, 1, -40, L("M0 -16V12", "#4a2b3a", 9, 'stroke-dasharray="2 4" stroke-linecap="butt"') + L("M0 -16V14", "#4a2b3a", 3) + R(-6, 14, 12, 46, "#a77be0", 'rx="5"'));
  return at(x, y, 0.75, 0, b[k] || (k === "lash" ? lash : brush));
}
