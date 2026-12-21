// 取引先フォト: Cloudflare Worker + D1 (binding: DB), secret VAULT_ID.
// PAGE and ICONS are injected by build.py.
// The server only ever stores ciphertext: names, memos and photos are encrypted in the browser
// with a key that never leaves the device. The server checks a token derived from the password.
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const ID_RE = /^[A-Za-z0-9_-]{8,40}$/;
const MAX_FAILS_PER_DAY = 20;
const SEC = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "permissions-policy": "geolocation=(), microphone=(), camera=()",
  "strict-transport-security": "max-age=63072000",
};
const hdr = (h) => ({ ...SEC, ...h });
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: hdr({ "content-type": "application/json; charset=utf-8" }) });
const notFound = () => new Response("Not found", { status: 404, headers: hdr({ "content-type": "text/plain" }) });
const bin = (buf) => new Response(new Uint8Array(buf), { headers: hdr({ "content-type": "application/octet-stream" }) });

async function sha(s) {
  const h = await crypto.subtle.digest("SHA-256", typeof s === "string" ? new TextEncoder().encode(s) : s);
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function same(a, b) { return (await sha("x" + a)) === (await sha("x" + b)); }
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const blob = (v, max) => { if (typeof v !== "string" || v.length > max) return null; try { const u = b64(v); return u.length >= 28 ? u : null; } catch { return null; } };
// Photos are stored as base64 text so reading them back costs the worker no CPU.
const b64ok = (v, max) => typeof v === "string" && v.length >= 40 && v.length <= max && /^[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : null;
const toB64 = (u) => { u = new Uint8Array(u); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };

async function failCount(db) { return (await db.prepare("SELECT n FROM fails WHERE day=?").bind(today()).first("n")) || 0; }
async function addFail(db) { await db.prepare("INSERT INTO fails (day,n) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET n=n+1").bind(today()).run(); }

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length === 1 && ICONS[parts[0]]) {
      return new Response(b64(ICONS[parts[0]]), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
    }
    if (parts[0] !== "v" || !env.VAULT_ID || !parts[1] || !(await same(parts[1], env.VAULT_ID))) return notFound();
    const base = "/v/" + parts[1];
    const rest = parts.slice(2);
    const db = env.DB;

    if (rest.length === 0 && req.method === "GET") {
      const nonce = toB64(crypto.getRandomValues(new Uint8Array(16)));
      const csp = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
      return new Response(PAGE.replaceAll("__NONCE__", nonce).replaceAll("__BASE__", base), { headers: hdr({ "content-type": "text/html; charset=utf-8", "content-security-policy": csp }) });
    }
    if (rest.length === 1 && rest[0] === "manifest.webmanifest") {
      return new Response(JSON.stringify({
        name: "取引先フォト", short_name: "取引先フォト", lang: "ja", start_url: base, scope: base, display: "standalone",
        background_color: "#f3f1ec", theme_color: "#f3f1ec",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
      }), { headers: hdr({ "content-type": "application/manifest+json; charset=utf-8" }) });
    }
    if (rest[0] !== "api") return notFound();
    const api = rest.slice(1);
    const vault = await db.prepare("SELECT salt,auth,wrapped FROM vault WHERE k='main'").first();

    // Public (behind the secret URL): salt, and first-time setup.
    if (api[0] === "salt" && api.length === 1 && req.method === "GET") {
      return json(vault ? { setup: true, salt: vault.salt } : { setup: false });
    }
    if (api[0] === "setup" && api.length === 1 && req.method === "POST") {
      if (vault) return json({ error: "already" }, 409);
      const b = await req.json().catch(() => null);
      if (!b || !/^[0-9a-f]{64}$/.test(b.token || "") || !/^[0-9a-f]{32}$/.test(b.salt || "") || !blob(b.wrapped, 200)) return json({ error: "bad" }, 400);
      await db.prepare("INSERT INTO vault (k,salt,auth,wrapped,at) VALUES ('main',?,?,?,?)").bind(b.salt, await sha(b.token), b.wrapped, Date.now()).run();
      return json({ ok: true });
    }

    // Everything else needs the token.
    if (!vault) return json({ error: "nosetup" }, 403);
    if ((await failCount(db)) >= MAX_FAILS_PER_DAY) return json({ error: "locked" }, 429);
    const token = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
    if (!/^[0-9a-f]{64}$/.test(token) || (await sha(token)) !== vault.auth) { await addFail(db); return json({ error: "auth" }, 401); }

    if (api[0] === "login" && req.method === "POST") return json({ wrapped: vault.wrapped });
    if (api[0] === "password" && req.method === "PUT") {
      const b = await req.json().catch(() => null);
      if (!b || !/^[0-9a-f]{64}$/.test(b.token || "") || !/^[0-9a-f]{32}$/.test(b.salt || "") || !blob(b.wrapped, 200)) return json({ error: "bad" }, 400);
      await db.prepare("UPDATE vault SET salt=?,auth=?,wrapped=?,at=? WHERE k='main'").bind(b.salt, await sha(b.token), b.wrapped, Date.now()).run();
      return json({ ok: true });
    }
    if (api[0] === "clients" && api.length === 1 && req.method === "GET") {
      const [c, n, m] = await Promise.all([
        db.prepare("SELECT id,data,at FROM clients").all(),
        db.prepare("SELECT cid,COUNT(*) AS n,MAX(at) AS last FROM photos GROUP BY cid").all(),
        db.prepare("SELECT cid,COUNT(*) AS n,MAX(at) AS last FROM msgs GROUP BY cid").all(),
      ]);
      const cnt = Object.fromEntries(n.results.map(r => [r.cid, r]));
      const mc = Object.fromEntries(m.results.map(r => [r.cid, r]));
      return json(c.results.map(r => ({ id: r.id, data: toB64(r.data), at: r.at, n: cnt[r.id]?.n || 0, m: mc[r.id]?.n || 0, last: Math.max(cnt[r.id]?.last || 0, mc[r.id]?.last || 0) })));
    }
    if (api[0] === "clients" && api.length === 2 && ID_RE.test(api[1])) {
      const id = api[1];
      if (req.method === "PUT") {
        const b = await req.json().catch(() => null);
        const data = blob(b && b.data, 20000); if (!data) return json({ error: "bad" }, 400);
        await db.prepare("INSERT INTO clients (id,data,at) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data").bind(id, data, Date.now()).run();
        return json({ ok: true });
      }
      if (req.method === "DELETE") {
        await db.batch([db.prepare("DELETE FROM photos WHERE cid=?").bind(id), db.prepare("DELETE FROM msgs WHERE cid=?").bind(id), db.prepare("DELETE FROM clients WHERE id=?").bind(id)]);
        return json({ ok: true });
      }
    }
    if (api[0] === "photos" && api.length === 1 && req.method === "GET") {
      const cid = url.searchParams.get("cid") || "";
      if (!ID_RE.test(cid)) return json({ error: "bad" }, 400);
      const r = await db.prepare("SELECT id,meta,at FROM photos WHERE cid=? ORDER BY at DESC").bind(cid).all();
      return json(r.results.map(x => ({ id: x.id, meta: toB64(x.meta), at: x.at })));
    }
    if (api[0] === "photos" && api.length >= 2 && ID_RE.test(api[1])) {
      const id = api[1];
      if (api.length === 2 && req.method === "PUT") {
        const b = await req.json().catch(() => null);
        if (!b || !ID_RE.test(b.cid || "")) return json({ error: "bad" }, 400);
        const meta = blob(b.meta, 20000), thumb = b64ok(b.thumb, 600000), full = b64ok(b.full, 2600000);
        if (!meta || !thumb || !full) return json({ error: "bad" }, 400);
        if (!(await db.prepare("SELECT 1 AS x FROM clients WHERE id=?").bind(b.cid).first("x"))) return json({ error: "noclient" }, 404);
        await db.prepare("INSERT OR IGNORE INTO photos (id,cid,meta,thumb,full,at) VALUES (?,?,?,?,?,?)").bind(id, b.cid, meta, thumb, full, Date.now()).run();
        return json({ ok: true });
      }
      if (api.length === 2 && req.method === "PATCH") {
        const b = await req.json().catch(() => null);
        const meta = blob(b && b.meta, 20000); if (!meta) return json({ error: "bad" }, 400);
        await db.prepare("UPDATE photos SET meta=? WHERE id=?").bind(meta, id).run();
        return json({ ok: true });
      }
      if (api.length === 2 && req.method === "DELETE") {
        await db.prepare("DELETE FROM photos WHERE id=?").bind(id).run();
        return json({ ok: true });
      }
      if (api.length === 3 && (api[2] === "thumb" || api[2] === "full") && req.method === "GET") {
        const v = await db.prepare(`SELECT ${api[2]} AS b FROM photos WHERE id=?`).bind(id).first("b");
        if (!v) return json({ error: "none" }, 404);
        return typeof v === "string" ? new Response(v, { headers: hdr({ "content-type": "text/plain; charset=us-ascii" }) }) : bin(v);
      }
    }
    if (api[0] === "msgs" && api.length === 1 && req.method === "GET") {
      const cid = url.searchParams.get("cid") || "";
      if (!ID_RE.test(cid)) return json({ error: "bad" }, 400);
      const r = await db.prepare("SELECT id,data,at FROM msgs WHERE cid=? ORDER BY at").bind(cid).all();
      return json(r.results.map(x => ({ id: x.id, data: toB64(x.data), at: x.at })));
    }
    if (api[0] === "msgs" && api.length === 2 && ID_RE.test(api[1])) {
      const id = api[1];
      if (req.method === "PUT") {
        const b = await req.json().catch(() => null);
        const data = blob(b && b.data, 40000);
        if (!data || !ID_RE.test(b.cid || "")) return json({ error: "bad" }, 400);
        if (!(await db.prepare("SELECT 1 AS x FROM clients WHERE id=?").bind(b.cid).first("x"))) return json({ error: "noclient" }, 404);
        await db.prepare("INSERT INTO msgs (id,cid,data,at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data").bind(id, b.cid, data, Date.now()).run();
        return json({ ok: true });
      }
      if (req.method === "DELETE") {
        await db.prepare("DELETE FROM msgs WHERE id=?").bind(id).run();
        return json({ ok: true });
      }
    }
    return json({ error: "notfound" }, 404);
  },
};
