# b_marks.py — ориентиры, видные за несколько кварталов: важен силуэт против зарева, поэтому рейки толще настоящих. Узлы red1…3 — красные огни.
def red(p, i, x, y, z, r=.3):
    p.lathe('metalDark', [(r * .7, y - r * 1.2), (r * .7, y - r * .5)], x, 0, z, 3, cap=False)
    b = p.node(f'red{i}', x, y, z); b.ball('glowRed', r, x, y, z, seg=5, n=3)
@model('city')
def craneYard(p):
    # козловой кран 22 м: пролёт вдоль x, консоль с обеих сторон, тележка с крюком, кабина
    m = 'metalRust'; Y = 17.6; H = 2.3; X = 15.0; S = 9.2
    for z in (-1.3, 1.3):
        for y in (Y, Y + H): bar(p, m, (-X, y, z), (X, y, z), .42, .42)
        n = 8
        for i in range(n):
            a, b = -X + 2 * X * i / n, -X + 2 * X * (i + 1) / n; u = i % 2; bar(p, m, (a, Y + H * u, z), (b, Y + H * (1 - u), z), .2, sides=3)
    for x in (-X, 0, X):
        for y in (Y, Y + H): bar(p, m, (x, y, -1.5), (x, y, 1.5), .42, caps='ab' if x else '')
    for s in (-1, 1):                            # опоры буквой А по z, внизу балка с тележками
        for z in (-1, 1):
            bar(p, m, (s * S, .9, z * 4.6), (s * (S - .3), Y, z * 1.3), .62, .5); block(p, 'metalDark', .7, .85, 2.0, s * S, 0, z * 4.4, no='d')
        for y, w in ((1.1, 4.5), (9.0, 2.95)): bar(p, m, (s * S, y, -w), (s * S, y, w), .45)
        bar(p, m, (s * S, 1.2, -4.3), (s * S, 9.0, 2.9), .2, sides=3)
        bar(p, m, (s * S, 9.0, 0), (s * (S - 4.2), Y, 0), .3, sides=3)
    # тележка, тросы, крюк, кабина, мачта с огнём
    block(p, 'metalDark', 2.4, .9, 3.0, 3.4, Y + H + .2, 0); block(p, 'metalPaint', 1.8, 1.9, 1.7, -S + 2.6, Y - 2.2, 0); front(p, 'metalDark', -S + 1.85, -S + 3.35, Y - 1.4, Y - .6, .87)
    bar(p, 'metalDark', (3.4, Y, 0), (3.4, 9.4, 0), .1, .3, sides=3)
    block(p, 'metalDark', .8, 1.0, .7, 3.4, 8.5, 0); p.tube('metalDark', [(3.4, 8.5, 0), (3.4, 8.0, 0), (3.75, 7.7, 0), (3.4, 7.4, 0), (3.1, 7.6, 0)], .12, 3, cap=False)
    for i, x in enumerate((-X + .3, X - .3)): red(p, i + 1, x, Y + H + .62, 0)
    bar(p, m, (0, Y + H, 0), (0, 21.6, 0), .22, sides=3); red(p, 3, 0, 21.9, 0)
@model('city')
def waterTower(p):
    # бак на шести ногах, 18 м: круглое дно, конус, балкон, стояк посередине
    m = 'metalRust'; r0, r1, y = 4.2, 3.0, 10.6
    p.lathe(m, [(.4, 9.0), (2.1, 9.65), (3.25, 11.1), (3.25, 15.2), (3.42, 15.3), (.4, 17.2), (.3, 17.6)], seg=10, cap=.5)
    p.lathe('metalDark', [(.38, 0), (.38, 9.1)], seg=4, cap=False); L = [aim(i * PI / 3 + .2, 0) for i in range(6)]; at = lambda d, h: d * lerp(r0, r1, h / y) + (0, h, 0)
    for i, d in enumerate(L):
        e = L[(i + 1) % 6]; bar(p, m, at(d, 0), at(d, y + .4), .38, sides=3)
        for h in (3.6, 7.2): bar(p, m, at(d, h), at(e, h), .17, sides=3)
        for a, b in ((.2, 3.6), (3.6, 7.2)):
            u, v = (d, e) if i % 2 else (e, d); bar(p, m, at(u, a), at(v, b), .09, sides=3)
    n = 10; ringp = lambda r, h: [(r * math.cos(i * 2 * PI / n), h, r * math.sin(i * 2 * PI / n)) for i in range(n)]
    p.loft('metalDark', [ringp(3.0, 10.8), ringp(4.05, 10.95), ringp(3.2, 11.1)], False, False); p.tube('metalDark', ringp(3.98, 12.05), .06, 3, wrap=True)
    for q in ringp(3.98, 11.0)[::2]: bar(p, 'metalDark', q, (q[0], 12.05, q[2]), .06, sides=3)
    for x in (-.28, .28): bar(p, 'metalDark', (x, 11.0, 3.45), (x, 15.4, 3.45), .07, sides=3)
    red(p, 1, 0, 17.95, 0, .26)
@model('city')
def radioMast(p):
    # трёхгранная решётчатая мачта 40 м, сужается; антенны-тарелки на середине
    m = 'metalDark'; H = 37.0; R = lambda h: lerp(2.5, .42, (h / H) ** .82); D = [aim(i * 2 * PI / 3 + PI / 2, 0) for i in range(3)]; at = lambda i, h: D[i % 3] * R(h) + (0, h, 0)
    Y = [0, 6.4, 12.0, 17.0, 21.6, 25.8, 29.8, 33.5, 37.0]
    for i in range(3):
        for a, b in zip(Y[:-1:2], Y[2::2]): bar(p, m, at(i, a), at(i, b), lerp(.42, .24, a / H), sides=3)
        for k, (a, b) in enumerate(zip(Y[:-1], Y[1:])):
            u, v = (i, i + 1) if k % 2 else (i + 1, i); bar(p, m, at(u, a), at(v, b), lerp(.24, .16, a / H), sides=3)
            if k % 2: bar(p, m, at(i, a), at(i + 1, a), lerp(.24, .16, a / H), sides=3)
    p.lathe(m, [(.13, 36.8), (.09, 39.3), (.001, 39.4)], seg=5, cap=False)
    for h, a, r in ((25.5, .5, 1.0), (22.6, 3.3, .85)):
        d = aim(a, 0); c = d * (R(h) + .55) + (0, h, 0); M = Matrix.Translation(Vector(c)) @ Vector((0, 1, 0)).rotation_difference(Vector(d)).to_matrix().to_4x4()
        p.lathe('metalPaint', [(.1, -.35), (r, .1), (.001, -.08)], seg=8, M=M, cap=False); bar(p, m, d * R(h) * .5 + (0, h, 0), c - d * .3, .16, sides=3)
    red(p, 1, 0, 39.65, 0, .32)
    for i, h in ((2, 25.8), (3, 12.0)): q = D[0] * (R(h) + .3); red(p, i, q[0], h + .45, q[2], .3)
