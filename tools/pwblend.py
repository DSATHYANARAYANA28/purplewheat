"""Shared Blender helpers: shapes, weathering, node shorthand, baking and export."""
import bpy, bmesh, math, os, sys, time
from mathutils import Vector, noise

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
A = lambda n: os.path.abspath(os.path.join(ROOT, 'tools/.assets', n))
QUICK = 'quick' in sys.argv
SIZE = 512 if QUICK else 1024
T0 = time.time()
log = lambda *a: print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = 'CYCLES'
S.cycles.device = 'CPU'
S.cycles.samples = 12 if QUICK else 24
S.world = bpy.data.worlds.new('w')


# ---------------------------------------------------------------- shapes (Z up, metres-ish)
def active(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def lathe(name, prof, seg=96):
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for a in [i / seg * math.tau for i in range(seg)]] for r, z in prof]
    closed = prof[0] == prof[-1]
    if closed:
        for v in rings.pop(): bm.verts.remove(v)
    n = len(rings)
    for j in range(n if closed else n - 1):
        a, b = rings[j], rings[(j + 1) % n]
        for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    if not closed:
        bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o)
    return o


def modify(o, kind, **kw):
    m = o.modifiers.new(kind, kind)
    for k, v in kw.items(): setattr(m, k, v)
    active(o)
    bpy.ops.object.modifier_apply(modifier=m.name)


def sculpt(o, fn):
    me = o.data
    ns = [v.normal.copy() for v in me.vertices]
    for v, n in zip(me.vertices, ns): v.co = fn(v.co.copy(), n)
    me.update()


def fbm(p, f, oct=4): return noise.fractal(p * f, 0.9, 2.0, oct, noise_basis='PERLIN_ORIGINAL')


def weather(rough, seed, chips=0.03):
    """uneven hand-cut stone: broad wobble, pecked surface and broken edges"""
    off = Vector((seed * 7.1, seed * 3.3, seed))
    def f(p, n):
        d = fbm(p + off, 1.3) * rough + fbm(p + off, 5) * rough * 0.3 + fbm(p + off, 17, 3) * rough * 0.09
        cell = noise.voronoi(p * 4.2 + off)[0]
        edge = max(0, (cell[1] - cell[0]) - 0.35)
        lip = max(0, 1 - abs(abs(n.z) - 0.6) * 2.6)                  # only where the surface turns a corner
        d -= lip * chips * max(0, fbm(p + off, 3.1) + 0.25) * 1.8 + lip * edge * chips * 0.5
        return p + n * d
    return f


def remesh(o, size): modify(o, 'REMESH', mode='VOXEL', voxel_size=size, use_smooth_shade=True)


# ---------------------------------------------------------------- materials
def image(n, data=False):
    i = bpy.data.images.load(A(n), check_existing=True)
    if data: i.colorspace_settings.name = 'Non-Color'
    return i


class Nodes:
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True
        s.t = s.m.node_tree; s.t.nodes.clear()
    def __call__(s, kind, inputs={}, **props):
        n = s.t.nodes.new('ShaderNode' + kind)
        for k, v in props.items(): setattr(n, k, v)
        for k, v in inputs.items():
            sock = n.inputs[k]
            if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, sock)
            else: sock.default_value = v
        return n
    def ramp(s, fac, a, b):
        return s('MapRange', {'Value': fac, 'From Min': a, 'From Max': b}, clamp=True).outputs[0]
    def mix(s, f, a, b, mode='MIX'):
        n = s('Mix', data_type='RGBA', blend_type=mode)
        for i, v in ((0, f), (6, a), (7, b)):
            if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, n.inputs[i])
            else: n.inputs[i].default_value = v
        return n.outputs[2]


def stone(name, tint, scale, dust):
    N = Nodes(name)
    pos = N('TexCoord').outputs['Object']
    mp = N('Mapping', {'Vector': pos, 'Scale': (scale,) * 3}).outputs[0]
    tex = lambda f, d=False: N('TexImage', {'Vector': mp}, image=image(f, d), projection='BOX', projection_blend=0.35).outputs[0]
    col = N.mix(1.0, tex('chipped_concrete_Diffuse.jpg'), tint, 'MULTIPLY')
    big = N('TexNoise', {'Vector': pos, 'Scale': 1.7, 'Detail': 6}).outputs[0]
    fine = N('TexNoise', {'Vector': pos, 'Scale': 70, 'Detail': 3}).outputs[0]
    col = N.mix(0.8, col, N('ValToRGB', {'Fac': N.ramp(big, 0.25, 0.8)}).outputs[0], 'SOFT_LIGHT')
    pit = N('TexVoronoi', {'Vector': pos, 'Scale': 26, 'Randomness': 1}).outputs[0]
    pits = N('Math', {0: N.ramp(pit, 0.24, 0.05), 1: N.ramp(big, 0.38, 0.62)}, operation='MULTIPLY').outputs[0]
    col = N.mix(pits, col, (0.13, 0.10, 0.11, 1))
    speck = N('TexVoronoi', {'Vector': pos, 'Scale': 85}).outputs[0]
    col = N.mix(N.ramp(speck, 0.2, 0.08), col, (0.11, 0.09, 0.10, 1))           # dark mineral flecks
    col = N.mix(N.ramp(fine, 0.62, 0.74), col, (0.80, 0.76, 0.72, 1))           # pale quartz
    # pale where edges are worn, flour where it collects
    point = N('NewGeometry').outputs['Pointiness']
    col = N.mix(N('Math', {0: N.ramp(point, 0.52, 0.62), 1: 0.45}, operation='MULTIPLY').outputs[0], col, (0.72, 0.67, 0.63, 1))
    up = N('SeparateXYZ', {'Vector': N('NewGeometry').outputs['Normal']}).outputs[2]
    ao = N('AmbientOcclusion', {'Distance': 0.35}, samples=4).outputs[1]
    d = N('Math', {0: N.ramp(up, 0.25, 0.95), 1: N.ramp(ao, 0.95, 0.45)}, operation='MULTIPLY').outputs[0]
    d = N('Math', {0: d, 1: N.ramp(big, 0.36, 0.6)}, operation='MULTIPLY').outputs[0]
    powder = N('Math', {0: N.ramp(point, 0.5, 0.45), 1: 0.5}, operation='MULTIPLY').outputs[0]
    d = N('Math', {0: d, 1: N('Math', {0: powder, 1: N.ramp(up, 0.2, 0.9)}, operation='MULTIPLY').outputs[0]}, operation='ADD').outputs[0]
    col = N.mix(N('Math', {0: d, 1: dust}, operation='MULTIPLY', use_clamp=True).outputs[0], col, (0.93, 0.87, 0.77, 1))
    h = tex('chipped_concrete_Displacement.jpg', True)
    b1 = N('Bump', {'Height': h, 'Strength': 0.85, 'Distance': 0.03})
    b2 = N('Bump', {'Height': fine, 'Strength': 0.35, 'Distance': 0.012, 'Normal': b1.outputs[0]})
    b2 = N('Bump', {'Height': pits, 'Strength': 0.8, 'Distance': 0.03, 'Normal': b2.outputs[0]}, invert=True)
    bs = N('BsdfPrincipled', {'Base Color': col, 'Roughness': 0.9, 'Normal': b2.outputs[0]})
    N('OutputMaterial', {'Surface': bs.outputs[0]})
    return N.m


import numpy as np

# ---------------------------------------------------------------- bake to light meshes
def bake(kind, o, low, img, **kw):
    n = low.data.materials[0].node_tree.nodes
    t = n.get('bake'); t.image = img; n.active = t
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.03, max_ray_distance=0.09, margin=12, **kw)



def bake_all(HIGH, cull={}, scale={}, rough={}):
    """HIGH: name -> (object, material, target faces). Replaces each object with a light, textured copy."""
    for o, m, _ in HIGH.values():
        o.data.materials.clear(); o.data.materials.append(m)
        for p in o.data.polygons: p.use_smooth = True


    lows = []
    for name, (o, _, faces) in HIGH.items():
        low = o.copy(); low.data = o.data.copy(); low.name = name + '_low'; S.collection.objects.link(low)
        modify(low, 'DECIMATE', ratio=min(1, faces / max(1, len(low.data.polygons) * 2)))
        if name in cull:                               # nobody sees the underside
            bm = bmesh.new(); bm.from_mesh(low.data)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < cull[name]], context='FACES')
            bm.to_mesh(low.data); bm.free()
        active(low)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006)
        bpy.ops.object.mode_set(mode='OBJECT')
        m = bpy.data.materials.new(name + '_web'); m.use_nodes = True
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.name = 'bake'
        low.data.materials.clear(); low.data.materials.append(m)
        low.hide_render = True
        lows.append((name, o, low))

    for name, o, low in lows:
        sz = int(SIZE * scale.get(name, 1))
        low.hide_render = False
        imgs = {k: bpy.data.images.new(f'{name}_{k}', sz, sz, alpha=False, float_buffer=False) for k in ('color', 'normal', 'ao')}
        imgs['normal'].colorspace_settings.name = imgs['ao'].colorspace_settings.name = 'Non-Color'
        S.cycles.samples = 6
        bake('DIFFUSE', o, low, imgs['color'], pass_filter={'COLOR'})
        bake('NORMAL', o, low, imgs['normal'])
        # neighbours stay visible while occlusion is baked, so contact shadows are real
        S.cycles.samples = 24 if QUICK else 40
        S.world.light_settings.distance = 1.1
        bake('AO', o, low, imgs['ao'])
        low.hide_render = True
        px = np.empty(sz * sz * 4, np.float32); ao = px.copy()
        imgs['color'].pixels.foreach_get(px); imgs['ao'].pixels.foreach_get(ao)
        px, ao = px.reshape(-1, 4), ao.reshape(-1, 4)[:, :1]
        shade = np.clip(ao, 0, 1) ** 1.15
        warm = np.array([[1.0, 1.0, 1.0]]) * shade + np.array([[0.30, 0.17, 0.26]]) * (1 - shade)     # plum shadows, not grey
        px[:, :3] *= warm * 0.85 + 0.15
        imgs['color'].pixels.foreach_set(px.ravel()); imgs['color'].update()
        log('baked', name, len(low.data.polygons), 'faces')

    for name, o, low in lows:
        m = low.data.materials[0]; nt = m.node_tree; b = nt.nodes['Principled BSDF']
        b.inputs['Roughness'].default_value = rough.get(name, 0.88)
        c = nt.nodes['bake']; c.image = bpy.data.images[f'{name}_color']
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images[f'{name}_normal']
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(c.outputs[0], b.inputs['Base Color']); nt.links.new(n.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
        for i in (c.image, n.image): i.pack()
        bpy.data.objects.remove(o); low.name = name; low.hide_render = False



def export(file):
    os.makedirs(os.path.join(ROOT, 'tools/.assets/models'), exist_ok=True)
    bpy.ops.object.select_all(action='SELECT')
    out = os.path.abspath(os.path.join(ROOT, 'tools/.assets/models', file))
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=84, export_yup=True)
    log('exported', file, round(os.path.getsize(out) / 1e6, 2), 'MB')


def picture(eye, look, lens=48):
    """studio picture, only when a .png path was given"""
    prev = [a for a in sys.argv[1:] if a.endswith('.png')]
    if prev:
        w = S.world; w.use_nodes = True; nt = w.node_tree
        e = nt.nodes.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(os.path.abspath(os.path.join(ROOT, 'tools/.assets/belfast_sunset_1k.hdr')))
        nt.links.new(e.outputs[0], nt.nodes['Background'].inputs[0]); nt.nodes['Background'].inputs[1].default_value = 0.9
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.data.angle = 0.05; sun.data.color = (1, 0.86, 0.7)
        sun.rotation_euler = (math.radians(52), 0, math.radians(38)); S.collection.objects.link(sun)
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera = cam
        cam.location = eye; cam.data.lens = lens
        cam.rotation_euler = (Vector(look) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        S.render.resolution_x, S.render.resolution_y = 1000, 640
        S.cycles.samples = 24; S.cycles.use_denoising = True
        S.view_settings.view_transform = 'AgX'
        S.render.filepath = os.path.abspath(prev[0]); bpy.ops.render.render(write_still=True)
        log('preview')
