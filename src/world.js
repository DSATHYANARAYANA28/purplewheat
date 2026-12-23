import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { makeFinish } from './finish.js';
import { grainGeometry, grit, hearth, HUSK_GLSL, mill, mound, pack, rng, stalk, tintGrain } from './models.js';

const { smoothstep, lerp, clamp } = THREE.MathUtils;
const at = (file) => import.meta.env.BASE_URL + file; // files in public/, wherever the site is hosted
const C = (h) => new THREE.Color(h);

/* =====================================================================
   THE STORYBOARD: edit this to change the film.
   Each chapter: p = camera position, t = what it looks at, via = a point the
   camera passes on its way to the NEXT chapter. Then the sky, light and haze.
   wide = how far right (0..1) the subject sits on landscape screens.
   tall = how far up it sits on phones, back = extra camera distance there.
   ===================================================================== */
const SHOTS = [
  { p: [0, 1.75, 5.9], t: [0, 1.42, 0], via: [2.3, 1.9, -1.5], wide: 0.4, tall: 0.36, back: 1.3,
    top: '#22114a', mid: '#7b4a94', low: '#f0a98a', hill: '#4b2a6b', ground: '#4a2d58', sun: '#ffe6c8', sunI: 2.5, amb: '#c4b4e4', ambI: 1.7, stars: 1, sunY: 0.05 },
  { p: [0.25, 1.95, -6.7], t: [0, 1.82, -9], via: [0.6, 4.6, -10], wide: 0.42, tall: 0.42, back: 1.4,
    top: '#4a2c86', mid: '#b67bb0', low: '#ffc58c', hill: '#6d4488', ground: '#6b4668', sun: '#ffd9a0', sunI: 2.8, amb: '#c3a6e0', ambI: 1.7, stars: 0.15, sunY: 0.12 },
  { p: [0, 7.3, -11.9], t: [0, 8.3, -16], via: [2.6, 5.4, -21], wide: 0.42, tall: 0.4, back: 1.5,
    top: '#b9a2dc', mid: '#e6cfe2', low: '#fff0d8', hill: '#b79ac4', ground: '#b796a8', sun: '#fff1d6', sunI: 2.7, amb: '#e6dcf5', ambI: 1.7, stars: 0, sunY: 0.5 },
  { p: [1.5, 2.75, -22.4], t: [0, 0.95, -30], via: [3.6, 2.5, -36.5], wide: 0.42, tall: 0.42, back: 1.75,
    top: '#cdb4de', mid: '#ecd7de', low: '#ffeccb', hill: '#bd9fc0', ground: '#b795a0', sun: '#ffe3b8', sunI: 3.9, amb: '#cdbbe6', ambI: 0.95, key: [-4.6, 3.7, 1.2], fill: 0.35, stars: 0, sunY: 0.4 },
  { p: [0, 2.4, -40.3], t: [0, 1.0, -46], via: [-3.4, 2.4, -51.5], wide: 0.42, tall: 0.42, back: 1.7,
    top: '#36185c', mid: '#8a3f74', low: '#f08a55', hill: '#4c2359', ground: '#4e2b50', sun: '#ffe0bd', sunI: 2.1, amb: '#c0a4d6', ambI: 1.4, stars: 0.25, sunY: 0.06 },
  { p: [-0.2, 1.75, -56.3], t: [0, 1.42, -62], via: null, wide: 0.4, tall: 0.36, back: 1.25,
    top: '#160a30', mid: '#4a2a72', low: '#c8788a', hill: '#2c1748', ground: '#35204a', sun: '#ffe9d0', sunI: 2.5, amb: '#c4b4e4', ambI: 1.7, stars: 1.2, sunY: 0.03 },
].map((s) => {
  for (const k of ['top', 'mid', 'low', 'hill', 'ground', 'sun', 'amb']) s[k] = C(s[k]);
  s.key ??= [3.4, 6, 5]; // where the sun shines from, relative to the subject
  s.fill ??= 0.9;
  for (const k of ['p', 't', 'via', 'key']) if (s[k]) s[k] = new THREE.Vector3(...s[k]);
  return s;
});
const EAR = [0, -9], GRAIN = new THREE.Vector3(0, 8.3, -16), MILL = -30, FIRE = -46, HOME = -62;

/* ---------- shared GLSL ---------- */
const NOISE = /* glsl */ `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*vn(p); p = p*2.03 + 17.; a *= .5; } return s; }`;

function makeSky() {
  const u = { top: { value: C('#000') }, mid: { value: C('#000') }, low: { value: C('#000') }, hill: { value: C('#000') }, sun: { value: C('#fff') }, stars: { value: 0 }, sunY: { value: 0.1 }, time: { value: 0 } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: u,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: /* glsl */ `
      varying vec3 d; uniform vec3 top, mid, low, hill, sun; uniform float stars, sunY, time; ${NOISE}
      void main(){
        vec3 n = normalize(d); float y = n.y; float az = atan(n.x, -n.z);
        vec3 c = mix(low, mid, smoothstep(-.02, .26, y)); c = mix(c, top, smoothstep(.18, .78, y));
        vec3 sd = normalize(vec3(-.14, sunY, -1.)); float s = max(0., dot(n, sd));
        c += sun * (pow(s, 7.) * .2 + pow(s, 60.) * .3 + smoothstep(.9988, .9992, s) * .5);
        vec2 q = n.xz / (abs(y) + .13);
        vec2 drift = vec2(time * .006, time * .002);
        vec2 warp = vec2(fbm(q * .9 + drift), fbm(q * .9 + 7.3 - drift));
        vec2 cp = q * vec2(.62, 1.7) + warp * 1.3 + drift;
        float cl = fbm(cp), toSun = fbm(cp + vec2(-.05, -.16));
        float body = smoothstep(.44, .74, cl) * smoothstep(.015, .16, y);
        float lit = clamp(.55 + (cl - toSun) * 4.5, 0., 1.);
        vec3 shade = mix(mid, top, .35), glowc = mix(low, sun, .55) * 1.06;
        c = mix(c, mix(shade, glowc, lit), body * .62);
        c += sun * body * pow(s, 9.) * .22;
        float wisps = smoothstep(.5, .9, fbm(q * vec2(.35, 3.6) + warp * .6 + 20.));
        c = mix(c, glowc, wisps * .28 * smoothstep(.1, .3, y));
        vec2 g = vec2(az, asin(y)) * 95.; vec2 id = floor(g); float r = h21(id);
        float st = smoothstep(.14, .0, length(fract(g) - .5 - (vec2(h21(id+3.), h21(id+9.)) - .5) * .6)) * step(.965, r);
        c += st * stars * smoothstep(.12, .45, y) * (.6 + .4 * sin(time * 1.5 + r * 400.));
        for (int i = 0; i < 3; i++) { float f = float(i);
          float h = .085 - f * .028 + (fbm(vec2(az * (2.2 + f * 1.6) + f * 9., f)) - .42) * (.16 - f * .035);
          h += (vn(vec2(az * (150. + f * 60.), f * 3.)) * .0045 + vn(vec2(az * 420., f)) * .002) * smoothstep(.35, .7, vn(vec2(az * (9. + f * 5.), f + 4.)) + f * .12);
          float in_ = smoothstep(h + .0012, h - .0012, y);
          float slope = vn(vec2(az * 26. + y * 40., y * 120. + f * 9.)) - .5;
          vec3 land = mix(low, hill, .3 + f * .27) * (1. + slope * .07 * (1. + f)) + (low - hill) * smoothstep(.05, 0., h - y) * .1;
          c = mix(c, mix(land, low, smoothstep(.02, .09, h - y) * .14 * (2. - f)), in_); }
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  m.renderOrder = 10; // last, so hidden sky costs nothing
  m.frustumCulled = false;
  return { mesh: m, u };
}

/** Smooth 2D value noise on the CPU (0..1), repeating every 256 units of the lattice. */
const LATTICE = Float32Array.from({ length: 65536 }, ((r) => () => r())(rng(77)));
function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  let a = x - i, b = y - j;
  a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
  const g = (p, q) => LATTICE[((q & 255) << 8) | (p & 255)];
  return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
}

/** The field is one patch of stalks repeated `tiles` x `tiles` times. Each stalk is drawn at a level of
    detail that suits its distance. It starts with simple generated stalks; `plant` swaps in the sculpted ears. */
function makeField(perTile, tile, tiles) {
  const size = tile * tiles;
  const u = { time: { value: 0 }, center: { value: new THREE.Vector2() }, eye: { value: new THREE.Vector2() }, look: { value: new THREE.Vector2() }, glow: { value: C('#fff') }, size: { value: size }, pixel: { value: 0.001 } };
  const r = rng(5);
  const patch = Array.from({ length: perTile }, () => [r() * tile, r() * tile, 0.72 + r() * 0.42, r() * 6.283]);
  /** reach: drawn out to this distance from the camera, where the next tier takes over */
  const build = (src, reach, copies, mat, skin) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(src.index);
    for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    const inst = new THREE.InstancedBufferAttribute(new Float32Array(perTile * copies * copies * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('inst', inst);
    const sway = new THREE.InstancedBufferAttribute(new Float32Array(perTile * copies * copies * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('sway', sway);
    g.instanceCount = 0;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    // Stalks live in one tile that wraps around the camera, so the field never ends.
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 inst; attribute vec2 sway; uniform float time, size, pixel; ${skin ? 'varying float vPart;' : 'attribute vec2 husk; varying vec2 vHusk;'} uniform vec2 center, eye, look; varying float vUp; ${NOISE}
        float clearing(vec2 p, vec2 c, float r){ return smoothstep(r, r + .5, distance(p, c)); }`)
      .replace('#include <beginnormal_vertex>', `
        float cr = cos(inst.w), sr = sin(inst.w); mat2 rot = mat2(cr, sr, -sr, cr);
        vec3 objectNormal = normal; objectNormal.xz = rot * objectNormal.xz;`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = position; transformed.xz = rot * transformed.xz;
        ${skin ? 'vPart = -uv.x;' : 'vHusk = husk;'}
        vec2 w = inst.xy;
        float e = max(abs(w.x - center.x), abs(w.y - center.y)) / (size * .5);
        float k = 1. - smoothstep(.84, 1., e);
        if (k <= 0.) transformed = vec3(0.);
        else {
        k *= clearing(w, vec2(0., 0.), 1.1) * clearing(w, vec2(0., 1.6), .75) * clearing(w, vec2(0., ${HOME + 1.6}), .75) * clearing(w, vec2(0., -9.), .4) * clearing(w, vec2(0., ${MILL}.), 2.35)
           * clearing(w, vec2(.7, ${MILL + 3}.), 1.5) * clearing(w, vec2(0., ${FIRE}.), 1.8) * clearing(w, vec2(0., ${HOME}.), 1.15) * smoothstep(1.5, 2.9, distance(w, eye));
        // keep the line of sight to the subject low, so nothing important is hidden
        vec2 ba = look - eye; float al = clamp(dot(w - eye, ba) / max(dot(ba, ba), .01), 0., 1.);
        k *= mix(.42, 1., smoothstep(.45, 1.35, distance(w, eye + ba * al)));
        transformed *= inst.z * k; transformed.y *= sway.y;
        ${skin ? `if (uv.x < -1.5) {
          // a bristle never gets thinner than a pixel, or it breaks into dots; to keep the same amount of gold, fewer are drawn
          float want = .95 * pixel * distance(cameraPosition, vec3(w.x, 1., w.y)), have = .0016 * inst.z;
          if (uv.y > max(.13, have / want)) transformed = vec3(0.);
          else transformed += objectNormal * max(0., want - have);
        }` : ''}
        float bend = transformed.y * transformed.y;
        float gust = sway.x;
        transformed.x += bend * (gust * .34 + sin(time * 1.7 + inst.w * 3.) * .025);
        transformed.z += bend * (gust * .14 + cos(time * 1.3 + inst.w * 5.) * .02);
        }
        vUp = position.y; transformed.xz += w;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vUp; uniform vec3 glow; ' + (skin ? 'varying float vPart;' : 'varying vec2 vHusk;'))
      .replace('#include <map_fragment>', skin ? 'vec3 husks = texture2D(map, vMapUv).rgb; diffuseColor.rgb *= vPart > .5 ? vec3(.66, .68, .50) : husks * vec3(.50, .37, .98) * 1.25;' : '')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(.22, 1., smoothstep(.15, 1.05, vUp));
        ${skin ? '' : HUSK_GLSL}`)
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * glow * smoothstep(.75, 1.5, vUp) * ${skin ? '(vPart > 1.5 ? .4 : .75)' : '.75'};
        #include <opaque_fragment>`);
  };
    mat.customProgramCacheKey = () => `field-${mat.type}-${tile}-${!!skin}`;
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    return { mesh: m, inst, sway, reach: reach ** 2, n: 0 };
  };
  const phong = (o) => new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 26, specular: '#5a4468', ...o });
  const lambert = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o });
  const mesh = new THREE.Group();
  let tiers = [build(stalk(1), 9, 1, phong()), build(stalk(0), Infinity, tiles, lambert())];
  mesh.add(...tiers.map((t) => t.mesh));

  const plant = ({ near, mid, far, dot, map, normalMap }) => {
    const old = tiers;
    const normalScale = new THREE.Vector2(0.9, 0.9);
    tiers = [
      build(near, 3.7, 1, phong({ map, normalMap, normalScale }), true),
      build(mid, 7, 1, phong({ map, normalMap, normalScale }), true),
      build(far, 12.5, tiles, lambert({ map }), true),
      build(dot, Infinity, tiles, lambert({ map }), true),
    ];
    mesh.clear();
    mesh.add(...tiers.map((t) => t.mesh));
    old.forEach((t) => { t.mesh.geometry.dispose(); t.mesh.material.dispose(); });
  };

  // Each frame, hand the GPU only the stalks that are on screen, at the right level of detail.
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.1);
  let planted = perTile;
  const thin = (k) => { planted = Math.round(perTile * k); };
  const place = (camera) => {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const c = u.center.value, e = camera.position, T = u.time.value;
    for (const t of tiers) t.n = 0;
    const x0 = Math.floor((c.x - size / 2) / tile), z0 = Math.floor((c.y - size / 2) / tile);
    for (let tx = x0; tx <= x0 + tiles; tx++) for (let tz = z0; tz <= z0 + tiles; tz++) for (let i = 0; i < planted; i++) {
      const p = patch[i];
      const x = tx * tile + p[0], z = tz * tile + p[1];
      if (Math.abs(x - c.x) >= size / 2 || Math.abs(z - c.y) >= size / 2) continue;
      ball.center.set(x, 0.75, z);
      if (!frustum.intersectsSphere(ball)) continue;
      const d = (x - e.x) ** 2 + (e.y - 1) ** 2 + (z - e.z) ** 2;
      const t = tiers.find((k) => d < k.reach && k.n < k.inst.count);
      if (!t) continue;
      t.inst.array.set(p, t.n * 4);
      t.inst.array[t.n * 4] = x;
      t.inst.array[t.n * 4 + 1] = z;
      t.sway.array[t.n * 2] = vnoise(x * 0.22 + T * 0.55, z * 0.22 + T * 0.2) - 0.3; // wind
      t.sway.array[t.n * 2 + 1] = 0.92 + 0.22 * vnoise(x * 0.35, z * 0.35); // height
      t.n++;
    }
    for (const t of tiers) {
      t.mesh.geometry.instanceCount = t.n;
      t.inst.clearUpdateRanges();
      t.inst.addUpdateRange(0, t.n * 4);
      t.inst.needsUpdate = true;
      t.sway.clearUpdateRanges();
      t.sway.addUpdateRange(0, t.n * 2);
      t.sway.needsUpdate = true;
    }
  };
  return { mesh, u, place, plant, thin, get counts() { return tiers.map((t) => [t.n, t.n * t.mesh.geometry.index.count / 3]); } };
}

/** A real sunset, worked out in advance for every roughness (tools/bake-light.html), so the visitor's device doesn't have to.
    The sheet holds a cube's six faces side by side, one roughness level under another. */
function sunlight(renderer, sheet) {
  const { data, width, height } = sheet.image, sizes = [];
  for (let n = width / 6, left = height; left > 0; left -= n, n /= 2) sizes.push(n);
  let top = 0;
  const levels = sizes.map((n) => {
    const faces = Array.from({ length: 6 }, (_, face) => {
      const part = new Uint16Array(n * n * 4);
      for (let y = 0; y < n; y++) part.set(data.subarray(((top + y) * width + face * n) * 4, ((top + y) * width + face * n + n) * 4), y * n * 4);
      return new THREE.DataTexture(part, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
    });
    top += n;
    return faces;
  });
  const env = new THREE.CubeTexture(levels[0]);
  Object.assign(env, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.LinearSRGBColorSpace, flipY: false });
  env.mipmaps = levels.slice(1).map((faces) => ({ image: faces.map((image) => ({ image: image.image })) }));
  env.needsUpdate = true;
  renderer.initTexture(env);
  // from here on it looks to three.js like the output of its own PMREMGenerator
  env.mipmaps = sizes.map((n) => ({ width: n, height: n }));
  env.isPMREMTexture = env.isRenderTargetTexture = true;
  return env;
}

/** Falling grain, flour, steam and fireflies: one shader, positions computed on the GPU. */
function makeMotes(n, color, size, body, opacity = 1) {
  const g = new THREE.BufferGeometry();
  const r = rng(n + 3);
  const a = new Float32Array(n * 3), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a.set([r(), r(), r()], i * 3); b[i] = r(); }
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(b, 1));
  const u = { time: { value: 0 }, amount: { value: 0 }, color: { value: C(color) }, px: { value: 1 }, opacity: { value: opacity } };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute float seed; uniform float time, amount, px; varying float a; ${NOISE}
      void main(){ vec3 r = position, p; float s = 1.; a = 1.; ${body}
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        a *= step(seed, amount); gl_PointSize = a > 0. ? min(140., s * ${size.toFixed(3)} * px / -mv.z) : 0.; }`,
    fragmentShader: `uniform vec3 color; uniform float opacity; varying float a;
      void main(){ float d = length(gl_PointCoord - .5) * 2.; float k = 1. - smoothstep(0., 1., d); if (k <= 0.) discard;
        gl_FragColor = vec4(color, k * k * a * opacity);
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false;
  return { mesh: m, u };
}

/* ===================================================================== */
export async function createWorld(canvas, { progress = () => {}, context } = {}) {
  const small = Math.min(innerWidth, innerHeight) < 700 || matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, context: context ?? undefined, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#fff', 7, 30);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.08, 120);

  const load = new THREE.TextureLoader();
  const tex = async (src) => {
    const t = await load.loadAsync(src);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  const tile = async (src, srgb) => {
    const t = await load.loadAsync(src);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(86, 86);
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // Everything the opening shows is requested at once, so nothing waits in line.
  const params = new URLSearchParams(location.search);
  const detailed = !params.has('old');
  const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(at('draco/')).setWorkerLimit(2));
  const quiet = (p) => { p.catch(() => {}); return p; }; // failures are reported where the file is used
  const fetchModel = (file) => quiet(loader.loadAsync(at(`models/${file}`)));
  const opening = detailed && { hdr: quiet(new HDRLoader().loadAsync(at('env/light.hdr'))), rock: fetchModel('rock.glb'), wheat: fetchModel('wheat.glb') };
  const soils = quiet(Promise.all([tile(at('img/soil-color.webp'), true), tile(at('img/soil-normal.webp'))]));
  const [front, side] = await Promise.all([tex(at('img/pack-front.webp')), tex(at('img/pack-side.webp'))]);

  /* light */
  const hemi = new THREE.HemisphereLight('#fff', '#8a6a86', 1.5);
  const key = new THREE.DirectionalLight('#fff', 2);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 18 });
  key.shadow.radius = 5;
  key.shadow.normalBias = 0.03;
  const fill = new THREE.DirectionalLight('#fff4e6', 0.9);
  const rim = new THREE.DirectionalLight('#fff', 1);
  const coal = new THREE.PointLight('#ff7a30', 0, 6, 1.6);
  coal.position.set(0, 0.62, FIRE);
  scene.add(hemi, key, key.target, fill, fill.target, rim, rim.target, coal);

  /* sky, land, field */
  const sky = makeSky();
  const field = small ? makeField(600, 11, 2) : makeField(740, 10, 3);
  const [soil, soilN] = await soils;
  const earth = new THREE.MeshLambertMaterial({ map: soil, normalMap: soilN, normalScale: new THREE.Vector2(1.5, 1.5) });
  earth.onBeforeCompile = (sh) => {
    // large soft patches hide the repeat of the scan
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vW;${NOISE}`)
      .replace('#include <map_fragment>', `
        vec4 s1 = texture2D(map, vMapUv), s2 = texture2D(map, vMapUv.yx * .37 + .31);
        vec3 dirt = mix(s1.rgb, s2.rgb, smoothstep(.35, .65, vn(vW * .55)) * .6) * 2.7;
        dirt = mix(vec3(dot(dirt, vec3(.33))), dirt, .5);
        diffuseColor.rgb *= dirt * mix(.72, 1.22, fbm(vW * .32));`);
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), earth);
  ground.receiveShadow = true;
  ground.position.z = -30;
  scene.add(sky.mesh, ground, field.mesh);

  /* the cast */
  const speckle = grit(512, 205, 170, 7000);
  speckle.repeat.set(4, 2);
  const seg = small ? 72 : 128;

  const bag = pack(front, side);
  const rock = mound(speckle, 0.92);
  scene.add(bag, rock);

  const ears = new THREE.Group();
  const earMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, sheen: 0.7, sheenColor: C('#f2c4ff'), sheenRoughness: 0.4, side: THREE.DoubleSide });
  earMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 husk; varying vec2 vHusk;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHusk = husk;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vHusk;').replace('#include <color_fragment>', `#include <color_fragment>\n${HUSK_GLSL}`);
  };
  const earGeo = [stalk(2, 3), stalk(2, 11)];
  [[0, 0, 1.55, 0.3, -0.06], [-0.52, -0.75, 1.42, 1.9, 0.09], [0.56, -0.55, 1.36, 4, -0.13], [0.2, -1.3, 1.5, 2.7, 0.05]].forEach(([x, z, s, ry, rz], i) => {
    const m = new THREE.Mesh(earGeo[i % 2], earMat);
    m.position.set(EAR[0] + x, 0, EAR[1] + z);
    m.scale.setScalar(s);
    m.rotation.set(0, ry, rz);
    m.userData.rz = rz;
    ears.add(m);
  });
  scene.add(ears);

  const skin = grit(256, 215, 90, 5000);
  skin.repeat.set(3, 2);
  const grainMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.5, bumpMap: skin, bumpScale: 0.7, map: skin, sheen: 1, sheenColor: C('#ffd9a0'), sheenRoughness: 0.45, clearcoat: 0.15, clearcoatRoughness: 0.55 });
  const hero = new THREE.Mesh(tintGrain(grainGeometry(128, 96)), grainMat);
  scene.add(hero);
  const N = small ? 44 : 80;
  const drift = new THREE.InstancedMesh(tintGrain(grainGeometry(20, 16)), grainMat, N);
  drift.frustumCulled = false;
  drift.castShadow = false;
  const dr = rng(41);
  const seeds = Array.from({ length: N }, (_, i) => {
    const a = dr() * 6.283, rad = 1.5 + dr() * 5;
    return { x: Math.cos(a) * rad, y: Math.sin(a) * rad * 0.8, z: -5.5 + dr() * 7.2, s: 0.07 + dr() ** 2 * 0.17, a: dr() * 6, b: dr() * 6, d: i / N };
  });
  scene.add(drift);

  const chakki = mill(speckle, seg);
  chakki.group.position.set(0, 0.3, MILL);
  scene.add(chakki.group);
  const chulha = hearth(speckle, seg);
  chulha.group.position.z = FIRE;
  scene.add(chulha.group);

  // Sculpted, baked models (tools/build_*.py) replace the simple stand-ins as they arrive. The loading screen waits only
  // for what the opening shows (light, rock, wheat); the chakki and the stove follow once the story is open, see later().
  let arrived = 0, env = null;
  const nextFrame = () => new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 60); });
  const report = (done) => done.forEach((d) => d.status === 'rejected' && console.warn('A detailed model is missing, keeping the simple one.', d.reason));
  const model = async (file, shine, dress = () => {}) => {
    const { scene: g } = await file;
    dress(g);
    const skins = new Set();
    g.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.material.envMap = env;
      o.material.envMapIntensity = shine;
      for (const t of [o.material.map, o.material.normalMap]) if (t) { t.anisotropy = small ? 4 : 8; skins.add(t); }
    });
    // hand textures to the graphics card one per frame, and build shaders in the background
    for (const t of skins) { await nextFrame(); renderer.initTexture(t); }
    await renderer.compileAsync(g, camera, scene).catch(() => {});
    return g;
  };
  /** Builds the shaders of what the opening shows, in parallel. Later chapters are set aside so they don't hold it up. */
  function buildOpening() {
    const offstage = [ears, hero, drift, chakki.group, chulha.group, flour.mesh, steam.mesh];
    scene.remove(...offstage);
    const built = renderer.compileAsync(scene, camera).catch(() => {});
    scene.add(...offstage);
    return built;
  }
  async function upgrade() {
    env = await opening.hdr.then((sheet) => sunlight(renderer, sheet)).catch((e) => { console.warn('No sunset light.', e); return null; });
    for (const m of new Set([...bag.material, grainMat, earMat])) { m.envMap = env; m.envMapIntensity = m === grainMat ? 0.4 : 0.24; m.needsUpdate = true; }
    buildOpening(); // starts while the models are still on their way
    report(await Promise.allSettled([
      model(opening.rock, 0.5).then((g) => {
        rock.geometry = new THREE.BufferGeometry();
        rock.material.visible = false;
        rock.add(g);
        progress((++arrived / 2) * 0.6);
      }),
      model(opening.wheat, 0.45, (g) => {
        g.traverse((o) => {
          if (!o.isMesh) return;
          o.material.side = THREE.DoubleSide;
          if (o.material.name === 'husk_web') o.material.color.set('#c493cf');
          if (o.material.name === 'straw_web') {
            o.material.color.set('#e2cfae');
            o.material.onBeforeCompile = (sh) => {
              sh.uniforms.pixel = field.u.pixel;
              sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float pixel;').replace('#include <begin_vertex>', `#include <begin_vertex>
                if (position.y > 1.0) { // bristles only: keep them at least a pixel wide so they stay unbroken lines
                  float far_ = distance(cameraPosition, (modelMatrix * vec4(position, 1.)).xyz);
                  transformed += normal * max(0., .8 * pixel * far_ - .0014) / length(modelMatrix[1].xyz);
                }`);
            };
          }
        });
      }).then((g) => {
        const kinds = [g.getObjectByName('ear_a'), g.getObjectByName('ear_b')];
        earMat.visible = grainMat.visible = false;
        const [near, mid, far, dot] = ['field_near', 'field_mid', 'field_far', 'field_dot'].map((n) => g.getObjectByName(n));
        field.plant({ near: near.geometry, mid: mid.geometry, far: far.geometry, dot: dot.geometry, map: near.material.map, normalMap: near.material.normalMap });
        ears.children.forEach((m, k) => { m.geometry = new THREE.BufferGeometry(); m.add(kinds[k % 2].clone()); });
        const big = g.getObjectByName('grain'), little = g.getObjectByName('grain_small');
        hero.geometry = new THREE.BufferGeometry();
        hero.add(big);
        big.position.set(0, 0, 0);
        drift.geometry = little.geometry;
        drift.material = little.material;
        progress((++arrived / 2) * 0.6);
      }),
    ]));
  }
  const upgraded = detailed ? upgrade().catch((e) => console.warn('Detailed models unavailable, keeping the simple ones.', e)) : Promise.resolve();
  async function millAndStove() {
    await upgraded;
    report(await Promise.allSettled([
      model(fetchModel('chakki.glb'), 0.55).then((g) => {
        chakki.group.clear();
        chakki.group.add(g);
        chakki.upper = g.getObjectByName('upper');
        chakki.real = true;
      }),
      model(fetchModel('hearth.glb'), 0.5).then(async (g) => {
        const [skinC, skinN] = await Promise.all([tex(at('img/roti-color.webp')), load.loadAsync(at('img/roti-normal.webp'))]);
        const coals = g.getObjectByName('coals');
        coals.material = new THREE.MeshBasicMaterial({ map: coals.material.map });
        coals.castShadow = false;
        const dough = new THREE.MeshStandardMaterial({ color: '#dccfc6', map: skinC, normalMap: skinN, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.88, envMap: env, envMapIntensity: 0.5 });
        // prepare the new surfaces before they go on stage
        for (const t of [skinC, skinN]) { await nextFrame(); renderer.initTexture(t); }
        const trial = chulha.roti.clone();
        trial.material = dough;
        await renderer.compileAsync(new THREE.Group().add(trial, new THREE.Mesh(coals.geometry, coals.material)), camera, scene).catch(() => {});
        chulha.group.children.slice().forEach((o) => o !== chulha.roti && chulha.group.remove(o));
        chulha.group.add(g);
        chulha.embers = coals;
        chulha.real = true;
        chulha.roti.material = dough;
        chulha.roti.position.y = 0.81;
      }),
    ]));
  }

  const flour = makeMotes(small ? 1100 : 2600, '#fffaf0', 0.026, `
    float t = fract(r.x + time * .16); float an = r.y * 6.283; float rad = 1.08 + t * .62 + r.z * .12;
    p = vec3(cos(an) * rad, .62 - t * t * .75 + sin(t * 9. + r.z * 6.) * .03 + r.z * r.z * .25 * t, sin(an) * rad); s = .5 + r.z * 1.6; a = (1. - t) * .8;`);
  flour.mesh.position.set(0, 0.3, MILL);
  const steam = makeMotes(small ? 26 : 46, '#fff1e4', 0.85, `
    float t = fract(r.x + time * .09); p = vec3((r.y - .5) * 1.1 + sin(t * 5. + r.z * 6.) * .22 * t, .95 + t * 2.1, (r.z - .5) * .9); s = .4 + t * 1.3; a = sin(t * 3.1416) * .16;`);
  steam.mesh.position.z = FIRE;
  const dust = makeMotes(small ? 90 : 220, '#ffe0a3', 0.05, `
    p = (fract(r + vec3(time * .006, sin(time * .1 + seed * 6.) * .02, 0.)) - .5) * vec3(13., 4., 13.); p.y += .4; s = .5 + seed; a = .35 + .6 * max(0., sin(time * .8 + seed * 40.));`);
  scene.add(flour.mesh, steam.mesh, dust.mesh);

  /* sizing, with resolution that adapts to the device */
  let W = 1, H = 1, portrait = 0;
  let dpr = Math.min(devicePixelRatio, small ? 1.6 : 1.75);
  const resize = () => {
    W = canvas.clientWidth; H = canvas.clientHeight;
    portrait = 1 - smoothstep(W / H, 0.8, 1.25);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    field.u.pixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (H * dpr);
    for (const m of [flour, steam, dust]) m.u.px.value = H * dpr * 1.5;
  };
  resize();
  new ResizeObserver(resize).observe(canvas);

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; }, { passive: true });

  const finish = params.has('old') || params.has('plain') ? null : makeFinish(renderer);
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), off = new THREE.Vector3();
  const mix = { top: C('#000'), mid: C('#000'), low: C('#000'), hill: C('#000'), ground: C('#000'), sun: C('#000'), amb: C('#000') };
  const o3 = new THREE.Object3D();
  let last = 0, slow = 0, frames = 0, warming = true;

  function render(s, time, still) {
    const dt = Math.min(0.1, time - last);
    last = time;
    // The resolution is chosen before the story opens; this only steps in if a device later overheats or gets busy.
    if (!warming && ++frames > 60 && dt < 0.1) {
      slow = dt > 0.026 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 90 && dpr > 1) { dpr = Math.max(1, dpr * 0.85); slow = 0; resize(); }
    }
    const T = still ? 0 : time;

    /* where are we? hold on the subject, then travel */
    const i = Math.min(SHOTS.length - 1, Math.floor(s));
    const f = i === SHOTS.length - 1 ? 0 : s - i;
    const A = SHOTS[i], B = SHOTS[Math.min(i + 1, SHOTS.length - 1)];
    const e = still ? (f > 0.6 ? 1 : 0) : smoothstep(f, 0.36, 0.99);
    const S = i + e;

    const q = 1 - e;
    if (A.via) pos.set(0, 0, 0).addScaledVector(A.p, q * q).addScaledVector(A.via, 2 * q * e).addScaledVector(B.p, e * e);
    else pos.copy(A.p);
    tgt.lerpVectors(A.t, B.t, e);
    const back = lerp(1, lerp(A.back, B.back, e), portrait);
    off.subVectors(pos, tgt).multiplyScalar(back);
    if (!still) {
      off.multiplyScalar(1 - 0.09 * smoothstep(f, 0, 0.36) * (1 - e)); // slow push-in while the words hold
      mouse.sx += (mouse.x - mouse.sx) * 0.05;
      mouse.sy += (mouse.y - mouse.sy) * 0.05;
      off.x += mouse.sx * 0.5;
      off.y += -mouse.sy * 0.25;
    }
    camera.position.addVectors(tgt, off);
    camera.position.y = Math.max(0.7, camera.position.y);
    camera.lookAt(tgt);
    const sx = lerp(lerp(A.wide, B.wide, e), 0, portrait) * (1 - 0.65 * Math.sin(Math.PI * e)), sy = lerp(0, lerp(A.tall, B.tall, e), portrait);
    camera.setViewOffset(W, H, (-sx * W) / 2, (sy * H) / 2, W, H);

    /* light and weather */
    for (const k in mix) mix[k].lerpColors(A[k], B[k], e);
    const n = (k) => lerp(A[k], B[k], e);
    for (const k of ['top', 'mid', 'low', 'hill', 'sun']) sky.u[k].value.copy(mix[k]);
    sky.u.stars.value = n('stars'); sky.u.sunY.value = n('sunY'); sky.u.time.value = T;
    sky.mesh.position.copy(camera.position);
    scene.fog.color.copy(mix.low).lerp(mix.hill, 0.84);
    ground.material.color.copy(mix.ground);
    hemi.color.copy(mix.amb); hemi.intensity = n('ambI');
    key.color.copy(mix.sun); key.intensity = n('sunI');
    key.position.lerpVectors(A.key, B.key, e).add(tgt); key.target.position.copy(tgt);
    fill.intensity = n('fill'); fill.position.copy(camera.position); fill.target.position.copy(tgt);
    rim.color.copy(mix.low); rim.intensity = 1.6;
    rim.position.set(tgt.x - 4, tgt.y + 2.5, tgt.z - 7); rim.target.position.copy(tgt);

    field.u.time.value = T;
    field.u.center.value.set(camera.position.x, camera.position.z - field.u.size.value * 0.36);
    field.u.eye.value.set(camera.position.x, camera.position.z);
    field.u.look.value.set(tgt.x, tgt.z);
    field.u.glow.value.copy(mix.low);
    field.mesh.visible = camera.position.y < 9.5;
    if (field.mesh.visible) field.place(camera);

    /* 0 and 5: the pack */
    const home = S > 2.5;
    const rise = home ? -2.4 * (1 - smoothstep(S, 4.12, 4.55)) : 0; // stays below the field until the camera turns to it
    bag.position.set(0, 0.62 + rise, home ? HOME : 0);
    rock.position.set(0, 0.12 + rise, home ? HOME : 0);
    bag.visible = rock.visible = S < 1 || S > 4;
    bag.rotation.y = -0.36 + mouse.sx * 0.7 + (home ? smoothstep(S, 4.3, 5) * 6.283 : S * 1.2) + Math.sin(T * 0.4) * 0.03;

    /* 1: ears in the breeze */
    ears.visible = S > 0.1 && S < 2;
    ears.children.forEach((m, k) => { m.rotation.z = m.userData.rz + Math.sin(T * 0.9 + k * 1.7) * 0.022; m.rotation.x = Math.sin(T * 0.7 + k) * 0.015; });

    /* 2: one grain, then a stream of them into the mill */
    const pour = smoothstep(S, 2.12, 3);
    hero.visible = drift.visible = S > 1.15 && S < 3.6;
    if (hero.visible) {
      const grow = smoothstep(S, 1.2, 1.8);
      hero.position.copy(tgt); // the camera follows this one grain, from the ear to the mill
      // ...then it lines up above the eye of the stone and drops straight through
      const over = smoothstep(S, 2.4, 2.78), drop = smoothstep(S, 2.8, 2.95) ** 2;
      hero.position.x = lerp(tgt.x, 0, over);
      hero.position.z = lerp(tgt.z, MILL, over);
      hero.position.y = lerp(Math.max(2.3, tgt.y), 0.72, drop);
      hero.visible = drop < 1;
      hero.scale.setScalar(lerp(0.06, 0.98, grow) * lerp(1, 0.085, smoothstep(S, 2.25, 2.82)) + 1e-4);
      hero.rotation.set(0.12 + pour * 7, Math.sin(T * 0.35) * 0.3 - 0.5 + (S - 2) * 1.4, -0.42 + pour * 4);
      seeds.forEach((g, k) => {
        const inMill = smoothstep(pour, g.d * 0.3, 0.55 + g.d * 0.4);
        const loop = (g.b * 1.618 + T * 0.55) % 1; // an endless trickle once the mill is running
        const bx = GRAIN.x + g.x, by = GRAIN.y + g.y + Math.sin(T * 0.5 + g.a) * 0.12, bz = GRAIN.z + g.z;
        o3.position.set(lerp(bx, Math.sin(g.a * 5) * 0.08, inMill), lerp(by, 4.6 - loop * loop * 3.85, inMill), lerp(bz, MILL + Math.cos(g.b * 5) * 0.08, inMill));
        // until a grain is over the hole it stays above the stone, so none pass through it
        const away = Math.hypot(o3.position.x, o3.position.z - MILL);
        o3.position.y = Math.max(o3.position.y, Math.min(1.75, 0.75 + Math.max(0, away - 0.11) * 8));
        o3.rotation.set(g.a + T * 0.3 + pour * 9, g.b + T * 0.2, g.a);
        o3.scale.setScalar(grow * lerp(g.s, 0.055, inMill) + 1e-4);
        o3.updateMatrix();
        drift.setMatrixAt(k, o3.matrix);
      });
      drift.instanceMatrix.needsUpdate = true;
    }

    /* 3: your scroll turns the stone */
    chakki.group.visible = S > 1.9 && S < 4.4;
    chakki.upper.rotation.y = -(s - 2.6) * 9 - T * 0.25;
    flour.u.time.value = T; flour.u.amount.value = smoothstep(S, 2.6, 3) * (1 - smoothstep(S, 3.7, 4));
    flour.mesh.visible = flour.u.amount.value > 0;

    /* 4: the roti puffs */
    const at = still ? S : s;
    const puff = smoothstep(at, 4.1, 4.44);
    chulha.group.visible = S > 3 && S < 5;
    chulha.roti.morphTargetInfluences[0] = puff * (1 + Math.sin(T * 2.2) * 0.02);
    const fl = 1 + Math.sin(T * 9) * 0.06 + Math.sin(T * 5.3) * 0.08;
    coal.intensity = smoothstep(S, 3.2, 4) * (1 - smoothstep(S, 4.5, 5)) * 16 * fl;
    chulha.embers.material.color.set(chulha.real ? '#ffd9b0' : '#ff7a2b').multiplyScalar((chulha.real ? 1.9 : 0.85) * fl);
    steam.u.time.value = T; steam.u.amount.value = puff * (1 - smoothstep(S, 4.4, 4.9));
    steam.mesh.visible = steam.u.amount.value > 0;

    dust.u.time.value = T; dust.u.amount.value = clamp(n('stars') * 0.8 + 0.2, 0, 1);
    dust.mesh.position.set(tgt.x, S > 1.4 && S < 2.6 ? -20 : 0, tgt.z);

    renderer.render(scene, camera);
    if (finish) finish(0.34 + 0.12 * smoothstep(S, 3.3, 4) * (1 - smoothstep(S, 4.4, 5)), clamp(1.25 - (mix.mid.r + mix.mid.g + mix.mid.b) / 1.5, 0, 1));
  }

  if (new URLSearchParams(location.search).has('stats')) window.__world = { renderer, chakki, bag, rock, field, sky, ground, dust, key, get dpr() { return dpr; } };
  const mark = (n) => performance.mark('world:' + n);
  /* Behind the loading screen: only what the opening shows. Draw it, time it, and pick a resolution this device can hold. */
  mark('built');
  await Promise.race([upgraded, new Promise((r) => setTimeout(r, 5000))]);
  mark('models');
  const gl = renderer.getContext(), px = new Uint8Array(4);
  const visit = (s, wait = true) => { render(s, 0, false); if (wait) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  await Promise.race([buildOpening(), new Promise((r) => setTimeout(r, 4000))]);
  mark('shaders');
  progress(0.75);
  for (const [k, s] of [0, 0.7].entries()) { visit(s); progress(0.8 + k * 0.1); await nextFrame(); }
  const timed = (s) => {
    let best = Infinity; // the quickest of a few, so a passing hiccup doesn't cost sharpness
    visit(s);
    for (let k = 0; k < 3; k++) {
      const t = performance.now();
      visit(s);
      best = Math.min(best, performance.now() - t);
    }
    return best;
  };
  const budget = 12.5;
  const sharpness = (ms) => { dpr = Math.max(1, dpr * Math.max(0.7, Math.sqrt(budget / ms))); resize(); };
  const first = timed(0.6);
  let ms = first;
  for (let k = 0; k < 2 && ms > budget && dpr > 1; k++) { sharpness(ms); visit(0); await nextFrame(); ms = timed(0.6); }
  if (ms > budget) field.thin(Math.max(0.5, budget / ms));
  mark('timed');
  warming = false;
  last = 0;
  render(0, 0, true);

  /* Once the story is open: bring in the rest and rehearse every later chapter, one small step at a time, in moments
     when the page is still. Each step is drawn and then painted over in the same frame, so it is never seen. */
  const jobs = [];
  let was = -1, rest = 0;
  const step = (job, still = 10) => new Promise((done) => jobs.push({ still, run() { job(); done(); } })); // still = frames without scrolling first
  const rehearse = (stops) => Promise.all(stops.map((s) => step(() => visit(s, false))));
  async function later() {
    const cast = detailed ? millAndStove() : null; // starts downloading straight away
    // shaders build in the background even while someone is scrolling
    const build = () => renderer.compileAsync(scene, camera).catch(() => {});
    await build();
    await rehearse([1.1, 1.6, 2.1]);
    await cast;
    await build();
    await rehearse([2.7, 3.05, 3.6, 4.1, 4.45, 4.8, 5]);
    // the busiest later scenes may need a slightly softer picture than the opening did
    let most = 0;
    for (const s of [1.1, 3.1, 4.8]) await step(() => { most = Math.max(most, timed(s)); }, 50);
    if (most > budget && dpr > 1) await step(() => sharpness(most), 50);
    mark('all');
    if (params.has('stats')) Object.assign(window.__world, { first, ms: most, ready: true });
  }
  return {
    later,
    render(s, time, still) {
      rest = Math.abs(s - was) < 0.001 ? rest + 1 : 0;
      was = s;
      if (jobs.length && rest > jobs[0].still) {
        rest = 0;
        warming = true;
        const t = last;
        jobs.shift().run();
        last = t;
        warming = false;
      }
      render(s, time, still);
    },
  };
}
