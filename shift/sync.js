// シフトを Firebase（Firestore）で自動同期する
// rooms/{合言葉} の1つのドキュメントに、日にちごとの予定を入れる。
// 同じ日を両方が変えたときは、更新時刻 u が新しい方を使う。
// 合言葉ごとに別の接続を作れる（ふたりの合言葉と、友達との合言葉を同時に使うため）。
import { FIREBASE_CONFIG } from "./firebase-config.js?v=2026-12-18a";

export const syncConfigured = !!(FIREBASE_CONFIG && FIREBASE_CONFIG.projectId);

let fb = null, db = null;
async function loadFirebase() {
  if (fb) return fb;
  fb = await import("../vendor/firebase-firestore-13.4.0.js");
  const app = fb.initializeApp(FIREBASE_CONFIG);
  db = fb.getFirestore(app);
  return fb;
}

const mergeInto = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === "object" && !("u" in v) ? mergeInto(a[k] || {}, v) : v; return a; };

export function createSync() {
  let ref = null, unsub = null, remote = null; // remote: 最後に受け取ったサーバー側の内容
  const api = {
    stop() { if (unsub) unsub(); unsub = null; ref = null; remote = null; },
    // onRemote(data): サーバーの内容が届いたとき。onStatus(text, ok): 状態の表示
    async start(room, { onRemote, onStatus }) {
      api.stop();
      onStatus("接続中…", false);
      try { await loadFirebase(); }
      catch (e) { onStatus("同期の準備に失敗しました：" + e.message, false); return; }
      ref = fb.doc(db, "rooms", room);
      const myRef = ref;
      unsub = fb.onSnapshot(myRef, { includeMetadataChanges: true }, (snap) => {
        if (ref !== myRef) return;
        // サーバーから届いた内容だけを正とする（スマホに残っていた古い内容で上書きしないように）
        if (!snap.metadata.fromCache) { remote = snap.data() || {}; onRemote(remote); }
        onStatus(snap.metadata.fromCache ? "オフライン（つながったら送ります）" : "自動で同期中", !snap.metadata.fromCache);
      }, (err) => {
        onStatus("同期できません：" + (err.code === "permission-denied" ? "Firebaseのルールを確認してください" : err.message), false);
      });
    },
    connected: () => !!ref && remote !== null,
    remote: () => remote,
    // 1つの項目だけ送る（APIキーの共有など）
    pushField(name, value) {
      if (!ref) return false;
      if (remote) remote[name] = value;
      fb.setDoc(ref, { [name]: value, updatedAt: fb.serverTimestamp() }, { merge: true }).catch(() => {});
      return true;
    },
    // まとめて送る（patch は { shifts: { him: { 日付: {...} } } } のような形）
    pushPatch(patch) {
      if (!ref || remote === null || !Object.keys(patch).length) return;
      mergeInto(remote, JSON.parse(JSON.stringify(patch))); // 送った内容を覚えておく（同じものを何度も送らないように）
      fb.setDoc(ref, { ...patch, updatedAt: fb.serverTimestamp() }, { merge: true }).catch(() => {});
    },
    // ローカルの内容のうち、サーバーより新しいものだけを送る。
    // map: ローカルの人 → サーバー上の人（例 { him: "him", her: "her" }）。kinds: 送る種類
    pushDiff(state, map, { kinds = ["shifts", "avail", "types"], names = true } = {}) {
      if (!ref || remote === null) return;
      const patch = {};
      const put = (path, v) => { let o = patch; for (const k of path.slice(0, -1)) o = o[k] ||= {}; o[path[path.length - 1]] = v; };
      for (const kind of kinds) {
        for (const [p, rp] of Object.entries(map)) {
          for (const [key, e] of Object.entries(state[kind]?.[p] || {})) {
            const r = remote[kind]?.[rp]?.[key];
            if (!r || (e.u || 0) > (r.u || 0)) put([kind, rp, key], e);
          }
        }
      }
      // この合言葉の人が使っている名前の色だけ送る（ほかの人だけが使う名前は外に出さない）
      const used = new Set();
      for (const p of Object.keys(map)) {
        for (const l of Object.keys(state.types[p] || {})) used.add(l);
        for (const e of Object.values(state.shifts[p] || {})) { if (e.label) used.add(e.label); if (e.extra?.label) used.add(e.extra.label); }
      }
      for (const [label, c] of Object.entries(state.labelColors || {})) {
        if (used.has(label) && remote.labelColors?.[label] !== c) put(["labelColors", label], c);
      }
      if (names) {
        for (const [p, rp] of Object.entries(map)) {
          // 初期値の「彼氏」「彼女」のままなら送らない（相手が付けた名前を消さないように）
          const def = p === "him" ? "彼氏" : p === "her" ? "彼女" : "";
          if (state.names[p] && state.names[p] !== def && remote.names?.[rp] !== state.names[p]) put(["names", rp], state.names[p]);
        }
      }
      api.pushPatch(patch);
    },
  };
  return api;
}

// ふたりの合言葉（これまでどおりの使い方）
const main = createSync();
export const startSync = (room, h) => main.start(room, h);
export const stopSync = () => main.stop();
export const pushField = (n, v) => main.pushField(n, v);
export const syncConnected = () => main.connected();
export const pushDiff = (state, people) => main.pushDiff(state, Object.fromEntries(people.map((p) => [p, p])));
