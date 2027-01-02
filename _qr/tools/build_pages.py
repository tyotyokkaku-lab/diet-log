"""_qr/ のファイルを1つにまとめて、Cloudflare Pages（moji-qr）に載せる _worker.bundle を作る。
使い方: python3 _qr/tools/build_pages.py 出力先   （載せ方は README）"""
import base64, json, pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".webmanifest": "application/manifest+json; charset=utf-8", ".png": "image/png"}
files = {("/" if p.name == "index.html" else "/" + p.name): [TYPES[p.suffix], base64.b64encode(p.read_bytes()).decode()]
         for p in sorted(root.iterdir()) if p.suffix in TYPES}
worker = "const F=" + json.dumps(files) + """;
export default { fetch(req) {
  const u = new URL(req.url);
  if (u.pathname === "/index.html") return Response.redirect(u.origin + "/" + u.search, 302);
  const f = F[u.pathname];
  if (!f) return new Response("ページがありません", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(Uint8Array.from(atob(f[1]), c => c.charCodeAt(0)),
    { headers: { "Content-Type": f[0], "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" } });
} };
"""
b = "----mojiqrbundle"
out = (f'--{b}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n'
       + json.dumps({"main_module": "worker.js", "compatibility_date": "2026-12-01"})
       + f'\r\n--{b}\r\nContent-Disposition: form-data; name="worker.js"; filename="worker.js"\r\n'
       + f'Content-Type: application/javascript+module\r\n\r\n{worker}\r\n--{b}--\r\n')
pathlib.Path(sys.argv[1]).write_bytes(out.encode())
