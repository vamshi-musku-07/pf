"""Draw crisp transparent filter icons matching Luma-style shapes."""
from PIL import Image, ImageDraw
import math
import os

OUT = r"C:\pff\play_flash_application\app\assets\images\events\filters"
os.makedirs(OUT, exist_ok=True)
SIZE = 512
PURPLE = (139, 92, 246, 255)
WHITE = (255, 255, 255, 255)


def blank():
    return Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))


def save(im, name):
    path = os.path.join(OUT, name)
    im.save(path, "PNG")
    opaque = sum(1 for p in im.getdata() if p[3] > 10)
    print(name, opaque)


def draw_clock():
    im = blank()
    d = ImageDraw.Draw(im)
    cx, cy = 256, 256
    r = 170
    # outer ring
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=WHITE, width=28)
    # center hub
    d.ellipse([cx - 16, cy - 16, cx + 16, cy + 16], fill=WHITE)
    # hour hand (up-left ~10)
    d.line([(cx, cy), (cx - 55, cy - 85)], fill=WHITE, width=26)
    # minute hand (up-right ~2)
    d.line([(cx, cy), (cx + 70, cy - 110)], fill=WHITE, width=22)
    return soft_pad(im)


def draw_morning():
    im = blank()
    d = ImageDraw.Draw(im)
    cx, cy = 256, 300
    # horizon line
    d.rounded_rectangle([90, 330, 422, 358], radius=12, fill=WHITE)
    # rising sun semicircle
    d.pieslice([140, 170, 372, 402], start=180, end=360, fill=WHITE)
    # cut bottom flat above horizon a bit - redraw horizon over
    d.rounded_rectangle([90, 330, 422, 358], radius=12, fill=WHITE)
    # rays
    for ang in (-70, -45, -20, 0, 20, 45, 70):
        rad = math.radians(ang - 90)
        x0 = cx + math.cos(rad) * 130
        y0 = cy - 40 + math.sin(rad) * 130
        x1 = cx + math.cos(rad) * 175
        y1 = cy - 40 + math.sin(rad) * 175
        d.line([(x0, y0), (x1, y1)], fill=WHITE, width=18)
    return soft_pad(im)


def draw_afternoon():
    im = blank()
    d = ImageDraw.Draw(im)
    cx, cy = 256, 256
    # sun disk
    d.ellipse([cx - 90, cy - 90, cx + 90, cy + 90], fill=WHITE)
    # rays
    for i in range(8):
        ang = math.radians(i * 45)
        x0 = cx + math.cos(ang) * 120
        y0 = cy + math.sin(ang) * 120
        x1 = cx + math.cos(ang) * 175
        y1 = cy + math.sin(ang) * 175
        # thick rounded ray via ellipse along line
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        d.ellipse([mx - 14, my - 28, mx + 14, my + 28], fill=WHITE)
        # rotate by redrawing as line with width
        d.line([(x0, y0), (x1, y1)], fill=WHITE, width=26)
    return soft_pad(im)


def draw_night():
    im = blank()
    d = ImageDraw.Draw(im)
    # crescent: big circle minus offset circle
    moon = blank()
    md = ImageDraw.Draw(moon)
    md.ellipse([110, 100, 370, 360], fill=WHITE)
    # subtract
    cut = Image.new("L", (SIZE, SIZE), 0)
    cd = ImageDraw.Draw(cut)
    cd.ellipse([175, 80, 435, 340], fill=255)
    moon.putalpha(ImageChops_subtract_alpha(moon, cut))
    im = Image.alpha_composite(im, moon)
    d = ImageDraw.Draw(im)
    # stars
    draw_star(d, 360, 150, 22)
    draw_star(d, 400, 230, 14)
    return soft_pad(im)


def ImageChops_subtract_alpha(moon, cut_mask):
    """Keep moon alpha where cut is black."""
    r, g, b, a = moon.split()
    # where cut is white, alpha -> 0
    from PIL import ImageChops

    inv = ImageChops.invert(cut_mask)
    new_a = ImageChops.multiply(a, inv)
    out = Image.merge("RGBA", (r, g, b, new_a))
    return out.split()[3] if False else out  # noqa - return full image via caller fix


def draw_star(d, cx, cy, r):
    pts = []
    for i in range(8):
        ang = math.radians(i * 45 - 90)
        rad = r if i % 2 == 0 else r * 0.38
        pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
    d.polygon(pts, fill=WHITE)


def draw_venue_any():
    im = blank()
    d = ImageDraw.Draw(im)
    # pin body + tip
    d.ellipse([96, 40, 416, 360], fill=PURPLE)
    d.polygon([(256, 470), (130, 280), (382, 280)], fill=PURPLE)
    # white building skyline inside pin
    d.rectangle([175, 175, 215, 255], fill=WHITE)
    d.rectangle([225, 125, 287, 255], fill=WHITE)
    d.rectangle([297, 175, 337, 255], fill=WHITE)
    # tiny windows (purple)
    for y in (145, 170, 195, 220):
        d.rectangle([240, y, 252, y + 12], fill=PURPLE)
        d.rectangle([262, y, 274, y + 12], fill=PURPLE)
    d.rectangle([185, 195, 197, 210], fill=PURPLE)
    d.rectangle([307, 195, 319, 210], fill=PURPLE)
    return soft_pad(im)


def draw_online():
    im = blank()
    d = ImageDraw.Draw(im)
    # camera body
    d.rounded_rectangle([90, 180, 340, 340], radius=36, fill=WHITE)
    # lens
    d.ellipse([130, 210, 230, 310], outline=(0, 0, 0, 0), width=0)
    # lens ring as hole
    lens = Image.new("L", (SIZE, SIZE), 0)
    ld = ImageDraw.Draw(lens)
    ld.ellipse([145, 220, 225, 300], fill=255)
    r, g, b, a = im.split()
    from PIL import ImageChops

    a = ImageChops.multiply(a, ImageChops.invert(lens))
    im = Image.merge("RGBA", (r, g, b, a))
    d = ImageDraw.Draw(im)
    # viewfinder on top
    d.rounded_rectangle([150, 140, 250, 185], radius=14, fill=WHITE)
    # lens barrel right
    d.polygon([(340, 210), (430, 175), (430, 345), (340, 310)], fill=WHITE)
    # small grip
    d.rounded_rectangle([280, 330, 330, 380], radius=12, fill=WHITE)
    return soft_pad(im)


def draw_inperson():
    im = blank()
    d = ImageDraw.Draw(im)
    # head
    d.ellipse([196, 70, 316, 190], fill=WHITE)
    # body
    d.rounded_rectangle([170, 195, 342, 430], radius=80, fill=WHITE)
    return soft_pad(im)


def soft_pad(im, pad=28):
    # ensure content has padding; already 512 canvas
    bbox = im.getbbox()
    if not bbox:
        return im
    cropped = im.crop(bbox)
    side = max(cropped.size) + pad * 2
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    ox = (side - cropped.size[0]) // 2
    oy = (side - cropped.size[1]) // 2
    canvas.paste(cropped, (ox, oy), cropped)
    return canvas.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


# Fix night crescent properly
def draw_night_fixed():
    im = blank()
    moon = blank()
    md = ImageDraw.Draw(moon)
    md.ellipse([110, 100, 380, 370], fill=WHITE)
    cut = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(cut).ellipse([185, 75, 445, 335], fill=255)
    r, g, b, a = moon.split()
    from PIL import ImageChops

    a = ImageChops.multiply(a, ImageChops.invert(cut))
    moon = Image.merge("RGBA", (r, g, b, a))
    im = Image.alpha_composite(im, moon)
    d = ImageDraw.Draw(im)
    draw_star(d, 370, 155, 24)
    draw_star(d, 410, 240, 15)
    return soft_pad(im)


# Fix clock - round line ends by drawing caps
def draw_clock_fixed():
    im = blank()
    d = ImageDraw.Draw(im)
    cx, cy = 256, 256
    r = 168
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=WHITE, width=30)
    # hands with round caps
    def hand(x1, y1, x2, y2, w):
        d.line([(x1, y1), (x2, y2)], fill=WHITE, width=w)
        rr = w // 2
        d.ellipse([x2 - rr, y2 - rr, x2 + rr, y2 + rr], fill=WHITE)
        d.ellipse([x1 - rr, y1 - rr, x1 + rr, y1 + rr], fill=WHITE)

    hand(cx, cy, cx - 50, cy - 90, 28)
    hand(cx, cy, cx + 75, cy - 115, 24)
    d.ellipse([cx - 18, cy - 18, cx + 18, cy + 18], fill=WHITE)
    return soft_pad(im)


def draw_morning_fixed():
    im = blank()
    d = ImageDraw.Draw(im)
    # sun semicircle
    d.pieslice([145, 155, 367, 377], start=200, end=340, fill=WHITE)
    # cleaner: full ellipse clipped by covering bottom
    sun = blank()
    sd = ImageDraw.Draw(sun)
    sd.ellipse([145, 140, 367, 362], fill=WHITE)
    # erase below horizon
    erase = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(erase).rectangle([0, 290, SIZE, SIZE], fill=255)
    r, g, b, a = sun.split()
    from PIL import ImageChops

    a = ImageChops.multiply(a, ImageChops.invert(erase))
    sun = Image.merge("RGBA", (r, g, b, a))
    im = Image.alpha_composite(im, sun)
    d = ImageDraw.Draw(im)
    # horizon
    d.rounded_rectangle([95, 286, 417, 318], radius=14, fill=WHITE)
    # rays above
    cx, cy = 256, 290
    for ang in (-65, -40, -15, 15, 40, 65):
        rad = math.radians(ang - 90)
        x0 = cx + math.cos(rad) * 125
        y0 = cy + math.sin(rad) * 125
        x1 = cx + math.cos(rad) * 175
        y1 = cy + math.sin(rad) * 175
        d.line([(x0, y0), (x1, y1)], fill=WHITE, width=20)
        rr = 10
        d.ellipse([x1 - rr, y1 - rr, x1 + rr, y1 + rr], fill=WHITE)
    return soft_pad(im)


def draw_afternoon_fixed():
    im = blank()
    d = ImageDraw.Draw(im)
    cx, cy = 256, 256
    d.ellipse([cx - 95, cy - 95, cx + 95, cy + 95], fill=WHITE)
    for i in range(8):
        ang = math.radians(i * 45)
        x0 = cx + math.cos(ang) * 125
        y0 = cy + math.sin(ang) * 125
        x1 = cx + math.cos(ang) * 185
        y1 = cy + math.sin(ang) * 185
        d.line([(x0, y0), (x1, y1)], fill=WHITE, width=28)
        rr = 14
        d.ellipse([x0 - rr, y0 - rr, x0 + rr, y0 + rr], fill=WHITE)
        d.ellipse([x1 - rr, y1 - rr, x1 + rr, y1 + rr], fill=WHITE)
    return soft_pad(im)


def draw_online_fixed():
    im = blank()
    d = ImageDraw.Draw(im)
    # body
    d.rounded_rectangle([85, 175, 335, 345], radius=40, fill=WHITE)
    # top viewfinder
    d.rounded_rectangle([145, 125, 255, 180], radius=16, fill=WHITE)
    # lens barrel
    d.polygon([(335, 205), (440, 165), (440, 355), (335, 315)], fill=WHITE)
    # lens hole
    hole = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(hole).ellipse([140, 215, 250, 325], fill=255)
    # also small inner ring keep? just hole
    r, g, b, a = im.split()
    from PIL import ImageChops

    a = ImageChops.multiply(a, ImageChops.invert(hole))
    im = Image.merge("RGBA", (r, g, b, a))
    # draw thin lens ring
    d = ImageDraw.Draw(im)
    d.ellipse([148, 223, 242, 317], outline=WHITE, width=10)
    return soft_pad(im)


if __name__ == "__main__":
    save(draw_clock_fixed(), "filter-time-any.png")
    save(draw_morning_fixed(), "filter-time-morning.png")
    save(draw_afternoon_fixed(), "filter-time-afternoon.png")
    save(draw_night_fixed(), "filter-time-night.png")
    save(draw_venue_any(), "filter-venue-any.png")
    save(draw_online_fixed(), "filter-venue-online.png")
    save(draw_inperson(), "filter-venue-inperson.png")
    print("done")
