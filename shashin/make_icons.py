# Draws the app icon (a photo card with a lock) at 1024px and writes 180/192/512 PNGs.
from PIL import Image, ImageDraw
S = 1024
im = Image.new("RGB", (S, S), "#2f4a6b")
d = ImageDraw.Draw(im)
d.rounded_rectangle((170, 250, 854, 790), 70, fill="#f4efe6")
d.polygon([(230, 730), (430, 470), (560, 630), (650, 540), (794, 730)], fill="#7a9a5a")
d.ellipse((640, 320, 740, 420), fill="#e0a43c")
d.rounded_rectangle((600, 600, 880, 860), 40, fill="#b56b2e")
d.arc((650, 470, 830, 660), 180, 360, fill="#b56b2e", width=44)
d.rectangle((650, 560, 694, 610), fill="#b56b2e"); d.rectangle((786, 560, 830, 610), fill="#b56b2e")
d.ellipse((715, 690, 765, 740), fill="#f4efe6"); d.rectangle((732, 720, 748, 790), fill="#f4efe6")
for n in (180, 192, 512):
    im.resize((n, n), Image.LANCZOS).save(f"icon-{n}.png")
