# a_42_panels.py — щиток приборов и кассетная магнитола. Цифры и шкалы рисует текстура dialFace / stereoFace по UV 0..1 листа.
DIAL_TILT = -14   # щиток откинут лицом вверх, к глазам
def arrow(q, mat, s, w, h, z, x=0, y=0):
    P = [(-.5, 0), (0, .5), (0, .2), (.5, .2), (.5, -.2), (0, -.2), (0, -.5)]
    return q.prism(mat, [(x + s * a * w, y + b * h) for a, b in P], .0008, 0, 0, z, axis='z', b=0)

@model('cabin')
def dials(p):
    """Начало — середина стекла щитка (−.36 .945 −.62). Большие шкалы ⌀88: слева тахометр, справа спидометр; между ними топливо и температура.
    Стрелки: поворот 0 — вверх, + против часовой (местная z узла смотрит на водителя)."""
    T = rot(rx=DIAL_TILT)
    def at(q): q.stack.append(T); return q
    at(p)
    k = pick(3, 6)
    W, H = .318, .106
    o = rrect(W, H, .012, k)
    # лист шкал одним куском: UV 0..1 на 318×106 мм
    p.add([(x, y, -.010) for x, y in o], [list(range(len(o)))], 'dialFace', [[(.5 + x / W, .5 + y / H) for x, y in o]])
    p.loft('dashHard', [[(x, y, z) for x, y in c] for c, z in ((rrect(W + .012, H + .012, .016, k), -.014), (rrect(W + .012, H + .012, .016, k), .004), (rrect(W + .004, H + .004, .013, k), .006), (rrect(W, H, .012, k), .002), (rrect(W, H, .012, k), -.012))], False, False)
    n = pick(32, 56)
    for x in (-.098, .098):                                                                              # рельефные кольца
        p.lathe('dashHard', [(.0465, -.0098), (.0462, -.0050), (.0448, -.0042), (.0438, -.0052), (.0436, -.0098)], x, 0, 0, seg=n, axis='z', cap=False)
    for y in (.021, -.021): p.lathe('dashHard', [(.0225, -.0098), (.0222, -.0062), (.0212, -.0056), (.0206, -.0098)], 0, y * 1.05, 0, seg=pick(24, 40), axis='z', cap=False)
    Q = np.array(T.to_3x3())
    def needle(name, x, y, L, w, z=-.0065):
        c = Q @ np.array((x, y, z))
        q = p.node(name, *c); q.R = Q; at(q)
        q.loft('dialNeedle', [[(x + a, y + h, z + b) for a, b in ((-v, 0), (v, 0), (0, .0010))] for h, v in ((-L * .18, w * .9), (0, w), (L * .8, w * .45), (L, w * .2))])
        q.lathe('dashHard', [(w * 4.4, -.0006), (w * 4.2, .0020), (w * 3, .0030), (.0001, .0031)], x, y, z, seg=pick(14, 24), axis='z', cap=False)
    needle('revNeedle', -.098, 0, .036, .0011)
    needle('speedNeedle', .098, 0, .036, .0011)
    needle('fuelNeedle', 0, .022, .0155, .0008)
    needle('tempNeedle', 0, -.022, .0155, .0008)
    for name, x, mat, s in (('arrowLeft', -.036, 'lampGreen', 1), ('arrowRight', .036, 'lampGreen', -1), ('brakeLamp', 0, 'lampRed', 0)):
        c = Q @ np.array((x, .0455 if s else 0, -.0088))
        q = p.node(name, *c); q.R = Q; at(q)
        if s: arrow(q, mat, s, .0125, .0110, -.0088, x, .0440)
        else: q.prism(mat, rrect(.0150, .0045, .0012, 2, x, 0), .0008, 0, 0, -.0088, axis='z', b=0)

@model('cabin')
def stereo(p):
    """Начало — середина лица (.02 .74 −.565), развёрнута к водителю. Лицо 180×52. Ручки ⌀18, выступ 14 мм; кассета ездит по местной z наружу."""
    yaw = STK['yaw']
    T = rot(ry=yaw); Q = np.array(T.to_3x3())
    def nd(name, x, y, z, up=p):
        q = up.node(name, *(Q @ np.array((x, y, z)))); q.R = Q; q.stack.append(T); return q
    p.stack.append(T)
    k = pick(3, 5)
    # лицо с вырезом щели и окна шкалы: шасси, фаски
    p.loft('stereoFace', [[(x, y, z) for x, y in c] for c, z in ((rrect(.180, .052, .0035, k), -.012), (rrect(.180, .052, .0035, k), .0035), (rrect(.1775, .0495, .003, k), .0048))], False, False)
    out, slot, win = rrect(.1775, .0495, .003, k), rrect(.106, .0165, .0015, 2, 0, -.0095), rrect(.104, .0125, .0012, 2, 0, .0115)
    plate(p, 'stereoFace', out, [slot, win], .002, 0, 0, .0038, back=False)
    # лист лица с рисунком: UV 0..1 на всё лицо считает сам художник по метрам; шкала — отдельный светящийся лист
    p.add([(-.052, .0053, .0012), (.052, .0053, .0012), (.052, .0177, .0012), (-.052, .0177, .0012)], [[0, 1, 2, 3]], 'stereoGlow', [[(0, 0), (1, 0), (1, 1), (0, 1)]])
    for a, b, c, d in ((-.0535, -.018, .0535, -.018), (-.0535, -.0008, .0535, -.0008)): p.box('rubber', .106, .0012, .055, 0, b - .0006, -.0265, r=0)
    for s in (-1, 1): p.box('rubber', .0012, .0175, .055, s * .0532, -.0182, -.0265, r=0)
    p.panel('rubber', .108, .019, 0, -.0095, -.053)
    # клавиши под шкалой и у ручек
    for i in range(5): p.box('dashHard', .0125, .0050, .0045, (i - 2) * .0165, .0205, .0058, r=.0012)
    for s in (-1, 1): p.box('dashHard', .0105, .0062, .0050, s * .0715, -.0215, .0062, r=.0014)
    for name, s in (('volume', -1), ('tune', 1)):
        q = nd(name, s * .072, -.002 + .0015, .0048)
        x, y, z = s * .072, -.0005, .0048
        n = pick(20, 36)
        q.lathe('dashHard', [(.0118, 0), (.0118, .0022), (.0105, .0030)], x, y, z, seg=n, axis='z', cap=False)
        flutes(q, 'chrome', [(.0090, .0030), (.0090, .0118)], pick(18, 28), .05, x, y, z, axis='z')
        q.lathe('chrome', [(.0089, .0118), (.0080, .0140), (.0062, .0140), (.0056, .0134), (.0001, .0134)], x, y, z, seg=n, axis='z', cap=False)
        q.box('dashHard', .0012, .0042, .0008, x, y + .0036, z + .0138, r=0)
    # откидная шторка щели: шарнир сверху, открывается внутрь
    d = nd('door', 0, -.0016, .0030)
    d.box('stereoFace', .1045, .0158, .0014, 0, -.0176, .0030, r=.0004)
    d.box('chrome', .1000, .0010, .0008, 0, -.0165, .0040, r=0)
    # кассета: стандарт 100×64×12, в покое внутри
    c = nd('cassette', 0, -.0095, -.050)
    y0, z0 = -.0095, -.0365
    c.box('cassette', .1002, .0118, .0635, 0, y0 - .0059, z0 - .0005 + .0, r=.0014)
    c.panel('paperTag', .088, .040, 0, y0 + .0061, z0 + .006, rx=-90, full=True)
    c.panel('paperTag', .086, .0075, 0, y0, z0 + .03135, full=True)
    for s in (-1, 1): c.lathe('rubber', [(.0052, .0063), (.0001, .0063)], s * .0213, y0, z0 - .002, seg=12, cap=False)
    # указатель шкалы
    q = nd('scaleNeedle', 0, .0115, .0022)
    q.box('dialNeedle', .0011, .0112, .0009, 0, .0059, .0022, r=0)
    p.stack.pop()
