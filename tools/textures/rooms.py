# Объёмные комнаты: снимок + карта глубины в метрах → атласы 4×N для марша луча в шейдере.
# python tools/textures/rooms.py [--look=папка]. Разметка — rooms_table.py, сырая глубина — depth_raw.py.
# Выход: shops, rooms (цвет), *_d (R — передний слой, G — задний слой, обратная глубина 0..1), *_b (цвет заднего слоя: что скрыто за предметами),
# src/art/rooms.json (размеры комнат). Камера снимка стоит в начале координат и смотрит внутрь, стекло — на расстоянии glass от неё.
import io
import json
import sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from PIL import Image
from rooms_table import SRC, SHEETS, SHOPS, ROOMS, THIN, NEAR, FLAT, crop

OUT = Path('assets/textures')
LOOK = next((a[7:] for a in sys.argv if a.startswith('--look=')), None)
(OUT / 'hi').mkdir(exist_ok=True)
READY = {}  # файлы пишутся разом в конце вместе с rooms.json: атлас и номера комнат меняются вместе


def keep(im, path, **o):
    b = io.BytesIO()
    im.save(b, 'WEBP', method=6, **o)
    READY[path] = b.getvalue()


def shifts(a):
    """Восемь соседей с повтором края."""
    p = np.pad(a, [(1, 1), (1, 1)] + [(0, 0)] * (a.ndim - 2), mode='edge')
    h, w = a.shape[:2]
    return [p[1 + dy:1 + dy + h, 1 + dx:1 + dx + w] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dx or dy]


def extent(a, n, f):
    for _ in range(n):
        a = f([a, *shifts(a)], axis=0)
    return a


def fit(m, q, rng):
    """Обратная глубина комнаты q = a·m + b. Мебель всегда ближе стен, поэтому ищем прямую, под которой почти нет точек."""
    m, q = m[::4, ::4].ravel(), q[::4, ::4].ravel()
    best = (-1, 0, 0)
    i, j = rng.integers(0, m.size, (2, 6000))
    for x, y in zip(i, j):
        if abs(m[x] - m[y]) < .08:
            continue
        a = (q[x] - q[y]) / (m[x] - m[y])
        if a <= 0:
            continue
        b = q[x] - a * m[x]
        r = (a * m + b - q) / q
        s = np.mean(np.abs(r) < .05) - 1.5 * np.mean(r < -.10)
        if s > best[0]:
            best = (s, a, b)
    return best


def holes(q, rgb, r):
    """Задний слой: за край ближнего предмета заводим продолжение того, что видно рядом с ним."""
    h, w = q.shape
    Y, X = np.mgrid[0:h, 0:w]
    # точка у края получает дальнего соседа, следующая — соседа своего соседа и так вглубь предмета
    val, sy, sx = q.copy(), Y.copy(), X.copy()
    got = np.zeros((h, w), bool)
    for n in range(r):
        near = shifts(np.dstack([val, sy, sx]))
        near = np.stack(near if n % 3 else [near[1], near[3], near[4], near[6]])  # чередуем круг и крест: край идёт округло
        k = np.argmin(near[..., 0], axis=0)[None, ..., None]
        b = np.take_along_axis(near, k, 0)[0]
        new = b[..., 0] < val * .90
        val, sy, sx, got = np.where(new, b[..., 0], val), np.where(new, b[..., 1], sy).astype(int), np.where(new, b[..., 2], sx).astype(int), got | new
    # цвет: ровное продолжение соседнего и половина зеркального рисунка, чтобы полки не обрывались мылом
    my, mx = np.clip(2 * sy - Y, 0, h - 1), np.clip(2 * sx - X, 0, w - 1)
    bad = q[my, mx] > val * 1.12
    mirror = rgb[np.where(bad, sy, my), np.where(bad, sx, mx)]
    a = np.where(got[..., None], np.dstack([val, rgb[sy, sx]]), np.dstack([q, rgb]))
    for _ in range(70):  # сглаживаем только внутри дыры; ближний предмет по краю в расчёт не берём
        sm, n = np.zeros_like(a), np.zeros((h, w, 1))
        for b in shifts(a):
            ok = (b[..., :1] < a[..., :1] * 1.10)
            sm += b * ok
            n += ok
        a = np.where(got[..., None], (sm + a) / (n + 1), a)
    fine = mirror.copy()
    for _ in range(12):
        fine = (np.sum(shifts(fine), axis=0) + fine) / 9
    back = np.where(got[..., None], a[..., 1:] + (mirror - fine) * .22, rgb)
    # нитки ближнего предмета, уцелевшие по его краю, из заднего слоя вон
    qb = np.where(got, np.minimum(a[..., 0], q), q)
    clean = extent(extent(qb, 3, np.min), 3, np.max)
    thin = (qb > clean * 1.08) & (extent(got.astype(np.uint8), 4, np.max) > 0)
    for _ in range(4):
        n = np.stack(shifts(np.where(thin, 0, 1)))[..., None]
        back = np.where(thin[..., None], np.sum(np.stack(shifts(back)) * n, axis=0) / np.maximum(n.sum(0), 1), back)
    return np.where(thin, clean, qb), back, got | thin


def cell(sheet, i, wall, vp, H, tx, close=None):
    C, R = SHEETS[sheet]
    im, raw = Image.open(SRC / f'{sheet}.webp').convert('RGB'), Image.open(SRC / f'{sheet}-d.png')
    b = crop(im, C, R, i)
    cw, ch = im.width / C, im.height / R
    ox, oy = b[0] - i % C * cw, b[1] - i // C * ch
    ty = tx * ch / cw
    rgb, m = np.asarray(im.crop(b), np.float32), np.asarray(raw.crop(b), np.float32) / 65535
    h, w = m.shape
    Y, X = np.mgrid[0:h, 0:w] + .5
    ax, ay = (X + ox - vp[0]) / cw * 2 * tx, (vp[1] - Y - oy) / ch * 2 * ty
    x0, y0, x1, y1 = wall
    zb = H / ((y1 - y0) / ch * 2 * ty)
    lo, hi, floor, ceil = [k * zb for k in ((vp[0] - x0) / cw * 2 * tx, (x1 - vp[0]) / cw * 2 * tx, (y1 - vp[1]) / ch * 2 * ty, (vp[1] - y0) / ch * 2 * ty)]
    qbox = np.maximum.reduce([np.full_like(m, 1 / zb), ax / hi, -ax / lo, ay / ceil, -ay / floor])
    if close:  # стены почти не видно: прямая через заднюю стену и ближний предмет
        m0, m1 = np.quantile(m, .03), np.quantile(m, .995)
        a = (1 / close - 1 / zb) / (m1 - m0)
        c, s = 1 / zb - a * m0, 0
    else:
        s, a, c = fit(m, qbox, np.random.default_rng(5))
    q = a * m + c
    # возле стен, пола и потолка глубина берётся точно по комнате: прямые остаются прямыми
    k = np.clip(((q - qbox) / qbox - FLAT.get((sheet, i), .05)) / .06, 0, 1)
    q = qbox + (np.maximum(q, qbox) - qbox) * k * k * (3 - 2 * k)
    # размытый моделью край предмета — к ближней или дальней стороне, иначе между ними натянется плёнка
    a0, a1 = extent(q, 2, np.min), extent(q, 2, np.max)
    q = np.where(a1 > a0 * 1.12, np.where(q > (a0 + a1) / 2, a1, a0), q)
    # нитки (ножки, канаты, листья) под углом рвутся в клочья: их место — на том, что за ними
    n = THIN.get((sheet, i), 0)
    op = extent(extent(q, n, np.min), n, np.max)
    q = np.where(q > op * 1.05, op, q)
    near = 1 / np.quantile(q, .995)
    q = np.minimum(q, 1 / near)
    # стекло стоит перед почти всеми предметами; что ближе — прижато к нему
    glass = .97 / np.quantile(q, NEAR.get((sheet, i), .97))
    near = max(near, glass)
    q = np.minimum(q, 1 / near)
    # дыры считаем вполовину мельче: они видны узкими полосками
    hh, hw = h // 2, w // 2
    small = lambda v, m: np.asarray(Image.fromarray(v.astype(np.float32)).resize((hw, hh), m))
    big = lambda v, m: np.asarray(Image.fromarray(v.astype(np.float32)).resize((w, h), m))
    # предмет для заднего слоя чуть толще: сглаженная кайма силуэта иначе остаётся на стене светлым призраком
    qs = small(q, 0)
    qs = np.where(extent(qs, 2, np.max) > qs * 1.12, extent(qs, 2, np.max), qs)
    qb, back, got = holes(qs, np.dstack([small(rgb[..., j], 1) for j in range(3)]), 68 if tx > .5 else 32)
    qb, got = np.minimum(big(qb, 2), q), big(got, 0) > .5
    qb = np.where(got, qb, q)
    back = np.where(got[..., None], np.dstack([big(back[..., j], 2) for j in range(3)]), rgb)
    norm = lambda v: np.clip((v - 1 / zb) / (1 / near - 1 / zb), 0, 1)
    # точка схода и края кадра в долях обрезанной картинки: u = u0 + x / z · ku
    info = dict(u0=(vp[0] - ox) / w, v0=1 - (vp[1] - oy) / h, ku=cw / (2 * tx * w), kv=ch / (2 * ty * h), near=near, glass=glass, back=zb, left=lo, right=hi, floor=floor, ceil=ceil)
    print(f'{sheet:8}{i}  глубина {zb:.1f} м, ширина {lo + hi:.1f}, ближний предмет {near:.2f}, глаз {floor:.2f}, на стенах {s:.0%}, закрыто {got.mean():.0%}, стекло {glass:.2f}', flush=True)
    return rgb, norm(q), norm(qb), back, info


def atlas(name, table, tx, size):
    rows = (len(table) + 3) // 4
    with Pool(6) as pool:
        out = dict(zip(table, pool.starmap(cell, [(*r[:5], tx, *r[5:]) for r in table.values()])))
    for full, W, H in ((True, *size), (False, size[0] // 2, size[1] // 2)):
        col, dep, bak = (np.zeros((H * rows, W * 4, 3), np.uint8) for _ in range(3))
        for i, key in enumerate(table):
            rgb, q, qb, back, _ = out[key]
            put = lambda a, mode: np.asarray(Image.fromarray(a).resize((W, H), mode))
            y, x = i // 4 * H, i % 4 * W
            col[y:y + H, x:x + W] = put(np.clip(rgb, 0, 255).astype(np.uint8), 3)
            bak[y:y + H, x:x + W] = put(np.clip(back, 0, 255).astype(np.uint8), 3)
            dep[y:y + H, x:x + W, 0], dep[y:y + H, x:x + W, 1] = (np.round(put(v.astype(np.float32), 0) * 255) for v in (q, qb))
        d = OUT / 'hi' if full else OUT
        keep(Image.fromarray(col), d / f'{name}.webp', quality=82 if full else 76)
        keep(Image.fromarray(dep), d / f'{name}_d.webp', lossless=True)
        keep(Image.fromarray(bak).resize((W * 2, H * rows // 2), 1), d / f'{name}_b.webp', quality=70)
        if LOOK and full:
            Image.fromarray(np.vstack([np.dstack([dep[..., 0]] * 3), np.dstack([dep[..., 1]] * 3), bak])).resize((W * 2, H * rows * 3 // 2)).save(f'{LOOK}/{name}-look.png')
    return {k: {a: round(float(b), 4) for a, b in v[4].items()} for k, v in out.items()}


if __name__ == '__main__':
    info = {'shops': atlas('shops', SHOPS, .62, (512, 352)), 'rooms': atlas('rooms', ROOMS, .40, (320, 432))}
    for f, b in READY.items():
        f.write_bytes(b)
    Path('src/art/rooms.json').write_text('{\n' + ',\n'.join(f' "{k}": {{\n' + ',\n'.join(f'  "{n}": {json.dumps(r)}' for n, r in v.items()) + '\n }' for k, v in info.items()) + '\n}\n', encoding='utf8', newline='\n')
