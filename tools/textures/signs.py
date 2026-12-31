"""Атлас вывесок: python tools/textures/signs.py [--sheet]. Пишет assets/textures/signs.webp (1024), hi/signs.webp (2048),
src/decor/signs-data.ts и docs/SIGNS.md. Таблица — signs_table.py, шрифты — signs_font.py.

Цвета в атласе — не цвета, а роли, поэтому одна вывеска горит любым цветом района (линейные величины, NoColorSpace):
  R — свет основного цвета, G — белый свет, B — свет второго цвета пары. Чёрное не светится.
  свет = neon[hue][0] * R + white * G + neon[hue][1] * B, neon — из src/art/palette.json"""
import os
import sys
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
from signs_table import T

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
SS = 2  # рисуем вдвое крупнее атласа 2048
N = 2048
PAD = 8  # поле с каждой стороны: 8 точек между соседями в атласе 1024, для мип-уровней
rng = np.random.default_rng(1984)
fonts = {}


def font(key, px):
    k = (key, max(6, int(px)))
    if k not in fonts:
        fonts[k] = ImageFont.truetype(os.path.join(HERE, 'signs_fonts', key + '.ttf'), k[1])
    return fonts[k]


jp = lambda s: any(ord(c) > 0x2fff for c in s)
SMALL = set('ァィゥェォッャュョぁぃぅぇぉっゃゅょ')


# ——— маски: одноканальные картинки 0..255 ———
def glyph(c, key, w, h, vert, stroke=0):
    """Знак, вписанный в клетку w×h; крупное рисуем и ужимаем, чтобы узкие клетки давали узкие буквы."""
    im = Image.new('L', (max(1, int(w)), max(1, int(h))), 0)
    if c == ' ':
        return im
    px = 200
    f = font(key, px)
    a = Image.new('L', (px * 2, px * 2), 0)
    ImageDraw.Draw(a).text((px * .4, px * .3), c, font=f, fill=255, stroke_width=0)
    if c in 'ー' and vert:
        a = a.rotate(-90)
    b = a.getbbox()
    if not b:
        return im
    if c in '・、。':
        s = min(w, h) * .2
        g = a.crop(b).resize((int(s), int(s)), Image.LANCZOS)
        im.paste(g, (int((w - s) / 2), int((h - s) / 2)))
        return im
    g = a.crop(b)
    gw, gh = b[2] - b[0], b[3] - b[1]
    em = f.getlength('国') if jp(c) else px * .8
    # доля клетки: знак сохраняет свой размер относительно кегля, но не вылезает
    k = .94 / em
    tw, th = min(w * .98, gw * k * w), min(h * .98, gh * k * h)
    if not jp(c):
        r = min(w * .86 / gw, h * .86 / gh)
        tw, th = min(gw * r * 1.15, w * .9), gh * r
        if c in 'IJ1':
            tw = gw * r
    g = g.resize((max(1, int(tw)), max(1, int(th))), Image.LANCZOS)
    x, y = (w - tw) / 2, (h - th) / 2
    if c in SMALL and vert:
        x, y = w * .94 - tw, h * .16
    im.paste(g, (int(x), int(y)))
    return im


def column(mask, s, key, box, wide=1.15):
    """Строка сверху вниз."""
    x0, y0, x1, y1 = box
    u = sum(.42 if c == ' ' else .6 if c == '・' else 1 for c in s)
    ch = min((y1 - y0) / u, (x1 - x0) * 1.08)
    cw = min(x1 - x0, ch * wide)
    y = (y0 + y1 - ch * u) / 2
    for c in s:
        k = .42 if c == ' ' else .6 if c == '・' else 1
        g = glyph(c, key, cw, ch * k, True)
        mask.paste(g, (int((x0 + x1 - cw) / 2), int(y)), g)
        y += ch * k


def row(mask, s, key, box):
    """Строка слева направо; переносы — «|»."""
    x0, y0, x1, y1 = box
    ls = s.split('|')
    hh = (y1 - y0) / len(ls)
    for i, l in enumerate(ls):
        f = font(key, 220)
        a = Image.new('L', (int(f.getlength(l)) + 200, 480), 0)
        ImageDraw.Draw(a).text((100, 90), l, font=f, fill=255)
        b = a.getbbox()
        # высоту берём по кеглю, чтобы «ー» не раздувалась на всю вывеску
        ref = f.getbbox('国' if jp(l) else 'H' if key != 'marck' else 'Mg')
        gh = max(b[3] - b[1], (ref[3] - ref[1]))
        cy = 90 + (ref[1] + ref[3]) / 2
        t, d = min(b[1], cy - gh / 2), max(b[3], cy + gh / 2)
        a = a.crop((b[0], int(t), b[2], int(d)))
        k = min(hh * (1.25 if key == 'marck' else .96) / a.height, (x1 - x0) / a.width * 1.3)
        w, h = min(a.width * k, x1 - x0), a.height * k
        g = a.resize((max(1, int(w)), max(1, int(h))), Image.LANCZOS)
        mask.paste(g, (int((x0 + x1 - w) / 2), int(y0 + hh * i + (hh - h) / 2)), g)


def ratio(s, key):
    f = font(key, 100)
    r = f.getbbox('国' if jp(s) else 'H' if key != 'marck' else 'Mg')
    return max(f.getlength(l) for l in s.split('|')) / (r[3] - r[1])


def icon(size, name, t):
    """Рисунок линией толщиной t."""
    im = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(im)
    P = lambda *p: [(x * size, y * size) for x, y in p]
    ln = lambda *p: d.line(P(*p), fill=255, width=t, joint='curve')
    ov = lambda x, y, r, **k: d.ellipse([(x - r) * size, (y - r) * size, (x + r) * size, (y + r) * size], **k)
    if name == 'cross':
        d.rectangle(P((.38, .1), (.62, .9)), fill=255)
        d.rectangle(P((.1, .38), (.9, .62)), fill=255)
    elif name == 'moon':
        ov(.5, .5, .4, fill=255)
        ov(.66, .42, .34, fill=0)
    elif name == 'disc':
        ov(.5, .5, .42, outline=255, width=t)
        ov(.5, .5, .27, outline=255, width=max(1, t // 2))
        ov(.5, .5, .09, fill=255)
    elif name == 'glass':
        ln((.12, .14), (.88, .14), (.5, .52), (.12, .14))
        ln((.5, .52), (.5, .88))
        ln((.28, .9), (.72, .9))
        ov(.56, .26, .07, fill=255)
    elif name == 'note':
        ln((.38, .78), (.38, .16), (.8, .1), (.8, .7))
        ov(.28, .8, .12, fill=255)
        ov(.7, .72, .12, fill=255)
    elif name == 'fish':
        d.arc([.05 * size, .2 * size, .75 * size, 1.05 * size], 215, 325, fill=255, width=t)
        d.arc([.05 * size, -.05 * size, .75 * size, .8 * size], 35, 145, fill=255, width=t)
        ln((.68, .42), (.94, .2), (.94, .7), (.68, .4))
        ov(.22, .4, .035, fill=255)
    elif name == 'tape':
        d.rounded_rectangle(P((.03, .2), (.97, .8)), radius=size * .07, outline=255, width=t)
        ov(.32, .46, .1, outline=255, width=t)
        ov(.68, .46, .1, outline=255, width=t)
        ln((.26, .78), (.32, .66), (.68, .66), (.74, .78))
    elif name == 'star':
        a = [(.5 + .42 * r * np.sin(i * np.pi / 5), .52 - .42 * r * np.cos(i * np.pi / 5)) for i in range(10) for r in [1 if i % 2 == 0 else .42]]
        ln(*a, a[0], a[1])
    return im


# ——— слои света ———
def arr(m):
    return np.asarray(m, np.float32) / 255


def blur(m, r):
    return arr(m.filter(ImageFilter.GaussianBlur(r)))


def grow(m, r):
    """Утолщение (r > 0) размытием с порогом: гладкий край."""
    a = blur(m, abs(r))
    return Image.fromarray((np.clip((a - (.12 if r > 0 else .82)) * 9, 0, 1) * 255).astype('uint8'))


class Sign:
    def __init__(s, w, h, round_=False):
        s.w, s.h = w, h
        s.a = np.zeros((h, w, 3), np.float32)
        s.a += [.012, .012, .016]
        s.round = round_

    def mask(s):
        return Image.new('L', (s.w, s.h), 0)

    def put(s, m, col, k=1.0):
        """Перекрыть: непрозрачная краска."""
        m = arr(m)[..., None] * k if isinstance(m, Image.Image) else m[..., None] * k
        s.a = s.a * (1 - m) + np.array(col, np.float32) * m

    def add(s, m, col):
        s.a += (arr(m) if isinstance(m, Image.Image) else m)[..., None] * np.array(col, np.float32)

    def rect(s, box, r=0):
        m = s.mask()
        ImageDraw.Draw(m).rounded_rectangle(box, radius=r, fill=255)
        return m

    def inner(s, q):
        return s.rect([q, q, s.w - 1 - q, s.h - 1 - q], min(s.w, s.h) / 2 if s.round else q)

    def frame(s, q, t):
        return ImageChops.subtract(s.inner(q), s.inner(q + t))

    def lit(s, m, col, k=1.0):
        """Пластик, подсвеченный лампами-трубками изнутри: полосы, тёмные края, грязь снизу."""
        y, x = np.mgrid[0:s.h, 0:s.w].astype(np.float32)
        u, long_ = (x / s.w, y / s.h) if s.h > s.w else (y / s.h, x / s.w)
        L = max(s.w, s.h) / min(s.w, s.h)
        band = .8 + .2 * np.cos((u - .5) * 2 * np.pi * (1 if min(s.w, s.h) < 260 else 2)) + .05 * np.cos(long_ * L * 2 * np.pi)
        e = np.minimum(np.minimum(x, s.w - x), np.minimum(y, s.h - y)) / min(s.w, s.h)
        edge = .62 + .38 * np.clip(e / .16, 0, 1)
        dirt = Image.fromarray((rng.random((max(2, s.h // 24), max(2, s.w // 24))) * 255).astype('uint8')).resize((s.w, s.h), Image.BICUBIC)
        f = band * edge * (.93 + .07 * arr(dirt)) * (1 - .1 * (y / s.h) ** 4)
        ma = arr(m)[..., None]
        s.a = s.a * (1 - ma) + f[..., None] * np.array(col, np.float32) * k * ma

    def tube(s, m, col, t, core=1.0, halo=.3):
        """Неоновая трубка по маске толщиной около t: ореол, цветное стекло, белая сердцевина."""
        s.add(blur(m, t * 3.2), np.array(col) * halo)
        s.add(blur(m, t * 1.1), np.array(col) * halo * .7)
        s.put(m, np.array(col))
        s.add(np.clip((blur(m, max(1, t * .42)) - .62) * 2.6, 0, 1), np.array([.0, .85, .0]) * core)

    def ring(s, m, t):
        """Контур букв трубкой."""
        return ImageChops.subtract(grow(m, t * .9), m)


H, W, D = (1, 0, 0), (0, 1, 0), (0, 0, 1)
K0 = (.0, .0, .0)


def paint(rec, w, h):
    kind, st, fk, main, sub, _, _, ex = rec
    s = Sign(w, h, ex.get('shape') == 'round')
    m = min(w, h)
    q = max(2, int(m * .035))
    pad = m * (.13 if kind in 'blade' else .15)
    area = [pad, pad, w - pad, h - pad]
    if s.round:
        area = [m * .2, m * .2, w - m * .2, h - m * .2]
    if kind == 'lantern':
        return lantern(rec, s)
    body = s.inner(q)
    # подложка
    if st in ('box', 'bulb'):
        s.lit(body, (.62, .03, 0))
        ink, subbg, subink = W, (0, .85, 0), H
    elif st == 'white':
        s.lit(body, (.03, .72, 0))
        ink, subbg, subink = (.5, .0, 0), (.6, .0, 0), W
    elif st == 'ink':
        s.lit(body, (.62, .2, 0))
        ink, subbg, subink = K0, (0, 0, 0), (.3, .8, 0)
    elif st == 'dark':
        s.put(body, (.02, .025, .03))
        ink, subbg, subink = (.1, .85, 0), (0, 0, .7), W
    else:
        s.put(body, (.012, .014, .02))
        ink, subbg, subink = H, None, D
    if ex.get('stripe'):
        for a, b, c in ((.06, .15, H), (.17, .2, D), (.86, .93, H)):
            s.lit(ImageChops.multiply(body, s.rect([0, h * a, w, h * b])), np.array(c) * .8)
        area = [pad * 1.6, h * .24, w - pad * 1.6, h * .84]
    if st == 'bulb':
        lamps = s.mask()
        d = ImageDraw.Draw(lamps)
        step, r, e = m * .115, m * .03, m * .075
        nx, ny = int(round((w - 2 * e) / step)), int(round((h - 2 * e) / step))
        pts = [(e + (w - 2 * e) * i / nx, y) for i in range(nx + 1) for y in (e, h - e)] + [(x, e + (h - 2 * e) * i / ny) for i in range(1, ny) for x in (e, w - e)]
        s.put(ImageChops.subtract(body, s.inner(int(e * 2))), (.03, .0, .02))
        for x, y in pts:
            d.ellipse([x - r, y - r, x + r, y + r], fill=255)
        s.add(blur(lamps, r * 1.3), (0, .15, .8))
        s.put(lamps, (0, .8, .7))
        area = [m * .2, m * .2, w - m * .2, h - m * .2]
    if st == 'dark':
        s.lit(s.frame(int(m * .06), max(2, int(m * .03))), H, .95)
    if st in ('tube', 'line'):
        bt = max(3, int(m * .022))
        s.tube(s.frame(int(m * .065), bt), D if st == 'tube' else H, bt, .5, .22)
        s.put(s.frame(0, q), (.03, .03, .035))
    x0, y0, x1, y1 = area
    text, small, tiles = s.mask(), s.mask(), []
    vert = kind == 'blade' and not s.round or kind == 'stand' and not sub and jp(main)
    sf = 'm9' if jp(sub) else 'osw'
    if ex.get('ic') and not s.round:
        a = int((x1 - x0) * .9 if vert else (y1 - y0))
        im = icon(a, ex['ic'], max(3, int(a * .06)))
        ic = s.mask()
        ic.paste(im, (int((x0 + x1 - a) / 2), int(y0)) if vert else (int(x0), int(y0)))
        if st in ('tube', 'line'):
            s.tube(ic, D, max(3, a * .06), .8)
        else:
            s.put(ic, (0, .9, 0) if st in ('box', 'bulb') else (0, 0, .8) if st == 'dark' else H if st == 'white' else K0)
        if vert:
            y0 += a * 1.12
        else:
            x0 += a * 1.2
    if sub:
        two = len(sub) <= 2
        if vert:
            bw = x1 - x0
            hh = bw * (.62 if two else min(.56 * len(sub), 2.6))
            bx = [x0, y1 - hh, x1, y1]
            if subbg is not None:
                s.lit(s.rect([bx[0] - pad * .3, bx[1], bx[2] + pad * .3, bx[3]], m * .04), subbg)
            i = bw * .08
            (row if two else column)(small, sub, sf, [bx[0] + i, bx[1] + i, bx[2] - i, bx[3] - i])
            y1 -= hh + bw * .12
        else:
            hh = (y1 - y0) * (.36 if kind == 'stand' else .33)
            bx = [x0, y1 - hh, x1, y1]
            row(small, sub, sf, [bx[0], bx[1] + hh * .08, bx[2], bx[3]])
            y1 -= hh * 1.12
            if subbg is not None and kind == 'stand':
                s.lit(s.rect([x0 - pad * .3, bx[1], x1 + pad * .3, bx[3] + pad * .3], m * .04), subbg)
            else:
                subink = {'box': (0, .8, 0), 'bulb': (0, .5, .8), 'white': K0, 'ink': K0, 'dark': (0, 0, .85)}.get(st, D)
    if st == 'tile' and vert:
        n = len(main)
        ch = (y1 - y0) / n
        for i, c in enumerate(main):
            b = [x0 - pad * .5, y0 + ch * i + ch * .03, x1 + pad * .5, y0 + ch * (i + 1) - ch * .03]
            s.lit(s.rect(b, ch * .1), (0, .8, 0) if i % 2 == 0 else (.7, 0, 0))
            g = s.mask()
            cc = glyph(c, fk, (x1 - x0), ch * .86, True)
            g.paste(cc, (int(x0), int(y0 + ch * i + ch * .07)), cc)
            s.put(g, (.5, 0, 0) if i % 2 == 0 else W)
    else:
        (column if vert else row)(text, main, fk, [x0, y0, x1, y1])
        if st == 'tube':
            t = m * .03
            s.tube(grow(text, 2) if fk in ('m3', 'marck') else text, H, t, 1, .34)
        elif st == 'line':
            t = max(3, m * .024)
            s.put(text, (.16, .02, 0))
            s.tube(s.ring(text, t), H if 'hue' not in ex or kind != 'roof' else H, t, .9, .4)
        else:
            if fk == 'brush' and not s.round:  # кисть тонка для щита: жирнее, иначе вдали пропадает
                text = grow(text, m * .009)
            if st in ('box', 'bulb'):
                s.put(grow(text, m * .02), (.1, 0, 0), .8)
            s.put(text, ink)
    if sub:
        if st in ('tube', 'line'):
            s.tube(small, D, m * .014, .5, .3)
        else:
            s.put(small, subink)
    return s


def lantern(rec, s):
    w, h = s.w, s.h
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = x / w - .5, y / h
    glow = .45 + .55 * np.exp(-((v - .55) / .32) ** 2)
    ribs = .82 + .18 * np.abs(np.cos(v * np.pi * 11)) ** .5
    white = rec[1] == 'white'
    s.a = (glow * ribs)[..., None] * np.array((.2, .75, 0) if white else (.85, .06, 0), np.float32)
    t = s.mask()
    column(t, rec[3], rec[2], [w * .25, h * .13, w * .75, h * .88], 1.7)
    s.put(t, (.02, 0, 0) if white else (0, .85, 0), .95)
    caps = s.mask()
    d = ImageDraw.Draw(caps)
    d.rectangle([0, 0, w, h * .1], fill=255)
    d.rectangle([0, h * .91, w, h], fill=255)
    s.put(caps, (.01, .01, .01))
    return s


# ——— размеры и раскладка ———
BASE = {'blade': 88, 'fascia': 74, 'roof': 150, 'stand': 96, 'lantern': 104}


def shape(rec):
    """Ширина и высота в пикселях атласа 2048 до общего множителя."""
    kind, st, fk, main, sub, _, _, ex = rec
    b = BASE[kind]
    if ex.get('shape') == 'round':
        return 124, 124
    if kind == 'blade':
        u = sum(.42 if c == ' ' else .6 if c == '・' else 1 for c in main) * (1.02 if len(main) < 6 else .9)
        u += (.85 if ex.get('ic') else 0) + (0 if not sub else .62 if len(sub) <= 2 else min(.56 * len(sub), 2.6) + .1)
        return b, b * min(6.4, max(1.9, .26 + u * .76))
    if kind == 'stand':
        return b, b * (2.2 if not sub and jp(main) else 1.5)
    if kind == 'lantern':
        return b, b * 1.1
    r = ratio(main, fk) * (.7 if not sub else .64 if ex.get('stripe') else .5)
    if kind == 'fascia':
        return b * min(7, max(2.8, r + (.9 if ex.get('ic') else 0) + .4)), b
    n = main.count('|') + 1
    return b * min(3.3, max(1.9, r / n + (.8 if ex.get('ic') else 0) + .35)), b


def pack(sizes, n):
    """Skyline: самое низкое место, где помещается."""
    sky = [(0, 0, n)]
    out = {}
    for i in sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0])):
        w, h = sizes[i]
        best = None
        for j, (x, _, _) in enumerate(sky):
            if x + w > n:
                continue
            y = max(b for a, b, c in sky if a < x + w and a + c > x)
            if y + h <= n and (best is None or (y, x) < best):
                best = (y, x)
        if best is None:
            return None
        y, x = best
        out[i] = (x, y)
        new = [(x, y + h, w)]
        for a, b, c in sky:
            if a < x:
                new.append((a, b, min(c, x - a)))
            if a + c > x + w:
                k = max(a, x + w)
                new.append((k, b, a + c - k))
        sky = sorted(new)
    return out


def layout():
    raw = [shape(r) for r in T]
    lo, hi, good = .5, 1.4, None
    for _ in range(18):
        k = (lo + hi) / 2
        z = [(int(w * k / 4 + .5) * 4 + PAD * 2, int(h * k / 4 + .5) * 4 + PAD * 2) for w, h in raw]
        p = pack(z, N)
        if p:
            lo, good = k, (k, z, p)
        else:
            hi = k
    return good


k, sizes, place = layout()
atlas = np.zeros((N, N, 3), np.float32)
rows, fill = [], 0
for i, rec in enumerate(T):
    (x, y), (w, h) = place[i], sizes[i]
    fill += w * h
    cw, ch = w - PAD * 2, h - PAD * 2
    s = paint(rec, cw * SS, ch * SS)
    a = np.clip(s.a, 0, 1).reshape(ch, SS, cw, SS, 3).mean((1, 3))
    # поле вокруг — продолжение края: мип-уровни не подхватят соседа
    atlas[y:y + h, x:x + w] = np.pad(a, ((PAD, PAD), (PAD, PAD), (0, 0)), 'edge')
    X, Y = x + PAD, y + PAD
    mean = a.mean((0, 1))
    if rec[7].get('shape') == 'round':
        mean = mean * 1.27
    rows.append((rec, X / N, 1 - (Y + ch) / N, (X + cw) / N, 1 - Y / N, cw / ch, mean))
out = os.path.join(ROOT, 'assets', 'textures')
os.makedirs(os.path.join(out, 'hi'), exist_ok=True)
im = Image.fromarray((atlas * 255 + .5).astype('uint8'))
for size, p, q in ((N, os.path.join(out, 'hi', 'signs.webp'), 93), (N // 2, os.path.join(out, 'signs.webp'), 95)):
    (im if size == N else im.resize((size, size), Image.BOX)).save(p, quality=q, method=6, use_sharp_yuv=True)
    print(p.split('assets')[1], size, os.path.getsize(p) // 1024, 'КБ')
print(f'множитель {k:.3f}, заполнено {fill / N / N:.0%}, надписей {len(T)}')

# ——— данные для игры ———
f = lambda v, n=4: f'{v:.{n}f}'.rstrip('0').rstrip('.').replace('0.', '.', 1) if v else '0'
KIND = ['blade', 'fascia', 'roof', 'stand', 'lantern']
ts = ['// Пишет tools/textures/signs.py из signs_table.py. Руками не менять.',
      '// [вид, где, цвет ремесла или −1, форма (0 короб, 1 круг, 2 фонарик), мигает по природе (0/1/2), u0, v0, u1, v1, ширина/высота, средний свет: основной, белый, второй, пара (номер вертикальной того же заведения или −1), надпись]',
      'export type SignRow = [0 | 1 | 2 | 3 | 4, string, number, 0 | 1 | 2, 0 | 1 | 2, number, number, number, number, number, number, number, number, number, string];',
      'export const SIGN_ROWS: SignRow[] = [']
BL = [x[3] for x in T if x[0] == 'blade']
for rec, u0, v0, u1, v1, asp, mean in rows:
    kind, st, _, main, sub, where, _, ex = rec
    sh = 1 if ex.get('shape') == 'round' else 2 if kind == 'lantern' else 0
    bl = 2 if st == 'bulb' else 0
    title = (main.replace('|', ' ') + (' / ' + sub if sub else '')).replace("'", "\\'")
    ts.append(f"  [{KIND.index(kind)}, '{where}', {ex.get('hue', -1)}, {sh}, {bl}, {f(u0, 5)}, {f(v0, 5)}, {f(u1, 5)}, {f(v1, 5)}, {f(asp, 3)}, {f(mean[0], 3)}, {f(mean[1], 3)}, {f(mean[2], 3)}, {BL.index(ex['mate']) if 'mate' in ex else -1}, '{title}'],")
ts.append('];\n')
open(os.path.join(ROOT, 'src', 'decor', 'signs-data.ts'), 'w', encoding='utf-8', newline='\n').write('\n'.join(ts))

# ——— перечень с переводами ———
SH = {'s': 'лавка', 'k': 'магазинчик', 'b': 'бар', 'o': 'контора', 'l': 'вестибюль', 'h': 'жильё', 'g': 'гараж', 'H': 'гостиница', 'x': 'любой'}
DS = {'n': 'неон', 'l': 'переулки', 'd': 'центр', 'p': 'обычная'}
HEAD = {'blade': 'Вертикальные, торцом к улице (`blade`)', 'fascia': 'Плоские над входом (`fascia`)', 'roof': 'На крыше (`roof`)', 'stand': 'Штендеры (`stand`)', 'lantern': 'Бумажные фонарики (`lantern`)'}
md = [open(os.path.join(HERE, 'signs_doc.md'), encoding='utf-8').read().rstrip(), '']
for kd in KIND:
    md += ['## ' + HEAD[kd], '', '| № | Надпись | Подпись | Перевод | Где | Районы |', '|---|---|---|---|---|---|']
    for i, x in enumerate([x for x in T if x[0] == kd]):
        b, _, d = x[5].partition(':')
        md.append(f"| {i} | {x[3].replace('|', ' ')} | {x[4]} | {x[6]} | {', '.join(SH[c] for c in b)} | {', '.join(DS[c] for c in d) or 'все'} |")
    md.append('')
open(os.path.join(ROOT, 'docs', 'SIGNS.md'), 'w', encoding='utf-8', newline='\n').write('\n'.join(md))

if '--sheet' in sys.argv:  # проба: раскрасить условной палитрой
    import json
    neon = json.load(open(os.path.join(ROOT, 'src', 'art', 'palette.json'), encoding='utf-8'))['neon']
    lin = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32) ** 2.2
    pal, two = [lin(a) for a, _ in neon], [lin(b) for _, b in neon]
    prev = np.zeros_like(atlas)
    for i, rec in enumerate(T):
        (x, y), (w, h) = place[i], sizes[i]
        hue = rec[7].get('hue', i % 8)
        a = atlas[y:y + h, x:x + w]
        prev[y:y + h, x:x + w] = a[..., :1] * pal[hue] + a[..., 1:2] * np.array([1, .97, .92]) + a[..., 2:] * two[hue]
    p = os.path.join(ROOT, 'qa', 'tmp')
    os.makedirs(p, exist_ok=True)
    Image.fromarray((np.clip(prev, 0, 1) ** (1 / 2.2) * 255).astype('uint8')).save(os.path.join(p, 'decor-signs.png'))
