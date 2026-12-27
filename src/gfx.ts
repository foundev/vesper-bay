import * as THREE from 'three';
import { clamp, lerp } from './math';
import { Geo } from './geo';
import { lampGlow, nightMats, signMat } from './world';

export let renderer: THREE.WebGLRenderer;
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(62, 1, 0.35, 2600);
const sun = new THREE.DirectionalLight(0xffffff, 2);
const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
const fog = new THREE.Fog(0xffb49a, 140, 980);
let sky: THREE.Mesh, sea: THREE.Mesh, hills: THREE.Mesh;
const U = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, stars: { value: 0 }, time: { value: 0 }, deep: { value: new THREE.Color() } };

/* Time of day: colours are blended between these keys. The story starts at golden hour. */
interface Key { t: number; top: number; hor: number; sun: number; si: number; sky: number; gnd: number; hi: number; night: number; el: number; sea: number }
const KEYS: Key[] = [
  { t: 0.0, top: 0x4b7fa8, hor: 0xffb692, sun: 0xffc48a, si: 3.1, sky: 0xffd9c9, gnd: 0x9a6f78, hi: 1.55, night: 0, el: 0.52, sea: 0x2f8f97 },
  { t: 0.2, top: 0x5b4b8a, hor: 0xff7f63, sun: 0xff8a55, si: 2.6, sky: 0xf0a9b0, gnd: 0x7a4f6a, hi: 1.35, night: 0.35, el: 0.33, sea: 0x3a6f88 },
  { t: 0.32, top: 0x231f4d, hor: 0xa04a72, sun: 0x9a8fd8, si: 1.0, sky: 0x8f7fc0, gnd: 0x4a3558, hi: 1.25, night: 0.9, el: 0.6, sea: 0x2a3f68 },
  { t: 0.42, top: 0x141a3a, hor: 0x3d3f74, sun: 0x93a8e8, si: 1.05, sky: 0x7080c0, gnd: 0x37304f, hi: 1.2, night: 1, el: 0.8, sea: 0x1b3558 },
  { t: 0.56, top: 0x1a2347, hor: 0x5a4a7d, sun: 0x93a8e8, si: 0.95, sky: 0x7888c0, gnd: 0x3c3454, hi: 1.2, night: 1, el: 0.7, sea: 0x1f3a5e },
  { t: 0.66, top: 0x5f86b5, hor: 0xffc7a8, sun: 0xffd0a0, si: 2.3, sky: 0xffdccf, gnd: 0x87707c, hi: 1.4, night: 0.25, el: 0.4, sea: 0x3f909c },
  { t: 0.8, top: 0x3f8fc4, hor: 0xcfe9ea, sun: 0xfff0d2, si: 3.3, sky: 0xe6f3f7, gnd: 0xa58f86, hi: 1.6, night: 0, el: 0.95, sea: 0x22a0aa },
];
const cA = new THREE.Color(), cB = new THREE.Color();
export const env = { inside: false, t: 0, night: 0 };
const mix = (o: THREE.Color, a: number, b: number, k: number) => o.copy(cA.set(a)).lerp(cB.set(b), k);

export const quality = { ratio: 1, max: 1, shadows: true, auto: true };

export function initGfx(canvas: HTMLCanvasElement) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  quality.max = Math.min(window.devicePixelRatio || 1, 2); quality.ratio = Math.min(quality.max, 1.6);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  scene.fog = fog; scene.add(hemi, sun, sun.target, camera);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
  const s = sun.shadow.camera; s.left = s.bottom = -48; s.right = s.top = 48; s.near = 10; s.far = 320;

  sky = new THREE.Mesh(new THREE.SphereGeometry(2200, 24, 14), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 top,hor,glow,sunDir; uniform float stars;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      void main(){ vec3 n = normalize(d); float y = max(n.y,0.);
        vec3 c = mix(hor, top, pow(smoothstep(0.,.62,y),.7));
        float s = max(dot(n,sunDir),0.); c += glow*(pow(s,14.)*.35 + pow(s,3.)*.10);
        c = mix(c, glow*1.15+.1, smoothstep(.9975,.9982,s));
        float band = smoothstep(.02,.0,abs(fract(n.y*9.+sin(n.x*4.+n.z*3.)*.25)-.5)-.12)*smoothstep(.45,.08,y)*step(.03,y); c = mix(c, hor*1.05, band*.16);
        vec2 g = floor(vec2(atan(n.x,n.z)*190.,n.y*230.)); c += stars*step(.9965,h(g))*smoothstep(.1,.5,y)*.8;
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }` }));
  sky.renderOrder = -2; sky.frustumCulled = false;
  sea = new THREE.Mesh(new THREE.PlaneGeometry(5600, 5600).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: U, vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix*vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }',
    fragmentShader: `varying vec3 w; uniform vec3 deep,hor,glow,sunDir; uniform float time;
      void main(){ vec3 v = normalize(w-cameraPosition); float d = distance(w,cameraPosition);
        float a = sin(w.x*.21+time*1.1)+sin(w.z*.27-time*.9)+sin((w.x+w.z)*.13+time*.7)+sin((w.x-w.z)*.41+time*1.6)*.6;
        vec3 n = normalize(vec3(a*.05,1.,cos(w.z*.3+time)*.05)); float f = pow(1.-max(-v.y,0.),3.);
        vec3 c = mix(deep, hor, clamp(f*.75,0.,.8)); c += step(2.55,a)*.10*smoothstep(260.,20.,d);
        float sp = pow(max(dot(reflect(v,n),sunDir),0.),40.); c += glow*sp*.7;
        c = mix(c, hor, smoothstep(200.,1500.,d)); gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }` }));
  sea.position.set(180, -1.3, -180);
  const hg: number[] = []; const N = 90;                 // Hazy mountains across the bay
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 6.2832, b = ((i + 1) / N) * 6.2832, R = 1900, H = (q: number) => 92 + 80 * Math.sin(q * 5) + 62 * Math.sin(q * 13 + 1) + 28 * Math.sin(q * 31);
    const p = (q: number, y: number) => [180 + Math.sin(q) * R, y, -180 + Math.cos(q) * R];
    const h0 = Math.max(6, H(a)), h1 = Math.max(6, H(b)); hg.push(...p(a, -5), ...p(b, h1), ...p(b, -5), ...p(a, -5), ...p(a, h0), ...p(b, h1));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(hg, 3));
  hills = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false })); hills.frustumCulled = false;
  scene.add(sky, sea, hills); resize();
}

export function resize() {
  const w = window.innerWidth, h = window.innerHeight; renderer.setPixelRatio(quality.ratio); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
export function setShadows(on: boolean) { quality.shadows = on; sun.castShadow = on; }

/** Keeps the frame rate up on slower phones: first drops resolution, then shadows. */
let acc = 0, frames = 0, calm = 0;
export function tuneQuality(rawDt: number) {
  if (!quality.auto || rawDt > 0.25) return;
  acc += rawDt; frames++; if (acc < 1.5) return;
  const fps = frames / acc; acc = 0; frames = 0;
  if (fps < 42) { calm = 0; if (quality.ratio > 0.95) quality.ratio = Math.max(0.9, quality.ratio - 0.25); else if (quality.shadows) setShadows(false); else if (quality.ratio > 0.65) quality.ratio -= 0.15; else return; resize(); }
  else if (fps > 57 && ++calm > 8 && quality.ratio < quality.max) { calm = 0; quality.ratio = Math.min(quality.max, quality.ratio + 0.15); resize(); }
}

const dir = new THREE.Vector3(), street = { sun: new THREE.Color(), sky: new THREE.Color(), ground: new THREE.Color(), si: 1, hi: 1, dir: new THREE.Vector3() };
/** Switches to outdoor light for a view of the street from indoors. Call what it returns to switch back. */
export function lightStreet(eye: THREE.Matrix4, x: number, y: number, z: number) {
  const s = sun.color.clone(), k = hemi.color.clone(), g = hemi.groundColor.clone(), si = sun.intensity, hi = hemi.intensity, p = sun.position.clone(), t = sun.target.position.clone(), o = sky.position.clone();
  sun.color.copy(street.sun); hemi.color.copy(street.sky); hemi.groundColor.copy(street.ground); sun.intensity = street.si; hemi.intensity = street.hi; sun.target.position.set(x, y, z); sun.position.copy(street.dir).multiplyScalar(150).add(sun.target.position); sky.position.setFromMatrixPosition(eye);
  return () => { sun.color.copy(s); hemi.color.copy(k); hemi.groundColor.copy(g); sun.intensity = si; hemi.intensity = hi; sun.position.copy(p); sun.target.position.copy(t); sky.position.copy(o); };
}
export function updateEnv(dt: number, fx: number, fz: number, fy = 0) {
  env.t = (env.t + dt / 540) % 1; U.time.value += dt;
  let i = 0; while (i < KEYS.length - 1 && KEYS[i + 1].t <= env.t) i++;
  const a = KEYS[i], b = KEYS[(i + 1) % KEYS.length], span = (b.t || 1) - a.t, k = clamp((env.t - a.t) / span, 0, 1);
  mix(U.top.value, a.top, b.top, k); mix(U.hor.value, a.hor, b.hor, k); mix(U.deep.value, a.sea, b.sea, k); mix(sun.color, a.sun, b.sun, k); U.glow.value.copy(sun.color);
  mix(hemi.color, a.sky, b.sky, k); mix(hemi.groundColor, a.gnd, b.gnd, k); hemi.intensity = lerp(a.hi, b.hi, k); sun.intensity = lerp(a.si, b.si, k);
  env.night = lerp(a.night, b.night, k); U.stars.value = clamp(env.night * 2 - 1, 0, 1);
  fog.color.copy(U.hor.value); (hills.material as THREE.MeshBasicMaterial).color.copy(U.hor.value).lerp(U.top.value, 0.35);
  const el = lerp(a.el, b.el, k); dir.set(-0.72 * Math.cos(el), Math.sin(el), 0.69 * Math.cos(el)).normalize();
  U.sunDir.value.copy(dir); street.sun.copy(sun.color); street.sky.copy(hemi.color); street.ground.copy(hemi.groundColor); street.si = sun.intensity; street.hi = hemi.intensity; street.dir.copy(dir);
  if (env.inside) { sun.color.set(0xfff0d8); sun.intensity = 1.5; hemi.color.set(0xfff4e2); hemi.groundColor.set(0xc9b39c); hemi.intensity = 2; dir.set(0.32, 0.9, -0.3).normalize(); }
  const cell = 96 / 1024 * 4, x = Math.round(fx / cell) * cell, z = Math.round(fz / cell) * cell;   // snap so shadows don't shimmer
  sun.target.position.set(x, Math.round(fy / 4) * 4, z); sun.position.copy(dir).multiplyScalar(env.inside ? 26 : 150).add(sun.target.position);
  for (const m of nightMats) m.emissiveIntensity = env.night * 0.95; signMat.m.emissiveIntensity = 0.12 + env.night * 0.75;
  lampGlow.visible = env.night > 0.3; (lampGlow.material as THREE.MeshBasicMaterial).opacity = clamp((env.night - 0.3) * 0.8, 0, 0.55);
  sky.position.copy(camera.position);
}

/* ------------------------------------------------------------------ particles, tracers, skid marks */

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s: number; grow: number; g: number; floor: number }
const eul = new THREE.Euler();
const NP = 260, puffs: Puff[] = []; let puffMesh: THREE.InstancedMesh, pi = 0;
const NT = 60; let tracer: THREE.InstancedMesh, ti = 0; const tracerLife = new Float32Array(NT);
const NS = 320; let skid: THREE.InstancedMesh, si = 0;
const NC = 40; let cash: THREE.InstancedMesh;
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), col = new THREE.Color();

export function initFx() {
  puffMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 }), NP);
  tracer = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: 0xfff0b0 }), NT);
  skid = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2a2230, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), NS);
  cash = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.24, 0.34), new THREE.MeshLambertMaterial({ color: 0x59d98b, emissive: 0x1d7a45 }), NC);
  const gg = new Geo(); gg.box(0, -0.06, 0.1, 0.07, 0.13, 0.95, 0x2a2730); gg.box(0, -0.3, -0.24, 0.07, 0.3, 0.16, 0xb5763c); gg.box(0, -0.26, 0.12, 0.06, 0.24, 0.12, 0x2a2730); gg.add(new THREE.TorusGeometry(0.62, 0.04, 5, 22).rotateX(Math.PI / 2), 0xffd35a, 0, -0.55, 0);
  guns = new THREE.InstancedMesh(gg.build(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x4a3a18 }), NG);
  for (const e of [puffMesh, tracer, skid, cash, guns]) { e.frustumCulled = false; for (let i = 0; i < e.count; i++) e.setMatrixAt(i, ZERO); scene.add(e); }
  for (let i = 0; i < NP; i++) { puffs.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s: 0, grow: 0, g: 0, floor: -9 }); puffMesh.setColorAt(i, col.set(0xffffff)); }
}
export function puff(x: number, y: number, z: number, color: number, o: Partial<Puff> = {}) {
  Object.assign(puffs[pi], { x, y, z, vx: 0, vy: 1, vz: 0, max: 0.8, s: 0.2, grow: 0.5, g: 0, floor: y - 1.5 }, o); puffs[pi].life = puffs[pi].max;
  puffMesh.setColorAt(pi, col.set(color)); puffMesh.instanceColor!.needsUpdate = true; pi = (pi + 1) % NP;
}
export function burst(x: number, y: number, z: number, color: number, n: number, speed: number, size = 0.08, life = 0.5) {
  for (let i = 0; i < n; i++) puff(x, y, z, color, { vx: (Math.random() - 0.5) * speed, vy: Math.random() * speed * 0.7, vz: (Math.random() - 0.5) * speed, max: life * (0.6 + Math.random() * 0.6), s: size, grow: -size * 0.8, g: 12 });
}
export function shotLine(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  s.set(bx - ax, by - ay, bz - az); const l = s.length(); q.setFromUnitVectors(p.set(0, 0, 1), s.normalize());
  tracer.setMatrixAt(ti, m.compose(p.set(ax, ay, az), q, s.set(1, 1, l))); tracer.instanceMatrix.needsUpdate = true; tracerLife[ti] = 0.055; ti = (ti + 1) % NT;
}
export function skidMark(x: number, y: number, z: number, h: number, l: number, pitch: number) {
  q.setFromEuler(eul.set(pitch, h, 0, 'YXZ')); skid.setMatrixAt(si, m.compose(p.set(x, y + 0.06, z), q, s.set(1, 1, l))); skid.instanceMatrix.needsUpdate = true; si = (si + 1) % NS;
}
let guns: THREE.InstancedMesh; const NG = 24;
/** Money and guns lying on the ground. */
export function drawCash(all: { x: number; z: number; y: number; gun?: string }[], t: number) {
  const list = all.filter(c => !c.gun), gl = all.filter(c => c.gun); for (let i = 0; i < NG; i++) { const c = gl[i]; if (!c) { guns.setMatrixAt(i, ZERO); continue; } q.setFromEuler(eul.set(-0.35, t * 1.6 + i, 0, 'YXZ')); guns.setMatrixAt(i, m.compose(p.set(c.x, c.y + 0.75 + Math.sin(t * 2.4 + i) * 0.1, c.z), q, s.set(1, 1, 1))); } guns.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < NC; i++) { const c = list[i]; if (!c) { cash.setMatrixAt(i, ZERO); continue; } q.setFromAxisAngle(up, t * 2 + i); cash.setMatrixAt(i, m.compose(p.set(c.x, c.y + 0.4 + Math.sin(t * 3 + i) * 0.1, c.z), q, s.set(1, 1, 1))); }
  cash.instanceMatrix.needsUpdate = true;
}
export function updateFx(dt: number) {
  for (let i = 0; i < NP; i++) {
    const f = puffs[i]; if (f.life <= 0) continue; f.life -= dt;
    if (f.life <= 0) { puffMesh.setMatrixAt(i, ZERO); continue; }
    f.vy -= f.g * dt; f.x += f.vx * dt; f.y = Math.max(f.floor, f.y + f.vy * dt); f.z += f.vz * dt; const age = 1 - f.life / f.max;
    puffMesh.setMatrixAt(i, m.compose(p.set(f.x, f.y, f.z), q.identity(), s.setScalar(Math.max(0.001, (f.s + f.grow * age) * (age > 0.6 ? (1 - age) / 0.4 : 1)))));
  }
  puffMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < NT; i++) if (tracerLife[i] > 0 && (tracerLife[i] -= dt) <= 0) { tracer.setMatrixAt(i, ZERO); tracer.instanceMatrix.needsUpdate = true; }
}

/* ------------------------------------------------------------------ world markers */

export interface Beacon { group: THREE.Group; ring: THREE.Mesh; label: THREE.Sprite }
let beamTex: THREE.CanvasTexture;
export function makeBeacon(color: number, r: number, text: string): Beacon {
  if (!beamTex) { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!, a = g.createLinearGradient(0, 0, 0, 64); a.addColorStop(0, 'rgba(255,255,255,0)'); a.addColorStop(1, 'rgba(255,255,255,.95)'); g.fillStyle = a; g.fillRect(0, 0, 4, 64); beamTex = new THREE.CanvasTexture(c); }
  const group = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1.5, 28, 1, true).translate(0, 0.75, 0), new THREE.MeshBasicMaterial({ color, map: beamTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d')!;
  g.font = 'bold 52px "Barlow Condensed", "Arial Narrow", sans-serif'; const w = Math.min(490, g.measureText(text).width + 50);
  g.fillStyle = '#2b0f1e'; g.beginPath(); g.roundRect(256 - w / 2, 8, w, 76, 38); g.fill(); g.strokeStyle = '#' + color.toString(16).padStart(6, '0'); g.lineWidth = 6; g.stroke();
  g.fillStyle = '#fff3dc'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 49, 450);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, sizeAttenuation: true })); label.scale.set(4.2, 0.79, 1); label.position.y = 3.1;
  group.add(ring, label); scene.add(group); return { group, ring, label };
}
export function dropBeacon(b: Beacon) { scene.remove(b.group); b.ring.geometry.dispose(); (b.ring.material as THREE.Material).dispose(); const lm = b.label.material; lm.map?.dispose(); lm.dispose(); }
