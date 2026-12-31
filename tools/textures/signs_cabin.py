"""Рисунки вещиц в салоне: python -X utf8 tools/textures/signs_cabin.py → assets/textures/signs_cabin.webp (512×512, цвет).
Места (точки, верхний левый угол) повторены в src/decor/cabin.ts. Шрифты — signs_fonts."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
K = 3
S = 512
im = Image.new('RGB', (S * K, S * K), '#807a70')
d = ImageDraw.Draw(im)
F = lambda key, px: ImageFont.truetype(os.path.join(HERE, 'signs_fonts', key + '.ttf'), int(px * K))
rng = np.random.default_rng(86)


def rect(x, y, w, h, c, r=0):
    d.rounded_rectangle([x * K, y * K, (x + w) * K, (y + h) * K], radius=r * K, fill=c)


def text(x, y, s, key, px, c, a='mm'):
    d.text((x * K, y * K), s, font=F(key, px), fill=c, anchor=a)


def column(x, y, s, key, px, c, step=1.04):
    for i, ch in enumerate(s):
        text(x, y + i * px * step, ch, key, px, c)


# оберег: красная парча, золотая нить. Лицо 0,0 128×208, спина 128,0
for ox in (0, 128):
    rect(ox, 0, 128, 208, '#7d1a1e')
    for j in range(-1, 12):  # узор «сэйгайха»
        for i in range(-1, 6):
            cx, cy = ox + i * 26 + (13 if j % 2 else 0), j * 19 + 14
            for r in (13, 9, 5):
                if cx - r >= ox and cx + r <= ox + 128 and cy - r >= 0:
                    d.arc([(cx - r) * K, (cy - r) * K, (cx + r) * K, (cy + r) * K], 180, 360, fill='#9c3a2c', width=K)
    rect(ox + 38, 34, 52, 158, '#c9a24a', 3)
    rect(ox + 41, 37, 46, 152, '#641216', 2)
column(64, 58, '交通安全', 'brush', 34, '#ecc870', 1.08)
column(192, 90, '御守', 'brush', 38, '#ecc870', 1.4)
# наклейки двух кассет: 256,0 и 256,128, каждая 256×128
for y0, c, bar, line, ink, side, mins, title, sub in (
    (0, '#e9e0c8', '#c8552f', '#b9ad92', '#27324a', 'A', '60', '夏の海、帰り道', "'86.8"),
    (128, '#d9e2df', '#2f6f78', '#a9b6b2', '#3a2430', 'B', '46', 'ラジオ 深夜二時', 'vol. 3')):
    rect(256, y0, 256, 128, c)
    rect(256, y0, 256, 20, bar)
    text(276, y0 + 10, side, 'dela', 15, '#f4ecd6')
    text(492, y0 + 10, mins, 'osw', 14, '#f4ecd6', 'rm')
    for y in (48, 70, 92, 114):
        d.line([(268 * K, (y0 + y) * K), (500 * K, (y0 + y) * K)], fill=line, width=K)
    text(272, y0 + 46, title, 'brush', 25, ink, 'ls')
    text(272, y0 + 90, sub, 'marck', 24, ink, 'ls')
    # окошко с двумя катушками
    rect(326, y0 + 84, 116, 34, '#1c1a1e', 6)
    for cx, r in ((350, 14), (418, 9)):
        d.ellipse([(cx - r) * K, (y0 + 101 - r) * K, (cx + r) * K, (y0 + 101 + r) * K], fill='#3a2a22')
        d.ellipse([(cx - 6) * K, (y0 + 95) * K, (cx + 6) * K, (y0 + 107) * K], fill='#e6e0d2')
# гладкие краски: чёрный пластик, металл, шнур, тёмный пластик корпуса
for i, c in enumerate(('#141316', '#a8a8ac', '#e8dcc8', '#2b2620')):
    rect(144 + i * 28, 208, 28, 48, c)
# талон стоянки: 0,208 144×304
rect(0, 208, 144, 304, '#e8dcb4')
rect(0, 208, 144, 40, '#b8452e')
text(72, 228, '駐車券', 'm9', 25, '#f6eed2')
for i, (a, b) in enumerate((('入庫', '21:47'), ('階', 'B2'), ('番号', '0417'))):
    y = 276 + i * 38
    text(12, y, a, 'm5', 17, '#5c5038', 'lm')
    text(134, y, b, 'osw', 23, '#2c2a30', 'rm')
    d.line([(10 * K, (y + 18) * K), (134 * K, (y + 18) * K)], fill='#b6a67c', width=K)
text(72, 398, 'みなと駐車場', 'm9', 17, '#5c5038')
text(72, 420, '30分 200円', 'm5', 16, '#5c5038')
x = 14
while x < 128:
    w = int(rng.integers(1, 5))
    rect(x, 440, w, 50, '#2c2a30')
    x += w + int(rng.integers(2, 5))
# банка кофе: 144,256 368×256, оборачивается вокруг
rect(144, 256, 368, 256, '#3b2015')
rect(144, 256, 368, 34, '#d8a24a')
rect(144, 478, 368, 34, '#d8a24a')
for ox in (144, 328):
    d.ellipse([(ox + 48) * K, 304 * K, (ox + 136) * K, 392 * K], fill='#f0dca8')
    d.ellipse([(ox + 66) * K, 298 * K, (ox + 142) * K, 374 * K], fill='#3b2015')
    text(ox + 92, 420, 'よふかし', 'dela', 34, '#f0dca8')
    text(ox + 92, 456, 'COFFEE', 'osw', 24, '#d8a24a')
a = np.asarray(im.resize((S, S), Image.LANCZOS), np.float32)
a = np.clip(a * (1 + (rng.random((S, S, 1)) - .5) * .05), 0, 255).astype('uint8')  # зерно бумаги
p = os.path.join(HERE, '..', '..', 'assets', 'textures', 'signs_cabin.webp')
Image.fromarray(a).save(p, quality=88, method=6)
Image.fromarray(a).save(os.path.join(HERE, '..', '..', 'qa', 'tmp', 'decor-cabin.png'))
print(os.path.getsize(p) // 1024, 'КБ')
