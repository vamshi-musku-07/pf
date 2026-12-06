from PIL import Image, ImageDraw
import os

OUT = r"C:\pff\play_flash_application\app\assets\images\events"
os.makedirs(OUT, exist_ok=True)

# --- Sparkle: crisp lime green radiating lines (Luma-style) ---
sparkle = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
d = ImageDraw.Draw(sparkle)
LIME = (184, 242, 58, 255)
strokes = [
    [(48, 198), (205, 35)],
    [(78, 220), (230, 95)],
    [(38, 158), (175, 25)],
]
for (x0, y0), (x1, y1) in strokes:
    d.line([(x0, y0), (x1, y1)], fill=LIME, width=16)
    r = 8
    d.ellipse([x0 - r, y0 - r, x0 + r, y0 + r], fill=LIME)
    d.ellipse([x1 - r, y1 - r, x1 + r, y1 + r], fill=LIME)
bbox = sparkle.getbbox()
cropped = sparkle.crop(bbox)
pad = 14
side = max(cropped.size) + pad * 2
canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
canvas.paste(cropped, ((side - cropped.size[0]) // 2, (side - cropped.size[1]) // 2), cropped)
canvas = canvas.resize((96, 96), Image.Resampling.LANCZOS)
sparkle_path = os.path.join(OUT, "notifications-sparkle.png")
canvas.save(sparkle_path, "PNG")
print("sparkle", sparkle_path)

# --- Empty illustration: keep charcoal backdrop matching app ---
src = r"C:\Users\eagle\.cursor\projects\c-pff\assets\notifications-empty.jpg"
im = Image.open(src).convert("RGBA")
# slight center crop for tighter subject
w, h = im.size
m = int(min(w, h) * 0.06)
im = im.crop((m, m, w - m, h - m)).resize((768, 768), Image.Resampling.LANCZOS)
empty_path = os.path.join(OUT, "notifications-empty.png")
im.save(empty_path, "PNG")
print("empty", empty_path)
