import { princess, scene, tool, bubble, strayAt, twinkle, flower, heart } from "./art.js?v=2027-01-02a";
import { unlock, setMute, rub, sfx, startSong, stopSong } from "./sound.js?v=2027-01-02a";
const APP_VERSION = "2027-01-02a", STORE = "princess.v1", MAX = 40;
const $ = (id) => document.getElementById(id), pickOne = (a) => a[Math.floor(Math.random() * a.length)], clone = (o) => JSON.parse(JSON.stringify(o));
let S = { album: [], cur: null, mute: false };
try { S = { ...S, ...JSON.parse(localStorage.getItem(STORE) || "{}") }; } catch {}
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch {} };

// ---------- えらべるもの ----------
const SKIN = ["#ffe6d6", "#ffd9bd", "#eebb92", "#b57a50"], EYE = ["#5b7fd6", "#8a5a3c", "#4a9f7a", "#8d62c9", "#d65c8a", "#3a3a48"];
const HAIR = [["long", "ろんぐ"], ["twin", "ついん"], ["bun", "おだんご"], ["braid", "みつあみ"], ["bob", "ぼぶ"], ["pony", "ぽにー"]], HAIRC = ["#3b2b33", "#8a5a3c", "#f0a35e", "#f7d27a", "#c0504a", "#ff9ec4", "#c9a0ec", "#8cc4f0"];
const DRESS = [["ball", "ごうか"], ["frill", "ふりる"], ["fairy", "ようせい"], ["tutu", "ばれえ"], ["umi", "にんぎょ"], ["kimono", "きもの"]], DRESSC = ["#ff8fb8", "#e8506e", "#ffb45c", "#f7d860", "#7fcf9a", "#4fc3d0", "#7fa4f0", "#b98cf0"];
const PATS = [["", "なし"], ["dot", "まる"], ["hosi", "ほし"], ["heart", "はーと"], ["hana", "はな"], ["kira", "きらきら"]];
const ACC = {
  head: ["あたま", [["none", "なし"], ["tiara", "てぃあら"], ["crown", "かんむり"], ["ribbon", "りぼん"], ["hana", "おはな"], ["neko", "ねこ"]]],
  neck: ["くび", [["none", "なし"], ["pearl", "しんじゅ"], ["heart", "はーと"], ["gem", "ほうせき"], ["ribbon", "りぼん"], ["star", "ほし"]]],
  ear: ["みみ", [["none", "なし"], ["pearl", "しんじゅ"], ["heart", "はーと"], ["gem", "ほうせき"], ["star", "ほし"], ["hana", "おはな"]]],
  back: ["せなか", [["none", "なし"], ["wing", "ようせい"], ["angel", "てんし"], ["cape", "まんと"], ["bow", "りぼん"]]],
  hand: ["て", [["none", "なし"], ["wand", "すてっき"], ["flower", "はなたば"], ["fan", "せんす"], ["bear", "くまさん"], ["bag", "ばっぐ"]]],
};
const ACCC = ["#ff7fae", "#e8405e", "#ffb84d", "#f7dc5c", "#6fce97", "#58c4e8", "#6f8ff0", "#b27ff0"];
const PLACE = [["heya", "おへや"], ["siro", "おしろ"], ["hana", "おはな"], ["hosi", "ほしぞら"], ["umi", "うみ"], ["niji", "にじ"]];
const TOOLS = [["cheek", "ほっぺ"], ["lid", "まぶた"], ["lash", "まつげ"], ["lip", "くち"], ["gl", "きらきら"], ["st", "しーる"]];
const COLS = { cheek: ["#ff8fa8", "#ff7f7f", "#ffa36b", "#f58ad0", "#e8607f", "#d99af0"], lid: ["#c58bf0", "#ff9ec4", "#7fb8f5", "#6fcfa8", "#f5b45c", "#b5794f"], lip: ["#f0567a", "#e02f4e", "#ff8a6b", "#ff8fc4", "#c0407a", "#b06ad0"], gl: ["#ffffff", "#ffe37a", "#ffb0d4", "#a8dcff", "#d3b4ff", "#b0f0c4"], st: ["#ff5c8a", "#ff9a3c", "#ffd23c", "#4fc38a", "#4fa8f0", "#a873f0"] };
const TABS = [["wash", "おかお"], ["make", "めいく"], ["hair", "かみ"], ["dress", "どれす"], ["acc", "かざり"], ["place", "ばしょ"]];
const FACE = [105, 72, 190, 165], VIEW = { wash: FACE, make: FACE, hair: [40, 10, 320, 370], dress: [20, 30, 360, 600], acc: [20, 5, 360, 625], place: [-20, -10, 440, 660], show: [-10, -10, 420, 655] };
const ACCV = { head: [70, 5, 260, 270], neck: [90, 60, 220, 240], ear: [90, 60, 220, 200] };

const plain = () => ({ skin: SKIN[0], eye: EYE[0], dirt: [[163, 196, 9], [238, 180, 8], [205, 144, 6], [176, 206, 6], [246, 152, 6]].map(([x, y, r]) => ({ x, y, r, a: 1 })), mess: strayAt.map((_, i) => i), hs: "long", hc: HAIRC[1], ds: "plain", dc: DRESSC[0], dp: "", mk: { lid: { c: COLS.lid[0], a: [0, 0] }, cheek: { c: COLS.cheek[0], a: [0, 0] }, lip: { c: COLS.lip[0], a: 0 }, lash: [0, 0] }, gl: [], st: [], head: "none", neck: "none", ear: "none", back: "none", hand: "none", ac: ACCC[0], bg: "heya" });
const nice = (o) => { const d = { ...plain(), dirt: [], mess: [], ...o }; Object.assign(d.mk.lid, { a: [0.8, 0.8] }); Object.assign(d.mk.cheek, { a: [0.8, 0.8] }); d.mk.lip.a = 0.9; d.mk.lash = [0.8, 0.8]; return d; };

let page = "menu", D = null, tab = "wash", wt = "foam", mt = "cheek", mc = {}, sk = 0, sub = "head", foam = [], vb = [...VIEW.dress], drag = null, dirty = false, wiped = false, fx = [], shut = false, saved = false, last = 0, lastVb = "", busy = false;
for (const k in COLS) mc[k] = COLS[k][0];
const pic = (d, id, box, bg = true, extra = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(" ")}" preserveAspectRatio="xMidYMid slice"${extra}>${bg ? scene(d.bg, id) : ""}${princess(d, id)}</svg>`;

// ---------- ページ ----------
function go(p) {
  page = p; $("menu").hidden = p !== "menu"; $("album").hidden = p !== "album"; $("set").hidden = p !== "set"; $("stage").hidden = p !== "play" && p !== "show"; $("foot").hidden = p !== "play"; $("show").hidden = p !== "show"; $("back").hidden = p === "menu" || p === "show";
  $("title").textContent = p === "album" ? "あるばむ" : p === "set" ? "せってい" : p === "show" ? "おひろめ" : p === "play" ? "おめかし" : ""; rub(0); drag = null;
  if (p !== "show") stopSong(); if (p === "menu") menu(); if (p === "album") album();
}
function menu() {
  $("cont").hidden = !S.cur; $("start").textContent = S.cur ? "はじめから" : "あそぶ";
  $("hero").innerHTML = pic(nice({ hc: HAIRC[3], ds: "ball", dc: DRESSC[0], dp: "hosi", head: "tiara", neck: "gem", ear: "gem", hand: "wand", bg: "siro" }), "m", [40, 20, 320, 400]);
}
function album() {
  $("photos").innerHTML = S.album.length ? "" : '<p class="empty">まだ しゃしんが ないよ</p>';
  S.album.forEach((d, i) => { const b = document.createElement("button"); b.setAttribute("aria-label", `${i + 1}まいめの しゃしん`); b.innerHTML = pic(d, "p" + i, [-10, 0, 420, 640]); b.onclick = () => { sfx.tap(); D = clone(d); saved = true; show(); }; $("photos").append(b); });
}
function play(d) { D = d; foam = []; saved = false; go("play"); setTab(d.dirt.length ? "wash" : "make", true); }
$("start").onclick = () => { unlock(); sfx.pick(); play(plain()); };
$("cont").onclick = () => { unlock(); sfx.pick(); play(clone(S.cur)); };
$("toAlbum").onclick = () => { sfx.tap(); go("album"); };
$("toSet").onclick = () => { sfx.tap(); go("set"); };
$("forceUpdate").onclick = () => location.replace(location.pathname + "?v=" + Date.now());
$("back").onclick = () => { sfx.tap(); keep(); go("menu"); };
const keep = () => { if (page === "play" && D) { S.cur = clone(D); save(); } };
addEventListener("pagehide", keep); document.addEventListener("visibilitychange", () => { if (document.hidden) { keep(); rub(0); } });

// ---------- えらぶところ ----------
$("tabs").innerHTML = TABS.map(([k, n]) => `<button data-k="${k}">${n}</button>`).join("");
$("tabs").onclick = (e) => { const b = e.target.closest("button"); if (b) { sfx.tap(); setTab(b.dataset.k); } };
function setTab(t, jump) {
  tab = t; if (t !== "wash") foam = []; else wt = "foam"; wiped = false;
  for (const b of $("tabs").children) b.setAttribute("aria-pressed", b.dataset.k === t);
  $("next").textContent = t === "place" ? "できあがり！" : "つぎ"; $("undo").hidden = t !== "make"; if (jump) vb = [...box()]; panel(); keep(); draw();
}
const box = () => page === "show" ? VIEW.show : tab === "acc" ? ACCV[sub] || VIEW.acc : VIEW[tab];
const row = (cls, list, cur, act) => { const w = document.createElement("div"); w.className = cls; for (const [v, html, label] of list) { const b = document.createElement("button"); if (cls === "cols") { b.style.background = v; b.setAttribute("aria-label", label); } else b.innerHTML = html; b.setAttribute("aria-pressed", v === cur); b.onclick = () => { act(v); panel(); draw(); }; w.append(b); } $("panel").append(w); };
const cols = (list, cur, act) => row("cols", list.map((c, i) => [c, "", `いろ ${i + 1}`]), cur, (v) => { sfx.tap(); act(v); });
const thumbs = (list, key, bx, tall, bg) => row(tall ? "items tall" : "items", list.map(([v, n], i) => [v, (v === "none" ? '<svg viewBox="0 0 40 40"><path d="M12 12L28 28M28 12L12 28" stroke="#d9a3b8" stroke-width="4" stroke-linecap="round"/></svg>' : pic({ ...D, mess: [], dirt: [], [key]: v }, `t${key}${i}`, bx, bg)) + n]), D[key], (v) => { D[key] = v; if (key === "hs") D.mess = []; sfx.pick(); burst(key); });
function panel() {
  $("panel").innerHTML = ""; $("view").classList.toggle("rub", tab === "wash" || tab === "make" || (tab === "hair" && D.mess.length > 0));
  if (tab === "wash") { row("chips", [["foam", "あわあわ"], ["water", "おみず"]], wt, (v) => { sfx.tap(); wt = v; }); cols(EYE, D.eye, (v) => { D.eye = v; }); cols(SKIN, D.skin, (v) => { D.skin = v; }); }
  if (tab === "make") {
    row("chips", TOOLS, mt, (v) => { sfx.tap(); mt = v; });
    if (mt === "st") row("chips", [[0, "はーと"], [1, "ほし"], [2, "おはな"]], sk, (v) => { sfx.tap(); sk = v; });
    if (COLS[mt]) cols(COLS[mt], mc[mt], (v) => { mc[mt] = v; });
  }
  if (tab === "hair") { thumbs(HAIR, "hs", [40, 10, 320, 350], true, false); cols(HAIRC, D.hc, (v) => { D.hc = v; }); }
  if (tab === "dress") { thumbs(DRESS, "ds", [50, 235, 300, 385], false, false); row("chips", PATS, D.dp, (v) => { sfx.tap(); D.dp = v; if (D.ds === "plain") D.ds = "ball"; }); cols(DRESSC, D.ds === "plain" ? "" : D.dc, (v) => { D.dc = v; if (D.ds === "plain") D.ds = "ball"; }); }
  if (tab === "acc") { row("chips", Object.entries(ACC).map(([k, v]) => [k, v[0]]), sub, (v) => { sfx.tap(); sub = v; }); thumbs(ACC[sub][1], sub, { head: [120, 25, 160, 130], neck: [160, 215, 80, 65], ear: [122, 165, 50, 45], back: [20, 120, 360, 300], hand: [215, 210, 150, 200] }[sub], false, false); cols(ACCC, D.ac, (v) => { D.ac = v; }); }
  if (tab === "place") thumbs(PLACE, "bg", [-20, -10, 440, 660], true, true);
  hint();
}
function hint() {
  $("hint").textContent = page === "show" ? "" : tab === "wash" ? (D.dirt.length || foam.length ? (wt === "foam" ? "おかおを こすって あわあわ" : "おみずで ながそう") : "ぴかぴか！") : tab === "make" ? { cheek: "ほっぺを なでてね", lid: "まぶたを なでてね", lash: "まつげを なでてね", lip: "くちびるを なでてね", gl: "すきな ところに きらきら", st: "おかおに ぺたっ" }[mt] : tab === "hair" && D.mess.length ? "ぼさぼさの かみを とかそう" : "";
}
$("undo").onclick = () => { sfx.tap(); const m = plain().mk; for (const k of ["lid", "cheek", "lip"]) D.mk[k].a = m[k].a; D.mk.lash = m.lash; D.gl = []; D.st = []; draw(); };
$("next").onclick = () => { const i = TABS.findIndex((t) => t[0] === tab); if (i < TABS.length - 1) { sfx.pick(); return setTab(TABS[i + 1][0]); } saved = false; D.dirt = []; D.mess = []; foam = []; keep(); show(); };
$("rand").onclick = () => {
  const c = pickOne, k = (l) => c(l)[0];
  if (tab === "wash") { D.dirt = []; foam = []; D.eye = c(EYE); D.skin = c(SKIN); }
  if (tab === "make") { for (const t of ["lid", "cheek", "lip"]) D.mk[t].c = c(COLS[t]); D.mk.lid.a = [0.9, 0.9]; D.mk.cheek.a = [0.8, 0.8]; D.mk.lip.a = 1; D.mk.lash = [1, 1]; }
  if (tab === "hair") { D.hs = k(HAIR); D.hc = c(HAIRC); D.mess = []; }
  if (tab === "dress") { D.ds = k(DRESS); D.dc = c(DRESSC); D.dp = k(PATS); }
  if (tab === "acc") { for (const a in ACC) D[a] = k(ACC[a][1].slice(1)); D.ac = c(ACCC); sub = "back"; }
  if (tab === "place") D.bg = k(PLACE);
  sfx.kira(); burst(tab); panel(); draw();
};

// ---------- おひろめ ----------
function show() {
  go("show"); $("undo").hidden = true; hint(); $("view").classList.remove("rub"); $("fin").textContent = saved ? "もどる" : "あるばむに いれて おしまい"; $("again").hidden = saved;
  sfx.yay(); startSong(); draw();
  const cs = ["#ffc1d6", "#fff", "#ffe28a", "#d8c6ff"];
  $("fx").innerHTML = [...Array(16)].map((_, i) => `<g transform="translate(${10 + i * 25} ${40 + (i * 137) % 520})"><g class="tw" style="animation-delay:${-(i * 0.37) % 2.2}s">${twinkle(8 + (i * 5) % 9, "#fff")}</g></g>`).join("") + [...Array(18)].map((_, i) => `<g transform="translate(${(i * 83) % 410} 0)"><g class="pet" style="animation-delay:${-(i * 1.27) % 5}s">${i % 2 ? flower(9, cs[i % 4]) : heart(6, cs[(i + 1) % 4])}</g></g>`).join("");
}
$("again").onclick = () => { sfx.tap(); $("fx").innerHTML = ""; go("play"); setTab("dress"); };
$("fin").onclick = () => { sfx.pick(); $("fx").innerHTML = ""; if (!saved) { S.album.unshift(clone(D)); S.album.length = Math.min(MAX, S.album.length); S.cur = null; save(); } go("album"); };
$("photo").onclick = async () => {
  const btn = $("photo"); btn.disabled = true;
  try {
    const url = URL.createObjectURL(new Blob([pic(D, "x", [-10, -5, 420, 640], true, ' width="1050" height="1600"')], { type: "image/svg+xml" })), im = new Image();
    await new Promise((ok, ng) => { im.onload = ok; im.onerror = ng; im.src = url; });
    const c = document.createElement("canvas"); c.width = 1050; c.height = 1600; c.getContext("2d").drawImage(im, 0, 0, 1050, 1600); URL.revokeObjectURL(url);
    const f = new File([await new Promise((ok) => c.toBlob(ok, "image/png"))], "princess.png", { type: "image/png" });
    const shared = navigator.canShare?.({ files: [f] }) && await navigator.share({ files: [f] }).then(() => true, (e) => e?.name === "AbortError"); // 自分でやめたときは何もしない。使えないときはダウンロード
    if (!shared) { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); }
  } catch (e) { if (e?.name !== "AbortError") { btn.textContent = "のこせなかったよ"; setTimeout(() => { btn.textContent = "しゃしんに のこす"; }, 2500); } }
  btn.disabled = false;
};

// ---------- 指でこする ----------
const V = $("view"), near = (a, x, y, r) => Math.hypot(a[0] - x, a[1] - y) < r, ZONE = { cheek: [[160, 187], [240, 187]], lid: [[172, 145], [228, 145]], lash: [[168, 148], [232, 148]] };
const pt = (e) => { const m = V.getScreenCTM().inverse(); return [e.clientX * m.a + m.e, e.clientY * m.d + m.f]; };
const onFace = (x, y) => ((x - 200) / 57) ** 2 + ((y - 156) / 60) ** 2 < 1;
function rubAt(x, y, d) { // d: 動いた長さ
  const k = Math.min(0.12, 0.02 + d * 0.006);
  if (tab === "wash") {
    if (wt === "foam") { if (onFace(x, y) && foam.length < 70 && Math.random() < 0.25 + d * 0.06) { foam.push([x + (Math.random() - 0.5) * 24, y + (Math.random() - 0.5) * 22, 5 + Math.random() * 8]); sfx.pop(); } for (const q of D.dirt) if (near([q.x, q.y], x, y, 24)) { q.a = Math.max(0.35, q.a - k); q.f = 1; } }
    else { foam = foam.filter((f) => !near(f, x, y, 26)); for (const q of D.dirt) if (near([q.x, q.y], x, y, 26)) q.a -= k * (q.f ? 2 : 0.8); const n = D.dirt.length; D.dirt = D.dirt.filter((q) => q.a > 0.05); if ((n || drag.wet) && !D.dirt.length && !foam.length) { drag.wet = 0; sfx.kira(); burst("face"); } }
    if (wt === "water" && foam.length) drag.wet = 1; hint();
  }
  if (tab === "make") {
    const m = D.mk; if (mt === "gl") { if (onFace(x, y) && (drag.n += d) > 11 && D.gl.length < 60) { drag.n = 0; D.gl.push([+x.toFixed(1), +y.toFixed(1), mc.gl]); sfx.pop(); } }
    else if (mt === "lip") { if (near([200, 198], x, y, 20)) { m.lip.c = mc.lip; up(m.lip.a, (v) => { m.lip.a = v; }, k); } }
    else if (ZONE[mt]) ZONE[mt].forEach((z, i) => { if (!near(z, x, y, 24)) return; if (mt !== "lash") m[mt].c = mc[mt]; const a = mt === "lash" ? m.lash : m[mt].a; up(a[i], (v) => { a[i] = v; }, k); });
  }
  if (tab === "hair" && D.mess.length) { const n = D.mess.length; D.mess = D.mess.filter((i) => !near(strayAt[i], x, y, 27)); if (D.mess.length < n) { sfx.pop(); if (!D.mess.length) { sfx.kira(); burst("hs"); wiped = true; } hint(); } }
}
const up = (v, set, k) => { const w = Math.min(1, v + k); set(+w.toFixed(3)); if (v < 1 && w >= 1) { sfx.kira(); for (let i = 0; i < 6; i++) spark(...drag.p, 18); } };
const kind = () => tab === "wash" ? [wt, "#fff"] : tab === "hair" ? ["comb", "#fff"] : mt === "lip" ? ["lip", mc.lip] : [mt, mc[mt]];
V.addEventListener("touchstart", (e) => { if (V.classList.contains("rub") && e.cancelable) e.preventDefault(); }, { passive: false });
V.addEventListener("pointerdown", (e) => {
  if (page !== "play" || drag) return; const p = pt(e);
  if (!V.classList.contains("rub")) return;
  if (tab === "make" && mt === "st") { if (!onFace(...p)) return; const i = D.st.findIndex((s) => near(s, ...p, 9)); if (i >= 0) { D.st.splice(i, 1); sfx.tap(); } else if (D.st.length < 30) { D.st.push([+p[0].toFixed(1), +p[1].toFixed(1), sk, mc.st]); sfx.pick(); } return draw(); }
  try { V.setPointerCapture(e.pointerId); } catch {}
  drag = { id: e.pointerId, p, n: 99, wet: 0 }; rubAt(...p, 4); draw();
});
V.addEventListener("pointermove", (e) => {
  if (!drag || drag.id !== e.pointerId) return; const [x, y] = pt(e), [a, b] = drag.p, d = Math.hypot(x - a, y - b), n = Math.max(1, Math.ceil(d / 9));
  for (let i = 1; i <= n; i++) { drag.p = [a + (x - a) * i / n, b + (y - b) * i / n]; rubAt(...drag.p, d / n); }
  rub(Math.min(0.09, 0.02 + d * 0.006), { wash: wt === "water" ? 3200 : 900, hair: 2400 }[tab] || 1700); draw();
});
const up1 = (e) => {
  if (!drag || drag.id !== e.pointerId) return; drag = null; rub(0);
  if (tab === "wash" && wt === "foam" && foam.length > 22 && D.dirt.every((q) => q.f)) { wt = "water"; panel(); }
  if (wiped) { wiped = false; panel(); } keep(); draw();
};
V.addEventListener("pointerup", up1); V.addEventListener("pointercancel", up1);

// ---------- 描く ----------
const spark = (x, y, r = 40) => { if (fx.length < 60) fx.push({ x: x + (Math.random() - 0.5) * r * 2, y: y + (Math.random() - 0.5) * r * 2, s: 5 + Math.random() * 9, t: -Math.random() * 0.25, c: pickOne(["#fff", "#ffe37a", "#ffc1dc"]) }); };
function burst(k) { const [x, y, r] = { hs: [200, 150, 110], hair: [200, 150, 110], ds: [200, 420, 120], dress: [200, 420, 120], head: [200, 80, 50], neck: [200, 248, 30], ear: [200, 190, 65], hand: [290, 330, 50], back: [200, 300, 150], acc: [200, 260, 150], bg: [200, 300, 200], place: [200, 300, 200] }[k] || [200, 160, 55]; for (let i = 0; i < 18; i++) spark(x, y, r); }
const draw = () => { dirty = true; };
function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (t - last) / 1000); last = t; if (page !== "play" && page !== "show") return;
  const to = box(); if (vb.some((v, i) => Math.abs(v - to[i]) > 0.1)) { const k = 1 - Math.exp(-dt * 8); vb = vb.map((v, i) => v + (to[i] - v) * k); }
  const vs = vb.map((v) => v.toFixed(2)).join(" "); if (vs !== lastVb) V.setAttribute("viewBox", lastVb = vs);
  if (dirty) { dirty = false; $("art").innerHTML = scene(D.bg, "v") + `<g class="${page === "show" ? "dance" : ""}">${princess(D, "v")}</g>` + foam.map((f) => bubble(...f)).join(""); shut = false; }
  const s = t % 3900 < 130; if (s !== shut) { shut = s; for (const q of $("art").querySelectorAll(".open")) q.setAttribute("display", s ? "none" : "inline"); for (const q of $("art").querySelectorAll(".shut")) q.setAttribute("display", s ? "inline" : "none"); }
  if (page === "show" || !(fx.length || drag || busy)) return; busy = fx.length > 0 || !!drag; // 何もないときは描かない（消すための1回だけ描く）
  for (const f of fx) f.t += dt * 1.5; fx = fx.filter((f) => f.t < 1);
  $("fx").innerHTML = fx.map((f) => f.t < 0 ? "" : `<g transform="translate(${f.x.toFixed(1)} ${(f.y - f.t * 14).toFixed(1)}) scale(${Math.sin(f.t * Math.PI).toFixed(2)})">${twinkle(f.s, f.c)}</g>`).join("") + (drag ? tool(...kind(), ...drag.p) : "");
}
const showMute = () => { $("mute").textContent = S.mute ? "おと なし" : "おと あり"; $("mute").setAttribute("aria-pressed", S.mute); setMute(S.mute); };
$("mute").onclick = () => { S.mute = !S.mute; save(); showMute(); if (!S.mute && page === "show") startSong(); };
addEventListener("pointerdown", unlock, true); addEventListener("pointerup", unlock, true);
$("ver").textContent = APP_VERSION; showMute(); go("menu"); requestAnimationFrame(frame);

// 古いページが残っていたら読み込み直す
(async () => { try { const r = await fetch("version.txt?t=" + Date.now(), { cache: "no-store" }), v = (await r.text()).trim(); if (r.ok && v && v !== APP_VERSION && page === "menu" && !sessionStorage.getItem("princess.reloaded." + v)) { sessionStorage.setItem("princess.reloaded." + v, "1"); location.replace(location.pathname + "?v=" + Date.now()); } } catch {} })();
