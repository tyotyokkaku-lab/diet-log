// 旅行費用（割り勘）: Cloudflare Worker + D1 (binding: DB)
// PAGE and ICONS are injected by build.py
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const TRIP_RE = /^[A-Za-z0-9_-]{16,64}$/;
const ID_RE = /^[A-Za-z0-9]{8,40}$/;
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const bad = (m = "bad request", s = 400) => json({ error: m }, s);
function clean(b) {
  const name = typeof b.name === "string" ? b.name.slice(0, 80) : "";
  const amt = Math.floor(Number(b.amt));
  if (!Number.isFinite(amt) || amt <= 0 || amt > 100000000) return null;
  return { name, amt };
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "t" && parts.length === 1 + 1 && TRIP_RE.test(parts[1]) && req.method === "GET") {
      return new Response(PAGE.replaceAll("__TRIP__", parts[1]), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" } });
    }
    if (parts.length === 1 && ICONS[parts[0]]) {
      return new Response(b64(ICONS[parts[0]]), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
    }
    if (parts[0] === "m" && parts.length === 2) {
      const t = parts[1].replace(/\.webmanifest$/, "");
      if (TRIP_RE.test(t)) return new Response(JSON.stringify({
        name: "旅行費用", short_name: "旅行費用", lang: "ja",
        start_url: "/t/" + t, scope: "/t/" + t, display: "standalone",
        background_color: "#eef1f0", theme_color: "#eef1f0",
        icons: [{ src: "/icon-180.png", sizes: "180x180", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }]
      }), { headers: { "content-type": "application/manifest+json; charset=utf-8" } });
    }
    if (parts[0] !== "api" || !TRIP_RE.test(parts[1] || "")) return new Response("Not found", { status: 404 });
    const trip = parts[1], id = parts[2];
    const db = env.DB;
    if (parts.length === 2) {
      if (req.method === "GET") {
        const r = await db.prepare("SELECT id,p,name,amt,at FROM items WHERE trip=? ORDER BY at, id").bind(trip).all();
        return json({ items: r.results });
      }
      if (req.method === "POST") {
        const b = await req.json().catch(() => null);
        if (!b || !ID_RE.test(b.id || "") || (b.p !== "A" && b.p !== "B")) return bad();
        const c = clean(b); if (!c) return bad();
        const n = await db.prepare("SELECT COUNT(*) AS n FROM items WHERE trip=?").bind(trip).first("n");
        if (n >= 300) return bad("too many", 429);
        await db.prepare("INSERT OR IGNORE INTO items (id,trip,p,name,amt,at) VALUES (?,?,?,?,?,?)").bind(b.id, trip, b.p, c.name, c.amt, Date.now()).run();
        return json({ ok: true });
      }
      return bad("method", 405);
    }
    if (parts.length === 3 && ID_RE.test(id)) {
      if (req.method === "PATCH") {
        const b = await req.json().catch(() => null); if (!b) return bad();
        const c = clean(b); if (!c) return bad();
        await db.prepare("UPDATE items SET name=?, amt=? WHERE trip=? AND id=?").bind(c.name, c.amt, trip, id).run();
        return json({ ok: true });
      }
      if (req.method === "DELETE") {
        await db.prepare("DELETE FROM items WHERE trip=? AND id=?").bind(trip, id).run();
        return json({ ok: true });
      }
    }
    return new Response("Not found", { status: 404 });
  },
};
