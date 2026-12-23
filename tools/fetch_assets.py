"""Downloads the CC0 source scans used by the Blender scripts (polyhaven.com). Run: python tools/fetch_assets.py"""
import json, os, urllib.request, concurrent.futures as cf
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
def raw(u): return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read()
def files(a): return json.loads(raw('https://api.polyhaven.com/files/' + a))
jobs = []
for name in ('chipped_concrete', 'oak_veneer_01', 'farm_soil', 'clay_plaster'):
    f = files(name)
    for m in ('Diffuse', 'nor_gl', 'Displacement'):
        if m in f: jobs.append((f[m]['2k']['jpg']['url'], f'tools/.assets/{name}_{m}.jpg'))
jobs.append((files('belfast_sunset')['hdri']['1k']['hdr']['url'], 'tools/.assets/belfast_sunset_1k.hdr'))
jobs = [j for j in jobs if not os.path.exists(os.path.join(R, j[1]))]
def go(j):
    assert j[0].startswith('https://dl.polyhaven.org/'); b = raw(j[0]); open(os.path.join(R, j[1]), 'wb').write(b); return f'{len(b)/1e6:.1f} MB  {j[1]}'
with cf.ThreadPoolExecutor(6) as ex: print('\n'.join(ex.map(go, jobs)))
