# Builds dist/worker.js from page.html, server.js and the icons.
import base64, json, os
here = os.path.dirname(os.path.abspath(__file__))
p = lambda *a: os.path.join(here, *a)
page = open(p("page.html"), encoding="utf-8").read()
import datetime
page = page.replace("__BUILD__", datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d %H:%M"))
icons = {n: base64.b64encode(open(p(n), "rb").read()).decode() for n in ("icon-180.png", "icon-192.png", "icon-512.png")}
os.makedirs(p("dist"), exist_ok=True)
with open(p("dist", "worker.js"), "w", encoding="utf-8") as f:
    f.write("const PAGE = " + json.dumps(page, ensure_ascii=False) + ";\n")
    f.write("const ICONS = " + json.dumps(icons) + ";\n")
    f.write(open(p("server.js"), encoding="utf-8").read())
print("built", os.path.getsize(p("dist", "worker.js")), "bytes")
