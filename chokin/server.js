// ふたりの貯金: Cloudflare Worker + D1 (binding: DB)
// PAGE and ICONS are injected by build.py
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const BOX_RE = /^[A-Za-z0-9_-]{16,64}$/;
const ID_RE = /^[A-Za-z0-9-]{3,60}$/;
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const bad = (m = "bad request", s = 400) => json({ error: m }, s);
const int = (v, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 0 && n <= max ? n : null; };
function cleanEntry(b) {
  if (!b || !["deposit", "in", "out"].includes(b.kind)) return null;
  const amount = int(b.amount, 100000000); if (!amount) return null;
  const date = typeof b.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : null; if (!date) return null;
  const who = b.who === "him" || b.who === "her" ? b.who : "";
  const month = typeof b.month === "string" && /^\d{4}-\d{2}$/.test(b.month) ? b.month : "";
  if (b.kind === "deposit" && (!who || !month)) return null;
  const memo = typeof b.memo === "string" ? b.memo.slice(0, 40) : "";
  const at = typeof b.at === "string" && b.at.length <= 40 ? b.at : new Date().toISOString();
  return { kind: b.kind, who, month, amount, date, memo, at };
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "c" && parts.length === 2 && BOX_RE.test(parts[1]) && req.method === "GET") {
      return new Response(PAGE.replaceAll("__BOX__", parts[1]), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" } });
    }
    if (parts.length === 1 && ICONS[parts[0]]) {
      return new Response(b64(ICONS[parts[0]]), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
    }
    if (parts[0] === "m" && parts.length === 2) {
      const t = parts[1].replace(/\.webmanifest$/, "");
      if (BOX_RE.test(t)) return new Response(JSON.stringify({
        name: "ふたりの貯金", short_name: "ふたりの貯金", lang: "ja",
        start_url: "/c/" + t, scope: "/c/" + t, display: "standalone",
        background_color: "#eef0ef", theme_color: "#eef0ef",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }]
      }), { headers: { "content-type": "application/manifest+json; charset=utf-8" } });
    }
    if (parts[0] !== "api" || !BOX_RE.test(parts[1] || "")) return new Response("Not found", { status: 404 });
    const box = parts[1], db = env.DB;
    if (parts.length === 2 && req.method === "GET") {
      const [cfg, rows] = await Promise.all([
        db.prepare("SELECT monthly,start FROM config WHERE box=?").bind(box).first(),
        db.prepare("SELECT id,kind,who,month,amount,date,memo,at FROM entries WHERE box=? ORDER BY date, at").bind(box).all(),
      ]);
      return json({ config: cfg || null, entries: rows.results });
    }
    if (parts.length === 3 && parts[2] === "config" && req.method === "PUT") {
      const b = await req.json().catch(() => null);
      const monthly = int(b && b.monthly, 10000000), start = int(b && b.start, 1000000000);
      if (!monthly || start === null) return bad();
      await db.prepare("INSERT INTO config (box,monthly,start) VALUES (?,?,?) ON CONFLICT(box) DO UPDATE SET monthly=excluded.monthly, start=excluded.start").bind(box, monthly, start).run();
      return json({ ok: true });
    }
    if (parts.length === 4 && parts[2] === "e" && ID_RE.test(parts[3])) {
      const id = parts[3];
      if (req.method === "PUT") {
        const e = cleanEntry(await req.json().catch(() => null)); if (!e) return bad();
        const n = await db.prepare("SELECT COUNT(*) AS n FROM entries WHERE box=?").bind(box).first("n");
        if (n >= 3000) return bad("too many", 429);
        await db.prepare("INSERT OR IGNORE INTO entries (box,id,kind,who,month,amount,date,memo,at) VALUES (?,?,?,?,?,?,?,?,?)").bind(box, id, e.kind, e.who, e.month, e.amount, e.date, e.memo, e.at).run();
        return json({ ok: true });
      }
      if (req.method === "DELETE") {
        await db.prepare("DELETE FROM entries WHERE box=? AND id=?").bind(box, id).run();
        return json({ ok: true });
      }
    }
    return new Response("Not found", { status: 404 });
  },
};
