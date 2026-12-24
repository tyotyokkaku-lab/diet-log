// シフトと報酬：日ごとのシフト・予定・報酬と、いつ・いくら入るかを1つの表で見る
(() => {
  const APP_VERSION = '2026-12-24e';
  const KEY = 'kyuryo.v1';
  const $ = (id) => document.getElementById(id);
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  const COLORS = ['', '#eccfec', '#f7e1d5', '#dcf0d0', '#c5e1f2', '#fbe9a9'];

  // ---------- データ ----------
  // types: kind = week（Amazon・税抜・週払い）/ month（井上商事・税込・翌月末払い）/ off（休み）
  // days[YYYY-MM-DD] = { t, in, out, pay, extra, fuel, plan, color }
  //   in / out（時間）は画面には出さない。種類の時間は、写真に「9-21」のように書かれたシフトを見分けるのに使う
  //   金額はその日に保存する（あとで種類の金額を変えても、過去の報酬は変わらない）
  // paid['w:日付' / 'm:日付'] = 実際に入った金額（入れると計算より優先）
  const defaults = () => ({
    types: [
      { id: 'mid', name: '中番', kind: 'week', color: '#c8d0d8', in: '09:00', out: '21:00', pay: 22374 },
      { id: 'late', name: '遅番', kind: 'week', color: '#cddcef', in: '12:00', out: '00:00', pay: 22920 },
      { id: 'truck', name: 'トラック', kind: 'month', color: '#bfe0a5', in: '', out: '', pay: 20000, fuel: 6000 },
      { id: 'off', name: '休み', kind: 'off', color: '#ffffff', in: '', out: '', pay: 0 },
    ],
    v: 5, days: {}, paid: {}, tax: 10, payday: 3, me: '',
  });
  const num = (v) => {
    const s = String(v ?? '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^0-9]/g, '');
    return Math.min(Number(s) || 0, 99999999);
  };
  const time = (v) => (/^\d\d:\d\d$/.test(v) ? v : '');
  const color = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : '');
  // その種類のシフトを入れた日の、最初の中身
  const fromType = (t) => ({ t: t?.id || '', in: t?.in || '', out: t?.out || '', pay: t?.kind === 'week' ? t.pay : 0, extra: t?.kind === 'month' ? t.pay : 0, fuel: t?.kind === 'month' ? t.fuel || 0 : 0 });
  const DATE = /^\d{4}-\d\d-\d\d$/;
  // 保存データ・取り込みファイルを、決まった形だけにして base に重ねる
  function merge(base, src) {
    // v1（最初の金額が0円だったころ）のデータ：0円のままの種類には最初の金額を入れ、0円の日にもその金額を入れる
    const v1 = !(src.v >= 2), first = v1 ? defaults().types : [];
    for (const t of Array.isArray(src.types) ? src.types : []) {
      if (!t || !t.id || !t.name) continue;
      const c = { id: String(t.id), name: String(t.name), kind: ['week', 'month', 'off'].includes(t.kind) ? t.kind : 'week',
        color: color(t.color) || '#ffffff', in: time(t.in), out: time(t.out), pay: num(t.pay), fuel: num(t.fuel), ...(t.gone ? { gone: true } : {}) };
      const f = first.find((x) => x.id === c.id);
      if (f && !c.pay) c.pay = f.pay;
      if (f && t.fuel == null) c.fuel = num(f.fuel);
      const i = base.types.findIndex((x) => x.id === c.id);
      if (i < 0) base.types.push(c); else base.types[i] = c;
    }
    for (const [k, d] of Object.entries(src.days || {})) {
      if (!DATE.test(k) || !d) continue;
      base.days[k] = { t: String(d.t || ''), in: time(d.in), out: time(d.out), pay: num(d.pay), extra: num(d.extra), fuel: num(d.fuel),
        plan: String(d.plan || ''), color: color(d.color) };
      const n = base.days[k], t = v1 && !n.pay && !n.extra && !n.fuel && base.types.find((x) => x.id === n.t);
      if (t) { const m = fromType(t); n.pay = m.pay; n.extra = m.extra; n.fuel = m.fuel; }
    }
    for (const [k, v] of Object.entries(src.paid || {})) if (/^[wm]:/.test(k) && DATE.test(k.slice(2))) base.paid[k] = num(v);
    // 使い始める前（11月）の井上商事の分。一度だけ入れ、あとで直したり消したりしたらそちらを優先する
    if (!(src.v >= 3)) base.paid['m:2026-12-31'] ??= 154470;
    // 同じく、11月の終わりに働いた分の Amazon 報酬（12/2に振込済み）
    if (!(src.v >= 4)) base.paid['w:2026-12-02'] ??= 142659;
    // 2026年12月の実際の金額（Excelの分）。シフトが同じで、まだ基本の金額のままの日にだけ一度入れる
    if (!(src.v >= 5)) {
      const real = { late: { pay: { '03': 23009, '04': 23009, '05': 83009, 10: 23009, 11: 23009, 12: 83009 } }, mid: { pay: { '06': 30465, '07': 30465 } },
        truck: { fuel: { '01': 5750, '08': 7700, '09': 5700, 17: 9040, 21: 5180, 22: 5580 } } };
      for (const [id, fs] of Object.entries(real)) for (const [f, days] of Object.entries(fs)) for (const [n, val] of Object.entries(days)) {
        const d = base.days['2026-12-' + n], t = base.types.find((x) => x.id === id);
        if (d?.t === id && (!d[f] || d[f] === fromType(t)[f])) d[f] = val;
      }
    }
    if (src.tax != null) base.tax = Math.min(num(src.tax), 100);
    if (src.me != null) base.me = String(src.me);
    if (src.payday != null) base.payday = num(src.payday) % 7;
    // 早番は使わないので選択肢から外す（前の版の保存データ・取り込みファイルに残っている分。入れてある日があれば残す）
    if (!Object.values(base.days).some((d) => d.t === 'early')) base.types = base.types.filter((t) => t.id !== 'early');
    return base;
  }
  function load() {
    try { return merge(defaults(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch { return defaults(); }
  }
  let S = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { alert('保存できませんでした。スマホの空き容量を確認してください。'); }
  }

  // ---------- 日付 ----------
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const add = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d); };
  const md = (k) => `${+k.slice(5, 7)}/${+k.slice(8)}`;
  const lastDay = (y, m) => new Date(y, m + 1, 0).getDate();
  const now = new Date();
  let Y = now.getFullYear(), M = now.getMonth();
  const monthKeys = (y, m) => Array.from({ length: lastDay(y, m) }, (_, i) => key(new Date(y, m, i + 1)));

  // ---------- 祝日（家計簿アプリと同じ計算） ----------
  const holCache = {};
  function holidays(y) {
    if (holCache[y]) return holCache[y];
    const set = new Set(), k = (m, d) => `${m}-${d}`;
    const nthMon = (m, n) => { const w = new Date(y, m - 1, 1).getDay(); return 1 + ((8 - w) % 7) + (n - 1) * 7; };
    const fixed = [[1, 1], [2, 11], [4, 29], [5, 3], [5, 4], [5, 5], [8, 11], [11, 3], [11, 23]];
    if (y >= 2020) fixed.push([2, 23]); else if (y >= 1989 && y <= 2018) fixed.push([12, 23]);
    fixed.forEach(([m, d]) => set.add(k(m, d)));
    if (y === 2019) { set.add(k(5, 1)); set.add(k(10, 22)); }
    set.add(k(1, nthMon(1, 2)));   // 成人の日
    set.add(k(9, nthMon(9, 3)));   // 敬老の日
    if (y === 2020) { set.add(k(7, 23)); set.add(k(7, 24)); set.delete(k(10, nthMon(10, 2))); set.delete(k(8, 11)); set.add(k(8, 10)); }
    else if (y === 2021) { set.add(k(7, 22)); set.add(k(7, 23)); set.delete(k(8, 11)); set.add(k(8, 8)); }
    else { set.add(k(7, nthMon(7, 3))); set.add(k(10, nthMon(10, 2))); } // 海の日・スポーツの日
    if (y === 2021) set.delete(k(7, nthMon(7, 3)));
    const sp = Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
    const au = Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
    set.add(k(3, sp)); set.add(k(9, au));
    // 国民の休日（祝日にはさまれた平日）
    for (let d = new Date(y, 0, 2); d.getFullYear() === y; d.setDate(d.getDate() + 1)) {
      const p = new Date(d), n = new Date(d); p.setDate(p.getDate() - 1); n.setDate(n.getDate() + 1);
      if (d.getDay() !== 0 && !set.has(k(d.getMonth() + 1, d.getDate())) && set.has(k(p.getMonth() + 1, p.getDate())) && set.has(k(n.getMonth() + 1, n.getDate()))) set.add(k(d.getMonth() + 1, d.getDate()));
    }
    // 振替休日（日曜の祝日の次の、祝日でない日）
    [...set].forEach((t) => {
      const [m, d] = t.split('-').map(Number), dt = new Date(y, m - 1, d);
      if (dt.getDay() !== 0) return;
      do dt.setDate(dt.getDate() + 1); while (set.has(k(dt.getMonth() + 1, dt.getDate())));
      if (dt.getFullYear() === y) set.add(k(dt.getMonth() + 1, dt.getDate()));
    });
    return (holCache[y] = set);
  }
  const isHoliday = (k) => { const [y, m, d] = k.split('-').map(Number); return holidays(y).has(`${m}-${d}`); };
  // 祝日なら、次の平日（土日・祝日でない日）
  function paidOn(k) {
    if (!isHoliday(k)) return k;
    let d = add(k, 1);
    while (isHoliday(d) || [0, 6].includes(parse(d).getDay())) d = add(d, 1);
    return d;
  }

  // ---------- 計算 ----------
  const yen = (n) => '¥' + n.toLocaleString('ja-JP');
  const typeOf = (id) => S.types.find((t) => t.id === id);
  const live = () => S.types.filter((t) => !t.gone);
  const sumOf = (keys, f) => keys.reduce((a, k) => a + (S.days[k]?.[f] || 0), 0);
  const withTax = (n) => Math.floor((n * (100 + S.tax)) / 100);
  // その日に入るお金。計算した金額と、実際の金額（入れてあれば）
  function payments(k) {
    const d = parse(k), out = [];
    // Amazon 報酬：決まった曜日が祝日なら次の平日に入る。合計する7日間は変わらない
    for (let i = 0; i < 14; i++) {
      const w = add(k, -i);
      if (parse(w).getDay() !== S.payday || paidOn(w) !== k) continue;
      const from = add(w, -7); // 前の入金日〜入金日の前日（水曜入金なら、水曜〜翌週火曜）
      out.push({ id: 'w:' + w, label: 'Amazon 報酬', sub: `${md(from)}〜${md(add(w, -1))}の分${i ? `・${md(w)}が祝日のため` : ''}`, calc: withTax(sumOf(Array.from({ length: 7 }, (_, n) => add(from, n)), 'pay')) });
    }
    if (d.getDate() === lastDay(d.getFullYear(), d.getMonth())) {
      const p = new Date(d.getFullYear(), d.getMonth() - 1, 1), ks = monthKeys(p.getFullYear(), p.getMonth());
      out.push({ id: 'm:' + k, label: '井上商事', sub: `${p.getMonth() + 1}月の分・燃料費込み`, calc: sumOf(ks, 'extra') + sumOf(ks, 'fuel') });
    }
    return out.map((p) => ({ ...p, amount: S.paid[p.id] ?? p.calc }));
  }

  // ---------- 表示 ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // 背景色の明るさに合わせて文字を黒か白にする
  const paintCss = (c) => {
    if (!c) return '';
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    return `background:${c};color:${r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#15181d' : '#fff'}`;
  };
  // 予定の色：自分で選んだ色がなければ、彼女はピンク、それ以外はオレンジ
  const planColor = (plan, c) => (!plan ? '' : c || (plan.includes('彼女') ? '#f8bfd2' : '#fbcf9d'));
  const chip = (t) => (t.kind === 'off' ? `<span class="sh off">${esc(t.name)}</span>` : `<span class="sh" style="${paintCss(t.color)}">${esc(t.name)}</span>`);

  history.scrollRestoration = 'manual'; // 開き直したら、いつも一番上から
  // タブ（shift / pay）。開いたときはいつもシフト
  let tab = 'shift';
  function drawTab() {
    for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === tab);
    for (const e of document.querySelectorAll('[data-for]')) e.hidden = e.dataset.for !== tab;
  }

  // この日より前の行をグレーにする。今日の分は正午（12時）からグレー
  const grayBefore = () => { const d = new Date(); return key(new Date(d.getFullYear(), d.getMonth(), d.getDate() + (d.getHours() >= 12 ? 1 : 0))); };
  let drawnGray = '';

  let twoOpen = null; // 入金（2件）の内訳を開いている日
  let qk = null; // 1日ずつ入れる画面で選んでいる日
  function render() {
    drawTab();
    document.documentElement.style.scrollPaddingTop = `${$('top').offsetHeight}px`; // 固定した部分の下に隠れないように
    const ks = monthKeys(Y, M), today = key(new Date()), gray = drawnGray = grayBefore();
    $('title').textContent = `${Y}年 ${M + 1}月`;
    // 週払いは税抜に消費税を足す。井上商事の報酬・燃料費は税込なのでそのまま
    const week = Math.round((sumOf(ks, 'pay') * (100 + S.tax)) / 100), inoue = sumOf(ks, 'extra'), fuel = sumOf(ks, 'fuel');
    $('totalL').textContent = `${M + 1}月報酬`;
    $('total').textContent = yen(week + inoue);
    $('split').innerHTML = `<div><span>Amazon 報酬</span><b>${yen(week)}</b></div><div><span>井上商事${fuel ? `<small>ほかに燃料費 ${yen(fuel)}</small>` : ''}</span><b>${yen(inoue)}</b></div>`;
    $('split').hidden = !inoue && !fuel;
    // 振込額：この月に振り込まれる合計（先月働いた分も、井上商事の燃料費も含む）。残額：そのうち明日からの分
    const paidSum = (a) => yen(a.flatMap(payments).reduce((n, p) => n + p.amount, 0));
    $('paidIn').textContent = paidSum(ks);
    $('rest').textContent = paidSum(ks.filter((k) => k > today));
    const cnt = S.types.map((t) => [t.name, ks.filter((k) => S.days[k]?.t === t.id).length]).filter((x) => x[1]).map(([n, c]) => `${esc(n)} ${c}日`);
    $('counts').innerHTML = cnt.join('・') || 'まだシフトが入っていません';
    $('hint').hidden = S.types.some((t) => t.pay) || Object.values(S.days).some((d) => d.pay || d.extra);

    $('days').innerHTML = ks.map((k) => {
      const d = S.days[k] || {}, t = typeOf(d.t), w = parse(k).getDay();
      const cls = `${k < gray ? ' past' : ''}${k === today ? ' today' : ''}${w === 0 || isHoliday(k) ? ' sun' : w === 6 ? ' sat' : ''}`;
      const head = `<span class="dt">${+k.slice(8)}日<i>${WD[w]}</i></span>${t ? chip(t) : '<span></span>'}`;
      if (tab === 'shift') return `<div class="ds${cls}${k === qk ? ' cur' : ''}"><button type="button" class="d" data-k="${k}">${head}</button><div class="pl"><span style="${paintCss(planColor(d.plan, d.color))}">${esc(d.plan || '')}</span><input data-plan="${k}" aria-label="${md(k)}の予定" autocomplete="off" enterkeyhint="done" value="${esc(d.plan || '')}"></div></div>`;
      const am = (d.pay ? d.pay.toLocaleString() : '') + (d.extra ? d.extra.toLocaleString() : '');
      const ins = payments(k).filter((p) => p.amount);
      // 入金は右端に数字だけ出す。週払いと月末の井上商事が重なった日は合計と（2件）を出し、押すと内訳が開く
      return `<button type="button" data-k="${k}" class="d${cls}">${head}
        <span class="am fu"${t?.kind === 'month' ? ' data-fuel' : ''}>${d.fuel || t?.kind === 'month' ? num(d.fuel).toLocaleString() : ''}</span><span class="am">${am}</span><span class="am got"${ins.length > 1 ? ' data-two' : ''}>${ins.length ? ins.reduce((a, p) => a + p.amount, 0).toLocaleString() : ''}${ins.length > 1 ? `<small>(${ins.length}件)</small>` : ''}</span>${ins.length > 1 && twoOpen === k ? `<span class="in">${ins.map((p) => `<span>${p.id[0] === 'w' ? p.label : '井上商事 報酬'}<b>${p.amount.toLocaleString()}円</b></span>`).join('')}</span>` : ''}</button>`;
    }).join('');

    // 今月働いた分のうち、来月に入るもの
    const lastPay = ks.filter((k) => parse(k).getDay() === S.payday).pop();
    const restKeys = ks.filter((k) => k >= lastPay);
    const n = new Date(Y, M + 2, 0);
    $('carry').innerHTML = (restKeys.length ? `<div><span>Amazon 報酬<small>${md(restKeys[0])}〜${md(ks.at(-1))}に働いた分・${md(paidOn(add(lastPay, 7)))}に入金</small></span><b>${yen(withTax(sumOf(restKeys, 'pay')))}</b></div>` : '')
      + `<div class="big"><span>井上商事 ${M + 1}月の合計<small>報酬＋燃料費（税込）・${md(key(n))}に入金</small></span><b>${yen(inoue + fuel)}</b></div>`;
  }

  const go = (n) => { const d = new Date(Y, M + n, 1); Y = d.getFullYear(); M = d.getMonth(); render(); };
  $('prev').onclick = () => go(-1);
  $('next').onclick = () => go(1);
  $('title').onclick = () => { const d = new Date(); Y = d.getFullYear(); M = d.getMonth(); render(); };

  document.querySelector('.tabs').onclick = (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) setTab(b.dataset.tab);
  };
  function setTab(t) {
    if (t === tab) return;
    tab = t;
    render();
  }

  // 左右のスワイプで移動する。12月シフト → 12月報酬 → 1月シフト → 1月報酬 … の順（左へ＝次、右へ＝前）
  // 一番上の月の表示の上でスワイプすると、タブはそのままで月だけ動く。文字を打っている欄の上では動かさない
  (() => {
    const main = document.querySelector('main');
    let from = null, side = false, dx = 0, head = false;
    document.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      side = false; dx = 0; head = !!e.target.closest?.('.month');
      from = e.touches.length === 1 && !(e.target === document.activeElement && e.target.matches('input, select')) && !e.target.closest?.('dialog, #quick') ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (!from || e.touches.length !== 1) return;
      const x = e.touches[0].clientX - from.x, y = e.touches[0].clientY - from.y;
      if (!side) {
        if (Math.abs(x) < 10 && Math.abs(y) < 10) return;
        if (Math.abs(x) < Math.abs(y) * 1.3) { from = null; return; } // 縦のスクロール
        side = true;
      }
      if (e.cancelable) e.preventDefault();
      dx = x;
      main.style.transform = `translateX(${x * 0.6}px)`;
    }, { passive: false });
    const end = (e) => {
      if (side) {
        if (e.cancelable) e.preventDefault(); // 指を離したところの行を押したことにしない
        const next = dx < 0, far = Math.abs(dx) > 70 || (Math.abs(dx) > 30 && Math.abs(dx) / (e.timeStamp - from.at) > 0.4);
        const at = main.style.transform;
        main.style.transform = '';
        if (e.type === 'touchend' && far) {
          if (qk !== null) closeQuick();
          document.activeElement?.blur();
          const month = head || next === (tab === 'pay'); // 報酬から次へ、シフトから前へは月をまたぐ
          if (!head) setTab(tab === 'pay' ? 'shift' : 'pay');
          if (month) go(next ? 1 : -1);
          main.animate([{ transform: `translateX(${dx < 0 ? 40 : -40}%)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
        } else main.animate([{ transform: at }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
      }
      from = null; side = false;
    };
    document.addEventListener('touchend', end);
    document.addEventListener('touchcancel', end);
  })();

  // ---------- シフトを入れる ----------
  const put = (k, d) => { if (d.t || d.plan) S.days[k] = d; else delete S.days[k]; };
  const typeButtons = (sel, none) => live().map((t) => `<button type="button" data-t="${esc(t.id)}" aria-pressed="${t.id === sel}" style="${t.kind === 'off' ? 'color:var(--sun)' : paintCss(t.color)}">${esc(t.name)}</button>`).join('')
    + `<button type="button" data-t="" aria-pressed="${sel === ''}">${none}</button>`;

  $('days').onclick = (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (!k) return;
    if (e.target.closest('[data-two], .in')) { twoOpen = twoOpen === k ? null : k; render(); return; }
    if (e.target.closest('[data-fuel]')) { openFuel(k); return; }
    if (tab === 'shift') openQuick(k); else openDay(k);
  };
  function setShift(k, id) {
    const old = S.days[k] || {};
    if ((old.t || '') === id) return; // 同じシフトなら、手で直した金額を残す
    put(k, { ...fromType(typeOf(id)), plan: old.plan || '', color: old.color || '' });
    save();
  }

  // 1日ずつサクサク入れる：シフトを押すと入って次の日へ進む（月末の次は翌月の1日）
  let undo = [];
  function openQuick(k) {
    if (qk === null) undo = [];
    document.activeElement?.blur();
    qk = k;
    const d = parse(k), day = S.days[k] || {};
    Y = d.getFullYear(); M = d.getMonth();
    $('quick').hidden = false;
    document.body.classList.add('quicking');
    render();
    $('qDate').textContent = `${md(k)}（${WD[d.getDay()]}${isHoliday(k) ? '・祝' : ''}）`;
    $('qNow').textContent = [typeOf(day.t)?.name || '未入力', day.plan].filter(Boolean).join('・');
    $('qTypes').innerHTML = typeButtons(day.t || null, '消す');
    $('qUndo').disabled = !undo.length;
    // 選んでいる日が、下の画面に隠れないようにする
    const r = document.querySelector('.ds.cur').getBoundingClientRect(), bottom = $('quick').getBoundingClientRect().top - 40;
    if (r.bottom > bottom) scrollBy(0, r.bottom - bottom); else { const top = $('top').offsetHeight + 6; if (r.top < top) scrollBy(0, r.top - top); }
  }
  function closeQuick() {
    if (qk === null) return;
    qk = null; undo = [];
    $('quick').hidden = true;
    document.body.classList.remove('quicking');
    document.querySelector('.ds.cur')?.classList.remove('cur');
  }
  $('qTypes').onclick = (e) => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    undo.push([qk, S.days[qk]]);
    setShift(qk, b.dataset.t);
    openQuick(add(qk, 1));
  };
  $('qUndo').onclick = () => {
    const [k, d] = undo.pop();
    if (d) S.days[k] = d; else delete S.days[k];
    save(); openQuick(k);
  };
  $('qPrev').onclick = () => openQuick(add(qk, -1));
  $('qNext').onclick = () => openQuick(add(qk, 1));
  $('qClose').onclick = closeQuick;
  $('qMore').onclick = () => { const k = qk; closeQuick(); openDay(k); };
  // 外側（日にちの行以外）をタップしたら閉じる
  document.addEventListener('click', (e) => {
    if (qk !== null && !e.composedPath().some((n) => n === $('quick') || n.dataset?.k)) closeQuick();
  });

  // 予定は打つたびに保存する。打っている欄が消えないように、表は描き直さない
  $('days').oninput = (e) => {
    const k = e.target.dataset.plan;
    if (!k) return;
    const d = { ...fromType(null), plan: '', color: '', ...S.days[k] };
    d.plan = e.target.value.trim();
    if (!d.plan) d.color = '';
    const s = e.target.previousElementSibling; // 文字の後ろに敷く色
    s.textContent = d.plan && e.target.value;
    s.style.cssText = paintCss(planColor(d.plan, d.color));
    put(k, d); save();
  };
  $('days').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.dataset.plan) e.target.blur(); };

  // 1日の編集（シフトのタブでは予定、報酬のタブではお金の欄を出す）
  let cur = null, curType = '', curColor = '';
  const show = (n) => (n ? n.toLocaleString() : '');
  function drawDay() {
    const kind = typeOf(curType)?.kind;
    $('dTypes').innerHTML = typeButtons(curType, 'なし');
    $('dWork').hidden = !kind || kind === 'off' || tab !== 'pay';
    $('dPayL').hidden = kind !== 'week';
    $('dTruck').hidden = kind !== 'month';
    $('dPaid').hidden = tab !== 'pay';
    $('dPlanBox').hidden = tab !== 'shift';
    $('dColors').innerHTML = COLORS.map((c) => `<button type="button" data-c="${c}" aria-label="${c ? '予定の色' : '自動の色'}" aria-pressed="${c === curColor}" style="${paintCss(c || planColor($('dPlan').value.trim() || '予定', ''))}">${c ? '' : '自動'}</button>`).join('');
  }
  function fill(d) {
    $('dPay').value = show(d.pay); $('dExtra').value = show(d.extra); $('dFuel').value = show(d.fuel);
  }
  function openDay(k) {
    const d = S.days[k] || {};
    cur = k; curType = d.t || ''; curColor = d.color || '';
    $('dTitle').textContent = `${+k.slice(5, 7)}月${+k.slice(8)}日（${WD[parse(k).getDay()]}${isHoliday(k) ? '・祝' : ''}）`;
    fill(d);
    $('dPlan').value = d.plan || '';
    $('dPaid').innerHTML = payments(k).map((p) => `<label>実際の入金：${p.label}（${p.sub}）<input data-p="${p.id}" inputmode="numeric" autocomplete="off" placeholder="計算では ${p.calc.toLocaleString()}" value="${p.id in S.paid ? S.paid[p.id].toLocaleString() : ''}"></label>`).join('');
    drawDay();
    $('day').showModal();
    document.activeElement?.blur(); // 最初のボタンに枠が付いて、選んでいるように見えるのを防ぐ
    $('day').scrollTop = 0;
  }
  $('dTypes').onclick = (e) => {
    const b = e.target.closest('[data-t]');
    if (!b || b.dataset.t === curType) return;
    curType = b.dataset.t; fill(fromType(typeOf(curType))); drawDay();
  };
  $('dPlan').oninput = drawDay;
  $('dColors').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { curColor = b.dataset.c; drawDay(); } };
  // 燃料費の数字を押したとき：燃料費だけの小さい画面。数字は選んだ状態なので、打てば置き換わる
  let fk = null;
  function openFuel(k) {
    fk = k;
    $('fTitle').textContent = `${md(k)}（${WD[parse(k).getDay()]}${isHoliday(k) ? '・祝' : ''}）の燃料費`;
    $('fVal').value = show(S.days[k].fuel);
    $('fuel').showModal();
    $('fVal').focus();
    $('fVal').setSelectionRange(0, $('fVal').value.length);
  }
  $('fForm').onsubmit = (e) => {
    e.preventDefault();
    S.days[fk].fuel = num($('fVal').value);
    save(); render(); $('fuel').close();
  };

  $('dSave').onclick = () => {
    const kind = typeOf(curType)?.kind, at = S.days[cur]?.t === curType ? S.days[cur] : fromType(typeOf(curType)), plan = $('dPlan').value.trim();
    put(cur, {
      t: curType, in: at.in, out: at.out,
      pay: kind === 'week' ? num($('dPay').value) : 0,
      extra: kind === 'month' ? num($('dExtra').value) : 0, fuel: kind === 'month' ? num($('dFuel').value) : 0,
      plan, color: plan ? curColor : '',
    });
    for (const i of $('dPaid').querySelectorAll('[data-p]')) { if (i.value.trim()) S.paid[i.dataset.p] = num(i.value); else delete S.paid[i.dataset.p]; }
    save(); render(); $('day').close();
  };

  // ---------- 設定 ----------
  function drawSet() {
    $('tList').innerHTML = live().map((t) => `<button type="button" data-t="${esc(t.id)}">${chip(t)}<small>${t.fuel ? `＋燃料費 ${yen(t.fuel)}` : ''}</small><span>${t.kind === 'off' ? '' : yen(t.pay)}</span></button>`).join('');
    $('sTax').value = S.tax; $('sDay').value = S.payday; $('sMe').value = S.me; drawKey();
  }
  // 開いたら、中身が見えるところまで送る
  $('set').ontoggle = () => { if ($('set').open) { drawSet(); $('set').scrollIntoView({ block: 'start', behavior: 'smooth' }); } };
  $('sTax').onchange = () => { S.tax = Math.min(num($('sTax').value), 100); $('sTax').value = S.tax; save(); render(); };
  $('sDay').onchange = () => { S.payday = +$('sDay').value; save(); render(); };

  let ed = null;
  function drawKind() {
    $('tWork').hidden = $('tKind').value === 'off';
    $('tFuelL').hidden = $('tKind').value !== 'month';
    $('tPayL').textContent = $('tKind').value === 'month' ? '1日の報酬（税込）' : '1日の報酬（税抜）';
  }
  function openType(t) {
    ed = t;
    $('tTitle').textContent = t ? `${t.name}を変える` : '種類を増やす';
    $('tName').value = t?.name || ''; $('tKind').value = t?.kind || 'week'; $('tPay').value = show(t?.pay); $('tFuel').value = show(t?.fuel);
    $('tColor').value = t?.color || '#f6d3da';
    $('tDel').hidden = !t;
    drawKind(); $('type').showModal();
  }
  $('tKind').onchange = drawKind;
  $('tList').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) openType(typeOf(b.dataset.t)); };
  $('tAdd').onclick = () => openType(null);
  $('tSave').onclick = () => {
    const name = $('tName').value.trim();
    if (!name) { alert('名前を入れてください'); return; }
    const kind = $('tKind').value, off = kind === 'off';
    const t = { id: ed?.id || 't' + Date.now().toString(36), name, kind, color: $('tColor').value, in: off ? '' : ed?.in || '', out: off ? '' : ed?.out || '', pay: off ? 0 : num($('tPay').value), fuel: kind === 'month' ? num($('tFuel').value) : 0 };
    if (ed) {
      const was = fromType(ed), will = fromType(t), today = key(new Date());
      for (const [k, d] of Object.entries(S.days)) {
        if (d.t !== t.id) continue;
        // まだ0円の日には、過去の日でも入れる（金額を決める前にシフトを入れた分）
        const empty = !d.pay && !d.extra && !d.fuel;
        for (const f of ['pay', 'extra', 'fuel']) if (empty || (k > today && d[f] === was[f])) d[f] = will[f];
      }
      S.types[S.types.indexOf(ed)] = t;
    } else S.types.push(t);
    save(); render(); drawSet(); $('type').close();
  };
  $('tDel').onclick = () => {
    if (!confirm(`「${ed.name}」を選べないようにします。もう入れてある日はそのまま残ります。`)) return;
    ed.gone = true;
    save(); render(); drawSet(); $('type').close();
  };

  // ---------- 写真からシフトを入れる（Claude API） ----------
  const MODEL = 'claude-opus-5-6';
  const KEY_KEY = 'kyuryo.apiKey';
  // 同じサイトのシフト共有・食事ログに入れたキーがあれば、それも使う
  const KEYS = [KEY_KEY, 'shiftcal.apiKey', 'shiftcal.sharedKey', 'dietlog.apiKey'];
  const getKey = () => { try { return KEYS.map((k) => localStorage.getItem(k)).find(Boolean) || ''; } catch { return ''; } };
  const sdk = async () => {
    try { return (await import('../vendor/anthropic-sdk-1.3.0.js')).default; } catch { throw new Error('通信できませんでした。電波の状態を確認してください。'); }
  };
  const drawKey = () => { $('keyState').textContent = getKey() ? 'キーは設定済みです。このスマホの中にだけ保存され、バックアップには入りません。' : 'シフト共有アプリで使っているのと同じキーを貼り付けてください。このスマホの中にだけ保存されます。'; };
  $('sMe').onchange = () => { S.me = $('sMe').value.trim(); save(); };
  $('bKey').onclick = async () => {
    const v = $('sKey').value.replace(/[\s\u200b-\u200d\ufeff]/g, '');
    if (v && !/^sk-ant-[A-Za-z0-9_-]{80,}$/.test(v)) { alert('APIキーの形ではないようです。sk-ant- で始まる長いキーを、全部コピーして貼り付けてください。'); return; }
    if (v) { localStorage.setItem(KEY_KEY, v); $('sKey').value = ''; drawKey(); }
    if (!getKey()) { alert('APIキーを貼り付けてください。'); return; }
    $('bKey').disabled = true;
    try {
      const A = await sdk();
      await new A({ apiKey: getKey(), dangerouslyAllowBrowser: true }).models.list({ limit: 1 }); // 料金はかからない
      alert('このキーは使えます。');
    } catch (e) { alert(await explain(e)); }
    $('bKey').disabled = false;
  };
  async function explain(e) {
    const A = await sdk().catch(() => null);
    if (!A || !(e instanceof A.APIError)) return e.message;
    if (e instanceof A.AuthenticationError) return 'APIキーが使えません。「設定」でキーを入れ直してください。';
    if (e instanceof A.RateLimitError) return '混み合っています。少し待ってからもう一度試してください。';
    if (e instanceof A.APIConnectionError) return '通信できませんでした。電波の状態を確認してください。';
    if (e.status === 400 && /credit|balance/i.test(e.message)) return 'APIのクレジット残高が足りないようです。';
    return `読み取りに失敗しました（${e.status ?? ''}）：${e.message}`;
  }

  // 小さい文字も読めるよう、長辺2400pxまでのJPEGにする
  async function toJpeg(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((ok, ng) => { img.onload = ok; img.onerror = () => ng(new Error('画像を読み込めませんでした。')); img.src = url; });
      const r = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * r); cv.height = Math.round(img.naturalHeight * r);
      const c = cv.getContext('2d');
      c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(img, 0, 0, cv.width, cv.height);
      return cv.toDataURL('image/jpeg', 0.9).split(',')[1];
    } finally { URL.revokeObjectURL(url); }
  }

  async function readPhotos(files, signal) {
    const imgs = [];
    for (const f of files) imgs.push(await toJpeg(f));
    const str = (description) => ({ type: 'string', description });
    const schema = {
      type: 'object', additionalProperties: false, required: ['entries', 'note'],
      properties: {
        entries: { type: 'array', items: {
          type: 'object', additionalProperties: false, required: ['date', 'shift', 'label', 'plan'],
          properties: {
            date: str('YYYY-MM-DD'),
            shift: { type: 'string', enum: [...live().map((t) => t.id), 'other', 'none'], description: 'シフトの種類の id。一覧に当てはまらない仕事は other、シフトが読み取れず予定だけなら none' },
            label: str('画像に書かれていたシフトの文字。なければ空文字'),
            plan: str('仕事以外の予定の名前。なければ空文字'),
          } } },
        note: str('迷った点を日本語で短く。なければ空文字'),
      },
    };
    const prompt = `勤務シフトが写った画像です（シフト表、Excel、カレンダー、LINEなど）。本人のシフトを日ごとに entries に入れてください。

シフトの種類（id：名前）：
${live().map((t) => `- ${t.id}：${t.name}${t.in && t.out ? `（${t.in}〜${t.out}）` : ''}${t.kind === 'off' ? '（公休・有給・希望休・「休」「×」なども）' : ''}`).join('\n')}

- 今日は ${key(new Date())}、アプリで表示中の月は ${Y}年${M + 1}月です。画像に年や月がなければ、表示中の月として読んでください。曜日が書かれていれば、日付と合うか確かめてください。
- 名前の略や、時刻だけの書き方（例「9-21」）も、上の一覧で当てはまるものにしてください。当てはまらないものを無理に近いものにせず、other にしてください。
- 本人の名前：${S.me || '（未設定）'}。何人も並んだ表では本人の行・列だけを読んでください。どれが本人かわからないときは entries を空にして、note に「どの行が自分かわかりませんでした。設定で自分の名前を入れてください」と書いてください。
- 空欄が明らかに休みを表す表なら休みにし、そうでない空欄の日は出力しないでください。
- 1日1件にまとめ、はっきり読めない日は出力せずに note に日付を書いてください。`;
    const A = await sdk();
    const res = await new A({ apiKey: getKey(), dangerouslyAllowBrowser: true }).beta.messages.create({
      model: MODEL, max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: [...imgs.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: prompt }] }],
    }, { signal });
    if (res.stop_reason !== 'end_turn') throw new Error('うまく読み取れませんでした。もう一度試すか、別の写真を選んでください。');
    try { return JSON.parse(res.content.filter((b) => b.type === 'text').pop().text); } catch { throw new Error('うまく読み取れませんでした。もう一度試してください。'); }
  }

  // 読み取った内容をカレンダーに入れる。変わった日と、入れられなかった日を返す
  function applyPhoto(data) {
    const byDate = new Map((data.entries || []).filter((e) => DATE.test(e.date) && key(parse(e.date)) === e.date).map((e) => [e.date, e]));
    const list = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
    const changes = [], skipped = [];
    const text = (d) => [typeOf(d.t)?.name, d.plan].filter(Boolean).join(' ') || 'なし';
    for (const e of list) {
      const old = { ...fromType(null), plan: '', color: '', ...S.days[e.date] };
      const t = live().find((x) => x.id === e.shift);
      if (e.shift === 'other') skipped.push(`${md(e.date)}「${e.label || '？'}」`);
      // 同じシフトなら、手で直した金額や燃料費を残す
      const d = t && t.id !== old.t ? { ...fromType(t), plan: old.plan, color: old.color } : { ...old };
      if (e.plan?.trim()) d.plan = e.plan.trim();
      if (text(d) === text(old)) continue;
      changes.push({ k: e.date, from: text(old), to: text(d) });
      put(e.date, d);
    }
    return { list, changes, skipped };
  }

  let before = null, ctl = null;
  function photoView(title, body, ok) {
    $('pTitle').textContent = title; $('pBody').innerHTML = body; $('pOk').textContent = ok;
    $('pUndo').hidden = !before;
    if (!$('shot').open) $('shot').showModal();
    $('shot').scrollTop = 0;
  }
  $('photo').onchange = async () => {
    const files = [...$('photo').files].slice(0, 6);
    $('photo').value = '';
    if (!files.length) return;
    before = null;
    if (!getKey()) { photoView('APIキーが必要です', '<p>「設定」の「写真の読み取り」に、シフト共有アプリと同じ Claude APIキーを入れてください。</p>', '閉じる'); return; }
    const my = ctl = new AbortController();
    photoView('読み取っています…', '<p>十数秒〜1分ほどかかります。終わるとそのままシフトが入ります。</p>', 'やめる');
    try {
      const data = await readPhotos(files, my.signal);
      if (my.signal.aborted) return;
      const prev = JSON.stringify(S.days), { list, changes, skipped } = applyPhoto(data);
      if (changes.length) {
        before = prev; save();
        const d = parse(changes[0].k); Y = d.getFullYear(); M = d.getMonth(); render();
      }
      const warn = [skipped.length ? `「設定」にない種類なので入れていません：${skipped.join('、')}` : '', data.note].filter(Boolean).map((s) => `<p class="warn">${esc(s)}</p>`).join('');
      photoView(changes.length ? `${changes.length}日分を入れました` : list.length ? '変わった日はありません' : '読み取れませんでした',
        (list.length ? `<p>${list.length}日分を読み取りました。${changes.length ? '変わった日を確認してください。' : ''}</p>` : '<p>シフトが見つかりませんでした。</p>') + warn
        + (changes.length ? `<ul class="changes">${changes.map((c) => `<li><span>${md(c.k)}（${WD[parse(c.k).getDay()]}）</span><span>${esc(c.to)}${c.from !== 'なし' ? `<br><small>前：${esc(c.from)}</small>` : ''}</span></li>`).join('')}</ul>` : ''), 'OK');
    } catch (e) {
      if (!my.signal.aborted) photoView('読み取れませんでした', `<p>${esc(await explain(e))}</p>`, '閉じる');
    } finally { if (ctl === my) ctl = null; }
  };
  // close イベントは遅れて届き、次に始めた読み取りまで止めてしまうので使わない
  const endPhoto = () => { ctl?.abort(); before = null; $('shot').close(); };
  $('pOk').onclick = endPhoto;
  $('shot').addEventListener('cancel', (e) => { e.preventDefault(); endPhoto(); });
  $('pUndo').onclick = () => { S.days = JSON.parse(before); save(); render(); endPhoto(); };

  // バックアップ
  $('bExport').onclick = async () => {
    const file = new File([JSON.stringify(S, null, 1)], `シフトと報酬_${key(new Date())}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  $('bFile').onchange = async () => {
    const f = $('bFile').files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text()), n = Object.keys(d.days || {}).length;
      if (!d || (!d.days && !d.types)) throw 0;
      if (confirm(`${n}日分のデータを取り込みます。同じ日は上書きされます。`)) {
        merge(S, d); save(); render(); $('set').open = false; scrollTo(0, 0);
      }
    } catch { alert('このファイルは取り込めませんでした。このアプリのバックアップファイルを選んでください。'); }
    $('bFile').value = '';
  };

  for (const dlg of document.querySelectorAll('dialog')) {
    const close = () => (dlg.id === 'shot' ? endPhoto() : dlg.close());
    dlg.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) return close();
      // 外側をタップしたら閉じる。写真を読み取っている間は、うっかり止めないように閉じない
      const r = dlg.getBoundingClientRect();
      const out = e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right;
      if (e.target === dlg && out && !(dlg.id === 'shot' && ctl)) close();
    });

    pullToClose(dlg, close);
  }
  pullToClose($('quick'), closeQuick);

  // 下に引っぱって閉じる。つまみ・見出しからはいつでも、中身からは一番上までスクロールしているときだけ
  function pullToClose(dlg, close) {
    let from = null, drag = false, dy = 0;
    const settle = (closing) => {
      dlg.style.transition = 'transform .18s ease-out';
      dlg.style.transform = closing ? 'translateY(100%)' : '';
      setTimeout(() => { if (closing) close(); dlg.style.transition = dlg.style.transform = ''; }, 190);
    };
    dlg.addEventListener('touchstart', (e) => {
      const t = e.touches[0], r = dlg.getBoundingClientRect();
      drag = false; dy = 0;
      const ok = e.touches.length === 1 && t.clientY >= r.top && e.target !== document.activeElement && (e.target.closest('.grab, h3') || dlg.scrollTop <= 0);
      from = ok ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
    }, { passive: true });
    dlg.addEventListener('touchmove', (e) => {
      if (!from || e.touches.length !== 1) return;
      const x = e.touches[0].clientX - from.x, y = e.touches[0].clientY - from.y;
      if (!drag) {
        if (Math.abs(x) < 8 && Math.abs(y) < 8) return;
        if (y <= 0 || Math.abs(x) > y) { from = null; return; }
        drag = true; dlg.style.transition = 'none';
      }
      e.preventDefault();
      dy = Math.max(0, y);
      dlg.style.transform = `translateY(${dy}px)`;
    }, { passive: false });
    const end = (e) => {
      if (drag) settle(e.type === 'touchend' && (dy > Math.min(110, dlg.offsetHeight * 0.3) || (dy > 40 && dy / (e.timeStamp - from.at) > 0.5)));
      from = null; drag = false;
    };
    dlg.addEventListener('touchend', end);
    dlg.addEventListener('touchcancel', end);
  }

  // ---------- 起動 ----------
  $('ver').textContent = APP_VERSION;
  // 公開中のバージョンを確かめて、新しければ読み込み直す。データは消えない
  $('bUpdate').onclick = async () => {
    const say = (t) => { $('upState').textContent = t; };
    $('bUpdate').disabled = true;
    say('確認しています…');
    try {
      const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' });
      const v = (await r.text()).trim();
      if (!r.ok || !v) throw 0;
      if (v === APP_VERSION) say(`最新バージョンです（${APP_VERSION}）`);
      else { say(`新しいバージョン（${v}）に更新します…`); location.replace(location.pathname + '?v=' + Date.now()); return; }
    } catch { say(`確認できませんでした。電波の状態を確認してください。（今は ${APP_VERSION}）`); }
    $('bUpdate').disabled = false;
  };
  render();
  // iPhoneは閉じたつもりでも前の画面のまま残っていることがあるので、10分以上離れて戻ったら、開き直したのと同じ今月のシフトにする
  // （ほかのアプリを少し見て戻っただけなら、そのまま。何かを入力している途中も、そのまま）
  let leftAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { leftAt = Date.now(); return; }
    if (document.activeElement?.dataset?.plan) return;
    if (leftAt && Date.now() - leftAt >= 600000 && !document.querySelector('dialog[open]')) {
      const d = new Date(); Y = d.getFullYear(); M = d.getMonth(); tab = 'shift';
      window.scrollTo(0, 0);
    }
    render(); // 開いたまま日付が変わったときに「今日」を直す
  });
  // 開いたまま正午や0時を過ぎたら塗り直す（予定を打っている間は待つ）
  setInterval(() => { if (drawnGray !== grayBefore() && !document.activeElement?.dataset?.plan) render(); }, 20000);
  // 公開中の最新版と違えば、自動で読み込み直す
  (async () => {
    try {
      const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' });
      const v = (await r.text()).trim();
      if (r.ok && v && v !== APP_VERSION && !sessionStorage.getItem('kyuryo.reloaded.' + v)) {
        sessionStorage.setItem('kyuryo.reloaded.' + v, '1');
        location.replace(location.pathname + '?v=' + Date.now());
      }
    } catch {}
  })();
})();
