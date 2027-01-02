// 名前の照合（AIには任せず、ここで決まったやり方で比べる）
const tokens = (s) => String(s).normalize("NFKC").toLowerCase().split(/[\s・,.]+/).filter(Boolean);
export const flat = (s) => tokens(s).join("");
const sorted = (s) => tokens(s).sort().join(" ");

function lev(a, b) {
  a = [...a]; b = [...b];
  let prev = b.map((_, i) => i + 1); prev.unshift(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
// 似ている（写真の読み違いかもしれない）なら違う文字の数、似ていなければ null
function near(a, b) {
  const x = flat(a), y = flat(b), yr = tokens(b).reverse().join("");
  const d = Math.min(lev(x, y), lev(x, yr)), len = Math.max([...x].length, [...y].length);
  return d <= (len >= 5 ? 2 : len >= 3 ? 1 : 0) ? d : null;
}
export const pairKey = (p, s) => flat(p.name) + "|" + flat(s.name);

// 同じ名前は1人にまとめる。別の行・別のIDで同じ名前があれば dup に入れる
function uniq(rows) {
  const m = new Map(), dup = new Set();
  for (const r of rows) {
    const k = flat(r.name);
    if (!k) continue;
    const o = m.get(k);
    if (!o) m.set(k, r);
    else if ((o.id && r.id && o.id !== r.id) || (!o.id && !r.id && (o.no !== r.no || o.route !== r.route))) dup.add(r.name);
  }
  return { list: [...m.values()], dup: [...dup] };
}

// decided: { "紙の名前|シートの名前": "same" | "diff" }
export function compare(paperRows, sheetRows, decided = {}) {
  const P = uniq(paperRows), S = uniq(sheetRows);
  let paper = P.list, sheet = S.list;
  const both = []; // 両方にいる人
  const take = (test) => {
    paper = paper.filter((p) => {
      const i = sheet.findIndex((s) => test(p, s));
      if (i < 0) return true;
      both.push({ p, s: sheet[i] });
      sheet = sheet.filter((_, j) => j !== i);
      return false;
    });
  };
  take((p, s) => flat(p.name) === flat(s.name));
  take((p, s) => sorted(p.name) === sorted(s.name)); // 姓と名の順番だけ違う
  const joined = []; // 「同じ人」と選んだことがある組
  take((p, s) => decided[pairKey(p, s)] === "same" && joined.push({ p, s }));
  const cand = [];
  for (const p of paper) for (const s of sheet) {
    const d = near(p.name, s.name);
    if (d !== null && decided[pairKey(p, s)] !== "diff") cand.push({ p, s, d });
  }
  cand.sort((a, b) => a.d - b.d);
  const used = new Set(), check = [];
  for (const c of cand) if (!used.has(c.p) && !used.has(c.s)) { used.add(c.p); used.add(c.s); check.push(c); }
  return {
    added: sheet.filter((s) => !used.has(s)),   // シートにだけいる
    canceled: paper.filter((p) => !used.has(p)), // 紙にだけいる
    check, joined, both, same: both.length, paperCount: P.list.length, sheetCount: S.list.length, dupPaper: P.dup, dupSheet: S.dup,
  };
}

// 番号の抜け（読み飛ばした行）を探す
export function gaps(nos) {
  const set = new Set(nos.filter((n) => n > 0));
  if (!set.size) return [];
  const out = [], max = Math.max(...set);
  for (let i = Math.min(...set); i < max; i++) if (!set.has(i)) out.push(i);
  return out;
}
