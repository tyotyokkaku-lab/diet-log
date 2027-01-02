// 家計簿：口座・現金・合計がスプレッドシートと同じように自動で計算される
(() => {
  const APP_VERSION = '2027-01-02a';
  const KEY = 'kakeibo.v1';
  let keiOpen = null; // 経費の勘定科目で開いているもの
  let salCtx = null; // 報酬の月ごと表の中身（タップで内訳を出すため）
  const $ = (id) => document.getElementById(id);

  // ---------- データ ----------
  // entries: { id, date:'YYYY-MM-DD', item, amount, kind:'out'|'in'|'atm'|'dep', wallet:'bank'|'cash' }
  //   out=支出 in=収入 atm=口座→現金 dep=現金→口座。並びは日付、同じ日は入れた順
  const blank = () => ({ start: null, entries: [], seq: 0, hidden: [], custom: { out: [], in: [] } });
  let db;
  // 前の呼び方「給料」は、全部「報酬」にそろえる（保存してある記録・取り込むデータ・手で打った項目）
  const norm = (s) => String(s ?? '').replace(/給料/g, '報酬');
  const load = (text) => {
    const d = Object.assign(blank(), JSON.parse(norm(text)) || {});
    // 候補の一覧に「給料」と「報酬」の両方があったら1つにする
    const uniq = (a) => (Array.isArray(a) ? [...new Set(a)] : a);
    ['hidden', 'erased'].forEach((k) => { if (d[k]) d[k] = uniq(d[k]); });
    ['custom', 'fixed', 'order'].forEach((k) => { if (d[k]) Object.keys(d[k]).forEach((x) => { d[k][x] = uniq(d[k][x]); }); });
    return d;
  };
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };
  const saved = (() => { try { return localStorage.getItem(KEY) || 'null'; } catch { return 'null'; } })();
  try { db = load(saved); } catch { db = blank(); }
  if (/給料/.test(saved)) {
    // 変える前の記録を1回だけ控えておく
    try { if (!localStorage.getItem(KEY + '.before-houshu')) localStorage.setItem(KEY + '.before-houshu', saved); } catch {}
    persist();
  }

  // 全角数字・カンマ・全角マイナスも受け付ける
  // 金額の欄に「962/2」「=1200+350」「500*3」のような式を入れたら計算する（端数は四捨五入）
  const calc = (src) => {
    const t = src.replace(/^=/, '').replace(/[×xX＊]/g, '*').replace(/[÷／]/g, '/').replace(/＋/g, '+').replace(/[（]/g, '(').replace(/[）]/g, ')');
    if (!/^[\d+\-*/().]+$/.test(t)) return NaN;
    let i = 0;
    const num = () => {
      if (t[i] === '(') { i++; const v = add(); if (t[i] !== ')') throw 0; i++; return v; }
      if (t[i] === '-') { i++; return -num(); }
      const m = /^\d+(\.\d+)?/.exec(t.slice(i)); if (!m) throw 0; i += m[0].length; return Number(m[0]);
    };
    const mul = () => { let v = num(); while (t[i] === '*' || t[i] === '/') { const o = t[i++], w = num(); if (o === '/' && w === 0) throw 0; v = o === '*' ? v * w : v / w; } return v; };
    const add = () => { let v = mul(); while (t[i] === '+' || t[i] === '-') { const o = t[i++], w = mul(); v = o === '+' ? v + w : v - w; } return v; };
    try { const v = add(); return i === t.length && Number.isFinite(v) ? Math.round(v) : NaN; } catch { return NaN; }
  };
  const plain = (s) => String(s ?? '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[−ー－‐]/g, '-').replace(/＝/g, '=')
    .replace(/[,，\s円¥￥]/g, '');
  const toNum = (s) => {
    const t = plain(s);
    if (/^-?\d+$/.test(t)) return Number(t);
    return calc(t);
  };
  // 「=2655+4640」のような足し算・引き算で入れた金額の内訳。{ parts:[2655,4640], expr:true }（内訳がなければ空）
  //   had：直す前の記録。今の金額に続けて「7295+500」と足したら、前の内訳も残す
  const sum = (a) => a.reduce((t, v) => t + v, 0);
  const partsOf = (src, had) => {
    const t = plain(src).replace(/^=/, '').replace(/＋/g, '+').replace(/（/g, '(').replace(/）/g, ')');
    const terms = [];
    let cur = '', depth = 0;
    for (const c of t) {
      if (c === '(') depth++; else if (c === ')') depth--;
      if ((c === '+' || c === '-') && !depth && /[\d)]$/.test(cur)) { terms.push(cur); cur = c === '-' ? '-' : ''; } else cur += c;
    }
    terms.push(cur);
    if (terms.length < 2) return {};
    let parts = terms.map((x) => calc(x));
    if (parts.some((x) => !Number.isFinite(x)) || sum(parts) !== toNum(src)) return {};
    if (had && had.parts && had.parts.length > 1 && parts[0] === had.amount) parts = [...had.parts, ...parts.slice(1)];
    parts = parts.filter((x) => x !== 0);
    return parts.length > 1 ? { parts, expr: true } : {};
  };
  const fmt = (n) => n.toLocaleString('ja-JP');
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => ymd(new Date());
  const KIND_LABEL = { out: '支出', in: '収入', atm: '引出', dep: '預入' };
  const WALLET_LABEL = { bank: '口座', cash: '現金', card: 'カード', pay: 'PayPay', none: '記帳のみ' };
  const wl = (w) => WALLET_LABEL[w] || '口座';
  // 勘定科目（cat）があれば一覧などはそちらで出す。中身の項目は記録をタップすると見える
  const lbl = (r) => r.cat || r.item;
  // 別のアプリにも書く必要がある項目（「要記載」を押すと「記載済」になる）
  const NEED_LOG = ['内藤に貸し', '内藤より返金'];
  const needLog = (r) => NEED_LOG.some((n) => (r.item || '').startsWith(n));
  const CAT_GUESS = [
    [/ユニフォーム|制服|被服/i, 'ユニフォーム代'],
    [/月極|家賃|賃料/, '地代家賃'],
    [/自動車保険|損害保険|損保|ソンガイ|保険/, '損害保険料'],
    [/ガソリン|ENEOS|エネオス|出光|コスモ|給油|ＳＳ|SS\b|ガス車|オートバックス|イエローハット|車両|車検|洗車|オイル|タイヤ|整備|修理|ブレーキ|バッテリー/i, '車両費'],
    [/旅費|交通|ETC|ＥＴＣ|タイムズ|駐車|高速|電車|タクシー|新幹線|バス|JR|宿泊|ホテル/i, '旅費交通費'],
    [/電気|ガス代|ガス\d|水道|光熱/, '水道光熱費'],
    [/通信|携帯|スマホ|UQ|ソフトバンク|docomo|ドコモ|au\b|楽天モバイル|Wi-?Fi|ネット|プロバイダ|マカフィー|セキュリティ|Google|APPLE|アプリ|ChatGPT|OpenAI|Claude|ANTHROPIC|Microsoft|サーバ|ドメイン/i, '通信費'],
    [/交際|接待|会食|焼肉|やきにく|カルビ|料理|居酒屋|手土産|お祝/, '交際費'],
    [/手数料|振込/, '支払手数料'],
    [/書籍|新聞|雑誌|書店|^本$|本代/, '新聞図書費'],
    [/広告|宣伝|名刺|チラシ/, '広告宣伝費'],
    [/研修|セミナー|講座/, '研修費'],
    [/消耗|文具|工具|事務用品|日用品|生活用品|シール|ダイソー|ホームセンター|コーナン|インク|用紙|電池|ケーブル|安全靴|作業着|軍手|手袋/i, '消耗品費'],
  ];
  // 経費に入れる金額（家事按分の割合 ratio があればその分だけ。端数は四捨五入）
  const kAmt = (r) => (r.ratio != null && r.ratio < 100 ? Math.round(r.amount * r.ratio / 100) : r.amount);
  const guessCat = (item) => { const g = CAT_GUESS.find(([re]) => re.test(item || '')); return g ? g[1] : ''; };
  const CATS = ['旅費交通費', '通信費', '水道光熱費', '交際費', '車両費', '消耗品費', 'ユニフォーム代', '損害保険料', '地代家賃', '広告宣伝費', '支払手数料', '新聞図書費', '研修費', '雑費'];

  // 口座・現金の増減
  const delta = (e) => {
    // 引出・預入の手数料（fee）は口座から引かれる
    if (e.pend) return [0, 0]; // 未（まだ入っていない・出ていない）は残高に入れない
    return delta0(e);
  };
  // 未も入れたときの増減（実際に引かれたら・入ったらの残高を出すのに使う）
  const delta0 = (e) => {
    const a = e.amount, fee = e.fee || 0;
    if (e.kind === 'atm') return [-a - fee, a];
    if (e.kind === 'dep') return [a - fee, -a];
    const s = e.kind === 'in' ? a : -a;
    if (e.wallet === 'card' || e.wallet === 'pay' || e.wallet === 'none') return [0, 0]; // 記帳のみ（経費に入れるためだけの記録）も残高を動かさない
    if (false) return [0, 0]; // カード払い・PayPay払い（チャージのときに引いてある）は残高から引かない
    return e.wallet === 'cash' ? [0, s] : [s, 0];
  };

  // 並べて、1行ごとの残高をつける
  function ledger() {
    const list = db.entries.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    let bank = db.start?.bank || 0, cash = db.start?.cash || 0, pb = 0, pc = 0;
    return list.map((e) => {
      const [db1, dc] = delta(e);
      bank += db1; cash += dc;
      // 未の分をためておく（未の行には、それも引かれたときの残高を（）で出す）
      if (e.pend) { const [b2, c2] = delta0(e); pb += b2; pc += c2; }
      return { ...e, bank, cash, pbank: bank + pb, pcash: cash + pc };
    });
  }

  // ---------- 表示の切り替え ----------
  let view = 'list';
  const now = new Date();
  let ym = { y: now.getFullYear(), m: now.getMonth() + 1 };
  const ymKey = () => `${ym.y}-${pad(ym.m)}`;
  let year = now.getFullYear(); // 申告タブの年
  const isSalary = (r) => r.kind === 'in' && /報酬|給料|給与|賞与|ボーナス/.test(r.item || '');
  const moveMonth = (d) => {
    let m = ym.m + d, y = ym.y;
    if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
    ym = { y, m }; render(); if (view === 'list') scrollEnd();
  };
  document.querySelectorAll('.month .prev').forEach((b) => b.addEventListener('click', () => moveMonth(-1)));
  document.querySelectorAll('.month .next').forEach((b) => b.addEventListener('click', () => moveMonth(1)));
  // 「今月」ボタン（今月以外を見ているときだけ出る）
  document.querySelectorAll('.thisMonth').forEach((b) => b.addEventListener('click', () => {
    const t = new Date(); ym = { y: t.getFullYear(), m: t.getMonth() + 1 }; render(); if (view === 'list') scrollEnd();
  }));
  // 月の表示をタップ → 年と月をスクロールで選ぶ
  document.querySelectorAll('.monthInput').forEach((el) => {
    el.addEventListener('click', () => { try { el.showPicker && el.showPicker(); } catch {} });
    el.addEventListener('change', () => {
      const m = el.value.match(/^(\d{4})-(\d{2})$/);
      if (m) { ym = { y: +m[1], m: +m[2] }; render(); if (view === 'list') scrollEnd(); }
    });
  });

  // 左右スワイプで月を移動（左へ＝次の月）
  let sx = null, sy = 0;
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || !$('editor').hidden || view === 'set' || e.target.closest('#dock')) { sx = null; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (sx === null) return;
    if (rowDrag.on || rowDrag.just) { sx = null; return; }
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (view === 'tax') { year += dx < 0 ? 1 : -1; render(); } else moveMonth(dx < 0 ? 1 : -1);
    }
  });

  const tabs = document.querySelectorAll('.tabbar button');
  function show(v) {
    view = v;
    document.querySelectorAll('main.view').forEach((el) => { el.hidden = el.id !== 'view-' + v; });
    $('scroller').classList.toggle('listOn', v === 'list');
    tabs.forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    dock.classList.toggle('noform', v === 'set' || v === 'tax' || v === 'plan');
    render();
    if (v === 'list') scrollEnd(); else $('scroller').scrollTop = 0;
  }
  // 長くて切れている項目の名前は、電光掲示板のように右から左へ流して全部見せる
  function marquee() {
    document.querySelectorAll('#rows .itc .nm, #latest .itc .nm').forEach((nm) => {
      if (nm.dataset.mq) { nm.textContent = nm.dataset.mq; delete nm.dataset.mq; nm.classList.remove('mq'); }
      const over = nm.scrollWidth - nm.clientWidth;
      if (over <= 1) return;
      const txt = nm.textContent;
      nm.dataset.mq = txt;
      nm.classList.add('mq');
      nm.innerHTML = `<span class="mqIn"><span>${esc(txt)}</span><span>${esc(txt)}</span></span>`;
      const w = nm.querySelector('.mqIn span').offsetWidth;
      const inner = nm.querySelector('.mqIn');
      inner.style.setProperty('--mqw', `-${w}px`);
      inner.style.animationDuration = `${Math.max(5, w / 28 + 1.5)}s`;
    });
  }
  window.addEventListener('resize', () => { if (view === 'list') marquee(); });
  // 一覧はいちばん下（新しい記録）を見せる
  const scrollEnd = () => requestAnimationFrame(() => { fitDock(); const sc = $('scroller'); sc.scrollTop = sc.scrollHeight; });
  tabs.forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

  const setNum = (el, n) => { el.textContent = fmt(n); el.classList.toggle('neg', n < 0); };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- 描画 ----------
  // 1行（日・項目・金額・口座・現金・合計）
  // ---------- 祝日（日本）：土曜は青、日曜・祝日は赤 ----------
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
  const dayClass = (date) => {
    const y = +date.slice(0, 4), m = +date.slice(5, 7), d = +date.slice(8), w = new Date(y, m - 1, d).getDay();
    return w === 0 || holidays(y).has(`${m}-${d}`) ? 'dSun' : w === 6 ? 'dSat' : '';
  };

  function rowHTML(r, dayText, trClass) {
    let cls = '';
    if (r.kind === 'in') cls = 'amtIn';
    else if (r.kind === 'out') cls = r.amount < 0 ? 'amtIn' : '';
    else cls = 'amtMove';
    // 引出・預入は向き（口座→現金など）。手数料があるときは手数料を出す
    const many = r.parts && r.parts.length > 1 && !r.expr ? `<span class="tag">${r.parts.length}回分</span>` : '';
    const tag = r.fee ? `手数料${fmt(r.fee)}` : r.kind === 'atm' ? '口座→現金' : r.kind === 'dep' ? '現金→口座' : r.wallet === 'cash' ? '現金' : r.wallet === 'card' ? 'カード' : r.wallet === 'pay' ? 'PayPay払い' : r.wallet === 'none' ? '記帳のみ' : '';
    const sm = (v) => (Math.abs(v) >= 1e6 ? 'sm' : '');
    const n = (v) => `<span class="${v < 0 ? 'neg' : ''} ${sm(v)}">${fmt(v)}</span>`;
    // 未の行：実際に引かれた（入った）ときの残高を下に小さく
    const pv = (v, p) => (r.pend && p !== undefined && p !== v ? `<div class="pbal${p < 0 ? ' neg' : ''}">(${fmt(p)})</div>` : '');
    return `<tr data-id="${r.id}" class="${trClass}">
      <td class="${dayText ? dayClass(r.date) : ''}">${dayText}</td>
      <td><div class="itc">${r.keihi ? '<span class="kbadge">経</span>' : ''}<span class="nm">${esc(r.item || r.cat || KIND_LABEL[r.kind])}</span>${r.pend ? '<span class="pbadge">未</span>' : ''}${tag ? `<span class="tag">${tag}</span>` : ''}${r.keihi && r.ratio != null && r.ratio < 100 ? `<span class="tag">経費${r.ratio}%</span>` : ''}${many}</div>${needLog(r) ? `<div class="lrow"><span class="lbadge${r.logged ? ' done' : ''}">${r.logged ? '記載済' : '要記載'}</span></div>` : ''}</td>
      <td class="${cls} ${sm(r.amount)}${r.pend ? ' pendAmt' : ''}">${fmt(r.amount)}</td><td>${n(r.bank)}${pv(r.bank, r.pbank)}</td><td>${n(r.cash)}${pv(r.cash, r.pcash)}</td><td>${n(r.bank + r.cash)}${pv(r.bank + r.cash, r.pbank + r.pcash)}</td></tr>`;
  }
  function render() {
    const rows = ledger();
    document.querySelectorAll('.monthLabel').forEach((h) => { h.textContent = `${ym.y}年${ym.m}月`; });
    document.querySelectorAll('.monthInput').forEach((el) => { el.value = ymKey(); });
    const t = new Date();
    document.querySelectorAll('.thisMonth').forEach((b) => { b.hidden = ym.y === t.getFullYear() && ym.m === t.getMonth() + 1; });
    $('setup').hidden = !!db.start;

    const inMonth = rows.filter((r) => r.date.startsWith(ymKey()));
    let out = 0, inc = 0;
    const done = inMonth.filter((r) => !r.pend && r.wallet !== 'pay' && r.wallet !== 'none'); // 記帳のみも月の支出・収入には入れない（申告の経費には入る） // 未は集計に入れない。PayPay払いはチャージ（paypay）で支出に入っているので入れない
    done.forEach((r) => { if (r.kind === 'out') out += r.amount; if (r.kind === 'in') inc += r.amount; out += r.fee || 0; });

    if (view === 'list') {
      $('monthSum').textContent = inMonth.length ? `支出 ${fmt(out)}円 ／ 収入 ${fmt(inc)}円` : '';
      $('empty').hidden = inMonth.length > 0;
      let prev = '';
      $('rows').innerHTML = inMonth.map((r) => {
        const first = r.date !== prev; prev = r.date;
        return rowHTML(r, first ? `${+r.date.slice(8)}日` : '', first ? 'dayStart' : '');
      }).join('');
    }
    // 下にいつも出す最新の行（今の口座・現金・合計）
    const last = rows[rows.length - 1];
    if (last) $('latest').innerHTML = rowHTML(last, `${+last.date.slice(5, 7)}/${+last.date.slice(8)}`, 'latestRow');
    else {
      const b0 = db.start?.bank || 0, c0 = db.start?.cash || 0;
      $('latest').innerHTML = `<tr class="latestRow"><td></td><td>今の残高</td><td></td><td>${fmt(b0)}</td><td>${fmt(c0)}</td><td>${fmt(b0 + c0)}</td></tr>`;
    }
    if (view === 'list') requestAnimationFrame(marquee);

    if (view === 'sum') {
      renderSearch();
      setNum($('sumOut'), out); setNum($('sumIn'), inc); setNum($('sumNet'), inc - out);
      const endRow = inMonth[inMonth.length - 1];
      $('sumEnd').textContent = endRow ? `この月の終わり：口座 ${fmt(endRow.bank)} ／ 現金 ${fmt(endRow.cash)} ／ 合計 ${fmt(endRow.bank + endRow.cash)}` : '';
      const salM = done.filter(isSalary).reduce((x, r) => x + r.amount, 0);
      const keiM = done.filter((r) => r.kind === 'out' && r.keihi).reduce((x, r) => x + kAmt(r), 0);
      const cardM = done.filter((r) => r.kind === 'out' && r.wallet === 'card').reduce((x, r) => x + r.amount, 0);
      $('sumMore').textContent = `この月の報酬 ${fmt(salM)}円 ／ 経費 ${fmt(keiM)}円` + (cardM ? ` ／ カード払い ${fmt(cardM)}円` : '');
      const group = (kind) => {
        const g = new Map();
        done.filter((r) => r.kind === kind).forEach((r) => {
          const k = r.item || r.cat || KIND_LABEL[kind]; g.set(k, (g.get(k) || 0) + r.amount);
        });
        if (kind === 'out') {
          const fees = done.reduce((s, r) => s + (r.fee || 0), 0);
          if (fees) g.set('ATM手数料', (g.get('ATM手数料') || 0) + fees);
        }
        return [...g].sort((a, b) => b[1] - a[1]);
      };
      const bars = (list, el) => {
        const max = Math.max(1, ...list.map((x) => x[1]));
        el.innerHTML = list.length ? list.map(([k, v]) => `<li><span class="name">${esc(k)}</span>
          <span class="track"><span class="fill" style="width:${Math.max(0, v / max * 100)}%"></span></span>
          <span class="val ${v < 0 ? 'neg' : ''}">${fmt(v)}</span></li>`).join('') : '<li class="sub">なし</li>';
      };
      bars(group('out'), $('bars'));
      bars(group('in'), $('barsIn'));
      // 食費の月ごと（表示している年）：合計・日数・1日平均
      const fy = ym.y, td = today(), food = Array(13).fill(0);
      rows.forEach((r) => { if (r.kind === 'out' && !r.pend && (r.item || '').includes('食費') && r.date.startsWith(fy + '-')) food[+r.date.slice(5, 7)] += r.amount; });
      let fSum = 0, fDays = 0;
      $('foodTitle').textContent = `食費の月ごと（${fy}年）`;
      $('foodRows').innerHTML = Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
        const key = `${fy}-${pad(m)}`, dim = new Date(fy, m, 0).getDate();
        const days = key < td.slice(0, 7) ? dim : key === td.slice(0, 7) ? +td.slice(8) : 0;
        if (!days || !food[m]) return `<tr data-m="${m}"><td>${m}月</td><td>${food[m] ? fmt(food[m]) : '–'}</td><td>–</td><td>–</td></tr>`;
        fSum += food[m]; fDays += days;
        return `<tr data-m="${m}"${m === ym.m ? ' class="cur"' : ''}><td>${m}月</td><td>${fmt(food[m])}</td><td>${days}日</td><td>${fmt(Math.round(food[m] / days))}</td></tr>`;
      }).join('');
      $('foodFoot').innerHTML = `<tr><td>合計</td><td>${fmt(fSum)}</td><td>${fDays ? fDays + '日' : '–'}</td><td>${fDays ? fmt(Math.round(fSum / fDays)) : '–'}</td></tr>`;
    }

    if (view === 'tax') {
      $('yearLabel').textContent = `${year}年`;
      const inYear = rows.filter((r) => !r.pend && r.date.startsWith(year + '-'));
      const kRows = inYear.filter((r) => r.kind === 'out' && r.keihi);
      const mK = Array(13).fill(0), mS = Array(13).fill(0);
      kRows.forEach((r) => { mK[+r.date.slice(5, 7)] += kAmt(r); });
      inYear.filter(isSalary).forEach((r) => { mS[+r.date.slice(5, 7)] += r.amount; });
      const totK = mK.reduce((a, b) => a + b, 0), totS = mS.reduce((a, b) => a + b, 0);
      setNum($('taxKeihi'), totK); setNum($('taxSalary'), totS); setNum($('taxIncome'), totS - totK); // 所得＝報酬−経費
      $('yRows').innerHTML = Array.from({ length: 12 }, (_, i) => i + 1).map((m) =>
        `<tr data-m="${m}"><td>${m}月</td><td>${mK[m] ? fmt(mK[m]) : '–'}</td><td>${mS[m] ? fmt(mS[m]) : '–'}</td></tr>`).join('');
      $('yFoot').innerHTML = `<tr><td>合計</td><td>${fmt(totK)}</td><td>${fmt(totS)}</td></tr>`;
      {
        const gs = new Map();
        inYear.filter(isSalary).forEach((r) => { gs.set(r.item, (gs.get(r.item) || 0) + r.amount); });
        const ls = [...gs].sort((a, b) => b[1] - a[1]), mx = Math.max(1, ...ls.map((x) => x[1]));
        $('salaryBars').innerHTML = ls.length ? ls.map(([k, v]) => `<li><span class="name">${esc(k)}</span>
          <span class="track"><span class="fill" style="width:${Math.max(0, v / mx * 100)}%"></span></span>
          <span class="val">${fmt(v)}</span></li>`).join('') : '<li class="sub">なし</li>';
        // 月ごと × 項目ごと（多い順に4つまで。5つ以上は4つ目から「その他」）
        const st = $('salaryTable');
        $('salaryDetail').hidden = true;
        st.hidden = !ls.length;
        if (ls.length) {
          const names = ls.map((x) => x[0]);
          const cols = names.length > 4 ? [...names.slice(0, 3), 'その他'] : names;
          const col = (item) => (cols.includes(item) ? item : 'その他');
          const cell = {}; cols.forEach((c) => { cell[c] = Array(13).fill(0); });
          inYear.filter(isSalary).forEach((r) => { cell[col(r.item)][+r.date.slice(5, 7)] += r.amount; });
          const label = (c) => esc(c.replace(/\s*報酬$/, '') || c);
          st.tHead.innerHTML = `<tr><th>月</th>${cols.map((c) => `<th>${label(c)}</th>`).join('')}</tr>`;
          st.tBodies[0].innerHTML = Array.from({ length: 12 }, (_, i) => i + 1).map((m) =>
            `<tr data-m="${m}"><td>${m}月</td>${cols.map((c, ci) => `<td${cell[c][m] ? ` class="tap" data-c="${ci}"` : ''}>${cell[c][m] ? fmt(cell[c][m]) : '–'}</td>`).join('')}</tr>`).join('');
          st.tFoot.innerHTML = `<tr><td>合計</td>${cols.map((c, ci) => `<td class="tap" data-c="${ci}" data-all="1">${fmt(cell[c].reduce((a, b) => a + b, 0))}</td>`).join('')}</tr>`;
          salCtx = { rows: inYear.filter(isSalary), cols, col };
        }
      }
      // 経費は勘定科目ごと。勘定科目がない記録は項目の名前から科目を決める。タップすると中の項目が見える
      const g = new Map(), gi = new Map();
      kRows.forEach((r) => {
        const k = r.cat || guessCat(r.item) || '勘定科目なし';
        g.set(k, (g.get(k) || 0) + kAmt(r));
        if (!gi.has(k)) gi.set(k, new Map());
        const it = r.item || '（項目なし）', m = gi.get(k); m.set(it, (m.get(it) || 0) + kAmt(r));
      });
      const list = [...g].sort((a, b) => b[1] - a[1]);
      const max = Math.max(1, ...list.map((x) => x[1]));
      $('keihiBars').innerHTML = list.length ? list.map(([k, v]) => `<li class="tap${keiOpen === k ? ' open' : ''}" data-cat="${esc(k)}"><span class="name">${esc(k)}</span>
        <span class="track"><span class="fill" style="width:${Math.max(0, v / max * 100)}%"></span></span>
        <span class="val">${fmt(v)}</span></li>`
        + (keiOpen === k ? [...gi.get(k)].sort((a, b) => b[1] - a[1]).map(([it, iv]) => k === '勘定科目なし'
          // 勘定科目なしの項目は、押すと科目を選べる（同じ項目の科目なしの経費にまとめて付ける）
          ? `<li class="kItem kFix"><span class="name">${esc(it)}</span><span class="kHint">科目を選ぶ ›</span><span class="val">${fmt(iv)}</span><select class="kCatSel" data-item="${esc(it === '（項目なし）' ? '' : it)}" aria-label="${esc(it)}の勘定科目"><option value="">選んでください</option>${catOptions()}<option value="__new">その他（入力する）</option></select></li>`
          : `<li class="kItem"><span class="name">${esc(it)}</span><span></span><span class="val">${fmt(iv)}</span></li>`).join('') : '')).join('')
        : '<li class="sub">まだありません（支出を記録するときに「経費」を押すとここに入ります）</li>';
      $('keihiList').innerHTML = kRows.map((r) => `<tr data-id="${r.id}"><td class="${dayClass(r.date)}">${+r.date.slice(5, 7)}/${+r.date.slice(8)}</td><td>${esc(lbl(r))}</td><td>${wl(r.wallet)}</td><td>${fmt(kAmt(r))}${kAmt(r) !== r.amount ? `<small class="ratioNote">${fmt(r.amount)}の${r.ratio}%</small>` : ''}</td></tr>`).join('');
      $('keihiCsv').hidden = !kRows.length;
      renderBulk();
      renderCatFix();
      renderPay(rows.filter((r) => !r.pend));
    }

    if (view === 'plan') renderPlan();

    if (view === 'set') {
      renderAmz(); renderRent();
      const custom = (db.custom && db.custom[candKind]) || [];
      document.querySelectorAll('#candKind button').forEach((b) => b.classList.toggle('on', b.dataset.k === candKind));
      $('candList').innerHTML = candidates(candKind).map((c) =>
        `<li><span>${custom.includes(c) ? '<b class="star">★</b>' : ''}${esc(c)}</span><button type="button" data-hide="${esc(c)}">外す</button></li>`).join('') || '<li class="sub">なし</li>';
      const hid = db.hidden || [];
      $('hiddenList').innerHTML = hid.length
        ? hid.map((h, i) => `<li><span>${esc(h)}</span><span class="liBtns"><button type="button" data-i="${i}">戻す</button><button type="button" class="danger" data-erase="${i}">消す</button></span></li>`).join('')
        : '<li class="sub">なし</li>';
    }
  }

  // ---------- はじめの残高 ----------
  const saveStart = (b, c) => {
    const bank = toNum(b.value || '0'), cash = toNum(c.value || '0');
    if (!Number.isFinite(bank) || !Number.isFinite(cash)) { toast('金額を数字で入れてください'); return false; }
    db.start = { bank, cash }; persist(); render(); return true;
  };
  $('setupSave').addEventListener('click', () => { if (saveStart($('setupBank'), $('setupCash'))) toast('はじめました'); });

  // ---------- 入力欄（下にいつも出ている入力欄と、行をタップしたときの修正シート） ----------
  // 同じ部品を2か所で使う。els: kind, wallet, date, item, chips, amount, hint
  // 候補の項目：自分で追加したもの（先頭）→ よく使う順。候補に出さないものは除く
  function candidates(kind) {
    const custom = (db.custom && db.custom[kind]) || [];
    const count = new Map();
    db.entries.forEach((e) => { if (e.kind === kind && e.item) count.set(e.item, (count.get(e.item) || 0) + 1); });
    const defaults = kind === 'out' ? ['食費', '娯楽', '日用品', 'ガソリン'] : ['報酬'];
    defaults.forEach((d) => { if (!count.has(d)) count.set(d, 0); });
    const hidden = new Set([...(db.hidden || []), ...(db.erased || [])]);
    custom.forEach((c) => count.delete(c));
    hidden.forEach((h) => count.delete(h));
    let freq = [...count].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    // 一度でも外したら、そのときの候補で固定する（外しても次の項目を足さない）
    const fixed = db.fixed && db.fixed[kind];
    if (fixed) freq = fixed.filter((x) => count.has(x));
    const list = [...custom.filter((c) => !hidden.has(c)), ...freq].slice(0, 20);
    // 長押しで並べかえた順（新しく足したものは先頭）
    const order = db.order && db.order[kind];
    if (!order) return list;
    return [...list.filter((x) => !order.includes(x)), ...order.filter((x) => list.includes(x))];
  }
  // 候補の順番を保存する（そのときの候補で固定して、ほかの項目が入ってこないようにする）
  function saveOrder(kind, names) {
    db.fixed = db.fixed || {};
    ['out', 'in'].forEach((k) => {
      if (db.fixed[k]) return;
      const cu = (db.custom && db.custom[k]) || [];
      db.fixed[k] = candidates(k).filter((x) => !cu.includes(x));
    });
    db.order = db.order || {};
    db.order[kind] = names;
    persist();
  }
  // 候補を長押しして離したときの小さいメニュー
  function chipMenu(btn, kind, after) {
    document.querySelectorAll('.chipMenu').forEach((m) => m.remove());
    const name = btn.textContent, r = btn.getBoundingClientRect();
    const m = document.createElement('div');
    m.className = 'chipMenu';
    m.innerHTML = '<button type="button" data-a="front">いちばん前にする</button><button type="button" data-a="hide">候補から外す</button><button type="button" data-a="x">やめる</button>';
    document.body.appendChild(m);
    const w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px';
    m.style.top = Math.max(6, r.top - h - 8) + 'px';
    const close = () => { m.remove(); document.removeEventListener('pointerdown', outside, true); };
    const outside = (e) => { if (!m.contains(e.target)) close(); };
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
    m.addEventListener('pointerdown', (e) => e.preventDefault());
    m.addEventListener('click', (e) => {
      const a = e.target.closest('button'); if (!a) return;
      close();
      if (a.dataset.a === 'front') { saveOrder(kind, [name, ...candidates(kind).filter((x) => x !== name)]); after(); toast(`「${name}」をいちばん前にしました`); }
      if (a.dataset.a === 'hide') hideItem(name);
    });
  }
  function makeForm(els, opts = {}) {
    const st = { kind: 'out', wallet: 'bank', keihi: false, pend: false };
    // 未のマーク（まだ入っていない・出ていない。残高に入れない）
    function setPend(v) {
      st.pend = !!v;
      if (els.pend) { els.pend.classList.toggle('on', st.pend); els.pend.setAttribute('aria-pressed', st.pend); }
    }
    if (els.pend) els.pend.addEventListener('click', () => setPend(!st.pend));
    // 経費のマーク（支出のときだけ）
    function setKeihi(v) {
      st.keihi = !!v;
      if (els.keihi) { els.keihi.classList.toggle('on', st.keihi); els.keihi.setAttribute('aria-pressed', st.keihi); }
    }
    if (els.keihi) els.keihi.addEventListener('click', () => { if (st.kind === 'out') setKeihi(!st.keihi); });
    const walletBtn = (w) => els.wallet.querySelector(`[data-wallet=${w}]`);
    function setKind(k) {
      st.kind = k;
      els.kind.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.kind === k));
      const move = k === 'atm' || k === 'dep';
      els.wallet.classList.toggle('off', move);
      els.wallet.querySelectorAll('button').forEach((b) => { b.disabled = move; });
      if (opts.long) {
        walletBtn('bank').textContent = k === 'in' ? '口座に' : '口座から';
        walletBtn('cash').textContent = k === 'in' ? '現金に' : '現金から';
        walletBtn('card').textContent = k === 'in' ? 'カードに' : 'カードで';
        walletBtn('none').textContent = '記帳のみ';
      }
      if (els.hint) els.hint.textContent = KIND_HINT[k];
      if (els.keihi) { els.keihi.hidden = k !== 'out'; if (k !== 'out') setKeihi(false); }
      if (els.feeBox) { els.feeBox.hidden = !move; if (opts.chipsHideOnMove) els.chips.hidden = move; }
      if (els.fee && !move) setFee(0);
      const auto = { atm: '引出', dep: '預入' }, autoNames = ['引出', '預入', '引き出し', '預け入れ', 'ATM'];
      if (move && (!els.item.value || autoNames.includes(els.item.value))) els.item.value = auto[k];
      if (!move && autoNames.includes(els.item.value)) els.item.value = '';
      renderChips();
    }
    function setWallet(w) {
      st.wallet = w;
      els.wallet.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.wallet === w));
    }
    // よく使う項目（その種類で多い順）。押すと前回と同じ「口座／現金」になる
    function renderChips() {
      if (st.kind === 'atm' || st.kind === 'dep') { els.chips.innerHTML = ''; return; }
      const list = candidates(st.kind);
      const cur = els.item.value;
      els.chips.innerHTML = list.map((t) => `<button type="button" class="${t === cur ? 'on' : ''}">${esc(t)}</button>`).join('');
    }
    els.kind.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setKind(b.dataset.kind); });
    els.wallet.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) setWallet(b.dataset.wallet); });
    // 候補から選んだ項目は、項目の欄をタップしたら消して1文字目から入れ直せるようにする
    let fromChip = false;
    els.item.addEventListener('focus', () => {
      if (!fromChip) return;
      fromChip = false; els.item.value = ''; renderChips();
    });
    // 候補を長押し → そのまま指を動かすと並べかえ。動かさずに離すとメニュー（いちばん前にする／候補から外す）
    let pressT = null, pressXY = null, longPressed = false, dragBtn = null, moved = false;
    const cancelPress = () => { clearTimeout(pressT); pressT = null; };
    const startPress = (b, x, y) => {
      longPressed = false; moved = false; dragBtn = null; pressXY = [x, y]; cancelPress();
      pressT = setTimeout(() => {
        pressT = null; longPressed = true; dragBtn = b;
        b.classList.add('drag'); els.chips.classList.add('dragging');
        if (navigator.vibrate) navigator.vibrate(10);
      }, 450);
    };
    const movePress = (x, y) => {
      if (pressT && pressXY && Math.hypot(x - pressXY[0], y - pressXY[1]) > 10) cancelPress();
      if (!dragBtn) return false;
      // 横に並ぶ候補は、端に来たら少し送る
      const cr = els.chips.getBoundingClientRect();
      if (els.chips.scrollWidth > els.chips.clientWidth) {
        if (x < cr.left + 30) els.chips.scrollLeft -= 10; else if (x > cr.right - 30) els.chips.scrollLeft += 10;
      }
      const over = [...els.chips.querySelectorAll('button')].find((o) => {
        if (o === dragBtn) return false;
        const r = o.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top - 4 && y <= r.bottom + 4;
      });
      if (over) {
        const r = over.getBoundingClientRect();
        const before = x < r.left + r.width / 2;
        if (before && over.previousElementSibling !== dragBtn) { els.chips.insertBefore(dragBtn, over); moved = true; }
        else if (!before && over.nextElementSibling !== dragBtn) { els.chips.insertBefore(dragBtn, over.nextElementSibling); moved = true; }
      }
      return true;
    };
    const endPress = () => {
      cancelPress();
      if (!dragBtn) return;
      const b = dragBtn; dragBtn = null;
      b.classList.remove('drag'); els.chips.classList.remove('dragging');
      if (moved) { saveOrder(st.kind, [...els.chips.querySelectorAll('button')].map((x) => x.textContent)); toast('並べかえました'); renderChips(); }
      else chipMenu(b, st.kind, renderChips);
    };
    els.chips.addEventListener('touchstart', (e) => {
      const b = e.target.closest('button'); if (!b || e.touches.length !== 1) return;
      startPress(b, e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    els.chips.addEventListener('touchmove', (e) => {
      if (movePress(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault();
    }, { passive: false });
    els.chips.addEventListener('touchend', endPress);
    els.chips.addEventListener('touchcancel', endPress);
    // マウス（パソコン）のとき
    els.chips.addEventListener('mousedown', (e) => { const b = e.target.closest('button'); if (b && !('ontouchstart' in window)) startPress(b, e.clientX, e.clientY); });
    document.addEventListener('mousemove', (e) => { if (!('ontouchstart' in window)) movePress(e.clientX, e.clientY); });
    document.addEventListener('mouseup', () => { if (!('ontouchstart' in window)) endPress(); });
    els.chips.addEventListener('contextmenu', (e) => e.preventDefault());
    els.chips.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (longPressed) { longPressed = false; return; }
      pick(b.textContent);
      els.amount.focus();
    });
    // 項目を選んだ状態にする（前回と同じ口座／現金・経費にする）
    function pick(name) {
      els.item.value = name; fromChip = true;
      let lastSame = null;
      db.entries.forEach((x) => { if (x.item === name && x.kind === st.kind && (!lastSame || x.id > lastSame.id)) lastSame = x; });
      if (lastSame) { setWallet(lastSame.wallet); setKeihi(st.kind === 'out' && lastSame.keihi); if (els.cat) fillCats(lastSame.cat || ''); }
      renderChips();
    }
    els.item.addEventListener('input', () => { fromChip = false; renderChips(); });
    // 項目を入れたら、前に同じ項目で付けた勘定科目を入れておく
    if (els.cat) els.item.addEventListener('change', () => { if (!els.cat.value) fillCats(lastCat(els.item.value.trim())); });
    // 入っている内容を記録の形にする（だめなら null）
    function read() {
      // 下の入力欄は、金額が空なら0円でいったん記録する（あとで金額を直す）
      const blankOk = opts.zeroOk && !els.amount.value.trim() && els.item.value.trim();
      const amount = blankOk ? 0 : toNum(els.amount.value);
      const date = els.date.value;
      if (!date) { toast('日付を入れてください'); return null; }
      if (!Number.isFinite(amount) || (amount === 0 && !blankOk)) { toast('金額を入れてください'); els.amount.focus(); return null; }
      const data = { date, item: norm(els.item.value.trim()), amount, kind: st.kind, wallet: st.wallet };
      if ((st.kind === 'atm' || st.kind === 'dep') && els.fee) {
        const fee = toNum(els.fee.value || '0');
        if (!Number.isFinite(fee) || fee < 0) { toast('手数料を数字で入れてください'); els.fee.focus(); return null; }
        data.fee = fee || undefined;
      } else data.fee = undefined;
      data.keihi = st.kind === 'out' && st.keihi ? true : undefined;
      data.pend = st.pend ? true : undefined;
      const cat = els.cat ? (els.cat.value === '__new' ? '' : els.cat.value.trim()) : lastCat(data.item);
      data.cat = cat && (st.kind === 'out' || st.kind === 'in') ? cat : undefined;
      return Object.assign(data, partsOf(els.amount.value, opts.had && opts.had()));
    }
    // 手数料（引出・預入のときだけ）。なし／110／220／330 のボタンか、その他の金額を入れる
    function setFee(v) {
      if (!els.fee) return;
      els.fee.value = v ? String(v) : '';
      markFee();
    }
    function markFee() {
      if (!els.feeBox) return;
      const v = toNum(els.fee.value || '0');
      els.feeBox.querySelectorAll('[data-fee]').forEach((b) => b.classList.toggle('on', Number(b.dataset.fee) === (Number.isFinite(v) ? v : -1)));
    }
    if (els.feeBox) {
      els.feeBox.addEventListener('click', (e) => { const b = e.target.closest('[data-fee]'); if (b) setFee(Number(b.dataset.fee)); });
      els.fee.addEventListener('input', markFee);
    }
    return { st, setKind, setWallet, renderChips, read, setFee, setKeihi, setPend, pick };
  }
  function lastCat(item) {
    let c = '';
    if (item) db.entries.forEach((x) => { if (x.item === item && x.cat) c = x.cat; });
    return c;
  }
  // 勘定科目はくるくる回して選ぶ（なし／決まった科目／使ったことのある科目／自分で入れる）
  const catOptions = () => {
    const used = new Set(CATS);
    db.entries.forEach((x) => { if (x.cat) used.add(x.cat); });
    return [...used].map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  };
  function fillCats(cur) {
    const used = new Set(CATS);
    db.entries.forEach((x) => { if (x.cat) used.add(x.cat); });
    if (cur) used.add(cur);
    $('fCat').innerHTML = '<option value="">勘定科目なし</option>'
      + [...used].map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')
      + '<option value="__new">その他（入力する）</option>';
    $('fCat').value = cur || '';
  }
  let catPrev = '';
  $('fCat').addEventListener('focus', () => { catPrev = $('fCat').value; });
  $('fCat').addEventListener('change', () => {
    if ($('fCat').value !== '__new') { catPrev = $('fCat').value; return; }
    const name = (prompt('勘定科目を入れてください') || '').trim();
    fillCats(name || catPrev); catPrev = $('fCat').value;
  });
  function hideItem(name) {
    if (!confirm(`「${name}」を候補に出さないようにしますか？\n（これまでの記録は消えません。設定から戻せます）`)) return;
    db.fixed = db.fixed || {};
    ['out', 'in'].forEach((k) => {
      if (db.fixed[k]) return;
      const cu = (db.custom && db.custom[k]) || [];
      db.fixed[k] = candidates(k).filter((x) => !cu.includes(x));
    });
    const custom = db.custom || { out: [], in: [] };
    const wasCustom = ['out', 'in'].some((k) => (custom[k] || []).includes(name));
    ['out', 'in'].forEach((k) => { custom[k] = (custom[k] || []).filter((c) => c !== name); });
    db.custom = custom;
    // 自分で追加しただけの項目（記録がない）は、外したら消すだけ
    const used = db.entries.some((e) => e.item === name);
    if (!wasCustom || used) db.hidden = [...new Set([...(db.hidden || []), name])];
    persist(); quick.renderChips(); editor.renderChips(); render();
    toast('候補から外しました');
  }
  const KIND_HINT = {
    out: '', in: '',
    atm: '口座から現金にお金を移します。手数料は口座から引かれます',
    dep: '現金から口座にお金を移します。手数料は口座から引かれます',
  };

  // 下の入力欄（すぐ入れられるように、いつも出しておく）
  const quick = makeForm({ kind: $('qKind'), wallet: $('qWallet'), date: $('qDate'), item: $('qItem'), chips: $('qChips'), amount: $('qAmount'), fee: $('qFee'), feeBox: $('qFeeBox'), keihi: $('qKeihi'), pend: $('qPend') }, { chipsHideOnMove: true, zeroOk: true });
  const showQDate = () => {
    const v = $('qDate').value;
    const [, m, d] = v.split('-').map(Number);
    $('qDateLabel').textContent = !v ? '日付' : v === today() ? '今日' : `${m}/${d}`;
  };
  $('qDate').value = today(); showQDate();
  $('qDate').addEventListener('change', showQDate);
  $('qDate').addEventListener('click', () => { try { $('qDate').showPicker && $('qDate').showPicker(); } catch {} });
  quick.setWallet('bank'); quick.setKind('out');
  // いちばんよく入れる「食費」を最初から選んでおく（金額だけ入れればいい。ほかの項目は今までどおり選び直す）
  const DEFAULT_ITEM = '食費';
  const pickDefault = () => { if (quick.st.kind === 'out' && !$('qItem').value && !$('qAmount').value && document.activeElement !== $('qItem')) quick.pick(DEFAULT_ITEM); };
  pickDefault();
  // 収入などに切りかえたら、最初に選んでおいた「食費」は消す（支出に戻したらまた選ぶ）
  $('qKind').addEventListener('click', () => {
    if (quick.st.kind !== 'out' && $('qItem').value === DEFAULT_ITEM) { $('qItem').value = ''; quick.renderChips(); }
    else pickDefault();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pickDefault(); });
  // 経費を押したら、勘定科目を縦に並んだ一覧から選ぶ（前に同じ項目で使った科目か、項目から思いつく科目を選んでおく）
  let qCat = '', qCatKey = '';
  const catList = () => { const used = new Set(CATS); db.entries.forEach((x) => { if (x.cat) used.add(x.cat); }); if (qCat) used.add(qCat); return [...used]; };
  function updQCats() {
    const on = quick.st.kind === 'out' && quick.st.keihi, item = $('qItem').value.trim();
    const box = $('qCats'), was = !box.hidden;
    if (!on) { box.hidden = true; qCatKey = ''; closeCatMenu(); if (was) fitDock(); return; }
    const key = 'k:' + item;
    if (key !== qCatKey) { qCatKey = key; qCat = lastCat(item) || guessCat(item); }
    box.innerHTML = `<button type="button" class="qcSel"><span>勘定科目</span><b>${qCat ? esc(qCat) : 'なし'}</b><i>▾</i></button>`;
    box.hidden = false;
    if (!was) fitDock();
  }
  function openCatMenu() {
    const menu = $('qCatMenu');
    menu.innerHTML = ['', ...catList()].map((c) => `<button type="button" data-cat="${esc(c)}" class="${c === qCat ? 'on' : ''}">${c ? esc(c) : '勘定科目なし'}</button>`).join('');
    const r = $('qKeihi').getBoundingClientRect();
    menu.style.bottom = `${window.innerHeight - r.top + 6}px`;
    menu.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
    menu.style.maxHeight = `${Math.max(160, r.top - 70)}px`;
    menu.hidden = false; $('qCatBg').hidden = false;
    const on = menu.querySelector('.on'); if (on) on.scrollIntoView({ block: 'center' });
  }
  function closeCatMenu() { $('qCatMenu').hidden = true; $('qCatBg').hidden = true; }
  $('qCatMenu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]'); if (!b) return;
    qCat = b.dataset.cat; closeCatMenu(); updQCats();
  });
  $('qCatBg').addEventListener('click', closeCatMenu);
  $('qCats').addEventListener('click', (e) => { if (e.target.closest('.qcSel')) openCatMenu(); });
  // 経費を押してオンにしたら、すぐに一覧を出す
  $('qKeihi').addEventListener('click', () => setTimeout(() => { updQCats(); if (quick.st.keihi && quick.st.kind === 'out') openCatMenu(); }, 0));
  ['qKind', 'qChips'].forEach((id) => $(id).addEventListener('click', () => setTimeout(updQCats, 0)));
  $('qItem').addEventListener('input', () => setTimeout(updQCats, 0));
  $('quick').addEventListener('submit', (e) => {
    e.preventDefault();
    syncQDate(); // 0時を過ぎていたら今日の日付で記録する
    const data = quick.read(); if (!data) return;
    if (data.keihi && !$('qCats').hidden) { if (qCat) data.cat = qCat; else delete data.cat; }
    if (data.fee === undefined) delete data.fee;
    if (data.keihi === undefined) delete data.keihi;
    if (data.pend === undefined) delete data.pend;
    if (data.cat === undefined) delete data.cat;
    const same = addEntry(data);
    const [y, m] = data.date.split('-').map(Number); ym = { y, m };
    persist();
    $('qItem').value = ''; $('qAmount').value = ''; quick.setFee(0); quick.setKeihi(false); quick.setPend(false);
    if (data.kind === 'atm' || data.kind === 'dep') quick.setKind('out'); else quick.renderChips();
    quick.setWallet('bank'); pickDefault();
    updQCats();
    document.activeElement && document.activeElement.blur();
    if (view !== 'list') show('list'); else { render(); scrollEnd(); }
    toast(same.length ? `前の「${data.item}」と合わせて ${fmt(data.amount)}円にしました` : '記録しました');
    recFeedback();
  });
  // 記録を押した感じを出す：ボタンが「✓」に変わって色が変わる・入った行が光る・iPhoneは軽く震える
  const hapticSw = (() => { const l = document.createElement('label'); l.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0;pointer-events:none'; l.setAttribute('aria-hidden', 'true'); const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; l.appendChild(i); document.body.appendChild(l); return l; })();
  function haptic() { try { if (navigator.vibrate) navigator.vibrate(15); else hapticSw.click(); } catch {} }
  let recT = null;
  function recFeedback() {
    haptic();
    const b = $('qRec');
    clearTimeout(recT); b.classList.remove('recDone'); void b.offsetWidth;
    b.classList.add('recDone'); b.textContent = '✓';
    recT = setTimeout(() => { b.classList.remove('recDone'); b.textContent = '記録'; }, 900);
    requestAnimationFrame(() => { const r = document.querySelector('#latest tr'); if (r) { r.classList.remove('flash'); void r.offsetWidth; r.classList.add('flash'); } });
  }
  // 新しく記録する（下の入力欄から入れたとき・未を外したとき）
  function addEntry(data) {
    // 決まりのある項目（家賃→地代家賃・経費50% など）は、入れたときに同じ設定にする
    const rule = data.kind === 'out' && db.rules && db.rules[data.item];
    if (rule) { data.keihi = true; if (!data.cat) data.cat = rule.cat; data.ratio = rule.ratio; }
    // 同じ日・同じ項目・同じ口座／現金（経費・未も同じ）がもうあれば、前の行を消して今回の行に足す（カードは別の支払いなのでそのまま）
    const same = (data.kind === 'out' || data.kind === 'in') && data.item && data.wallet !== 'card'
      ? db.entries.filter((e) => e.date === data.date && e.kind === data.kind && e.wallet === data.wallet && e.item === data.item && !!e.keihi === !!data.keihi && !!e.pend === !!data.pend)
      : [];
    if (same.length) {
      // 合わせた内訳を残しておく（あとで「2回分」と見えるように）
      data.parts = [...same.flatMap((e) => e.parts || [e.amount]), ...(data.parts || [data.amount])];
      delete data.expr;
      data.amount += same.reduce((a, e) => a + e.amount, 0);
      if (!data.cat) { const c = same.find((e) => e.cat); if (c) data.cat = c.cat; }
      db.entries = db.entries.filter((e) => !same.includes(e));
    }
    db.entries.push({ id: ++db.seq, ...data });
    return same;
  }
  // 日付が変わったら（日をまたいで開きっぱなしのとき）今日に合わせる
  // （開いたまま0時を過ぎたときも、記録する前・入力欄を押したとき・1分ごとに確かめる）
  let qToday = today();
  function syncQDate() {
    if (today() === qToday) return;
    if ($('qDate').value === qToday) { $('qDate').value = today(); showQDate(); }
    qToday = today();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncQDate(); });
  window.addEventListener('pageshow', syncQDate);
  window.addEventListener('focus', syncQDate);
  $('quick').addEventListener('focusin', syncQDate);
  setInterval(syncQDate, 60000);

  // 行をタップしたときの修正シート
  const editor = makeForm({ kind: $('kindSeg'), wallet: $('walletSeg'), date: $('fDate'), item: $('fItem'), chips: $('itemChips'), amount: $('fAmount'), hint: $('kindHint'), fee: $('fFee'), feeBox: $('fFeeBox'), keihi: $('fKeihi'), pend: $('fPend'), cat: $('fCat') }, { long: true, had: () => db.entries.find((x) => x.id === editId) });
  let editId = null;
  function openEditor(entry) {
    if (!entry) return;
    editId = entry.id;
    $('fDate').value = entry.date;
    $('fItem').value = entry.item;
    fillCats(entry.cat || '');
    $('fAmount').value = String(entry.amount);
    editParts = baseParts = entry.parts && entry.parts.length > 1 ? entry.parts.slice() : null;
    editExpr = baseExpr = !!entry.expr;
    showParts();
    editor.setWallet(entry.wallet || 'bank');
    editor.setKind(entry.kind);
    editor.setFee(entry.fee || 0);
    editor.setKeihi(entry.keihi);
    editor.setPend(entry.pend);
    closeSplit();
    $('sheetBg').hidden = false; $('editor').hidden = false;
  }
  // 合わせた金額の内訳。×を押すとその分を消して、金額から引く（保存を押すと決まる）
  // baseParts：式を打つ前の内訳（元の金額に打ち直したら、また出す）
  let editParts = null, editExpr = false, baseParts = null, baseExpr = false;
  function showParts() {
    const el = $('fParts');
    el.hidden = !editParts;
    if (!editParts) { el.innerHTML = ''; return; }
    el.innerHTML = (editParts.length > 1 ? `${editExpr ? '金額の内訳です。' : '同じ日・同じ項目を合わせた金額です。'}いらない分は×で消せます（保存で決まります）<br>` : '')
      + editParts.map((v, i) => `<span class="part">${fmt(v)}${editParts.length > 1 ? `<button type="button" data-i="${i}" aria-label="${fmt(v)}円を消す">×</button>` : ''}</span>`).join('<i>＋</i>').replace(/<i>＋<\/i>(<span class="part">)-/g, '<i>－</i>$1');
  }
  $('fParts').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]'); if (!b || !editParts) return;
    editParts = editParts.slice(); editParts.splice(Number(b.dataset.i), 1);
    $('fAmount').value = String(editParts.reduce((a, v) => a + v, 0));
    if (editParts.length < 2) editParts = editParts.length ? editParts : null;
    baseParts = editParts; baseExpr = editExpr;
    showParts(); toast('消しました（保存を押すと決まります）');
  });
  // 金額を打っている間も、式なら内訳を出す
  $('fAmount').addEventListener('input', () => {
    const v = $('fAmount').value, p = partsOf(v, db.entries.find((x) => x.id === editId));
    if (p.parts) { editParts = p.parts; editExpr = true; } else { editParts = baseParts && toNum(v) === sum(baseParts) ? baseParts : null; editExpr = baseExpr; }
    showParts();
  });
  function closeEditor() { $('sheetBg').hidden = true; $('editor').hidden = true; $('editor').style.transform = ''; $('editor').style.transition = ''; }
  // 修正シートを下にスワイプしても閉じる（中身がいちばん上までスクロールされているとき）
  {
    const ed = $('editor');
    let sy = null, sx = 0, t0 = 0, d = 0, drag = false;
    ed.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || ed.scrollTop > 0) { sy = null; return; }
      sy = e.touches[0].clientY; sx = e.touches[0].clientX; t0 = Date.now(); d = 0; drag = false;
    }, { passive: true });
    ed.addEventListener('touchmove', (e) => {
      if (sy === null || e.touches.length !== 1) return;
      const t = e.touches[0]; d = t.clientY - sy;
      if (!drag) {
        if (d > 8 && Math.abs(t.clientX - sx) < d && ed.scrollTop <= 0) {
          drag = true; ed.style.transition = 'none';
          const a = document.activeElement; if (a && ed.contains(a) && a.blur) a.blur();
        } else if (d < -8 || Math.abs(t.clientX - sx) > 12) { sy = null; return; } else return;
      }
      if (e.cancelable) e.preventDefault();
      ed.style.transform = `translateY(${Math.max(0, d)}px)`;
    }, { passive: false });
    const end = () => {
      if (sy === null) return;
      sy = null; if (!drag) return; drag = false;
      const v = d / Math.max(1, Date.now() - t0);
      ed.style.transition = 'transform .2s ease';
      if (d > 120 || (d > 40 && v > 0.5)) {
        ed.style.transform = 'translateY(100%)';
        setTimeout(closeEditor, 200);
      } else ed.style.transform = '';
    };
    ed.addEventListener('touchend', end);
    ed.addEventListener('touchcancel', end);
  }

  // ---------- 1つの記録をいくつかに分ける（例：報酬 61,400 → 報酬 12,000／井上商事 報酬 40,000／ガス車 9,400） ----------
  let splitTotal = 0;
  const splitInputs = () => [...$('splitRows').querySelectorAll('.splitRow')];
  function closeSplit() { $('splitBox').hidden = true; $('fSplit').hidden = false; }
  function splitRowHTML(item, amount, first) {
    return `<div class="splitRow"><input class="it" type="text" placeholder="項目" value="${esc(item)}">`
      + `<input class="am" type="text" inputmode="numeric" placeholder="金額" value="${amount === '' ? '' : esc(String(amount))}"${first ? ' readonly' : ''}>`
      + (first ? '<button type="button" disabled></button>' : '<button type="button" class="del" aria-label="この行を消す">×</button>') + '</div>';
  }
  function splitCalc() {
    const rows = splitInputs();
    let rest = splitTotal, bad = false;
    rows.slice(1).forEach((row) => {
      const v = row.querySelector('.am').value.trim();
      const n = toNum(v);
      if (v && !Number.isFinite(n)) bad = true; else if (v) rest -= n;
    });
    rows[0].querySelector('.am').value = fmt(rest);
    const filled = rows.slice(1).filter((row) => row.querySelector('.am').value.trim()).length;
    $('splitMsg').textContent = bad ? '金額は数字で入れてください' : !filled ? '2行目に分けたい項目と金額を入れてください' : `${filled + 1}つに分けます`;
    $('splitSave').disabled = bad || !filled;
  }
  $('fSplit').addEventListener('click', () => {
    const kind = db.entries.find((x) => x.id === editId)?.kind;
    if (kind === 'atm' || kind === 'dep') { toast('引出・預入は分けられません'); return; }
    splitTotal = toNum($('fAmount').value);
    if (!Number.isFinite(splitTotal)) { toast('金額を入れてください'); return; }
    $('splitTotal').textContent = fmt(splitTotal);
    $('splitRows').innerHTML = splitRowHTML($('fItem').value.trim(), splitTotal, true) + splitRowHTML('', '', false);
    $('splitBox').hidden = false; $('fSplit').hidden = true;
    splitCalc();
    splitInputs()[1].querySelector('.it').focus();
  });
  $('splitAdd').addEventListener('click', () => {
    $('splitRows').insertAdjacentHTML('beforeend', splitRowHTML('', '', false));
    splitCalc();
    splitInputs().at(-1).querySelector('.it').focus();
  });
  $('splitRows').addEventListener('input', splitCalc);
  $('splitRows').addEventListener('click', (e) => {
    const b = e.target.closest('button.del'); if (!b) return;
    b.closest('.splitRow').remove(); splitCalc();
  });
  $('splitCancel').addEventListener('click', closeSplit);
  $('splitSave').addEventListener('click', () => {
    const data = editor.read(); if (!data) return;
    const parts = splitInputs().map((row, i) => ({
      item: norm(row.querySelector('.it').value.trim()),
      amount: toNum(row.querySelector('.am').value),
      ...(i ? partsOf(row.querySelector('.am').value) : {}),
    })).filter((x, i) => i === 0 || Number.isFinite(x.amount));
    if (parts.some((x) => !Number.isFinite(x.amount))) { toast('金額を確かめてください'); return; }
    const orig = db.entries.find((x) => x.id === editId);
    // 1つ目は元の記録をそのまま直す。2つ目からは元のすぐ後ろに並ぶように、少しだけ大きい番号にする
    Object.assign(orig, data, { item: parts[0].item, amount: parts[0].amount });
    delete orig.parts; delete orig.expr;
    const used = new Set(db.entries.map((x) => x.id));
    let step = 0;
    parts.slice(1).forEach((p) => {
      let id; do { step += 1; id = Math.round((editId + step / 1000) * 1000) / 1000; } while (used.has(id));
      used.add(id);
      const { keihi, cat, parts: _p, expr: _e, ...rest } = data;
      db.entries.push({ ...rest, ...(orig.src ? { src: orig.src } : {}), id, ...p });
    });
    persist(); render(); closeEditor(); toast(`${parts.length}つに分けました`);
  });
  $('editor').addEventListener('submit', (e) => {
    e.preventDefault();
    const data = editor.read(); if (!data) return;
    const ent = db.entries.find((x) => x.id === editId);
    // 内訳の×で消した分はそのまま残す。金額を自分で直したら内訳は消す（式で直したら data に新しい内訳が入っている）
    if (editParts && editParts.length > 1 && data.amount === sum(editParts)) { ent.parts = editParts.slice(); if (editExpr) ent.expr = true; else delete ent.expr; }
    else if (data.amount !== ent.amount || !editParts || editParts.length < 2) { delete ent.parts; delete ent.expr; }
    Object.assign(ent, data);
    if (ent.cat === undefined) delete ent.cat;
    if (!ent.pend) delete ent.pend;
    persist(); render(); closeEditor(); toast('保存しました');
  });
  $('fDelete').addEventListener('click', () => {
    if (!confirm('この記録を削除しますか？')) return;
    db.entries = db.entries.filter((e) => e.id !== editId);
    persist(); render(); closeEditor(); toast('削除しました');
  });
  $('fCancel').addEventListener('click', closeEditor);
  $('sheetBg').addEventListener('click', closeEditor);
  // 設定：家事按分（家賃に地代家賃・経費50%をまとめて付ける。元に戻せる）
  const RENT = { item: '家賃', cat: '地代家賃', ratio: 50 };
  function renderRent() {
    const t = db.entries.filter((e) => e.item === RENT.item && e.kind === 'out');
    const done = t.filter((e) => e.kind === 'out' && e.keihi && e.cat === RENT.cat && e.ratio === RENT.ratio).length;
    const ruleOn = !!(db.rules && db.rules[RENT.item]);
    $('rentInfo').innerHTML = `項目が「${RENT.item}」の支出：<b>${fmt(t.length)}件</b>（そのうち設定済み ${fmt(done)}件）<br>これから入れる「${RENT.item}」：${ruleOn ? `<b>自動で${RENT.cat}・経費${RENT.ratio}%</b>` : 'まだ自動にしていません'}`;
    const all = done === t.length && ruleOn;
    $('rentApply').disabled = all;
    $('rentApply').textContent = all ? 'すべて付けてあります' : `${fmt(t.length)}件に付ける（これからも自動）`;
    $('rentUndo').hidden = !db.rentUndo;
    if (db.rentUndo) $('rentUndo').textContent = `元に戻す（${fmt(db.rentUndo.list.length)}件・${db.rentUndo.at}に付けた分）`;
  }
  $('rentApply').addEventListener('click', () => {
    const t = db.entries.filter((e) => e.item === RENT.item && e.kind === 'out');
    if (!confirm(`項目が「${RENT.item}」の記録 ${t.length}件に、\n勘定科目「${RENT.cat}」・経費の割合${RENT.ratio}%（経費として付ける）を付けます。\nこれから入れる「${RENT.item}」も自動で同じにします。\n（あとで「元に戻す」で今の状態に戻せます）\n\n付けていいですか？`)) return;
    const pick = (e) => ({ id: e.id, keihi: e.keihi, cat: e.cat, ratio: e.ratio });
    // 2回押したときは、最初に押す前の状態を残しておく
    const old = db.rentUndo ? new Map(db.rentUndo.list.map((x) => [x.id, x])) : new Map();
    const list = t.map((e) => old.get(e.id) || pick(e));
    db.rentUndo = { at: today(), list, hadRule: db.rentUndo ? db.rentUndo.hadRule : !!(db.rules && db.rules[RENT.item]) };
    t.forEach((e) => { if (e.kind === 'out') { e.keihi = true; e.cat = RENT.cat; e.ratio = RENT.ratio; } });
    db.rules = db.rules || {}; db.rules[RENT.item] = { cat: RENT.cat, ratio: RENT.ratio };
    persist(); render(); toast(`${t.length}件に付けました`);
  });
  $('rentUndo').addEventListener('click', () => {
    const u = db.rentUndo; if (!u) return;
    if (!confirm(`${u.list.length}件を付ける前の状態に戻して、「${RENT.item}」の自動の設定もやめますか？`)) return;
    const byId = new Map(db.entries.map((e) => [e.id, e]));
    u.list.forEach((x) => {
      const e = byId.get(x.id); if (!e) return;
      ['keihi', 'cat', 'ratio'].forEach((k) => { if (x[k] === undefined) delete e[k]; else e[k] = x[k]; });
    });
    if (!u.hadRule && db.rules) delete db.rules[RENT.item];
    delete db.rentUndo;
    persist(); render(); toast('元に戻しました');
  });
  // 設定：項目の検索（名前の一部・勘定科目で探して、日付順に並べて合計を出す）
  function renderSearch() {
    const q = norm($('srchQ').value.trim().toLowerCase());
    $('srchClr').hidden = !$('srchQ').value;
    if (!q) { $('srchRows').innerHTML = ''; $('srchSum').textContent = ''; return; }
    const hit = db.entries.filter((e) => (e.item || '').toLowerCase().includes(q) || (e.cat || '').toLowerCase().includes(q))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    if (!hit.length) { $('srchRows').innerHTML = ''; $('srchSum').textContent = '見つかりませんでした'; return; }
    const out = hit.filter((e) => e.kind === 'out' && !e.pend).reduce((a, e) => a + e.amount, 0);
    const inn = hit.filter((e) => e.kind === 'in' && !e.pend).reduce((a, e) => a + e.amount, 0);
    // 支出と収入が両方あるときは、収入を支出から引いた出費を出す
    const net = (o, i) => (o && i ? `出費 <b>${fmt(o - i)}円</b><small>（支出 ${fmt(o)} − 収入 ${fmt(i)}）</small>`
      : i ? `収入 <b>${fmt(i)}円</b>` : `支出 <b>${fmt(o)}円</b>`);
    $('srchSum').innerHTML = `${hit.length}件　合計 ${net(out, inn)}` + (hit.some((e) => e.pend) ? '<small>（「未」は合計に入れていません）</small>' : '');
    // 月ごとの合計：その月の最後の行のあとに入れる
    const monthSum = (key) => {
      const ms = hit.filter((e) => e.date.startsWith(key) && !e.pend);
      const o = ms.filter((e) => e.kind === 'out').reduce((a, e) => a + e.amount, 0);
      const i = ms.filter((e) => e.kind === 'in').reduce((a, e) => a + e.amount, 0);
      const [y, m] = key.split('-').map(Number);
      return `<tr class="mSum"><td colspan="4">${y}年${m}月の合計　${net(o, i)}</td></tr>`;
    };
    $('srchRows').innerHTML = hit.map((r, idx) => {
      const [y, m, d] = r.date.split('-').map(Number);
      const key = r.date.slice(0, 7), next = hit[idx + 1];
      const tail = !next || next.date.slice(0, 7) !== key ? monthSum(key) : '';
      return `<tr data-id="${r.id}"><td class="${dayClass(r.date)}">${y}/${m}/${d}</td><td>${r.keihi ? '<span class="kbadge">経</span>' : ''}${esc(r.item || KIND_LABEL[r.kind])}${r.pend ? '<span class="pbadge">未</span>' : ''}</td><td>${wl(r.wallet)}</td><td class="${r.kind === 'in' ? 'amtIn' : ''}${r.pend ? ' pendAmt' : ''}">${fmt(r.amount)}</td></tr>${tail}`;
    }).join('');
  }
  $('srchQ').addEventListener('input', renderSearch);
  $('srchClr').addEventListener('click', () => { $('srchQ').value = ''; renderSearch(); });
  // 検索の行を押すと、家計簿のその月を開いて、その記録のところまで動かして光らせる
  $('srchRows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    const ent = db.entries.find((x) => x.id === Number(tr.dataset.id)); if (!ent) return;
    const [y, m] = ent.date.split('-').map(Number); ym = { y, m };
    show('list');
    setTimeout(() => {
      const row = document.querySelector(`#rows tr[data-id="${ent.id}"]`); if (!row) return;
      const sc = $('scroller'), r = row.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      sc.scrollTop += r.top - sr.top - sc.clientHeight / 3;
      row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
    }, 120);
  });
  const rowTap = (e) => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    // 「要記載」を押したら「記載済」に（もう一度押すと戻る）
    if (e.target.closest('.lbadge')) {
      const ent = db.entries.find((x) => x.id === Number(tr.dataset.id)); if (!ent) return;
      if (ent.logged) delete ent.logged; else ent.logged = true;
      persist(); render(); toast(ent.logged ? '記載済にしました' : '要記載に戻しました');
      return;
    }
    // 「未」を押したら外して、ふつうに記録したのと同じにする（残高・集計に入る）
    if (e.target.closest('.pbadge')) {
      const ent = db.entries.find((x) => x.id === Number(tr.dataset.id)); if (!ent) return;
      const { id, pend, ...data } = ent;
      db.entries = db.entries.filter((x) => x !== ent);
      const same = addEntry(data);
      persist(); render();
      toast(same.length ? `「未」を外して、前の「${data.item}」と合わせました` : `「${data.item || lbl(data)}」の「未」を外しました`);
      return;
    }
    // 項目・金額のところを押したら、その場で書きかえる（ほかのところは修正シート）
    const td = e.target.closest('td');
    // 経費の行の項目を押したときは、勘定科目まで見えるように修正シートを開く
    const ent0 = db.entries.find((x) => x.id === Number(tr.dataset.id));
    const keihiItem = td && td.cellIndex === 1 && ent0 && ent0.keihi;
    if (td && !keihiItem && !tr.querySelector('input.inl') && (td.cellIndex === 1 || td.cellIndex === 2)) {
      // 下の欄の最新の行を押したときは、一覧の同じ行で書きかえる（下の欄は入力中かくすので）
      let row = tr, cell = td;
      if (dock.contains(tr)) {
        row = $('rows').querySelector(`tr[data-id="${tr.dataset.id}"]`);
        cell = row && row.cells[td.cellIndex];
      }
      if (row && cell) { inlineEdit(row, cell, td.cellIndex === 1 ? 'item' : 'amount'); return; }
    }
    if (e.target.closest('input.inl')) return;
    openEditor(db.entries.find((x) => x.id === Number(tr.dataset.id)));
  };
  function inlineEdit(tr, td, field) {
    const ent = db.entries.find((x) => x.id === Number(tr.dataset.id)); if (!ent) return;
    const inp = document.createElement('input');
    inp.type = 'text'; inp.className = 'inl';
    if (field === 'amount') { inp.inputMode = 'numeric'; inp.value = String(ent.amount); } else { inp.value = ent.item || ''; inp.placeholder = '項目'; }
    td.textContent = ''; td.appendChild(inp);
    // 金額は列がせまいので、左の項目の上まで広げて全部の桁が見えるようにする
    if (field === 'amount') td.classList.add('inlAmt');
    // 書きかえ中は下の入力欄をかくし、キーボードの上に書きかえる行が見えるようにする
    document.body.classList.add('inlOn'); fitDock();
    inp.focus();
    // 全部選んだ状態にはせず、カーソルを最後に置く
    try { const n = inp.value.length; inp.setSelectionRange(n, n); } catch {}
    [100, 350, 700].forEach((t) => setTimeout(fitDock, t));
    let done = false;
    const finish = (save) => {
      if (done) return; done = true;
      document.body.classList.remove('inlOn'); setTimeout(fitDock, 50);
      if (save) {
        if (field === 'amount') {
          const n = toNum(inp.value);
          const n0 = inp.value.trim() ? n : 0;
          if (!Number.isFinite(n0)) { toast('金額を数字で入れてください'); render(); return; }
          const p = partsOf(inp.value, ent);
          if (n0 !== ent.amount || p.parts) { ent.amount = n0; delete ent.parts; delete ent.expr; Object.assign(ent, p); persist(); toast('金額を直しました'); }
        } else {
          const v = norm(inp.value.trim());
          if (v !== (ent.item || '')) { ent.item = v; persist(); toast('項目を直しました'); }
        }
      }
      render();
    };
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); inp.blur(); }
      if (e.key === 'Escape') { finish(false); }
    });
    inp.addEventListener('blur', () => finish(true));
  }
  $('rows').addEventListener('click', (e) => { if (rowDrag.just) { rowDrag.just = false; return; } rowTap(e); });

  // 一覧の行を長押しして、そのまま動かすと並べかえ（離すと「ここに移動していいですか？」）
  const rowDrag = { on: false, just: false, timer: null, tr: null, x0: 0, y0: 0, y: 0, target: null, before: true, raf: 0 };
  {
    const sc = $('scroller');
    const clearMark = () => document.querySelectorAll('#rows tr.dropBefore, #rows tr.dropAfter').forEach((t) => t.classList.remove('dropBefore', 'dropAfter'));
    const finish = () => {
      clearTimeout(rowDrag.timer); cancelAnimationFrame(rowDrag.raf);
      if (rowDrag.tr) rowDrag.tr.classList.remove('dragging');
      clearMark(); document.body.classList.remove('rowDragging');
      rowDrag.on = false; rowDrag.tr = null; rowDrag.target = null;
    };
    const mark = () => {
      clearMark();
      const el = document.elementFromPoint(rowDrag.x0, rowDrag.y);
      const t = el && el.closest('#rows tr[data-id]');
      if (!t || t === rowDrag.tr) { rowDrag.target = null; return; }
      const r = t.getBoundingClientRect();
      rowDrag.target = t; rowDrag.before = rowDrag.y < r.top + r.height / 2;
      t.classList.add(rowDrag.before ? 'dropBefore' : 'dropAfter');
    };
    // 上下の端に近いときは、ゆっくりスクロールする
    const autoScroll = () => {
      if (!rowDrag.on) return;
      const r = sc.getBoundingClientRect();
      const top = r.top + 70, bottom = r.bottom - 70;
      if (rowDrag.y < top) { sc.scrollTop -= Math.min(14, (top - rowDrag.y) / 4 + 2); mark(); }
      else if (rowDrag.y > bottom) { sc.scrollTop += Math.min(14, (rowDrag.y - bottom) / 4 + 2); mark(); }
      rowDrag.raf = requestAnimationFrame(autoScroll);
    };
    $('rows').addEventListener('touchstart', (e) => {
      const tr = e.target.closest('tr[data-id]');
      if (!tr || e.touches.length !== 1 || tr.querySelector('input.inl')) return;
      rowDrag.tr = tr; rowDrag.x0 = e.touches[0].clientX; rowDrag.y0 = rowDrag.y = e.touches[0].clientY;
      clearTimeout(rowDrag.timer);
      rowDrag.timer = setTimeout(() => {
        rowDrag.on = true; tr.classList.add('dragging'); document.body.classList.add('rowDragging');
        if (navigator.vibrate) try { navigator.vibrate(15); } catch {}
        autoScroll();
      }, 450);
    }, { passive: true });
    $('rows').addEventListener('touchmove', (e) => {
      if (!rowDrag.tr) return;
      const t = e.touches[0];
      if (!rowDrag.on) {
        // 長押しになる前に指が動いたら、ふつうのスクロール
        if (Math.abs(t.clientY - rowDrag.y0) > 8 || Math.abs(t.clientX - rowDrag.x0) > 8) { clearTimeout(rowDrag.timer); rowDrag.tr = null; }
        return;
      }
      e.preventDefault();
      rowDrag.y = t.clientY; mark();
    }, { passive: false });
    const end = () => {
      if (!rowDrag.tr) return;
      if (!rowDrag.on) { clearTimeout(rowDrag.timer); rowDrag.tr = null; return; }
      rowDrag.just = true; setTimeout(() => { rowDrag.just = false; }, 400);
      const fromId = Number(rowDrag.tr.dataset.id), target = rowDrag.target, before = rowDrag.before;
      finish();
      if (!target) return;
      const ent = db.entries.find((x) => x.id === fromId), tgt = db.entries.find((x) => x.id === Number(target.dataset.id));
      if (!ent || !tgt) return;
      const name = (x) => x.item || KIND_LABEL[x.kind];
      const dateNote = tgt.date !== ent.date ? `\n日付も ${+tgt.date.slice(5, 7)}/${+tgt.date.slice(8)} に変わります。` : '';
      if (!confirm(`「${name(ent)}」を「${name(tgt)}」の${before ? '前' : '後'}に移動していいですか？${dateNote}`)) return;
      // 日付→番号の順に並ぶので、となりの行の間の番号にする
      const list = db.entries.filter((x) => x !== ent).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
      const i = list.indexOf(tgt), pos = before ? i : i + 1;
      const prev = list[pos - 1], next = list[pos];
      const pSame = prev && prev.date === tgt.date, nSame = next && next.date === tgt.date;
      let id = pSame && nSame ? (prev.id + next.id) / 2 : pSame ? prev.id + 0.5 : nSame ? next.id - 0.5 : tgt.id;
      const used = new Set(list.map((x) => x.id));
      let k = 0; while (used.has(id) && k++ < 50) id = pSame && nSame ? (id + next.id) / 2 : id + 0.001;
      ent.date = tgt.date; ent.id = id;
      persist(); render(); toast('移動しました');
    };
    $('rows').addEventListener('touchend', end);
    $('rows').addEventListener('touchcancel', () => { finish(); });
  }
  $('latest').addEventListener('click', rowTap);

  // 下の欄（最新の行＋入力欄＋タブ）の高さだけ、画面の下をあける。キーボードが出たらその上に出す
  const dock = $('dock');
  // 入力中はタブを隠して、入力欄を広く見せる
  dock.addEventListener('focusin', (e) => {
    if (e.target.matches('input[type=text]')) dock.classList.add('typing');
    // キーボードが出きるまで何回か位置を合わせ直す（候補を押してすぐ金額に移ったときもずれないように）
    [0, 100, 250, 450, 700, 1000].forEach((t) => setTimeout(fitDock, t));
    // アプリを開いてすぐは、キーボード（とくに別のキーボードアプリ）が後から高くなることがある。
    // 入力しているあいだは、ときどき位置を合わせ直す
    clearInterval(dockPoll);
    dockPoll = setInterval(() => {
      const a = document.activeElement;
      if (!(a && dock.contains(a) && a.matches('input'))) { clearInterval(dockPoll); return; }
      fitDock();
    }, 250);
  });
  let dockPoll = null;
  dock.addEventListener('focusout', () => setTimeout(() => { const a = document.activeElement; if (!(a && dock.contains(a) && a.matches('input[type=text]'))) dock.classList.remove('typing'); }, 50));
  // 入力中に下の欄のボタン（支出・口座・経費・未・候補など）を押しても、キーボードを閉じない
  let keepInput = null;
  const typingInput = () => { const a = document.activeElement; return a && dock.contains(a) && a.matches('input[type=text]') ? a : null; };
  const holdFocus = (e) => {
    if (e.type === 'pointerdown') keepInput = null;
    const a = typingInput();
    if (!a || !e.target.closest('#quick button:not([type=submit])')) return;
    keepInput = a; e.preventDefault();
  };
  dock.addEventListener('pointerdown', holdFocus);
  dock.addEventListener('mousedown', holdFocus);
  dock.addEventListener('click', () => {
    if (keepInput && !typingInput()) keepInput.focus();
    keepInput = null;
  });
  const KB_BAR = 'GestureEvent' in window ? 58 : 0;
  const fitDock = () => {
    // キーボードが出たとき（表示できる高さが大きく減ったとき）だけ持ち上げる。引っぱったときの揺れでは動かさない
    const vv = window.visualViewport;
    const kb = vv && window.innerHeight - vv.height > 80 ? Math.max(0, window.innerHeight - vv.height - Math.max(0, vv.offsetTop)) : 0;
    const sc = $('scroller');
    if (document.body.classList.contains('inlOn')) {
      // 一覧の行を書きかえ中：一覧をキーボードの上までにして、その行が見えるところまで送る
      sc.style.bottom = (kb > 80 ? kb : 0) + 'px';
      const inp = sc.querySelector('input.inl'), tr = inp && inp.closest('tr');
      if (tr) {
        const r = tr.getBoundingClientRect(), sr = sc.getBoundingClientRect();
        const top = Math.max(sr.top, vv ? vv.offsetTop : 0) + 40;
        const bottom = Math.min(sr.bottom, vv ? vv.offsetTop + vv.height : window.innerHeight) - 12;
        if (r.bottom > bottom) sc.scrollTop += r.bottom - bottom;
        else if (r.top < top) sc.scrollTop -= top - r.top;
      }
      return;
    }
    // 入力欄を見せるために iPhone が画面ごとずらしたときは、元に戻してから合わせる
    if (kb > 80 && vv && vv.offsetTop > 1 && document.scrollingElement) { window.scrollTo(0, 0); document.scrollingElement.scrollTop = 0; }
    dock.classList.toggle('kb', kb > 80);
    // タブを出す／隠すを決めてから高さを測る（先に測ると、タブの分だけ一番下が隠れる）
    sc.style.bottom = dock.offsetHeight + 'px';
    // iPhone はキーボードの上に「∧ ∨ ✓」の帯がかぶさるので、その分も上げる
    dock.style.transform = kb > 80 ? `translateY(${-(kb + KB_BAR + dockAdj)}px)` : '';
    // 入力中の欄が、見えているところ（キーボードの帯より上）に本当に入っているかを測って、足りなければもっと上げる
    if (kb > 80 && vv) {
      const a = document.activeElement;
      if (a && dock.contains(a) && a.matches('input')) {
        const over = a.getBoundingClientRect().bottom - (vv.offsetTop + vv.height - KB_BAR - 4);
        if (over > 2 && dockAdj < 240) { dockAdj = Math.min(240, dockAdj + over); dock.style.transform = `translateY(${-(kb + KB_BAR + dockAdj)}px)`; }
      }
    } else dockAdj = 0;
  };
  let dockAdj = 0;
  if (window.ResizeObserver) new ResizeObserver(fitDock).observe(dock);
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', fitDock);
    visualViewport.addEventListener('scroll', fitDock);
  }
  window.addEventListener('resize', fitDock);
  // キーボードを閉じたあとなどにずれたままにならないよう、触ったときや戻ってきたときにも合わせ直す
  $('scroller').addEventListener('touchstart', () => fitDock(), { passive: true });
  dock.addEventListener('focusout', () => [100, 300, 600, 1000].forEach((t) => setTimeout(fitDock, t)));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) [0, 300].forEach((t) => setTimeout(fitDock, t)); });
  window.addEventListener('pageshow', () => fitDock());

  // 画面を上下に引っぱっても伸びないように（中身の一番上・一番下でそれ以上動かさない）
  {
    const sc = $('scroller'); let y0 = 0;
    sc.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    sc.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - y0;
      const atTop = sc.scrollTop <= 0, atBottom = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1;
      if ((atTop && dy > 0) || (atBottom && dy < 0)) e.preventDefault();
    }, { passive: false });
    // 中身・項目ボタンの横スクロール・修正シート以外は、指で動かしても画面を動かさない
    document.addEventListener('touchmove', (e) => {
      if (!e.target.closest('#scroller, #qChips, #editor, #qCatMenu')) e.preventDefault();
    }, { passive: false });
  }

  // 設定：候補の項目（支出／収入）を見る・外す・自分で追加する
  let candKind = 'out';
  $('candKind').addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (b) { candKind = b.dataset.k; render(); } });
  $('candList').addEventListener('click', (e) => { const b = e.target.closest('button[data-hide]'); if (b) hideItem(b.dataset.hide); });
  $('candAdd').addEventListener('click', () => {
    const name = norm($('candName').value.trim());
    if (!name) { toast('項目の名前を入れてください'); return; }
    db.custom = db.custom || { out: [], in: [] };
    db.custom[candKind] = [name, ...(db.custom[candKind] || []).filter((c) => c !== name)];
    db.hidden = (db.hidden || []).filter((h) => h !== name);
    db.erased = (db.erased || []).filter((h) => h !== name);
    persist(); $('candName').value = ''; quick.renderChips(); render();
    toast(`「${name}」を候補に追加しました`);
  });

  $('hiddenList').addEventListener('click', (e) => {
    // 消す：この一覧からも消す（候補にも二度と出さない。記録は消えない。追加し直すとまた出る）
    const er = e.target.closest('button[data-erase]');
    if (er) {
      const name = db.hidden[Number(er.dataset.erase)];
      db.hidden.splice(Number(er.dataset.erase), 1);
      db.erased = [...new Set([...(db.erased || []), name])];
      persist(); render(); toast('消しました');
      return;
    }
    const b = e.target.closest('button[data-i]'); if (!b) return;
    const back = db.hidden.splice(Number(b.dataset.i), 1)[0];
    // 戻した項目は、固定した候補の最後に足す
    if (db.fixed) ['out', 'in'].forEach((k) => {
      if (db.fixed[k] && !db.fixed[k].includes(back) && db.entries.some((x) => x.kind === k && x.item === back)) db.fixed[k].push(back);
    });
    persist(); quick.renderChips(); render(); toast('候補に戻しました');
  });

  async function shareCsv(lines, name) {
    const file = new File(['\uFEFF' + lines.join('\r\n')], name, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch {}
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  }

  // 一覧の見出し（表の日・項目…）を、固定した年月のすぐ下に止める
  const headObs = () => $('view-list').style.setProperty('--headH', $('listHead').offsetHeight + 'px');
  if (window.ResizeObserver) new ResizeObserver(headObs).observe($('listHead'));
  headObs();

  // ---------- Amazonの入金（報酬画面の16件）を「Amazon 報酬」にする（1回だけ） ----------
  const AMZ = [['2026-12-02', 142658], ['2026-11-25', 74434], ['2026-11-18', 124858], ['2026-11-11', 100247],
    ['2026-11-04', 49923], ['2026-10-28', 153147], ['2026-10-21', 142658], ['2026-10-14', 100247], ['2026-10-07', 49222],
    ['2026-09-30', 124858], ['2026-09-16', 75035], ['2026-09-09', 100247], ['2026-09-02', 100247], ['2026-08-26', 124258],
    ['2026-08-19', 49823], ['2026-08-12', 100247],
    ['2026-08-05', 100247], ['2026-07-29', 50424], ['2026-07-22', 109113], ['2026-07-15', 185373], ['2026-07-08', 100347],
    ['2026-07-01', 100848], ['2026-06-24', 100848], ['2026-06-17', 100548], ['2026-06-10', 100448], ['2026-06-03', 75336],
    ['2026-05-27', 100448], ['2026-05-20', 100448], ['2026-05-13', 100448], ['2026-05-06', 75336], ['2026-04-29', 114655],
    ['2026-04-22', 100448],
    ['2026-04-15', 111748], ['2026-04-08', 75639], ['2026-04-01', 61432], ['2026-03-25', 100852], ['2026-03-18', 109652],
    ['2026-03-11', 99650], ['2026-03-04', 100852], ['2026-02-25', 72033], ['2026-02-18', 119602], ['2026-02-11', 121048],
    ['2026-02-04', 120445], ['2026-01-28', 120445], ['2026-01-21', 119602], ['2026-01-14', 116709], ['2026-01-07', 90786]];
  const AMZ_NAME = 'Amazon 報酬';
  const dayNo = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8)) / 864e5;
  function amzMatch() {
    const used = new Set();
    return AMZ.slice().sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, amount]) => {
      let best = null, bd = 99;
      db.entries.forEach((e) => {
        if (used.has(e.id) || e.kind !== 'in' || e.amount !== amount) return;
        const d = dayNo(e.date) - dayNo(date);
        if (d < -1 || d > 5) return;
        if (Math.abs(d) < bd) { bd = Math.abs(d); best = e; }
      });
      if (best) used.add(best.id);
      return { date, amount, e: best };
    });
  }
  function renderAmz() {
    const card = $('amzCard');
    if (db.amzDone3) { card.hidden = true; return; }
    const m = amzMatch(), found = m.filter((x) => x.e), todo = found.filter((x) => x.e.item !== AMZ_NAME);
    card.hidden = false;
    $('amzList').innerHTML = m.map((x) => `<tr><td>${+x.date.slice(5, 7)}/${+x.date.slice(8)}</td>`
      + `<td>${x.e ? `${+x.e.date.slice(5, 7)}/${+x.e.date.slice(8)} ${esc(x.e.item)}${x.e.item === AMZ_NAME ? '' : ` → ${AMZ_NAME}`}` : '<span class="pNg">見つからない</span>'}</td>`
      + `<td></td><td>${fmt(x.amount)}</td></tr>`).join('');
    $('amzInfo').textContent = `${m.length}件のうち ${found.length}件見つかりました` + (found.length < m.length ? `（${m.length - found.length}件は見つかりません。まだ記録していないか、金額か日付が違うかもしれません）` : '') + '。';
    $('amzApply').disabled = !todo.length;
    $('amzApply').textContent = todo.length ? `見つかった${todo.length}件を「${AMZ_NAME}」にする` : 'もう全部「Amazon 報酬」になっています';
  }
  $('amzApply').addEventListener('click', () => {
    const todo = amzMatch().filter((x) => x.e && x.e.item !== AMZ_NAME);
    todo.forEach((x) => { x.e.item = AMZ_NAME; });
    db.amzDone3 = true; persist(); render(); toast(`${todo.length}件を「${AMZ_NAME}」にしました`);
  });
  $('amzSkip').addEventListener('click', () => { db.amzDone3 = true; persist(); render(); });

  // ---------- 経費に勘定科目を付ける（項目の名前から、たぶんこれという科目を選んでおく） ----------
  const catFixRows = () => db.entries.filter((e) => e.kind === 'out' && e.keihi && !e.cat);
  function renderCatFix() {
    const rows = catFixRows(), card = $('catFixCard');
    card.hidden = !rows.length;
    if (!rows.length) return;
    const g = new Map();
    rows.forEach((e) => { const k = e.item || ''; const v = g.get(k) || [0, 0]; v[0]++; v[1] += e.amount; g.set(k, v); });
    const opts = [...new Set([...CATS, ...db.entries.filter((x) => x.cat).map((x) => x.cat)])];
    $('catFixList').innerHTML = [...g].sort((a, b) => b[1][1] - a[1][1]).map(([item, [n, sum]]) => {
      const guess = guessCat(item);
      return `<li><span class="name">${esc(item || '（項目なし）')}<small>${n}件・${fmt(sum)}円</small></span>`
        + `<select data-item="${esc(item)}"><option value="">付けない</option>${opts.map((c) => `<option${c === guess ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></li>`;
    }).join('');
    catFixCount();
  }
  function catFixCount() {
    const sel = [...$('catFixList').querySelectorAll('select')].filter((x) => x.value);
    const n = catFixRows().filter((e) => sel.some((x) => x.dataset.item === (e.item || ''))).length;
    $('catFixApply').disabled = !n;
    $('catFixApply').textContent = n ? `選んだ勘定科目を付ける（${n}件）` : '勘定科目を選んでください';
  }
  $('catFixList').addEventListener('change', catFixCount);
  $('foodRows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-m]'); if (!tr) return;
    ym = { y: ym.y, m: Number(tr.dataset.m) }; render(); $('scroller').scrollTop = 0;
  });
  $('keihiBars').addEventListener('change', (e) => {
    const sel = e.target.closest('select.kCatSel'); if (!sel) return;
    let c = sel.value;
    if (c === '__new') c = (prompt('勘定科目の名前') || '').trim();
    if (!c) { sel.value = ''; return; }
    const item = sel.dataset.item;
    let n = 0;
    db.entries.forEach((x) => { if (x.kind === 'out' && x.keihi && !x.cat && (x.item || '') === item && !guessCat(x.item)) { x.cat = c; n++; } });
    persist(); render(); toast(`「${item || '項目なし'}」${n}件を${c}にしました`);
  });
  $('keihiBars').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-cat]'); if (!li) return;
    keiOpen = keiOpen === li.dataset.cat ? null : li.dataset.cat; render();
  });
  $('catFixApply').addEventListener('click', () => {
    const map = new Map([...$('catFixList').querySelectorAll('select')].filter((x) => x.value).map((x) => [x.dataset.item, x.value]));
    let n = 0;
    catFixRows().forEach((e) => { const c = map.get(e.item || ''); if (c) { e.cat = c; n++; } });
    persist(); render(); toast(`${n}件に勘定科目を付けました`);
  });

  // ---------- 予算（今月あといくら使えるか。別シートの「所持金＋収入見込−支払い＝残り」と同じ計算） ----------
  // db.plan = { items:[{id,when,name,wallet,amt}], months:{'YYYY-MM':{amt:{id:n},done:{id:true},extra:[{id,name,wallet,amt}],inc:[{id,name,amt}]}}, other, seq }
  // when が「月通し」の支払いは amt が1日あたりで、今日から月末までの日数をかける
  function planSeed() {
    let id = 0;
    const it = (when, name, wallet, amt) => ({ id: ++id, when, name, wallet, amt });
    const items = [
      it('月初', 'つみにー', 'bank', 50000), it('月初', 'ガス', 'bank', 2000), it('月初', 'カップル貯金', 'cash', 20000),
      it('25', '水道代', 'bank', 1500), it('26', '携帯代', 'bank', 20000), it('26', '自動車保険', 'cash', 11210),
      it('27', '家賃', 'bank', 60830), it('27', '生命保険料', 'bank', 7295), it('27', 'iPhone分割', 'bank', 12727),
      it('月通し', 'ガソリン', 'cash', 800), it('月通し', '食費', 'cash', 2500),
      it('', '別口座へ 家', 'cash', 30000),
      it('月末', '国民年金', 'bank', 17860), it('月末', '健康保険料', 'bank', 24270), it('月末', '月極駐車場', 'cash', 18000),
      it('', 'メルカード', 'bank', null),
    ];
    const months = {
      '2026-12': {
        amt: { 5: 18000, 12: 10000 }, done: { 1: true, 3: true },
        extra: [
          { id: ++id, name: '別口座', wallet: 'cash', amt: 200000 }, { id: ++id, name: 'ガス車 立替', wallet: 'cash', amt: 26000 },
          { id: ++id, name: '旅行', wallet: 'cash', amt: 90000 }, { id: ++id, name: 'クリスマス', wallet: 'cash', amt: 50000 },
          { id: ++id, name: '拓也', wallet: 'cash', amt: -4000 },
        ],
        inc: [],
      },
    };
    return { items, months, other: 0, seq: id };
  }
  const planYm = () => today().slice(0, 7);
  const planChk = new Set(); // 予算の支払いでチェックした行
  const INC_NAMES = ['Amazon 報酬', '井上商事 報酬'];
  function planMonth() {
    db.plan = db.plan || planSeed();
    // 毎月の支払いにメルカード（金額は決まったら入れる）を1回だけ足す
    if (!db.plan.mcAdded) {
      db.plan.mcAdded = true;
      if (!db.plan.items.some((x) => x.name === 'メルカード')) { db.plan.seq = (db.plan.seq || 0) + 1; db.plan.items.push({ id: db.plan.seq, when: '', name: 'メルカード', wallet: 'bank', amt: null }); }
    }
    // ガス車 立替は「6500×仕事に入る日数」。12月だけの支払いから、日数で増減できる毎月の支払いにする（1回だけ）
    if (!db.plan.gasDays) {
      db.plan.gasDays = true;
      if (!db.plan.items.some((x) => x.name === 'ガス車 立替')) {
        db.plan.seq = (db.plan.seq || 0) + 1;
        const gid = db.plan.seq;
        db.plan.items.push({ id: gid, when: '日数', name: 'ガス車 立替', wallet: 'cash', amt: 6500 });
        Object.entries(db.plan.months).forEach(([, mm]) => {
          const x = (mm.extra || []).find((y) => y.name === 'ガス車 立替');
          if (!x) return;
          mm.cnt = mm.cnt || {};
          mm.cnt[gid] = Math.round(x.amt / 6500);
          mm.extra = mm.extra.filter((y) => y !== x);
        });
      }
    }
    // メルカードは支払日が決まっていない（好きなときに払う）ので、時期を空に戻す（1回だけ）
    if (!db.plan.mcWhen2) {
      db.plan.mcWhen2 = true;
      db.plan.items.forEach((x) => { if (x.name === 'メルカード' && x.when === '27') x.when = ''; });
    }
    const k = planYm();
    db.plan.months[k] = db.plan.months[k] || { amt: {}, done: {}, extra: [], inc: [] };
    db.plan.months[k].cnt = db.plan.months[k].cnt || {};
    // 12月の収入見込（Excelの日ごとの入金）を1回だけ入れる
    if (k === '2026-12' && !db.plan.incDays1) {
      db.plan.incDays1 = true;
      db.plan.months[k].days = [[2, 142659], [9, 208952], [16, 166541], [23, 75035], [30, 100247], [31, 154470]].map(([d, amt]) => ({ d, amt }));
      delete db.plan.months[k].incTotal;
    }
    // 2027年1月の収入見込（シフトアプリの入金の画面から）を1回だけ入れる。31日は井上商事
    if (k === '2027-01' && !db.plan.truck2701) { db.plan.truck2701 = true; db.plan.months[k].truck = db.plan.months[k].truck || [6, 13, 19, 20, 26, 27]; }
    if (k === '2027-01' && !db.plan.incDays2701) {
      db.plan.incDays2701 = true;
      const mm = db.plan.months[k];
      if (!(mm.days || []).length) {
        mm.days = [[6, 75035], [13, 100247], [20, 100247], [27, 100247]].map(([d, amt]) => ({ d, amt, name: INC_NAMES[0] }));
        mm.days.push({ d: 31, amt: 158950, name: INC_NAMES[1] });
        delete mm.incTotal;
      }
    }
    // 日ごとの入金は「記帳」を押すまで収入見込に入れる。もう過ぎた日の分は記帳済にしておく（1回だけ）
    if (!db.plan.incDays2) {
      db.plan.incDays2 = true;
      const td = today();
      Object.entries(db.plan.months).forEach(([key, mm]) => (mm.days || []).forEach((x) => {
        if (!x.name) x.name = INC_NAMES[0];
        if (key < td.slice(0, 7) || (key === td.slice(0, 7) && x.d < +td.slice(8))) x.done = true;
      }));
    }
    return db.plan.months[k];
  }
  const daysLeft = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() - t.getDate() + 1; };
  const prevYm = (ym) => { const [y, mo] = ym.split('-').map(Number); const d = new Date(y, mo - 2, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  // 前の月までに「済」にしていない支払いを、この月に持ちこす（土日祝で翌月に落ちる月末払いなど）
  function carriedInto(ym) {
    const prev = prevYm(ym), keys = Object.keys(db.plan.months);
    if (!keys.length || prev < keys.sort()[0]) return [];
    const r = planRowsFor(prev, false);
    if (!r) return carriedInto(prev); // 開かなかった月はそのまま前から持ちこす
    return r.rows.filter((x) => !x.daily && !x.pendEntry && !x.undecided && !x.done && x.rem > 0)
      .map((x) => ({ ckey: x.carried ? x.key : `c:${prev}:${x.key}`, src: x.carried ? x.src : prev, name: x.name, wallet: x.wallet, amt: x.rem }));
  }
  // ある月の支払いの行（持ちこし＋毎月の支払い＋今月だけの支払い）
  function planRowsFor(ym, cur) {
    const m = cur ? planMonth() : db.plan.months[ym];
    if (!m) return null;
    m.cpaid = m.cpaid || {}; m.cnt = m.cnt || {};
    const left = cur ? daysLeft() : 0;
    const mine = db.entries.filter((e) => e.date.startsWith(ym));
    const carried = carriedInto(ym);
    // その月にもう記録した分（未・カードは除く）は払ったものとして引く。
    // 同じ名前の持ちこし（前月分）があれば、先にそちらに充てて、残りを今月の行に充てる
    const pool = {};
    mine.forEach((e) => { if (e.kind === 'out' && !e.pend && e.wallet !== 'card' && e.wallet !== 'pay' && e.wallet !== 'none') pool[e.item] = (pool[e.item] || 0) + e.amount; });
    const paid = (name) => Math.max(0, pool[name] || 0);
    const rows = carried.map((c) => {
      const done = !!m.done[c.ckey];
      // 「済」にした持ちこしは「払」で記録した分だけ、まだの持ちこしは金額まで充てる
      const cp = Math.min(done ? m.cpaid[c.ckey] || 0 : c.amt, paid(c.name));
      pool[c.name] = paid(c.name) - cp;
      return { key: c.ckey, when: prevYm(ym) === c.src ? '前月' : `${+c.src.slice(5)}月`, name: c.name, wallet: (m.wal || {})[c.ckey] || c.wallet, amt: c.amt, rem: done ? 0 : Math.max(0, c.amt - cp), done, carried: true, src: c.src, paidSoFar: cp };
    });
    // 金額が決まっていない支払い（メルカードなど）は、家計簿に同じ項目の「未」があればその金額を使う。なければ「未定」
    const pendOut = (name) => mine.filter((e) => e.pend && e.kind === 'out' && e.wallet !== 'card' && e.item === name).reduce((a, e) => a + e.amount, 0);
    db.plan.items.forEach((it) => {
      if (!it.name) return; // 項目が空の行（足しかけ）は出さない
      let amt = m.amt[it.id] ?? it.amt;
      const daily = it.when === '月通し', done = !!m.done[it.id];
      // 時期が「日数」：1日あたり×自分で決める日数（＋−で増減）
      if (it.when === '日数') {
        // ガス車 立替：スクショで読んだトラックの日があれば、まだ来ていない（今日を含む）トラックの日の数にする
        const tk = it.name === 'ガス車 立替' && Array.isArray(m.truck) ? m.truck : null;
        const n = tk ? tk.filter((d) => `${ym}-${String(d).padStart(2, '0')}` >= today()).length : m.cnt[it.id] || 0, dn = !!m.done[it.id];
        rows.push({ key: 'i' + it.id, when: '', name: it.name, wallet: (m.wal || {})[it.id] || it.wallet, rem: dn ? 0 : amt * n, amt, count: n, id: it.id, done: dn, truck: tk });
        return;
      }
      let undecided = false, fromPend = false;
      if (amt === null || amt === undefined) {
        const pv = pendOut(it.name);
        if (pv) { amt = pv; fromPend = true; } else { amt = 0; undecided = !done && !paid(it.name); }
      }
      const rem = daily ? amt * left : done || undecided ? 0 : amt < 0 ? amt : Math.max(0, amt - paid(it.name));
      rows.push({ key: 'i' + it.id, when: it.when, name: it.name, wallet: (m.wal || {})[it.id] || it.wallet, rem, done, daily, amt, undecided, fromPend, paidSoFar: daily ? 0 : paid(it.name) });
    });
    m.extra.forEach((x) => {
      const done = !!m.done['x' + x.id];
      rows.push({ key: 'x' + x.id, when: '', name: x.name, wallet: x.wallet, rem: done ? 0 : x.amt < 0 ? x.amt : Math.max(0, x.amt - paid(x.name)), done, extra: true, amt: x.amt });
    });
    return { m, rows, mine, left };
  }
  function planCalc() {
    const td = today();
    const { m, rows, mine, left } = planRowsFor(planYm(), true);
    // 家計簿で入れた「未」の支出は予算に足さない（予算は自分で足す）
    const inc = [
      ...mine.filter((e) => e.pend && e.kind === 'in').map((e) => ({ key: 'e' + e.id, name: e.item, amt: e.amount, pendEntry: true, date: e.date })),
      ...m.inc.map((x) => ({ key: 'n' + x.id, name: x.name, amt: x.amt })),
    ];
    // 所持金は今日までの記録の口座・現金（未は入っていない）
    let bank = db.start?.bank || 0, cash = db.start?.cash || 0;
    db.entries.forEach((e) => { if (e.date <= td) { const [b, c] = delta(e); bank += b; cash += c; } });
    const other = 0; // 所持金は家計簿の口座＋現金だけ
    const have = bank + cash + other;
    // 収入見込は上の枠を押して入れた金額。入れていなければ家計簿の「未」の収入の合計
    const incAuto = inc.reduce((a, x) => a + x.amt, 0);
    // 日ごとの入金を入れてあれば、今日より後の日の分だけを足す（その日になったら外れる）
    const tday = +td.slice(8);
    const days = (m.days || []).slice().sort((a, b) => a.d - b.d);
    const daysSum = days.filter((x) => !x.done).reduce((a, x) => a + x.amt, 0);
    const incSum = days.length ? daysSum : m.incTotal ?? incAuto;
    const paySum = rows.reduce((a, r) => a + r.rem, 0);
    return { m, rows, inc, incAuto, days, tday, bank, cash, other, have, incSum, paySum, rest: have + incSum - paySum, left };
  }
  function renderPlan() {
    const c = planCalc();
    const mo = +planYm().slice(5);
    $('planTitle').textContent = `${mo}月のこれから`;
    $('planLeft').textContent = `今日から月末まで ${c.left}日`;
    $('planHave').textContent = fmt(c.have);
    $('planHaveSub').textContent = `口座 ${fmt(c.bank)} ／ 現金 ${fmt(c.cash)}` + (c.other ? ` ／ ほか ${fmt(c.other)}` : '');
    $('planInc').textContent = fmt(c.incSum);
    $('planIncSub').textContent = c.days.length ? (incOpen ? '押してしまう' : '押して内訳') : c.m.incTotal != null ? '押して変える' : c.incAuto ? '「未」の収入・押して入れる' : '押して入れる';
    $('incPanel').hidden = !incOpen;
    const mo2 = +planYm().slice(5);
    $('incDays').innerHTML = c.days.map((x, i) => {
      const late = !x.done && x.d <= c.tday;
      const sel = `<select class="incName" aria-label="項目"${x.done ? ' disabled' : ''}>${INC_NAMES.map((n) => `<option value="${esc(n)}"${(x.name || INC_NAMES[0]) === n ? ' selected' : ''}>${esc(n.replace(/ 報酬$/, ''))}</option>`).join('')}</select>`;
      const btn = x.done ? `${x.skip ? '<small class="incSkip">済</small>' : ''}<button type="button" class="incBack">戻</button>` : '<button type="button" class="incRec">記帳</button><button type="button" class="incEnd">済</button>';
      return `<li data-i="${i}" class="${x.done ? 'past' : late ? 'late' : ''}"><span class="incDay">${mo2}/${x.d}</span>${sel}<b class="incAmt">${fmt(x.amt)}</b>${btn}<button type="button" class="incDel" aria-label="消す"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button></li>`;
    }).join('') || '<li class="none">まだありません</li>';
    $('incManual').hidden = !!c.days.length;
    $('planPay').textContent = fmt(c.paySum);
    setNum($('planRest'), c.rest);
    const und = c.rows.filter((r) => r.undecided).map((r) => r.name);
    $('planPerDay').textContent = `1日あたり ${fmt(Math.floor(c.rest / c.left))}円` + (und.length ? `（金額が未定：${und.join('・')}）` : '');
    const cell = (r, w) => (r.wallet === w ? (r.undecided ? '<span class="und">未定</span>' : r.done ? '<s>' + fmt(r.amt) + '</s>' : fmt(r.rem)) : '');
    const bankSum = c.rows.filter((r) => r.wallet === 'bank').reduce((a, r) => a + r.rem, 0);
    const cashSum = c.rows.filter((r) => r.wallet !== 'bank').reduce((a, r) => a + r.rem, 0);
    // 時期の欄を押してチェックした行の合計（画面を開いている間だけ覚える）
    const shown = (r) => (r.undecided ? 0 : r.done ? r.amt || 0 : r.rem || 0);
    const chk = c.rows.filter((r) => planChk.has(r.key));
    const chkB = chk.filter((r) => r.wallet === 'bank').reduce((a, r) => a + shown(r), 0);
    const chkC = chk.filter((r) => r.wallet !== 'bank').reduce((a, r) => a + shown(r), 0);
    $('planRows').innerHTML = c.rows.map((r) => `<tr data-k="${r.key}" class="${r.done ? 'done' : ''}${planChk.has(r.key) ? ' chk' : ''}">
      <td class="pWhen">${planChk.has(r.key) ? '<span class="pChk">✓</span>' : esc(r.when) || '<span class="pBox"></span>'}</td>
      <td>${r.extra || r.key[0] === 'i' ? `<span class="pName">${esc(r.name)}</span>` : esc(r.name)}${r.daily ? `<small>${fmt(r.amt)}×${c.left}日</small>` : ''}${r.count !== undefined ? `<span class="pCnt"><small>${fmt(r.amt)}×</small><input class="pDays" type="text" inputmode="numeric" value="${r.count}" aria-label="日数"><small>日</small><button type="button" class="pMinus" aria-label="1日減らす">−</button><button type="button" class="pPlus" aria-label="1日増やす">＋</button></span>${r.truck ? `<small>トラック ${r.truck.map((d) => `${`${planYm()}-${String(d).padStart(2, '0')}` < today() ? `<s>${d}</s>` : d}`).join('・')}日（過ぎた日は減ります）</small>` : ''}` : ''}${r.extra ? '<button type="button" class="pDel" aria-label="消す">×</button>' : ''}${r.paidSoFar && !r.done ? `<small class="pUndo">記録済 ${fmt(r.paidSoFar)} <u>取消</u></small>` : ''}${r.pendEntry ? '<span class="pbadge">未</span>' : ''}${r.fromPend ? '<small>家計簿の「未」の金額</small>' : ''}</td>
      <td class="amt">${cell(r, 'bank')}</td><td class="amt">${cell(r, 'cash')}</td>
      <td>${r.pendEntry || r.daily ? '' : (r.done || r.count !== undefined ? '' : '<button type="button" class="pPay" aria-label="払う">払</button>') + `<button type="button" class="pDone${r.done ? ' back' : ''}" aria-label="${r.done ? '戻す' : '済'}">${r.done ? '戻' : '済'}</button>`}</td></tr>`).join('')
      + `<tr class="tot"><td></td><td>合計</td><td class="amt">${fmt(bankSum)}</td><td class="amt">${fmt(cashSum)}</td><td></td></tr>`
      + (chk.length ? `<tr class="tot chkTot"><td><span class="pChk">✓</span></td><td>チェック ${chk.length}件<small>計 ${fmt(chkB + chkC)}</small></td><td class="amt">${fmt(chkB)}</td><td class="amt">${fmt(chkC)}</td><td><button type="button" id="planChkClr">外す</button></td></tr>` : '');
    $('planItems').innerHTML = db.plan.items.map((it) => `<li data-id="${it.id}">
      <input class="pw" value="${esc(it.when)}" placeholder="時期">
      <input class="pn" value="${esc(it.name)}" placeholder="項目">
      <select class="pwl"><option value="bank"${it.wallet === 'bank' ? ' selected' : ''}>口座</option><option value="cash"${it.wallet !== 'bank' ? ' selected' : ''}>現金</option></select>
      <input class="pa" inputmode="numeric" value="${it.amt ?? ''}" placeholder="${it.when === '月通し' ? '1日' : '未定'}">
      <button type="button" class="pDel" aria-label="消す">×</button></li>`).join('');
  }
  // 支払いの行：「済」で付け外し、金額を押すと今月だけの金額を変える、×で今月だけの支払いを消す
  $('planRows').addEventListener('click', (e) => {
    if (e.target.closest('#planChkClr')) { planChk.clear(); render(); return; }
    const tr = e.target.closest('tr[data-k]'); if (!tr) return;
    if (e.target.closest('td.pWhen')) { const kk = tr.dataset.k; if (planChk.has(kk)) planChk.delete(kk); else planChk.add(kk); render(); return; }
    const k = tr.dataset.k, m = planMonth();
    if (e.target.closest('.pDone')) {
      const dk = k[0] === 'i' ? k.slice(1) : k;
      if (m.done[dk]) delete m.done[dk]; else m.done[dk] = true;
      persist(); render(); return;
    }
    if (e.target.closest('.pMinus, .pPlus')) {
      const id = Number(k.slice(1));
      const r = planCalc().rows.find((y) => y.key === k);
      if (r && r.truck) { m.cnt[id] = r.count; delete m.truck; } // 手で変えたら、トラックの日から数えるのをやめる
      m.cnt[id] = Math.max(0, (m.cnt[id] || 0) + (e.target.closest('.pPlus') ? 1 : -1));
      persist(); render(); return;
    }
    // 時期が決まっていない支払い（メルカードなど）は、払った分だけ家計簿に記録して残りを減らす
    if (e.target.closest('.pPay')) {
      const r = planCalc().rows.find((y) => y.key === k); if (!r) return;
      if (k[0] === 'x') { const x = m.extra.find((y) => 'x' + y.id === k); if (x && x.wallet !== 'bank') r.wallet = 'cash'; }
      const v = prompt(`「${r.name}」にいくら払いましたか？（今日の${r.wallet === 'bank' ? '口座' : '現金'}からの支出として記録します）`, r.rem > 0 ? String(r.rem) : '');
      if (v === null || !v.trim()) return;
      const n = toNum(v); if (!Number.isFinite(n) || n <= 0) { toast('数字で入れてください'); return; }
      addEntry({ date: today(), item: r.name, amount: n, kind: 'out', wallet: r.wallet === 'bank' ? 'bank' : 'cash', ...partsOf(v) });
      if (r.carried) m.cpaid[k] = (m.cpaid[k] || 0) + n;
      persist(); render(); toast(`「${r.name}」${fmt(n)}円を記録しました`);
      return;
    }
    // 「記録済」を押すと、最後に記録した分を取り消す（家計簿の記録も消す）
    if (e.target.closest('.pUndo')) {
      const { rows, mine } = planRowsFor(planYm(), true), r = rows.find((y) => y.key === k); if (!r) return;
      const ent = mine.filter((x) => x.kind === 'out' && !x.pend && (x.wallet === 'bank' || x.wallet === 'cash') && x.item === r.name)
        .sort((a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1))[0];
      // 家計簿の記録を先に消してしまったとき：持ちこしの行は「払った分」だけ戻す
      if (!ent && r.carried && m.cpaid[k]) {
        if (!confirm(`「${r.name}」の記録済 ${fmt(m.cpaid[k])}円 を戻しますか？\n\n家計簿には同じ項目の記録がないので、記録済だけ戻します。`)) return;
        delete m.cpaid[k]; persist(); render(); toast(`「${r.name}」の記録済を戻しました`); return;
      }
      if (!ent) { toast('取り消せる記録が見つかりません'); return; }
      if (!confirm(`「${r.name}」の記録済を戻しますか？\n\n家計簿の ${+ent.date.slice(5, 7)}/${+ent.date.slice(8)} ${ent.wallet === 'bank' ? '口座' : '現金'} ${fmt(ent.amount)}円 の記録も消します。`)) return;
      db.entries = db.entries.filter((x) => x !== ent);
      if (r.carried) { m.cpaid[k] = Math.max(0, (m.cpaid[k] || 0) - ent.amount); if (!m.cpaid[k]) delete m.cpaid[k]; }
      persist(); render(); toast(`「${r.name}」${fmt(ent.amount)}円の記録を取り消しました`);
      return;
    }
    if (e.target.closest('.pDel')) {
      const x = m.extra.find((y) => 'x' + y.id === k);
      if (x && confirm(`「${x.name}」を消しますか？`)) { m.extra = m.extra.filter((y) => y !== x); persist(); render(); }
      return;
    }
    // 毎月の支払いは、名前を押すと名前を変えられる（来月からもその名前。家計簿で同じ名前の記録を引く）
    if (e.target.closest('.pName') && k[0] === 'i') {
      const it = db.plan.items.find((y) => 'i' + y.id === k); if (!it) return;
      const v = prompt('名前を変える（毎月の支払いなので、来月からもこの名前になります）', it.name);
      if (v === null || !v.trim() || v.trim() === it.name) return;
      it.name = v.trim(); persist(); render(); return;
    }
    // 今月だけの支払いは、名前を押すと名前を変えられる
    if (e.target.closest('.pName') && k[0] === 'x') {
      const it = m.extra.find((y) => 'x' + y.id === k); if (!it) return;
      const v = prompt('名前を変える', it.name);
      if (v === null || !v.trim() || v.trim() === it.name) return;
      it.name = v.trim(); persist(); render(); return;
    }
    // 金額が出ていない方（口座／現金）の欄を押すと、そちらから払うように変える（毎月の支払いは今月だけ）
    const amtTd = e.target.closest('td.amt');
    if (amtTd && k[0] !== 'e') {
      const r = planCalc().rows.find((y) => y.key === k);
      const to = amtTd.cellIndex === 2 ? 'bank' : 'cash', cur = r && r.wallet === 'bank' ? 'bank' : 'cash';
      if (r && to !== cur) {
        const lb = { bank: '口座', cash: '現金' };
        if (!confirm(`「${r.name}」を${lb[to]}から払うように変えますか？${k[0] === 'i' ? '（今月だけ。毎月ずっと変えるときは下の「毎月の支払い（基本）」で）' : ''}`)) return;
        if (k[0] === 'x') { const x = m.extra.find((y) => 'x' + y.id === k); if (x) x.wallet = to; }
        else { m.wal = m.wal || {}; m.wal[k[0] === 'i' ? k.slice(1) : k] = to; }
        persist(); render(); return;
      }
    }
    if (amtTd && k[0] !== 'e' && k[0] !== 'c') {
      const it = k[0] === 'i' ? db.plan.items.find((y) => 'i' + y.id === k) : m.extra.find((y) => 'x' + y.id === k);
      if (!it) return;
      const cur = k[0] === 'i' ? (m.amt[it.id] ?? it.amt ?? '') : it.amt;
      const v = prompt(`「${it.name}」の今月の金額${it.when === '月通し' ? '（1日あたり）' : ''}`, String(cur));
      if (v === null) return;
      if (!v.trim() && k[0] === 'i') { delete m.amt[it.id]; persist(); render(); return; }
      const n = toNum(v); if (!Number.isFinite(n)) { toast('数字で入れてください'); return; }
      if (k[0] === 'i') m.amt[it.id] = n; else it.amt = n;
      persist(); render();
    }
  });
  // 日数を直接入れる
  $('planRows').addEventListener('change', (e) => {
    const inp = e.target.closest('.pDays'); if (!inp) return;
    const tr = inp.closest('tr[data-k]'), n = toNum(inp.value || '0');
    if (!Number.isFinite(n) || n < 0) { toast('日数を数字で入れてください'); render(); return; }
    const pm = planMonth(), it = db.plan.items.find((y) => 'i' + y.id === tr.dataset.k);
    if (it && it.name === 'ガス車 立替') delete pm.truck;
    pm.cnt[Number(tr.dataset.k.slice(1))] = n; persist(); render();
  });
  // 収入見込の枠を押すと、日ごとの入金（内訳）を出したりしまったりする
  let incOpen = false;
  $('planIncBox').addEventListener('click', () => { incOpen = !incOpen; render(); });
  $('incDays').addEventListener('change', (e) => {
    const li = e.target.closest('li[data-i]'), sel = e.target.closest('.incName'); if (!li || !sel) return;
    const x = planCalc().days[Number(li.dataset.i)]; if (!x) return;
    x.name = sel.value; persist(); render();
  });
  $('incDays').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-i]'); if (!li) return;
    const m = planMonth(), c = planCalc(), x = c.days[Number(li.dataset.i)]; if (!x) return;
    // 日付を押すと変えられる（入る日がずれたとき）
    if (e.target.closest('.incDay')) {
      if (x.done) return;
      const [yy, mm] = planYm().split('-').map(Number), last = new Date(yy, mm, 0).getDate();
      const v = prompt(`入る日を変える（${mm}月の何日？ 1〜${last}）`, String(x.d)); if (v === null || !v.trim()) return;
      const n = toNum(v.replace(/日$/, '').replace(/^.*[月/]/, ''));
      if (!Number.isFinite(n) || n < 1 || n > last) { toast(`1〜${last}の数字で入れてください`); return; }
      x.d = n; persist(); render(); return;
    }
    // 金額を押すと変えられる（実際の振込額と違うとき）
    if (e.target.closest('.incAmt')) {
      if (x.done) return;
      const v = prompt(`${x.d}日の金額`, String(x.amt)); if (v === null || !v.trim()) return;
      const n = toNum(v); if (!Number.isFinite(n)) { toast('数字で入れてください'); return; }
      x.amt = n; persist(); render(); return;
    }
    // 記帳：収入・口座で家計簿に記録して、収入見込から外す
    if (e.target.closest('.incRec')) {
      const name = x.name || INC_NAMES[0], td = today();
      const date = `${planYm()}-${pad(x.d)}` <= td ? `${planYm()}-${pad(x.d)}` : td;
      const [, mo, dd] = date.split('-').map(Number);
      if (!confirm(`「${name}」${fmt(x.amt)}円を ${mo}/${dd} の収入（口座）で記帳しますか？`)) return;
      addEntry({ date, item: name, amount: x.amt, kind: 'in', wallet: 'bank' });
      x.done = true; persist(); render(); toast(`「${name}」${fmt(x.amt)}円を記帳しました`); return;
    }
    // 済：記帳しないで終わりにする（線で消して収入見込から外す）
    if (e.target.closest('.incEnd')) {
      x.done = true; x.skip = true; persist(); render(); toast(`${x.d}日の分を済にしました（記帳はしていません）`); return;
    }
    if (e.target.closest('.incBack')) {
      if (!x.skip && !confirm('収入見込に戻しますか？（家計簿の記録は消えないので、いらなければ家計簿で消してください）')) return;
      delete x.done; delete x.skip; persist(); render(); return;
    }
    if (!e.target.closest('.incDel')) return;
    if (!confirm(`${x.d}日の ${fmt(x.amt)}円を消しますか？`)) return;
    m.days = (m.days || []).filter((y) => y !== x); persist(); render();
  });
  $('incAddBtn').addEventListener('click', () => {
    const d = toNum($('incD').value), amt = toNum($('incA').value);
    if (!Number.isFinite(d) || d < 1 || d > 31 || !Number.isFinite(amt)) { toast('日と金額を数字で入れてください'); return; }
    const m = planMonth(); m.days = m.days || []; m.days.push({ d, amt, name: INC_NAMES[0] });
    $('incD').value = ''; $('incA').value = ''; persist(); render();
  });
  $('incBulkBtn').addEventListener('click', () => {
    const list = [];
    $('incBulkTxt').value.split(/\n/).forEach((ln) => {
      const t = ln.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
      const nums = (t.match(/\d[\d,]*/g) || []).map((v) => Number(v.replace(/,/g, '')));
      if (nums.length < 2) return;
      const d = /[月/]/.test(t) ? nums[1] : nums[0], amt = nums[nums.length - 1];
      if (d >= 1 && d <= 31 && nums.length >= (/[月/]/.test(t) ? 3 : 2)) list.push({ d, amt, name: /井上/.test(t) ? INC_NAMES[1] : INC_NAMES[0] });
    });
    if (!list.length) { toast('「日 金額」の行が見つかりません'); return; }
    if (!confirm(`${list.length}件（合計 ${fmt(list.reduce((a, x) => a + x.amt, 0))}円）で今月の分を入れ直しますか？`)) return;
    planMonth().days = list; $('incBulkTxt').value = ''; persist(); render();
  });
  // ---------- スクショから収入見込を読み取る（Claude API） ----------
  const AI_MODEL = 'claude-opus-5-6';
  const AI_KEY = 'kakeibo.apiKey';
  // 同じサイトのほかのアプリ（給料・シフト共有・食事ログ）に入れたキーがあれば、それも使う
  const AI_KEYS = [AI_KEY, 'kyuryo.apiKey', 'shiftcal.apiKey', 'shiftcal.sharedKey', 'dietlog.apiKey'];
  const aiKey = () => { try { return AI_KEYS.map((k) => localStorage.getItem(k)).find(Boolean) || ''; } catch { return ''; } };
  const aiSdk = async () => {
    try { return (await import('../vendor/anthropic-sdk-1.3.0.js')).default; } catch { throw new Error('通信できませんでした。電波の状態を確認してください。'); }
  };
  async function aiExplain(e) {
    const A = await aiSdk().catch(() => null);
    if (!A || !(e instanceof A.APIError)) return e.message;
    if (e instanceof A.AuthenticationError) { try { localStorage.removeItem(AI_KEY); } catch {} return 'APIキーが使えません。もう一度押して、キーを入れ直してください。'; }
    if (e instanceof A.RateLimitError) return '混み合っています。少し待ってからもう一度試してください。';
    if (e instanceof A.APIConnectionError) return '通信できませんでした。電波の状態を確認してください。';
    if (e.status === 400 && /credit|balance/i.test(e.message)) return 'APIのクレジット残高が足りないようです。';
    return `読み取りに失敗しました（${e.status ?? ''}）：${e.message}`;
  }
  // 小さい文字も読めるよう、長辺2400pxまでのJPEGにする
  async function aiJpeg(file) {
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
  async function readIncShots(files) {
    const imgs = [];
    for (const f of files) imgs.push(await aiJpeg(f));
    const ym = planYm(), y = +ym.slice(0, 4), mo = +ym.slice(5);
    const schema = {
      type: 'object', additionalProperties: false, required: ['days', 'truck', 'note'],
      properties: {
        days: { type: 'array', items: {
          type: 'object', additionalProperties: false, required: ['d', 'amt', 'name'],
          properties: {
            d: { type: 'integer', description: '入金がある日（1〜31）' },
            amt: { type: 'integer', description: '入金額（円）' },
            name: { type: 'string', enum: INC_NAMES },
          } } },
        truck: { type: 'array', items: { type: 'integer' }, description: 'シフトが「トラック」の日（1〜31）。写っていなければ空' },
        note: { type: 'string', description: '迷った点を日本語で短く。なければ空文字' },
      },
    };
    const text = `給料（報酬）アプリなどのスクショです。${y}年${mo}月に口座へ入る金額（入金・振込）を、日ごとに days に入れてください。

- 入金の列（「入金」「振込」など）に書かれた金額だけを使ってください。1日ごとの報酬・燃料費・合計・残額などは入れないでください。
- 同じ日が何枚かのスクショに重なって写っていたら、1件だけにしてください。
- name は、月末の日の入金と「井上」と書かれた入金は「${INC_NAMES[1]}」、それ以外は「${INC_NAMES[0]}」にしてください。
- 「来月に入る分」など、${mo}月ではない分は入れないでください。
- シフトの列が「トラック」の日を、truck にすべて入れてください（${mo}月の日だけ。重なった日は1回）。
- 読み取れない数字は入れずに、note に書いてください。`;
    const A = await aiSdk();
    const res = await new A({ apiKey: aiKey(), dangerouslyAllowBrowser: true }).beta.messages.create({
      model: AI_MODEL, max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: [...imgs.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text }] }],
    });
    if (res.stop_reason !== 'end_turn') throw new Error('うまく読み取れませんでした。もう一度試すか、別のスクショを選んでください。');
    let data;
    try { data = JSON.parse(res.content.filter((b) => b.type === 'text').pop().text); } catch { throw new Error('うまく読み取れませんでした。もう一度試してください。'); }
    const last = new Date(y, mo, 0).getDate(), byDay = new Map();
    (data.days || []).forEach((x) => { if (Number.isInteger(x.d) && x.d >= 1 && x.d <= last && Number.isFinite(x.amt) && x.amt > 0) byDay.set(x.d, { d: x.d, amt: Math.round(x.amt), name: INC_NAMES.includes(x.name) ? x.name : INC_NAMES[0] }); });
    const truck = [...new Set((data.truck || []).filter((d) => Number.isInteger(d) && d >= 1 && d <= last))].sort((a, b) => a - b);
    return { list: [...byDay.values()].sort((a, b) => a.d - b.d), truck, note: data.note || '' };
  }
  $('incShotBtn').addEventListener('click', (e) => {
    if (aiKey()) return; // キーがあればそのまま画像を選ぶ
    e.preventDefault();
    const v = (prompt('スクショの読み取りには Claude の APIキーが要ります（最初の1回だけ）。sk-ant- で始まるキーを貼り付けてください。このスマホの中にだけ保存されます。') || '').replace(/[\s\u200b-\u200d\ufeff]/g, '');
    if (!v) return;
    if (!/^sk-ant-[A-Za-z0-9_-]{80,}$/.test(v)) { alert('APIキーの形ではないようです。sk-ant- で始まる長いキーを、全部コピーして貼り付けてください。'); return; }
    try { localStorage.setItem(AI_KEY, v); } catch {}
    $('incShot').click();
  });
  $('incShot').addEventListener('change', async (ev) => {
    const files = [...ev.target.files].slice(0, 6);
    ev.target.value = '';
    if (!files.length) return;
    const msg = $('incShotMsg'), btn = $('incShotBtn');
    btn.classList.add('busy'); msg.textContent = '読み取り中…（30秒ほどかかることがあります）';
    try {
      const { list, truck, note } = await readIncShots(files);
      msg.textContent = note ? `メモ：${note}` : '';
      if (!list.length && !truck.length) { msg.textContent = '入金が見つかりませんでした。' + (note ? `（${note}）` : ''); return; }
      const mo = +planYm().slice(5);
      const lines = list.map((x) => `${mo}/${x.d}　${x.name}　${fmt(x.amt)}円`).join('\n');
      const tkTxt = truck.length ? `\n\nトラックの日：${truck.join('・')}日（${truck.length}日）\n→ ガス車 立替の日数にします` : '';
      if (!confirm(`読み取った入金です：\n\n${lines || '（なし）'}\n\n合計 ${fmt(list.reduce((a, x) => a + x.amt, 0))}円${tkTxt}\n\nこれで今月の分を入れ直しますか？`)) return;
      const pm = planMonth();
      if (list.length) { pm.days = list; delete pm.incTotal; }
      if (truck.length) pm.truck = truck;
      persist(); render();
    } catch (e) { msg.textContent = await aiExplain(e); }
    finally { btn.classList.remove('busy'); }
  });
  // 日ごとの入金がないときは、合計を手で入れる（空にすると家計簿の「未」の収入の合計に戻る）
  $('incManual').addEventListener('click', () => {
    const m = planMonth(), c = planCalc();
    const v = prompt('今月の収入見込（空にすると家計簿の「未」の収入の合計）', m.incTotal != null ? String(m.incTotal) : c.incAuto ? String(c.incAuto) : '');
    if (v === null) return;
    if (!v.trim()) delete m.incTotal;
    else { const n = toNum(v); if (!Number.isFinite(n)) { toast('数字で入れてください'); return; } m.incTotal = n; }
    persist(); render();
  });
  const planAdd = (nameEl, amtEl, walletEl, list) => {
    const name = nameEl.value.trim(), amt = toNum(amtEl.value);
    if (!name || !Number.isFinite(amt)) { toast('項目と金額を入れてください'); return; }
    db.plan.seq = (db.plan.seq || 0) + 1;
    list.push({ id: db.plan.seq, name, amt, ...(walletEl ? { wallet: walletEl.value } : {}) });
    nameEl.value = ''; amtEl.value = ''; persist(); render();
  };
  $('planAddX').addEventListener('click', () => planAdd($('planXName'), $('planXAmt'), $('planXWallet'), planMonth().extra));
  // 毎月の支払い（基本）の編集
  $('planItems').addEventListener('change', (e) => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    const it = db.plan.items.find((x) => x.id === Number(li.dataset.id)); if (!it) return;
    it.when = li.querySelector('.pw').value.trim();
    it.name = li.querySelector('.pn').value.trim();
    it.wallet = li.querySelector('.pwl').value;
    // 金額を空にすると「未定」（その月の金額は決まったら予算の表で入れる）
    const v = li.querySelector('.pa').value.trim(), n = toNum(v);
    if (!v) it.amt = null; else if (Number.isFinite(n)) it.amt = n;
    persist(); render();
  });
  $('planItems').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]'); if (!li || !e.target.closest('.pDel')) return;
    const it = db.plan.items.find((x) => x.id === Number(li.dataset.id));
    if (it && confirm(`「${it.name}」を毎月の支払いから消しますか？`)) { db.plan.items = db.plan.items.filter((x) => x !== it); persist(); render(); }
  });
  $('planAddItem').addEventListener('click', () => {
    planMonth(); db.plan.seq = (db.plan.seq || 0) + 1;
    db.plan.items.push({ id: db.plan.seq, when: '', name: '', wallet: 'bank', amt: 0 });
    persist(); render();
    const li = $('planItems').lastElementChild; if (li) li.querySelector('.pn').focus();
  });

  // ---------- 申告タブ ----------
  document.querySelector('.yprev').addEventListener('click', () => { year--; render(); });
  document.querySelector('.ynext').addEventListener('click', () => { year++; render(); });
  $('keihiList').addEventListener('click', rowTap);
  $('payRows').addEventListener('click', rowTap);
  $('payExtra').addEventListener('click', rowTap);
  // 報酬の月ごと：金額をタップすると、その入金の日付と金額を下に出す。月の名前をタップするとその月の一覧へ
  $('salaryTable').addEventListener('click', (e) => {
    const td = e.target.closest('td.tap');
    if (td && salCtx) {
      const c = salCtx.cols[Number(td.dataset.c)];
      const all = !!td.dataset.all, tr = td.closest('tr[data-m]'), m = tr ? Number(tr.dataset.m) : 0;
      const list = salCtx.rows.filter((r) => salCtx.col(r.item) === c && (all || +r.date.slice(5, 7) === m));
      const box = $('salaryDetail');
      box.innerHTML = `<h3>${all ? `${year}年` : `${m}月`}の「${esc(c)}」</h3><table class="klist"><tbody>${list.map((r) =>
        `<tr data-id="${r.id}"><td class="${dayClass(r.date)}">${+r.date.slice(5, 7)}/${+r.date.slice(8)}</td><td>${esc(r.item)}</td><td>${wl(r.wallet)}</td><td>${fmt(r.amount)}</td></tr>`).join('')}</tbody></table>`;
      box.hidden = false;
      box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    const tr = e.target.closest('tr[data-m]'); if (!tr) return;
    ym = { y: year, m: Number(tr.dataset.m) }; show('list');
  });
  $('salaryDetail').addEventListener('click', rowTap);
  $('yRows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-m]'); if (!tr) return;
    ym = { y: year, m: Number(tr.dataset.m) }; show('list');
  });
  // まとめて経費にする：項目を選んで、その項目の支出（この年だけ／全部の年）に経費のマークを付ける・外す
  let bulkScope = 'year', bulkSel = '';
  const bulkTargets = () => db.entries.filter((e) => e.kind === 'out' && e.item === bulkSel && (bulkScope === 'all' || e.date.startsWith(year + '-')));
  // ---------- 請求書アプリの請求額と、報酬の入金を照らし合わせる ----------
  // 同じサイト（github.io）の請求書アプリのデータ（seikyu.v1）を読むだけ。書き換えない
  function invoices() {
    let sk; try { sk = JSON.parse(localStorage.getItem('seikyu.v1')); } catch { return []; }
    if (!sk || !sk.m) return [];
    const num = (v) => { const n = Number(String(v ?? '').replace(/[^\d-]/g, '')); return Number.isFinite(n) ? n : 0; };
    return Object.keys(sk.m).sort().map((ym) => {
      const mo = sk.m[ym] || {};
      let total = 0;
      Object.values(mo.days || {}).forEach((v) => { total += typeof v === 'object' && v ? num(v.p) : num(v); });
      (mo.extras || []).forEach((e) => { total += num(e.qty) * num(e.price); });
      return { ym, total, done: !!mo.sent };
    }).filter((x) => x.total > 0);
  }
  const mIdx = (ymd) => +ymd.slice(0, 4) * 12 + +ymd.slice(5, 7) - 1;
  function matchPay(inv, sal) {
    const used = new Set(), res = new Map();
    const pick = (iv, ok) => {
      const base = mIdx(iv.ym + '-01');
      let best = null, bs = 1e9;
      sal.forEach((r) => {
        if (used.has(r.id)) return;
        const off = mIdx(r.date) - base;
        if (off < 0 || off > 3 || !ok(r.amount - iv.total)) return;
        const sc = Math.abs(off - 1) * 1e6 + Math.abs(r.amount - iv.total);
        if (sc < bs) { bs = sc; best = r; }
      });
      if (best) { used.add(best.id); res.set(iv.ym, best); }
    };
    inv.forEach((iv) => pick(iv, (d) => d === 0)); // 同じ金額
    inv.forEach((iv) => { if (!res.has(iv.ym)) pick(iv, (d) => d < 0 && d >= -1100); }); // 振込手数料が引かれた
    return { res, used };
  }
  function renderPay(rows) {
    const all = invoices();
    $('payCard').hidden = !all.length;
    if (!all.length) return;
    const sal = rows.filter(isSalary);
    const { res, used } = matchPay(all, sal);
    const inv = all.filter((iv) => iv.ym.startsWith(year + '-'));
    $('payRows').innerHTML = inv.map((iv) => {
      const m = +iv.ym.slice(5), r = res.get(iv.ym);
      let st = '<span class="pNg">見つからない</span>';
      if (r) {
        const off = mIdx(r.date) - mIdx(iv.ym + '-01'), diff = r.amount - iv.total;
        const when = off === 1 ? '翌月' : off === 0 ? '同じ月' : `${off}か月後`;
        st = `<span class="${off === 1 && !diff ? 'pOk' : 'pWarn'}">${off === 1 ? '✓ ' : ''}${when}${diff ? ` 差${fmt(diff)}` : ''}</span>`;
      }
      return `<tr${r ? ` data-id="${r.id}"` : ''}><td>${m}月</td><td>${fmt(iv.total)}</td><td>${r ? `${+r.date.slice(5, 7)}/${+r.date.slice(8)}` : '–'}</td><td>${st}</td></tr>`;
    }).join('') || '<tr><td colspan="4" class="sub">この年の請求書はありません</td></tr>';
    const extra = sal.filter((r) => r.date.startsWith(year + '-') && !used.has(r.id));
    $('payExtra').innerHTML = extra.length
      ? `<p class="sub">請求書と合わなかった報酬</p><table class="klist"><tbody>${extra.map((r) => `<tr data-id="${r.id}"><td>${+r.date.slice(5, 7)}/${+r.date.slice(8)}</td><td>${esc(r.item)}</td><td></td><td>${fmt(r.amount)}</td></tr>`).join('')}</tbody></table>` : '';
  }

  function renderBulk() {
    const count = new Map();
    db.entries.forEach((e) => {
      if (e.kind !== 'out' || !e.item || (bulkScope === 'year' && !e.date.startsWith(year + '-'))) return;
      const c = count.get(e.item) || [0, 0]; c[0]++; if (e.keihi) c[1]++; count.set(e.item, c);
    });
    const list = [...count].sort((a, b) => b[1][0] - a[1][0]);
    if (!list.some(([k]) => k === bulkSel)) bulkSel = list.length ? list[0][0] : '';
    $('bulkItem').innerHTML = list.length
      ? list.map(([k, [n, kk]]) => `<option value="${esc(k)}"${k === bulkSel ? ' selected' : ''}>${esc(k)}（${n}件${kk ? `・経費${kk}件` : ''}）</option>`).join('')
      : '<option value="">支出の記録がありません</option>';
    document.querySelectorAll('#bulkScope button').forEach((b) => b.classList.toggle('on', b.dataset.s === bulkScope));
    const t = bulkTargets(), on = t.filter((e) => e.keihi).length;
    $('bulkInfo').textContent = bulkSel ? `「${bulkSel}」${bulkScope === 'year' ? `（${year}年）` : '（全部の年）'}：${t.length}件、そのうち経費 ${on}件、合計 ${fmt(t.reduce((s, e) => s + e.amount, 0))}円` : '';
    $('bulkOn').disabled = $('bulkOff').disabled = !t.length;
  }
  $('bulkItem').addEventListener('change', () => { bulkSel = $('bulkItem').value; renderBulk(); });
  $('bulkScope').addEventListener('click', (e) => { const b = e.target.closest('button[data-s]'); if (b) { bulkScope = b.dataset.s; renderBulk(); } });
  const bulkSet = (v) => {
    const t = bulkTargets(); if (!t.length) return;
    const where = bulkScope === 'year' ? `${year}年の` : '全部の年の';
    if (!confirm(`${where}「${bulkSel}」${t.length}件を${v ? '経費にします' : '経費から外します'}。よろしいですか？`)) return;
    t.forEach((e) => { if (v) e.keihi = true; else delete e.keihi; });
    persist(); render(); toast(v ? `${t.length}件を経費にしました` : `${t.length}件を経費から外しました`);
  };
  $('bulkOn').addEventListener('click', () => bulkSet(true));
  $('bulkOff').addEventListener('click', () => bulkSet(false));

  $('keihiCsv').addEventListener('click', async () => {
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const lines = [['日付', '勘定科目', '項目', '口座/現金', '支払った金額', '経費の割合', '経費の金額'].join(',')];
    let tot = 0;
    ledger().filter((r) => !r.pend && r.kind === 'out' && r.keihi && r.date.startsWith(year + '-')).forEach((r) => {
      tot += kAmt(r);
      lines.push([r.date, q(lbl(r)), q(r.item), wl(r.wallet), r.amount, `${r.ratio ?? 100}%`, kAmt(r)].join(','));
    });
    lines.push(['合計', '', '', '', '', '', tot].join(','));
    shareCsv(lines, `経費_${year}年.csv`);
  });

  // ---------- 書き出し・引っ越し ----------
  $('exportCsv').addEventListener('click', async () => {
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const lines = [['日付', '種類', '口座/現金', '項目', '勘定科目', '金額', '手数料', '経費', '口座', '現金', '合計'].join(',')];
    ledger().forEach((r) => lines.push([
      r.date, KIND_LABEL[r.kind], r.kind === 'atm' || r.kind === 'dep' ? '' : wl(r.wallet),
      q(r.item), q(r.cat || ''), r.amount, r.fee || '', r.keihi ? '経費' : '', r.bank, r.cash, r.bank + r.cash].join(',')));
    shareCsv(lines, `家計簿_${today()}.csv`);
  });
  $('copyData').addEventListener('click', async () => {
    const text = JSON.stringify(db);
    try { await navigator.clipboard.writeText(text); toast('コピーしました'); }
    catch { prompt('このデータをコピーしてください', text); }
  });
  $('importData').addEventListener('click', () => {
    const text = prompt('コピーしたデータを貼り付けてください（今の記録は置き換わります）');
    if (!text) return;
    try {
      const d = JSON.parse(text);
      if (!Array.isArray(d.entries)) throw 0;
      db = load(text); persist(); render(); toast('取り込みました');
    } catch { alert('データの形が正しくありません'); }
  });

  // ---------- カードの明細をまとめて追加（1行に「日付 内容 金額 [経費]」） ----------
  let cdNew = [];
  function parseCard(text) {
    const ok = [], bad = [];
    const half = (s) => s.replace(/[０-９／]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
    text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line) => {
      const m = line.match(/^([0-9０-９]{4}[\/／-][0-9０-９]{1,2}[\/／-][0-9０-９]{1,2})\s+(.+?)\s+[¥￥]?([-−]?[0-9０-９,，]+)円?(\s+経費)?$/);
      if (!m) { bad.push(line); return; }
      const [y, mo, d] = half(m[1]).split(/[\/-]/).map(Number);
      const dt = new Date(y, mo - 1, d), amount = toNum(m[3]);
      if (dt.getMonth() !== mo - 1 || dt.getDate() !== d || !amount) { bad.push(line); return; }
      const cm = m[2].match(/^(.+?)[:：](.+)$/);
      ok.push({ date: ymd(dt), item: cm ? cm[2].trim() : m[2], ...(cm ? { cat: cm[1].trim() } : {}), amount, kind: 'out', wallet: 'card', ...(m[4] ? { keihi: true } : {}) });
    });
    return { ok, bad };
  }
  $('cdText').addEventListener('input', () => { $('cdPreview').hidden = true; cdNew = []; });
  $('cdCheck').addEventListener('click', () => {
    const { ok, bad } = parseCard($('cdText').value);
    if (!ok.length && !bad.length) { toast('貼り付けてください'); return; }
    // 同じ日・同じ金額のカード払いがもうあれば、その件数ぶんは追加しない
    const have = new Map(), key = (e) => `${e.date}/${e.amount}`;
    db.entries.filter((e) => e.kind === 'out' && e.wallet === 'card').forEach((e) => have.set(key(e), (have.get(key(e)) || 0) + 1));
    cdNew = [];
    $('cdRows').innerHTML = ok.map((e) => {
      const dup = have.get(key(e)) > 0;
      if (dup) have.set(key(e), have.get(key(e)) - 1); else cdNew.push(e);
      return `<tr${dup ? '' : ` data-n="${cdNew.length - 1}"`}><td>${+e.date.slice(5, 7)}/${+e.date.slice(8)}</td><td>${e.cat ? `${esc(e.cat)}<span class="tag">${esc(e.item)}</span>` : esc(e.item)}</td><td>${dup ? '済' : e.keihi ? '経費' : ''}</td><td>${fmt(e.amount)}</td></tr>`;
    }).join('');
    $('cdInfo').textContent = `追加するのは ${cdNew.length}件、合計 ${fmt(cdNew.reduce((a, e) => a + e.amount, 0))}円`
      + (ok.length > cdNew.length ? `。「済」の${ok.length - cdNew.length}件はもう記録があるので追加しません` : '')
      + (bad.length ? `。読めなかった行：${bad.join(' ／ ')}` : '');
    $('cdAdd').disabled = !cdNew.length;
    $('cdPreview').hidden = false;
  });
  // 確認の表の行を押すと「経費」を付ける・外す
  $('cdRows').addEventListener('click', (ev) => {
    const tr = ev.target.closest('tr[data-n]'); if (!tr) return;
    const e = cdNew[Number(tr.dataset.n)]; if (!e) return;
    if (e.keihi) delete e.keihi; else e.keihi = true;
    tr.cells[2].textContent = e.keihi ? '経費' : '';
  });
  $('cdAdd').addEventListener('click', () => {
    if (!cdNew.length) return;
    const n = cdNew.length;
    cdNew.forEach((e) => db.entries.push({ id: ++db.seq, ...e }));
    cdNew = []; $('cdText').value = ''; $('cdPreview').hidden = true;
    persist(); render(); toast(`${n}件を追加しました`);
  });

  // ---------- Excelの取り込み ----------
  // 表（行の配列）から記録を作る。種類・口座/現金は、前の行からの口座・現金の増え方で決める
  //   口座−X・現金＋X → 引き出し、口座＋X・現金−X → 預け入れ、片方だけ減る → 支出、増える → 収入
  //   （金額欄がマイナスで残高が増えていれば、返金としてマイナスの支出にする）
  const cellText = (v) => (v == null ? '' : String(v).trim());
  const cellNum = (v) => {
    if (typeof v === 'number') return Math.round(v);
    const s = cellText(v).replace(/^[-−ー－‐]$/, '');
    if (!s) return NaN;
    const t = s.replace(/[▲△]/, '-').replace(/[.．]\d*$/, '');
    return toNum(t);
  };
  // 日付のセル → {y?, m, d}。Excelの日付（シリアル値）、2024/12/3、12/3、12月3日
  function cellDate(v) {
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
    }
    const s = cellText(v).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
    let m = s.match(/^(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/);
    if (m) return { y: +m[1], m: +m[2], d: +m[3] };
    m = s.match(/^(\d{1,2})[\/月](\d{1,2})日?$/);
    if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) return { m: +m[1], d: +m[2] };
    return null;
  }

  function parseTable(table, lastYear) {
    // 見出しの行（「口座」「現金」がある行）から列を決める。なければ A〜F（5列なら B〜F）
    let col = null, from = 0;
    for (let i = 0; i < Math.min(table.length, 50); i++) {
      const r = table[i].map(cellText);
      const b = r.indexOf('口座'), c = r.indexOf('現金') >= 0 ? r.indexOf('現金') : r.indexOf('手持');
      if (b >= 0 && c >= 0) {
        const item = r.indexOf('項目'), amt = r.indexOf('金額');
        col = { item, amt, bank: b, cash: c, date: item > 0 ? item - 1 : -1 };
        if (r.indexOf('日付') >= 0) col.date = r.indexOf('日付');
        from = i + 1; break;
      }
    }
    if (!col) {
      const w = Math.max(0, ...table.map((r) => r.length));
      col = w >= 6 ? { date: 0, item: 1, amt: 2, bank: 3, cash: 4 } : { date: -1, item: 0, amt: 1, bank: 2, cash: 3 };
    }

    // 1回目：行ごとの日付（空欄は上の行と同じ日）と残高
    const rows = [];
    let curDate = null;
    for (let i = from; i < table.length; i++) {
      const r = table[i];
      if (col.date >= 0) { const dt = cellDate(r[col.date]); if (dt) curDate = dt; }
      const bank = cellNum(r[col.bank]), cash = cellNum(r[col.cash]);
      if (!Number.isFinite(bank) || !Number.isFinite(cash)) continue;
      rows.push({ date: curDate, item: norm(cellText(r[col.item])), amt: cellNum(r[col.amt]), bank, cash });
    }
    if (rows.length < 2) return null;

    // 年のない日付は、最後の行を lastYear として下からさかのぼって決める（月が増えたら前の年）
    const dates = [...new Set(rows.map((r) => r.date).filter(Boolean))];
    let year = lastYear, nextM = null;
    for (let i = dates.length - 1; i >= 0; i--) {
      const dt = dates[i];
      if (dt.y) year = dt.y;
      else { if (nextM != null && dt.m > nextM) year--; dt.y = year; }
      nextM = dt.m;
    }
    const firstDate = dates[0];
    if (!firstDate) return null;
    const iso = (dt) => `${dt.y}-${pad(dt.m)}-${pad(dt.d)}`;

    // 2回目：残高の差から記録を作る
    const entries = [];
    const add = (r, kind, wallet, amount, fee) => entries.push({
      date: iso(r.date || firstDate), item: r.item, amount, kind, wallet, ...(fee ? { fee } : {}),
    });
    const single = (r, wallet, d) => {
      if (d < 0) add(r, 'out', wallet, -d);
      else if (r.amt === -d) add(r, 'out', wallet, -d); // 返金（金額がマイナス）
      else add(r, 'in', wallet, d);
    };
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i], p = rows[i - 1];
      const dB = r.bank - p.bank, dC = r.cash - p.cash;
      // 口座も現金も動かない行（PayPayで払った食費など）は「PayPay払い」として残高を動かさずに入れる
      if (!dB && !dC) { if (Number.isFinite(r.amt) && r.amt && r.item) add(r, 'out', 'pay', r.amt); continue; }
      // 口座の減りが現金の増えより少しだけ多い（1,100円まで）→ 手数料つきの引出。預入も同じ
      if (dB < 0 && dC > 0 && -dB - dC >= 0 && -dB - dC <= 1100) add(r, 'atm', 'bank', dC, -dB - dC);
      else if (dC < 0 && dB > 0 && -dC - dB >= 0 && -dC - dB <= 1100) add(r, 'dep', 'bank', -dC, -dC - dB);
      else { if (dB) single(r, 'bank', dB); if (dC) single(r, 'cash', dC); }
    }
    const last = rows[rows.length - 1];
    return {
      entries, start: { bank: rows[0].bank, cash: rows[0].cash },
      end: { bank: last.bank, cash: last.cash },
      from: entries.length ? entries[0].date : iso(firstDate),
      to: entries.length ? entries[entries.length - 1].date : iso(firstDate),
      rows: rows.length, col,
    };
  }

  let pending = null;
  function showPreview(res) {
    const el = $('xlPreview');
    if (!res || !res.entries.length) {
      pending = null; el.hidden = false;
      el.innerHTML = '<div class="preview"><p class="warn">記録を読み取れませんでした。「口座」「現金」の見出しがある表か、A〜F列（日付・項目・金額・口座・現金・合計）か確かめてください。</p></div>';
      return;
    }
    pending = res;
    const appOwn = db.entries.filter((e) => e.src !== 'excel');
    const overlap = appOwn.filter((e) => e.date <= res.to).length;
    const hadExcel = db.entries.some((e) => e.src === 'excel');
    const warn = [];
    if (db.start && appOwn.length && (db.start.bank !== res.end.bank || db.start.cash !== res.end.cash) && !hadExcel) {
      warn.push(`Excelの最後の残高（口座 ${fmt(res.end.bank)}・現金 ${fmt(res.end.cash)}）と、アプリのはじめの残高（口座 ${fmt(db.start.bank)}・現金 ${fmt(db.start.cash)}）が違います。取り込むと、アプリで記録した分はExcelの最後の残高から続けて計算されます。`);
    }
    if (overlap) warn.push(`アプリで記録した ${overlap}件 が、Excelの最後の日（${res.to}）以前の日付です。同じ記録が二重になっていたら、一覧から消してください。`);
    if (hadExcel) warn.push('前に取り込んだExcelの記録は、今回の内容に置き換わります（アプリで記録した分はそのまま）。');
    const kinds = { out: 0, in: 0, atm: 0, dep: 0 };
    res.entries.forEach((e) => kinds[e.kind]++);
    const payN = res.entries.filter((e) => e.wallet === 'pay').length;
    const payHave = db.entries.filter((e) => e.src === 'excelpay').length;
    const sample = res.entries.slice(-6).map((e) => `<tr><td>${e.date.slice(5).replace('-', '/')}</td><td>${esc(e.item)}</td><td>${KIND_LABEL[e.kind]}${e.kind === 'out' || e.kind === 'in' ? (e.wallet === 'cash' ? '・現金' : '・口座') : ''}</td><td>${fmt(e.amount)}</td></tr>`).join('');
    el.hidden = false;
    el.innerHTML = `<div class="preview">
      <dl>
        <dt>記録</dt><dd>${fmt(res.entries.length)}件</dd>
        <dt>期間</dt><dd>${res.from} 〜 ${res.to}</dd>
        <dt>内訳</dt><dd>支出 ${fmt(kinds.out)}（うちPayPay払い ${fmt(payN)}）・収入 ${fmt(kinds.in)}・引出 ${fmt(kinds.atm)}・預入 ${fmt(kinds.dep)}</dd>
        <dt>最初の残高</dt><dd>口座 ${fmt(res.start.bank)}・現金 ${fmt(res.start.cash)}</dd>
        <dt>最後の残高</dt><dd>口座 ${fmt(res.end.bank)}・現金 ${fmt(res.end.cash)}</dd>
      </dl>
      <p class="sub">最後の6件（年がずれていたら「最後の行の年」を直して読み込み直してください）</p>
      <table class="samples">${sample}</table>
      ${warn.map((w) => `<p class="warn">${w}</p>`).join('')}
      ${hadExcel && payN ? `<p class="sub">口座も現金も動いていない行（PayPayで払った食費など）が ${fmt(payN)}件あります。今の記録はそのままで、この分だけ「PayPay払い」として足せます（残高は変わりません）。${payHave ? `前に足した ${fmt(payHave)}件は入れかえます。` : ''}</p>
      <button id="xlPayOnly" class="primary" type="button">PayPay払いの ${fmt(payN)}件だけ足す</button>` : ''}
      <button id="xlApply" class="${hadExcel && payN ? '' : 'primary'}" type="button">この内容で取り込む${hadExcel ? '（全部入れかえ）' : ''}</button>
      <button id="xlCancel" type="button">やめる</button>
    </div>`;
    $('xlApply').addEventListener('click', applyImport);
    if ($('xlPayOnly')) $('xlPayOnly').addEventListener('click', addPayOnly);
    $('xlCancel').addEventListener('click', () => { pending = null; el.hidden = true; });
  }

  // 前に取り込んだ記録はそのままで、PayPay払いの行だけ足す（同じ日のいちばん前に並ぶ）
  function addPayOnly() {
    if (!pending) return;
    const pay = pending.entries.filter((e) => e.wallet === 'pay');
    db.entries = db.entries.filter((e) => e.src !== 'excelpay')
      .concat(pay.map((e, i) => ({ ...e, id: -1e6 + i, src: 'excelpay' })));
    persist();
    pending = null; $('xlPreview').hidden = true; $('xlPaste').value = '';
    toast(`PayPay払いを ${fmt(pay.length)}件 足しました`);
    show('list');
  }
  function applyImport() {
    if (!pending) return;
    const res = pending;
    // Excelの分は id をマイナスにして、同じ日ならアプリで入れた分より前に並ぶようにする
    const n = res.entries.length;
    // 取り込み直しても、前に付けた経費のマークは（日付・項目・金額が同じ記録に）引き継ぐ
    const keyOf = (e) => [e.date, e.item, e.amount, e.kind].join('|');
    const wasKeihi = new Set(db.entries.filter((e) => e.src === 'excel' && e.keihi).map(keyOf));
    const imported = res.entries.map((e, i) => ({ id: i - n, ...e, src: 'excel', ...(wasKeihi.has(keyOf(e)) ? { keihi: true } : {}) }));
    db.entries = imported.concat(db.entries.filter((e) => e.src !== 'excel' && e.src !== 'excelpay'));
    db.start = { ...res.start };
    const [y, m] = res.to.split('-').map(Number);
    ym = { y, m };
    persist();
    pending = null; $('xlPreview').hidden = true; $('xlPaste').value = '';
    toast(`${fmt(n)}件 取り込みました`);
    show('list');
  }

  const xlYear = () => {
    const y = toNum($('xlYear').value);
    return Number.isFinite(y) && y > 1990 && y < 2200 ? y : new Date().getFullYear();
  };
  $('xlYear').value = new Date().getFullYear();
  let lastTable = null;
  $('xlYear').addEventListener('change', () => { if (lastTable) showPreview(parseTable(lastTable, xlYear())); });

  // SheetJS は取り込むときだけ読み込む
  const loadXLSX = () => window.XLSX ? Promise.resolve(window.XLSX) : new Promise((ok, ng) => {
    const s = document.createElement('script');
    s.src = '../vendor/xlsx-0.18.5.mini.min.js';
    s.onload = () => ok(window.XLSX); s.onerror = () => ng(new Error('load'));
    document.head.appendChild(s);
  });
  $('xlFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    toast('読み込み中…');
    try {
      const XLSX = await loadXLSX();
      const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: 'array', raw: false, cellDates: false });
      // 「口座」「現金」の見出しがあるシートを使う（なければ最初のシート）
      let best = null;
      for (const name of wb.SheetNames) {
        const t = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: false });
        const hasHead = t.slice(0, 50).some((r) => r.map(cellText).includes('口座') && (r.map(cellText).includes('現金') || r.map(cellText).includes('手持')));
        if (!best || (hasHead && !best.hasHead)) best = { t, hasHead };
        if (hasHead) break;
      }
      lastTable = best ? best.t : [];
      showPreview(parseTable(lastTable, xlYear()));
    } catch (err) {
      alert('ファイルを読み込めませんでした');
    }
  });
  $('xlPasteGo').addEventListener('click', () => {
    const text = $('xlPaste').value;
    if (!text.trim()) { toast('貼り付けてください'); return; }
    const sep = text.includes('\t') ? '\t' : ',';
    lastTable = text.replace(/\r/g, '').split('\n').map((l) => l.split(sep));
    showPreview(parseTable(lastTable, xlYear()));
  });

  // ---------- トースト ----------
  let tt;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 1600);
  }

  // 今までの記録も1回だけ：同じ日・同じ項目・同じ口座／現金（経費かどうかも同じ）を、いちばん後の行にまとめる（カードは別の支払いなのでそのまま）
  if (!db.mergeDone1) {
    const sorted = db.entries.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    const last = new Map(), drop = new Set();
    sorted.forEach((e) => {
      if ((e.kind !== 'out' && e.kind !== 'in') || !e.item || e.wallet === 'card') return;
      const k = [e.date, e.kind, e.wallet, e.item, !!e.keihi].join('|');
      if (last.has(k)) drop.add(last.get(k));
      last.set(k, e);
    });
    if (drop.size) {
      sorted.forEach((e) => {
        if (!drop.has(e)) return;
        const k = [e.date, e.kind, e.wallet, e.item, !!e.keihi].join('|'), keep = last.get(k);
        keep.amount += e.amount;
        if (!keep.cat && e.cat) keep.cat = e.cat;
      });
      db.entries = db.entries.filter((e) => !drop.has(e));
    }
    db.mergeDone1 = true; persist();
    if (drop.size) setTimeout(() => toast(`同じ日の同じ項目 ${drop.size}件を、後の行にまとめました`), 300);
  }
  // 「要記載」を始める前の月の分は、もう書いてあるものとして「記載済」にしておく（1回だけ）
  if (!db.logInit) {
    const m0 = today().slice(0, 7);
    db.entries.forEach((e) => { if (needLog(e) && e.date.slice(0, 7) < m0) e.logged = true; });
    db.logInit = true; persist();
  }
  // 今日までに付けた分は全部「記載済」にする（1回だけ）
  if (!db.logInit2) {
    db.entries.forEach((e) => { if (needLog(e) && e.date <= '2026-12-11') e.logged = true; });
    db.logInit2 = true; persist();
  }
  // 項目が「駐車場」「駐車場代」の支出は、全部 経費（旅費交通費）にする（1回だけ）
  if (!db.parkKeihi1) {
    let n = 0;
    db.entries.forEach((e) => {
      if (e.kind !== 'out' || !['駐車場', '駐車場代'].includes((e.item || '').trim())) return;
      if (!e.keihi || e.cat !== '旅費交通費') n++;
      e.keihi = true; e.cat = '旅費交通費';
    });
    db.parkKeihi1 = true; persist();
    if (n) setTimeout(() => toast(`駐車場 ${n}件を経費（旅費交通費）にしました`), 600);
  }
  show('list');

  // 公開中の最新版と違えば、自動で読み込み直す（Safariが古いページを覚えていることがあるため）
  (async () => {
    try {
      const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' });
      const v = (await r.text()).trim();
      if (r.ok && v && v !== APP_VERSION && !sessionStorage.getItem('kakeibo.reloaded.' + v)) {
        sessionStorage.setItem('kakeibo.reloaded.' + v, '1');
        location.replace(location.pathname + '?v=' + Date.now());
      }
    } catch {}
  })();
  $('appVersion').textContent = APP_VERSION;
  // 設定の「最新版に更新する」：公開中のバージョンを確かめて、古いページを捨てて読み込み直す
  $('updateBtn').addEventListener('click', async () => {
    const info = $('updateInfo'), btn = $('updateBtn');
    btn.disabled = true; info.textContent = '確認しています…';
    let v = '';
    try { const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }); if (r.ok) v = (await r.text()).trim(); } catch {}
    if (v && v === APP_VERSION) { info.textContent = `最新版です（${APP_VERSION}）。記録は消えません。`; btn.disabled = false; return; }
    info.textContent = v ? `新しいバージョン（${v}）に更新します…` : '読み込み直します…';
    try { if (window.caches) for (const k of await caches.keys()) await caches.delete(k); } catch {}
    location.replace(location.pathname + '?v=' + Date.now());
  });
})();
