from PIL import Image
from pathlib import Path

pairs = [
    (
        Path(r"C:\Users\eagle\.cursor\projects\c-pff\assets\icon-split-hd.jpg"),
        Path(r"C:\pff\play_flash_application\app\assets\images\explore-icons\split.png"),
    ),
    (
        Path(r"C:\Users\eagle\.cursor\projects\c-pff\assets\icon-events-hd.jpg"),
        Path(r"C:\pff\play_flash_application\app\assets\images\explore-icons\events.png"),
    ),
    (
        Path(r"C:\Users\eagle\.cursor\projects\c-pff\assets\icon-courts-hd.jpg"),
        Path(r"C:\pff\play_flash_application\app\assets\images\explore-icons\courts.png"),
    ),
    (
        Path(r"C:\Users\eagle\.cursor\projects\c-pff\assets\icon-tournament-hd.jpg"),
        Path(r"C:\pff\play_flash_application\app\assets\images\explore-icons\tournament.png"),
    ),
]

out_dir = Path(r"C:\pff\play_flash_application\app\assets\images\explore-icons")
out_dir.mkdir(parents=True, exist_ok=True)


def is_chroma_green(r, g, b):
    # Neon / chroma green key from generation
    return g > 140 and g > r + 60 and g > b + 60


def is_near_white(r, g, b):
    return r > 235 and g > 235 and b > 235


for src, dest in pairs:
    im = Image.open(src).convert("RGBA")
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if is_chroma_green(r, g, b) or is_near_white(r, g, b):
                px[x, y] = (0, 0, 0, 0)
            elif g > 110 and g > r + 35 and g > b + 35:
                # soft fringe on green edges
                strength = min(1.0, (g - max(r, b) - 35) / 80.0)
                px[x, y] = (r, g, b, int(255 * (1.0 - strength)))

    bbox = im.getbbox()
    if bbox:
        pad = int(max(w, h) * 0.14)
        left = max(0, bbox[0] - pad)
        top = max(0, bbox[1] - pad)
        right = min(w, bbox[2] + pad)
        bottom = min(h, bbox[3] + pad)
        im = im.crop((left, top, right, bottom))

    side = max(im.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    ox = (side - im.size[0]) // 2
    oy = (side - im.size[1]) // 2
    canvas.paste(im, (ox, oy), im)
    canvas = canvas.resize((1024, 1024), Image.Resampling.LANCZOS)
    canvas.save(dest, "PNG")
    alpha = canvas.getchannel("A")
    transparent = sum(1 for p in alpha.getdata() if p == 0)
    print("wrote", dest.name, canvas.size, "transparent=", transparent)
