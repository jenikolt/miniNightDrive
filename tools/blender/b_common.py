# b_common.py — добавка модельера Б: цвета листов для города, тонкие рейки, коробки без лишних граней, проверка материалов.
# Исполняется в пространстве имён common.py при сборке набора city.
CITY_COL = dict(metalDark=(.1, .11, .13), metalPaint=(.5, .52, .5), metalRust=(.3, .17, .1), concrete=(.45, .44, .42), brick=(.4, .17, .12),
    plasticCity=(.75, .73, .68), glowWarm=(1, .72, .36), glowCold=(.8, .95, 1), glowRed=(1, .2, .1), vendingFace=(.3, .55, .85),
    foliage=(.12, .26, .1), cloth=(.6, .1, .08), sign=(.95, .4, .6), signFrame=(.2, .2, .23), roofTop=(.2, .2, .21), wire=(.03, .03, .03),
    glassCity=(.6, .8, .85, .25), bark=(.24, .18, .13), mesh=(.36, .4, .44))
COL.update(CITY_COL)
METAL += tuple(m for m in ('metalDark', 'signFrame') if m not in METAL)
# подробный набор: run.sh city --hi пишет assets/models/hi/city.glb
HI = bool(globals().get('HI'))
def pick(lo, hi): return hi if HI else lo
HI_MODELS['city'] = ['treeBare', 'treeRound', 'treePine', 'treeWillow', 'hedge']
_build0 = build
def build(name):
    o = _build0(name)
    if name in PACK.get('city', []):
        used = list(dict.fromkeys(str(m) for q in walk(BUILT[name]) if q.tri for m in q.tri[3]))
        bad = [m for m in used if m not in CITY_COL]
        if bad: raise ValueError(f'{name}: чужие материалы {bad}')
        print('               ', ' '.join(f'{m}:{sum(int((q.tri[3] == m).sum()) for q in walk(BUILT[name]) if q.tri)}' for m in used),
            '| узлы:', ' '.join(q.name for q in walk(BUILT[name])[1:]) or '—')
        back_side(name, o)
    return o
def back_side(name, o):
    """Только для листов: листва, ткань и сетка в игре видны с двух сторон, а лист снимается с отсечением."""
    for q in walk(BUILT[name]):
        if not q.tri: continue
        k = np.repeat(np.isin(q.tri[3], ('foliage', 'cloth', 'mesh')), 3)
        if not k.any(): continue
        P, N, me = q.tri[0][k][::-1], q.tri[1][k][::-1], bpy.data.meshes.new(PRE + name + '.back'); n = len(P)
        me.from_pydata([tuple(v) for v in to_bl(P)], [], [(i, i + 1, i + 2) for i in range(0, n, 3)]); me.materials.append(material(str(q.tri[3][k[::3]][0])))
        me.polygons.foreach_set('use_smooth', [True] * (n // 3)); me.normals_split_custom_set([tuple(v) for v in to_bl(N)])
        b = bpy.data.objects.new(PRE + name + '.back.' + q.name, me); scene().collection.objects.link(b); b.parent = o

def bar(p, mat, a, b, w, d=None, up=(0, 1, 0), caps='', sides=4):
    """Рейка от a к b: w — по горизонтали поперёк, d — вдоль up. Кромки сглажены нормалями: блик бежит, как по круглой.
    8 треугольников (sides=3 — 6). caps: 'a', 'b' — закрыть торцы."""
    a, b = np.array(a, float), np.array(b, float)
    d = d or w; u = unit(b - a)
    s = np.cross(u, up); s = unit(s if np.linalg.norm(s) > .05 else np.cross(u, (0, 0, 1))); t = np.cross(s, u)
    C = [(-1, -1), (1, -1), (1, 1), (-1, 1)] if sides == 4 else [(-1, -.7), (1, -.7), (0, 1.2)]
    V = [e + s * x * w / 2 + t * y * d / 2 for e in (a, b) for x, y in C]
    N = [s * x + t * y for _ in (a, b) for x, y in C]
    k = len(C); L = float(np.linalg.norm(b - a)); U = [(i * w, v) for v in (0, L) for i in range(k + 1)]
    F = [[i, (i + 1) % k, k + (i + 1) % k, k + i] for i in range(k)]
    q = [[U[i], U[i + 1], U[k + 1 + i + 1], U[k + 1 + i]] for i in range(k)]
    if np.cross(V[1] - V[0], V[k] - V[0]) @ N[0] < 0: F = [f[::-1] for f in F]; q = [x[::-1] for x in q]
    p.add(V, F, mat, q, N=N)
    for c, e, n in (('a', a, -u), ('b', b, u)):
        if c in caps:
            W = [e + s * x * w / 2 + t * y * d / 2 for x, y in C]
            if np.cross(W[1] - W[0], W[2] - W[0]) @ n < 0: W = W[::-1]
            p.add(W, [list(range(k))], mat)
    return p
def block(p, mat, w, h, d, x=0, y=0, z=0, no='', rx=0, ry=0, rz=0):
    """Коробка без фасок, y — НИЗ; no — снятые грани: l r (−X +X), d u (низ, верх), b f (−Z +Z)."""
    a, b, c = w / 2, h / 2, d / 2
    V = [(-a, -b, -c), (a, -b, -c), (a, b, -c), (-a, b, -c), (-a, -b, c), (a, -b, c), (a, b, c), (-a, b, c)]
    F = dict(b=[1, 0, 3, 2], f=[4, 5, 6, 7], l=[0, 4, 7, 3], r=[5, 1, 2, 6], d=[0, 1, 5, 4], u=[7, 6, 2, 3])
    return p.add(V, [f for k, f in F.items() if k not in no], mat, None, move(x, y + b, z) @ rot(rx, ry, rz))
def quad(p, mat, P, uv=None, two=False):
    """Четырёхугольник по точкам против часовой; two — виден с обеих сторон (вторая сторона отдельной гранью)."""
    P = [tuple(q) for q in P]
    p.add(P, [[0, 1, 2, 3]], mat, [uv] if uv else None)
    if two: p.add(P[::-1], [[0, 1, 2, 3]], mat, [uv[::-1]] if uv else None)
    return p
def front(p, mat, x0, x1, y0, y1, z, uv=(0, 0, 1, 1)):
    """Плоскость лицом к +Z; uv — прямоугольник текстуры (u0, v0, u1, v1)."""
    a, b, c, d = uv
    return quad(p, mat, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [(a, b), (c, b), (c, d), (a, d)])
def frame(p, mat, w, h, x, y, z0, z1, t, lip=None):
    """Рамка-наличник вокруг проёма w×h (низ y): наружу t, от плоскости z0 до z1, внутрь — до lip."""
    lip = z0 if lip is None else lip
    r = lambda k, z: [(x - w / 2 - k, y - k, z), (x + w / 2 + k, y - k, z), (x + w / 2 + k, y + h + k, z), (x - w / 2 - k, y + h + k, z)]
    c = min(t * .3, (z1 - z0) * .5)
    return p.loft(mat, [r(t, z0), r(t, z1 - c), r(t - c, z1), r(0, z1), r(0, lip)], False, False, boxuv=True)
