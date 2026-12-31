# a_00_lib.py — модельер А: цвета просмотра, матрицы, запись GLB со скелетом, позы и съёмка листов (в позе, из глаз водителя).
import os
import sys
HI = bool(globals().get('HI'))
def pick(lo, hi): return hi if HI else lo
def arg(k, d=None):
    for a in sys.argv:
        if a == '--' + k: return '1'
        if a.startswith('--' + k + '='): return a.split('=', 1)[1]
    return d
COL.update(dash=(.075, .07, .072), dashHard=(.05, .048, .05), dashTrim=(.42, .3, .19), rimLeather=(.045, .038, .036), chrome=(.72, .73, .75),
    fabricSeat=(.2, .15, .13), headliner=(.42, .38, .34), carpet=(.09, .075, .07), rubber=(.03, .03, .032), dialFace=(.05, .045, .04),
    dialNeedle=(1, .35, .08), stereoFace=(.06, .06, .065), stereoGlow=(.35, .8, .45), lampGreen=(.1, .8, .25), lampRed=(.85, .08, .05),
    cassette=(.62, .58, .5), mirrorGlass=(.35, .42, .5), carGlass=(.6, .7, .75, .18), carPaint=(.09, .12, .2), paperTag=(.8, .74, .6),
    skin=(.72, .47, .34), nail=(.82, .58, .48), sleeve=(.065, .07, .095), cuff=(.045, .048, .066), denim=(.06, .08, .14), watchCase=(.62, .62, .62),
    watchFace=(.75, .72, .62), watchStrap=(.12, .07, .045), glowWarm=(1, .8, .5), glowRed=(1, .15, .1))
HI_MODELS['hands'] = ['handR', 'sleeve', 'watch']
HI_MODELS['cabin'] = ['wheel', 'cabinShell', 'shifter', 'handbrake', 'dials', 'stereo', 'mirror', 'ignition', 'carBody']
METAL = (*METAL, 'chrome', 'watchCase')

def nrm(v): v = np.asarray(v, float); return v / np.linalg.norm(v)
def ss(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def Rx(a): c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Ry(a): c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def Rz(a): c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def m4(R, t): M = np.eye(4); M[:3, :3] = R; M[:3, 3] = t; return M

class Rig:
    """Скелет: кости по порядку (родитель раньше ребёнка). Ось кости — местная −z, тыл — +y; сгиб к ладони — поворот x на минус угол."""
    def __init__(s): s.names, s.par, s.W = [], [], []
    def bone(s, name, par, at, R): s.names.append(name); s.par.append(-1 if par is None else s.names.index(par)); s.W.append(m4(R, at)); return s
    def local(s, i): return s.W[i] if s.par[i] < 0 else np.linalg.inv(s.W[s.par[i]]) @ s.W[i]
    def world(s, rot3=None, local=None):
        """rot3: имя → матрица 3×3, заменяет местный поворот; local: имя → домножение справа к повороту покоя."""
        out = []
        for i, n in enumerate(s.names):
            L = s.local(i).copy()
            if rot3 and n in rot3: L[:3, :3] = rot3[n]
            if local and n in local: L[:3, :3] = L[:3, :3] @ local[n]
            out.append(L if s.par[i] < 0 else out[s.par[i]] @ L)
        return out
    def pose(s, rot3=None, local=None): return [a @ np.linalg.inv(b) for a, b in zip(s.world(rot3, local), s.W)]
def lbs(V, N, W, M):
    """Обычный линейный скиннинг, как в three."""
    A = np.einsum('vb,bij->vij', W, np.array(M)); P = np.einsum('vij,vj->vi', A, np.c_[V, np.ones(len(V))])[:, :3]
    return P, unit(np.einsum('vij,vj->vi', A[:, :3, :3], N))

def limit4(W):
    """Не больше четырёх костей на вершину, сумма 1."""
    W = W.copy()
    th = np.sort(W, 1)[:, -4][:, None] if W.shape[1] > 4 else 0
    W[W < np.maximum(th, .004)] = 0
    return W / W.sum(1, keepdims=True)

# ---------- запись GLB: как в output.py, но узел с p.rig получает скелет и веса (p.wv — точки, p.ww — веса) ----------
_write_plain = write_glb
def write_glb(path, names):
    if not any(getattr(q, 'rig', None) for n in names for q in walk(BUILT[n])): return _write_plain(path, names)
    from mathutils.kdtree import KDTree
    J = dict(asset=dict(version='2.0', generator='miniNightDrive tools/blender'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[],
        materials=[], accessors=[], bufferViews=[], skins=[])
    B, mats, pools, count = bytearray(), [], {}, 0
    CT = {'uint8': 5121, 'uint16': 5123, 'uint32': 5125, 'float32': 5126}
    def acc(a, typ, kind, mm=False, norm=False):
        a = np.ascontiguousarray(a)
        v = pools.setdefault(kind, (len(pools), bytearray()))
        off = len(v[1])
        v[1].extend(a.tobytes())
        v[1].extend(b'\0' * (-len(v[1]) % 4))
        e = dict(bufferView=v[0], componentType=CT[a.dtype.name], count=a.shape[0], type=typ)
        if off: e['byteOffset'] = off
        if norm: e['normalized'] = True
        if mm: e.update(min=[round(float(x), 5) for x in a.min(0)], max=[round(float(x), 5) for x in a.max(0)])
        J['accessors'].append(e)
        return len(J['accessors']) - 1
    def trs(nd, L):
        if np.abs(L[:3, 3]).max() > 1e-6: nd['translation'] = [round(float(x), 6) for x in L[:3, 3]]
        if np.abs(L[:3, :3] - np.eye(3)).max() > 1e-6:
            k = Matrix(L[:3, :3].tolist()).to_quaternion()
            nd['rotation'] = [round(v, 7) for v in (k.x, k.y, k.z, k.w)]
        return nd
    def prims(p, rig):
        nonlocal count
        P, N, UV, M = p.tri
        count += len(M)
        full = np.hstack([trim((P - p.pivot) @ p.R, 15), trim(N @ p.R, 9), trim(UV, 13)]).astype(np.float32)
        out = []
        if rig:
            kd = KDTree(len(p.wv))
            for i, v in enumerate(p.wv): kd.insert(v, i)
            kd.balance()
        for m in dict.fromkeys(M):
            W = full[np.repeat(M == m, 3)]
            _, first, inv = np.unique(np.round(W * ((18137.,) * 3 + (41.37,) * 3 + (4031.7,) * 2)) + 0.0, axis=0, return_index=True, return_inverse=True)
            W = W[first]
            if m not in mats: mats.append(m); J['materials'].append(dict(name=str(m)))
            at = dict(POSITION=acc(W[:, :3], 'VEC3', 'pos', True), NORMAL=acc(W[:, 3:6], 'VEC3', 'nor'), TEXCOORD_0=acc(W[:, 6:8], 'VEC2', 'uv'))
            if rig:
                q = p.ww[[kd.find(v)[1] for v in W[:, :3].astype(float)]]
                if q.shape[1] < 4: q = np.hstack([q, np.zeros((len(q), 4 - q.shape[1]))])
                o = np.argsort(-q, 1)[:, :4]
                w = np.take_along_axis(q, o, 1)
                w = np.round(w / w.sum(1, keepdims=True) * 255).astype(int)
                w[:, 0] += 255 - w.sum(1)
                o[w == 0] = 0
                at.update(JOINTS_0=acc(o.astype(np.uint8), 'VEC4', 'jnt'), WEIGHTS_0=acc(w.astype(np.uint8), 'VEC4', 'wgt', norm=True))
            out.append(dict(attributes=at, indices=acc(inv.ravel().astype(np.uint16), 'SCALAR', 'idx'), material=mats.index(m)))
        J['meshes'].append(dict(primitives=out))
        return len(J['meshes']) - 1
    def node(p, up):
        i = len(J['nodes'])
        nd = trs(dict(name=p.name), m4(up.R.T @ p.R, up.R.T @ (p.pivot - up.pivot)))
        J['nodes'].append(nd)
        rig, kids = getattr(p, 'rig', None), []
        if rig:
            b0 = len(J['nodes'])
            J['nodes'] += [trs(dict(name=n), rig.local(k)) for k, n in enumerate(rig.names)]
            for k, a in enumerate(rig.par):
                if a >= 0: J['nodes'][b0 + a].setdefault('children', []).append(b0 + k)
                else: kids.append(b0 + k)
            ibm = np.array([np.linalg.inv(w).T.ravel() for w in rig.W]).astype(np.float32)
            J['skins'].append(dict(joints=[b0 + k for k in range(len(rig.names))], inverseBindMatrices=acc(ibm, 'MAT4', 'ibm')))
            J['nodes'].append(dict(name=p.name + 'Mesh', mesh=prims(p, rig), skin=len(J['skins']) - 1))
            kids.append(len(J['nodes']) - 1)
        elif p.tri: nd['mesh'] = prims(p, None)
        kids += [node(k, p) for k in p.kids]
        if kids: nd['children'] = kids
        return i
    for n in names: J['scenes'][0]['nodes'].append(node(BUILT[n], Part('root')))
    for k, (_, d) in pools.items():
        v = dict(buffer=0, byteOffset=len(B), byteLength=len(d))
        if k != 'ibm': v['target'] = 34963 if k == 'idx' else 34962
        J['bufferViews'].append(v)
        B.extend(d)
    J['buffers'] = [dict(byteLength=len(B))]
    js = json.dumps(J, separators=(',', ':'), ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    size = 28 + len(js) + len(B)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, size) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(B), b'BIN\0') + bytes(B))
    print(path, f'{size / 1e6:.3f} МБ, {len(names)} моделей, есть скелеты, {count} треугольников')

# ---------- съёмка: Eevee, перспектива, свой свет ----------
def obj_tri(name, tri):
    """Суп треугольников (P, N, UV, M) → объект с нормалями."""
    P, N, UV, mm = tri
    n = len(P)
    me = bpy.data.meshes.new(PRE + name)
    me.from_pydata([tuple(v) for v in to_bl(np.asarray(P))], [], [(i, i + 1, i + 2) for i in range(0, n, 3)])
    names = list(dict.fromkeys(mm))
    for m in names: me.materials.append(material(str(m)))
    me.polygons.foreach_set('material_index', [names.index(m) for m in mm])
    me.polygons.foreach_set('use_smooth', [True] * (n // 3))
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(UV).ravel())
    me.normals_split_custom_set([tuple(v) for v in to_bl(np.asarray(N))])
    me.update()
    o = bpy.data.objects.new(PRE + name, me)
    scene().collection.objects.link(o)
    return o
GLOW = ('dialNeedle', 'stereoGlow', 'lampGreen', 'lampRed', 'glowWarm', 'glowRed')
def nodes_mat(n):
    m = material(n)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    if not b: return
    c = (*COL[n], 1)[:4]
    b.inputs['Base Color'].default_value = (*c[:3], 1)
    b.inputs['Metallic'].default_value = .9 if n in METAL else 0
    b.inputs['Roughness'].default_value = dict(skin=.5, nail=.3, rimLeather=.45, chrome=.18, dash=.62, dashHard=.35, carPaint=.25, mirrorGlass=.1).get(n, .75)
    if n in GLOW: b.inputs['Emission Color'].default_value = (*c[:3], 1); b.inputs['Emission Strength'].default_value = 1.2
def shot(path, eye, at, fov=40, size=(900, 700), lights=(), world=(.02, .02, .035), ortho=0, expo=0):
    """Снимок сцены; координаты игровые. lights: (точка, цвет, ватты, размер)."""
    s = scene()
    try: s.render.engine = 'BLENDER_EEVEE'
    except TypeError: s.render.engine = 'BLENDER_EEVEE_NEXT'
    for n in {m.name[len(PRE):] for m in bpy.data.materials if m.name.startswith(PRE)}: nodes_mat(n)
    s.eevee.taa_render_samples = 24
    s.view_settings.view_transform = 'Standard'
    s.view_settings.exposure = expo
    w = bpy.data.worlds.get(PRE + 'w') or bpy.data.worlds.new(PRE + 'w')
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (*world, 1)
    for o in [o for o in s.objects if o.type == 'LIGHT']: bpy.data.objects.remove(o)
    V3 = lambda q: Vector(to_bl(np.array(q, float)))
    for i, (p, c, e, r) in enumerate(lights):
        l = bpy.data.lights.new(PRE + f'l{i}', 'AREA')
        l.energy, l.color, l.size = e, c, r
        o = bpy.data.objects.new(PRE + f'l{i}', l)
        s.collection.objects.link(o)
        o.location = V3(p)
        o.rotation_euler = (V3(at) - o.location).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.objects.get(PRE + 'cam') or bpy.data.objects.new(PRE + 'cam', bpy.data.cameras.new(PRE + 'cam'))
    if cam.name not in s.collection.objects: s.collection.objects.link(cam)
    d = cam.data
    d.type = 'ORTHO' if ortho else 'PERSP'
    d.clip_start = .01
    d.sensor_fit = 'VERTICAL'
    if ortho: d.ortho_scale = ortho
    else: d.angle = fov * D2R
    cam.matrix_world = Matrix.Translation(V3(eye)) @ (V3(at) - V3(eye)).to_track_quat('-Z', 'Y').to_matrix().to_4x4()
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = size
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = 'PNG'
    s.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=s.name)
    print('снимок', path)
def hide_all():
    for o in scene().objects: o.hide_render = o.type in ('MESH', 'EMPTY')
_plain_sheet = sheet
SHEETS = {}   # режим → функция(путь без .png, имена); запуск: --only=модель --sheet=имя --mode=режим
def sheet(path, names, *a):
    m = arg('mode')
    return SHEETS[m](path[:-4], names) if m else _plain_sheet(path, names, *a)
