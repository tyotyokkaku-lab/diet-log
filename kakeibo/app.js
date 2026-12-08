// 家計簿：口座・手持・合計がスプレッドシートと同じように自動で計算される
(() => {
  const APP_VERSION = '2026-12-08a';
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
        const n = (v) => `<span class="${v < 0 ? 'neg' : ''}">${fmt(v)}</span>`;
        return `<tr data-id="${r.id}" class="${first ? 'dayStart' : ''}">
          <td>${first ? `${d}日` : ''}</td>
          <td>${esc(r.item || KIND_LABEL[r.kind])}${tag ? `<span class="tag">${tag}</span>` : ''}</td>
          <td class="${cls}">${amt}</td><td>${n(r.bank)}</td><td>${n(r.cash)}</td><td>${n(r.bank + r.cash)}</td></tr>`;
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
