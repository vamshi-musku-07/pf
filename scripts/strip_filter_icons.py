from PIL import Image
import os

SRC = {
    "filter-time-any.png": r"C:\Users\eagle\.cursor\projects\c-pff\assets\filter-time-any-2.jpg",
    "filter-time-morning.png": r"C:\Users\eagle\.cursor\projects\c-pff\assets\filter-time-morning-2.jpg",
    "filter-time-afternoon.png": r"C:\Users\eagle\.cursor\projects\c-pff\assets\filter-time-afternoon-2.jpg",
    "filter-time-night.png": r"C:\Users\eagle\.cursor\projects\c-pff\assets\filter-time-night-2.jpg",
    "filter-venue-any.png": r"C:\Users\eagle\.cursor\projects\c-pff\assets\filter-venue-any-2.jpg",
    "filter-venue-online.png": r"C:\Users\eagle\.cursor\projects\c-pff\assets\filter-venue-online-2.jpg",
    "filter-venue-inperson.png": r"C:\Users\eagle\.cursor\projects\c-pff\assets\filter-venue-inperson-2.jpg",
}
OUT = r"C:\pff\play_flash_application\app\assets\images\events\filters"
os.makedirs(OUT, exist_ok=True)


def flood_bg_mask(im, thresh=242):
    w, h = im.size
    px = im.load()
    visited = [[False] * w for _ in range(h)]
    stack = [
        (0, 0),
        (w - 1, 0),
        (0, h - 1),
        (w - 1, h - 1),
        (w // 2, 0),
        (w // 2, h - 1),
        (0, h // 2),
        (w - 1, h // 2),
    ]
    bg = set()
    while stack:
        x, y = stack.pop()
        if x < 0 or y < 0 or x >= w or y >= h or visited[y][x]:
            continue
        visited[y][x] = True
        r, g, b, a = px[x, y]
        if r >= thresh and g >= thresh and b >= thresh:
            bg.add((x, y))
            stack.extend([(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)])
    return bg


def process_white_icon(src, keep_color=False):
    im = Image.open(src).convert("RGBA")
    w, h = im.size
    bg = flood_bg_mask(im, thresh=242)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sp = im.load()
    op = out.load()
    for y in range(h):
        for x in range(w):
            if (x, y) in bg:
                continue
            r, g, b, a = sp[x, y]
            brightness = (r + g + b) / 3
            if brightness >= 248 and max(r, g, b) - min(r, g, b) < 8:
                continue
            if keep_color:
                if brightness > 235 and abs(r - g) < 12 and abs(g - b) < 12:
                    alpha = int(max(0, min(255, (248 - brightness) * 8)))
                    if alpha < 8:
                        continue
                    op[x, y] = (r, g, b, alpha)
                else:
                    op[x, y] = (r, g, b, 255)
            else:
                darkness = 255 - brightness
                alpha = int(max(0, min(255, darkness * 2.4)))
                if alpha < 12:
                    continue
                op[x, y] = (255, 255, 255, alpha)
    bbox = out.getbbox()
    if bbox:
        pad = 24
        x0, y0, x1, y1 = bbox
        x0 = max(0, x0 - pad)
        y0 = max(0, y0 - pad)
        x1 = min(w, x1 + pad)
        y1 = min(h, y1 + pad)
        out = out.crop((x0, y0, x1, y1))
    side = max(out.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    ox = (side - out.size[0]) // 2
    oy = (side - out.size[1]) // 2
    canvas.paste(out, (ox, oy), out)
    canvas = canvas.resize((512, 512), Image.Resampling.LANCZOS)
    return canvas


for name, src in SRC.items():
    keep = name == "filter-venue-any.png"
    result = process_white_icon(src, keep_color=keep)
    dest = os.path.join(OUT, name)
    result.save(dest, "PNG")
    opaque = sum(1 for p in result.getdata() if p[3] > 10)
    print(name, "saved opaque", opaque, "size", result.size)

print("done")
