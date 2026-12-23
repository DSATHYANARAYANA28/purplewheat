"""Shrinks the baked models and the sunset light for the web. Run after any build_*.py.

  tools/.blender/Scripts/python.exe tools/compress.py [chakki hearth rock wheat env img]
Full-quality models are kept in tools/.assets/models; the light versions go to public/.
"""
import bpy, os, sys, shutil
R = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
p = lambda *a: os.path.join(R, *a)
want = sys.argv[1:] or ['chakki', 'hearth', 'rock', 'wheat', 'env', 'img']
for name in want:
    if name == 'img':
        from PIL import Image
        for f, size, q in (('soil-normal', 768, 62), ('soil-color', 1024, 62), ('roti-normal', 768, 66), ('roti-color', 1024, 74)):
            keep, out = p('tools/.assets', f + '.webp'), p('public/img', f + '.webp')
            if not os.path.exists(keep): shutil.copy(out, keep)
            im = Image.open(keep).convert('RGB'); was = im.size
            if im.width > size: im = im.resize((size, size), Image.LANCZOS)
            im.save(out, quality=q, method=6); print(f'[{f}]', was, os.path.getsize(keep) // 1024, '->', os.path.getsize(out) // 1024, 'KB')
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if name == 'env':
        im = bpy.data.images.load(p('tools/.assets/belfast_sunset_1k.hdr')); im.scale(256, 128)  # then run tools/bake-light.html
        im.filepath_raw = p('tools/.assets/sunset.hdr'); im.file_format = 'HDR'; im.save()
        print('[env]', os.path.getsize(p('tools/.assets/sunset.hdr')) // 1024, 'KB'); continue
    src, out = p('tools/.assets/models', name + '.glb'), p('public/models', name + '.glb')
    bpy.ops.import_scene.gltf(filepath=src, merge_vertices=False)
    for im in bpy.data.images:
        if not im.size[0]: continue
        k = min(1, (768 if 'normal' in im.name else 1024) / im.size[0])   # relief reads fine at a lower resolution than colour
        im.scale(max(1, int(im.size[0] * k)), max(1, int(im.size[1] * k)))
        im.pixels[0] = im.pixels[0]; im.update(); im.pack()   # marks it changed, so the exporter re-encodes it
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_image_format='WEBP', export_image_quality=66,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_draco_position_quantization=14,
        export_draco_normal_quantization=10, export_draco_texcoord_quantization=14, export_draco_color_quantization=10, export_vertex_color='ACTIVE')
    print(f'[{name}]', os.path.getsize(src) // 1024, '->', os.path.getsize(out) // 1024, 'KB', [(o.name, o.type) for o in bpy.data.objects])
