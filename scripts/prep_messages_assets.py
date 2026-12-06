from PIL import Image, ImageDraw
import os

OUT = r"C:\pff\play_flash_application\app\assets\images\events"
os.makedirs(OUT, exist_ok=True)

# Title icon: copper outline chat bubble with 3 dots
COPPER = (196, 122, 78, 255)
im = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
# bubble body
d.rounded_rectangle([28, 36, 228, 176], radius=48, outline=COPPER, width=14)
# tail
d.polygon([(70, 168), (52, 230), (118, 176)], fill=COPPER)
# punch a small notch so tail looks attached cleanly — fill center of tail joint already ok
# three dots
for cx in (88, 128, 168):
    d.ellipse([cx - 12, 96, cx + 12, 120], fill=COPPER)
bbox = im.getbbox()
cropped = im.crop(bbox)
pad = 12
side = max(cropped.size) + pad * 2
canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
canvas.paste(cropped, ((side - cropped.size[0]) // 2, (side - cropped.size[1]) // 2), cropped)
canvas = canvas.resize((96, 96), Image.Resampling.LANCZOS)
icon_path = os.path.join(OUT, "messages-title-icon.png")
canvas.save(icon_path, "PNG")
print("icon", icon_path)

# Empty art: keep charcoal backdrop
src = r"C:\Users\eagle\.cursor\projects\c-pff\assets\messages-empty.jpg"
empty = Image.open(src).convert("RGBA")
w, h = empty.size
m = int(min(w, h) * 0.04)
empty = empty.crop((m, m, w - m, h - m)).resize((768, 768), Image.Resampling.LANCZOS)
empty_path = os.path.join(OUT, "messages-empty.png")
empty.save(empty_path, "PNG")
print("empty", empty_path)
