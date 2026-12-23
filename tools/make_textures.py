"""Redraws the pack artwork at high resolution from brand/ sources. Run: python tools/make_textures.py"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np, os
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
p = lambda *a: os.path.join(R, *a)
F = lambda fam, w, s: ImageFont.truetype(p('node_modules/@fontsource', fam, 'files', f'{fam}-latin-{w}-normal.woff'), s)
PURPLE, INK, GOLD, CREAM = (62, 30, 104), (59, 31, 92), (176, 128, 40), (248, 240, 226)

# --- logo: white background -> alpha
logo = np.asarray(Image.open(p('brand/logo.png')).convert('RGB')).astype(float) / 255
em = logo[285:845, 130:600]
a = np.clip((1 - em.min(2)) / .72, 0, 1)
rgb = np.clip((em - (1 - a[..., None])) / np.maximum(a[..., None], 1e-3), 0, 1)
def img(rgb, a): return Image.fromarray((np.dstack([rgb, a]) * 255).astype('uint8'), 'RGBA')
emblem = img(rgb, a)
gold = (rgb[..., 0] > rgb[..., 2] + .08)
light = np.where(gold[..., None], np.array([.87, .7, .4]), np.array([.985, .955, .9]))
emblem_l = img(light, a)
emblem.save(p('public/img/emblem.webp'), quality=92)
emblem_l.save(p('public/img/emblem-light.webp'), quality=92)
fav = Image.new('RGBA', (560, 560)); fav.paste(emblem, (45, 0), emblem); fav.resize((128, 128), Image.LANCZOS).save(p('public/favicon.png'))

def text(d, cx, y, s, font, fill, track=0):
    ws = [d.textlength(c, font=font) for c in s]
    x = cx - (sum(ws) + track * (len(s) - 1)) / 2
    for c, w in zip(s, ws):
        d.text((x, y), c, font=font, fill=fill, anchor='ls'); x += w + track
def put(im, e, cx, y, w):
    e = e.resize((w, round(e.height * w / e.width)), Image.LANCZOS); im.paste(e, (round(cx - w / 2), y), e)
def sprig(d, x, y, dx, dy, n, s, col, w=2):
    """a simple leafy line, like the vine on the pack"""
    pts = [(x + dx * i / n + np.sin(i * .9) * s * .35, y + dy * i / n) for i in range(n + 1)]
    d.line(pts, fill=col, width=w, joint='curve')
    ang = np.arctan2(dy, dx)
    for i, (px, py) in enumerate(pts[1:]):
        for sd in (-1, 1):
            t = ang + sd * .75; L = s * (1 - .5 * i / n)
            tip = (px + np.cos(t) * L, py + np.sin(t) * L)
            m = ((px + tip[0]) / 2, (py + tip[1]) / 2); n_ = (-np.sin(t) * L * .2, np.cos(t) * L * .2)
            d.line([(px, py), (m[0] + n_[0], m[1] + n_[1]), tip, (m[0] - n_[0], m[1] - n_[1]), (px, py)], fill=col, width=w)

# --- front, 1024 x 1880
W, H = 1024, 1880
f = Image.new('RGB', (W, H), PURPLE); d = ImageDraw.Draw(f)
vine = (128, 92, 98)
for x in (62, W - 62): sprig(d, x, 1440, 0, -1230, 26, 46, vine)
S = 2
def arch(inset):
    m = Image.new('L', (W * S, H * S)); q = ImageDraw.Draw(m); L = []
    top, sh, bot = 62 + inset, 215, 1475 - inset
    for t in np.linspace(0, 1, 60): L.append((330 - 150 * t ** 1.6 + inset * .3, top + 0 * t + (sh - 62) * (t ** 2.2) * .8))
    x1, y1 = L[-1]
    for t in np.linspace(0, 1, 60)[1:]: L.append((x1 + (100 + inset - x1) * (1 - (1 - t) ** 1.9), y1 + (bot - y1) * t))
    pts = L + [(W - x, y) for x, y in reversed(L)]
    q.polygon([(x * S, y * S) for x, y in pts], fill=255)
    return m.resize((W, H), Image.LANCZOS)
f.paste((196, 150, 72), (0, 0), arch(0))
panel = Image.new('RGB', (W, H), CREAM)
src = Image.open(p('brand/pack-reference.webp')).convert('RGB')
x0, y0, ww, hh = 100, 960, 824, 520
quad = (180, 572, 180, 827, 596, 808, 596, 553)
sc = src.transform((ww, hh), Image.QUAD, quad, Image.BICUBIC).filter(ImageFilter.UnsharpMask(3, 90, 2))
yy, xx = np.mgrid[0:hh, 0:ww]
fade = np.clip((yy - 118) / 60, 0, 1); ears = np.clip((xx - 706) / 12, 0, 1) * np.clip((yy - 20) / 30, 0, 1)
panel.paste(sc, (x0, y0), Image.fromarray((np.maximum(fade, ears) * 255).astype('uint8')))
f.paste(panel, (0, 0), arch(7))
d.rectangle((60, 1474, W - 60, 1480), fill=(196, 150, 72))
c = W // 2
put(f, emblem, c, 118, 258)
text(d, c, 505, 'PURPLE', F('cormorant', 700, 104), INK, 26)
text(d, c, 570, 'WHEAT', F('cormorant', 700, 62), GOLD, 32)
text(d, c, 625, 'WHOLESOME, THE PURPLE WAY.', F('jost', 500, 25), INK, 5)
text(d, c, 742, 'STONE GROUND', F('cormorant', 700, 60), GOLD, 6)
text(d, c, 912, 'ATTA', F('cormorant', 700, 226), INK, 6)
text(d, c, 985, '100% WHOLE WHEAT FLOUR', F('jost', 500, 31), INK, 4)
for s in (-1, 1): d.line((c + s * 262, 975, c + s * 318, 975), fill=GOLD, width=3)
d.rectangle((790, 232, 836, 278), outline=(20, 120, 60), width=4); d.ellipse((802, 244, 824, 266), fill=(20, 120, 60))
G = (214, 172, 98)
for i, (t1, t2) in enumerate([('STONE GROUND', 'FOR BETTER NUTRITION'), ('RICH IN', 'DIETARY FIBER'), ('NATURAL GOODNESS', 'PRESERVED'), ('NO', 'ADDITIVES')]):
    x = 172 + i * 227; y = 1560
    d.ellipse((x - 38, y - 38, x + 38, y + 38), outline=G, width=3)
    if i == 0: d.ellipse((x - 20, y - 4, x + 20, y + 16), outline=G, width=3); d.ellipse((x - 14, y - 16, x + 14, y - 2), outline=G, width=3)
    elif i == 3: d.line((x - 16, y - 16, x + 16, y + 16), fill=G, width=4); d.line((x + 16, y - 16, x - 16, y + 16), fill=G, width=4)
    else: sprig(d, x, y + 24, 0, -40, 3 + i, 17, G, 3)
    for j, t in enumerate((t1, t2)): text(d, x, 1630 + j * 25, t, F('jost', 500, 18), CREAM, .5)
text(d, c, 1716, 'NET WEIGHT', F('jost', 500, 26), CREAM, 2)
text(d, c, 1790, '5 kg', F('cormorant', 700, 82), G, 1)
sprig(d, 390, 1768, -150, 10, 6, 34, G, 3); sprig(d, 634, 1768, 150, 10, 6, 34, G, 3)
def seal(im):
    q = ImageDraw.Draw(im)
    for y in range(8, 60, 13): q.line((0, y, im.width, y), fill=(44, 19, 78), width=4); q.line((0, y + 4, im.width, y + 4), fill=(92, 58, 140), width=2)
seal(f); f.save(p('public/img/pack-front.webp'), quality=90)

# --- side, 480 x 1880
s = Image.new('RGB', (480, H), PURPLE); d = ImageDraw.Draw(s); c = 240
put(s, emblem_l, c, 420, 200)
text(d, c, 730, 'PURPLE', F('cormorant', 700, 70), CREAM, 12); text(d, c, 786, 'WHEAT', F('cormorant', 700, 44), G, 18)
text(d, c, 846, 'WHOLESOME,', F('jost', 500, 26), CREAM, 2); text(d, c, 880, 'THE PURPLE WAY.', F('jost', 500, 26), CREAM, 2)
d.line((80, 925, 400, 925), fill=G, width=2); text(d, c, 985, 'OUR PROMISE', F('jost', 500, 30), G, 2)
for i, ls in enumerate([('Carefully sourced', 'premium wheat'), ('Stone ground for', 'wholesome nutrition'), ('Hygienically', 'packed with care'), ('Good for you,', 'good for the planet')]):
    y = 1070 + i * 115; d.ellipse((72, y - 30, 132, y + 30), outline=G, width=3); sprig(d, 102, y + 18, 0, -32, 3, 13, G, 2)
    for j, t in enumerate(ls): d.text((156, y - 6 + j * 32), t, font=F('jost', 400, 28), fill=CREAM, anchor='ls')
for k in range(-3, 4): sprig(d, c, 1850, k * 58, -260 + abs(k) * 45, 7, 38, G, 2)
seal(s); s.save(p('public/img/pack-side.webp'), quality=88)

# --- share image
og = Image.new('RGB', (1200, 630), CREAM); ff = f.resize((310, 569), Image.LANCZOS); og.paste(ff, (800, 30))
put(og, emblem, 400, 90, 210); d = ImageDraw.Draw(og)
text(d, 400, 440, 'PURPLE', F('cormorant', 700, 92), INK, 22); text(d, 400, 500, 'WHEAT', F('cormorant', 700, 54), GOLD, 28)
text(d, 400, 560, 'WHOLESOME, THE PURPLE WAY.', F('jost', 500, 24), INK, 5)
og.save(p('public/img/share.jpg'), quality=88)
sheet = Image.new('RGB', (1560, 1880), (90, 90, 90)); sheet.paste(f, (0, 0)); sheet.paste(s, (1060, 0))
import sys
if len(sys.argv) > 1: sheet.resize((780, 940)).save(sys.argv[1])
