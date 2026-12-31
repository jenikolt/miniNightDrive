# b_open.py — открытая земля: секции ограды по 2 м вдоль x (−1…1), фонари проспекта и парка, заправка, стоянка, щит на ногах.
# Секция: столб посередине, поэтому ряд любой длины кончается без дыры и без двойных столбов. Торцы закрыты.
@model('city')
def railQuay(p):
    # перила набережной и моста: поручень на 1.0 м — ниже глаз водителя (1.185), между тонкими прутьями видна вода
    m = 'metalDark'
    p.lathe(m, [(.075, 0), (.07, .06), (.036, .1), (.036, .95), (.05, .97), (.045, 1.02), (.001, 1.04)], seg=5, cap=False)
    bar(p, m, (-1, .985, 0), (1, .985, 0), .055, .04, caps='ab'); bar(p, m, (-1, .14, 0), (1, .14, 0), .03, .03, caps='ab')
    for i in range(8):
        x = -.875 + i * .25
        bar(p, m, (x, .15, 0), (x, .97, 0), .016, sides=3)
@model('city')
def railQuayLo(p):
    m = 'metalDark'; bar(p, m, (0, 0, 0), (0, .97, 0), .08, sides=3)
    bar(p, m, (-1, .985, 0), (1, .985, 0), .055, .045, sides=3); bar(p, m, (-1, .14, 0), (1, .14, 0), .035, sides=3)
    for x in (-.75, -.25, .25, .75): quad(p, m, [(x - .01, .15, 0), (x + .01, .15, 0), (x + .01, .97, 0), (x - .01, .97, 0)], two=True)
@model('city')
def fenceMesh(p):
    # сетка на трубах, 1.9 м; полотно — один лист, ячейку рисует материал mesh (UV в метрах)
    m = 'metalDark'
    p.lathe(m, [(.034, 0), (.034, 1.98), (.001, 2.01)], seg=5, cap=False)
    for y in (1.88, .1): bar(p, m, (-1, y, 0), (1, y, 0), .032, caps='ab')
    front(p, 'mesh', -1, 1, .1, 1.88, .022, (0, .1, 2, 1.88))
@model('city')
def fenceWall(p):
    # бетонный забор из плит в пазах столба: три плиты со швами, столб и отливы
    c = 'concrete'; K = [(.045, 0), (.045, .56), (.028, .585), (.045, .61), (.045, 1.16), (.028, 1.185), (.045, 1.21), (.045, 1.73)]
    p.prism(c, K + [(-z, y) for z, y in K[::-1]], 2.0, axis='x', b=0)
    block(p, c, .17, 1.74, .19, no='du')
    p.prism(c, [(.11, 1.72), (.11, 1.77), (0, 1.84), (-.11, 1.77), (-.11, 1.72)], 2.0, axis='x', b=0)
@model('city')
def hedge(p):
    # стриженая изгородь: мятая коробка и листья по верхней кромке; края сходятся с соседней секцией
    n = pick(5, 9); C = np.array((0, .35, 0)); R = random.Random(7); G = []
    prof = [(.33, 0), (.4, .3), (.38, .92), (.22, 1.08), (-.22, 1.08), (-.38, .92), (-.4, .3), (-.33, 0)]
    for i in range(n):
        e = i in (0, n - 1); G.append([(-1 + 2 * i / (n - 1), y * (1 if e else R.uniform(.94, 1.06)), z * (1 if e else R.uniform(.86, 1.12))) for z, y in prof])
    V = [v for r in G for v in r]; k = len(prof); F = [[i * k + a, i * k + a + 1, i * k + k + a + 1, i * k + k + a] for i in range(n - 1) for a in range(k - 1)]
    c = np.array(V)[F[0]]
    if np.cross(c[1] - c[0], c[2] - c[0])[2] < 0: F = [f[::-1] for f in F]
    N = [unit(np.array((0, v[1] - .45, v[2] * 1.6))) for v in V]
    p.add(V, F, 'foliage', N=N)
    for s in (0, n - 1): p.add([V[s * k + a] for a in range(k)], [list(range(k)) if s else list(range(k))[::-1]], 'foliage', N=[(1 if s else -1, .3, 0)] * k)
    Q, T = [], []
    for i in range(pick(30, 170)):
        f = R.random(); x = R.uniform(-.93, .93); s = R.choice((-1, 1))
        if f < .62: q, t = (x, 1.02, R.uniform(-.28, .28)), (R.gauss(0, .7), 1, R.gauss(0, .5))
        else: y = R.uniform(.15, .95); q, t = (x, y, s * .37), (R.gauss(0, .8), R.uniform(-.2, .9), s * .9)
        Q.append(q); T.append(t)
    leaves(p, Q, T, [pick(.21, .17)] * len(Q), [pick(.15, .11)] * len(Q), np.array((0, .45, 0)), 3, pick(0, 3), sq=(.05, 1, 1.4))

# ---------- фонари: узел bulb с glowWarm; плечо к +Z ----------
def davit(p, H, out, r0, r1, seg, n, foot=True):
    """Столб, плавно переходящий в плечо."""
    m = 'metalDark'
    if foot: p.lathe(m, [(.24, 0), (.24, .05), (.17, .1), (.16, 1.0), (r0, 1.12)], seg=seg, cap=False)
    P = [(0, 1.0 if foot else 0, 0), (0, H * .8, 0), (0, H * .925, out * .1), (0, H * .985, out * .36), (0, H, out * .68), (0, H + .02, out)]
    Q = np.vstack([P[0], spline(P[1:], n)]) if n > 1 else np.array(P); p.tube(m, Q, np.linspace(r0, r1, len(Q)).tolist(), seg, cap=False)
@model('city')
def lampCobra(p):
    # проспект: десятиметровый столб, плечо одной дугой, плоская голова-«кобра»
    davit(p, 10.0, 2.7, .1, .038, 6, 3)
    p.hull('metalDark', [(2.5, 0, 10.02, .1, .09, 2), (2.72, 0, 10.02, .3, .15, 2.4), (3.05, 0, 10.0, .42, .17, 2.8), (3.45, 0, 9.95, .3, .1, 2.6), (3.56, 0, 9.93, .12, .05, 2.4)], 'z', 8)
    b = p.node('bulb', 0, 9.9, 3.08); b.lathe('glowWarm', [(.001, 9.79), (.1, 9.82), (.155, 9.89), (.165, 9.95)], 0, 0, 3.08, 8, sz=1.7, cap=False)
    p.box('metalDark', .2, .45, .14, 0, 1.5, .13, r=.015)
@model('city')
def lampCobraLo(p):
    m = 'metalDark'; bar(p, m, (0, 0, 0), (0, 8.6, 0), .19, sides=3); bar(p, m, (0, 8.5, 0), (0, 9.8, .9), .13, sides=3); bar(p, m, (0, 9.75, .85), (0, 10.0, 2.7), .1, sides=3)
    block(p, m, .36, .14, .95, 0, 9.93, 3.05, no='d')
    b = p.node('bulb', 0, 9.9, 3.08); block(b, 'glowWarm', .28, .1, .56, 0, 9.82, 3.08, no='u')
@model('city')
def lampGlobe(p):
    # литой столб с шаром, 3.7 м: парк и набережная
    m = 'metalDark'
    p.lathe(m, [(.19, 0), (.19, .07), (.13, .12), (.12, .5), (.15, .55), (.085, .66), (.062, .8), (.05, 2.75), (.085, 2.8), (.085, 2.86), (.045, 2.93), (.05, 3.12), (.12, 3.2), (.13, 3.25), (.09, 3.27)], seg=8, cap=False)
    bar(p, m, (-.3, 2.72, 0), (.3, 2.72, 0), .028, caps='ab')
    for s in (-1, 1): p.ball(m, .036, s * .3, 2.72, 0, seg=5, n=3)
    p.lathe(m, [(.075, 3.655), (.055, 3.69), (.02, 3.74), (.001, 3.8)], seg=6, cap=False)
    b = p.node('bulb', 0, 3.46, 0); b.ball('glowWarm', .215, 0, 3.46, 0, seg=10, n=6)
@model('city')
def lampGlobeLo(p):
    m = 'metalDark'; p.lathe(m, [(.15, 0), (.12, .6), (.05, .75), (.05, 3.2)], seg=3, cap=False)
    b = p.node('bulb', 0, 3.46, 0); b.ball('glowWarm', .22, 0, 3.46, 0, seg=6, n=3)
@model('city')
def lampPost1(p):
    # ртутный, шестидесятые: прямой столб, короткое плечо с подкосом, эмалевая тарелка
    m = 'metalDark'
    p.lathe(m, [(.16, 0), (.16, .5), (.11, .6), (.09, .7), (.06, 7.35), (.001, 7.45)], seg=7, cap=False)
    p.tube(m, [(0, 7.1, 0), (0, 7.42, .35), (0, 7.5, .9), (0, 7.45, 1.5)], [.036, .03], 5, cap=False); bar(p, m, (0, 6.5, .04), (0, 7.42, .75), .024, sides=3)
    p.lathe(m, [(.36, 7.12), (.3, 7.2), (.13, 7.28), (.1, 7.46), (.06, 7.52), (.001, 7.54)], 0, 0, 1.55, 10, cap=False)
    b = p.node('bulb', 0, 7.1, 1.55); b.lathe('glowWarm', [(.001, 6.93), (.1, 6.97), (.14, 7.08), (.34, 7.135)], 0, 0, 1.55, 10, cap=False)
@model('city')
def lampPost1Lo(p):
    m = 'metalDark'; bar(p, m, (0, 0, 0), (0, 7.4, 0), .15, sides=3); bar(p, m, (0, 7.3, 0), (0, 7.46, 1.5), .06, sides=3)
    p.lathe(m, [(.36, 7.12), (.001, 7.45)], 0, 0, 1.55, 6, cap=False)
    b = p.node('bulb', 0, 7.1, 1.55); b.lathe('glowWarm', [(.001, 6.95), (.34, 7.13)], 0, 0, 1.55, 6, cap=False)
@model('city')
def lampPost2(p):
    # холодный белый: прямой квадратный столб, тонкая плоская голова почти без изгиба
    m = 'metalDark'
    block(p, m, .24, .3, .24, no='d'); bar(p, m, (0, .3, 0), (0, 7.62, 0), .12, .12, caps='b')
    bar(p, m, (0, 7.5, .02), (0, 7.58, 1.15), .05, .07)
    p.box(m, .34, .09, 1.05, 0, 7.55, 1.5, r=.025)
    b = p.node('bulb', 0, 7.54, 1.55); block(b, 'glowWarm', .25, .03, .78, 0, 7.525, 1.55, no='u')
@model('city')
def lampPost2Lo(p):
    m = 'metalDark'; bar(p, m, (0, 0, 0), (0, 7.62, 0), .13, sides=3); bar(p, m, (0, 7.52, 0), (0, 7.58, 1.1), .07, sides=3); block(p, m, .34, .09, 1.05, 0, 7.55, 1.5, no='d')
    b = p.node('bulb', 0, 7.54, 1.55); block(b, 'glowWarm', .26, .03, .8, 0, 7.525, 1.55, no='u')
