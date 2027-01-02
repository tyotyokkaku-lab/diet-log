// 毎日のExcelシート（1人1行。dp_id と 365days_blocks_attended の列がある）を読む
import { cleanId, cleanName } from "./store.js?v=2027-01-02n";

// シートの回数は前日まで。今日はその次の回になる：0→Day1、1〜3→Lv1（4回目まで）、4〜18→Lv2（5〜19回目）
export const level = (n) => (n === null ? "blank" : n === 0 ? "day1" : n <= 3 ? "lv1" : n <= 18 ? "lv2" : "done");
export const LEVEL = { day1: "Day1", lv1: "Lv1", lv2: "Lv2", done: "ではない", blank: "回数なし" };

const pad = (n) => String(n).padStart(2, "0");
function toDate(v) {
  const s = String(v ?? "").trim(), m = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  return /^\d{5}(\.\d+)?$/.test(s) ? new Date((Math.floor(+s) - 25569) * 864e5).toISOString().slice(0, 10) : ""; // Excelの日付の番号
}
const COLS = { id: /^(dp|transporter)_?id$/, n: /^365_?days?_?blocks/, date: /^reporting_?da/, st: /^last_?working/, rg: /^onboard_?region/ };

// table = 文字の2次元配列 → { date, rows: [{ id, n, st, rg }] }。形が違えば null
export function readTable(table) {
  let col = null, from = 0;
  for (let i = 0; i < Math.min(table.length, 20) && !col; i++) {
    const h = table[i].map((c) => String(c ?? "").trim().toLowerCase().replace(/\s+/g, "_"));
    const c = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, h.findIndex((x) => re.test(x))]));
    if (c.id >= 0 && c.n >= 0) { col = c; from = i + 1; }
  }
  // 見出しの行をコピーしていないときは、いつもの並び（C列＝ID、H列＝回数）とみなす
  if (!col && table.some((r) => r.length >= 8 && /^A[A-Z0-9]{9,15}$/.test(cleanId(r[2])) && /^\d+$/.test(String(r[7]).trim()))) col = { id: 2, n: 7, date: 1, st: 0, rg: 9 };
  if (!col) return null;
  const by = new Map();
  let date = "";
  for (const r of table.slice(from)) {
    const id = cleanId(r[col.id]), get = (k) => (col[k] < 0 ? "" : String(r[col[k]] ?? "").trim());
    if (id.length < 8 || !/^[A-Z]/.test(id)) continue;
    const t = get("n").replace(/,/g, ""), x = { id, n: /^\d+(\.0+)?$/.test(t) ? Math.floor(+t) : null, st: get("st"), rg: get("rg"), d: toDate(get("date")) };
    if (x.d > date) date = x.d;
    const o = by.get(id);
    if (!o || x.d > o.d || (x.d === o.d && (x.n ?? -1) > (o.n ?? -1))) by.set(id, x);
  }
  // 日付の違う行が混ざっていたら、一番新しい日付の人だけ使う
  const rows = [...by.values()].filter((x) => x.d === date).map(({ id, n, st, rg }) => ({ id, n, st, rg }));
  return rows.length ? { date, rows } : null;
}

// ---------- 名前と DP ID の組を探す（どのシートでも、見出しの名前が違っていてもよいように中身で見分ける）
// 数字が1つも入っていないIDもある（その場合は12文字以上）
const isId = (v) => /^A(?:(?=[A-Z]*\d)[A-Z0-9]{9,15}|[A-Z]{11,15})$/.test(String(v ?? "").trim());
const NAME_HEAD = /(dp|transporter|driver|provider|da|ドライバー|配達員|メンバー)_?(name|名)|^(name|名前|氏名|お名前)$/;
const okName = (v) => { const s = cleanName(v); return s.length >= 2 && s.length <= 40 && !/^[#\d]/.test(s) && !isId(s) && /\p{L}/u.test(s) ? s : ""; };
export function findCols(table) {
  const t = table.slice(0, 300), width = t.reduce((a, r) => Math.max(a, r.length), 0), cnt = Array(width).fill(0);
  for (const r of t) r.forEach((c, i) => { if (isId(c)) cnt[i]++; });
  const id = cnt.indexOf(Math.max(...cnt, 1));
  if (id < 0) return null;
  const near = (a) => a.sort((x, y) => Math.abs(x - id) - Math.abs(y - id))[0];
  const first = t.findIndex((r) => isId(r[id])), body = t.filter((r) => isId(r[id]));
  // 1. 見出しが名前の列
  const heads = [];
  for (const r of t.slice(0, first)) r.forEach((c, i) => { if (i !== id && NAME_HEAD.test(String(c ?? "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, "_"))) heads.push(i); });
  const named = heads.filter((i) => body.some((r) => okName(r[i])));
  if (named.length) return { id, name: near(named) };
  // 2. 見出しで分からなければ、近くの列で、日本語の名前らしくて、ほとんど重ならない列
  const guess = [];
  for (let i = Math.max(0, id - 4); i <= Math.min(width - 1, id + 4); i++) {
    const v = body.map((r) => okName(r[i])).filter((s) => s.length <= 20 && /^[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー々\s・]+$/u.test(s));
    if (i !== id && body.length >= 5 && v.length >= body.length * 0.7 && new Set(v).size >= v.length * 0.8) guess.push(i);
  }
  return guess.length ? { id, name: near(guess) } : null;
}
// IDの列だと分かったあとは、形の変わったID（A で始まらないなど）も落とさない
const inIdCol = (v) => { const s = String(v ?? "").normalize("NFKC").trim(); return /^[A-Z0-9]{8,20}$/.test(s) ? s : ""; };
export function readNames(table, c = findCols(table)) {
  const m = new Map();
  if (c) for (const r of table) { const id = inIdCol(r[c.id]), name = id && okName(r[c.name]); if (name) m.set(id, name); }
  return [...m].map(([id, name]) => ({ id, name }));
}
export const readText = (text) => { const t = textTable(text); return { sheet: readTable(t), names: readNames(t) }; };
export function textTable(text) {
  const sep = text.includes("\t") ? "\t" : ",";
  return text.replace(/^\ufeff/, "").split(/\r\n|\r|\n/).filter((l) => l.trim()).map((l) => l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, "$1")));
}

// ---------- Excelファイル（.xlsx）。中身は zip に入った XML
async function unzip(buf) {
  const v = new DataView(buf), dec = new TextDecoder(), files = new Map();
  let e = v.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("ファイルが壊れているようです。もう一度保存してから試してください。");
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const nl = v.getUint16(p + 28, true);
    files.set(dec.decode(new Uint8Array(buf, p + 46, nl)), { m: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const data = new Uint8Array(buf, f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), f.size);
    return f.m === 0 ? dec.decode(data) : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  };
}
// 5万行を超えるシートがあるので、DOM にはせず文字のまま読む（iPhone のメモリが足りなくなるため）
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unesc = (t) => (t.includes("&") ? t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? m)) : t);
const attr = (tag, name) => { const m = tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`)); return m ? unesc(m[1]) : null; };
const tags = (xml, t) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${t}\\s([^>]*)>`, "g"))].map((m) => m[1]);
const RPH = /<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g; // ふりがなは除く
const textOf = (x) => { let s = ""; for (const m of (x.includes("rPh") ? x.replace(RPH, "") : x).matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)</g)) s += m[1]; return unesc(s); };
const colNo = (ref) => { let n = 0; for (let i = 0; i < ref.length; i++) { const c = ref.charCodeAt(i) - 64; if (c < 1) break; n = n * 26 + c; } return n - 1; };
function readStrings(xml) {
  const out = [];
  for (const m of xml.matchAll(/<(?:\w+:)?si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)) out.push(textOf(m[1] || ""));
  return out;
}
function readRows(xml, strs, max = Infinity) {
  const rows = [], CELL = /<(?:\w+:)?c(?:\s([^>]*?))?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
  for (const m of xml.matchAll(/<(?:\w+:)?row(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const row = [];
    for (const c of (m[1] || "").matchAll(CELL)) {
      const a = c[1] || "", at = a.match(/(?:^|\s)r="([A-Z]+)/), i = at ? colNo(at[1]) : row.length;
      if (i >= 200 || !c[2]) continue; // 使うのは左のほうの列だけ
      const t = a.match(/(?:^|\s)t="(\w+)"/)?.[1], v = c[2].match(/<(?:\w+:)?v(?:\s[^>]*)?>([^<]*)</)?.[1] ?? "";
      while (row.length < i) row.push("");
      row[i] = t === "s" ? strs[+v] ?? "" : t === "inlineStr" ? textOf(c[2]) : unesc(v);
    }
    rows.push(row);
    if (rows.length >= max) break;
  }
  return rows;
}
async function readXlsx(buf) {
  const open = await unzip(buf), wb = await open("xl/workbook.xml"), rel = await open("xl/_rels/workbook.xml.rels");
  if (!wb || !rel) throw new Error("Excelのファイルではないようです。");
  const path = Object.fromEntries(tags(rel, "Relationship").map((r) => [attr(r, "Id"), attr(r, "Target").replace(/^\/?(xl\/)?/, "xl/")]));
  const strs = readStrings((await open("xl/sharedStrings.xml")) || "");
  // シートがいくつもあるときは、名前に nursery とあるものから順に探す
  const sheets = tags(wb, "sheet").map((s) => ({ name: attr(s, "name") || "", path: path[attr(s, "\\w+:id")] }))
    .sort((a, b) => /nursery/i.test(b.name) - /nursery/i.test(a.name));
  const out = { sheet: null, names: [], from: [] }, got = new Map();
  for (const s of sheets) {
    const x = s.path && await open(s.path);
    if (!x) continue;
    // 先頭だけ見て、いらないシートは全部は読まない
    const head = readRows(x, strs, 300), cols = findCols(head), use = !out.sheet && readTable(head);
    if (!cols && !use) continue;
    const t = readRows(x, strs);
    if (use) out.sheet = readTable(t);
    const names = cols ? readNames(t, cols) : [];
    if (names.length) out.from.push(`${s.name} ${names.length}人`);
    for (const n of names) if (!got.has(n.id)) got.set(n.id, n);
  }
  out.names = [...got.values()];
  return out;
}
export async function readFile(file) {
  const buf = await file.arrayBuffer(), b = new Uint8Array(buf);
  if (b[0] === 0x50 && b[1] === 0x4b) return readXlsx(buf);
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error("古い形式か、パスワードなどで保護されたExcelファイルのため読めません。コピーして貼り付けてください。");
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { text = new TextDecoder("shift_jis").decode(buf); }
  return readText(text);
}
