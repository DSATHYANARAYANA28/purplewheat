"""Prepares the scanned farm soil as light tiling textures for the web. Run: python tools/make_soil.py"""
from PIL import Image, ImageFilter
import numpy as np, os
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); p = lambda *a: os.path.join(R, *a)
c = np.asarray(Image.open(p('tools/.assets/farm_soil_Diffuse.jpg')).convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(float) / 255
h = np.asarray(Image.open(p('tools/.assets/farm_soil_Displacement.jpg')).convert('L').resize((1024, 1024), Image.LANCZOS)).astype(float) / 255
# even out the exposure so the site can tint it for every time of day, and sink the hollows
c = c / c.mean() * 0.5
h = (h - h.mean()) / h.std()
c = np.clip(c * (1 + 0.16 * np.clip(h, -2.2, 2))[..., None], 0, 1)
g = c.mean(2, keepdims=True); c = np.clip(g + (c - g) * 0.7, 0, 1)
Image.fromarray((c * 255).astype('uint8')).save(p('public/img/soil-color.webp'), quality=80)
Image.open(p('tools/.assets/farm_soil_nor_gl.jpg')).convert('RGB').resize((1024, 1024), Image.LANCZOS).save(p('public/img/soil-normal.webp'), quality=82)
