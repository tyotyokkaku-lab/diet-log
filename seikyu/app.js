// 請求書：作業した日を追加していくと、その月の請求書（A4）ができあがる。データはこの端末の localStorage だけ
(() => {
  const APP_VERSION = '1.1.2';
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

  const DEFAULTS = {
    toName: '', toZip: '', toAddr: '', toTel: '', toPerson: '',
    meName: '', meZip: '', meAddr: '', meAddr2: '', meTel: '', meReg: '',
    bank1: '', bank2: '', bank3: '',
    price: '20000', item: '作業費', subject: '{月}月 作業',
    billDay: '28', dueDay: '0', rate: '10', nextNo: '1',
    note: '恐れ入りますが、振込手数料はご負担いただきますようお願いいたします。',
  };

  // ---------- 保存 ----------
  let st;
  try { st = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { st = {}; }
  st.s = { ...DEFAULTS, ...(st.s || {}) };
  st.m = st.m || {};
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
    // ほかの月で一番大きい番号＋1（なければ設定の「次の請求書番号」）
    let max = 0, width = 3;
    for (const [k, v] of Object.entries(st.m)) {
      if (k === ym || !v.no) continue;
      const n = toNum(v.no); if (Number.isFinite(n) && n > max) { max = n; width = Math.max(width, String(v.no).length); }
    }
    const next = Math.max(max + 1, toNum(st.s.nextNo) || 1);
    return pad(next, width);
  }
  function info(ym = curYm()) {
    const [y, m] = ym.split('-').map(Number);
    const mo = month(ym);
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
    return {
      subject: mo.subject ?? st.s.subject.replace(/\{月\}/g, m),
      date: mo.date ?? sDay(y, m, st.s.billDay),
      no: mo.no ?? defaultNo(ym),
      due: mo.due ?? sDay(ny, nm, st.s.dueDay),
    };
  }
  function lines(ym = curYm()) {
    const [, m] = ym.split('-').map(Number);
    const mo = month(ym);
    const out = Object.keys(mo.days).map(Number).sort((a, b) => a - b).map((d) => ({
      day: d, desc: `${pad(m)}/${pad(d)} ${(typeof mo.days[d] === 'object' && mo.days[d].t) || st.s.item}`, qty: 1,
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
  $('nextM').addEventListener('click', () => move(1));

  // ---------- 入力 ----------
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  function resetForm() {
    const t = todayStr();
    $('inDate').value = t.startsWith(curYm()) ? t : `${curYm()}-01`;
    $('inPrice').value = toNum(st.s.price) || '';
    $('inItem').value = st.s.item;
  }
  function renderMake() {
    renderTop();
    const ls = lines();
    $('cnt').textContent = `${ls.length}件`;
    $('lines').innerHTML = ls.length ? ls.map((l) =>
      `<div class="ln"><span class="desc">${esc(l.desc)}</span><b>${fmt(l.qty * l.price)}円</b>` +
      `<button type="button" class="ic" data-edit="${l.extra == null ? 'd' + l.day : 'e' + l.extra}" aria-label="直す">✎</button>` +
      `<button type="button" class="ic" data-del="${l.extra == null ? 'd' + l.day : 'e' + l.extra}" aria-label="消す">×</button></div>`
    ).join('') : '<p class="hint">まだありません。上で日付を選んで「追加する」。</p>';
  }
  $('addDay').addEventListener('click', () => {
    const v = $('inDate').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('日付を入れてください'); return; }
    const price = toNum($('inPrice').value); if (!Number.isFinite(price)) { toast('金額を入れてください'); return; }
    const [y, m, d] = v.split('-').map(Number);
    cur = { y, m };
    const mo = month(), item = $('inItem').value.trim();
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
  const jd = (s) => s || '';
  function paperHTML(ym) {
    const s = st.s, inf = info(ym), ls = lines(ym), t = totals(ls);
    const rows = ls.map((l) => `<tr><td class="l">${esc(l.desc)}</td><td>${fmt(l.qty)}</td><td class="r">${fmt(l.price)}</td><td class="r">${fmt(l.qty * l.price)}</td></tr>`);
    while (rows.length < 15) rows.push('<tr><td>&nbsp;</td><td></td><td></td><td></td></tr>');
    const br = (...a) => a.filter(Boolean).map(esc).join('<br>');
    return `
<div class="p-title">請求書</div>
<div class="p-head">
  <div class="p-to">
    <div class="p-toname">${esc(s.toName)}</div>
    <div class="p-small">${br(s.toZip && '〒' + s.toZip, s.toAddr)}</div>
    <div class="p-small p-gap">${br(s.toTel, s.toPerson && s.toPerson + '　様')}</div>
  </div>
  <div class="p-meta">
    <table><tr><th>請求日</th><td>${esc(jd(inf.date))}</td></tr>
    <tr><th>請求書番号</th><td>${esc(inf.no)}</td></tr>
    ${s.meReg ? `<tr><th>登録番号</th><td>${esc(s.meReg)}</td></tr>` : ''}</table>
  </div>
</div>
<div class="p-mid">
  <div class="p-left">
    <div class="p-small">下記の通りご請求申し上げます。</div>
    <div class="p-subject"><span>件名</span>${esc(inf.subject)}</div>
    <table class="p-box p-amt"><tr><th>小計</th><th>消費税</th><th class="wide">請求金額</th></tr>
      <tr><td>${fmt(t.sub)}円</td><td>${fmt(t.tax)}円</td><td class="big">${fmt(t.total)}円</td></tr></table>
    <table class="p-box p-bank"><tr><th class="c1">入金期日</th><th>振込先</th></tr>
      <tr><td class="c1">${esc(jd(inf.due))}</td><td class="l">${br(s.bank1, s.bank2, s.bank3)}</td></tr></table>
  </div>
  <div class="p-me p-small">${br(s.meName.replace(/\s+/, '　'), s.meZip && '〒' + s.meZip, s.meAddr, s.meAddr2, s.meTel && 'Tel: ' + s.meTel)}</div>
</div>
<table class="p-box p-items"><tr><th class="l0">摘要</th><th>数量</th><th>単価</th><th>明細金額</th></tr>${rows.join('')}</table>
<table class="p-box p-break"><tr><td class="k">内訳</td><td>${t.rate}%対象(税抜)<div class="tiny">${t.rate}%消費税</div></td><td class="r">${fmt(t.sub)}円<div class="tiny">${fmt(t.tax)}円</div></td></tr></table>
<div class="p-box p-note"><div class="p-small"><b>備考</b></div><div class="p-small">${esc(s.note).replace(/\n/g, '<br>')}</div></div>
<div class="p-page">1 / 1</div>`;
  }
  function fitPaper() {
    const w = $('paperWrap').clientWidth, sc = Math.min(1, w / 794);
    $('paper').style.transform = `scale(${sc})`;
    $('paperWrap').style.height = `${1123 * sc}px`;
  }
  function renderPreview() {
    const ym = curYm(), mo = renderTop(), inf = info(ym);
    $('fSubject').value = inf.subject; $('fDate').value = inf.date; $('fNo').value = inf.no; $('fDue').value = inf.due;
    $('paper').innerHTML = paperHTML(ym);
    $('pvStatus').textContent = mo.sent ? `（${mo.sent} に送付済み）` : '';
    $('sentBtn').textContent = mo.sent ? '送付待ちに戻す' : '送った（済みにする）';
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
    const mo = month();
    if (mo.no == null) { mo.no = info().no; save(); } // 番号を決める（あとで別の月を作っても変わらないように）
    document.title = `請求書_${mo.no}_${cur.y}年${cur.m}月`;
    window.print();
  });
  window.addEventListener('afterprint', () => { document.title = '請求書作成'; });
  $('sentBtn').addEventListener('click', () => {
    const mo = month();
    if (mo.sent) delete mo.sent;
    else { if (mo.no == null) mo.no = info().no; mo.sent = todayStr(); }
    save(); renderPreview(); toast(mo.sent ? '送付済みにしました' : '送付待ちに戻しました');
  });

  // ---------- これまで（設定の中） ----------
  function renderList() {
    const keys = Object.keys(st.m).filter((k) => lines(k).length).sort().reverse();
    $('history').innerHTML = keys.length ? keys.map((k) => {
      const [y, m] = k.split('-').map(Number), inf = info(k), t = totals(lines(k)), mo = st.m[k];
      return `<button type="button" class="hist" data-ym="${k}"><span><b>${y}年${m}月</b><small>No.${esc(inf.no)}・${lines(k).length}件</small></span>
        <span class="r"><b>${fmt(t.total)}円</b><small class="${mo.sent ? 'ok' : 'wait'}">${mo.sent ? '送付済み ' + mo.sent : '送付待ち'}</small></span></button>`;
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
    for (const [k, v] of Object.entries(d.m || {})) if (overwriteMonths || !st.m[k] || !Object.keys(st.m[k].days || {}).length) st.m[k] = v;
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
