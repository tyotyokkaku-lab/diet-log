// 画面に触らない計算だけ。route = { name, min, count, area, dsp, prio, memo, done, no }
// min（分）と count は、わからないとき null。prio は 1=先に出す / 0=ふつう / -1=後回し。no は入れた順

export const normName = (s) => String(s ?? "").normalize("NFKC").toUpperCase().replace(/[\s()]/g, "");

// 「4h 18m」「4:18」「418」→ 258（分）。読めなければ null
export function parseTime(s) {
  const t = String(s ?? "").normalize("NFKC").trim().toLowerCase();
  let m, h, n;
  if ((m = t.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/))) [h, n] = [+m[1], +m[2]];
  else if ((m = t.match(/^(?:(\d{1,2})\s*(?:h|時間))?\s*(?:(\d{1,2})\s*(?:m|分))?$/)) && (m[1] || m[2])) [h, n] = [+(m[1] || 0), +(m[2] || 0)];
  else if ((m = t.match(/^(\d{0,2}?)(\d{1,2})$/))) [h, n] = [+(m[1] || 0), +m[2]];
  else return null;
  return n < 60 ? h * 60 + n : null;
}
export const fmtTime = (min) => min == null ? "—" : `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
export function parseCount(s) {
  const t = String(s ?? "").normalize("NFKC").replace(/[,\s個]/g, "");
  return /^\d{1,5}$/.test(t) ? +t : null;
}
export const sum = (list) => list.reduce((a, r) => a + (r.count ?? 0), 0);

// 残りのルートを並べる。先に出すルートが一番上 → DSPを下にまとめる → 後回し → 選んだ並び順
export function order(routes, sort, dspLast) {
  const key = { time: (r) => -(r.min ?? -1), count: (r) => -(r.count ?? -1), added: () => 0 }[sort];
  return routes.filter((r) => !r.done).sort((a, b) =>
    (b.prio > 0) - (a.prio > 0) || (dspLast ? !!a.dsp - !!b.dsp : 0) || b.prio - a.prio || key(a) - key(b) || a.no - b.no);
}

// 写真から読んだ行をまとめる。同じルートが2回出てきたら空いているところを埋める
export function tidy(rows) {
  const map = new Map(), conflicts = [];
  for (const r of rows) {
    const name = normName(r.name);
    if (!name) continue;
    const old = map.get(name);
    if (!old) { map.set(name, { ...r, name }); continue; }
    if (["min", "count"].some((k) => old[k] != null && r[k] != null && old[k] !== r[k])) { conflicts.push(name); old.unsure = true; }
    old.min ??= r.min; old.count ??= r.count; old.area ||= r.area; old.note ||= r.note; old.dsp ||= r.dsp; old.unsure ||= r.unsure; old.first ||= r.first;
  }
  return { rows: [...map.values()], conflicts: [...new Set(conflicts)] };
}

// 今のリストと、読んだリストの違い
export function diff(routes, rows) {
  const cur = new Map(routes.map((r) => [r.name, r])), got = new Set(rows.map((r) => r.name));
  const added = [], changed = [], doneStill = [];
  for (const r of rows) {
    const c = cur.get(r.name);
    if (!c) { added.push(r); continue; }
    if (c.done) doneStill.push(r);
    if ((r.min != null && r.min !== c.min) || (r.count != null && r.count !== c.count)) changed.push({ from: c, to: r });
  }
  return { added, changed, doneStill, gone: routes.filter((r) => !r.done && !got.has(r.name)) };
}

// 「先に出す」の数。印を付けたルートは必ず入り、cut がそれより多ければ上からその数まで
export const cutCount = (list, cut) => Math.max(cut, list.filter((r) => r.prio > 0).length);

// 読んだリストを反映する。replace のときは、写っていないルートを「渡した」にする。印やメモは残す。
// useFirst のときは、色の付いた行（first）を「先に出す」にし、色のない行の「先に出す」は外す
export function merge(routes, rows, replace, now, useFirst) {
  const d = diff(routes, rows), got = new Map(rows.map((r) => [r.name, r]));
  let no = Math.max(0, ...routes.map((r) => r.no));
  const gone = new Set(d.gone.map((r) => r.name));
  return [
    ...routes.map((c) => {
      const r = got.get(c.name);
      if (r) return { ...c, min: r.min ?? c.min, count: r.count ?? c.count, area: r.area || c.area, memo: c.memo || r.note || "", dsp: c.dsp || !!r.dsp,
        prio: !useFirst ? c.prio : r.first ? 1 : Math.min(c.prio, 0) };
      return replace && gone.has(c.name) ? { ...c, done: now } : c;
    }),
    ...d.added.map((r) => ({ name: r.name, min: r.min, count: r.count, area: r.area || "", dsp: !!r.dsp, prio: useFirst && r.first ? 1 : 0, memo: r.note || "", done: 0, no: ++no })),
  ];
}

// 先に出す分（上から cut ルート）と、その残りに分ける
export function split(list, cut) {
  if (!cut || cut >= list.length) return [{ title: "", list }];
  return [{ title: "先に出す", list: list.slice(0, cut) }, { title: "残り", list: list.slice(cut) }];
}

// 「ルート名 時間 (個数)」の行。貼り付けた先で縦に揃うように、字の幅の違いを大小の空白で埋める。width は文字列の幅を測る関数
export function columns(list, width) {
  const spaces = ["\u2007", "\u2009", "\u200a"].map((c) => [c, width(c)]).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
  const fill = (gap) => spaces.map(([c, w], i) => {
    const n = Math.max(0, i === spaces.length - 1 ? Math.round(gap / w) : Math.floor(gap / w));
    gap -= n * w;
    return c.repeat(n);
  }).join("");
  const rows = list.map((r) => [r.name, fmtTime(r.min), `(${r.count ?? "—"})`]);
  const max = [0, 1, 2].map((i) => Math.max(...rows.map((c) => width(c[i]))));
  // 時間は左、個数は右の端で揃える
  return rows.map(([n, t, c]) => `${n}${fill(max[0] - width(n))}\u3000${t}${fill(max[1] - width(t) + max[2] - width(c))} ${c}`);
}

// シフトタイムのマーク。rows = [{ label, min }] は長い順で、min 以上のルートに付く。
// 名前のある一番下の行は「それより短いもの全部」。時間がまだ入っていない行は飛ばす
export const DEFAULT_MARKS = [{ label: "2スプ", min: 289 }, { label: "5h", min: 259 }, { label: "4.5h", min: 230 }, { label: "4h", min: null }];
// 1ルートに何人いるか。入れていなければ「2スプ」は2人（3スプなら3人）、ほかは1人
export const peopleOf = (r) => r.people ?? +(String(r.label).normalize("NFKC").match(/^([1-9])スプ/)?.[1] ?? 1);
export function resolveMarks(rows) {
  const named = rows.map((r, row) => ({ ...r, row })).filter((r) => r.label);
  const last = named.pop();
  if (!last) return [];
  const list = named.filter((r) => r.min != null).sort((a, b) => b.min - a.min);
  return [...list, { ...last, min: 0 }].map((r, i, a) => ({ label: r.label, row: r.row, people: peopleOf(r), from: r.min, to: i ? a[i - 1].min - 1 : null }));
}
export const autoMark = (marks, min) => min == null ? null : marks.find((m) => min >= m.from) ?? null;
// 手で変えたマーク（r.mark＝名前）があればそれ、なければシフトタイムから
export const markOf = (marks, r) => (r.mark && marks.find((m) => m.label === r.mark)) || autoMark(marks, r.min);
// 必要な人数の合計。マークのないルートは1人
export const needPeople = (list, marks) => list.reduce((a, r) => a + (markOf(marks, r)?.people ?? 1), 0);
