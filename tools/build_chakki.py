"""The chakki: scanned stone, wear, loose flour and soft shadow -> tools/.assets/models/chakki.glb (then compress.py chakki)

  tools/.blender/Scripts/python.exe tools/build_chakki.py [preview.png] [quick]
"""
from pwblend import *
import random

VOX = 0.03 if QUICK else 0.017

lower = lathe('lower', [(0.02, 0), (1.38, 0), (1.45, 0.07), (1.44, 0.44), (1.36, 0.53), (0.02, 0.56)])
# the mouth the flour is swept out through, as on the pack
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.25, depth=1.1, location=(0, -1.35, 0.1), rotation=(math.pi / 2, 0, 0))
cut = bpy.context.object
modify(lower, 'BOOLEAN', object=cut, operation='DIFFERENCE', solver='EXACT')
bpy.data.objects.remove(cut)
remesh(lower, VOX); sculpt(lower, weather(0.05, 1, 0.07))

upper = lathe('upper', [(0.19, 0.0), (0.97, 0.0), (1.05, 0.05), (1.04, 0.33), (0.96, 0.42), (0.42, 0.45), (0.3, 0.43), (0.21, 0.34), (0.19, 0.0)])
remesh(upper, VOX); sculpt(upper, weather(0.04, 2, 0.06))

slab = lathe('slab', [(0.02, -0.34), (2.2, -0.34), (2.31, -0.27), (2.34, -0.15), (2.3, -0.05), (2.2, 0.0), (0.02, 0.0)], 128)
remesh(slab, VOX * 1.5)
def slabby(p, n):
    r = Vector((p.x, p.y, 0)); a = math.atan2(p.y, p.x)
    k = 1 + 0.1 * noise.noise(Vector((math.cos(a) * 1.6, math.sin(a) * 1.6, 4)))
    q = Vector((p.x * k, p.y * k, p.z))
    return weather(0.05, 3, 0.035)(q, n)
sculpt(slab, slabby)

handle = lathe('handle', [(0.0001, -0.12), (0.074, -0.12), (0.076, 0.1), (0.066, 0.3), (0.062, 0.45), (0.072, 0.56), (0.066, 0.63), (0.04, 0.665), (0.0001, 0.67)], 48)
modify(handle, 'SUBSURF', levels=2)
sculpt(handle, lambda p, n: p + n * (fbm(Vector((p.x * 9, p.y * 9, p.z * 1.4)), 1) * 0.007) + Vector((math.sin(p.z * 4) * 0.012, 0, 0)))



def powder_field(name, z, r0, r1, cones, edge, seed, seg=420, rings=70):
    """Loose flour as a height map: overlapping cones at the angle flour really settles, feathering to nothing."""
    bm = bmesh.new(); grid = []
    for j in range(rings + 1):
        r = r0 + (r1 - r0) * j / rings; row = []
        for i in range(seg):
            a = i / seg * math.tau; x, y = r * math.cos(a), r * math.sin(a)
            h = 0
            for (cx, cy, H, slope) in cones:
                d = math.hypot(x - cx, y - cy)
                c = H - math.sqrt(d * d + 0.0016) * slope
                if c > -0.05: h = max(h, c) if abs(h - c) > 0.03 else (max(h, c) + (0.03 - abs(h - c)) ** 2 / 0.12)
            p = Vector((x, y, seed))
            h += edge(r, a) if h <= 0 else max(0, edge(r, a)) * 0.6
            h += fbm(p, 4) * 0.012 + fbm(p, 14, 3) * 0.006 + max(0, fbm(p, 32, 2)) * 0.006
            row.append(bm.verts.new((x, y, z - 0.012 + max(h, -0.05))))
        grid.append(row)
    for j in range(rings):
        for i in range(seg):
            q = (grid[j][i], grid[j + 1][i], grid[j + 1][(i + 1) % seg], grid[j][(i + 1) % seg])
            if max(v.co.z for v in q) > z - 0.05: bm.faces.new(q)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o); return o


random.seed(4)
nz = lambda a, f, s: noise.noise(Vector((math.cos(a) * f, math.sin(a) * f, s)))
cones = [(0.0, -1.42, 0.27, 0.62), (0.13, -1.6, 0.17, 0.55), (-0.16, -1.57, 0.15, 0.55), (0.02, -1.8, 0.09, 0.45)]
for _ in range(26):
    a = random.uniform(0, math.tau); h = random.uniform(0.02, 0.1)
    cones.append((1.5 * math.cos(a), 1.5 * math.sin(a), h, 0.6))
skirt = powder_field('skirt', 0.0, 1.32, 2.15, cones, lambda r, a: 0.05 + nz(a, 3, 2) * 0.05 - (r - 1.4) * 0.3, 3)
collar = powder_field('collar', 0.55, 0.9, 1.42, [(1.09 * math.cos(a), 1.09 * math.sin(a), 0.045 + 0.035 * nz(a, 5, 7), 0.55) for a in [i / 60 * math.tau for i in range(60)]],
                      lambda r, a: 0.045 + nz(a, 3.4, 5) * 0.06 - abs(r - 1.09) * 0.34, 8)
crumbs = bmesh.new()
for _ in range(170):                                   # a scatter of crumbs past the edges
    a = random.uniform(0, math.tau) if random.random() < 0.5 else random.gauss(-math.pi / 2, 0.35)
    r = random.uniform(1.5, 2.12); s = random.uniform(0.004, 0.014)
    g = bmesh.ops.create_icosphere(crumbs, subdivisions=1, radius=s)
    for v in g['verts']: v.co += Vector((r * math.cos(a), r * math.sin(a), 0.006))
me = bpy.data.meshes.new('crumbs'); crumbs.to_mesh(me); crumbs.free()
crumb = bpy.data.objects.new('crumbs', me); S.collection.objects.link(crumb)
active(skirt); collar.select_set(True); crumb.select_set(True); bpy.ops.object.join()
flour = skirt; flour.name = 'flour'

lower.location.z = slab.location.z = flour.location.z = 0
upper.location.z = 0.585
handle.location = (0.74, 0, 0.585 + 0.42)
log('sculpted', {o.name: len(o.data.polygons) for o in S.objects})


# ---------------------------------------------------------------- materials
def wood():
    N = Nodes('wood')
    pos = N('TexCoord').outputs['Object']
    mp = N('Mapping', {'Vector': pos, 'Scale': (2.4, 2.4, 1.1), 'Rotation': (0, math.pi / 2, 0)}).outputs[0]
    c = N('TexImage', {'Vector': mp}, image=image('oak_veneer_01_Diffuse.jpg'), projection='BOX', projection_blend=0.4).outputs[0]
    c = N.mix(1.0, c, (0.62, 0.40, 0.27, 1), 'MULTIPLY')
    z = N('SeparateXYZ', {'Vector': pos}).outputs[2]
    c = N.mix(N('Math', {0: N.ramp(z, 0.28, 0.6), 1: 0.55}, operation='MULTIPLY').outputs[0], c, (0.16, 0.075, 0.04, 1))   # darkened by hands
    grain = N('TexNoise', {'Vector': N('Mapping', {'Vector': pos, 'Scale': (60, 60, 4)}).outputs[0], 'Scale': 1, 'Detail': 4}).outputs[0]
    c = N.mix(N.ramp(grain, 0.56, 0.72), c, (0.09, 0.045, 0.025, 1))
    c = N.mix(N.ramp(z, 0.06, -0.02), c, (0.85, 0.78, 0.66, 1))
    b = N('Bump', {'Height': grain, 'Strength': 0.6, 'Distance': 0.01})
    N('OutputMaterial', {'Surface': N('BsdfPrincipled', {'Base Color': c, 'Roughness': 0.55, 'Normal': b.outputs[0]}).outputs[0]})
    return N.m


def powder():
    N = Nodes('flour')
    pos = N('TexCoord').outputs['Object']
    a = N('TexNoise', {'Vector': pos, 'Scale': 45, 'Detail': 6, 'Roughness': 0.7}).outputs[0]
    v = N('TexVoronoi', {'Vector': pos, 'Scale': 60}).outputs[0]
    big = N('TexNoise', {'Vector': pos, 'Scale': 3}).outputs[0]
    c = N.mix(N.ramp(big, 0.35, 0.7), (0.95, 0.85, 0.68, 1), (0.88, 0.74, 0.55, 1))
    bran = N('TexVoronoi', {'Vector': pos, 'Scale': 110}).outputs[0]
    c = N.mix(N.ramp(bran, 0.17, 0.08), c, (0.55, 0.34, 0.20, 1))                # whole wheat: flecks of bran
    b = N('Bump', {'Height': a, 'Strength': 0.75, 'Distance': 0.022})
    b = N('Bump', {'Height': v, 'Strength': 0.4, 'Distance': 0.012, 'Normal': b.outputs[0]}, invert=True)
    N('OutputMaterial', {'Surface': N('BsdfPrincipled', {'Base Color': c, 'Roughness': 1.0, 'Normal': b.outputs[0]}).outputs[0]})
    return N.m


HIGH = {
    'lower': (lower, stone('stone_lower', (0.78, 0.74, 0.76, 1), 0.42, 0.9), 9000),
    'upper': (upper, stone('stone_upper', (0.92, 0.87, 0.86, 1), 0.5, 0.75), 9000),
    'slab': (slab, stone('stone_slab', (0.55, 0.48, 0.55, 1), 0.3, 0.7), 8000),
    'handle': (handle, wood(), 1500),
    'flour': (flour, powder(), 22000),
}
bake_all(HIGH, cull={'slab': -0.3}, scale={'handle': 0.5}, rough={'handle': 0.55, 'flour': 1.0})

H, U = bpy.data.objects['handle'], bpy.data.objects['upper']
H.parent = U; H.location = H.location - U.location
export('chakki.glb')
picture((1.6, -6.6, 2.9), (0, 0, 0.45))
