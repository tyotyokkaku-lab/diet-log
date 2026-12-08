// 家計簿：口座・手持・合計がスプレッドシートと同じように自動で計算される
(() => {
  const APP_VERSION = '2026-12-08d';
  const KEY = 'kakeibo.v1';
  const $ = (id) => document.getElementById(id);

  // ---------- データ ----------
  // entries: { id, date:'YYYY-MM-DD', item, amount, kind:'out'|'in'|'atm'|'dep', wallet:'bank'|'cash' }
  //   out=支出 in=収入 atm=口座→手持 dep=手持→口座。並びは日付、同じ日は入れた順
  const blank = () => ({ start: null, entries: [], seq: 0 });
  let db;
  try { db = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch { db = blank(); }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };

  // 全角数字・カンマ・全角マイナスも受け付ける
  const toNum = (s) => {
    const t = String(s ?? '')
      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/[−ー－‐]/g, '-')
      .replace(/[,，\s円¥￥]/g, '');
    if (!/^-?\d+$/.test(t)) return NaN;
    return Number(t);
  };
  const fmt = (n) => n.toLocaleString('ja-JP');
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => ymd(new Date());
  const KIND_LABEL = { out: '支出', in: '収入', atm: 'ATM', dep: '預入' };

  // 口座・手持の増減
  const delta = (e) => {
    const a = e.amount;
    if (e.kind === 'atm') return [-a, a];
    if (e.kind === 'dep') return [a, -a];
    const s = e.kind === 'in' ? a : -a;
    return e.wallet === 'cash' ? [0, s] : [s, 0];
  };

  // 並べて、1行ごとの残高をつける
  function ledger() {
    const list = db.entries.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    let bank = db.start?.bank || 0, cash = db.start?.cash || 0;
    return list.map((e) => {
      const [db1, dc] = delta(e);
      bank += db1; cash += dc;
      return { ...e, bank, cash };
    });
  }

  // ---------- 表示の切り替え ----------
  let view = 'list';
  const now = new Date();
  let ym = { y: now.getFullYear(), m: now.getMonth() + 1 };
  const ymKey = () => `${ym.y}-${pad(ym.m)}`;
  const moveMonth = (d) => {
    let m = ym.m + d, y = ym.y;
    if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
    ym = { y, m }; render();
  };
  document.querySelectorAll('.month .prev').forEach((b) => b.addEventListener('click', () => moveMonth(-1)));
  document.querySelectorAll('.month .next').forEach((b) => b.addEventListener('click', () => moveMonth(1)));
  // 「今月」ボタン（今月以外を見ているときだけ出る）
  document.querySelectorAll('.thisMonth').forEach((b) => b.addEventListener('click', () => {
    const t = new Date(); ym = { y: t.getFullYear(), m: t.getMonth() + 1 }; render();
  }));
  // 月の表示をタップ → 年と月をスクロールで選ぶ
  document.querySelectorAll('.monthInput').forEach((el) => {
    el.addEventListener('click', () => { try { el.showPicker && el.showPicker(); } catch {} });
    el.addEventListener('change', () => {
      const m = el.value.match(/^(\d{4})-(\d{2})$/);
      if (m) { ym = { y: +m[1], m: +m[2] }; render(); }
    });
  });

  // 左右スワイプで月を移動（左へ＝次の月）
  let sx = null, sy = 0;
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || !$('editor').hidden || view === 'set') { sx = null; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (sx === null) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) moveMonth(dx < 0 ? 1 : -1);
  });

  const tabs = document.querySelectorAll('.tabbar button');
  function show(v) {
    view = v;
    document.querySelectorAll('main.view').forEach((el) => { el.hidden = el.id !== 'view-' + v; });
    tabs.forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    $('addBtn').hidden = v === 'set';
    window.scrollTo(0, 0);
    render();
  }
  tabs.forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

  const setNum = (el, n) => { el.textContent = fmt(n); el.classList.toggle('neg', n < 0); };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- 描画 ----------
  function render() {
    const rows = ledger();
    const last = rows[rows.length - 1];
    const bank = last ? last.bank : db.start?.bank || 0;
    const cash = last ? last.cash : db.start?.cash || 0;
    setNum($('balBank'), bank); setNum($('balCash'), cash); setNum($('balTotal'), bank + cash);
    document.querySelectorAll('.monthLabel').forEach((h) => { h.textContent = `${ym.y}年${ym.m}月`; });
    document.querySelectorAll('.monthInput').forEach((el) => { el.value = ymKey(); });
    const t = new Date();
    document.querySelectorAll('.thisMonth').forEach((b) => { b.hidden = ym.y === t.getFullYear() && ym.m === t.getMonth() + 1; });
    $('setup').hidden = !!db.start;

    const inMonth = rows.filter((r) => r.date.startsWith(ymKey()));
    let out = 0, inc = 0;
    inMonth.forEach((r) => { if (r.kind === 'out') out += r.amount; if (r.kind === 'in') inc += r.amount; });

    if (view === 'list') {
      $('monthSum').textContent = inMonth.length ? `支出 ${fmt(out)}円 ／ 収入 ${fmt(inc)}円` : '';
      $('empty').hidden = inMonth.length > 0;
      let prev = '';
      $('rows').innerHTML = inMonth.map((r) => {
        const first = r.date !== prev; prev = r.date;
        const [, , d] = r.date.split('-').map(Number);
        let amt, cls = '';
        if (r.kind === 'in') { amt = fmt(r.amount); cls = 'amtIn'; }
        else if (r.kind === 'out') { amt = fmt(r.amount); cls = r.amount < 0 ? 'amtIn' : ''; }
        else { amt = fmt(r.amount); cls = 'amtMove'; }
        const tag = r.kind === 'atm' ? '口座→手持' : r.kind === 'dep' ? '手持→口座' : r.wallet === 'cash' ? '手持' : '';
        const n = (v) => `<span class="${v < 0 ? 'neg' : ''} ${Math.abs(v) >= 1e6 ? 'sm' : ''}">${fmt(v)}</span>`;
        return `<tr data-id="${r.id}" class="${first ? 'dayStart' : ''}">
          <td>${first ? `${d}日` : ''}</td>
          <td>${esc(r.item || KIND_LABEL[r.kind])}${tag ? `<span class="tag">${tag}</span>` : ''}</td>
          <td class="${cls} ${Math.abs(r.amount) >= 1e6 ? 'sm' : ''}">${amt}</td><td>${n(r.bank)}</td><td>${n(r.cash)}</td><td>${n(r.bank + r.cash)}</td></tr>`;
      }).join('');
    }

    if (view === 'sum') {
      setNum($('sumOut'), out); setNum($('sumIn'), inc); setNum($('sumNet'), inc - out);
      const endRow = inMonth[inMonth.length - 1];
      $('sumEnd').textContent = endRow ? `この月の終わり：口座 ${fmt(endRow.bank)} ／ 手持 ${fmt(endRow.cash)} ／ 合計 ${fmt(endRow.bank + endRow.cash)}` : '';
      const group = (kind) => {
        const g = new Map();
        inMonth.filter((r) => r.kind === kind).forEach((r) => {
          const k = r.item || KIND_LABEL[kind]; g.set(k, (g.get(k) || 0) + r.amount);
        });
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
    }

    if (view === 'set') {
      $('startBank').value = db.start ? db.start.bank : '';
      $('startCash').value = db.start ? db.start.cash : '';
    }
  }

  // ---------- はじめの残高 ----------
  const saveStart = (b, c) => {
    const bank = toNum(b.value || '0'), cash = toNum(c.value || '0');
    if (!Number.isFinite(bank) || !Number.isFinite(cash)) { toast('金額を数字で入れてください'); return false; }
    db.start = { bank, cash }; persist(); render(); return true;
  };
  $('setupSave').addEventListener('click', () => { if (saveStart($('setupBank'), $('setupCash'))) toast('はじめました'); });
  $('startSave').addEventListener('click', () => { if (saveStart($('startBank'), $('startCash'))) toast('保存しました'); });

  // ---------- 入力シート ----------
  const ed = { id: null, kind: 'out', wallet: 'bank' };
  const KIND_HINT = {
    out: '', in: '',
    atm: '口座から手持にお金を移します（合計は変わりません）',
    dep: '手持から口座にお金を移します（合計は変わりません）',
  };
  function setKind(k) {
    ed.kind = k;
    $('kindSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.kind === k));
    const move = k === 'atm' || k === 'dep';
    $('walletSeg').hidden = move;
    $('walletSeg').querySelector('[data-wallet=bank]').textContent = k === 'in' ? '口座に' : '口座から';
    $('walletSeg').querySelector('[data-wallet=cash]').textContent = k === 'in' ? '手持に' : '手持から';
    $('kindHint').textContent = KIND_HINT[k];
    if (move && !$('fItem').value) $('fItem').value = k === 'atm' ? 'ATM' : '預け入れ';
    renderChips();
  }
  function setWallet(w) {
    ed.wallet = w;
    $('walletSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.wallet === w));
  }
  $('kindSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setKind(b.dataset.kind); });
  $('walletSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setWallet(b.dataset.wallet); });

  // よく使う項目（その種類で多い順）。押すと前回と同じ「口座／手持」になる
  function renderChips() {
    const count = new Map();
    db.entries.forEach((e) => { if (e.kind === ed.kind && e.item) count.set(e.item, (count.get(e.item) || 0) + 1); });
    const defaults = ed.kind === 'out' ? ['食費', '娯楽', '日用品', 'ガソリン'] : ed.kind === 'in' ? ['給料'] : [];
    defaults.forEach((d) => { if (!count.has(d)) count.set(d, 0); });
    const list = [...count].sort((a, b) => b[1] - a[1]).slice(0, 14).map((x) => x[0]);
    const cur = $('fItem').value;
    $('itemChips').innerHTML = list.map((t) => `<button type="button" class="${t === cur ? 'on' : ''}">${esc(t)}</button>`).join('');
  }
  $('itemChips').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $('fItem').value = b.textContent;
    const lastSame = db.entries.filter((x) => x.item === b.textContent && x.kind === ed.kind).sort((a, b2) => b2.id - a.id)[0];
    if (lastSame && (ed.kind === 'out' || ed.kind === 'in')) setWallet(lastSame.wallet);
    renderChips();
    $('fAmount').focus();
  });
  $('fItem').addEventListener('input', renderChips);

  function openEditor(entry) {
    ed.id = entry ? entry.id : null;
    $('fDate').value = entry ? entry.date : (lastDate || today());
    $('fItem').value = entry ? entry.item : '';
    $('fAmount').value = entry ? String(entry.amount) : '';
    setWallet(entry ? entry.wallet || 'bank' : 'bank');
    setKind(entry ? entry.kind : 'out');
    $('fDelete').hidden = !entry;
    $('fNext').hidden = !!entry;
    $('fSave').textContent = entry ? '保存する' : '記録する';
    $('sheetBg').hidden = false; $('editor').hidden = false;
  }
  function closeEditor() { $('sheetBg').hidden = true; $('editor').hidden = true; }
  let lastDate = null; // 続けて入れるときは前に入れた日付のまま

  function commit() {
    const amount = toNum($('fAmount').value);
    const date = $('fDate').value;
    if (!date) { toast('日付を入れてください'); return false; }
    if (!Number.isFinite(amount) || amount === 0) { toast('金額を入れてください'); $('fAmount').focus(); return false; }
    const data = { date, item: $('fItem').value.trim(), amount, kind: ed.kind, wallet: ed.wallet };
    if (ed.id != null) {
      Object.assign(db.entries.find((e) => e.id === ed.id), data);
    } else {
      db.entries.push({ id: ++db.seq, ...data });
    }
    lastDate = date === today() ? null : date;
    const [y, m] = date.split('-').map(Number); ym = { y, m };
    persist(); render();
    return true;
  }
  $('editor').addEventListener('submit', (e) => {
    e.preventDefault();
    if (commit()) { closeEditor(); toast(ed.id != null ? '保存しました' : '記録しました'); }
  });
  $('fNext').addEventListener('click', () => {
    if (!commit()) return;
    toast('記録しました');
    $('fItem').value = ''; $('fAmount').value = '';
    setKind(ed.kind === 'atm' || ed.kind === 'dep' ? 'out' : ed.kind);
  });
  $('fDelete').addEventListener('click', () => {
    if (!confirm('この記録を削除しますか？')) return;
    db.entries = db.entries.filter((e) => e.id !== ed.id);
    persist(); render(); closeEditor(); toast('削除しました');
  });
  $('fCancel').addEventListener('click', closeEditor);
  $('sheetBg').addEventListener('click', closeEditor);
  $('addBtn').addEventListener('click', () => openEditor(null));
  $('rows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    openEditor(db.entries.find((x) => x.id === Number(tr.dataset.id)));
  });

  // ---------- 書き出し・引っ越し ----------
  $('exportCsv').addEventListener('click', async () => {
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const lines = [['日付', '種類', '口座/手持', '項目', '金額', '口座', '手持', '合計'].join(',')];
    ledger().forEach((r) => lines.push([
      r.date, KIND_LABEL[r.kind], r.kind === 'atm' || r.kind === 'dep' ? '' : r.wallet === 'cash' ? '手持' : '口座',
      q(r.item), r.amount, r.bank, r.cash, r.bank + r.cash].join(',')));
    const file = new File(['﻿' + lines.join('\r\n')], `家計簿_${today()}.csv`, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch {}
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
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
      db = Object.assign(blank(), d); persist(); render(); toast('取り込みました');
    } catch { alert('データの形が正しくありません'); }
  });

  // ---------- Excelの取り込み ----------
  // 表（行の配列）から記録を作る。種類・口座/手持は、前の行からの口座・手持の増え方で決める
  //   口座−X・手持＋X → ATM、口座＋X・手持−X → 預け入れ、片方だけ減る → 支出、増える → 収入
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
    // 見出しの行（「口座」「手持」がある行）から列を決める。なければ A〜F（5列なら B〜F）
    let col = null, from = 0;
    for (let i = 0; i < Math.min(table.length, 50); i++) {
      const r = table[i].map(cellText);
      const b = r.indexOf('口座'), c = r.indexOf('手持');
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
      rows.push({ date: curDate, item: cellText(r[col.item]), amt: cellNum(r[col.amt]), bank, cash });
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
    const add = (r, kind, wallet, amount) => entries.push({
      date: iso(r.date || firstDate), item: r.item, amount, kind, wallet,
    });
    const single = (r, wallet, d) => {
      if (d < 0) add(r, 'out', wallet, -d);
      else if (r.amt === -d) add(r, 'out', wallet, -d); // 返金（金額がマイナス）
      else add(r, 'in', wallet, d);
    };
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i], p = rows[i - 1];
      const dB = r.bank - p.bank, dC = r.cash - p.cash;
      if (!dB && !dC) continue;
      if (dB < 0 && dC > 0 && dB === -dC) add(r, 'atm', 'bank', dC);
      else if (dB > 0 && dC < 0 && dB === -dC) add(r, 'dep', 'bank', dB);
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
      el.innerHTML = '<div class="preview"><p class="warn">記録を読み取れませんでした。「口座」「手持」の見出しがある表か、A〜F列（日付・項目・金額・口座・手持・合計）か確かめてください。</p></div>';
      return;
    }
    pending = res;
    const appOwn = db.entries.filter((e) => e.src !== 'excel');
    const overlap = appOwn.filter((e) => e.date <= res.to).length;
    const hadExcel = db.entries.some((e) => e.src === 'excel');
    const warn = [];
    if (db.start && appOwn.length && (db.start.bank !== res.end.bank || db.start.cash !== res.end.cash) && !hadExcel) {
      warn.push(`Excelの最後の残高（口座 ${fmt(res.end.bank)}・手持 ${fmt(res.end.cash)}）と、アプリのはじめの残高（口座 ${fmt(db.start.bank)}・手持 ${fmt(db.start.cash)}）が違います。取り込むと、アプリで記録した分はExcelの最後の残高から続けて計算されます。`);
    }
    if (overlap) warn.push(`アプリで記録した ${overlap}件 が、Excelの最後の日（${res.to}）以前の日付です。同じ記録が二重になっていたら、一覧から消してください。`);
    if (hadExcel) warn.push('前に取り込んだExcelの記録は、今回の内容に置き換わります（アプリで記録した分はそのまま）。');
    const kinds = { out: 0, in: 0, atm: 0, dep: 0 };
    res.entries.forEach((e) => kinds[e.kind]++);
    const sample = res.entries.slice(-6).map((e) => `<tr><td>${e.date.slice(5).replace('-', '/')}</td><td>${esc(e.item)}</td><td>${KIND_LABEL[e.kind]}${e.kind === 'out' || e.kind === 'in' ? (e.wallet === 'cash' ? '・手持' : '・口座') : ''}</td><td>${fmt(e.amount)}</td></tr>`).join('');
    el.hidden = false;
    el.innerHTML = `<div class="preview">
      <dl>
        <dt>記録</dt><dd>${fmt(res.entries.length)}件</dd>
        <dt>期間</dt><dd>${res.from} 〜 ${res.to}</dd>
        <dt>内訳</dt><dd>支出 ${fmt(kinds.out)}・収入 ${fmt(kinds.in)}・ATM ${fmt(kinds.atm)}・預入 ${fmt(kinds.dep)}</dd>
        <dt>最初の残高</dt><dd>口座 ${fmt(res.start.bank)}・手持 ${fmt(res.start.cash)}</dd>
        <dt>最後の残高</dt><dd>口座 ${fmt(res.end.bank)}・手持 ${fmt(res.end.cash)}</dd>
      </dl>
      <p class="sub">最後の6件（年がずれていたら「最後の行の年」を直して読み込み直してください）</p>
      <table class="samples">${sample}</table>
      ${warn.map((w) => `<p class="warn">${w}</p>`).join('')}
      <button id="xlApply" class="primary" type="button">この内容で取り込む</button>
      <button id="xlCancel" type="button">やめる</button>
    </div>`;
    $('xlApply').addEventListener('click', applyImport);
    $('xlCancel').addEventListener('click', () => { pending = null; el.hidden = true; });
  }

  function applyImport() {
    if (!pending) return;
    const res = pending;
    // Excelの分は id をマイナスにして、同じ日ならアプリで入れた分より前に並ぶようにする
    const n = res.entries.length;
    const imported = res.entries.map((e, i) => ({ id: i - n, ...e, src: 'excel' }));
    db.entries = imported.concat(db.entries.filter((e) => e.src !== 'excel'));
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
      // 「口座」「手持」の見出しがあるシートを使う（なければ最初のシート）
      let best = null;
      for (const name of wb.SheetNames) {
        const t = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: false });
        const hasHead = t.slice(0, 50).some((r) => r.map(cellText).includes('口座') && r.map(cellText).includes('手持'));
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
})();
