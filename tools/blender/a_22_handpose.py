# a_22_handpose.py — проверка скиннинга: хват обода, ладонь на набалдашнике, щипок, покой. Хваты считаются смыканием до касания.
def flex(n, i, deg, spread=0.0):
    """Местный поворот сустава при полном сгибе deg (0 — палец прямой) и отведении spread, градусы."""
    r = hand_rig()
    L = r.local(r.names.index(f'{n}{i + 1}'))[:3, :3]
    if n == 'thumb': return L @ Ry(spread * D2R) @ Rx(-deg * D2R)
    return Ry(spread * D2R) @ Rx(-deg * D2R) if i == 0 else Rx(-deg * D2R)
def close(p, ang, solid, gap=.0006, hi=(88, 100, 62), order=FOUR):
    """Сомкнуть пальцы: каждая фаланга сгибается, пока её кожа не коснётся тела solid(P) (расстояние, м)."""
    V, W, names = p.wv, p.ww, p.rig.names
    N = np.zeros_like(V)
    for n in order:
        for i in range(3):
            j = names.index(f'{n}{i + 1}')
            own = np.flatnonzero(W[:, j] > .55)
            a, b = (-8 if i == 0 else 0), hi[i]
            def d(x):
                q = dict(ang); q[(n, i)] = (x, ang.get((n, i), (0, 0))[1])
                P, _ = lbs(V[own], N[own], W[own], p.rig.pose(rots(q)))
                return solid(P).min()
            if d(b) > gap: ang[(n, i)] = (b, ang.get((n, i), (0, 0))[1]); continue
            for x in np.linspace(a, b, 45):
                if d(x) < gap: b = x; break
            ang[(n, i)] = (max(a, b - 2), ang.get((n, i), (0, 0))[1])
    return ang
def close_thumb(p, ang, solid, x0, c, d0, w=(0, -.35, 1), dev=(26, 40, 26, 30), n=3600):
    """Большой палец на теле: подушечка касается, кожа не входит. Подушечка — со стороны w от оси (c, d0): ближе к ладони и снизу. Случайный поиск от x0 = (сгиб 1, отведение, сгиб 2, сгиб 3)."""
    V, N, W, names = p.wv, np.zeros_like(p.wv), p.ww, p.rig.names
    j = [names.index(f'thumb{i}') for i in (1, 2, 3)]
    own = np.flatnonzero(W[:, j].sum(1) > .35)
    ns, ps = CHAIN['thumb'][2][2], CHAIN['thumb'][0]
    ax = nrm(ps[3] - ps[2])
    q = V[own] - ps[2]
    t, h = q @ ax / np.linalg.norm(ps[3] - ps[2]), q @ nrm(ns)
    pad = (W[own][:, j[2]] > .9) & (t > .25) & (t < .95) & (h > np.quantile(h[W[own][:, j[2]] > .9], .80))    # ns смотрит на ладонную сторону
    c, d0, w, tip = np.array(c, float), nrm(d0), nrm(w), W[own][:, j[2]] > .9
    F3 = lbs(V, N, W, p.rig.pose(rots(ang)))[0][W[:, [names.index('index2'), names.index('index3'), names.index('middle3')]].sum(1) > .6][::2]
    def cost(x):
        a = {('thumb', 0): (x[0], x[1]), ('thumb', 1): (x[2], 0), ('thumb', 2): (x[3], 0)}
        P = lbs(V[own], N[own], W[own], p.rig.pose(rots({**ang, **a})))[0]
        d = solid(P)
        m = P[pad].mean(0) - c; m = nrm(m - (m @ d0) * d0)
        b = 1e3 * max(0, .001 - np.linalg.norm(P[tip][:, None] - F3[None], axis=2).min())
        return 900 * max(0, .0002 - d.min()) + 250 * abs(np.quantile(d[pad], .15) - .0008) + 60 * max(0, d[pad].mean() - .003) + .6 * (1 - m @ w) + b + .0002 * float(((x - x0) ** 2).sum()), a, d.min(), d[pad].min()
    rnd, x0, dev = np.random.default_rng(4), np.array(x0, float), np.array(dev, float)
    lo, hi = np.array((-20, -45, -5, -8)), np.array((45, 45, 55, 65))
    x, best = x0, cost(x0)
    for i in range(n):
        y = np.clip(x + rnd.normal(size=4) * dev * (1 - i / n) ** 2 * .6, lo, hi)
        k = cost(y)
        if k[0] < best[0]: x, best = y, k
    print(f'  большой палец: кожа до тела {best[2] * 1000:.1f} мм, подушечка {best[3] * 1000:.1f} мм, цена {best[0]:.3f}')
    return {**ang, **best[1]}
def rots(ang): return {f'{n}{i + 1}': flex(n, i, *v) for (n, i), v in ang.items()}
def four(a, b, c, sp=(6, 1.5, -4, -11), step=(0, 0, 0)):
    return {(n, i): (v + step[i] * k, sp[k] if i == 0 else 0) for k, n in enumerate(FOUR) for i, v in enumerate((a, b, c))}
def rod_sdf(c, d, r):
    c, d = np.array(c, float), nrm(d)
    def f(P): q = P - c; q = q - (q @ d)[:, None] * d; return np.linalg.norm(q, axis=1) - r
    return f

RIM = dict(c=(.002, -.0345, -.077), d=(1, .0, .16), r=.015)
KNOB = dict(c=(.002, -.0385, -.066), r=.024)
def poses(p):
    out = {}
    g = {**four(30, 40, 20, (4, 1, -2, -6)), ('thumb', 0): (8, -6), ('thumb', 1): (18, 0), ('thumb', 2): (18, 0)}
    rod = rod_sdf(RIM['c'], RIM['d'], RIM['r'])
    out['rim'] = (close_thumb(p, close(p, dict(g), rod), rod, (8, -6, 18, 18), RIM['c'], RIM['d']), 'rod')
    k = {**four(20, 30, 20, (9, 2, -6, -16)), ('thumb', 0): (4, 10), ('thumb', 1): (12, 0), ('thumb', 2): (14, 0)}
    ball = lambda P: np.linalg.norm(P - np.array(KNOB['c']), axis=1) - KNOB['r']
    out['knob'] = (close(p, k, ball, hi=(60, 62, 40)), 'ball')
    out['pinch'] = ({**four(38, 48, 26, (4, 1, -3, -8), (6, 6, 2)), ('index', 0): (46, 3), ('index', 1): (52, 0), ('index', 2): (24, 0),
        ('thumb', 0): (14, -14), ('thumb', 1): (14, 0), ('thumb', 2): (22, 0)}, None)
    out['relax'] = ({**four(24, 32, 16, (4, 1, -3, -8), (4, 3, 1)), ('thumb', 0): (4, 0), ('thumb', 1): (12, 0), ('thumb', 2): (12, 0)}, None)
    out['fist'] = ({**four(75, 92, 50, (2, 0, -2, -5)), ('thumb', 0): (16, -12), ('thumb', 1): (30, 0), ('thumb', 2): (40, 0)}, None)
    out['rest'] = ({}, None)
    return out

def tri_posed(p, ang, wrist=None):
    from mathutils.kdtree import KDTree
    P, N, UV, M = p.tri
    kd = KDTree(len(p.wv))
    for i, v in enumerate(p.wv): kd.insert(v, i)
    kd.balance()
    W = p.ww[[kd.find(v)[1] for v in P]]
    R = rots(ang)
    if wrist is not None: R['wrist'] = wrist
    a, b = lbs(P, N, W, p.rig.pose(R))
    return a, b, UV, M

SIDE = [((-.45, .40, -.05), (1, .72, .45), 1.5, .10), ((.5, .2, -.35), (.6, .5, 1), .9, .2), ((.1, .5, .45), (1, .85, .7), .25, .5), ((-.1, -.5, .1), (1, .9, .8), .5, .4)]
def use_map(stem):
    """Надеть карты на материал кожи для проверочной съёмки."""
    m = material('skin'); m.use_nodes = True
    t = m.node_tree
    b = t.nodes['Principled BSDF']
    a, q = t.nodes.new('ShaderNodeTexImage'), t.nodes.new('ShaderNodeNormalMap')
    a.image = bpy.data.images.load(stem + '_n.png'); a.image.colorspace_settings.name = 'Non-Color'
    t.links.new(a.outputs['Color'], q.inputs['Color']); t.links.new(q.outputs['Normal'], b.inputs['Normal'])
def sheet_poses(path, names):
    if arg('map'): use_map(f"{ROOT}/qa/tmp/model/{arg('map')}")
    p = BUILT['handR']
    hide_all()
    A = poses(p)
    want = arg('poses', ','.join(A)).split(',')
    for n, (ang, prop) in A.items():
        txt = '; '.join(f"{f} " + '/'.join(f'{ang[(f, i)][0]:.0f}' for i in range(3)) + f" разв {ang[(f, 0)][1]:.0f}" for f in ('thumb', *FOUR) if (f, 0) in ang)
        print(f'  поза {n}: {txt}')
        if n not in want: continue
        o = [obj_tri('pose', tri_posed(p, ang))]
        q = Part('prop')
        if prop == 'rod': c, d = np.array(RIM['c']), nrm(RIM['d']); q.rod('rimLeather', c - d * .12, c + d * .12, RIM['r'], seg=24)
        if prop == 'ball': q.ball('dashHard', KNOB['r'], *KNOB['c'], seg=24, n=16)
        if prop: bake_part(q); o.append(obj_tri('prop', q.tri))
        C = np.array((0, -.02, -.07))
        for v, e in dict(top=(-.05, .42, .12), eye=(-.12, .3, .34), thumb=(-.42, .02, .05), palm=(.02, -.42, .05), tips=(.05, .06, -.45), pinky=(.42, .06, .02)).items():
            if v in arg('views', 'top,eye,thumb,palm').split(','): shot(f'{path}-{n}-{v}.png', C + e, C, 34, (560, 560), [((np.array(l) + C), c, w, r) for l, c, w, r in SIDE], (.10, .10, .13))
        for x in o: bpy.data.objects.remove(x)
SHEETS['poses'] = sheet_poses
