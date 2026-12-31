# a_31_glass.py — общая геометрия проёмов салона (по ней стоят стёкла, стойки, уплотнители, дворники) и сами стёкла.
GB, GT, HB, HT = np.array((0, .98, -.98)), np.array((0, 1.36, -.32)), .68, .56
def wind(u, v):
    """Лобовое: u −1..1 поперёк, v 0 низ … 1 верх. Стекло выпуклое, края уходят назад."""
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
    q = GB + (GT - GB) * v[..., None]
    x = u * (HB + (HT - HB) * v)
    bow = u * u * (.085 + (.045 - .085) * v)
    return np.stack([x, q[..., 1] - .010 * u * u + .012 * np.sin(v * PI), q[..., 2] + bow - .010 * np.sin(v * PI)], -1)
def side_x(y): return np.interp(y, [.30, .60, .97, 1.15, 1.345], [.735, .752, .765, .700, .600])     # наружный бок салона по высоте
SILL, RAIL, ZB = .965, 1.338, .235                                                                   # подоконник, верх бокового стекла, стойка B
TUCK = .038                                                                                          # к стойке A бок сходится внутрь: стойка уже
def side_front(v):
    """Передний край бокового стекла: вдоль стойки A."""
    g = wind(1., v)
    y = SILL + (RAIL - SILL) * v
    return np.array((side_x(y) - TUCK * (1 - v), y, g[2] + .050 - .004 * v))
def sidewin(s, u, v):
    """Стекло передней двери: s=±1 сторона, u 0 перед … 1 стойка B, v 0 низ … 1 верх."""
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
    y = SILL + (RAIL - SILL) * v
    zf = np.array([side_front(q)[2] for q in v.ravel()]).reshape(v.shape)
    return np.stack([s * (side_x(y) - TUCK * (1 - v) * (1 - ss(0, .5, u))), y, zf + (ZB - zf) * u], -1)
def patch(p, mat, f, nu, nv, toward, u=(0, 1), v=(0, 1)):
    """Лист f(u, v) с UV 0..1, лицом к точке toward."""
    U, V = np.meshgrid(np.linspace(*u, nu + 1), np.linspace(*v, nv + 1))
    P = f(U, V)
    T = np.stack(np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)), -1)
    K, F, Q = nu + 1, [], []
    for j in range(nv):
        for i in range(nu):
            q = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]
            F.append([a * K + b for a, b in q]); Q.append([tuple(T[a, b]) for a, b in q])
    A = P.reshape(-1, 3)
    f0 = F[len(F) // 2]
    if np.cross(A[f0[1]] - A[f0[0]], A[f0[2]] - A[f0[0]]) @ (np.array(toward, float) - A[f0[0]]) < 0: F, Q = [a[::-1] for a in F], [a[::-1] for a in Q]
    return p.add(A, F, mat, Q)
EYE = (-.36, 1.185, .10)
@model('cabin')
def glassFront(p): patch(p, 'carGlass', lambda u, v: wind(u, v), pick(14, 28), pick(6, 12), EYE, u=(-1, 1))
@model('cabin')
def glassLeft(p): patch(p, 'carGlass', lambda u, v: sidewin(-1, u, v), 4, 5, EYE)
@model('cabin')
def glassRight(p): patch(p, 'carGlass', lambda u, v: sidewin(1, 1 - u, v), 4, 5, EYE)

def sheet_eye(path, names):
    """Из глаз водителя (или --look=yaw,pitch,fov): всё, что собрано, на своих местах салона."""
    hide_all()
    at = dict(wheel=(-.36, .86, -.36), dials=(-.36, .945, -.62), stereo=(.02, .74, -.565), shifter=(.03, .34, -.22), handbrake=(.05, .4, .22), ignition=(-.255, .8, -.44),
        mirror=(0, 1.29, -.42), stalkSignal=(-.42, .86, -.45), stalkWiper=(-.3, .86, -.45))
    for n in names:
        o = bpy.data.objects[PRE + n]
        for x in [o, *o.children_recursive]: x.hide_render = n.startswith('glass') or n in ('carBody', 'carParked')
        o.location = to_bl(np.array(at.get(n, (0, 0, 0)), float))
        if n == 'wheel': o.rotation_euler = (-.42, 0, 0)
        if n == 'wiperBlade': o.location = to_bl(WIPER_AT[0])
    for v in arg('look', '.05,-.13,58').split(';'):
        yaw, pitch, fov = map(float, v.split(','))
        d = np.array((math.sin(yaw) * math.cos(pitch), math.sin(pitch), -math.cos(yaw) * math.cos(pitch)))
        e = np.array(EYE) + (math.sin(yaw) * .05, 0, -(1 - math.cos(yaw)) * .05)
        L = [((-1.6, 2.2, -2.2), (1, .75, .5), 90, .8), ((1.8, 1.6, -1.6), (.8, .5, 1), 45, .8), ((0, 1.3, .7), (.9, .92, 1), 5, .7)]
        shot(f'{path}-{yaw:g}.png', e, e + d, fov, tuple(map(int, arg('size', '1280,720').split(','))), L, (.17, .16, .26))
SHEETS['eye'] = sheet_eye
def glass_g(x, y):
    """Точка стекла по координатам g (м): x от середины, y вверх по стеклу от нижнего края. Копия gToUv из src/art/wipeArc.ts."""
    ln = float(np.linalg.norm(GT - GB)); v = y / ln
    for _ in range(5):
        u = x / (HB + (HT - HB) * min(1., max(0., v))); q = min(1.3, abs(u)); lo, hi = .069 * q * q, ln + .034 * q * q
        v = (y - lo) / (hi - lo)
    return wind(u, v)
WIPER_AT = [glass_g(-.656, .030), glass_g(-.093, -.013)]                                             # оси щёток: WIPERS из src/art/wipeArc.ts
