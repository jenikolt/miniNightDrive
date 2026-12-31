# a_26_sleeve.py — рукав куртки (кости upper, fore) и наручные часы. Рука выпрямлена по +z: запястье 0, локоть .27, плечо .56.
CUFF0, CUFF1, SEND = .050, .104, .66   # край манжеты, её верх, глухой конец за плечом

def grid(p, mat, f, us, vs, inner=False, uv=None, nr=True):
    """Трубчатая поверхность f(θ, z) → точка; нормали считаются по самой функции, складки видны и на редкой сетке."""
    U, W = np.meshgrid(us, vs)
    P = f(U, W)
    e = 1e-3
    N = unit(np.cross(f(U + e, W) - f(U - e, W), f(U, W + e) - f(U, W - e)))
    K, F, T = len(us), [], []
    UV = np.stack([U * .05, W], -1) if uv is None else uv(U, W)
    for j in range(len(vs) - 1):
        for i in range(K - 1):
            q = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]
            F.append([a * K + b for a, b in q]); T.append([tuple(UV[a, b]) for a, b in q])
    V, N = P.reshape(-1, 3), N.reshape(-1, 3)
    c = P.mean(1, keepdims=True)
    sg = 1 if np.einsum('ijk,ijk->', N.reshape(P.shape), P - c) > 0 else -1
    if inner: sg = -sg
    N = N * sg
    q = V[F[len(F) // 2]]
    if np.cross(q[1] - q[0], q[2] - q[0]) @ N[F[len(F) // 2][0]] < 0: F, T = [a[::-1] for a in F], [a[::-1] for a in T]
    return p.add(V, F, mat, T, None, N if nr else None)

def sleeve_shape(t, z):
    """Ткань от манжеты до плеча: полуоси и складки. t — угол (0 — +x, π/2 — +y)."""
    c, s = np.cos(t), np.sin(t)
    a = np.interp(z, [.09, .115, .16, .24, .30, .42, .56, .62, .66], [.0385, .0450, .0500, .0530, .0530, .0490, .0540, .0525, .0450])
    b = np.interp(z, [.09, .115, .16, .24, .30, .42, .56, .62, .66], [.0315, .0385, .0450, .0505, .0520, .0500, .0570, .0555, .0480])
    cy = -np.interp(z, [.10, .18, .27, .40, .6], [0, .0035, .0025, .0050, .003])                       # ткань провисает
    # сборка у манжеты, косые складки предплечья, гармошка на сгибе локтя (сверху), заломы плеча
    k = ss(.100, .125, z)
    # складка нигде не замыкается в кольцо: она косая (фаза набегает по кругу) и гаснет на своей доле окружности, иначе рукав похож на гусеницу
    part = lambda a, w: ss(-.25, .85, np.sin(t + a + w))
    q1 = np.sin(z * 190 + 2 * t + .8 * np.sin(2 * t + z * 30)) * .0030 * k * (1 - ss(.125, .200, z)) * part(-1.2, z * 38)
    q2 = np.sin(z * 58 + 2 * t + 1.1 * np.sin(2 * t + z * 14)) * .0024 * ss(.12, .19, z) * (1 - .5 * ss(.40, .55, z)) * (.55 + .45 * np.sin(t + 2.6 + z * 9))
    up = .5 + .5 * s
    q3 = np.sin((z - .27) * 175 + 1.6 * c) * .0036 * np.exp(-((z - .27) / .045) ** 2) * up ** 2
    q4 = np.sin(z * 34 - 2 * t + 1.9) * .0040 * ss(.32, .42, z) * (.6 + .4 * np.cos(t - .7 + z * 6))
    q5 = (np.sin(z * 98 - 3 * t + .8 * np.sin(2 * t - z * 22)) * part(1.3, -z * 17) + .8 * np.sin(z * 86 + 2 * t + 1.7) * part(-1.9, z * 13)) * .0030 * ss(.300, .345, z)
    q = q1 + q2 + q3 + .6 * q4 + q5 - .35 * np.abs(q1) - .3 * np.abs(q2) - .35 * np.abs(q5)                                         # гребни острее впадин
    q = q - .0028 * np.exp(-((z - .1045) / .0022) ** 2)                                                 # строчка у манжеты
    return np.stack([(a + q) * c, cy + (b + q) * s, z], -1)
def cuff_shape(t, z):
    c, s = np.cos(t), np.sin(t)
    k = (z - CUFF0) / (CUFF1 - CUFF0)
    a, b = .0375 + .0022 * k, .0302 + .0026 * k
    r = .0011 * np.sin(2 * t + 1.1 + z * 20) - .0010 * np.exp(-((z - CUFF0 - .0065) / .0011) ** 2) - .0010 * np.exp(-((z - CUFF1 + .0065) / .0011) ** 2)
    r = r - .0022 * ss(.0045, 0, z - CUFF0) - .0022 * ss(.0045, 0, CUFF1 - z)
    return np.stack([(a + r) * c, (b + r) * s, z], -1)
def cuff_in(t, z):
    q = cuff_shape(t, np.full_like(z, CUFF0 + .02))
    k = 1 - ss(CUFF0 + .004, CUFF0, z) * .0 - .06 * ss(CUFF0, CUFF0 + .05, z)
    return np.stack([q[..., 0] * .935 * k, q[..., 1] * .92 * k, z], -1)

@model('hands')
def sleeve(p):
    n = pick(18, 44)
    us = np.linspace(0, 2 * PI, n + 1) - PI / 2
    L = np.concatenate([np.linspace(.0995, .135, pick(6, 16)), np.linspace(.135, .215, pick(9, 28))[1:], np.linspace(.215, .325, pick(11, 30))[1:],
        np.linspace(.325, .60, pick(19, 48))[1:], [.63, SEND]])
    grid(p, 'sleeve', sleeve_shape, us, L)
    a = sleeve_shape(us[:-1], np.full(n, SEND))
    p.add(np.vstack([a, a.mean(0) + (0, 0, .012)]), [[i, (i + 1) % n, n] for i in range(n)], 'sleeve')      # глухой конец
    vs = np.array(pick([0, .0022, .0065, .016, .038, .0475, .0518, .054], [0, .0008, .0022, .0042, .0055, .0065, .0075, .010, .02, .03, .04, .044, .0465, .0475, .0485, .0505, .0522, .054])) + CUFF0
    grid(p, 'cuff', cuff_shape, us, vs)
    # торец и изнанка манжеты: ткань уходит внутрь до z=.125
    A, B = cuff_shape(us, np.full(n + 1, CUFF0)), cuff_in(us, np.full(n + 1, CUFF0 + .0012))
    p.add(np.vstack([A, B]), [[i, i + 1, n + 1 + i + 1, n + 1 + i][::-1] for i in range(n)], 'cuff')
    grid(p, 'cuff', cuff_in, us, np.array([CUFF0 + .0012, CUFF0 + .02, .125]), inner=True)
    # планка с пуговицей на наружной стороне
    t0 = -.35
    c = cuff_shape(np.array(t0), np.array(CUFF0 + .027))
    d = nrm((c[0] / .0375 ** 2, c[1] / .0302 ** 2, 0))
    q = Vector((0, 1, 0)).rotation_difference(Vector(d)).to_matrix().to_4x4()
    p.lathe('cuff', [(.0062, 0), (.0066, .0008), (.0060, .0017), (.0045, .0012), (.0001, .0012)], seg=pick(10, 20), M=Matrix.Translation(c - d * .0002) @ q, cap=False)
    p.rig = Rig().bone('upper', None, (0, 0, .56), np.eye(3)).bone('fore', 'upper', (0, 0, .27), np.eye(3))
    V = np.vstack(p.v)
    w = ss(.27 - .050, .27 + .050, V[:, 2])
    p.wv, p.ww = V, np.stack([w, 1 - w], 1)

@model('hands')
def watch(p):
    """Часы на ЛЕВОЕ запястье (не зеркалить): тыл руки +y, большой палец у +x. 12 часов к +x, 3 часа к пальцам (−z)."""
    zc, w = .032, .0185
    n = pick(28, 56)
    A = np.arange(n) * 2 * PI / n
    def ray(z, a):
        P = np.stack([np.zeros(n), np.full(n, -.001), np.full(n, z)], 1)
        D = np.stack([-np.cos(a), np.sin(a), np.zeros(n)], 1)
        r = np.full(n, .012)
        for _ in range(40): r = r - hand_field(P + D * r[:, None]) * .9
        return r
    r = np.minimum(np.maximum(ray(zc - w / 2, A), np.maximum(ray(zc, A), ray(zc + w / 2, A))), .034)
    for _ in range(3): r = np.maximum(r, (np.roll(r, 1) + r + np.roll(r, -1)) / 3)
    r = r + .0006
    up = np.maximum(np.sin(A), 0) ** 6                                                                  # под корпусом ремешок прямее
    pt = lambda k, z: np.stack([(r + k) * np.cos(A), -.001 + (r + k) * np.sin(A), np.full(n, z)], 1)
    h = .0024
    sec = [(0, -w / 2), (h * .7, -w / 2), (h, -w / 2 + .0016), (h, w / 2 - .0016), (h * .7, w / 2), (0, w / 2)]
    R = np.stack([pt(k, zc + z) for k, z in sec], 1)
    p.loft('watchStrap', R, False, False, wrap=True)
    y = -.001 + float(r[n // 4]) + .0012
    s = pick(28, 56)
    with p.at(0, y, zc, ry=90):   # местная +z корпуса — 6 часов, −z — 12 часов → +x… после поворота на 90°
        p.lathe('watchCase', [(.0148, 0), (.0172, .0014), (.0178, .0036), (.0176, .0052), (.0166, .0064), (.0158, .0070), (.0152, .0066), (.0150, .0052)], seg=s, cap=.5)
        p.lathe('watchFace', [(.0151, .0053), (.0001, .0053)], seg=s, cap=False)
        for i in range(12):
            a = i * 30
            with p.at(ry=-a):
                p.box('dashHard', .0011 if i % 3 else .0018, .0004, .0024 if i % 3 else .0034, 0, .00525, -.0122, r=0)
        for a, l, b in ((-(23 + 47 / 60) * 30, .0078, .0013), (-47 * 6, .0118, .0009)):                  # 23:47
            with p.at(ry=a): p.box('dashHard', b, .00035, l, 0, .0059, -l / 2 + .0015, r=0)
        p.cyl('watchCase', .0009, .0010, 0, .0056, 0, seg=8, b=0)
        p.cyl('watchCase', .0020, .0030, .0172, .0030, 0, seg=pick(8, 12), b=.0004, axis='x')              # головка у 3 часов
        for q in (-1, 1):
            for x in (-1, 1): p.box('watchCase', .0026, .0040, .0075, x * .0104, -.0006, q * .0166, r=.0008, rx=q * 26)
    # пряжка снизу
    yb = -.001 - float(r[3 * n // 4]) - h
    p.pipe('watchCase', [(-.007, yb, zc - .0118), (.007, yb - .0004, zc - .0118), (.007, yb - .0004, zc + .0118), (-.007, yb, zc + .0118)], .0011, .003, 5, 2, True)
