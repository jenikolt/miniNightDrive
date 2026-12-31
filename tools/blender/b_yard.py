# b_yard.py — заправка, будка стоянки, парковый светильник, щит на ногах. Лицо +Z — к дороге.
def beam4(p, mat, a, b, w, d=None, **k): return bar(p, mat, a, b, w, d, caps='ab', **k)
@model('city')
def pumpRoof(p):
    # навес 9×6: снизу светятся шесть больших плит, по поясу цветная полоса; две колонки на островке
    W, D, y0, y1 = 9.0, 6.0, 4.4, 5.15; m, k = 'metalPaint', 'metalDark'
    def belt(mat, a, b, e):                      # пояс навеса на высоте a…b, вынос e
        r = lambda y: [(W / 2 + e, y, -D / 2 - e), (-W / 2 - e, y, -D / 2 - e), (-W / 2 - e, y, D / 2 + e), (W / 2 + e, y, D / 2 + e)]
        p.loft(mat, [r(a), r(b)], False, False, boxuv=True)
    belt(m, y0, y0 + .2, 0); belt('plasticCity', y0 + .2, y0 + .42, .02); belt(m, y0 + .42, y1, 0)
    ring4 = lambda e, y: [(-W / 2 - e, y, D / 2 + e), (W / 2 + e, y, D / 2 + e), (W / 2 + e, y, -D / 2 - e), (-W / 2 - e, y, -D / 2 - e)]
    quad(p, 'roofTop', ring4(0, y1 - .12)); quad(p, m, ring4(0, y0)[::-1])
    for x0, x1, z0, z1 in ((-W / 2, W / 2, -D / 2, -D / 2 + .12), (-W / 2, W / 2, D / 2 - .12, D / 2), (-W / 2, -W / 2 + .12, -D / 2 + .12, D / 2 - .12), (W / 2 - .12, W / 2, -D / 2 + .12, D / 2 - .12)):
        quad(p, m, [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)])
    g = p.node('bulb', 0, y0 - .02, 0)
    for i in range(3):
        for z in (-1.5, 1.5): block(g, 'glowCold', 2.3, .05, 1.9, -2.9 + i * 2.9, y0 - .05, z, no='u')
    # колонны, островок
    for s in (-1, 1):
        p.box(m, .34, y0 - .15, .34, s * 3.1, .15, 0, r=.03); block(p, 'plasticCity', .37, .5, .37, s * 3.1, .75, 0, no='')
    slab(p, 'concrete', 7.4, 1.25, 0, .16, r=.6, b=.02, seg=4)
    # колонки-автоматы восьмидесятых: высокий шкаф, табло с двух сторон, пистолет на шланге
    for x in (-1.25, 1.25):
        p.box('plasticCity', .82, 1.05, .5, x, .16, 0, r=.03); p.box(m, .86, .62, .54, x, 1.21, 0, r=.03); p.box(k, .7, .1, .4, x, 1.83, 0, r=.02)
        for s in (0, 180):
            with p.at(x, 0, 0, ry=s):
                front(p, k, -.36, .36, 1.28, 1.76, .274); front(p, 'glowWarm', -.3, .3, 1.5, 1.7, .28); front(p, k, -.3, .3, .36, .9, .254)
                p.box(k, .07, .24, .1, .45, 1.0, .1, r=.01); p.tube(k, [(.45, 1.05, .15), (.5, .5, .24), (.47, .3, .2), (.44, .62, .1), (.42, 1.5, .08)], .016, 4, cap=False)
    p.box(k, .5, .85, .4, 0, .16, 0, r=.05)                 # урна с вёдрами между ними
    p.node('sign', 0, y0 + .52, D / 2 + .02)
@model('city')
def pumpRoofLo(p):
    W, D, y0 = 9.0, 6.0, 4.4; m = 'metalPaint'
    block(p, m, W, .75, D, 0, y0, 0); g = p.node('bulb', 0, y0 - .02, 0); block(g, 'glowCold', 8.1, .05, 4.9, 0, y0 - .05, 0, no='ulrfb')
    for s in (-1, 1): block(p, m, .36, y0, .36, s * 3.1, 0, 0, no='ud'); block(p, 'plasticCity', .84, 1.75, .52, s * 1.25, .1, 0, no='d')
    block(p, 'concrete', 7.4, .16, 1.25, no='d')
@model('city')
def booth(p):
    # будка стоянки: окна на три стороны, тёплая лампа под потолком, козырёк; шлагбаум вправо, узел arm — поворот вокруг z, открыт +80°
    m, k = 'metalPaint', 'metalDark'
    block(p, 'concrete', 1.75, .14, 1.55, no='d'); w, d = 1.5, 1.3
    p.box(m, w, .95, d, 0, .14, 0, r=.02)
    for x in (-1, 1):
        for z in (-1, 1): block(p, m, .09, 1.05, .09, x * (w / 2 - .045), 1.09, z * (d / 2 - .045), no='ud')
    block(p, m, w - .1, 1.05, .05, 0, 1.09, -d / 2 + .05, no='ud')
    p.box(k, w + .1, .045, .22, 0, 1.08, d / 2 + .05, r=.01)
    p.box(m, w + .5, .16, d + .5, 0, 2.14, .06, r=.03); p.box('plasticCity', w + .54, .07, d + .54, 0, 2.19, .06, r=.0)
    b = p.node('bulb', 0, 2.08, 0); block(b, 'glowWarm', .9, .05, .22, 0, 2.085, 0, no='u')
    p.hull(k, [(1.1, .28, -.12, .42, .24, 2.4), (1.5, .28, -.12, .36, .24, 2.4), (1.58, .28, -.1, .14, .16, 2.2)], 'y', 7); p.ball(k, .11, .28, 1.68, -.1, seg=6, n=4)   # сторож
    g = p.node('glass', 0, 1.6, 0)
    front(g, 'glassCity', -w / 2 + .09, w / 2 - .09, 1.12, 2.14, d / 2 - .03)
    for s in (-1, 1):
        with g.at(ry=s * 90): front(g, 'glassCity', -d / 2 + .09, d / 2 - .09, 1.12, 2.14, w / 2 - .03)
    # тумба и стрела
    p.box('plasticCity', .3, 1.05, .34, 1.35, 0, .2, r=.03); block(p, 'concrete', .42, .06, .46, 1.35, 0, .2, no='d')
    a = p.node('arm', 1.35, .92, .42)
    a.cyl(k, .1, .07, 1.35, .92, .37, seg=8, axis='z'); L = 3.1
    for i in range(8): x = 1.35 - .35 + i * (L + .35) / 8; block(a, 'metalPaint' if i % 2 else 'cloth', (L + .35) / 8, .1, .05, x + (L + .35) / 16, .87, .46, no='lr' if 0 < i < 7 else ('r' if i == 0 else 'l'))
    block(a, k, .28, .22, .09, 1.02, .81, .46)
    block(p, k, .07, .82, .07, 1.35 + L - .06, 0, .46, no='d')
@model('city')
def parkGlow(p):
    # низкий парковый светильник: столбик, три кольца, тёплый пояс под шляпкой
    m = 'metalDark'
    p.lathe(m, [(.1, 0), (.062, .05), (.062, .7), (.082, .73), (.05, .735)], seg=7, cap=False)
    for y in (.775, .83): p.lathe(m, [(.05, y), (.087, y + .009), (.05, y + .018)], seg=7, cap=False)
    p.lathe(m, [(.05, .89), (.096, .905), (.06, .965), (.001, .99)], seg=7, cap=False)
    b = p.node('bulb', 0, .815, 0); b.lathe('glowWarm', [(.054, .73), (.054, .9)], seg=7, cap=False)
@model('city')
def boardLegs(p):
    # щит 6×3 на двух ногах: полотно 5.9×2.9 ставят в узел sign, сзади раскосы, сверху четыре светильника
    m = 'metalDark'; y0 = 3.2; yc = y0 + 1.55
    for s in (-1, 1):
        x = s * 1.75
        bar(p, m, (x, 0, -.14), (x, y0 + 3.0, -.14), .26, .26, up=(0, 0, 1), caps='b'); block(p, 'concrete', .7, .25, .8, x, 0, -.2, no='d')
        bar(p, m, (x, .2, -1.3), (x, y0 + .6, -.2), .12); block(p, 'concrete', .4, .2, .4, x, 0, -1.3, no='d')
    # рама и задняя стенка
    for y in (y0, y0 + 3.02): beam4(p, m, (-3.05, y + .04, .06), (3.05, y + .04, .06), .16, .1)
    for s in (-1, 1): beam4(p, m, (s * 3.0, y0, .06), (s * 3.0, y0 + 3.05, .06), .1, .16, up=(0, 0, 1))
    front(p, m, -3.0, 3.0, y0 + .05, y0 + 3.05, .1); quad(p, 'metalPaint', [(3.0, y0 + .05, .0), (-3.0, y0 + .05, .0), (-3.0, y0 + 3.05, .0), (3.0, y0 + 3.05, .0)])
    for i in range(5): x = -2.4 + i * 1.2; bar(p, m, (x, y0 + .05, -.03), (x, y0 + 3.05, -.03), .07, sides=3)
    # мостки под полотном и лампы на вылете
    for z in (.3, .62): bar(p, m, (-3.0, y0 - .08, z), (3.0, y0 - .08, z), .05, caps='ab')
    for x in (-2.4, -.8, .8, 2.4): bar(p, m, (x, y0 - .02, .05), (x, y0 - .08, .64), .045, sides=3)
    b = p.node('bulb', 0, y0 + 3.35, .95)
    for x in (-2.25, -.75, .75, 2.25):
        bar(p, m, (x, y0 + 3.08, .05), (x, y0 + 3.42, .9), .035, sides=3)
        p.prism(m, [(.82, y0 + 3.45), (1.1, y0 + 3.4), (1.08, y0 + 3.32), (.84, y0 + 3.36)], .42, x, 0, 0, axis='x', b=0); block(b, 'glowWarm', .36, .02, .2, x, y0 + 3.315, .95, no='u', rx=12)
    p.node('sign', 0, yc, .13)
