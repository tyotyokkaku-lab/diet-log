// 請求書：作業した日を追加していくと、その月の請求書（A4）ができあがる。データはこの端末の localStorage だけ
(() => {
  const APP_VERSION = '1.3.0';
  const KEY = 'seikyu.v1';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('ja-JP');
  const toNum = (s) => {
    const t = String(s ?? '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[,，\s円¥￥]/g, '');
    return /^-?\d+$/.test(t) ? Number(t) : NaN;
  };
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const ymOf = (y, m) => `${y}-${pad(m)}`;
  const lastDay = (y, m) => new Date(y, m, 0).getDate();
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  const DEFAULTS = {
    toName: '', toZip: '', toAddr: '', toTel: '', toPerson: '',
    meName: '', meZip: '', meAddr: '', meAddr2: '', meTel: '', meReg: '',
    bank1: '', bank2: '', bank3: '',
    price: '20000', item: '作業費', subject: '{月}月 作業',
    billDay: '', dueDay: '0', rate: '10', nextNo: '1',
    note: '恐れ入りますが、振込手数料はご負担いただきますようお願いいたします。',
  };

  // ---------- 保存 ----------
  let st;
  try { st = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { st = {}; }
  st.s = { ...DEFAULTS, ...(st.s || {}) };
  st.m = st.m || {};
  if (!st.billTodayV) { if (st.s.billDay === '28') st.s.billDay = ''; st.billTodayV = 1; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };

  const toast = (msg) => {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2200);
  };

  // ---------- 今見ている月 ----------
  const now = new Date();
  let cur = { y: now.getFullYear(), m: now.getMonth() + 1 };
  const curYm = () => ymOf(cur.y, cur.m);

  const month = (ym = curYm()) => (st.m[ym] ||= { days: {}, extras: [] });
  const sDay = (y, m, d) => { const n = toNum(d); return `${y}-${pad(m)}-${pad(!n || n > lastDay(y, m) ? lastDay(y, m) : n)}`; };

  function defaultNo(ym) {
    // 前の月で番号が決まっている一番新しい請求書の番号から、1か月ごとに1ずつ足す
    // （例：11月が011なら12月は012、1月は013、2月は014…）
    const prev = Object.keys(st.m).filter((k) => k < ym && st.m[k].no != null && Number.isFinite(toNum(st.m[k].no))).sort().pop();
    let no = prev ? toNum(st.m[prev].no) : (toNum(st.s.nextNo) || 1) - 1;
    const width = prev ? Math.max(3, String(st.m[prev].no).length) : 3;
    if (prev) {
      const [py, pm] = prev.split('-').map(Number), [y, m] = ym.split('-').map(Number);
      no += (y - py) * 12 + (m - pm) - 1;
    }
    return pad(no + 1, width);
  }
  function info(ym = curYm()) {
    const [y, m] = ym.split('-').map(Number);
    const mo = month(ym);
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
    return {
      subject: mo.subject ?? st.s.subject.replace(/\{月\}/g, m),
      // 請求日：決まっていなければ今日（操作した日）。設定に数字があれば毎月その日
      date: mo.date ?? (String(st.s.billDay).trim() === '' ? todayStr() : sDay(y, m, st.s.billDay)),
      no: mo.no ?? defaultNo(ym),
      due: mo.due ?? sDay(ny, nm, st.s.dueDay),
      note: mo.note ?? st.s.note,
    };
  }
  function lines(ym = curYm()) {
    const [, m] = ym.split('-').map(Number);
    const mo = month(ym);
    const out = Object.keys(mo.days).map(Number).sort((a, b) => a - b).map((d) => ({
      day: d, desc: (typeof mo.days[d] === 'object' && mo.days[d].d) || `${pad(m)}/${pad(d)} ${(typeof mo.days[d] === 'object' && mo.days[d].t) || st.s.item}`, qty: 1,
      price: toNum(typeof mo.days[d] === 'object' ? mo.days[d].p : mo.days[d]) || 0,
    }));
    mo.extras.forEach((e, i) => out.push({ extra: i, desc: e.desc, qty: toNum(e.qty) || 0, price: toNum(e.price) || 0 }));
    return out;
  }
  function totals(ls) {
    const rate = toNum(st.s.rate) || 0;
    const total = ls.reduce((a, l) => a + l.qty * l.price, 0); // 金額は税込
    const tax = Math.floor((total * rate) / (100 + rate) + 1e-9);
    return { rate, total, tax, sub: total - tax };
  }

  // ---------- 上の帯（月と合計） ----------
  function renderTop() {
    const mo = month();
    $('monLabel').textContent = `${cur.y}年${cur.m}月`;
    $('topTotal').textContent = fmt(totals(lines()).total);
    $('needSetup').hidden = $('needSetup2').hidden = !!(st.s.toName && st.s.meName && st.s.bank1);
    return mo;
  }
  const move = (k) => { cur.m += k; if (cur.m < 1) { cur.m = 12; cur.y--; } if (cur.m > 12) { cur.m = 1; cur.y++; } render(); };
  $('prevM').addEventListener('click', () => move(-1));
  // 左右にスワイプで月を移動（左へ＝次の月、右へ＝前の月）。設定画面と入力欄の上では動かさない
  {
    let sx = null, sy = 0, st0 = 0;
    document.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || view === 'set' || e.target.closest('input, textarea, select')) { sx = null; return; }
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; st0 = Date.now();
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
      if (sx == null) return;
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      sx = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - st0 > 800) return;
      move(dx < 0 ? 1 : -1);
      const m = document.querySelector('main.view:not([hidden])');
      if (m) { m.classList.remove('swL', 'swR'); void m.offsetWidth; m.classList.add(dx < 0 ? 'swL' : 'swR'); }
    }, { passive: true });
  }
  // 2本指の拡大（iPhoneのSafari）を止める
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  $('nextM').addEventListener('click', () => move(1));

  // ---------- 入力 ----------
  function resetForm() {
    const t = todayStr();
    $('inDate').value = t.startsWith(curYm()) ? t : `${curYm()}-01`;
    $('inPrice').value = toNum(st.s.price) || '';
    $('inItem').value = st.s.item;
  }
  function renderMake() {
    renderTop();
    const ls = lines();
    const done = !!month().sent;
    $('cnt').innerHTML = `${ls.length}件` + (done ? ` <span class="badge">✓ 完了 ${esc(month().sent)}</span>` : '');
    $('lines').innerHTML = ls.length ? ls.map((l) =>
      `<div class="ln"><span class="desc">${esc(l.desc)}</span><b>${fmt(l.qty * l.price)}円</b>` + (done ? '' :
      `<button type="button" class="ic" data-edit="${l.extra == null ? 'd' + l.day : 'e' + l.extra}" aria-label="直す">✎</button>` +
      `<button type="button" class="ic" data-del="${l.extra == null ? 'd' + l.day : 'e' + l.extra}" aria-label="消す">×</button>`) + '</div>'
    ).join('') : '<p class="hint">まだありません。上で日付を選んで「追加する」。</p>';
    if (done) $('lines').insertAdjacentHTML('beforeend', '<p class="hint">この月は完了しています。直すときは「請求書」タブの「完了を取り消す」から。</p>');
  }
  $('addDay').addEventListener('click', () => {
    const v = $('inDate').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('日付を入れてください'); return; }
    const price = toNum($('inPrice').value); if (!Number.isFinite(price)) { toast('金額を入れてください'); return; }
    const [y, m, d] = v.split('-').map(Number);
    cur = { y, m };
    const mo = month(), item = $('inItem').value.trim();
    if (mo.sent) { render(); toast(`${m}月は完了しているので追加できません`); return; }
    if (mo.days[d] != null && !confirm(`${m}/${d} はもう入っています。入れ直しますか？`)) return;
    mo.days[d] = item && item !== st.s.item ? { p: String(price), t: item } : String(price);
    save(); render(); toast(`${m}/${d} を追加しました`);
    // 次の入力用に日付を1日進める
    const nx = new Date(y, m - 1, d + 1);
    if (nx.getMonth() + 1 === m) $('inDate').value = `${y}-${pad(m)}-${pad(nx.getDate())}`;
  });
  $('lines').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit],[data-del]'); if (!b) return;
    const key = b.dataset.edit || b.dataset.del, kind = key[0], n = Number(key.slice(1)), mo = month();
    if (mo.sent) return;
    if (b.dataset.del) {
      if (!confirm('この明細を消しますか？')) return;
      if (kind === 'd') delete mo.days[n]; else mo.extras.splice(n, 1);
    } else if (kind === 'd') {
      const cv = mo.days[n], cp = typeof cv === 'object' ? cv.p : cv;
      const p = prompt(`${cur.m}/${n} の金額（円）`, cp); if (p == null) return;
      const np = toNum(p); if (!Number.isFinite(np)) { toast('数字で入れてください'); return; }
      mo.days[n] = typeof cv === 'object' ? { ...cv, p: String(np) } : String(np);
    } else {
      const p = prompt('金額（円）', mo.extras[n].price); if (p == null) return;
      mo.extras[n].price = String(toNum(p) || 0);
    }
    save(); render();
  });

  // ---------- 請求書（A4） ----------
  // 位置・大きさはこれまでの請求書PDF（A4、単位pt）を測った値
  function paperHTML(ym) {
    const s = st.s, inf = info(ym), ls = lines(ym), t = totals(ls);
    const T = (x, y, size, text, al = '') => text === '' || text == null ? '' :
      `<div class="t ${al}" style="left:${x}pt;top:${y}pt;font-size:${size}pt">${esc(text)}</div>`;
    const BX = (x0, y0, x1, y1, cls = '') => `<div class="bx ${cls}" style="left:${x0}pt;top:${y0}pt;width:${x1 - x0}pt;height:${y1 - y0}pt"></div>`;
    const VL = (x, y0, y1) => `<div class="vl" style="left:${x}pt;top:${y0}pt;height:${y1 - y0}pt"></div>`;
    const HL = (x0, x1, y) => `<div class="hl" style="left:${x0}pt;top:${y}pt;width:${x1 - x0}pt"></div>`;
    const R = 552.7, L = 42.5;
    let h = '';
    h += T(297.6, 42.5, 16, '請求書', 'c');
    // 請求先
    h += T(L, 100, 14, s.toName);
    h += T(L, 120, 9, s.toZip && '〒' + s.toZip);
    h += T(L, 132, 9, s.toAddr);
    h += T(L, 148, 9, s.toTel);
    h += T(L, 160, 9, s.toPerson && s.toPerson + '　様');
    // 請求日・番号
    h += T(360, 101, 9, '請求日') + T(R, 100, 9, inf.date, 'r');
    h += T(360, 117, 9, '請求書番号') + T(R, 116, 9, inf.no, 'r');
    if (s.meReg) h += T(360, 133, 9, '登録番号') + T(R, 132, 9, s.meReg, 'r');
    // 自分
    h += T(360, 208, 9, s.meName.trim().replace(/\s+/, '　'));
    h += T(360, 223, 9, s.meZip && '〒' + s.meZip);
    let y = 235.7;
    for (const v of [s.meAddr, s.meAddr2, s.meTel && 'Tel: ' + s.meTel]) if (v) { h += T(360, y, 9, v); y += 12.7; }
    // 件名・金額
    h += T(L, 237, 9, '下記の通りご請求申し上げます。');
    h += T(L, 255.4, 12, '件名') + T(100, 255, 12, inf.subject);
    h += BX(L, 276, 336.5, 319.3) + VL(128.5, 276, 319.3) + VL(202, 276, 319.3) + HL(L, 336.5, 294);
    h += T(85.5, 280, 9, '小計', 'c') + T(165.25, 280, 9, '消費税', 'c') + T(269.25, 280, 9, '請求金額', 'c');
    h += T(124.5, 302.9, 9, fmt(t.sub) + '円', 'r') + T(198, 302.9, 9, fmt(t.tax) + '円', 'r') + T(332.5, 299.6, 16, fmt(t.total) + '円', 'r');
    // 入金期日・振込先
    h += BX(L, 327.3, 336.5, 380.3) + VL(128.5, 327.3, 380.3) + HL(L, 336.5, 345.3);
    h += T(85.5, 331.3, 9, '入金期日', 'c') + T(232.5, 331.3, 9, '振込先', 'c');
    h += T(85.5, 357.8, 9, inf.due, 'c');
    [s.bank1, s.bank2, s.bank3].filter(Boolean).forEach((v, i) => { h += T(132, 349.9 + i * 8.95, 9, v); });
    // 明細（15行）
    h += BX(L, 396, R, 414) + VL(336.5, 396, 414) + VL(398, 396, 414) + VL(466, 396, 414);
    h += T(189.5, 401, 9, '摘要', 'c') + T(367.25, 401, 9, '数量', 'c') + T(432, 401, 9, '単価', 'c') + T(509.35, 401, 9, '明細金額', 'c');
    const rows = Math.max(15, ls.length);
    for (let i = 0; i < rows; i++) {
      const top = 414 + i * 18, l = ls[i];
      h += BX(L, top, R, top + 18) + VL(336.5, top, top + 18) + VL(398, top, top + 18) + VL(466, top, top + 18);
      if (l) h += T(46.5, top + 5, 9, l.desc) + T(367.25, top + 5, 9, fmt(l.qty), 'c') + T(462, top + 5, 9, fmt(l.price), 'r') + T(548, top + 5, 9, fmt(l.qty * l.price), 'r');
    }
    const dy = (rows - 15) * 18;
    // 内訳
    h += BX(336.5, 696.9 + dy, R, 727.3 + dy);
    h += T(340.5, 700.9 + dy, 9, '内訳') + T(371, 700.9 + dy, 9, `${t.rate}%対象(税抜)`) + T(548, 700.9 + dy, 9, fmt(t.sub) + '円', 'r');
    h += T(371, 716.9 + dy, 6, `${t.rate}%消費税`) + T(548, 716.9 + dy, 6, fmt(t.tax) + '円', 'r');
    // 備考
    h += BX(L, 737.3 + dy, R, 799.3 + dy, 'thick');
    h += T(58.5, 741.3 + dy, 9, '備考');
    String(inf.note || '').split('\n').forEach((v, i) => { h += T(58.5, 755.3 + dy + i * 12, 9, v); });
    h += T(297.6, 812, 9, '1 / 1', 'c');
    return h;
  }
  function fitPaper() {
    const w = $('paperWrap').clientWidth, sc = Math.min(1, w / 793.7);
    $('paper').style.transform = `scale(${sc})`;
    $('paperWrap').style.height = `${1122.5 * sc}px`;
  }
  function renderPreview() {
    const ym = curYm(), mo = renderTop(), inf = info(ym);
    $('fSubject').value = inf.subject; $('fDate').value = inf.date; $('fNo').value = inf.no; $('fDue').value = inf.due;
    $('paper').innerHTML = paperHTML(ym);
    const done = !!mo.sent;
    $('pvStatus').innerHTML = done ? `<span class="badge">✓ 完了 ${esc(mo.sent)}</span> この内容で固定されています。` : 'まだ作成中です（請求日は開いた日の日付になります）。PDFは何度でも作り直せます。';
    $('sentBtn').textContent = done ? '完了を取り消す（直せるようにする）' : '✓ 完了にする（もう触らない）';
    $('sentBtn').classList.toggle('done', done);
    ['fSubject', 'fDate', 'fNo', 'fDue'].forEach((id) => { $(id).disabled = done; });
    $('resetMonth').hidden = done;
    requestAnimationFrame(fitPaper);
  }
  window.addEventListener('resize', () => { if (!$('view-preview').hidden) fitPaper(); });
  [['fSubject', 'subject'], ['fDate', 'date'], ['fNo', 'no'], ['fDue', 'due']].forEach(([id, k]) =>
    $(id).addEventListener('change', () => { month()[k] = $(id).value; save(); renderPreview(); }));
  $('resetMonth').addEventListener('click', () => {
    if (!confirm(`${cur.y}年${cur.m}月の件名・日付・番号を自動の値に戻します（明細はそのまま）`)) return;
    const mo = month(); delete mo.subject; delete mo.date; delete mo.no; delete mo.due; save(); renderPreview();
  });
  $('printBtn').addEventListener('click', () => {
    if (!lines().length) { toast('まだ明細がありません'); return; }
    // PDFを作っただけでは何も固定しない（やり直せる）。固定は「完了にする」で
    document.title = `請求書_${info().no}_${cur.y}年${cur.m}月`;
    window.print();
  });
  window.addEventListener('afterprint', () => { document.title = '請求書作成'; });
  $('sentBtn').addEventListener('click', () => {
    const mo = month();
    if (mo.sent) {
      if (!confirm(`${cur.y}年${cur.m}月の完了を取り消して、直せるようにしますか？\n（請求日・番号・入金期日は今の値のまま残ります）`)) return;
      delete mo.sent;
    } else {
      if (!lines().length) { toast('まだ明細がありません'); return; }
      const inf0 = info();
      if (!confirm(`${cur.y}年${cur.m}月の請求書をこの内容で完了にします。\n請求日 ${inf0.date}・番号 ${inf0.no}・入金期日 ${inf0.due}・${fmt(totals(lines()).total)}円\n完了すると明細や日付は変えられなくなります（PDFはいつでも作れます）。`)) return;
      // ここで最終固定
      Object.assign(mo, { no: inf0.no, date: inf0.date, due: inf0.due, subject: inf0.subject, note: inf0.note, sent: todayStr() });
    }
    save(); renderPreview(); toast(mo.sent ? '完了にしました' : '完了を取り消しました');
  });

  // ---------- これまで（設定の中） ----------
  function renderList() {
    const keys = Object.keys(st.m).filter((k) => lines(k).length).sort().reverse();
    $('history').innerHTML = keys.length ? keys.map((k) => {
      const [y, m] = k.split('-').map(Number), inf = info(k), t = totals(lines(k)), mo = st.m[k];
      return `<button type="button" class="hist" data-ym="${k}"><span><b>${y}年${m}月</b><small>No.${esc(inf.no)}・${lines(k).length}件</small></span>
        <span class="r"><b>${fmt(t.total)}円</b><small class="${mo.sent ? 'ok' : 'wait'}">${mo.sent ? '✓ 完了 ' + mo.sent : '作成中'}</small></span></button>`;
    }).join('') : '<p class="hint">まだありません。</p>';
  }
  $('history').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ym]'); if (!b) return;
    const [y, m] = b.dataset.ym.split('-').map(Number); cur = { y, m }; show('preview');
  });

  // ---------- 設定 ----------
  function renderSet() {
    document.querySelectorAll('[data-s]').forEach((el) => { el.value = st.s[el.dataset.s] ?? ''; });
    $('ver').textContent = APP_VERSION;
    renderTop(); renderList();
  }
  document.querySelectorAll('[data-s]').forEach((el) => el.addEventListener('change', () => { st.s[el.dataset.s] = el.value.trim(); save(); }));
  $('copyData').addEventListener('click', async () => {
    const txt = JSON.stringify({ seikyu: 1, s: st.s, m: st.m });
    try { await navigator.clipboard.writeText(txt); toast('コピーしました'); }
    catch { $('importText').value = txt; $('importText').select(); toast('下の欄の文字をコピーしてください'); }
  });
  // 「…#import=〇〇」のリンク（中身は base64url の JSON）か、JSON の文字そのもの
  function parseImport(text) {
    const t = String(text || '').trim();
    const m = t.match(/#import=([A-Za-z0-9_-]+)/);
    try {
      if (m) {
        const b = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
        return JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))));
      }
      return JSON.parse(t);
    } catch { return null; }
  }
  function applyImport(d, overwriteMonths) {
    st.s = { ...DEFAULTS, ...st.s, ...(d.s || {}) };
    // 送付済みの（これまでの）請求書は、その内容で置きかえる
    for (const [k, v] of Object.entries(d.m || {})) if (overwriteMonths || v.sent || !st.m[k] || !Object.keys(st.m[k].days || {}).length) st.m[k] = v;
    save();
  }
  // コピーしたリンク（またはデータの文字）を読み取って取り込む
  document.querySelectorAll('.pasteImport').forEach((b) => b.addEventListener('click', async () => {
    let txt = '';
    try { txt = await navigator.clipboard.readText(); } catch {}
    if (!txt) txt = prompt('コピーしたリンクをここに貼り付けてください') || '';
    const d = parseImport(txt);
    if (!d || d.seikyu !== 1) { toast('リンクが読み取れませんでした。もう一度コピーしてください'); return; }
    applyImport(d, false); render(); toast('情報を入れました');
  }));
  $('importData').addEventListener('click', () => {
    const d = parseImport($('importText').value);
    if (!d || d.seikyu !== 1) { toast('請求書のデータではありません'); return; }
    if (!confirm('取り込みます。同じ月の請求書は取り込んだ内容で上書きします。')) return;
    applyImport(d, true);
    $('importText').value = ''; renderSet(); toast('取り込みました');
  });
  // リンクから開いたときは自動で取り込む（作りかけの月は上書きしない）
  if (location.hash.startsWith('#import=')) {
    const d = parseImport(location.hash);
    history.replaceState(null, '', location.pathname);
    if (d && d.seikyu === 1) { applyImport(d, false); setTimeout(() => toast('情報を入れました'), 300); }
  }

  // ---------- 画面の切り替え ----------
  let view = 'make';
  const render = () => ({ make: renderMake, preview: renderPreview, set: renderSet })[view]();
  function show(v) {
    view = v;
    document.querySelectorAll('main.view').forEach((el) => { el.hidden = el.id !== 'view-' + v; });
    document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    if (v === 'make') resetForm();
    render(); window.scrollTo(0, 0);
  }
  document.querySelectorAll('.tabbar button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
  show('make');

  // ---------- 古いページなら読み込み直す ----------
  (async () => {
    try {
      const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' });
      const v = (await r.text()).trim();
      if (r.ok && v && v !== APP_VERSION && sessionStorage.getItem('seikyu.reload') !== v) {
        sessionStorage.setItem('seikyu.reload', v); location.reload();
      }
    } catch {}
  })();
})();
