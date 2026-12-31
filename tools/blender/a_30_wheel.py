# a_30_wheel.py — руль 1980-х: обод в коже, две спицы чуть ниже горизонтали, мягкая накладка сигнала. Плоскость обода — местная xy, лицо +z.
RIM_R, RIM_T = .185, .015
@model('cabin')
def wheel(p):
    s = p.node('spin')
    n, k = pick(72, 160), pick(12, 24)
    A, B = np.arange(n) * 2 * PI / n, np.arange(k) * 2 * PI / k + PI                                     # B=π — внутренняя сторона, там шов
    def pt(a, b):
        r = RIM_T - .0009 * np.exp(-(((b - PI + PI) % (2 * PI) - PI) / .085) ** 2)
        q = RIM_R + r * np.cos(b)
        return np.stack([q * np.cos(a), q * np.sin(a), r * np.sin(b)], -1)
    if HI: B = np.sort(np.concatenate([B, PI + np.array([-.09, -.04, .04, .09])])); k = len(B)
    a, b = np.meshgrid(np.r_[A, 2 * PI], np.r_[B, B[0] + 2 * PI], indexing='ij')
    V = pt(a, b)
    e = 1e-3
    N = unit(np.cross(pt(a + e, b) - pt(a - e, b), pt(a, b + e) - pt(a, b - e)))
    F, UV = [], []
    for i in range(n):
        for j in range(k):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            F.append([x * (k + 1) + y for x, y in q]); UV.append([(a[u] * RIM_R, (b[u] - PI) * RIM_T) for u in q])
    s.add(V.reshape(-1, 3), F, 'rimLeather', UV, None, N.reshape(-1, 3))
    # спицы: широкий пластиковый профиль, от накладки (утоплена на 34 мм) к ободу
    zh = -.036
    for d in (-1, 1):
        an = -13 * D2R
        c, q = math.cos(an) * d, math.sin(an)
        rings = []
        for t, w, th, z in ((.030, .064, .016, zh + .004), (.075, .056, .015, zh + .005), (.115, .045, .014, zh + .011), (.145, .038, .0135, zh + .021), (.168, .036, .014, -.0065), (.1795, .037, .015, -.0035)):
            o = oval(w, th, pick(14, 24), 3.6)
            rings.append([(c * t - q * u * d, q * t * 1 + c * u * d, z + v) for u, v in o])
        s.loft('dashHard', rings, False, False)
        # алюминиевая накладка на лице спицы
        R = []
        for t, w, z in ((.066, .024, zh + .0135), (.100, .019, zh + .0162), (.132, .0135, zh + .0235), (.150, .0110, zh + .0302)):
            R.append([(c * t - q * u * d, q * t + c * u * d, z + v) for u, v in ((-w / 2, -.0025), (w / 2, -.0025), (w / 2 - .0012, .0004), (-w / 2 + .0012, .0004))])
        s.loft('dashTrim', R)
    # накладка сигнала: скруглённая трапеция, пухлая, со швом по краю
    def pad(k, z, r=.022):
        o = rrect(.142 * k, .098 * k, r * k, pick(4, 8))
        return [(x * (1.0 + .9 * (y + .01)), y - .012, z) for x, y in o]
    s.loft('dash', [pad(.93, zh - .020), pad(1, zh - .010), pad(1.0, zh + .010), pad(.985, zh + .0165), pad(.95, zh + .0205), pad(.90, zh + .0215), pad(.885, zh + .0200),
        pad(.87, zh + .0212), pad(.74, zh + .0245), pad(.5, zh + .0268), pad(.2, zh + .0275)], True, True)
    s.box('dashTrim', .036, .009, .003, 0, -.0165, zh + .0275, r=.0014)                                    # шильдик без марки
    s.lathe('dashHard', [(.036, -.112), (.038, -.075), (.040, -.054)], seg=pick(20, 36), axis='z', cap=False)  # шейка к колонке, ниже края накладки
