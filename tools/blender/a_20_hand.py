# a_20_hand.py — правая кисть: поле расстояний → сетка → упрощение → кости и веса. Скелет — как у miniChocoHR/hand.py.
# Запястье в 0, пальцы −z, ладонь −y, большой палец у −x. Мелкие складки — hand_detail(), идут в карту нормалей (a_24_handmap.py).

# имя: пястный сустав, длины фаланг, радиусы (основание, средний, дальний сустав, кончик), разведение °, сгибы покоя °
FINGERS = dict(
    index=((-.0275, .0035, -.084), (.042, .0255, .0195), (.0101, .0094, .0083, .0070), 7, (10, 20, 11)),
    middle=((-.0055, .0065, -.0885), (.046, .029, .0205), (.0103, .0096, .0085, .0072), 1.5, (13, 23, 12)),
    ring=((.0155, .0040, -.0835), (.042, .0265, .0200), (.0098, .0090, .0080, .0068), -5, (16, 26, 13)),
    pinky=((.0340, -.0020, -.0735), (.033, .0205, .0175), (.0087, .0079, .0070, .0059), -13, (17, 26, 13)))
CHAIN = {}   # имя → (4 точки, 3 направления, 3 «к ладони», радиусы)
for _n, (_mcp, _L, _R, _sp, _fl) in FINGERS.items():
    _a = math.radians(_sp)
    _f, _dn, _p, _ds, _ns, _t = np.array([-math.sin(_a), 0, -math.cos(_a)]), np.array([0, -1., 0]), [np.array(_mcp, float)], [], [], 0
    for _l, _q in zip(_L, _fl):
        _t += math.radians(_q)
        _d = _f * math.cos(_t) + _dn * math.sin(_t)
        _ds.append(_d); _ns.append(-_f * math.sin(_t) + _dn * math.cos(_t)); _p.append(_p[-1] + _d * _l)
    CHAIN[_n] = (_p, _ds, _ns, _R)
_p, _ds, _ns = [np.array([-.0165, -.0065, -.0200])], [nrm((-.66, -.24, -.72)), nrm((-.40, -.20, -.90)), nrm((-.20, -.20, -.96))], []
for _d, _l in zip(_ds, (.044, .0325, .0215)):
    _p.append(_p[-1] + _d * _l); _c = nrm((.62, -.72, -.10)); _ns.append(nrm(_c - _d * (_c @ _d)))
CHAIN['thumb'] = (_p, _ds, _ns, (.0145, .0116, .0106, .0082))
FOUR = ('index', 'middle', 'ring', 'pinky')
JOINT = {}   # центры суставов: чуть ближе к тылу, на сгибе не проваливается костяшка
for _n, (_p, _ds, _ns, _R) in CHAIN.items():
    JOINT[_n] = [np.array(q) for q in _p]
    for _i in (range(1, 3) if _n == 'thumb' else range(3)): JOINT[_n][_i] = _p[_i] - _ns[_i] * _R[_i] * .18

def smax(a, b, k): return -smin(-a, -b, k)
def cone(P, a, b, ra, rb, flat=None):
    """Капсула с двумя радиусами; flat=(ось, k) — сплющена по оси."""
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    w = b - a
    h = np.clip(((P - a) @ w) / (w @ w), 0, 1)
    E = P - a - h[..., None] * w
    l2 = (E * E).sum(-1)
    if flat: l2 = l2 + (E @ np.asarray(flat[0], np.float32)) ** 2 * (flat[1] ** 2 - 1)
    return np.sqrt(l2) - (ra + (rb - ra) * h)
def egg(P, c, r, R=None):
    q = P - np.asarray(c, np.float32)
    if R is not None: q = q @ np.asarray(R, np.float32)
    r = np.broadcast_to(np.asarray(r, np.float32), (3,))
    k0, k1 = np.linalg.norm(q / r, axis=-1), np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def axes(n, i):
    """Базис фаланги столбцами: вбок, тыл, назад (−z вдоль пальца)."""
    d, up = CHAIN[n][1][i], -CHAIN[n][2][i]
    return np.stack([np.cross(up, -d), up, -d], 1)

def finger_field(P, n):
    p, ds, ns, R = CHAIN[n]
    k, th = .0022, n == 'thumb'
    if th:
        d = cone(P, p[0], p[1], .0135, .0112)
        d = smin(d, cone(P, p[1], p[1] + (p[2] - p[1]) * .55, .0110, .0096), .004)
        d = smin(d, cone(P, p[1] + (p[2] - p[1]) * .5, p[2], .0096, .0103), .004)
        d = smin(d, egg(P, p[1] - ns[1] * .0030, .0100), .006)                                   # пястный сустав большого
        d = smin(d, egg(P, p[1] * .45 + p[2] * .55 + ns[1] * .0022, (.0092, .0092, .0120), axes(n, 1)), .008)
    else:
        mid = (p[0] + p[1]) / 2
        d = smin(cone(P, p[0], mid, R[0], R[0] * .93), cone(P, mid, p[1], R[0] * .93, R[1] * .98), k)
        m2 = (p[1] + p[2]) / 2
        d = smin(d, smin(cone(P, p[1], m2, R[1] * .98, R[1] * .90), cone(P, m2, p[2], R[1] * .90, R[2]), k), k)
        A = axes(n, 1)
        d = smin(d, egg(P, p[1] - ns[1] * R[1] * .20, (R[1] * 1.0, R[1] * .90, R[1] * 1.05), A), .006)      # косточка: шире и выше фаланг
        d = smin(d, egg(P, p[0] * .48 + p[1] * .52 + ns[0] * R[0] * .22, (R[0] * .88, R[0] * .88, R[0] * 1.45), axes(n, 0)), .007)   # мякоть
        d = smin(d, egg(P, m2 + ns[1] * R[1] * .20, (R[1] * .86, R[1] * .86, R[1] * 1.1), A), .006)
    e, r2, r3 = p[3], R[2], R[3]
    A = axes(n, 2)
    d = smin(d, cone(P, p[2], e, r2 * .97, r3, (A[:, 1], 1.10)), k)                                   # концевая фаланга сверху площе
    d = smin(d, egg(P, p[2] - ns[2] * r2 * .10, (r2 * 1.0, r2 * .90, r2 * .95), A), .004)
    d = smin(d, egg(P, p[2] + (e - p[2]) * .60 + ns[2] * r2 * .22, (r2 * .98, r2 * .90, r2 * 1.25), A), .005)   # подушечка
    q = (P - (e - ds[2] * r3 * .25 - ns[2] * (r3 * .86))) @ A                                          # ложе ногтя: лёгкая площадка
    return smax(d, np.where(q[..., 2] < r3 * 1.6, q[..., 1] + q[..., 0] ** 2 * 45, -1), .0022)

def hand_field(P):
    P = np.asarray(P, np.float32)
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    t = np.clip(z / .26, 0, 1)
    s = t * t * (3 - 2 * t)
    a, b, c = .0262 + .0150 * s, .0178 + .0170 * s, np.clip((-z - .002) / .030, 0, .8)
    c = np.sqrt(1 - c * c)
    a, b = a * c, b * c
    k0 = np.sqrt((x / a) ** 2 + ((y + .001) / b) ** 2 + 1e-9)
    arm = np.maximum((k0 - 1) * np.minimum(a, b), np.maximum(-.030 - z, z - .16))
    arm = smin(arm, egg(P, (.0185, .0092, .0150), (.0080, .0078, .0105)), .010)                        # головка локтевой кости
    arm = smin(arm, egg(P, (-.0190, .0015, .0040), (.0085, .0095, .0160)), .012)                       # край лучевой
    base, pal = dict(index=(-.0140, .0015, -.006), middle=(-.0045, .0030, -.004), ring=(.0065, .0025, -.004), pinky=(.0155, -.0005, -.006)), None
    for n, c0 in base.items():                                                                        # лучи пястных костей
        q, r1 = CHAIN[n][0][0], CHAIN[n][3][0]
        d = cone(P, c0, q + (0, -.002, .002), .0126, r1 * 1.08)
        pal = d if pal is None else smin(pal, d, .010)
    pal = smin(pal, egg(P, (.003, -.0065, -.052), (.033, .0120, .034)), .012)
    pal = smin(pal, egg(P, (.0245, -.0105, -.036), (.0140, .0125, .031)), .011)                        # возвышение мизинца
    pal = smin(pal, egg(P, (.004, -.0090, -.078), (.033, .0082, .0110)), .009)                         # подушечки под пальцами
    d = smin(arm, pal, .010)
    for n in FOUR:
        q = CHAIN[n][0][0]
        d = smin(d, egg(P, q + (0, .0042, .0010), (.0078, .0072, .0095)), .008)                        # костяшка
        d = smin(d, cone(P, (q[0] * .30 + .001, .0125, -.010), q + (0, .0086, .008), .0012, .0021), .009)  # сухожилие
    for m, n in zip(FOUR[:-1], FOUR[1:]):                                                             # ямки между костяшками
        q = (CHAIN[m][0][0] + CHAIN[n][0][0]) / 2
        d = smax(d, -egg(P, q + (0, .0165, .004), (.0042, .0070, .0110)), .007)
    R = np.array([[.80, 0, -.60], [0, 1, 0], [.60, 0, .80]])
    th = smin(finger_field(P, 'thumb'), egg(P, (-.0205, -.0115, -.0330), (.0150, .0140, .0240), R), .012)  # возвышение большого
    d = smin(d, th, .013)
    d = smin(d, cone(P, (-.0275, -.0005, -.066), (-.0360, -.0060, -.052), .0062, .0062), .012)             # перепонка к указательному
    f = None
    for n in FOUR: g = finger_field(P, n); f = g if f is None else smin(f, g, .0022)
    return smin(d, f, .0062)

def groove(s, w): return np.exp(-(s / w) ** 2)
def hand_detail(P):
    """Глубина мелких складок, м (наружу +): поперечные у суставов, морщины на косточках, линии ладони, вены."""
    P = np.asarray(P, float)
    h = np.zeros(P.shape[:-1])
    wob = .00045 * np.sin(P[..., 0] * 420 + P[..., 2] * 160) + .00016 * np.sin(P[..., 0] * 1100 + P[..., 1] * 500 + 1.3)
    D = np.stack([np.min([cone(P, JOINT[n][i], JOINT[n][i + 1], 0, 0) / CHAIN[n][3][i] for i in range(0 if n != 'thumb' else 1, 3)], 0) for n in CHAIN], -1)
    own = D.argmin(-1)
    for fi, n in enumerate(CHAIN):
        p, ds, ns, R = CHAIN[n]
        m = (own == fi) & (D[..., fi] < 1.5)
        for i in (1, 2):
            q = P - JOINT[n][i]
            ax = nrm(ds[i - 1] + ds[i])
            up = -nrm(ns[i - 1] + ns[i])
            s, u = q @ ax + wob, (q @ up) / R[i]
            v = np.abs(q @ np.cross(up, ax)) / R[i]
            near = m & (np.abs(s) < R[i] * 1.4)
            pal, dor = ss(.15, -.35, u), ss(.25, .75, u)
            f = -.00055 * pal * groove(s - .0006, .00055)
            if i == 1: f = f - .00035 * pal * groove(s + .0024, .0005)
            k = R[i] * .235                                                                           # овальные кольца на тыле сустава
            e = np.abs(s) + v * v * R[i] * .16
            e = e + .00035 * np.sin(v * 5 + 11 * i + fi * 2.1 + s * 700)
            f = f - .00021 * dor * (1 - ss(.45, .95, v)) * (.5 - .5 * np.cos(e / k * 2 * PI)) ** 2 * ss(R[i] * .85, R[i] * .30, e) * (.6 + .4 * np.sin(v * 4 + fi))
            h = h + np.where(near, f, 0)
        q = P - p[0] - ds[0] * (R[0] * (1.55 if n != 'thumb' else 0))                                  # складка у основания пальца
        if n != 'thumb':
            s = q @ ds[0] + wob
            h = h + np.where(m & (np.abs(s) < .006), -.0005 * ss(.2, -.4, (q @ -ns[0]) / R[0]) * groove(s, .0006), 0)
    palm = ss(-.002, -.012, P[..., 1]) * ss(.0, -.006, P[..., 2])
    for line, dp in (([(-.036, -.062), (-.018, -.056), (-.006, -.040), (-.004, -.012)], .0007), ([(-.036, -.064), (-.010, -.060), (.012, -.050), (.030, -.036)], .0006),
            ([(.042, -.060), (.022, -.066), (.002, -.072), (-.014, -.086)], .0006), ([(-.022, .000), (0, -.001), (.022, .001)], .0005), ([(-.022, .006), (0, .005), (.022, .007)], .0003)):
        L = spline([(a, b, 0) for a, b in line], 6)[:, :2]
        d2 = np.full(P.shape[:-1], 9.)
        for a, b in zip(L[:-1], L[1:]):
            w = b - a; t = np.clip(((P[..., [0, 2]] - a) @ w) / (w @ w), 0, 1); d2 = np.minimum(d2, ((P[..., [0, 2]] - a - t[..., None] * w) ** 2).sum(-1))
        h = h - dp * (palm if line[0][1] < -.01 else ss(-.002, -.010, P[..., 1])) * np.exp(-d2 / .0007 ** 2)
    back = ss(.004, .010, P[..., 1])
    for line in ([(-.004, .06), (-.010, .02), (-.013, -.02), (-.019, -.045), (-.017, -.070)], [(.016, .05), (.012, .01), (.014, -.025), (.006, -.050), (.004, -.075)],
            [(.014, -.025), (.022, -.045), (.025, -.066)], [(-.013, -.02), (-.002, -.036), (.006, -.050)]):
        L = spline([(a, b, 0) for a, b in line], 5)[:, :2]
        d2 = np.full(P.shape[:-1], 9.)
        for a, b in zip(L[:-1], L[1:]):
            w = b - a; t = np.clip(((P[..., [0, 2]] - a) @ w) / (w @ w), 0, 1); d2 = np.minimum(d2, ((P[..., [0, 2]] - a - t[..., None] * w) ** 2).sum(-1))
        h = h + .00042 * back * np.exp(-d2 / .0019 ** 2) * ss(.055, .010, P[..., 2]) * (.65 + .35 * np.sin(P[..., 2] * 210 + P[..., 0] * 90))
    return h

def fgrad(f, P, e=4e-4):
    P = np.asarray(P, np.float32)
    I = np.eye(3, dtype=np.float32) * e
    return unit(np.stack([f(P + I[i]) - f(P - I[i]) for i in range(3)], -1).astype(float))
def fsnap(f, P, it=3):
    for _ in range(it): P = P - fgrad(f, P) * f(P)[:, None] * .9
    return P
def field_mesh(f, lo, hi, h, slab=16):
    """Сетка по полю: OpenVDB, наружу."""
    import openvdb
    n = [int(math.ceil((b - a) / h)) + 1 for a, b in zip(lo, hi)]
    ax = [np.arange(k, dtype=np.float32) * h + a for k, a in zip(n, lo)]
    F = np.empty(n, np.float32)
    for i in range(0, n[0], slab): F[i:i + slab] = f(np.stack(np.meshgrid(ax[0][i:i + slab], ax[1], ax[2], indexing='ij'), -1))
    F[[0, -1]] = F[:, [0, -1]] = F[:, :, [0, -1]] = h
    g = openvdb.FloatGrid(.5)
    g.copyFromArray(F)
    V, Q = g.convertToQuads(0.0)
    return V.astype(float) * h + np.array(lo), np.vstack([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]).astype(int)
def decimate(V, F, tris, dense=None):
    """Упростить до tris; dense(V) 0..1 — где оставить сетку гуще."""
    me = bpy.data.meshes.new(PRE + 'dec')
    me.from_pydata(V.tolist(), [], F.tolist())
    o = bpy.data.objects.new(PRE + 'dec', me)
    scene().collection.objects.link(o)
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = tris / len(F)
    if dense is not None:
        g, w = o.vertex_groups.new(name='w'), np.round(1 - dense(V), 2)
        for q in np.unique(w): g.add(np.flatnonzero(w == q).tolist(), float(q), 'REPLACE')
        m.vertex_group, m.vertex_group_factor = 'w', 2.0
    vl = scene().view_layers[0]
    vl.update()
    e = o.evaluated_get(vl.depsgraph)
    r = e.to_mesh()
    r.calc_loop_triangles()
    V, F = np.array([v.co[:] for v in r.vertices]), np.array([t.vertices[:] for t in r.loop_triangles])
    e.to_mesh_clear()
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)
    return V, F
def relax(V, F, f, times, k=.4, free=None):
    """Разгладить сетку вдоль поверхности и вернуть на поле."""
    E = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0)
    c = np.bincount(E.ravel(), minlength=len(V))[:, None]
    m = np.ones(len(V), bool) if free is None else free
    for _ in range(times):
        S = np.zeros_like(V); np.add.at(S, E[:, 0], V[E[:, 1]]); np.add.at(S, E[:, 1], V[E[:, 0]])
        Q = V + (S / np.maximum(c, 1) - V) * k
        V = np.where(m[:, None], Q, V)
        V[m] = fsnap(f, V[m], 2)
    return V

def near_joint(V):
    """Гуще у суставов пальцев: там сетка гнётся."""
    q = np.zeros(len(V))
    for n in CHAIN:
        for i in range(3 if n != 'thumb' else 3): q = np.maximum(q, np.exp(-(np.linalg.norm(V - JOINT[n][i], axis=1) / (CHAIN[n][3][i] * 1.15)) ** 2))
    return q * .75 + .25 * (V[:, 2] < .055)

def nail(n):
    """Ноготь: выпуклая пластинка на поверхности с утопленной каймой. V, N, F, UV."""
    p, ds, ns, R = CHAIN[n]
    up, ax, w0, th = -ns[2], ds[2], R[3], n == 'thumb'
    side = np.cross(up, ax)
    W, L0, c, NU, NV = w0 * (.90 if th else .86), w0 * (1.05 if th else 1.12), p[3] - ax * w0 * (.08 if th else .22), pick(6, 10), pick(6, 10)
    u, v = np.meshgrid(np.linspace(-1, 1, NU + 1), np.linspace(-1, 1, NV + 1))
    k = 1 - np.abs(v) ** np.where(v < 0, 5, 3.4) * np.where(v < 0, .34, .40)
    qx, qz = u * W * k, v * L0 + np.where(v > 0, -.12, .12) * L0 * u * u * np.abs(v)
    O = c + ax * qz[..., None] + side * qx[..., None] + up * .02
    G = O.reshape(-1, 3)
    for _ in range(30): G = G - up * hand_field(G)[:, None] * .9
    ed = np.maximum(np.abs(u), np.abs(v))
    lift = .0005 * (1 - np.maximum(0, (ed - .80) / .20) ** 2) + .0002 + .0005 * np.maximum(0, v)
    G = (G + up * lift.reshape(-1, 1)).reshape(NV + 1, NU + 1, 3)
    nn = np.cross(np.gradient(G, axis=1), np.gradient(G, axis=0))
    nn = unit(nn * np.sign((nn @ up))[..., None])
    V, N, UV = list(G.reshape(-1, 3)), list(nn.reshape(-1, 3)), list(np.stack([(u + 1) / 2, (v + 1) / 2], -1).reshape(-1, 2))
    F, K, mid = [], NU + 1, G.reshape(-1, 3).mean(0)
    for j in range(NV):
        for i in range(NU): F += [[j * K + i, j * K + i + 1, (j + 1) * K + i + 1], [j * K + i, (j + 1) * K + i + 1, (j + 1) * K + i]]
    rim = list(range(K)) + [j * K + NU for j in range(1, NV + 1)] + [NV * K + i for i in range(NU - 1, -1, -1)] + [j * K for j in range(NV - 1, 0, -1)]
    o2 = len(V)
    for i in rim:
        out = V[i] - mid; out = out - up * (out @ up)
        V.append(V[i] - up * .0034 - out * .06); N.append(nrm(N[i] + .8 * nrm(out))); UV.append(UV[i])
    for a in range(len(rim)):
        b = (a + 1) % len(rim)
        F += [[rim[a], rim[b], o2 + b], [rim[a], o2 + b, o2 + a]]
    V, N, F = np.array(V), np.array(N), np.array(F)
    A = V[F]
    bad = np.einsum('ij,ij->i', np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]), N[F].sum(1)) < 0
    F[bad] = F[bad][:, ::-1]
    return V, N, F, np.array(UV)

def hand_rig():
    r = Rig().bone('arm', None, (0, 0, .27), np.eye(3)).bone('wrist', 'arm', (0, 0, 0), np.eye(3))
    for n in ('thumb', *FOUR):
        for i in range(3): r.bone(f'{n}{i + 1}', 'wrist' if i == 0 else f'{n}{i}', JOINT[n][i], axes(n, i))
    return r

def hand_weights(V, F, nskin, own, names):
    W = np.zeros((len(V), len(names)))
    keys = list(CHAIN)
    dist = np.stack([np.min([cone(V, JOINT[n][i], JOINT[n][i + 1], CHAIN[n][3][i], CHAIN[n][3][i + 1]) for i in range(3)], 0) for n in keys], 1)
    soft = np.exp(-(dist - dist.min(1, keepdims=True)) / .0011)
    soft /= soft.sum(1, keepdims=True)
    wf = ss(-.024, .024, V[:, 2])
    W[:, 0] = wf
    for fi, n in enumerate(keys):
        p, ds, ns, R = CHAIN[n]
        q, prev, inc = JOINT[n], np.array([0, 0, -1.]) if n != 'thumb' else ds[0], []
        for i in range(3):
            s, r = (V - q[i]) @ nrm(prev + ds[i]), R[i]
            # на сгибе ладонная сторона сминается: переход там шире, чем на тыле
            u = np.clip((V - q[i]) @ ns[i] / r, -1, 1)
            if i == 0 and n == 'thumb': inc.append(ss(.002, .034, s) * ss(.030, .012, dist[:, fi] + .010))
            elif i == 0: inc.append(ss(-r * 1.0, r * 1.0, s))
            else: g = r * (.72 + .22 * np.maximum(u, 0)); inc.append(ss(-g, g, s))
            prev = ds[i]
        a, b, c = inc
        b, c = b * a, c * b * a
        k, base = soft[:, fi] * (1 - wf), names.index(n + '1')
        W[:, 1] += k * (1 - a); W[:, base] += k * (a - b); W[:, base + 1] += k * (b - c); W[:, base + 2] += k * c
    for vi in range(nskin, len(V)): W[vi] = 0; W[vi, names.index(own[vi - nskin] + '3')] = 1
    E = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    E = E[E.max(1) < nskin]
    for _ in range(pick(1, 3)):
        A, C = np.zeros_like(W), np.zeros(len(V))
        np.add.at(A, E[:, 0], W[E[:, 1]]); np.add.at(C, E[:, 0], 1)
        W[:nskin] = .65 * W[:nskin] + .35 * A[:nskin] / np.maximum(C[:nskin], 1)[:, None]
    return limit4(W)

@model('hands')
def handR(p):
    lo, hi = (-.088, -.075, -.196), (.058, .05, .166)
    V, F = field_mesh(hand_field, lo, hi, pick(.0015, .0011))
    V = fsnap(hand_field, V, 2)
    V, F = decimate(V, F, pick(3500, 11200), near_joint)
    V = relax(V, F, hand_field, 4, free=V[:, 2] < .15)
    F = F[~(V[F][:, :, 2].min(1) > .1545)]                     # торец предплечья открыт, он в рукаве
    use = np.unique(F); inv = np.full(len(V), -1); inv[use] = np.arange(len(use)); V, F = V[use], inv[F]
    N = fgrad(hand_field, V)
    A = V[F]
    if np.einsum('ij,ij->i', np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]), N[F].sum(1)).sum() < 0: F = F[:, ::-1]
    UV = hand_uv(V, N, F)
    p.add(V, F.tolist(), 'skin', UV.tolist(), None, N)
    VV, FF, own, ns = [V], [F], [], len(V)
    for n in CHAIN:
        a, b, f, uv = nail(n)
        p.add(a, f.tolist(), 'nail', uv[f].tolist(), None, b)
        FF.append(f + sum(map(len, VV))); VV.append(a); own += [n] * len(a)
    VV, FF = np.vstack(VV), np.vstack(FF)
    p.rig = hand_rig()
    p.wv, p.ww = VV, hand_weights(VV, FF, ns, own, p.rig.names)
    p.skinN = np.vstack([N, np.zeros((len(VV) - ns, 3))])
    p.low = V, N, F, UV

def hand_uv(V, N, F):
    """Атлас 0..1: слева тыл, справа ладонь; пальцы вверх. Лист делится по тому, куда смотрит грань относительно своей фаланги."""
    keys = [(n, i) for n in CHAIN for i in range(3)]
    d = np.stack([cone(V, JOINT[n][i], JOINT[n][i + 1], CHAIN[n][3][i], CHAIN[n][3][i + 1]) for n, i in keys], 1)
    best = d.argmin(1)
    up = np.tile([0., 1., 0.], (len(V), 1))
    k = ss(.004, -.002, d.min(1))[:, None]
    U = np.array([-CHAIN[n][2][i] for n, i in keys])[best]
    up = unit(up * (1 - k) + U * k)
    s = np.einsum('ij,ij->i', N, up)
    side = s[F].sum(1) > 0
    E = {}
    for i, t in enumerate(F.tolist()):
        for a in range(3): E.setdefault(tuple(sorted((t[a], t[(a + 1) % 3]))), []).append(i)
    nb = [[] for _ in F]
    for q in E.values():
        if len(q) == 2: nb[q[0]].append(q[1]); nb[q[1]].append(q[0])
    for _ in range(3):                                          # выровнять зубчатый край листа
        side = np.array([side[i] if len(nb[i]) < 3 else sum(side[j] for j in nb[i]) + side[i] * 1.2 > 2 for i in range(len(F))])
    for _ in range(4):                                          # у каждого листа — один кусок, островки отдать соседу
        comp, k = np.full(len(F), -1), 0
        for i in range(len(F)):
            if comp[i] >= 0: continue
            comp[i], st = k, [i]
            while st:
                a = st.pop()
                for b in nb[a]:
                    if comp[b] < 0 and side[b] == side[a]: comp[b] = k; st.append(b)
            k += 1
        n = np.bincount(comp)
        keep = {comp[side][n[comp[side]].argmax()], comp[~side][n[comp[~side]].argmax()]}
        bad = ~np.isin(comp, list(keep))
        if not bad.any(): break
        side = side ^ bad
    # развёртка средствами Blender: шов по границе листов
    me = bpy.data.meshes.new(PRE + 'uv')
    me.from_pydata([tuple(q) for q in to_bl(V)], [], F.tolist())
    lay = me.uv_layers.new(name='UVMap')
    o = bpy.data.objects.new(PRE + 'uv', me)
    sc = bpy.context.scene
    sc.collection.objects.link(o)
    me.update()
    for e in me.edges:
        q = E.get(tuple(sorted(e.vertices)), [])
        e.use_seam = len(q) == 2 and bool(side[q[0]] != side[q[1]])
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', iterations=40, margin=0)
    bpy.ops.object.mode_set(mode='OBJECT')
    U = np.empty(len(F) * 6)
    me.uv_layers[0].data.foreach_get('uv', U)
    U = U.reshape(-1, 3, 2)
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)
    out = np.empty_like(U)
    for q, x0 in ((side, 0), (~side, .5)):                     # лист повернуть пальцами вверх и вписать в свою половину
        a = U[q].reshape(-1, 2)
        b = np.stack([V[F[q]].reshape(-1, 3)[:, 0], -V[F[q]].reshape(-1, 3)[:, 2]], 1)
        a0, b0 = a - a.mean(0), b - b.mean(0)
        u, w, vt = np.linalg.svd(a0.T @ b0)
        c = a0 @ (u @ vt)
        wy = np.interp(0, *zip(*sorted(((z, y) for z, y in ((np.median(b[np.abs(b[:, 1] - z) < .008][:, 1]), np.median(c[np.abs(b[:, 1] - z) < .008][:, 1])) for z in (-.03, 0, .03))))))
        w0 = wy - .115
        c[:, 1] = np.where(c[:, 1] < w0, w0 + (c[:, 1] - w0) * .30, c[:, 1])   # предплечье в рукаве: места на карте втрое меньше
        lo, hi = c.min(0), c.max(0)
        k = min(.48 / (hi - lo)[0], .98 / (hi - lo)[1])
        out[q] = ((c - (lo + hi) / 2) * k + (x0 + .25, .5)).reshape(-1, 3, 2)
        print(f'  лист {"тыл" if x0 == 0 else "ладонь"}: {q.sum()} тр, {1 / k:.4f} м на единицу')
    return out
