# a_24_handmap.py — карта складок, вен и сухожилий для атласа handR: skin_n (касательные нормали, OpenGL) и skin_ao.
# sh tools/blender/run.sh hands --only=handR --sheet=skin --mode=bake   (с --hi — в textures/hi для подробной сетки)
def dgrad(P, e=2.5e-4):
    I = np.eye(3) * e
    return np.stack([(hand_detail(P + I[i]) - hand_detail(P - I[i])) / (2 * e) for i in range(3)], -1)
def bake_skin(size):
    V, N, F, UV = BUILT['handR'].low
    n = np.zeros((size, size, 3)); n[..., 2] = 1
    ao, hit = np.ones((size, size)), np.zeros((size, size), bool)
    px, tri, bar = [], [], []
    for i, t in enumerate(UV * size - .5):                       # какой точке сетки отвечает каждый тексель
        lo, hi = np.floor(t.min(0)).astype(int), np.ceil(t.max(0)).astype(int) + 1
        X, Y = np.meshgrid(np.arange(max(lo[0], 0), min(hi[0], size)), np.arange(max(lo[1], 0), min(hi[1], size)))
        a, b, c = t
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        w1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d
        w2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        m = (w1 >= -.02) & (w2 >= -.02) & (w1 + w2 <= 1.02)
        if not m.any(): continue
        px.append(np.stack([Y[m], X[m]], 1)); tri.append(np.full(m.sum(), i)); bar.append(np.stack([1 - w1[m] - w2[m], w1[m], w2[m]], 1))
    px, tri, bar = np.vstack(px), np.concatenate(tri), np.vstack(bar)
    A, U = V[F[tri]], UV[tri]
    P, M = np.einsum('ij,ijk->ik', bar, A), unit(np.einsum('ij,ijk->ik', bar, N[F[tri]]))
    S, D, H, O = np.empty_like(P), np.empty_like(P), np.empty(len(P)), np.ones(len(P))
    for i in range(0, len(P), 60000):
        q = slice(i, i + 60000)
        S[q] = fsnap(hand_field, P[q], 2)
        g = fgrad(hand_field, S[q])
        h = dgrad(S[q])
        D[q] = unit(g - (h - g * np.einsum('ij,ij->i', g, h)[:, None]))
        H[q] = hand_detail(S[q])
        for r, k in ((.003, .35), (.007, .25)): O[q] -= k * np.clip(1 - hand_field(S[q] + g * r) / r, 0, 1)
    # касательный базис как в three: градиенты u и v по треугольнику, общий множитель
    e1, e2 = A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]
    s1, s2 = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
    d = np.sign(np.einsum('ij,ij->i', M, np.cross(e1, e2)))[:, None]
    p1, p0 = np.cross(e2, M), np.cross(M, e1)
    T, B = (p1 * s1[:, :1] + p0 * s2[:, :1]) * d, (p1 * s1[:, 1:] + p0 * s2[:, 1:]) * d
    k = 1 / np.sqrt(np.maximum((T * T).sum(1), (B * B).sum(1)))[:, None]
    c = np.linalg.solve(np.stack([T * k, B * k, M], 2) + np.eye(3) * 1e-9, D[..., None])[..., 0]
    c = unit(c)
    n[px[:, 0], px[:, 1]] = c
    ao[px[:, 0], px[:, 1]] = np.clip(O + np.clip(H / .0006, -1, 0) * .45, .15, 1)
    hit[px[:, 0], px[:, 1]] = True
    for _ in range(10):                                           # поля вокруг листов
        acc, an, w = np.zeros_like(n), np.zeros_like(ao), np.zeros_like(ao)
        for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
            h = np.roll(hit, (dy, dx), (0, 1)); w += h
            acc += np.roll(n, (dy, dx), (0, 1)) * h[..., None]; an += np.roll(ao, (dy, dx), (0, 1)) * h
        g = ~hit & (w > 0)
        n[g] = unit(acc[g]); ao[g] = an[g] / w[g]; hit |= g
    ang = np.degrees(np.arccos(np.clip(c[:, 2], -1, 1)))
    print(f'  карта {size}: занято {len(px) / size ** 2:.0%}, отклонение нормали медиана {np.median(ang):.1f}°, 99 % {np.percentile(ang, 99):.0f}°')
    return n, ao
def save_png(path, a):
    h, w = a.shape[:2]
    im = bpy.data.images.new(PRE + 'im', w, h, alpha=False, is_data=True)
    q = np.ones((h, w, 4), np.float32)
    q[..., :3] = a if a.ndim == 3 else a[..., None]
    im.pixels.foreach_set(q.ravel())
    im.filepath_raw, im.file_format = path, 'PNG'
    im.save()
    bpy.data.images.remove(im)
def sheet_bake(path, names):
    n, ao = bake_skin(int(arg('size', '1024')))
    save_png(path + '_n.png', n * .5 + .5)
    save_png(path + '_ao.png', ao)
    print('карты', path + '_n.png')
SHEETS['bake'] = sheet_bake
