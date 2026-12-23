"""The close-up wheat ear and the single grain -> tools/.assets/models/wheat.glb (then compress.py wheat)

  tools/.blender/Scripts/python.exe tools/build_wheat.py [preview.png] [quick]
"""
from pwblend import *
import random

random.seed(21)


# ---------------------------------------------------------------- the grain
bpy.ops.mesh.primitive_uv_sphere_add(segments=160, ring_count=120, radius=1)
grain = bpy.context.object; grain.name = 'grain'
def kernel(p, n):
    """long axis Z, crease facing -Y (towards the viewer), germ at the bottom of the back"""
    z = p.z
    k = 0.47 * (1 - 0.13 * z) * (1 - 0.12 * z * z)
    front = max(0, -p.y)
    x = p.x + math.sin(z * 2.6) * 0.03
    crease = math.exp(-(x * 5.2) ** 2) * front * 0.6 * (1 - z ** 4)
    cheeks = math.exp(-((abs(x) - 0.42) * 3.2) ** 2) * front * 0.10 * (1 - z * z)
    q = Vector((p.x * k * 1.1, (p.y + crease - cheeks) * k * 0.95, z))
    germ = math.exp(-((z + 0.72) * 4.2) ** 2 - (p.x * 2.6) ** 2) * max(0, p.y)
    q.y += germ * 0.05 - math.exp(-((math.hypot((z + 0.7) * 1.25, p.x) - 0.36) * 13) ** 2) * max(0, p.y) * 0.022
    wrinkle = noise.fractal(Vector((p.x * 9, p.y * 9, z * 1.5)), 1, 2, 4) * 0.013 * (1 - z ** 6)
    lump = fbm(p, 1.6) * 0.022
    return q + n * (wrinkle + lump)
sculpt(grain, kernel)
hairs = bmesh.new()                                      # the tuft of fine hairs at the tip
for _ in range(260):
    a, r = random.uniform(0, math.tau), 0.17 * math.sqrt(random.random())
    b = Vector((r * math.cos(a), r * math.sin(a), 0.985 - r * r * 2.6))
    d = Vector((b.x * 1.5 + random.gauss(0, 0.12), b.y * 1.5 + random.gauss(0, 0.12), 1)).normalized() * random.uniform(0.05, 0.13)
    s = d.cross(Vector((random.random(), random.random(), 0.2))).normalized() * 0.0028
    vs = [hairs.verts.new(v) for v in (b - s, b + s, b + d)]; hairs.faces.new(vs)


def bran():
    N = Nodes('bran'); pos = N('TexCoord').outputs['Object']
    xyz = N('SeparateXYZ', {'Vector': pos}).outputs
    streak = N('TexNoise', {'Vector': N('Mapping', {'Vector': pos, 'Scale': (13, 13, 1.5)}).outputs[0], 'Scale': 1, 'Detail': 7, 'Roughness': 0.65}).outputs[0]
    fibre = N('TexNoise', {'Vector': N('Mapping', {'Vector': pos, 'Scale': (60, 60, 5)}).outputs[0], 'Scale': 1, 'Detail': 4}).outputs[0]
    big = N('TexNoise', {'Vector': pos, 'Scale': 2.4, 'Detail': 5}).outputs[0]
    c = N.mix(N.ramp(streak, 0.34, 0.66), (0.115, 0.035, 0.115, 1), (0.34, 0.135, 0.25, 1))
    c = N.mix(N('Math', {0: N.ramp(big, 0.46, 0.68), 1: 0.7}, operation='MULTIPLY').outputs[0], c, (0.56, 0.30, 0.18, 1))
    ends = N('Math', {0: xyz[2]}, operation='ABSOLUTE').outputs[0]
    ends = N('Math', {0: ends, 1: N('Math', {0: N('Math', {0: streak, 1: 0.5}, operation='SUBTRACT').outputs[0], 1: 0.8}, operation='MULTIPLY').outputs[0]}, operation='ADD').outputs[0]
    c = N.mix(N.ramp(ends, 0.55, 1.0), c, (0.66, 0.40, 0.19, 1))
    c = N.mix(N('Math', {0: N.ramp(fibre, 0.54, 0.7), 1: 0.5}, operation='MULTIPLY').outputs[0], c, (0.74, 0.52, 0.36, 1))
    c = N.mix(N('Math', {0: N.ramp(fibre, 0.46, 0.34), 1: 0.55}, operation='MULTIPLY').outputs[0], c, (0.05, 0.015, 0.045, 1))
    ao = N('AmbientOcclusion', {'Distance': 0.3}, samples=6).outputs[1]
    c = N.mix(N.ramp(ao, 0.75, 0.3), c, (0.045, 0.014, 0.03, 1))
    b = N('Bump', {'Height': streak, 'Strength': 0.5, 'Distance': 0.03})
    b = N('Bump', {'Height': fibre, 'Strength': 0.45, 'Distance': 0.012, 'Normal': b.outputs[0]})
    N('OutputMaterial', {'Surface': N('BsdfPrincipled', {'Base Color': c, 'Roughness': 0.55, 'Normal': b.outputs[0]}).outputs[0]})
    return N.m


bake_all({'grain': (grain, bran(), 9000)}, rough={'grain': 0.5})
grain = bpy.data.objects['grain']
lo = grain.copy(); lo.data = grain.data.copy(); lo.name = 'grain_small'; S.collection.objects.link(lo)
modify(lo, 'DECIMATE', ratio=0.07)


# ---------------------------------------------------------------- the husk's skin, painted flat: x across, y along
def husk_skin():
    N = Nodes('husk_skin'); pos = N('TexCoord').outputs['Object']
    x, y, _ = N('SeparateXYZ', {'Vector': pos}).outputs[:3]
    ax = N('Math', {0: x}, operation='ABSOLUTE').outputs[0]
    fibre = N('TexNoise', {'Vector': N('Mapping', {'Vector': pos, 'Scale': (30, 2.2, 1)}).outputs[0], 'Scale': 1, 'Detail': 6, 'Roughness': 0.6}).outputs[0]
    big = N('TexNoise', {'Vector': pos, 'Scale': 1.6, 'Detail': 5}).outputs[0]
    bend = N('Math', {0: x, 1: N('Math', {0: N('Math', {0: big, 1: 0.5}, operation='SUBTRACT').outputs[0], 1: 0.09}, operation='MULTIPLY').outputs[0]}, operation='ADD').outputs[0]
    vein = N('Math', {0: N('Math', {0: bend, 1: 22.0}, operation='MULTIPLY').outputs[0]}, operation='COSINE').outputs[0]
    veins = N.ramp(vein, 0.55, 1.0)
    c = N.mix(N.ramp(y, -0.7, 0.55), (0.12, 0.035, 0.16, 1), (0.36, 0.14, 0.40, 1))
    c = N.mix(N('Math', {0: N.ramp(fibre, 0.42, 0.68), 1: 0.6}, operation='MULTIPLY').outputs[0], c, (0.50, 0.25, 0.50, 1))
    c = N.mix(N('Math', {0: veins, 1: 0.6}, operation='MULTIPLY').outputs[0], c, (0.62, 0.38, 0.50, 1))
    c = N.mix(N('Math', {0: N.ramp(fibre, 0.42, 0.3), 1: 0.6}, operation='MULTIPLY').outputs[0], c, (0.06, 0.018, 0.085, 1))
    dry = N('Math', {0: ax, 1: N('Math', {0: N('Math', {0: fibre, 1: 0.5}, operation='SUBTRACT').outputs[0], 1: 0.7}, operation='MULTIPLY').outputs[0]}, operation='ADD').outputs[0]
    c = N.mix(N('Math', {0: N.ramp(dry, 0.62, 0.95), 1: 0.85}, operation='MULTIPLY').outputs[0], c, (0.74, 0.55, 0.36, 1))    # papery edge
    tip = N('Math', {0: y, 1: N('Math', {0: fibre, 1: 0.35}, operation='MULTIPLY').outputs[0]}, operation='ADD').outputs[0]
    c = N.mix(N('Math', {0: N.ramp(tip, 0.72, 1.12), 1: 0.9}, operation='MULTIPLY').outputs[0], c, (0.78, 0.55, 0.28, 1))
    c = N.mix(N.ramp(y, -0.62, -0.95), c, (0.50, 0.40, 0.22, 1))
    keel = N.ramp(ax, 0.1, 0.0)
    c = N.mix(N('Math', {0: keel, 1: 0.55}, operation='MULTIPLY').outputs[0], c, (0.80, 0.58, 0.52, 1))
    b = N('Bump', {'Height': veins, 'Strength': 0.6, 'Distance': 0.03})
    b = N('Bump', {'Height': fibre, 'Strength': 0.5, 'Distance': 0.02, 'Normal': b.outputs[0]})
    b = N('Bump', {'Height': keel, 'Strength': 0.8, 'Distance': 0.05, 'Normal': b.outputs[0]})
    N('OutputMaterial', {'Surface': N('BsdfPrincipled', {'Base Color': c, 'Roughness': 0.6, 'Normal': b.outputs[0]}).outputs[0]})
    return N


N = husk_skin()
bpy.ops.mesh.primitive_plane_add(size=2); sheet = bpy.context.object; sheet.data.materials.append(N.m); sheet.location.z = 50
t = N('TexImage'); N.t.nodes.active = t; S.cycles.samples = 4
skin = {}
for kind, kw in (('DIFFUSE', {'pass_filter': {'COLOR'}}), ('NORMAL', {})):
    im = bpy.data.images.new('husk_' + kind.lower(), 512, 512, alpha=False)
    if kind == 'NORMAL': im.colorspace_settings.name = 'Non-Color'
    t.image = im; active(sheet); bpy.ops.object.bake(type=kind, margin=0, **kw); im.pack(); skin[kind] = im
bpy.data.objects.remove(sheet); log('husk skin')


# ---------------------------------------------------------------- building an ear
def web_material(name, rough, images=None, color=(1, 1, 1, 1)):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Color'
    if images:
        c = nt.nodes.new('ShaderNodeTexImage'); c.image = images['DIFFUSE']
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
        nt.links.new(c.outputs[0], mx.inputs[6]); nt.links.new(vc.outputs[0], mx.inputs[7]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = images['NORMAL']; nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(n.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    else: nt.links.new(vc.outputs[0], b.inputs['Base Color'])
    return m


MATS = [web_material('husk_web', 0.55, skin), web_material('straw_web', 0.6)]


# Lighter copies for the open field. nodes: tiers of husks, fan: angles in a tier, husk / awn / stem / leaf: mesh rows and columns.
# In these, straw is marked in the UVs (u = -1 stem and leaf, u = -2 bristle, v = that bristle's random number) for the site's shader.
LODS = {
    'field_near': dict(nodes=16, fan=(-82, 82, -44, 44, 0), husk=(4, 4), awn=(2, 3), stem=(6, 6), leaf=(7, 2), leaves=2, grow=1.12),
    'field_mid': dict(nodes=12, fan=(-72, 72, 0), husk=(3, 4), awn=(1, 3), stem=(3, 4), leaf=(4, 1), leaves=2, grow=1.42),
    'field_far': dict(nodes=8, fan=(-62, 62), husk=(3, 2), awn=(1, 3), stem=(1, 3), leaf=(3, 1), leaves=1, grow=1.85),
    'field_dot': dict(nodes=6, fan=(-60, 60), husk=(2, 2), awn=(1, 3), stem=(1, 3), leaf=(1, 1), leaves=0, grow=2.4, bristles=1),
}


def ear(name, seed):
    L = LODS.get(name)
    rnd = random.Random(seed)
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); col = bm.loops.layers.float_color.new('Color')

    def patch(rows, cols, at, mat, tint, uvs=True, wrap=False, mark=(0, 0)):
        if L: mat = 0
        else: mark = (0, 0)
        g = [[bm.verts.new(at(i / cols, j / rows)) for i in range(cols if wrap else cols + 1)] for j in range(rows + 1)]
        for j in range(rows):
            for i in range(cols):
                k = (i + 1) % cols if wrap else i + 1
                f = bm.faces.new((g[j][i], g[j][k], g[j + 1][k], g[j + 1][i])); f.material_index = mat; f.smooth = True
                for l, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                    l[uv].uv = (a / cols, b / rows) if uvs else mark; l[col] = tint(a / cols, b / rows)

    def husk(base, up, out, size, width, awn, dark):
        side = up.cross(out).normalized(); curl = rnd.uniform(0.10, 0.2); warm = rnd.uniform(0.86, 1.12)
        def at(a, b):
            w = math.sin(math.pi * min(1, b ** 0.66 * 0.985 + 0.012)) ** 0.85 * width
            th = (a - 0.5) * 2 * 1.95                                # wraps a little past half way round
            bow = math.sin(b * math.pi) * curl
            keel = math.exp(-(th * 3.4) ** 2) * 0.10 * math.sin(math.pi * min(1, b * 1.02))
            return base + size * (up * (b * 2) + side * (math.sin(th) * w) + out * (math.cos(th) * w * 0.72 + keel + bow))
        def tint(a, b):
            v = (0.24 + 0.76 * min(1, b * 1.9) ** 1.1) * (1 - 0.45 * abs(a - 0.5) * 2 ** 1.0 * (1 - b * 0.5)) * dark
            return (v * warm, v, v * (2 - warm) ** 0.5, 1)
        patch(*(L['husk'] if L else (9, 8)), at, 0, tint)
        if awn and not (L and L.get('bristles') and dark < 0.9 and rnd.random() < 0.5):
            tip = at(0.5, 1.0); length = awn * rnd.uniform(0.82, 1.15)
            d = (up + out * 0.10 + Vector((0, 0, 0.55))).normalized(); bend = out * rnd.uniform(0.0, 0.09) + side * rnd.uniform(-0.05, 0.05)
            s1 = d.cross(Vector((0.3, 1, 0))).normalized(); s2 = d.cross(s1)
            def spine(a, b):
                r = 0.0019 * (1 - b) ** 0.7 + 0.00018; th = a * math.tau
                return tip - up * size * 0.08 + d * (length * b) + bend * (length * b * b * 2.2) + (s1 * math.cos(th) + s2 * math.sin(th)) * r
            patch(*(L['awn'] if L else (9, 3)), spine, 1, lambda a, b: (0.62 + 0.2 * b, 0.36 + 0.2 * b, 0.13 + 0.09 * b, 1), False, True, (-2, rnd.random() if L else 0))

    sway = lambda z: Vector((math.sin(z * 2.1 + seed) * 0.012, math.cos(z * 1.7 + seed) * 0.010, 0))
    NODES = L['nodes'] if L else 19; grow = L['grow'] if L else 1
    for i in range(NODES):
        t = i / (NODES - 1); z = 0.955 + t * 0.335; side = 0 if i % 2 else math.pi
        size = 0.0405 * grow * (0.7 + 0.42 * math.sin(math.pi * min(1, t * 0.78 + 0.2)))
        for k, phi in enumerate(L['fan'] if L else (-82, 82, -44, 44, 0)):             # five husks fanned round one side of the stem
            a = side + math.radians(phi + rnd.uniform(-13, 13))
            out = Vector((math.cos(a), math.sin(a), 0))
            tilt = (0.36 if k < 2 else 0.30) * (1 - t * 0.35) + rnd.uniform(-0.06, 0.13)
            up = (Vector((0, 0, 1)) * math.cos(tilt) + out * math.sin(tilt)).normalized(); o2 = (out - up * out.dot(up)).normalized()
            r = 0.0155 if k == 4 else 0.012
            husk(sway(z) + out * r * (1 - t * 0.35) + Vector((0, 0, z + (k == 4) * 0.011 + rnd.uniform(-0.003, 0.003))), up, o2,
                 size * (1.0 if k != 4 else 1.08) * rnd.uniform(0.9, 1.13), 0.41, 0.25 if k != 4 or i % 3 == 0 else 0, 0.86 + 0.14 * (k > 1))

    def stem(a, b):
        z = b * 1.27; r = 0.0082 - 0.0036 * b
        for node in (0.33, 0.66): r += 0.0034 * math.exp(-((z - node) * 60) ** 2)
        th = a * math.tau; r *= 1 + 0.05 * math.cos(th * 9)
        return sway(z) * min(1, z) + Vector((math.cos(th) * r, math.sin(th) * r, z))
    patch(*(L['stem'] if L else (60, 18)), stem, 1, lambda a, b: tuple(Vector((0.18, 0.17, 0.09)).lerp(Vector((0.52, 0.37, 0.17)), min(1, b * 1.25)) * (1 - 0.5 * math.exp(-((b * 1.27 - 0.66) * 40) ** 2))) + (1,), False, True, (-1, 0))
    for l in range(L['leaves'] if L else 3):                                             # leaf blades that fold, twist and droop
        a0 = seed + l * 2.3; z0 = 0.3 + l * 0.18; reach = rnd.uniform(0.4, 0.55); d = Vector((math.cos(a0), math.sin(a0), 0)); s = Vector((-d.y, d.x, 0))
        def blade(a, b, d=d, s=s, z0=z0, L=reach, l=l):
            w = 0.0165 * math.sin(math.pi * min(1, 0.16 + b * 0.84)) ** 0.7; q = (a - 0.5) * 2; tw = b * b * (1.1 - l * 0.5)
            across = s * math.cos(tw) + Vector((0, 0, 1)) * math.sin(tw)
            return Vector((0, 0, z0)) + d * (L * b * 0.72) + Vector((0, 0, L * (0.95 * b - 1.15 * b * b))) + across * (q * w) + Vector((0, 0, abs(q) * w * 0.55))
        patch(*(L['leaf'] if L else (18, 4)), blade, 1, lambda a, b: tuple((Vector((0.16, 0.18, 0.07)).lerp(Vector((0.55, 0.38, 0.16)), min(1, b * 1.1))) * (0.72 + 0.5 * abs(a - 0.5) + 0.12 * math.cos(a * 40))) + (1,), False, False, (-1, 0))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in MATS[:1] if L else MATS: me.materials.append(m)
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o)
    return o


ears = [ear('ear_a', 3), ear('ear_b', 8)] + [ear(k, 5) for k in LODS]
log('ears', [len(o.data.polygons) * 2 for o in ears])

me = bpy.data.meshes.new('tuft'); hairs.to_mesh(me); hairs.free()
tuft = bpy.data.objects.new('tuft', me); S.collection.objects.link(tuft)
m = bpy.data.materials.new('tuft_web'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.86, 0.68, 0.45, 1)
me.materials.append(m); tuft.parent = grain
export('wheat.glb')
grain.location = (0.75, 0.2, 0.95); grain.scale = (0.26,) * 3; grain.rotation_euler = (0.1, 0.4, 0.5); lo.location = (1.15, 0.2, 0.6); lo.scale = (0.14,) * 3
ears[0].location = (-0.12, 0, 0); ears[1].location = (0.24, 0.12, -0.05)
for i, o in enumerate(ears[2:]): o.location = (-0.75 + i * 0.2, 0, 0)
picture((0.25, -3.1, 1.2), (0.2, 0, 1.08), 62)
