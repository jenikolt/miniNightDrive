# a_40_controls.py — подвижное в салоне: рычаг, рычажки, ручник, замок с ключом, зеркало, дворники. Начало каждой модели — точка из CABIN.
def basis(z, up=(0, 1, 0)):
    """Матрица: местная z вдоль заданной оси."""
    z = nrm(z); x = nrm(np.cross(up, z)); y = np.cross(z, x)
    return Matrix(np.stack([x, y, z], 1).tolist()).to_4x4()

@model('cabin')
def shifter(p):
    """Начало — шарнир (.03 .34 −.22); набалдашник в (0, .28, .05): шар радиусом 24 мм. Наклон — поворот stick вокруг x и z."""
    s = p.node('stick')
    K = np.array((0, .28, .05))
    d = nrm(K)
    # гармошка чехла едет с рычагом, низ утоплен под рамку
    R, n = [], pick(16, 28)
    for i, (h, w, z) in enumerate([(-.004, .118, .138), (.010, .114, .132), (.018, .098, .112), (.024, .101, .115), (.034, .082, .090), (.041, .085, .093), (.052, .064, .068), (.059, .067, .070), (.070, .047, .048), (.078, .049, .050), (.090, .031, .031), (.104, .024, .024), (.112, .017, .017)]):
        c = d * h / d[1]
        R.append([(c[0] + a, c[1], c[2] - b) for a, b in oval(w, z, n, np.interp(i, [0, 7], [4.5, 2.1]))])
    s.loft('rimLeather', R, False, True)
    s.rod('chrome', d * .10, K - d * .018, .0058, .0052, seg=pick(8, 14))
    M = Matrix.Translation(K) @ basis(d, (0, 0, 1)) @ rot(rx=90)
    s.lathe('dashHard', [(.0095, -.036), (.0115, -.033), (.0125, -.026), (.0165, -.0195), (.0215, -.0110), (.0240, 0), (.0228, .0085), (.0185, .0155), (.0125, .0198), (.0115, .0196)], seg=pick(20, 36), M=M, cap=False)
    s.lathe('dashTrim', [(.0116, .0194), (.0060, .0204), (.0001, .0207)], seg=pick(20, 36), M=M, cap=False)

def stalk(p, sgn):
    """Рычажок: начало — корень у кожуха, конец в (±.145, .015, .035) от него; кончик радиусом 8 мм."""
    s = p.node('lever')
    T = np.array((sgn * .145, .015, .035))
    P = spline([(-sgn * .012, -.002, -.004), T * .35 + (0, .002, -.006), T * .75, T], 3)
    s.tube('dashHard', P, [.0068, .0058, .0056, .0062, .0078], pick(9, 14), flat=.85)
    d = nrm(T - T * .75 + (0, 0, .001))
    q = Vector((0, 1, 0)).rotation_difference(Vector(d)).to_matrix().to_4x4()
    s.lathe('dashHard', [(.0064, -.030), (.0079, -.027), (.0082, -.004), (.0066, .0025), (.0001, .0036)], seg=pick(12, 20), M=Matrix.Translation(T) @ q, cap=False)
    s.lathe('chrome', [(.0070, -.0335), (.0074, -.0325), (.0074, -.0305), (.0070, -.0295)], seg=pick(12, 20), M=Matrix.Translation(T) @ q, cap=False)
    s.ball('rubber', .013, 0, 0, 0, seg=10, n=6)
@model('cabin')
def stalkSignal(p): stalk(p, -1)
@model('cabin')
def stalkWiper(p): stalk(p, 1)

@model('cabin')
def handbrake(p):
    """Начало — шарнир (.05 .4 .22); рукоять кончается у (0, .07, −.25). Подъём arm — поворот x на +.42."""
    a = p.node('arm')
    G = np.array((0, .07, -.25))
    P = np.array([(0, -.030, .010), (0, .004, -.050), (0, .034, -.120), G + (0, -.012, .045)])
    a.tube('dashHard', spline(P, 3), [.013, .0125, .0115, .011], pick(8, 12), flat=.6)
    d = nrm(G - (0, .034, -.120))
    q = Vector((0, 1, 0)).rotation_difference(Vector(d)).to_matrix().to_4x4()
    M = Matrix.Translation(G) @ q
    a.lathe('rimLeather', [(.0125, -.118), (.0150, -.114), (.0162, -.095), (.0155, -.065), (.0162, -.035), (.0160, -.012), (.0135, -.003), (.0085, 0), (.0070, -.0015)], seg=pick(14, 24), M=M, cap=False)
    for h in np.linspace(-.095, -.030, 6): a.lathe('rubber', [(.0158, h - .0012), (.0168, h), (.0158, h + .0012)], seg=pick(14, 24), M=M, cap=False)
    b = a.node('button', *(G + d * .001))
    b.lathe('chrome', [(.0062, -.010), (.0062, .0055), (.0050, .0075), (.0001, .0082)], seg=pick(12, 18), M=M, cap=False)

COLN = np.array((0, math.sin(.42), math.cos(.42)))                                                      # ось колонки к водителю
@model('cabin')
def ignition(p):
    """Начало — устье замка (−.255 .8 −.44). Ключ вращается вокруг местной z узла key; головка ключа 26×30 мм, брелок качается в fob."""
    ax = nrm(COLN + (.45, 0, 0))
    B = basis(ax)
    p.lathe('dashHard', [(.021, -.075), (.0195, -.012), (.0185, -.002), (.0165, 0)], seg=pick(16, 26), M=B @ rot(rx=90), cap=False)
    p.lathe('chrome', [(.0166, -.0003), (.0150, .0016), (.0125, .0016), (.0118, 0), (.0001, 0)], seg=pick(16, 26), M=B @ rot(rx=90), cap=False)
    p.box('dashHard', .060, .040, .050, *(np.array((-.038, -.020, -.02)) - ax * .035), r=.012, seg=pick(1, 3))
    E = Matrix(np.array(B.to_3x3()).tolist()).to_euler('XYZ')
    k = p.node('key', 0, 0, 0)
    k.R = np.array(B.to_3x3())
    def put(q, f): q.stack.append(q.stack[-1] @ B); f(q); q.stack.pop()
    def key(q):
        q.box('chrome', .0085, .0022, .020, 0, -.0011, .006, r=.0004)
        o = [(x, y) for x, y in rrect(.0262, .0230, .0085, pick(3, 6))]
        q.loft('dashHard', [[(x * m, z, -(y) * m + .0265) for x, y in o] for m, z in ((.92, -.0036), (1, -.0024), (1, .0024), (.92, .0036))])
        q.pipe('chrome', [(math.cos(t) * .0085, math.sin(t) * .0085, .0425) for t in np.arange(10) * PI / 5], .0009, .004, 4, 1, True)
    put(k, key)
    # брелок висит отвесно от кольца; ось качания — конец ключа
    H = np.array((B @ Vector((0, 0, .0425)))[:])
    f = k.node('fob', *H)
    f.R = np.eye(3)
    f.pipe('chrome', [H + (math.sin(t) * .009, -.0135 - math.cos(t) * .0125 + .0, 0) for t in np.arange(10) * PI / 5], .0009, .004, 4, 1, True)
    f.box('rimLeather', .024, .046, .0042, H[0], H[1] - .070, H[2], r=.0016)
    f.cyl('chrome', .0040, .0052, H[0], H[1] - .0305, H[2] - .0026, seg=8, axis='z', b=.0006)
    f.box('dashTrim', .015, .015, .0050, H[0], H[1] - .061, H[2], r=.0006)

@model('cabin')
def mirror(p):
    """Начало — середина стекла (0 1.29 −.42). Узел glass: стекло вместе с корпусом НЕ повёрнут: лицо +z, поворот к водителю ставит анимация."""
    k = pick(4, 8)
    b = p.node('body')
    def o(w, h, r): return rrect(w, h, r, k)
    b.loft('dashHard', [[(x, y - .001 * (abs(x) / .1) ** 2, z) for x, y in c] for c, z in ((o(.10, .026, .012), -.030), (o(.19, .055, .022), -.022), (o(.222, .066, .024), -.010), (o(.2245, .0675, .024), -.001), (o(.221, .0645, .023), .0025), (o(.2135, .0575, .020), .0020), (o(.2125, .0565, .020), -.0010))], True, False)
    b.box('dashHard', .022, .006, .012, 0, -.041, -.008, r=.002)                                          # рычажок «день/ночь»
    g = p.node('glass')
    c = o(.2115, .0555, .0195)
    g.add([(x, y, .0004) for x, y in c], [list(range(len(c)))], 'mirrorGlass', [[(.5 + x / .2115, .5 + y / .0555) for x, y in c]])
    p.rod('dashHard', (0, .004, -.026), (0, .070, .010), .0075, .010, seg=pick(8, 14))
    p.ball('dashHard', .012, 0, .002, -.028, seg=10, n=6)
    p.lathe('dashHard', [(.030, .078), (.028, .070), (.012, .064), (.0001, .063)], 0, 0, .014, seg=pick(14, 24), cap=False)

def wiper_basis():
    """Плоскость лобового у оси дворника: x вдоль нижнего края вправо, y вверх по стеклу, z наружу."""
    y = nrm(GT - GB); x = np.array((1., 0, 0)); return np.stack([x, y, np.cross(x, y)], 1)
@model('cabin')
def wiperBlade(p):
    """Начало — ось поводка, у обеих щёток модель одна. arm: x вдоль щётки, y вверх по стеклу, z в салон; положение и поворот ставит src/entities/car.ts.
    Резинка .56 м от .20 до .76 от оси, выгнута по стеклу на 9 мм. Числа повторены в BLADE (src/art/wipeArc.ts)."""
    R = wiper_basis()
    if R[:, 0] @ np.array((1, 0, 0)) < 0: R[:, 2] *= -1; R[:, 0] *= -1                                   # x вправо, y вверх по стеклу, z в салон: плюс поднимает
    a = p.node('arm'); a.R = R
    M = Matrix((R @ np.diag((1, -1, -1))).tolist()).to_4x4()                                              # тело: x вправо, y вниз, z наружу
    a.stack.append(M)
    L, A, BOW = .56, .20, .0093
    C = A + L / 2
    z = lambda x: BOW * (1 - ((x - C) / (L / 2)) ** 2)                                                     # наружный прогиб стекла под резинкой
    a.lathe('rubber', [(.013, -.034), (.013, .008), (.010, .012), (.0001, .013)], seg=12, axis='z', cap=False)
    a.tube('dashHard', [(0, 0, .006), (.07, 0, .014), (.24, -.004, .024), (C, -.012, z(C) + .021)], [.0070, .0060, .0046, .0038], 6, flat=.6)
    a.box('dashHard', .032, .010, .008, C, -.007, z(C) + .013, r=.002)
    n = pick(8, 14)
    def strip(x0, x1, y, lo, hi, w, m):
        """Гнутая полоса вдоль щётки: от lo до hi над стеклом, шириной w."""
        a.loft(m, [[(x, y - w / 2, z(x) + lo), (x, y + w / 2, z(x) + lo), (x, y + w / 2, z(x) + hi), (x, y - w / 2, z(x) + hi)] for x in np.linspace(x0, x1, n)], True, True)
    strip(A, A + L, -.0065, 0, .0055, .0030, 'rubber')                                                    # кромка
    strip(A, A + L, -.0065, .0045, .0085, .0072, 'rubber')                                                # спинка
    for s in (-1, 1):
        P = lambda d, h: (C + s * d, -.0105, z(C + s * d) + h)
        a.tube('dashHard', [P(0, .017), P(.10, .0145), P(.165, .0095)], .0028, 5)
        a.tube('dashHard', [P(.075, .0125), P(.165, .0125), P(.235, .0085)], .0024, 5)
    a.stack.pop()
