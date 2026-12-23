"""The chulha: hand-plastered clay stove, burning wood, iron tawa -> tools/.assets/models/hearth.glb (then compress.py hearth)
and the roti's skin -> public/img/roti-color.webp, roti-normal.webp

  tools/.blender/Scripts/python.exe tools/build_hearth.py [preview.png] [quick]
"""
from pwblend import *
import random

random.seed(9)
VOX = 0.03 if QUICK else 0.018

# ---------------------------------------------------------------- clay body with a mouth for the wood
stove = lathe('stove', [(1.0, 0.0), (1.5, 0.0), (1.52, 0.08), (1.44, 0.3), (1.32, 0.5), (1.24, 0.6), (1.12, 0.63), (1.0, 0.58), (0.94, 0.4), (0.96, 0.1), (1.0, 0.0)])
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.4, depth=1.2, location=(0, -1.35, 0.03), rotation=(math.pi / 2, 0, 0))
cut = bpy.context.object
modify(stove, 'BOOLEAN', object=cut, operation='DIFFERENCE', solver='EXACT'); bpy.data.objects.remove(cut)
bits = [stove]
for k in range(3):                                      # the three knobs a tawa rests on
    a = math.radians(90 + k * 120)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.15, location=(1.09 * math.cos(a), 1.09 * math.sin(a), 0.62))
    bpy.context.object.scale = (1, 1, 0.85); bits.append(bpy.context.object)
bpy.ops.mesh.primitive_torus_add(major_radius=0.43, minor_radius=0.075, major_segments=48, location=(0, -1.43, 0.03), rotation=(math.pi / 2 + 0.24, 0, 0))
bits.append(bpy.context.object)                         # a thick lip smoothed round the mouth
active(stove)
for b in bits: b.select_set(True)
bpy.ops.object.join(); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
remesh(stove, VOX); modify(stove, 'SMOOTH', factor=0.6, iterations=8)
def hand_made(p, n):
    a = math.atan2(p.y, p.x)
    sweep = noise.noise(Vector((a * 5, p.z * 9, 3))) * 0.016     # strokes of a palm
    return p + n * (fbm(p, 1.4) * 0.03 + sweep + fbm(p, 9, 3) * 0.004)
sculpt(stove, hand_made)

# ---------------------------------------------------------------- tawa
tawa = lathe('tawa', [(0.0001, 0.0), (0.5, 0.004), (0.85, 0.03), (1.1, 0.085), (1.24, 0.15), (1.265, 0.155), (1.27, 0.135), (1.13, 0.05), (0.86, -0.012), (0.5, -0.045), (0.0001, -0.05)], 128)
modify(tawa, 'SUBSURF', levels=1)
sculpt(tawa, lambda p, n: p + Vector((0, 0, fbm(p, 1.6) * 0.012 + fbm(p, 6, 2) * 0.0025)))
tawa.location.z = 0.77

# ---------------------------------------------------------------- wood and coals
def log_(i, x, ang, r, length, lift):
    o = lathe('log', [(0.0001, 0), (r * 0.9, 0.0), (r, 0.03)] + [(r * (1 + 0.05 * math.sin(k * 1.7 + i)), 0.03 + k * length / 14) for k in range(1, 14)] + [(r * 0.9, length), (0.0001, length)], 28)
    sculpt(o, lambda p, n: p + n * (fbm(Vector((p.x * 9 + i * 5, p.y * 9, p.z * 1.6)), 1) * r * 0.42))
    o.rotation_euler = (math.radians(90 - lift), 0, math.radians(ang)); o.location = (x, -0.55, 0.1 + 0.04 * i)
    o.rotation_euler[0] = math.radians(90)
    return o
logs = [log_(0, -0.13, -9, 0.085, 1.75, 1), log_(1, 0.13, 7, 0.075, 1.55, 3), log_(2, 0.0, 1, 0.062, 1.9, 5)]
active(logs[0])
for l in logs: l.select_set(True)
bpy.ops.object.join(); wood_ = logs[0]; wood_.name = 'logs'; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

bm = bmesh.new()
for _ in range(150):
    a, r = random.uniform(0, math.tau), 0.92 * math.sqrt(random.random())
    g = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=random.uniform(0.06, 0.13))
    for v in g['verts']: v.co = Vector((v.co.x * 1.2, v.co.y, v.co.z * 0.7)) + Vector((r * math.cos(a), r * math.sin(a), 0.1 + 0.1 * (1 - r)))
me = bpy.data.meshes.new('coals'); bm.to_mesh(me); bm.free()
coals = bpy.data.objects.new('coals', me); S.collection.objects.link(coals)
sculpt(coals, lambda p, n: p + n * fbm(p, 9, 3) * 0.05)
log('sculpted', {o.name: len(o.data.polygons) for o in S.objects})


# ---------------------------------------------------------------- materials
def clay():
    N = Nodes('clay'); pos = N('TexCoord').outputs['Object']
    mp = N('Mapping', {'Vector': pos, 'Scale': (0.42,) * 3}).outputs[0]
    tex = lambda f, d=False: N('TexImage', {'Vector': mp}, image=image(f, d), projection='BOX', projection_blend=0.4).outputs[0]
    c = N.mix(1.0, tex('clay_plaster_Diffuse.jpg'), (1.0, 0.74, 0.60, 1), 'MULTIPLY')
    big = N('TexNoise', {'Vector': pos, 'Scale': 2.2, 'Detail': 7}).outputs[0]
    c = N.mix(N('Math', {0: N.ramp(big, 0.5, 0.72), 1: 0.5}, operation='MULTIPLY').outputs[0], c, (0.62, 0.40, 0.27, 1))
    xyz = N('SeparateXYZ', {'Vector': pos}).outputs
    warp = N('Math', {0: big, 1: 0.5}, operation='SUBTRACT').outputs[0]
    # soot: licking up from the mouth, and round the top where the fire breathes
    mouth = N('VectorMath', {0: N('VectorMath', {0: pos, 1: (0, -1.4, 0.22)}, operation='SUBTRACT').outputs[0], 1: (1, 0.8, 0.72)}, operation='MULTIPLY').outputs[0]
    dist = N('VectorMath', {0: mouth}, operation='LENGTH').outputs[1]
    dist = N('Math', {0: dist, 1: warp}, operation='ADD').outputs[0]
    soot = N.ramp(dist, 0.66, 0.36)
    rad = N('VectorMath', {0: N('CombineXYZ', {0: xyz[0], 1: xyz[1]}).outputs[0]}, operation='LENGTH').outputs[1]
    inner = N('Math', {0: N.ramp(N('Math', {0: rad, 1: warp}, operation='ADD').outputs[0], 1.24, 1.02), 1: N.ramp(xyz[2], 0.3, 0.52)}, operation='MULTIPLY').outputs[0]
    soot = N('Math', {0: soot, 1: inner}, operation='MAXIMUM').outputs[0]
    c = N.mix(N('Math', {0: soot, 1: 0.9}, operation='MULTIPLY').outputs[0], c, (0.022, 0.014, 0.014, 1))
    wob = N('VectorMath', {0: pos, 1: N('VectorMath', {0: N('TexNoise', {'Vector': pos, 'Scale': 6}).outputs[1], 'Scale': 0.22}, operation='SCALE').outputs[0]}, operation='ADD').outputs[0]
    crack = N('TexVoronoi', {'Vector': wob, 'Scale': 2.6}, feature='DISTANCE_TO_EDGE').outputs[0]
    line = N('Math', {0: N.ramp(crack, 0.02, 0.003), 1: N.ramp(big, 0.46, 0.56)}, operation='MULTIPLY').outputs[0]
    c = N.mix(line, c, (0.09, 0.045, 0.03, 1))
    straw = N('TexNoise', {'Vector': N('Mapping', {'Vector': pos, 'Scale': (9, 9, 90)}).outputs[0], 'Scale': 1}).outputs[0]
    c = N.mix(N('Math', {0: N.ramp(straw, 0.7, 0.76), 1: 0.5}, operation='MULTIPLY').outputs[0], c, (0.80, 0.62, 0.36, 1))
    b = N('Bump', {'Height': tex('clay_plaster_Displacement.jpg', True), 'Strength': 0.9, 'Distance': 0.05})
    b = N('Bump', {'Height': line, 'Strength': 1.0, 'Distance': 0.03, 'Normal': b.outputs[0]}, invert=True)
    N('OutputMaterial', {'Surface': N('BsdfPrincipled', {'Base Color': c, 'Roughness': 0.95, 'Normal': b.outputs[0]}).outputs[0]})
    return N.m


def iron():
    N = Nodes('iron'); pos = N('TexCoord').outputs['Object']
    big = N('TexNoise', {'Vector': pos, 'Scale': 3.5, 'Detail': 8, 'Roughness': 0.65}).outputs[0]
    c = N.mix(N.ramp(big, 0.35, 0.68), (0.035, 0.03, 0.034, 1), (0.13, 0.105, 0.10, 1))
    r = N('VectorMath', {0: pos}, operation='LENGTH').outputs[1]
    rings = N('TexNoise', {'Vector': N('CombineXYZ', {0: r}).outputs[0], 'Scale': 55, 'Detail': 3}).outputs[0]
    c = N.mix(N('Math', {0: N.ramp(rings, 0.5, 0.75), 1: 0.35}, operation='MULTIPLY').outputs[0], c, (0.24, 0.2, 0.19, 1))
    c = N.mix(N('Math', {0: N.ramp(r, 1.16, 1.25), 1: N.ramp(big, 0.4, 0.6)}, operation='MULTIPLY').outputs[0], c, (0.28, 0.13, 0.075, 1))   # rust at the rim
    ash = N('TexNoise', {'Vector': pos, 'Scale': 38, 'Detail': 4}).outputs[0]
    c = N.mix(N('Math', {0: N.ramp(ash, 0.66, 0.78), 1: 0.6}, operation='MULTIPLY').outputs[0], c, (0.72, 0.62, 0.5, 1))               # burnt flour
    b = N('Bump', {'Height': rings, 'Strength': 0.25, 'Distance': 0.006})
    b = N('Bump', {'Height': big, 'Strength': 0.4, 'Distance': 0.012, 'Normal': b.outputs[0]})
    N('OutputMaterial', {'Surface': N('BsdfPrincipled', {'Base Color': c, 'Roughness': 0.5, 'Normal': b.outputs[0]}).outputs[0]})
    return N.m


def burnt_wood():
    N = Nodes('burnt'); pos = N('TexCoord').outputs['Object']
    c = N('TexImage', {'Vector': N('Mapping', {'Vector': pos, 'Rotation': (math.pi / 2, 0, 0)}).outputs[0]}, image=image('oak_veneer_01_Diffuse.jpg'), projection='BOX', projection_blend=0.4).outputs[0]
    c = N.mix(1.0, c, (0.42, 0.29, 0.22, 1), 'MULTIPLY')
    n = N('TexNoise', {'Vector': N('Mapping', {'Vector': pos, 'Scale': (26, 2.4, 26)}).outputs[0], 'Scale': 1, 'Detail': 5}).outputs[0]
    y = N('SeparateXYZ', {'Vector': pos}).outputs[1]
    y = N('Math', {0: y, 1: N('Math', {0: n, 1: 0.5}, operation='MULTIPLY').outputs[0]}, operation='ADD').outputs[0]
    c = N.mix(N.ramp(n, 0.52, 0.7), c, (0.06, 0.035, 0.03, 1))
    c = N.mix(N.ramp(y, -1.45, -1.12), c, (0.018, 0.014, 0.016, 1))
    b = N('Bump', {'Height': n, 'Strength': 0.9, 'Distance': 0.03})
    N('OutputMaterial', {'Surface': N('BsdfPrincipled', {'Base Color': c, 'Roughness': 0.9, 'Normal': b.outputs[0]}).outputs[0]})
    return N.m


def coal():
    N = Nodes('coal'); pos = N('TexCoord').outputs['Object']
    n = N('TexNoise', {'Vector': pos, 'Scale': 7, 'Detail': 6, 'Roughness': 0.7}).outputs[0]
    c = N.mix(N.ramp(n, 0.36, 0.52), (0.02, 0.012, 0.014, 1), (0.9, 0.13, 0.012, 1))
    c = N.mix(N.ramp(n, 0.52, 0.68), c, (1.0, 0.62, 0.16, 1))
    N('OutputMaterial', {'Surface': N('BsdfPrincipled', {'Base Color': c, 'Roughness': 1.0}).outputs[0]})
    return N.m


def roti():
    N = Nodes('roti'); pos = N('TexCoord').outputs['Object']
    big = N('TexNoise', {'Vector': pos, 'Scale': 2.3, 'Detail': 5}).outputs[0]
    fine = N('TexNoise', {'Vector': pos, 'Scale': 34, 'Detail': 5, 'Roughness': 0.65}).outputs[0]
    c = N.mix(N.ramp(big, 0.3, 0.7), (0.78, 0.58, 0.35, 1), (0.62, 0.40, 0.20, 1))
    c = N.mix(N('Math', {0: N.ramp(fine, 0.52, 0.72), 1: 0.55}, operation='MULTIPLY').outputs[0], c, (0.86, 0.72, 0.52, 1))
    bran = N('TexVoronoi', {'Vector': pos, 'Scale': 58}).outputs[0]
    c = N.mix(N('Math', {0: N.ramp(bran, 0.22, 0.1), 1: 0.6}, operation='MULTIPLY').outputs[0], c, (0.36, 0.19, 0.085, 1))
    wob = N('VectorMath', {0: pos, 1: N('VectorMath', {0: N('TexNoise', {'Vector': pos, 'Scale': 7, 'Detail': 4}).outputs[1], 'Scale': 0.16}, operation='SCALE').outputs[0]}, operation='ADD').outputs[0]
    height = None
    for scale, lo, hi, tone in ((4.2, 0.40, 0.12, 0.9), (8.5, 0.34, 0.1, 0.8), (17, 0.3, 0.1, 0.65)):   # blisters, large to small
        v = N('TexVoronoi', {'Vector': wob, 'Scale': scale})
        keep = N.ramp(N('SeparateColor', {'Color': v.outputs[1]}).outputs[0], 0.5, 0.62)
        spot = N('Math', {0: N.ramp(v.outputs[0], lo, hi), 1: keep}, operation='MULTIPLY').outputs[0]
        spot = N('Math', {0: spot, 1: N.ramp(fine, 0.22, 0.56)}, operation='MULTIPLY').outputs[0]
        c = N.mix(N('Math', {0: N.ramp(spot, 0.02, 0.4), 1: tone}, operation='MULTIPLY').outputs[0], c, (0.40, 0.19, 0.07, 1))
        c = N.mix(N('Math', {0: N.ramp(spot, 0.35, 0.95), 1: tone}, operation='MULTIPLY').outputs[0], c, (0.055, 0.026, 0.016, 1))
        height = spot if height is None else N('Math', {0: height, 1: spot}, operation='MAXIMUM').outputs[0]
    b = N('Bump', {'Height': fine, 'Strength': 0.35, 'Distance': 0.012})
    b = N('Bump', {'Height': big, 'Strength': 0.4, 'Distance': 0.08, 'Normal': b.outputs[0]})
    b = N('Bump', {'Height': height, 'Strength': 0.45, 'Distance': 0.02, 'Normal': b.outputs[0]})
    N('OutputMaterial', {'Surface': N('BsdfPrincipled', {'Base Color': c, 'Roughness': 0.9, 'Normal': b.outputs[0]}).outputs[0]})
    return N


# ---------------------------------------------------------------- roti skin, seen from above
N = roti()
bpy.ops.mesh.primitive_plane_add(size=2.04); sheet = bpy.context.object; sheet.data.materials.append(N.m)
sheet.location.z = 50; S.cycles.samples = 4
t = N('TexImage'); N.t.nodes.active = t
for kind, file, kw in (('DIFFUSE', 'roti-color', {'pass_filter': {'COLOR'}}), ('NORMAL', 'roti-normal', {})):
    im = bpy.data.images.new(file, SIZE, SIZE, alpha=False)
    if kind == 'NORMAL': im.colorspace_settings.name = 'Non-Color'
    t.image = im; active(sheet); bpy.ops.object.bake(type=kind, margin=0, **kw)
    im.filepath_raw = os.path.abspath(os.path.join(ROOT, f'public/img/{file}.webp')); im.file_format = 'WEBP'; im.save()
bpy.data.objects.remove(sheet); log('roti skin')

HIGH = {
    'stove': (stove, clay(), 11000),
    'tawa': (tawa, iron(), 5000),
    'logs': (wood_, burnt_wood(), 3000),
    'coals': (coals, coal(), 5000),
}
bake_all(HIGH, cull={'coals': 0.06}, scale={'logs': 0.5, 'coals': 0.5}, rough={'tawa': 0.42, 'stove': 0.95})
bpy.data.materials['tawa_web'].node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.35
export('hearth.glb')
picture((0.6, -6.0, 2.6), (0, 0, 0.45))
