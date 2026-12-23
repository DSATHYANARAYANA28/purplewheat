import * as THREE from 'three';

/** The finishing pass: a soft glow around bright things, gentle contrast, a warm-to-violet grade and a
    light vignette. It works on the finished frame, so the scene keeps its own antialiasing. */
export function makeFinish(renderer) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const pass = (uniforms, body) => new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 v; ${body}`,
  });
  const rt = () => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const a = rt(), b = rt();
  let frame = null;
  const bright = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 px;
    vec3 g(vec2 o){ vec3 c = texture2D(t, v + o * px).rgb; float l = max(c.r, max(c.g, c.b)); return c * smoothstep(.72, 1., l); }
    void main(){ gl_FragColor = vec4((g(vec2(-2.,-2.)) + g(vec2(2.,-2.)) + g(vec2(-2.,2.)) + g(vec2(2.,2.))) * .25, 1.); }`);
  const blur = pass({ t: { value: null }, d: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 d;
    void main(){ vec3 c = texture2D(t, v).rgb * .2; float s = .2;
      for (int i = 1; i < 7; i++) { float f = float(i), w = .2 * exp(-f * f * .09); c += (texture2D(t, v + d * f * 1.4).rgb + texture2D(t, v - d * f * 1.4).rgb) * w; s += 2. * w; }
      gl_FragColor = vec4(c / s, 1.); }`);
  const grade = pass({ t: { value: null }, glow: { value: a.texture }, amount: { value: 0.3 }, dark: { value: 1 } }, `uniform sampler2D t, glow; uniform float amount, dark;
    void main(){
      vec3 c = texture2D(t, v).rgb, b = texture2D(glow, v).rgb * amount;
      c = 1. - (1. - c) * (1. - b);                                   // screen, so nothing clips
      float l = dot(c, vec3(.3, .59, .11));
      c = mix(c, c * c * (3. - 2. * c), .16 + .1 * dark);             // a little contrast
      c += mix(vec3(.012, -.004, .03) * dark, vec3(.022, .008, -.02), smoothstep(.15, .8, l)) * (1. - l * .5);
      c = mix(vec3(l), c, 1.05);
      vec2 q = v - .5; c *= 1. - dot(q, q) * mix(.1, .42, dark);
      gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255., 1.);  // hides banding
    }`);
  const size = new THREE.Vector2(), draw = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(quad, cam); };
  return (amount, dark) => {
    renderer.getDrawingBufferSize(size);
    if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
      frame?.dispose();
      frame = new THREE.FramebufferTexture(size.x, size.y);
      frame.minFilter = frame.magFilter = THREE.LinearFilter;
      const w = Math.max(1, size.x >> 3), h = Math.max(1, size.y >> 3);
      a.setSize(w, h); b.setSize(w, h);
      bright.uniforms.t.value = grade.uniforms.t.value = frame;
      bright.uniforms.px.value.set(1 / size.x, 1 / size.y);
    }
    renderer.copyFramebufferToTexture(frame);
    draw(bright, a);
    const w = a.width, h = a.height;
    blur.uniforms.t.value = a.texture; blur.uniforms.d.value.set(1 / w, 0); draw(blur, b);
    blur.uniforms.t.value = b.texture; blur.uniforms.d.value.set(0, 1 / h); draw(blur, a);
    grade.uniforms.amount.value = amount; grade.uniforms.dark.value = dark;
    draw(grade, null);
  };
}
