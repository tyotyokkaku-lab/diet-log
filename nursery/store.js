// 台帳の中身の扱い（画面とは切り離してある）
// 1人 = { k, name, id, st: "yes"(nursery) | "no"(ではない) | ""(未確認), memo, log: [{ d, st }], u: 更新時刻 }
export const LABEL = { yes: "nursery", no: "nurseryではない", "": "未確認" };
const nfkc = (s) => String(s ?? "").normalize("NFKC");
export const cleanName = (s) => nfkc(s).replace(/\s+/g, " ").trim();
export const cleanId = (s) => nfkc(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
const tokens = (s) => nfkc(s).toLowerCase().split(/[\s・,.]+/).filter(Boolean);
export const flat = (s) => tokens(s).join("");
const sorted = (s) => tokens(s).sort().join(" ");
export const sameName = (a, b) => flat(a) === flat(b) || sorted(a) === sorted(b); // 姓と名の順番だけ違うのは同じ

// 検索のときだけ、ひらがな／カタカナ・異体字・IDの O/0 と I/L/1 の違いを無視する
const VARIANT = { 髙: "高", 﨑: "崎", 嵜: "崎", 邊: "辺", 邉: "辺", 澤: "沢", 齋: "斉", 齊: "斉", 斎: "斉", 嶋: "島", 嶌: "島", 濵: "浜", 濱: "浜", 眞: "真", 廣: "広", 國: "国", 櫻: "桜", 德: "徳", 惠: "恵", 埜: "野", 薗: "園", 渕: "淵", 𠮷: "吉" };
const loose = (s) => [...flat(s)].map((c) => VARIANT[c] || (c >= "ァ" && c <= "ヶ" ? String.fromCharCode(c.charCodeAt(0) - 96) : c)).join("");
export const looseId = (s) => cleanId(s).replace(/O/g, "0").replace(/[IL]/g, "1");
export const queryId = (q) => (/^[\x21-\x7e\s]+$/.test(nfkc(q)) ? looseId(q) : ""); // 英数字だけならIDとしてもさがす
export function search(list, q) {
  const words = tokens(q).map(loose), id = queryId(q);
  if (!words.length) return [];
  return list.filter((d) => (id && looseId(d.id).includes(id)) || words.every((w) => loose(d.name).includes(w)) ||
    loose(d.name).includes(words.join("")) || tokens(d.name).reverse().map(loose).join("").includes(words.join("")) || // 「名 姓」の順で入っていても「姓名」でさがせる
    (d.memo && loose(d.memo).includes(words.join(""))));
}

// 読み取った1行が台帳のだれか。target が null なら新しい人。warn があるときは、選ばない限り保存しない。block は保存できない
export function match(list, row) {
  const id = cleanId(row.id), name = cleanName(row.name);
  if (!name) return { target: null, block: true, warn: "名前を入れてください" };
  const byId = id && list.find((d) => d.id === id);
  if (byId) return { target: byId, warn: sameName(byId.name, name) ? graduate(byId, row) : `このIDは「${byId.name}」で登録済みです。選ぶと「${byId.name}」として保存します` };
  const named = list.filter((d) => sameName(d.name, name));
  const open = named.filter((d) => !id || !d.id); // IDの食い違わない人
  if (open.length > 1) return { target: null, block: true, warn: "同じ名前の人が2人以上います。IDを入れてください" };
  if (open.length && named.length === 1) return { target: open[0], warn: graduate(open[0], row) };
  if (named.length) return { target: null, warn: "同じ名前で別のIDの人がいます。選ぶと別の人として登録します" };
  return { target: null, warn: "" };
}
const graduate = (d, row) => (d.st === "yes" && row.st === "no" ? "いまは nursery で登録されています。選ぶと「nurseryではない」に変わります" : "");

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
// 状態が変わったときだけ履歴に残す
export function setDriver(d, { name = d.name, id = d.id, st = d.st, memo = d.memo }, today, now = Date.now()) {
  const log = d.st !== st ? [...d.log, { d: today, st }] : d.log;
  return Object.assign(d, { name: cleanName(name), id: cleanId(id), st, memo: String(memo || "").trim(), log, u: now });
}
export function add(list, v, today) {
  const d = setDriver({ k: uid(), name: "", id: "", st: "", memo: "", log: [], u: 0 }, v, today);
  list.push(d);
  return d;
}
// 確認ずみの行を台帳に入れる。分からなかった項目（空のID・未確認）では、いまの内容を消さない
export function apply(list, rows, today) {
  const n = { added: 0, updated: 0, skipped: 0 };
  for (const r of rows) {
    const m = match(list, r);
    if (m.block) { n.skipped++; continue; }
    if (m.target) {
      const d = m.target, id = d.id || cleanId(r.id), st = r.st || d.st;
      if (id !== d.id || st !== d.st) { setDriver(d, { id, st }, today); n.updated++; }
    } else { add(list, r, today); n.added++; }
  }
  return n;
}
// 同じ人が2回写っているときは1行にまとめる（どこかに nursery とあれば nursery）
export function uniq(rows) {
  const out = [];
  for (const r of rows) {
    const a = cleanId(r.id);
    const o = out.find((x) => { const b = cleanId(x.id); return a && b ? a === b && sameName(x.name, r.name) : sameName(x.name, r.name); });
    if (!o) { out.push({ ...r }); continue; }
    o.id ||= r.id;
    if (r.st === "yes" || !o.st) o.st = r.st;
  }
  return out;
}

// ---------- 貼り付けた文字を1行ずつ名前とIDに分ける
const ID = /^(?=.*\d)(?=.*[A-Z])[A-Z0-9]{6,20}$/i;
const YES = /nursery|ナーサリー|初心者/i;
const NO = /non-?\s?nursery|(nursery|ナーサリー|初心者)\s*(ではない|じゃない|でない|以外|卒業)|卒業/i;
const JUNK = /^(\d+|\d{1,2}:\d{2}(:\d{2})?)[.)]?$/;
export function parse(text) {
  return nfkc(text).split(/\r?\n/).map((line) => {
    if (!line.trim() || /DP\s*名|DP\s*ID|Transporter/i.test(line)) return null;
    const st = NO.test(line) ? "no" : YES.test(line) ? "yes" : "";
    let id = "";
    const names = [];
    for (const cell of line.split(/[\t,、]/)) {
      if (/\t|,|、/.test(line) && (YES.test(cell) || NO.test(cell))) continue;
      const words = cell.replace(NO, " ").replace(YES, " ").replace(/[()[\]{}:：;●・*]+(?=\s|$)|(^|\s)[()[\]{}●・*-]+/g, " ").split(/\s+/).filter(Boolean);
      const rest = words.filter((w) => {
        const t = w.replace(/^[(\[]|[)\]]$/g, "");
        if (!id && (ID.test(t) || /^A[A-Z]{11,15}$/.test(t))) { id = t.toUpperCase(); return false; }
        return !JUNK.test(t);
      });
      if (rest.length) names.push(rest.join(" "));
    }
    return names.length || id ? { name: names[0] || "", id, st } : null;
  }).filter(Boolean);
}

// ---------- 書き出したファイルを戻す（同じ人は新しいほうを残す）
export function valid(d) { return !!d && typeof d.k === "string" && typeof d.name === "string" && !!d.name && ["yes", "no", ""].includes(d.st); }
const tidy = (d) => ({ k: d.k, name: cleanName(d.name), id: cleanId(d.id), st: d.st, memo: String(d.memo || ""), u: +d.u || 0,
  log: (Array.isArray(d.log) ? d.log : []).filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.d) && x.st in LABEL).map(({ d, st }) => ({ d, st })) });
export function merge(list, incoming) {
  const n = { added: 0, updated: 0 };
  for (const raw of incoming.filter(valid)) {
    const d = tidy(raw);
    const o = list.find((x) => x.k === d.k) || (d.id && list.find((x) => x.id === d.id)) || list.find((x) => sameName(x.name, d.name) && x.id === d.id);
    if (!o) { list.push(d); n.added++; }
    else if (d.u > o.u && !(d.id && list.some((x) => x !== o && x.id === d.id))) { Object.assign(o, d, { k: o.k }); n.updated++; }
  }
  return n;
}
