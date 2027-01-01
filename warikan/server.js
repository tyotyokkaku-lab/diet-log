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
        const r = await db.prepare("SELECT id,p,name,amt,at,unpaid FROM items WHERE trip=? ORDER BY at, id").bind(trip).all();
        return json({ items: r.results });
      }
      if (req.method === "POST") {
        const b = await req.json().catch(() => null);
        if (!b || !ID_RE.test(b.id || "") || (b.p !== "A" && b.p !== "B")) return bad();
        const c = clean(b); if (!c) return bad();
        const n = await db.prepare("SELECT COUNT(*) AS n FROM items WHERE trip=?").bind(trip).first("n");
        if (n >= 300) return bad("too many", 429);
        await db.prepare("INSERT OR IGNORE INTO items (id,trip,p,name,amt,at,unpaid) VALUES (?,?,?,?,?,?,?)").bind(b.id, trip, b.p, c.name, c.amt, Date.now(), b.unpaid === true ? 1 : 0).run();
        return json({ ok: true });
      }
      return bad("method", 405);
    }
    if (parts.length === 3 && id === "archives" && req.method === "GET") {
      const r = await db.prepare("SELECT id, label, data, at FROM archives WHERE trip=? ORDER BY at DESC").bind(trip).all();
      return json({ archives: r.results.map(a => { let d = {}; try { d = JSON.parse(a.data) } catch (e) {} return { id: a.id, label: a.label, items: Array.isArray(d.items) ? d.items : [] }; }) });
    }
    if (parts.length === 4 && id === "archives" && req.method === "DELETE" && /^arc[A-Za-z0-9]{4,40}$/.test(parts[3])) {
      await db.prepare("DELETE FROM archives WHERE trip=? AND id=?").bind(trip, parts[3]).run();
      return json({ ok: true });
    }
    if (parts.length === 3 && id === "archive" && req.method === "POST") {
      const b = await req.json().catch(() => null);
      const label = b && typeof b.label === "string" ? b.label : "";
      if (!/^\d{4}\/\d{2}\/\d{2}$/.test(label)) return bad();
      const n = await db.prepare("SELECT COUNT(*) AS n FROM items WHERE trip=?").bind(trip).first("n");
      if (!n) return bad("empty", 409);
      const aid = "arc" + crypto.randomUUID().replace(/-/g, "").slice(0, 20);
      await db.batch([
        db.prepare("INSERT INTO archives (id,trip,label,data,at) SELECT ?, ?, ?, json_object('items', json_group_array(json_object('p',p,'name',name,'amt',amt,'unpaid',json(CASE unpaid WHEN 1 THEN 'true' ELSE 'false' END)))), ? FROM (SELECT * FROM items WHERE trip=? ORDER BY at, id)").bind(aid, trip, label, Date.now(), trip),
        db.prepare("DELETE FROM items WHERE trip=?").bind(trip),
      ]);
      return json({ ok: true });
    }
    if (parts.length === 3 && id === "order" && req.method === "POST") {
      const b = await req.json().catch(() => null);
      const ids = b && Array.isArray(b.ids) ? b.ids : null;
      if (!ids || !ids.length || ids.length > 300 || !ids.every(x => typeof x === "string" && ID_RE.test(x)) || new Set(ids).size !== ids.length) return bad();
      const r = await db.prepare(`SELECT id, at FROM items WHERE trip=? AND id IN (${ids.map(() => "?").join(",")})`).bind(trip, ...ids).all();
      if (r.results.length !== ids.length) return bad("stale", 409);
      let ats = r.results.map(x => x.at).sort((a, b) => a - b);
      if (new Set(ats).size !== ats.length) ats = ats.map((_, i) => ats[0] + i);
      await db.batch(ids.map((x, i) => db.prepare("UPDATE items SET at=? WHERE trip=? AND id=?").bind(ats[i], trip, x)));
      return json({ ok: true });
    }
    if (parts.length === 3 && ID_RE.test(id)) {
      if (req.method === "PATCH") {
        const b = await req.json().catch(() => null); if (!b) return bad();
        if (typeof b.unpaid === "boolean" && !("amt" in b)) {
          await db.prepare("UPDATE items SET unpaid=? WHERE trip=? AND id=?").bind(b.unpaid ? 1 : 0, trip, id).run();
          return json({ ok: true });
        }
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
