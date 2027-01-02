// 名前と DP ID の扱いと検索（画面とは切り離してある）
const nfkc = (s) => String(s ?? "").normalize("NFKC");
export const cleanName = (s) => nfkc(s).replace(/\s+/g, " ").trim();
export const cleanId = (s) => nfkc(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
const tokens = (s) => nfkc(s).toLowerCase().split(/[\s・,.]+/).filter(Boolean);
export const flat = (s) => tokens(s).join("");

// 検索のときだけ、ひらがな／カタカナ・異体字・IDの O/0 と I/L/1 の違いを無視する
const VARIANT = { 髙: "高", 﨑: "崎", 嵜: "崎", 邊: "辺", 邉: "辺", 澤: "沢", 齋: "斉", 齊: "斉", 斎: "斉", 嶋: "島", 嶌: "島", 濵: "浜", 濱: "浜", 眞: "真", 廣: "広", 國: "国", 櫻: "桜", 德: "徳", 惠: "恵", 埜: "野", 薗: "園", 渕: "淵", 𠮷: "吉" };
const loose = (s) => [...flat(s)].map((c) => VARIANT[c] || (c >= "ァ" && c <= "ヶ" ? String.fromCharCode(c.charCodeAt(0) - 96) : c)).join("");
export const looseId = (s) => cleanId(s).replace(/O/g, "0").replace(/[IL]/g, "1");
export const queryId = (q) => (/^[\x21-\x7e\s]+$/.test(nfkc(q)) ? looseId(q) : ""); // 英数字だけならIDとしてもさがす
export function search(list, q) {
  const words = tokens(q).map(loose), id = queryId(q);
  if (!words.length) return [];
  return list.filter((d) => (id && looseId(d.id).includes(id)) || words.every((w) => loose(d.name).includes(w)) ||
    loose(d.name).includes(words.join("")) ||
    tokens(d.name).reverse().map(loose).join("").includes(words.join(""))); // 「名 姓」の順で入っていても「姓名」でさがせる
}

// ---------- 貼り付けた文字を1行ずつ名前とIDに分ける（両方ある行だけ使う）
const ID = /^(?:(?=.*\d)(?=.*[A-Z])[A-Z0-9]{8,20}|A[A-Z]{11,15})$/;
export function parse(text) {
  return nfkc(text).split(/\r?\n/).map((line) => {
    let id = "";
    const rest = line.split(/[\s,、]+/).filter((w) => { if (!id && ID.test(w)) { id = w; return false; } return w && !/^\d+[.)]?$/.test(w); });
    return { id, name: cleanName(rest.join(" ")) };
  }).filter((r) => r.id && r.name);
}
