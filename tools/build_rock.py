"""The rock the pack stands on -> tools/.assets/models/rock.glb (then compress.py rock)
  tools/.blender/Scripts/python.exe tools/build_rock.py [preview.png] [quick]
"""
from pwblend import *

rock = lathe('rock', [(0.02, -0.4), (1.02, -0.4), (1.1, -0.1), (1.04, 0.22), (0.95, 0.42), (0.84, 0.5), (0.02, 0.52)])
remesh(rock, 0.035 if QUICK else 0.02)
def cut(p, n):
    """a few flat breaks, the way stone splits, then weathering"""
    for a, tilt, d in ((-1.9, 0.25, 0.9), (-0.9, 0.5, 0.96), (0.2, 0.2, 0.93), (1.5, 0.3, 0.92), (2.7, 0.45, 0.9), (-1.35, -0.25, 1.0)):
        k = Vector((math.cos(a) * math.cos(tilt), math.sin(a) * math.cos(tilt), math.sin(tilt)))
        over = p.dot(k) - d
        if over > 0: p = p - k * over * 0.92
    top = max(0, 1 - abs(p.z - 0.5) * 6)
    layer = math.sin(p.z * 21 + fbm(p, 1.2) * 5) * 0.012 * (1 - top)
    return p + n * (fbm(p, 1.7) * 0.075 * (1 - top * 0.8) + fbm(p, 6, 4) * 0.028 * (1 - top * 0.6) + layer)
sculpt(rock, cut)
log('sculpted')
bake_all({'rock': (rock, stone('stone_rock', (0.74, 0.66, 0.72, 1), 0.36, 0.0), 9000)}, cull={'rock': -0.3})
export('rock.glb')
picture((1.0, -4.6, 1.5), (0, 0, 0.1))
