# b_tree.py — деревья: ствол и ветви bark, листва foliage отдельными карточками. Ночью виден силуэт: рваный край и просветы важнее массы.
# Карточка — ромб (в подробной версии веточка из листьев), UV 0..1, v = 1 — кончик; нормали от середины кроны, лицо грани согласовано с ними.
def leaves(p, Q, T, L, W, C, seed=1, sprig=0, sq=(1, 1, 1), leaf=.42):
    """Q — основания, T — направления кончиков, L и W — длина и ширина, C — середина кроны; sprig — листьев на веточке вместо ромба."""
    R = random.Random(seed); V, F, N, U = [], [], [], []
    for q, t, l, w in zip(Q, T, L, W):
        q = np.array(q, float); t = unit(np.array(t, float)); n = unit((q + t * l * .5 - C) * sq)
        s = np.cross(t, n); s = s if np.linalg.norm(s) > .05 else np.cross(t, (.3, .2, 1)); s = unit(s + .7 * n * R.uniform(-1, 1)); s = unit(s - t * s.dot(t))
        tris = [([0, 1, 2, 3], [q, q + t * l * .42 + s * w / 2, q + t * l, q + t * l * .5 - s * w / 2], [(.5, 0), (1, .42), (.5, 1), (0, .5)])]
        if sprig < 0: tris = [([0, 1, 2], [q - s * w / 2, q + s * w / 2, q + t * l], [(0, 0), (1, 0), (.5, 1)])]
        elif sprig:
            tris = []; u = np.cross(s, t)
            for i in range(sprig):
                f = i / max(1, sprig - 1); a = q + t * l * f * (1.14 - leaf); k = 0 if i == sprig - 1 else (1 if i % 2 else -1)
                d = unit(t * .75 + s * k * .8 + u * R.uniform(-.45, .45)); e = np.cross(d, u); m = l * leaf * R.uniform(.8, 1.15) * (1.15 if k == 0 else 1); h = m * .3
                P = [a, a + d * m * .45 + e * h, a + d * m, a + d * m * .4 - e * h]
                tris.append(([0, 1, 2, 3], P, [(.5 + ((x - q) @ s) / w * .8, min(1, max(0, ((x - q) @ t) / l))) for x in P]))
        for f, P, uv in tris:
            if np.cross(P[1] - P[0], P[2] - P[0]) @ n < 0: P = P[::-1]; uv = uv[::-1]
            b = len(V); V += P; N += [unit(n + .25 * unit(x - C)) for x in P]; F.append([b + i for i in f]); U.append(uv)
    return p.add(V, F, 'foliage', U, N=N) if F else p
def clump(p, c, r, C, seed, sub=1, sy=.8, j=.24):
    """Тёмная серёдка пучка листвы: мятая икосфера с нормалями всей кроны."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); R = random.Random(seed)
    V = [np.array(v.co[:]) * (r, r * sy, r) * R.uniform(1 - j * 1.15, 1 + j * .85) + c for v in bm.verts]; F = [[v.index for v in f.verts] for f in bm.faces]; bm.free()
    return p.add(V, F, 'foliage', N=[unit(v - C) for v in V])
def crown(p, B, C, n, l, w, seed, core=.62, sub=1, droop=.1, sprig=0, sy=.8, leaf=.42):
    """Крона из пучков B = [(x, y, z, r)…]: n карточек делятся по поверхности пучков, внутрь кроны почти не попадают."""
    R = random.Random(seed); C = np.array(C, float); Q, T, L, W = [], [], [], []; S = sum(b[3] ** 2 for b in B)
    for i, (x, y, z, r) in enumerate(B):
        c = np.array((x, y, z), float)
        if core: clump(p, c, r * core, C, seed + i, sub, sy)
        k = max(1, round(n * r * r / S)); out = unit(c - C) if np.linalg.norm(c - C) > .2 else np.array((0, 1., 0))
        for j in range(k):                       # спираль Фибоначчи по сфере пучка
            h = 1 - 2 * (j + .5) / k; a = j * 2.39996 + i; d = np.array((math.sqrt(1 - h * h) * math.cos(a), h, math.sqrt(1 - h * h) * math.sin(a)))
            if d @ out < -.45: d = -d
            t = unit(d + np.array([R.gauss(0, 1.1 if sprig < 0 else .55) for _ in range(3)]) + (0, -droop, 0)); q = c + d * (r, r * sy, r) * R.uniform(.15, .8) if sprig > 6 else c + d * (r, r * sy, r) * R.uniform(.45, .8)
            Q.append(q); T.append(t); m = R.uniform(.75, 1.2); L.append(l * m); W.append(w * m)
    return leaves(p, Q, T, L, W, C, seed, sprig, leaf=leaf)
def limb(p, P, r0, r1, seg=4, n=3):
    """Ветвь по точкам, сужается; торцы открыты: спрятаны в стволе и в листве."""
    P = spline(P, n) if n and len(P) > 2 else np.array(P, float)
    return p.tube('bark', P, np.linspace(r0, r1, len(P)).tolist(), seg, cap=False)
def twig(p, a, b, r):
    """Прутик: трёхгранная игла, 3 треугольника."""
    a, b = np.array(a, float), np.array(b, float); u = unit(b - a); s = unit(np.cross(u, (.2, 1, .1))); t = np.cross(u, s)
    K = [s, -.5 * s + .87 * t, -.5 * s - .87 * t]; V = [a + r * k for k in K] + [b]
    return p.add(V, [[0, 1, 3], [1, 2, 3], [2, 0, 3]], 'bark', [[(0, 0), (.1, 0), (.05, 1)]] * 3, N=K + [u])
def trunk(p, P, R, seg=6):
    """Ствол с раструбом у земли, низ y = 0."""
    P = np.array(P, float); a = -np.arange(seg) * 2 * PI / seg
    return p.loft('bark', [[(c[0] + r * math.cos(t) * (1 + .12 * math.sin(3 * t + i)), c[1], c[2] + r * math.sin(t)) for t in a] for i, (c, r) in enumerate(zip(P, R))], False, False)
def aim(az, up): return np.array((math.cos(az) * math.cos(up), math.sin(up), math.sin(az) * math.cos(up)))

def bare(p, n1, n2, n3, seed):
    # голое городское дерево: сучья вверх и врозь, прутики на концах — кружево против неба
    R = random.Random(seed); H = 3.1
    trunk(p, [(0, 0, 0), (0, .35, 0), (.05, 1.7, .03), (.02, H, 0), (.14, 4.4, -.1), (.2, 5.4, -.02)], [.3, .19, .165, .15, .07, .012], pick(6, 8))
    for i in range(n1):
        a = i * 2.39996 + .4; o = np.array((.02, H - .65 + 1.7 * i / n1, 0)); top = i >= n1 - 2
        e = 1.05 if top else R.uniform(.5, .8); l = R.uniform(3.7, 4.2) if top else R.uniform(3.0, 3.7); d = aim(a, e)
        K = [o, o + d * l * .34 + (0, -.06, 0), o + d * l * .68 + (0, .16, 0), o + d * l + (0, .5, 0)]; limb(p, K, .085, .02, pick(3, 5), pick(1, 3)); S = spline(K, 6)
        for j in range(n2):
            f = lerp(.32, .97, j / max(1, n2 - 1)); q = S[int(f * (len(S) - 1))]; b = a + (1 if j % 2 else -1) * R.uniform(.5, 1.25)
            v = aim(b, R.uniform(.45, 1.0)); m = lerp(1.75, .95, f) * R.uniform(.85, 1.15); z = q + v * m + (0, .12, 0); k = q + v * m * .5 + (0, -.03, 0)
            if n3: bar(p, 'bark', q, k, .034, sides=3)
            twig(p, k if n3 else q, z, .017 if n3 else .04)
            for h in range(n3):
                g = lerp(.3, 1, h / max(1, n3 - 1)); s = q + (z - q) * g * .85; c = b + (1 if h % 2 else -1) * R.uniform(.45, 1.1)
                twig(p, s, s + aim(c, R.uniform(.35, 1.1)) * R.uniform(.55, .95), .013)
@model('city')
def treeBare(p): bare(p, 7, pick(4, 7), pick(3, 7), 5)
@model('city')
def treeBareLo(p):
    R = random.Random(5); p.lathe('bark', [(.2, 0), (.13, 3.2)], seg=3, cap=False)
    for i in range(6):
        a = i * 2.39996 + .4; d = aim(a, 1.2 if i > 3 else .85); o = np.array((0, 2.6 + i * .22, 0)); z = o + d * 4.0; twig(p, o, z, .085)
        for s in (-1, 1): q = o + (z - o) * (.45 if s > 0 else .62); twig(p, q, q + aim(a + s * .8, .8) * 1.8, .045)

ROUND = [(.1, 6.45, .05, 1.35), (1.55, 5.35, .35, 1.12), (-1.5, 5.5, .5, 1.15), (.35, 5.1, 1.55, 1.08), (-.45, 5.25, -1.55, 1.12), (1.15, 4.35, -1.2, .82), (-1.35, 4.2, -.75, .8), (-.9, 4.15, 1.35, .75)]
@model('city')
def treeRound(p):
    # круглая крона из восьми пучков, между ними просветы и видны сучья
    trunk(p, [(0, 0, 0), (.0, .3, 0), (.04, 1.6, 0), (0, 2.9, .03)], [.31, .2, .17, .15], pick(6, 9))
    for i, (x, y, z, r) in enumerate(ROUND):
        if i and i < pick(6, 9) or i == 0: limb(p, [(0, 2.55 + .06 * i, 0), (x * .35, lerp(2.7, y, .42), z * .35), (x * .92, y, z * .92)], .1 if i else .13, .03, pick(3, 5), pick(1, 3))
    crown(p, ROUND, (0, 4.9, 0), pick(420, 370), pick(.62, .92), pick(.46, .66), 11, core=pick(.66, 0), sprig=pick(-1, 7), leaf=.235)
@model('city')
def treeRoundLo(p):
    p.lathe('bark', [(.2, 0), (.12, 4.2)], seg=3, cap=False)
    C = np.array((0, 4.7, 0)); clump(p, np.array((.35, 5.75, -.1)), 2.2, C, 12, 1, .88, .16); clump(p, np.array((-.65, 4.75, .3)), 2.2, C, 5, 1, .66, .16); D = []
    for i in range(14): h = lerp(-.7, .98, i / 13); a = i * 2.39996; D.append(np.array((math.sqrt(1 - h * h) * math.cos(a), h, math.sqrt(1 - h * h) * math.sin(a))))
    leaves(p, [(0, 5.25, 0) + d * (2.0, 1.6, 2.0) for d in D], [d + (.95 * math.cos(i * 1.9), .8 * math.sin(i * 2.7), .95 * math.sin(i * 1.3)) for i, d in enumerate(D)], [.9] * 14, [1.3] * 14, C, 3, -1)

def fir(p, tiers, n0, n1, seed, H=9.0, y0=2.55, r0=1.95, split=1):
    # хвойное: ярусы поникших лап, край рваный, ствол виден снизу
    R = random.Random(seed); Q, T, L, W = [], [], [], []
    for k in range(tiers):
        f = k / (tiers - 1); y = lerp(y0 + .55, H - .55, f ** .93); r = lerp(r0, .3, f ** .9) * (1 if k % 2 else .86); n = round(lerp(n0, n1, f))
        for i in range(n):
            a = (i + .5 * (k % 2) + R.uniform(-.22, .22)) * 2 * PI / n; l = r * R.uniform(.82, 1.14); s = lerp(-.62, -.15, f) + R.uniform(-.08, .08); h = aim(a, 0)
            Q.append((h[0] * .05, y + .55 * r / r0, h[2] * .05)); T.append(h + (0, s, 0)); L.append(l); W.append(2.3 * r / n * PI * .62)
    V, F, N, U = [], [], [], []
    for q, t, l, w in zip(Q, T, L, W):
        q = np.array(q); t = unit(t); s = unit(np.cross((0, 1, 0), t)); o = unit(np.array((t[0], .55, t[2])))
        for g0, g1, kw in ([(0, 1, 1)] if split == 1 else [(0, .62, .8), (.3, .84, .95), (.55, 1.0, .7)]):
            # лапа домиком: хребет выше краёв; у подробной — три чешуи с зубцами
            a, b, m = q + t * l * g0, q + t * l * g1 + (0, .1 * g1 * l, 0), q + t * l * lerp(g0, g1, .62); d = .42 * w
            e, c = m + s * w * kw / 2 - (0, d, 0), m - s * w * kw / 2 - (0, d, 0); i = len(V); V += [a, e, b, c]
            N += [o, unit(o + s * .7), o, unit(o - s * .7)]; P = np.cross(e - a, b - a)[1] > 0
            F += [[i, i + 1, i + 2], [i, i + 2, i + 3]] if P else [[i, i + 2, i + 1], [i, i + 3, i + 2]]
            uv = {i: (.5, 0), i + 1: (1, .6), i + 2: (.5, 1), i + 3: (0, .6)}; U += [[uv[j] for j in f] for f in F[-2:]]
            if split > 1 and g0:                 # боковые зубцы
                for z in (-1, 1):
                    k = m + s * z * w * kw * .3 - (0, d * .5, 0); j = len(V); x = k + s * z * w * .42 + t * l * .2 - (0, d * 1.5, 0); y = k + t * l * .2
                    V += [k, x, y]; N += [o, unit(o + s * z), o]; G = [j, j + 1, j + 2]; F.append(G if np.cross(x - k, y - k)[1] > 0 else G[::-1]); U.append([(.5, .3), (1, .7), (.5, .8)] if F[-1] == G else [(.5, .8), (1, .7), (.5, .3)])
    p.add(V, F, 'foliage', U, N=N)
@model('city')
def treePine(p):
    trunk(p, [(0, 0, 0), (0, .3, 0), (.03, 4.2, 0), (0, 8.2, 0)], [.28, .18, .12, .03], pick(5, 8))
    fir(p, pick(17, 21), pick(14, 16), pick(6, 7), 3, split=pick(1, 3))
    for i in range(5): a = i * 1.257; twig(p, (0, 8.1, 0), (math.cos(a) * .2, 8.75, math.sin(a) * .2), .05)
    leaves(p, [(0, 8.2, 0)] * 3, [(.12, 1, 0), (-.08, 1, .1), (0, 1, -.1)], [.85, .7, .65], [.16] * 3, np.array((0, 7, 0)))
@model('city')
def treePineLo(p):
    p.lathe('bark', [(.18, 0), (.1, 3.6)], seg=3, cap=False)
    for k, (y, r, h) in enumerate(((2.5, 1.95, 2.9), (4.2, 1.45, 2.6), (6.0, .95, 2.9))):
        n = 8; V = [(0, y + h, 0)]
        for i in range(n * 2): a = (i + k) * PI / n; q = r * (1.05 if i % 2 else .72); V.append((q * math.cos(a), y + (0 if i % 2 else .3), q * math.sin(a)))
        N = [np.array((0, 1, 0))] + [unit(np.array((v[0], .5 * r, v[2]))) for v in V[1:]]; p.add(V, [[0, 1 + (i + 1) % (2 * n), 1 + i] for i in range(2 * n)], 'foliage', N=N)

WILL = [(0, 5.9, 0, 1.3), (1.45, 5.45, .5, 1.05), (-1.35, 5.55, .75, 1.05), (.2, 5.5, -1.5, 1.05), (-.3, 5.35, 1.6, .95)]
def willow(p, n, seg, w, seed, sprig=0):
    # плети: сперва наружу дугой, потом отвесно вниз; концы на разной высоте
    R = random.Random(seed); C = np.array((0, 4.9, 0)); V, F, N, U = [], [], [], []
    for i in range(n):
        a = i * 2.39996; f = math.sqrt((i + .5) / n); r = lerp(.7, 2.55, f) * R.uniform(.92, 1.08); y = 6.75 - 1.5 * f ** 2.2 + R.uniform(-.15, .15); h = aim(a, 0)
        l = lerp(1.4, 3.6, f) * R.uniform(.72, 1.12); l = min(l, y - 1.25); s = unit(np.cross((0, 1, 0), h) + h * R.uniform(-1.1, 1.1)); sway = R.uniform(-.12, .12)
        P = [h * r + (0, y, 0) + h * (.42 if seg > 1 else .3) * math.sin(min(1, g * 1.7) * PI / 2) + s * sway * g * g + (0, -l * g, 0) for g in np.linspace(0, 1, seg + 1)]
        for j in range(seg):
            k = w * (1 if seg == 1 else .35 if j == 0 else 1 - .35 * j / seg); b = len(V); g0, g1 = j / seg, (j + 1) / seg; A, B = P[j], P[j + 1]; nn = unit(h + (0, .25, 0))
            if sprig:
                for q in range(sprig):
                    z = 1 if (q + j) % 2 else -1; o = A + (B - A) * q / sprig; d = unit((B - A) / np.linalg.norm(B - A) + s * z * .55 + h * R.uniform(-.3, .5)); e = np.cross(d, h); b = len(V); m = R.uniform(.42, .6)
                    G = [o - e * .02, o + d * m * .4 + e * .055, o + d * m, o + d * m * .4 - e * .055]; t = [(.5, g0), (1, g0), (.5, g1), (0, g0)]
                    if np.cross(G[1] - G[0], G[2] - G[0]) @ nn < 0: G = G[::-1]; t = t[::-1]
                    V += G; N += [nn] * 4; F.append([b, b + 1, b + 2, b + 3]); U.append(t)
                continue
            k2 = w * (1 - .35 * (j + 1) / seg); G = [A - s * k / 2, A + s * k / 2] + ([B] if j == seg - 1 else [B + s * k2 / 2, B - s * k2 / 2]); t = [(0, g0), (1, g0)] + ([(.5, 1)] if j == seg - 1 else [(1, g1), (0, g1)])
            if np.cross(G[1] - G[0], G[2] - G[0]) @ nn < 0: G = G[::-1]; t = t[::-1]
            V += G; N += [nn] * len(G); F.append([b + x for x in range(len(G))]); U.append(t)
    p.add(V, F, 'foliage', U, N=N)
@model('city')
def treeWillow(p):
    # плакучая: толстый наклонный ствол, купол и завеса плетей до 1.3 м от земли
    trunk(p, [(-.1, 0, 0), (-.08, .35, 0), (.1, 1.5, .05), (.0, 2.7, .0)], [.42, .29, .25, .22], pick(6, 9))
    for i, (x, y, z, r) in enumerate(WILL): limb(p, [(0, 2.4 + .05 * i, 0), (x * .4 + .05, 4.0, z * .4), (x, y, z)], .15, .05, pick(3, 5), pick(1, 3))
    crown(p, WILL, (0, 4.6, 0), pick(38, 90), pick(.8, .7), pick(.45, .5), 6, core=.6, droop=.7, sprig=pick(0, 5), sy=.7)
    willow(p, pick(92, 120), pick(2, 4), .2, 8, pick(0, 2))
@model('city')
def treeWillowLo(p):
    p.lathe('bark', [(.3, 0), (.18, 5.0)], seg=3, cap=False)
    n = 6; C = np.array((0, 4.6, 0)); V = [(0, 6.85, 0)] + [(2.35 * math.cos(i * PI / 3), 5.55 + .2 * (i % 2), 2.35 * math.sin(i * PI / 3)) for i in range(n)]
    p.add(V, [[0, 1 + (i + 1) % n, 1 + i] for i in range(n)], 'foliage', N=[unit(np.array(v) - C) for v in V])
    willow(p, 46, 1, .62, 4)
