// Every object in the story is generated here, so there are no 3D files to download.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function rng(seed = 1) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/* ---------- helpers ---------- */
function hash(x, y, z) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
}
export function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(x - i), v = s(y - j), w = s(z - k);
  const L = THREE.MathUtils.lerp;
  const c = (a, b, d) => hash(i + a, j + b, k + d);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
function displace(g, fn) {
  const p = g.attributes.position;
  const v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    fn(v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
function paint(g, fn) {
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) fn(p.getX(i), p.getY(i), p.getZ(i)).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const strip = (g) => {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  return n;
};

/** Tiling speckle used as a bump and colour map for stone, clay and soil. */
export function grit(size, base, contrast, spots) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  x.fillStyle = `rgb(${base},${base},${base})`;
  x.fillRect(0, 0, size, size);
  const r = rng(77);
  for (let i = 0; i < spots; i++) {
    const v = Math.round(base + (r() - 0.55) * contrast);
    const px = r() * size, py = r() * size, s = 0.5 + r() ** 4 * size * 0.018;
    x.fillStyle = `rgba(${v},${v},${v},.55)`;
    for (const ox of [0, px > size - 12 ? -size : size]) {
      x.beginPath();
      x.ellipse(px + ox, py, s, s * (0.5 + r() * 0.5), r() * 3, 0, 7);
      x.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/* ---------- wheat ---------- */
/** One kernel, pointing up +Y, with the crease running down its front. */
export function grainGeometry(w = 32, h = 24) {
  const g = new THREE.SphereGeometry(1, w, h);
  return displace(g, (v) => {
    const y = v.y;
    const taper = 0.46 * (1 - 0.16 * y) * (1 - 0.1 * y * y);
    const crease = Math.exp(-((v.x * 4.6 + Math.sin(y * 3) * 0.12) ** 2)) * Math.max(0, v.z) * 0.62 * (1 - y ** 4);
    const n = 1 + (noise(v.x * 3 + 5, y * 2.2, v.z * 3) - 0.5) * 0.07 + (noise(v.x * 16 + 5, y * 2.6, v.z * 16) - 0.5) * 0.028 * (1 - y ** 6);
    v.set(v.x * taper * 1.08 * n, y, (v.z - crease) * taper * 0.94 * n);
  });
}

/** Plum skin, warmer towards the germ and tip, darker inside the crease. */
export function tintGrain(g) {
  const plum = new THREE.Color('#8d55a3'), warm = new THREE.Color('#d8a468'), deep = new THREE.Color('#4a2455'), c = new THREE.Color();
  return paint(g, (x, y, z) => {
    const streak = noise(x * 22, y * 2.5, z * 22) * 0.3;
    c.copy(plum).lerp(warm, THREE.MathUtils.clamp(Math.abs(y) ** 3 * 0.85 + streak + 0.04, 0, 1));
    return c.lerp(deep, z > 0 ? Math.exp(-((x * 15) ** 2)) * 0.75 * (1 - y ** 4) : 0);
  });
}

const GOLD = new THREE.Color('#e3b35a');
const STRAW = new THREE.Color('#a98a4e');
const GREEN = new THREE.Color('#5b5a49');
const PLUM = new THREE.Color('#4b2380');
const LILAC = new THREE.Color('#9763b8');

/** Every wheat part carries `husk`: (around, along) on a kernel, or y = -9 on anything else. */
function husk(g, on) {
  const p = g.attributes.position;
  const h = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) h.set(on ? [p.getX(i) / 0.5, p.getY(i)] : [0, -9], i * 2);
  g.setAttribute('husk', new THREE.BufferAttribute(h, 2));
  return g;
}

/** One husk: round at the base, drawn to a point, with a raised keel facing out (+X is outwards). */
function huskGeometry(w, h) {
  // only the outward half: the inner half is buried in the ear
  const g = new THREE.SphereGeometry(1, w, h, -0.35, Math.PI + 0.7);
  displace(g, (v) => {
    const t = (v.y + 1) / 2;
    const r = Math.sin(Math.PI * Math.min(1, t ** 0.72)) * 0.5 + 0.02;
    const l = Math.hypot(v.x, v.z) || 1;
    const c = v.x / l, q = v.z / l;
    const keel = 1 + 0.16 * Math.max(0, q) ** 6;
    v.set(c * r, v.y * 1.08, q * r * 0.8 * keel);
  });
  // rounder normals than the mesh itself, so few triangles still shade smoothly
  const p = g.attributes.position, n = g.attributes.normal, v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.set(v.x * 2.2, v.y * 0.75, v.z * 2.6).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** A whole stalk. lod 0: distant field, 1: field near the camera, 2: the close-up ears. */
export function stalk(lod, seed = 3) {
  const r = rng(seed);
  const parts = [];
  const tmp = new THREE.Color();
  const kernel = husk(strip(huskGeometry([3, 5, 12][lod], [3, 5, 12][lod])), true);
  const rows = [6, 10, 12][lod], around = [2, 3, 4][lod];
  const len = [0.066, 0.052, 0.054][lod];
  const M = () => new THREE.Matrix4();
  const add = (g, color) => parts.push(husk(paint(g, color), false));

  add(strip(new THREE.CylinderGeometry(0.0045, 0.009, 1, [3, 5, 8][lod], [3, 4, 10][lod], true).translate(0, 0.5, 0)), (x, y) => tmp.copy(GREEN).lerp(STRAW, y));

  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    const y = 0.97 + t * 0.34;
    const size = len * (0.75 + Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.18)) * 0.42);
    for (let k = 0; k < around; k++) {
      const a = ((k + (i % 2) / 2) / around) * Math.PI * 2 + (r() - 0.5) * 0.25;
      const tilt = 0.44 - t * 0.22 + (r() - 0.5) * 0.08;
      const place = M().makeRotationY(a).multiply(M().makeTranslation(0.03 * (1 - t * 0.45), y, 0)).multiply(M().makeRotationZ(-tilt));
      const shade = r() * 0.3;
      const g = kernel.clone();
      // turn the keel outwards, then size and place
      g.applyMatrix4(place.clone().multiply(M().makeScale(size, size, size)).multiply(M().makeRotationY(Math.PI / 2)));
      parts.push(paint(g, (x, yy) => tmp.copy(PLUM).lerp(LILAC, THREE.MathUtils.clamp((yy - y) / (size * 1.6) + 0.4 + shade, 0, 1))));
      if (lod || k === i % 2) {
        const L = [0.27, 0.25, 0.26][lod] + r() * 0.12;
        const w = [0.0032, 0.0021, 0.0022][lod];
        const awn = lod === 2
          ? strip(new THREE.ConeGeometry(w, L, 4, 3, true))
          : new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
            [-w, -L / 2, 0, w, -L / 2, 0, 0, L / 2, 0].concat(lod ? [0, -L / 2, -w, 0, -L / 2, w, 0, L / 2, 0] : []), 3));
        if (lod < 2) awn.computeVertexNormals();
        // grows from the tip of its husk
        awn.translate(0, L / 2, 0).applyMatrix4(place.clone().multiply(M().makeTranslation(0, size * 0.98, 0)).multiply(M().makeRotationZ(tilt * 0.6 - (r() - 0.5) * 0.1)));
        add(awn, () => tmp.copy(GOLD));
      }
    }
  }
  for (let l = 0; l < 2; l++) {
    const leaf = new THREE.PlaneGeometry(1, 1, 1, [3, 7, 10][lod]);
    displace(leaf, (v) => {
      const t = v.y + 0.5;
      const w = 0.017 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.12));
      v.set(t * 0.24, 0.3 + l * 0.24 + t * 0.34 - t * t * 0.22, v.x * w * 2);
    });
    add(strip(leaf).rotateY(l * 2.6 + 0.5), (x, y) => tmp.copy(GREEN).lerp(STRAW, y));
  }
  return mergeVertices(mergeGeometries(parts), 1e-5);
}

/** Husk markings: dark seams between kernels, fine ribs, a lit keel and a straw-coloured tip. */
export const HUSK_GLSL = /* glsl */ `
  if (vHusk.y > -5.) {
    float hx = vHusk.x, hy = vHusk.y;
    float px = fwidth(hx) + 1e-4;
    float near = 1. - smoothstep(.12, .45, px);
    float rib = .5 + .5 * cos(hx * 24.);
    diffuseColor.rgb *= mix(.26, 1.12, smoothstep(-.85, .3, hy));
    diffuseColor.rgb *= 1. - .5 * smoothstep(.5, .98, abs(hx)) * near;
    diffuseColor.rgb *= 1. - .2 * rib * near * (1. - smoothstep(.02, .12, px));
    diffuseColor.rgb += vec3(.2, .12, .22) * (1. - smoothstep(0., .13 + px, abs(hx))) * smoothstep(-.4, .5, hy) * near;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .42, .2), smoothstep(.62, 1.05, hy) * .55);
  }`;

/* ---------- pack ---------- */
/** Height map for a filled bag: crimped seal, tension folds from the corners and soft dents. */
function creases(w) {
  const W = Math.round(w / 2.6), H = 360;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const im = x.createImageData(W, H);
  const ridge = (a) => 1 - Math.abs(a * 2 - 1);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = j / H; // v = 0 at the top of the pack
    const side = Math.min(u, 1 - u);
    const top = Math.exp(-Math.max(0, v - 0.035) * 7), foot = Math.exp(-(1 - v) * 9), edge = Math.exp(-side * 13);
    let h = 0.5 + (noise(u * 3.2, v * 5, w) - 0.5) * 0.16;
    if (top > 0.02) h += ridge(noise(u * 9 + v * 3, v * 2.6, w + 3)) ** 3 * 0.34 * top;
    if (edge > 0.02 || foot > 0.02) h += ridge(noise(u * 5 - v * 6, v * 9 + u * 3, w + 7)) ** 4 * 0.3 * Math.max(edge, foot);
    h += ridge(noise(u * 4 + v * 5, v * 7 - u * 2, w + 11)) ** 8 * 0.12;
    if (v < 0.034) h = 0.45 + Math.sin(v * 540) * 0.3;
    const o = (j * W + i) * 4;
    im.data[o] = im.data[o + 1] = im.data[o + 2] = h * 255;
    im.data[o + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

export function pack(front, side) {
  const W = 1, H = 1.836, D = 0.46;
  const g = new THREE.BoxGeometry(W, H, D, 26, 48, 12);
  displace(g, (v) => {
    const y = v.y / H + 0.5;
    const u = v.x / W;
    const z = v.z / D;
    const close = 1 - THREE.MathUtils.smoothstep(y, 0.7, 0.965) * 0.955;
    const belly = Math.cos(u * Math.PI) * Math.sin(Math.PI * Math.min(1, y * 1.12 + 0.03));
    const fold = Math.abs(u) > 0.49 ? Math.cos(z * Math.PI) * THREE.MathUtils.smoothstep(y, 0.55, 0.95) * 0.05 : 0;
    const wob = (noise(u * 4 + 9, y * 5, z * 2) - 0.5) * 0.03 * THREE.MathUtils.smoothstep(y, 0.02, 0.2) * close;
    v.z = z * D * close + Math.sign(z) * (belly * 0.05 * close + wob * Math.min(1, Math.abs(z) * 2));
    v.x = u * W * (1 - 0.022 * Math.sin(y * Math.PI)) - Math.sign(u) * fold;
    // soften the vertical edges
    const e = Math.max(0, Math.abs(u) - 0.44) / 0.06;
    v.z *= 1 - e * e * 0.07;
  });
  const cloth = (map, w) => new THREE.MeshPhysicalMaterial({ map, color: '#dfd9d8', roughness: 0.5, bumpMap: creases(w), bumpScale: 7, clearcoat: 0.22, clearcoatRoughness: 0.42 });
  const F = cloth(front, 512), S = cloth(side, 256);
  const plain = new THREE.MeshStandardMaterial({ color: '#3e1e68', roughness: 0.7 });
  const m = new THREE.Mesh(g, [S, S, plain, plain, F, F]);
  m.geometry.translate(0, H / 2, 0);
  m.castShadow = true;
  return m;
}

/* ---------- stone and earth ---------- */
function stoneDisc(profile, seg, rough, seed) {
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  return displace(g, (v) => {
    const r = Math.hypot(v.x, v.z) || 1;
    const a = Math.atan2(v.z, v.x);
    const n = (noise(Math.cos(a) * 4 + seed, v.y * 6, Math.sin(a) * 4 + seed) - 0.5) * rough
      + (noise(Math.cos(a) * 13 + seed, v.y * 16, Math.sin(a) * 13) - 0.5) * rough * 0.45;
    const k = Math.min(1, r * 2);
    v.x *= 1 + (n * k) / r;
    v.z *= 1 + (n * k) / r;
    v.y += (noise(v.x * 5, seed, v.z * 5) - 0.5) * rough * 0.5 * k;
  });
}
function densify(pts, step = 0.05) {
  const out = [];
  pts.forEach((p, i) => {
    if (!i) return out.push(p);
    const q = pts[i - 1];
    const n = Math.max(1, Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) / step));
    for (let k = 1; k <= n; k++) out.push([q[0] + ((p[0] - q[0]) * k) / n, q[1] + ((p[1] - q[1]) * k) / n]);
  });
  return out;
}

export function mill(speckle, seg) {
  const group = new THREE.Group();
  const stone = (c) => new THREE.MeshStandardMaterial({ color: c, map: speckle, bumpMap: speckle, bumpScale: 2.2, roughness: 0.95 });
  const lower = new THREE.Mesh(stoneDisc(densify([[0.01, 0], [1.4, 0], [1.46, 0.06], [1.45, 0.46], [1.39, 0.53], [0.01, 0.55]]), seg, 0.05, 2), stone('#c9bdb6'));
  const upper = new THREE.Group();
  const top = new THREE.Mesh(stoneDisc(densify([[0.17, 0.02], [0.98, 0], [1.05, 0.05], [1.04, 0.36], [0.97, 0.43], [0.27, 0.45], [0.18, 0.39], [0.17, 0.02]]), seg, 0.045, 8), stone('#d6cac1'));
  const wood = new THREE.MeshStandardMaterial({ color: '#8a5a34', roughness: 0.7, bumpMap: speckle, bumpScale: 0.6 });
  const handle = new THREE.Mesh(displace(new THREE.CylinderGeometry(0.06, 0.075, 0.68, 18, 8), (v) => { v.x += Math.sin(v.y * 7) * 0.006; }), wood);
  handle.position.set(0.74, 0.74, 0);
  upper.add(top, handle);
  upper.position.y = 0.6;
  const flour = new THREE.MeshStandardMaterial({ color: '#fbf1df', roughness: 1, bumpMap: speckle, bumpScale: 1.2 });
  const spill = new THREE.Mesh(displace(new THREE.TorusGeometry(1.1, 0.13, 14, seg), (v) => {
    const a = Math.atan2(v.y, v.x);
    const n = 0.65 + noise(Math.cos(a) * 3, Math.sin(a) * 3, 4) * 0.75;
    const r = Math.hypot(v.x, v.y);
    const rr = 1.1 + (r - 1.1) * n * 1.25;
    v.set((v.x / r) * rr, (v.y / r) * rr, v.z * n * 0.55 + (noise(v.x * 14, v.y * 14, 2) - 0.5) * 0.03);
  }).rotateX(-Math.PI / 2), flour);
  spill.position.y = 0.54;
  const skirt = new THREE.Mesh(displace(new THREE.TorusGeometry(1.62, 0.3, 14, seg), (v) => {
    const a = Math.atan2(v.y, v.x);
    const n = 0.12 + noise(Math.cos(a) * 3.4 + 7, Math.sin(a) * 3.4, 1) * 0.95;
    const r = Math.hypot(v.x, v.y);
    const rr = 1.5 + (r - 1.62) * n * 1.15;
    v.set((v.x / r) * rr, (v.y / r) * rr, v.z * n * 0.55 + (noise(v.x * 11, v.y * 11, 7) - 0.5) * 0.035);
  }).rotateX(-Math.PI / 2), flour);
  const slab = new THREE.Mesh(stoneDisc(densify([[0.01, -0.3], [2.3, -0.3], [2.36, -0.08], [2.28, 0], [0.01, 0]], 0.09), seg, 0.07, 14), stone('#a794a0'));
  group.add(lower, upper, spill, skirt, slab);
  group.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return { group, upper };
}

export function mound(speckle, r) {
  const g = stoneDisc(densify([[0.01, -0.4], [r * 1.12, -0.4], [r * 1.05, 0.3], [r * 0.93, 0.5], [0.01, 0.52]], 0.08), 64, 0.16, 21);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#8f7a92', map: speckle, bumpMap: speckle, bumpScale: 3, roughness: 0.95 }));
  m.receiveShadow = m.castShadow = true;
  return m;
}

/* ---------- hearth ---------- */
function rotiTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  const r = rng(12);
  x.fillStyle = '#f3dcae';
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = `rgba(${150 + r() * 60},${95 + r() * 50},${45 + r() * 30},.16)`;
    x.beginPath(); x.arc(r() * 512, r() * 512, 0.6 + r() * 2.2, 0, 7); x.fill();
  }
  for (let i = 0; i < 74; i++) {
    const a = r() * 7, d = Math.sqrt(r()) * 225, s = 5 + r() ** 2 * 24;
    const px = 256 + Math.cos(a) * d, py = 256 + Math.sin(a) * d;
    const g = x.createRadialGradient(px, py, 0, px, py, s);
    const o = 0.35 + r() * 0.5;
    g.addColorStop(0, `rgba(84,42,18,${o})`);
    g.addColorStop(0.45, `rgba(130,72,30,${o * 0.7})`);
    g.addColorStop(1, 'rgba(180,115,55,0)');
    x.fillStyle = g;
    x.save(); x.translate(px, py); x.rotate(r() * 3); x.scale(1, 0.6 + r() * 0.4); x.translate(-px, -py);
    x.fillRect(px - s, py - s, s * 2, s * 2); x.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function hearth(speckle, seg) {
  const group = new THREE.Group();
  const clay = new THREE.MeshStandardMaterial({ color: '#b0755a', map: speckle, bumpMap: speckle, bumpScale: 2, roughness: 1 });
  const body = new THREE.Mesh(stoneDisc(densify([[1.02, 0.05], [1.5, 0], [1.42, 0.3], [1.22, 0.62], [1.12, 0.66], [1.0, 0.6], [0.95, 0.2]], 0.07), seg, 0.06, 31), clay);
  const embers = new THREE.Mesh(new THREE.CircleGeometry(1.05, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff7a2b' }));
  embers.position.y = 0.4;
  const iron = new THREE.MeshStandardMaterial({ color: '#3b3440', roughness: 0.55, metalness: 0.4, bumpMap: speckle, bumpScale: 0.5, side: THREE.DoubleSide });
  const pan = new THREE.Mesh(new THREE.LatheGeometry([[0.001, 0], [0.7, 0.01], [1.05, 0.06], [1.24, 0.15], [1.27, 0.15], [1.26, 0.11], [1.06, 0.01], [0.7, -0.05], [0.001, -0.06]].map((p) => new THREE.Vector2(...p)), seg), iron);
  pan.position.y = 0.72;
  const rotiG = new THREE.SphereGeometry(1, 72, 36);
  const uv = rotiG.attributes.uv, ps = rotiG.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) * 0.49 + 0.5, ps.getZ(i) * 0.49 + 0.5);
  // flat disc by default, puffed as a morph target
  const flat = rotiG.clone(), puff = rotiG.clone();
  const edge = (v) => 1 + (noise(v.x * 2.4 + 3, 1, v.z * 2.4) - 0.5) * 0.07;
  displace(flat, (v) => { const k = edge(v), r = Math.hypot(v.x, v.z); v.set(v.x * k, Math.sign(v.y) * 0.032 * Math.sqrt(Math.max(0, 1 - r ** 8)) + (noise(v.x * 5, 2, v.z * 5) - 0.5) * 0.03, v.z * k); });
  displace(puff, (v) => {
    const k = edge(v) * 0.95, r = Math.hypot(v.x, v.z);
    const lift = Math.max(0, 1 - (r / 0.93) ** 3.2) ** 0.62;
    const lobes = 0.72 + noise(v.x * 1.5 + 1, 0, v.z * 1.5) * 0.42 + (noise(v.x * 4 + 6, 3, v.z * 4) - 0.5) * 0.14;
    const up = v.y > 0 ? 0.3 * lift * lobes + 0.018 : -0.02;
    v.set(v.x * k, (Number.isFinite(up) ? up : 0) + (noise(v.x * 6, 5, v.z * 6) - 0.5) * 0.022, v.z * k);
  });
  flat.morphAttributes.position = [puff.attributes.position];
  flat.morphAttributes.normal = [puff.attributes.normal];
  const roti = new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ map: rotiTexture(), roughness: 0.85 }));
  roti.scale.setScalar(0.93);
  roti.position.y = 0.79;
  group.add(body, embers, pan, roti);
  group.traverse((o) => { if (o.isMesh && o !== embers) o.castShadow = o.receiveShadow = true; });
  return { group, roti, embers };
}
