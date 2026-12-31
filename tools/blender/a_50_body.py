# a_50_body.py — кузов снаружи: carParked (припаркованная, одним куском) и carBody (сцена остановки, колёса и дверь отдельно). Перед — −z, низ шин y=0.
AXF, AXR, WR, ARCH = -1.33, 1.27, .305, .355
def top_y(z): return np.interp(z, [-2.20, -2.16, -2.05, -1.80, -1.02, -.3, 1.35, 1.55, 2.02, 2.14, 2.19], [.74, .80, .858, .893, .950, .962, .962, .952, .922, .895, .83])
def half_w(z): return np.interp(z, [-2.20, -2.12, -1.95, -1.4, -.6, 1.0, 1.9, 2.10, 2.19], [.775, .805, .822, .836, .840, .840, .828, .812, .780])
def low_y(z): return np.interp(z, [-2.20, -1.95, -1.7, 1.7, 1.95, 2.19], [.33, .24, .195, .195, .26, .35])
SECT = [(0, 0, 0, 0), (.78, 0, 0, 0), (.93, 0, .010, 0), (.975, 0, .055, 0), (.992, 0, .20, 0), (1.0, 0, .36, 0), (1.0, 1, 0, -.300), (.992, 1, 0, -.285), (.985, 1, 0, -.12), (.968, 1, 0, -.055), (.935, 1, 0, -.018), (.88, 1, 0, 0), (.70, 1, 0, .010), (.40, 1, 0, .016), (0, 1, 0, .020)]
SECT_LO = [SECT[i] for i in (0, 1, 3, 5, 6, 8, 9, 11, 12, 14)]
def body_pt(z, i, s, sect=None):
    fx, top, a, b = (sect or SECT)[i]
    lo, hi = low_y(z), top_y(z)
    y = hi + b if top else min(lo + a, hi - .32)
    return (s * fx * half_w(z), y, z)
def car_shell(p, zs, door=None, sect=SECT):
    """Борта, капот, багажник одной сеткой; арки вырезаны. door — узел двери: вырезает её из левого борта."""
    for s in (-1, 1):
        V = np.array([body_pt(z, i, s, sect) for z in zs for i in range(len(sect))])
        K, F = len(sect), []
        for j in range(len(zs) - 1):
            for i in range(K - 1):
                q = [j * K + i, j * K + i + 1, (j + 1) * K + i + 1, (j + 1) * K + i]
                q = q if s < 0 else q[::-1]
                F += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
        F = np.array(F)
        A = V[F]
        F = F[np.linalg.norm(np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]), axis=1) > 1e-7]
        A = V[F]
        if np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0])[:, 0].sum() * s < 0: F = F[:, ::-1]
        N = np.zeros_like(V); N[:, 0] = s
        for zc in (AXF, AXR):
            g = np.where(np.abs(V[:, 0]) > .5, np.hypot(V[:, 2] - zc, V[:, 1] - WR) - ARCH, .1)
            V, N, F, side, _ = cut_mesh(V, N, F, g)
            F = F[side > 0]
        inn = np.zeros(len(F), bool)
        if door and s < 0:
            inn = np.ones(len(F), bool)
            for f in (lambda V: V[:, 2] - DOOR[0], lambda V: DOOR[1] - V[:, 2], lambda V: V[:, 1] - .285, lambda V: -V[:, 0] - .76):
                V, N, F, side, src = cut_mesh(V, N, F, f(V))
                inn = inn[src] & (side > 0)
        p.add(V, F[~inn].tolist(), 'carPaint')
        if inn.any(): door.add(V, F[inn].tolist(), 'carPaint')
    for z, d in ((zs[0], -1), (zs[-1], 1)):                                                            # перед и зад
        q = [body_pt(z, i, 1, sect) for i in range(1, len(sect))] + [body_pt(z, i, -1, sect) for i in range(len(sect) - 2, 0, -1)]
        p.add(q, [list(range(len(q))) if d > 0 else list(range(len(q)))[::-1]], 'carPaint')
DOOR = (-.80, .255)

def house_ring(y, n, off=0.0):
    """План остекления на высоте y: лобовое, бока, заднее; скруглённые углы."""
    t = np.clip((y - .95) / .395, 0, 1)
    f, r = lerp(-1.00, -.33, t), lerp(1.56, 1.02, t)
    w = side_x(y) + .010 + off
    q = rrect(2 * w, r - f + 2 * off, lerp(.16, .12, t), n)
    return [(a, y, -b + (f + r) / 2) for a, b in q]
def greenhouse(p, n):
    p.loft('dashHard', [house_ring(y, n) for y in (.945, 1.14, 1.340)], False, False)
    # крыша с водостоком
    p.loft('carPaint', [house_ring(1.332, n, .004), house_ring(1.342, n, .016), house_ring(1.362, n, .010), [(x * .93, 1.392 - .012 * abs(x) ** 2, .36 + (z - .36) * .93) for x, _, z in house_ring(1.345, n)],
        [(x * .5, 1.408, .36 + (z - .36) * .5) for x, _, z in house_ring(1.345, n)]], True, True)
    p.loft('carPaint', [house_ring(.940, n, .012), house_ring(.962, n, .010), house_ring(.966, n, .001)], False, False)
    ys = np.linspace(.955, 1.345, 4)
    def post(s, z0, z1, w0, w1, o=.007):
        """Стойка: полоса краски по боковому стеклу."""
        R = [[(s * (side_x(y) + .010 + o), y, lerp(z0, z1, t) + u * lerp(w0, w1, t) / 2) for u in (-1, 1)] for t, y in zip(np.linspace(0, 1, 4), ys)]
        surf(p, 'carPaint', R, (0, 1.1, .3), True)
    for s in (-1, 1):
        post(s, DOOR[1] + .03, DOOR[1] + .03, .075, .070)
        post(s, 1.22, .87, .50, .22)
        R = []                                                                                         # стойка A: лента через угол
        for t, y in zip(np.linspace(0, 1, 4), ys):
            x = side_x(y) + .010
            f = lerp(-1.00, -.33, t)
            R.append([(s * (x - .125), y, f - .007), (s * (x - .045), y, f + .014), (s * (x - .010), y, f + .045), (s * (x + .007), y, f + .10), (s * (x + .007), y, f + .155)])
        surf(p, 'carPaint', R, (0, 1.1, .3), True)

def car_wheel(p, x, z, s, seg, rich):
    """Колесо: шина, стальной диск с колпаком; наружу — сторона s."""
    M = move(x, WR, z) @ rot(ry=90 * s)
    w = .092
    p.lathe('rubber', [(.19, -w), (.285, -w), (WR, -w + .025), (WR, w - .025), (.288, w), (.205, w + .002), (.195, w - .012)] if rich else [(WR, -w), (WR, w - .022), (.285, w), (.196, w)], seg=seg, axis='z', M=M, cap=False)
    P = [(.197, w - .012), (.190, w - .004), (.160, w - .022), (.105, w - .006), (.085, w + .006), (.0001, w + .010)] if rich else [(.198, w - .012), (.072, w + .003), (.0001, w + .004)]
    p.lathe('chrome', P, seg=seg, axis='z', M=M, cap=False)
    if rich:
        for i in range(10):
            with p.at(x + s * (w - .010), WR, z, ry=90 * s):
                with p.at(rz=i * 36): p.box('dashHard', .018, .034, .004, 0, .118, -.004, r=.001)
def arch_in(p, s, seg):
    """Тёмная ниша колеса и кромка арки."""
    A = np.linspace(-.32, PI + .32, seg)
    for zc in (AXF, AXR):
        x = float(half_w(zc))
        ring_ = lambda r, xx: [(s * xx, WR + r * math.sin(a), zc + r * math.cos(a)) for a in A]
        tosee(p, 'rubber', [ring_(ARCH, x * .996), ring_(ARCH, x - .26)], (s * (x - .1), WR, zc))
        p.add([(s * (x - .26), WR, zc), *ring_(ARCH, x - .26)], [[0, i, i + 1][:: s if s < 0 else 1] if s > 0 else [0, i + 1, i] for i in range(1, seg)], 'rubber')
def ends(p, rich):
    """Решётка, фары, фонари, бамперы, номера."""
    k = pick(1, 2) if rich else 1
    r_ = 1 if rich else 0                                                                            # у припаркованной фаски мелочи не видны
    p.box('dashHard', 1.44, .150, .030, 0, .575, -2.196, r=.010 * r_)
    if rich:
        for i in range(5): p.box('chrome', .74, .005, .008, 0, .598 + i * .025, -2.215, r=.002 * r_)
    for s in (-1, 1):
        p.box('chrome', .215, .128, .030, s * .560, .586, -2.205, r=.012 * r_, seg=k)
        p.box('cassette', .190, .104, .022, s * .560, .598, -2.216, r=.010 * r_, seg=k)
        p.box('cassette', .055, .110, .030, s * .728, .594, -2.180, r=.010 * r_)
        p.box('lampRed', .330, .130, .030, s * .585, .600, 2.188, r=.010 * r_, seg=k)
        if rich: p.box('cassette', .080, .060, .012, s * .480, .606, 2.202, r=.004 * r_); p.box('chrome', .345, .006, .020, s * .585, .728, 2.194, r=.002 * r_)
    for z, d in ((-2.215, -1), (2.205, 1)):                                                            # бамперы в пластике с хромом
        P = [(s_ * x, .405, z + d * o) for s_, x, o in ((-1, .80, -.32), (-1, .835, -.10), (-1, .80, .0), (-1, .55, .035), (1, .55, .035), (1, .80, .0), (1, .835, -.10), (1, .80, -.32))]
        o = [(-.030, -.070), (.022, -.062), (.030, -.030), (.030, .045), (.018, .062), (-.030, .066)]
        T = unit(np.gradient(np.array(P), axis=0))
        R = [[tuple(np.array(q) + np.cross((0, 1, 0), t) * -d * a * (1 if d > 0 else 1) + (0, b, 0)) for a, b in o] for q, t in zip(P, T)]
        p.loft('dashHard', R)
        if rich: p.box('chrome', 1.10, .010, .008, 0, .428, z + d * .062, r=.002 * r_)
    p.box('paperTag', .33, .150, .010, 0, .500, 2.224, r=.004 * r_)
    p.box('paperTag', .33, .110, .010, 0, .352, -2.286, r=.004 * r_)
def sides(p, rich):
    for s in (-1, 1):
        zs = [-.93, -.40, .30, .86]
        q = [(-.002, -.030), (.014, -.022), (.014, .022), (-.002, .030)]
        R = [[(s * (half_w(z) + a), .545 + b, z) for a, b in q] for z in ([-.93, .86] if not rich else [-.93, DOOR[0] - .01])]
        surf(p, 'rubber', R, (0, .545, 0), True)
        if rich: surf(p, 'rubber', [[(s * (half_w(z) + a), .545 + b, z) for a, b in q] for z in ([DOOR[1] + .01, .86] if s < 0 else [DOOR[0] + .01, DOOR[1] - .01])], (0, .545, 0), True)
        if rich and s > 0: surf(p, 'rubber', [[(s * (half_w(z) + a), .545 + b, z) for a, b in q] for z in (DOOR[1] + .01, .86)], (0, .545, 0), True)

@model('cabin')
def carParked(p):
    zs = [-2.20, -2.12, -1.90, -1.33, -.97, .9, 1.27, 1.62, 2.02, 2.13, 2.19]
    car_shell(p, zs, sect=SECT_LO)
    greenhouse(p, 2)
    ends(p, False)
    sides(p, False)
    for s in (-1, 1):
        arch_in(p, s, 8)
        for z in (AXF, AXR): car_wheel(p, s * .735, z, s, 12, False)
        p.box('dashHard', .10, .085, .05, s * .850, .975, -.70, r=0)
    p.box('rubber', 1.3, .02, 3.4, 0, .20, 0, r=0)                                                       # днище

@model('cabin')
def carParkedLo(p):
    """Припаркованная машина для телефона, до 700 треугольников: силуэт, размеры и начало carParked; круглые арки и колёса, невидимое снято."""
    zs = [-2.20, -2.12, -1.80, -.97, 1.40, 2.02, 2.13, 2.19]; SH = [(1.0, -.235), (.985, -.12), (.935, -.018)]
    def face(m, P, n):
        """Плоский многоугольник, лицом в сторону n."""
        k = sum((np.cross(np.subtract(P[i], P[0]), np.subtract(P[i + 1], P[0])) for i in range(1, len(P) - 1)), np.zeros(3))
        p.add(P if k @ np.array(n, float) > 0 else P[::-1], [list(range(len(P)))], m)
    side = lambda s, z, y: (s * float(half_w(z)) * lerp(.975, 1.0, min(1, max(0, (y - .25) / .35))), y, z)       # точка нижнего борта
    A = np.linspace(-.30, PI + .30, 9)                                                                   # арка от порога до порога
    for s in (-1, 1):
        P = [(-2.20, .33), (-1.95, .24)]                                                                 # борт одним многоугольником с двумя арками
        for zc in (AXF, AXR): P += [(zc - ARCH * math.cos(a), WR + ARCH * math.sin(a)) for a in A]
        P += [(1.95, .26), (2.19, .35)] + [(z, float(top_y(z)) + SH[0][1]) for z in zs[::-1]]
        face('carPaint', [side(s, z, y) for z, y in P], (s, 0, 0))
        c = lambda z, k: (s * float(half_w(z)) * SH[k][0], float(top_y(z)) + SH[k][1], z)
        for i in range(2):                                                                               # плечо борта
            for a, b in zip(zs[:-1], zs[1:]): face('carPaint', [c(a, i), c(b, i), c(b, i + 1), c(a, i + 1)], (s, .6, 0))
        for zc in (AXF, AXR):                                                                            # ниша и колесо
            x = float(half_w(zc)); arc = lambda xx, st=1, R=ARCH: [(s * xx, WR + R * math.sin(a), zc - R * math.cos(a)) for a in A[::st]]
            tosee(p, 'rubber', [[side(s, z, y) for _, y, z in arc(x)], arc(x - .24)], (s * (x - .1), WR, zc)); face('rubber', arc(x - .238, 2, ARCH * 1.1), (s, 0, 0))
            M = move(s * .735, WR, zc) @ rot(ry=90 * s); r_ = lambda r, w: [(r * math.cos(k * PI / 6), r * math.sin(k * PI / 6), w) for k in range(12)]
            V = r_(WR, -.092) + r_(WR, .072) + r_(.285, .092) + r_(.200, .086); N = lambda k: (k + 1) % 12
            F = [[a + k, a + N(k), a + 12 + N(k), a + 12 + k] for a in (0, 12, 24) for k in range(12) if a or 6 <= k]   # верх протектора скрыт в арке
            p.add(V, F, 'rubber', None, M); p.add(r_(.204, .084) + [(0, 0, .104)], [[k, N(k), 12] for k in range(12)], 'chrome', None, M)
        surf(p, 'rubber', [[(s * (float(half_w(z)) + a), .545 + b, z) for a, b in ((.018, -.026), (.003, .030))] for z in (-.93, .86)], (0, .545, 0), True)   # молдинг
        p.box('dashHard', .10, .085, .05, s * .850, .975, -.70, r=0)
        lamp = lambda m, x, y, w, h, z, d: face(m, [(x - w / 2, y, z), (x + w / 2, y, z), (x + w / 2, y + h, z), (x - w / 2, y + h, z)], (0, 0, d))
        lamp('chrome', s * .560, .586, .215, .128, -2.219, -1); lamp('cassette', s * .560, .598, .180, .104, -2.226, -1); lamp('lampRed', s * .585, .600, .330, .130, 2.218, 1); face('lampRed', [(s * .42, .730, 2.218), (s * .75, .730, 2.218), (s * .75, .734, 2.180), (s * .42, .734, 2.180)], (0, 1, 0))
        face('carPaint', [(s * .70, .945, -.97), (s * .70, .945, 1.40), c(1.40, 2), c(-.97, 2)], (0, 1, 0))   # подоконная полка
    for a, b in zip(zs[:-1], zs[1:]):                                                                     # капот и крышка багажника; под кабиной не видно
        c = lambda z, x: (x * float(half_w(z)) * .935, float(top_y(z)) + (-.018 if x else .020), z)
        for x in (-1, 0) if a != -.97 else (): face('carPaint', [c(a, x), c(b, x), c(b, x + 1), c(a, x + 1)], (0, 1, 0))
    for z, d in ((zs[0], -1), (zs[-1], 1)):                                                               # торцы
        t, w = float(top_y(z)), float(half_w(z)); H = [side(1, z, .33 if d < 0 else .35)[:2]] + [(k * w, t + b) for k, b in SH]
        face('carPaint', [(x, y, z) for x, y in H] + [(0, t + .02, z)] + [(-x, y, z) for x, y in H[::-1]], (0, 0, d))
    ring_ = lambda y, off=0.0: house_ring(y, 1, off)                                                      # остекление, крыша, стойки
    p.loft('dashHard', [ring_(.940), ring_(1.340)], False, False)
    p.loft('carPaint', [ring_(1.330, .012), ring_(1.362, .010), [(x * .90, 1.408, .36 + (z - .36) * .90) for x, _, z in ring_(1.345)]], False, True)
    for s in (-1, 1):
        g = lambda y, z: (s * (side_x(y) + .018), y, z)
        for z0, z1, w0, w1 in ((DOOR[1] + .03, DOOR[1] + .03, .080, .074), (1.22, .87, .50, .22)): face('carPaint', [g(.945, z0 - w0 / 2), g(.945, z0 + w0 / 2), g(1.340, z1 + w1 / 2), g(1.340, z1 - w1 / 2)], (s, 0, 0))
        surf(p, 'carPaint', [[(s * (side_x(y) - .115), y, f - .012), (s * (side_x(y) - .030), y, f + .030), (s * (side_x(y) + .018), y, f + .135)] for y, f in ((.915, -1.051), (1.340, -.33))], (0, 1.1, .3), True)
    face('dashHard', [(-.72, .575, -2.212), (.72, .575, -2.212), (.72, .725, -2.212), (-.72, .725, -2.212)], (0, 0, -1))   # решётка
    for z, d in ((-2.215, -1), (2.205, 1)):                                                               # бамперы
        BW = float(half_w(z - d * .2)) + .022; S = [(-.012, .335), (.030, .375), (.032, .455), (-.045, .462)]
        surf(p, 'dashHard', [[(x + math.copysign(a, x) * (abs(x) > .7), y, z + d * (o + a * (o > -.2))) for a, y in S] for x, o in ((-BW, -.32), (-BW, -.03), (-.70, .035), (.70, .035), (BW, -.03), (BW, -.32))], (0, .40, z - d * .5), True)
    for y, h, z, d in ((.500, .150, 2.232, 1), (.352, .110, -2.286, -1)): face('paperTag', [(-.165, y, z), (.165, y, z), (.165, y + h, z), (-.165, y + h, z)], (0, 0, d))
    face('rubber', [(-.65, .20, -1.7), (.65, .20, -1.7), (.65, .20, 1.7), (-.65, .20, 1.7)], (0, -1, 0))

def seam(p, s, pts):
    """Щель между панелями: тонкая тёмная линия по борту."""
    p.tube('rubber', [(s * (half_w(z) * f + .0004), y, z) for z, y, f in pts], .0034, 4, cap=False)
@model('cabin')
def carBody(p):
    zs = sorted({*np.linspace(-2.20, -1.95, 5).tolist(), *np.linspace(-1.80, 1.95, 22).tolist(), 2.02, 2.08, 2.14, 2.19})
    fl = p.node('doorFL', -.838, .60, DOOR[0])
    car_shell(p, zs, fl)
    greenhouse(p, pick(4, 8))
    ends(p, True)
    sides(p, True)
    n = pick(22, 40)
    for s in (-1, 1):
        arch_in(p, s, pick(16, 30))
        P = [(z, y, f) for z, y, f in ((DOOR[1], .945, .955), (DOOR[1], .84, .985), (DOOR[1], .62, 1), (DOOR[1], .40, .998), (DOOR[1], .27, .98))]
        if s > 0: seam(p, s, P); seam(p, s, [(DOOR[0], y, f) for _, y, f in P])
        seam(p, s, [(1.0 - .10 * t, y, f) for (_, y, f), t in zip(P[:3], (0, .2, 1))])
        if s > 0: p.box('chrome', .016, .024, .13, .846, .800, .12, r=.005)
        p.box('chrome', .016, .024, .13, s * .846, .800, .74, r=.005)
        p.tube('chrome', [(s * (side_x(.955) + .034), .966, z) for z in (DOOR[1] + .01 if s < 0 else -.76, 1.20)], .0045, 5)
        p.box('dashHard', .05, .035, .06, s * .790, .955, -.70, r=.010)
        if s > 0: car_mirror(p, s)
        for nm, z in (('wheelF', AXF), ('wheelR', AXR)):
            w = p.node(nm + 'LR'[s > 0], s * .735, WR, z)
            car_wheel(w, s * .735, z, s, n, True)
    p.box('rubber', 1.3, .02, 3.4, 0, .20, 0, r=0)
    # швы капота и багажника, замок, антенна, дворники
    for z, w in ((-1.05, .70), (1.62, .68)): p.tube('rubber', [(x * w, float(top_y(z)) + .0195 - .010 * x * x, z) for x in np.linspace(-1, 1, 7)], .003, 4, cap=False)
    for s in (-1, 1):
        p.tube('rubber', [(s * .690, float(top_y(z)) + .0098, z) for z in np.linspace(-2.10, -1.05, 6)], .003, 4, cap=False)
        p.tube('rubber', [(s * .675, float(top_y(z)) + .0100, z) for z in np.linspace(1.62, 2.12, 5)], .003, 4, cap=False)
    p.cyl('chrome', .014, .006, 0, .80, 2.186, seg=12, axis='z')
    p.tube('chrome', [(.735, .93, -1.12), (.74, 1.45, -1.05)], [.0026, .0012], 5)
    p.cyl('chrome', .012, .018, .735, .925, -1.12, seg=10)
    for x in (-.534, .082):                                                                                # дворники в покое, лежат вправо
        p.tube('dashHard', [(x, .966, -1.000), (x + .10, .975, -.990), (x + .30, .984, -.972)], .0055, 4)
        p.tube('rubber', [(x + .07, .980, -.962), (x + .29, .982, -.960), (x + .50, .984, -.956)], .0055, 4)
    p.rod('chrome', (-.45, .30, 2.14), (-.45, .295, 2.27), .022, seg=pick(12, 18), bev=.002)              # глушитель
    # дверь водителя: рамка, стекло, обивка; проём за ней тёмный, порог светлее
    x0 = -.838
    fl.box('chrome', .016, .024, .13, -.846, .800, .12, r=.005)
    fl.tube('chrome', [(-(side_x(.955) + .034), .966, z) for z in (-.76, DOOR[1] - .01)], .0045, 5)
    car_mirror(fl, -1)
    surf(fl, 'rubber', [[(-(half_w(z) + a), .545 + b, z) for a, b in ((-.002, -.030), (.014, -.022), (.014, .022), (-.002, .030))] for z in (DOOR[0] + .01, DOOR[1] - .01)], (0, .545, 0), True)
    a, b = DOOR[0] + .006, DOOR[1] - .006
    fl.add([(-.745, .290, a), (-.745, .290, b), (-.745, .955, b), (-.745, .955, a)], [[0, 1, 2, 3]], 'dash')   # обивка, лицом в салон
    fl.add([(-.745, .290, a), (-.828, .290, a), (-.828, .955, a), (-.745, .955, a)], [[3, 2, 1, 0]], 'carPaint')
    fl.add([(-.745, .290, b), (-.828, .290, b), (-.828, .955, b), (-.745, .955, b)], [[0, 1, 2, 3]], 'carPaint')
    fl.add([(-.745, .290, a), (-.745, .290, b), (-.828, .290, b), (-.828, .290, a)], [[0, 3, 2, 1][::-1]], 'carPaint')
    fl.box('dash', .05, .045, .42, -.722, .640, -.14, r=.015)
    # проём: пороги и тёмная глубина на 9 см внутрь
    for q in ([(-.70, .275, DOOR[0]), (-.70, .275, DOOR[1]), (-.70, .96, DOOR[1]), (-.70, .96, DOOR[0])],): p.add(q, [[3, 2, 1, 0]], 'rubber')
    p.add([(-.70, .285, DOOR[0]), (-.832, .285, DOOR[0]), (-.832, .285, DOOR[1]), (-.70, .285, DOOR[1])], [[0, 1, 2, 3][::-1]], 'carPaint')
    p.add([(-.70, .285, DOOR[0]), (-.832, .285, DOOR[0]), (-.80, .955, DOOR[0]), (-.70, .955, DOOR[0])], [[0, 1, 2, 3]], 'carPaint')
    p.add([(-.70, .285, DOOR[1]), (-.832, .285, DOOR[1]), (-.80, .955, DOOR[1]), (-.70, .955, DOOR[1])], [[3, 2, 1, 0]], 'carPaint')
def car_mirror(p, s):
    p.box('dashHard', .055, .024, .028, s * .800, .985, -.690, r=.008)
    p.hull('dashHard', [(-.760, s * .868, 1.012, .060, .040, 3), (-.745, s * .870, 1.012, .125, .082, 3), (-.700, s * .872, 1.012, .150, .100, 3.4), (-.688, s * .872, 1.012, .146, .096, 3.4)], 'z', pick(14, 22))
    p.panel('mirrorGlass', .128, .080, s * .872, 1.012, -.6868)
