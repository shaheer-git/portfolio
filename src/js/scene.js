/* Background scene, loaded lazily by main.js.
   - Slow-motion grey smoke on every section: domain-warped fbm noise, drawn at
     reduced resolution into a render target and used as the scene background.
   - White particles over it: hidden in the Hero (smoke only) → a rippling wave
     field at About → the wave sinks low and dims through Work, Experience and
     Stack → it opens into a starfield at Contact. state.m (0–5) drives this. */
import {
  WebGLRenderer, WebGLRenderTarget, Scene, Camera, PerspectiveCamera, FogExp2, Group,
  Mesh, PlaneGeometry, Points, BufferGeometry, BufferAttribute,
  ShaderMaterial, PointsMaterial, AdditiveBlending, Vector2,
} from 'three';

const SMOKE_FRAG = `
uniform float uTime; uniform float uAspect; uniform float uScroll; uniform vec2 uMouse; uniform float uAmt;
varying vec2 vUv;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
  return v;
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.4;
  float t = uTime * 0.045;
  p.y -= uScroll * 2.2; p += uMouse * 0.06;
  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - t * 0.7));
  vec2 r = vec2(fbm(p + 3.2 * q + vec2(1.7, 9.2) + t * 0.6), fbm(p + 3.2 * q + vec2(8.3, 2.8) - t * 0.4));
  float f = fbm(p + 2.6 * r + vec2(0.0, -t * 1.5));
  float s = smoothstep(0.42, 0.95, f * 0.75 + 0.45 * length(q) * f + 0.18 * r.x);
  float edge = smoothstep(0.15, 0.95, length((vUv - vec2(0.5, 0.55)) * vec2(1.0, 1.25)));
  float v = s * (0.55 + 0.45 * edge) * uAmt * 0.42;
  gl_FragColor = vec4(vec3(0.0235 + v), 1.0);
}`;

const PARTICLE_VERT = `
attribute float aScale; uniform float uSize; varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = max(-mv.z, 0.5);
  gl_PointSize = uSize * aScale / d;
  vA = clamp(1.35 - d / 24.0, 0.12, 1.0);
}`;

const PARTICLE_FRAG = `
uniform float uAlpha; varying float vA;
void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  if (d > 0.5) discard;
  gl_FragColor = vec4(1.0, 1.0, 1.0, smoothstep(0.5, 0.05, d) * vA * 0.8 * uAlpha);
}`;

export function initScene({ canvas, state, motion = true, smoke = 0.6 }) {
  // Phones and small tablets get fewer particles, a lower pixel ratio and a cheaper smoke buffer.
  const small = window.innerWidth < 900 || (navigator.hardwareConcurrency || 8) <= 4;

  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {
    return null; // No WebGL: the page keeps its plain black background.
  }
  let pr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75);
  renderer.setPixelRatio(pr);
  renderer.setClearColor(0x060606, 1);

  const scene = new Scene();
  scene.fog = new FogExp2(0x060606, 0.04);
  const cam = new PerspectiveCamera(40, 1, 0.1, 120);
  cam.position.set(0, 0, 10);

  /* ---- Smoke ---- */
  let smokeScale = small ? 0.35 : 0.5;
  const smokeMat = new ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uAspect: { value: 1 }, uScroll: { value: 0 }, uMouse: { value: new Vector2() }, uAmt: { value: smoke } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: SMOKE_FRAG,
  });
  const smokeQuad = new Mesh(new PlaneGeometry(2, 2), smokeMat);
  smokeQuad.frustumCulled = false;
  const smokeScene = new Scene();
  smokeScene.add(smokeQuad);
  const smokeCam = new Camera();
  const rt = new WebGLRenderTarget(2, 2, { depthBuffer: false });
  scene.background = rt.texture;

  /* ---- Particles ---- */
  const COLS = small ? 60 : 100, ROWS = small ? 50 : 60, N = COLS * ROWS;
  const TAU = Math.PI * 2, R = Math.random;
  const WAVE = new Float32Array(N * 3), STAR = new Float32Array(N * 3);
  const delay = new Float32Array(N), scl = new Float32Array(N), ph = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    delay[i] = R(); scl[i] = 0.5 + R() * 0.9; ph[i] = R() * TAU;
    const k = i * 3;
    WAVE[k] = ((i % COLS) / (COLS - 1) - 0.5) * 20;
    WAVE[k + 1] = 0;
    WAVE[k + 2] = (Math.floor(i / COLS) / (ROWS - 1) - 0.5) * 11;
    const r = 4 + Math.pow(R(), 0.7) * 12, t = R() * TAU, p = Math.acos(2 * R() - 1);
    STAR[k] = r * Math.sin(p) * Math.cos(t);
    STAR[k + 1] = r * Math.sin(p) * Math.sin(t) * 0.6;
    STAR[k + 2] = r * Math.cos(p);
  }
  const pos = new Float32Array(N * 3);
  pos.set(STAR);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aScale', new BufferAttribute(scl, 1));
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uSize: { value: 36 * pr }, uAlpha: { value: 0 } },
    vertexShader: PARTICLE_VERT,
    fragmentShader: PARTICLE_FRAG,
  });
  const pts = new Points(geo, mat);
  pts.frustumCulled = false;
  pts.visible = false;
  const group = new Group();
  group.add(pts);
  scene.add(group);

  /* ---- Faint background stars ---- */
  const M = small ? 800 : 1400, sp0 = new Float32Array(M * 3);
  for (let i = 0; i < M; i++) {
    const r = 8 + Math.pow(R(), 0.6) * 24, t = R() * TAU, p = Math.acos(2 * R() - 1);
    sp0[i * 3] = r * Math.sin(p) * Math.cos(t);
    sp0[i * 3 + 1] = r * Math.sin(p) * Math.sin(t) * 0.55;
    sp0[i * 3 + 2] = r * Math.cos(p) - 8;
  }
  const sg = new BufferGeometry();
  sg.setAttribute('position', new BufferAttribute(sp0, 3));
  const stars = new Points(sg, new PointsMaterial({ color: 0xffffff, size: 0.03, transparent: true, opacity: 0.4, depthWrite: false }));
  scene.add(stars);

  /* One entry per section (Hero, About, Work, Experience, Stack, Contact):
     the formation, then [y, tilt X, opacity]. */
  const F = [STAR, WAVE, WAVE, WAVE, WAVE, STAR];
  const P = [[0, 0, 0], [-1.7, 0.5, 1], [-3, 0.72, 0.42], [-3, 0.72, 0.42], [-3, 0.72, 0.42], [0, 0, 0.9]];

  /* ---- Size: the canvas is 100lvh in CSS, so the phone URL bar does not resize it ---- */
  let cw = 0, ch = 0;
  const size = (force) => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (!force && w === cw && h === ch) return false;
    cw = w; ch = h;
    renderer.setSize(w, h, false);
    rt.setSize(Math.max(2, Math.round(w * smokeScale)), Math.max(2, Math.round(h * smokeScale)));
    smokeMat.uniforms.uAspect.value = w / h;
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    return true;
  };
  size();

  /* ---- Frame ---- */
  let sp = 0, sm = 0, mx = 0, my = 0;
  const t0 = performance.now();
  const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const mix = (a, b, f) => a + (b - a) * f;

  const frame = (now) => {
    const t = motion ? (now - t0) / 1000 : 0;
    sp += (state.p - sp) * 0.07;
    sm += ((state.m || 0) - sm) * 0.08;
    mx += (state.mx - mx) * 0.05;
    my += (state.my - my) * 0.05;

    const su = smokeMat.uniforms;
    su.uTime.value = t; su.uScroll.value = sp; su.uMouse.value.set(mx, -my);
    renderer.setRenderTarget(rt);
    renderer.render(smokeScene, smokeCam);
    renderer.setRenderTarget(null);

    const a = Math.min(5, Math.floor(sm)), b = Math.min(5, a + 1), f = sm - a, g = ease(f);
    const alpha = mix(P[a][2], P[b][2], g);
    pts.visible = alpha > 0.005;
    if (pts.visible) {
      const A = F[a], B = F[b], same = A === B, wA = A === WAVE, wB = B === WAVE;
      for (let i = 0; i < N; i++) {
        const k = i * 3, fi = same ? 0 : ease(f * 1.5 - delay[i] * 0.5);
        const x = A[k] + (B[k] - A[k]) * fi, z = A[k + 2] + (B[k + 2] - A[k + 2]) * fi;
        let y = A[k + 1] + (B[k + 1] - A[k + 1]) * fi;
        const ww = wA ? (wB ? 1 : 1 - fi) : (wB ? fi : 0);
        if (ww > 0) y += (Math.sin(x * 0.55 + t * 1.3) * 0.5 + Math.cos(z * 0.8 + t * 0.9) * 0.35) * ww;
        const bl = same ? 1 : 1 + Math.sin(fi * Math.PI) * 0.35, jt = Math.sin(t * 1.6 + ph[i]) * 0.035;
        pos[k] = x * bl + jt; pos[k + 1] = y * bl + jt; pos[k + 2] = z * bl;
      }
      geo.attributes.position.needsUpdate = true;
      mat.uniforms.uAlpha.value = alpha;
    }

    const narrow = cam.aspect < 1;
    group.position.y = mix(P[a][0], P[b][0], g) + (narrow ? 0.6 : 0) + Math.sin(t * 0.8) * 0.06;
    group.rotation.x = mix(P[a][1], P[b][1], g) + my * 0.15;
    group.rotation.y = t * 0.04 + sp * 3 + mx * 0.25;
    group.scale.setScalar(narrow ? 0.7 : 1);
    stars.rotation.y = t * 0.012 + sp * 0.8;
    stars.rotation.x = sp * 0.25;
    cam.position.set(mx * 0.5, -my * 0.35, 10 - Math.sin(sp * Math.PI) * 1.4);
    cam.lookAt(0, 0, 0);
    renderer.render(scene, cam);
  };

  /* Adaptive quality: if a device can't hold ~40 fps, render fewer pixels (at most twice).
     Windows containing a long gap (tab switch, throttled background page) are ignored. */
  let level = 0, last = 0, acc = 0, count = 0, gap = false;
  const watchFrames = (now) => {
    if (level >= 2) return;
    const dt = now - last;
    last = now;
    if (dt > 250) { gap = true; return; }
    acc += dt; count++;
    if (count < 60) return;
    const slow = !gap && acc / count > 24;
    acc = 0; count = 0; gap = false;
    if (!slow) return;
    level++;
    pr = level === 1 ? Math.min(pr, 1) : 0.75;
    smokeScale = level === 1 ? 0.35 : 0.25;
    renderer.setPixelRatio(pr);
    mat.uniforms.uSize.value = 36 * pr;
    size(true);
  };

  if (motion) {
    window.addEventListener('resize', () => size(), { passive: true });
    const loop = (now) => {
      requestAnimationFrame(loop);
      if (document.hidden) return;
      frame(now);
      watchFrames(now);
    };
    requestAnimationFrame(loop);
  } else {
    // Reduced motion: one still frame, redrawn only when the window size changes.
    frame(performance.now());
    window.addEventListener('resize', () => { if (size()) frame(performance.now()); }, { passive: true });
  }

  requestAnimationFrame(() => canvas.classList.add('is-ready'));
  return renderer;
}
