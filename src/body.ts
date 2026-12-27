// Character sculptor: builds smooth, jointed human figures out of lofted cross-sections.
// Each figure is one mesh whose vertices know which bones move them and which clothing colour they take.
import * as THREE from 'three';

export const SKIN = 0, TOP = 1, UNDER = 2, LEGS = 3, SHOES = 4, HAIR = 5, ACCENT = 6, WHITE = 7;
export const PELVIS = 0, CHEST = 1, HEAD = 2, ARM = 3, FORE = 5, HAND = 7, THIGH = 9, SHIN = 11, FOOT = 13, BONES = 15;   // paired bones: +0 left, +1 right
export type Build = 0 | 1 | 2;                                    // athletic, slim with hips, heavyset
export type Outfit = 'tee' | 'jacket' | 'suit' | 'hoodie' | 'dress' | 'cop' | 'shirt' | 'tank';
export type HairStyle = 'crop' | 'swept' | 'long' | 'tail' | 'afro' | 'buzz' | 'bob' | 'bald';
export type HatStyle = 'cap' | 'fedora' | 'police' | 'beanie';

interface Shape { sh: number; chest: number; waist: number; hip: number; belly: number; bust: number; arm: number; leg: number; neck: number }
const SHAPES: Shape[] = [
  { sh: 1, chest: 1, waist: 1, hip: 1, belly: 0, bust: 0, arm: 1, leg: 1, neck: 1 },
  { sh: 0.86, chest: 0.88, waist: 0.84, hip: 1.06, belly: 0, bust: 0.03, arm: 0.78, leg: 0.93, neck: 0.8 },
  { sh: 1.1, chest: 1.16, waist: 1.34, hip: 1.16, belly: 0.075, bust: 0.012, arm: 1.2, leg: 1.16, neck: 1.25 },
];
/** Joint positions in the standing rest pose (metres). */
export function pivots(b: Build): [number, number, number][] {
  const w = 0.172 * SHAPES[b].sh + (b === 2 ? 0.012 : 0), a = (y: number, o: number, z: number): [number, number, number][] => [[w + o, y, z], [-w - o, y, z]], l = 0.092 * (b === 2 ? 1.12 : 1), g = (y: number, z: number): [number, number, number][] => [[l, y, z], [-l, y, z]];
  return [[0, 0.96, 0], [0, 1.1, 0], [0, 1.5, -0.005], ...a(1.415, 0.008, -0.01), ...a(1.135, 0.02, -0.012), ...a(0.885, 0.026, 0), ...g(0.92, 0), ...g(0.5, 0.008), ...g(0.085, -0.012)];
}

type W3 = [number, number, number];                                 // bone A, bone B, weight of B
interface Ring { x?: number; y: number; z?: number; w: number; f: number; b?: number; n?: number; k: W3 }
type Paint = (row: number, phi: number) => [number, number?] | [number, number, number];
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const bell = (v: number, s: number) => Math.exp(-(v * v) / (2 * s * s));

class Sculpt {
  p: number[] = []; k: W3[] = []; tri: { a: number; b: number; c: number; slot: number; t: [number, number, number] }[] = [];
  vert(x: number, y: number, z: number, k: W3) { this.p.push(x, y, z); this.k.push(k); return this.k.length - 1; }
  face(a: number, b: number, c: number, slot: number, t: number | [number, number, number] = 1) { this.tri.push({ a, b, c, slot, t: typeof t === 'number' ? [t, t, t] : t }); }

  /** Skin stretched over rings listed bottom to top (or back to front with `along`). `arc` leaves an opening at the front. */
  tube(rings: Ring[], seg: number, paint: Paint, o: { along?: boolean; arc?: (row: number) => number; caps?: boolean; bend?: (x: number, k: W3) => W3 } = {}) {
    const open = !!o.arc, n = open ? seg + 1 : seg, id: number[][] = [], ang: number[][] = [];
    rings.forEach((r, i) => {
      const gap = o.arc ? o.arc(i) : 0, row: number[] = [], an: number[] = [];
      for (let j = 0; j < n; j++) {
        const phi = open ? gap + ((Math.PI * 2 - gap * 2) * j) / seg : (j / seg) * Math.PI * 2, s = Math.sin(phi), c = Math.cos(phi), e = 2 / (r.n ?? 2), u = Math.sign(s) * Math.abs(s) ** e * r.w, v = Math.sign(c) * Math.abs(c) ** e * (c > 0 ? r.f : (r.b ?? r.f)); const x = (r.x ?? 0) + u, k = o.bend ? o.bend(x, r.k) : r.k;
        row.push(o.along ? this.vert(x, Math.max(0.004, r.y + v), r.z ?? 0, k) : this.vert(x, r.y, (r.z ?? 0) + v, k)); an.push(phi);
      } id.push(row); ang.push(an);
    });
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) { const q = (j + 1) % n, a = id[i][j], b = id[i][q], c = id[i + 1][q], d = id[i + 1][j], ph = (ang[i][j] + (open ? ang[i][j + 1] : ang[i][j] + (Math.PI * 2) / seg)) / 2, [slot, t, g] = paint(i, ph) as [number, number?, number?], tint: number | [number, number, number] = g !== undefined ? [t!, g, g] : (t ?? 1); if (o.along) { this.face(a, c, b, slot, tint); this.face(a, d, c, slot, tint); } else { this.face(a, b, c, slot, tint); this.face(a, c, d, slot, tint); } }
    if (o.caps !== false && !open) for (const [i, flip] of [[0, true], [rings.length - 1, false]] as const) { const r = rings[i], m = this.vert(r.x ?? 0, o.along ? Math.max(0.004, r.y) : r.y, r.z ?? 0, r.k), [slot, t] = paint(Math.min(i, rings.length - 2), 0) as [number, number?]; for (let j = 0; j < seg; j++) { const a = id[i][j], b = id[i][(j + 1) % n]; if (flip !== !!o.along) this.face(m, b, a, slot, t ?? 1); else this.face(m, a, b, slot, t ?? 1); } }
  }
  /** Lat-long blob; `f` may reshape each point. */
  blob(x: number, y: number, z: number, w: number, h: number, d: number, seg: number, rows: number, k: W3, paint: (p: THREE.Vector3) => [number, (number | [number, number, number])?], f?: (p: THREE.Vector3, phi: number, th: number) => void, front = 0) {
    const id: number[][] = [], v = new THREE.Vector3(), pts: THREE.Vector3[] = []; for (let i = 0; i <= rows; i++) { const th = (1 - i / rows) * Math.PI, row: number[] = []; for (let j = 0; j < seg; j++) { const u = (j / seg) * Math.PI * 2, phi = u - front * Math.sin(u); v.set(Math.sin(th) * Math.sin(phi) * w, Math.cos(th) * h, Math.sin(th) * Math.cos(phi) * d); if (f) f(v, phi, th); row.push(this.vert(x + v.x, y + v.y, z + v.z, k)); pts.push(v.clone()); } id.push(row); }
    const c = new THREE.Vector3(); for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const q = (j + 1) % seg, [slot, t] = paint(c.copy(pts[i * seg + j]).add(pts[i * seg + q]).add(pts[(i + 1) * seg + q]).add(pts[(i + 1) * seg + j]).multiplyScalar(0.25)); if (slot < 0) continue; if (i) this.face(id[i][j], id[i][q], id[i + 1][q], slot, t ?? 1); if (i < rows - 1) this.face(id[i][j], id[i + 1][q], id[i + 1][j], slot, t ?? 1); }
  }
  build() {
    const n = new Float32Array(this.p.length), P = this.p, weld = new Map<string, number>(), rep = this.k.map((_, i) => { const k = `${P[i * 3].toFixed(4)},${P[i * 3 + 1].toFixed(4)},${P[i * 3 + 2].toFixed(4)}`, o = weld.get(k); if (o !== undefined) return o; weld.set(k, i); return i; });
    for (const { a, b, c } of this.tri) { const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2], bx = P[c * 3] - P[a * 3], by = P[c * 3 + 1] - P[a * 3 + 1], bz = P[c * 3 + 2] - P[a * 3 + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; for (const i of [a, b, c]) { const r = rep[i] * 3; n[r] += x; n[r + 1] += y; n[r + 2] += z; } }
    const pos: number[] = [], nor: number[] = [], tint: number[] = [], rig: number[] = [], idx: number[] = [], seen = new Map<string, number>();
    for (const f of this.tri) for (const i of [f.a, f.b, f.c]) { const key = `${i}|${f.slot}|${f.t.join()}`; let o = seen.get(key); if (o === undefined) { o = pos.length / 3; seen.set(key, o); const r = rep[i] * 3, l = Math.hypot(n[r], n[r + 1], n[r + 2]) || 1; pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); nor.push(n[r] / l, n[r + 1] / l, n[r + 2] / l); tint.push(...f.t); const k = this.k[i]; rig.push(k[0], k[1], k[2], f.slot); } idx.push(o); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3)); g.setAttribute('rig', new THREE.Float32BufferAttribute(rig, 4)); g.setIndex(idx); return g;
  }
}

const only = (b: number): W3 => [b, b, 0];

/* ------------------------------------------------------------------ head */

const HY = 1.642, HZ = 0.012, HS = 1.1;                            // head centre and a slight enlargement so faces read on a phone
/** Turns a point on an ellipsoid into a face: jaw, chin, brow, sockets, cheekbones and nose. */
function face(p: THREE.Vector3, b: Build) {
  const y = p.y, front = Math.max(0, p.z / 0.097), t = Math.max(0, -y / 0.118); p.x *= 1 - (b === 1 ? 0.36 : b === 2 ? 0.1 : 0.24) * t * t * t; if (p.z < 0) p.z *= 1 - 0.35 * t; if (front > 0) p.z = p.z * (1 - 0.1 * t) - 0.006 * bell(y, 0.03) * 0;
  const ax = Math.abs(p.x); if (front > 0.2) {
    p.z += (b === 1 ? 0.002 : 0.005) * bell(y - 0.033, 0.011) * bell(ax - 0.028, 0.026) - 0.011 * bell(ax - 0.031, 0.013) * bell(y - 0.013, 0.012) + 0.005 * bell(ax - 0.046, 0.016) * bell(y + 0.018, 0.016);
    const nose = smooth(0.03, -0.022, y) * smooth(-0.041, -0.026, y); p.z += (b === 1 ? 0.017 : 0.022) * nose * bell(ax, 0.0095 + 0.005 * smooth(0, -0.024, y)); p.z += 0.007 * bell(y + 0.056, 0.014) * bell(ax, 0.026) + (b === 1 ? 0.006 : 0.011) * bell(y + 0.096, 0.015) * bell(ax, 0.024);
  } if (b === 2 && t > 0.3) { p.x *= 1.06; p.y -= 0.004; }
}
const headBlob = (s: Sculpt, b: Build, seg: number, rows: number, paint: (p: THREE.Vector3) => [number, (number | [number, number, number])?], grow = 0, mask?: (p: THREE.Vector3) => number) => s.blob(0, HY, HZ, 0.08, 0.118, 0.097, seg, rows, only(HEAD), paint, p => { const l = p.clone().normalize(); face(p, b); if (grow || mask) p.addScaledVector(l, mask ? mask(p) : grow); p.multiplyScalar(HS); }, 0.38);

function head(s: Sculpt, b: Build, hi: boolean) {
  const H = only(HEAD), sg = hi ? 30 : 12, rw = hi ? 26 : 10, S = SHAPES[b]; headBlob(s, b, sg, rw, p => [SKIN, p.y < -0.06 * HS && p.z < 0.05 ? 0.86 : p.z > 0.06 && Math.abs(p.x) > 0.03 && p.y < 0 && p.y > -0.045 ? [1.04, 0.95, 0.93] : 1]);
  s.tube([{ y: 1.44, z: -0.012, w: 0.062 * S.neck, f: 0.056 * S.neck, k: only(CHEST) }, { y: 1.49, z: -0.01, w: 0.054 * S.neck, f: 0.05 * S.neck, k: [CHEST, HEAD, 0.4] }, { y: 1.545, z: -0.002, w: 0.053 * S.neck, f: 0.05 * S.neck, k: H }, { y: 1.6, z: 0.002, w: 0.056 * S.neck, f: 0.046, k: H }], hi ? 14 : 7, () => [SKIN, 0.9], { caps: false });
  const X = 0.0325 * HS, Y = HY + 0.0135 * HS, Z = HZ + 0.0775 * HS, big = b === 1 ? 1.12 : 1; for (const d of [1, -1]) {
    s.blob(d * X, Y, Z, 0.0158 * big, 0.0108 * big, 0.0105, hi ? 10 : 6, hi ? 8 : 4, H, () => [WHITE, 0.93]); s.blob(d * (X - 0.001), Y - 0.0003, Z + 0.0068, 0.0072 * big, 0.0078 * big, 0.0052, hi ? 9 : 5, hi ? 6 : 4, H, p => [WHITE, p.x * p.x + p.y * p.y < 0.0000125 ? 0.02 : [0.16, 0.085, 0.05]]);
    if (hi) { s.blob(d * X, Y + 0.0092 * big, Z - 0.0012, 0.0178 * big, 0.0062, 0.0118, 10, 5, H, p => [b === 1 && p.y < 0 ? HAIR : SKIN, b === 1 && p.y < 0 ? 0.5 : 0.84]); s.blob(d * X, Y - 0.0098 * big, Z - 0.002, 0.0155 * big, 0.0036, 0.0095, 8, 4, H, () => [SKIN, 0.86]); }
    s.blob(d * (X + 0.002), Y + (b === 1 ? 0.0225 : 0.0205), Z + 0.0045, 0.0185, b === 1 ? 0.0026 : 0.0044, 0.0065, hi ? 8 : 4, 4, H, () => [HAIR, 0.8], p => { p.y += p.x * d * 0.1 - p.x * p.x * 9; p.z -= Math.abs(p.x) * 0.25; });
    s.blob(d * 0.0785 * HS, HY + 0.002, HZ - 0.008, 0.0095, 0.03, 0.0175, hi ? 9 : 5, hi ? 8 : 4, H, p => [SKIN, p.x * d > 0.004 && Math.hypot(p.y - 0.003, p.z - 0.003) < 0.012 ? 0.74 : 0.95], p => { p.z -= p.y * -0.18; p.x += d * (p.z < 0 ? 0.006 : 0); });
  }
  const my = HY - 0.057 * HS, mz = HZ + 0.0905 * HS; if (hi) { const lip: [number, number, number] = b === 1 ? [0.86, 0.48, 0.47] : [0.8, 0.62, 0.6]; s.blob(0, my + 0.0032, mz, 0.0215, 0.0042, 0.0062, 12, 5, H, () => [SKIN, lip], p => { p.y += 0.0014 * bell(Math.abs(p.x) - 0.007, 0.005); p.z -= p.x * p.x * 14; }); s.blob(0, my - 0.0048, mz - 0.0002, 0.018, 0.0052, 0.0068, 12, 5, H, () => [SKIN, [lip[0] * 1.06, lip[1] * 1.06, lip[2] * 1.06]], p => { p.z -= p.x * p.x * 14; }); for (const d of [1, -1]) s.blob(d * 0.0095, HY - 0.0295 * HS, HZ + 0.103 * HS, 0.0065, 0.0055, 0.009, 7, 5, H, () => [SKIN, 0.95]); } else s.blob(0, my, mz, 0.02, 0.005, 0.006, 6, 3, H, () => [SKIN, [0.75, 0.55, 0.52]]);
}

/* ------------------------------------------------------------------ hair, beards, hats */

const hairline = (p: THREE.Vector3, lowBack: number, fringe = 0.062) => { const a = Math.atan2(Math.abs(p.x), p.z), L = a < 0.75 ? fringe : a < 1.25 ? fringe + (0.018 - fringe) * smooth(0.75, 1.15, a) : a < 1.75 ? 0.02 : 0.02 + (lowBack - 0.02) * smooth(1.75, 2.2, a); return smooth(L - 0.006, L + 0.012, p.y); };
export function hairMesh(st: HairStyle | 'beard' | 'stubble' | 'moustache', hi: boolean) {
  const s = new Sculpt(), sg = hi ? 30 : 12, rw = hi ? 24 : 10, tone = (p: THREE.Vector3) => 0.9 + 0.16 * smooth(-0.02, 0.12, p.y), lock = (p: THREE.Vector3) => 1 + (hi ? 0.24 * Math.sin(Math.atan2(p.x, p.z + 0.05) * 11 + p.y * 34) : 0), H = only(HEAD), shell = (f: (p: THREE.Vector3) => number) => headBlob(s, 0, sg, rw, p => [HAIR, tone(p)], 0, p => { const v = f(p); return v <= 0.0005 ? -0.009 : v; });
  if (st === 'crop') shell(p => hairline(p, -0.045) * (0.01 + 0.011 * smooth(0.05, 0.12, p.y)) * lock(p));
  if (st === 'buzz') shell(p => hairline(p, -0.04) * 0.0055);
  if (st === 'swept') shell(p => hairline(p, -0.055, 0.056) * (0.012 + 0.03 * smooth(0.04, 0.11, p.y) * (0.6 + 0.5 * smooth(-0.06, 0.07, p.z)) + 0.013 * smooth(-0.04, 0.05, p.x) * smooth(0.03, 0.09, p.y)) * lock(p));
  if (st === 'afro') shell(p => hairline(p, -0.055, 0.052) * (0.05 + 0.007 * Math.sin(p.x * 160) * Math.sin(p.y * 150 + p.z * 140)));
  if (st === 'bob' || st === 'long' || st === 'tail') shell(p => hairline(p, st === 'tail' ? -0.05 : -0.09, st === 'bob' ? 0.052 : 0.084 - Math.min(1, Math.abs(p.x + 0.012) / 0.06) * 0.034) * (st === 'tail' ? 0.011 : 0.019 + 0.008 * smooth(0.02, 0.1, p.y)) * lock(p));
  const wave = (_: number, ph: number): [number, number] => [HAIR, 0.88 + 0.1 * Math.sin(ph * 9)];
  if (st === 'bob') s.tube([[1.545, 0.086, 0.088], [1.58, 0.104, 0.108], [1.63, 0.107, 0.116], [1.69, 0.102, 0.114]].map(([y, w, b]) => ({ y, z: -0.004, w, f: 0.03, b, k: H })), hi ? 22 : 10, wave, { arc: () => 0.95 });
  if (st === 'long') s.tube([[1.3, 0.085, 0.052, -0.07, 0.75], [1.38, 0.108, 0.07, -0.06, 0.6], [1.46, 0.11, 0.082, -0.04, 0.35], [1.55, 0.104, 0.098, -0.016, 0.05], [1.63, 0.107, 0.113, -0.004, 0], [1.69, 0.102, 0.112, -0.002, 0]].map(([y, w, b, z, k]) => ({ y, z, w, f: 0.02, b, k: [HEAD, CHEST, k] as W3 })), hi ? 22 : 10, wave, { arc: i => (i < 3 ? 1.35 : 0.98) });
  if (st === 'tail') { s.tube([[1.4, 0.012, -0.165, 0.3], [1.46, 0.03, -0.172, 0.2], [1.56, 0.034, -0.166, 0], [1.64, 0.026, -0.142, 0], [1.67, 0.016, -0.118, 0]].map(([y, w, z, k]) => ({ y, z, w, f: w, k: [HEAD, CHEST, k] as W3 })), hi ? 10 : 6, wave); s.blob(0, 1.668, -0.112, 0.022, 0.016, 0.018, 8, 5, H, () => [ACCENT]); }
  const jaw = (p: THREE.Vector3, hiY: number) => { const a = Math.atan2(Math.abs(p.x), p.z); return smooth(hiY, hiY - 0.014, p.y - 0.028 * smooth(0.5, 1.15, a)) * smooth(1.6, 1.4, a) * (Math.abs(p.x) < 0.024 && p.y > -0.069 && p.y < -0.046 ? 0 : 1); };
  if (st === 'beard') { shell(p => jaw(p, -0.034) * (0.009 + 0.012 * smooth(-0.07, -0.11, p.y))); s.blob(0, HY - 0.044 * HS, HZ + 0.095 * HS, 0.028, 0.0065, 0.0075, 10, 5, H, () => [HAIR, 0.92], p => { p.y -= p.x * p.x * 14; p.z -= p.x * p.x * 14; }); }
  if (st === 'stubble') headBlob(s, 0, sg, rw, () => [SKIN, [0.77, 0.73, 0.74]], 0, p => (jaw(p, -0.036) > 0.4 ? 0.0018 : -0.009));
  if (st === 'moustache') s.blob(0, HY - 0.043 * HS, HZ + 0.096 * HS, 0.031, 0.0075, 0.0085, 12, 6, H, () => [HAIR, 0.9], p => { p.y -= p.x * p.x * 12; p.z -= p.x * p.x * 13; });
  return s.build();
}
export function hatMesh(st: HatStyle, hi: boolean) {
  const s = new Sculpt(), H = only(HEAD), sg = hi ? 26 : 12, dome = (from: number, up: number, c: (p: THREE.Vector3) => [number, number?], flat = 1) => headBlob(s, 0, sg, hi ? 22 : 10, c, 0, p => (p.y < from ? -0.012 : 0.017 + up * smooth(from, 0.12, p.y) * flat));
  const disc = (y: number, z: number, w: number, d: number, k: number, dip: number, slot = ACCENT, t = 0.9) => s.blob(0, y, z, w, k, d, sg, 6, H, () => [slot, t], p => { p.y -= dip * (p.x / w) ** 2 * -1 + (p.z > 0 ? 0.18 * p.z * dip * 20 : 0); });
  if (st === 'cap') { dome(0.034, 0.006, p => [ACCENT, Math.abs(p.x) < 0.0035 ? 0.8 : 1]); s.blob(0, HY + 0.043 * HS, HZ + 0.118, 0.072, 0.0055, 0.074, 16, 6, H, () => [ACCENT, 0.82], p => { p.y -= p.x * p.x * 3.4 + Math.max(0, p.z) * 0.14; }); s.blob(0, HY + 0.152, HZ, 0.009, 0.005, 0.009, 7, 4, H, () => [ACCENT, 0.8]); }
  if (st === 'beanie') { dome(0.03, 0.014, p => [ACCENT, p.y < 0.058 ? 0.78 : 0.94 + 0.08 * Math.sin(Math.atan2(p.x, p.z) * 22)]); }
  if (st === 'fedora') { disc(HY + 0.05, HZ - 0.002, 0.165, 0.178, 0.006, 0.02, ACCENT, 0.93); s.tube([[0.05, 0.102, 0.12], [0.078, 0.101, 0.118], [0.079, 0.099, 0.116], [0.125, 0.095, 0.11], [0.158, 0.082, 0.1], [0.166, 0.05, 0.07]].map(([y, w, f]) => ({ y: HY + y, z: HZ - 0.002, w, f, k: H })), sg, i => (i === 0 ? [WHITE, 0.09] : [ACCENT, i > 3 ? 0.88 : 1])); }
  if (st === 'police') { s.tube([[0.04, 0.097, 0.116], [0.072, 0.098, 0.117], [0.074, 0.104, 0.122], [0.108, 0.142, 0.152], [0.122, 0.142, 0.15], [0.132, 0.1, 0.11], [0.134, 0.02, 0.02]].map(([y, w, f], i) => ({ y: HY + y + (i > 2 ? 0.004 : 0), z: HZ + (i > 2 ? 0.006 : 0), w, f, k: H })), sg, i => (i === 0 ? [WHITE, 0.035] : [ACCENT, i === 2 ? 0.85 : 1])); s.blob(0, HY + 0.043, HZ + 0.112, 0.074, 0.005, 0.05, 16, 6, H, () => [WHITE, 0.03], p => { p.y -= p.x * p.x * 3 + Math.max(0, p.z) * 0.32; }); s.blob(0, HY + 0.098, HZ + 0.143, 0.014, 0.017, 0.006, 8, 5, H, () => [WHITE, [0.95, 0.72, 0.25]]); }
  return s.build();
}

/* ------------------------------------------------------------------ body and clothes */

export function bodyMesh(b: Build, fit: Outfit, hi: boolean) {
  const s = new Sculpt(), S = SHAPES[b], P = pivots(b), T = hi ? 24 : 10, A = hi ? 12 : 6, coat = fit === 'jacket' || fit === 'suit', long = coat || fit === 'hoodie' || fit === 'shirt', bare = fit === 'dress'; head(s, b, hi);
  /* torso: [height, half width, front, back, z, bone weight towards the chest] */
  const base: [number, number, number, number, number, number][] = [[0.868, 0.085, 0.045, 0.055, -0.004, 0], [0.89, 0.138 * S.hip, 0.086, 0.108, -0.006, 0], [0.93, 0.168 * S.hip, 0.108, 0.125, -0.004, 0], [0.985, 0.163 * S.hip, 0.106 + S.belly * 0.5, 0.115, 0, 0.1], [1.045, 0.15 * (S.waist + S.hip) / 2, 0.103 + S.belly, 0.1, 0.002, 0.35], [1.105, 0.146 * S.waist, 0.103 + S.belly, 0.096, 0.002, 0.65], [1.17, 0.156 * (S.waist + S.chest) / 2, 0.11 + S.belly * 0.75, 0.1, 0, 0.9], [1.24, 0.171 * S.chest, 0.117 + S.bust * 0.75 + S.belly * 0.3, 0.108, -0.002, 1], [1.3, 0.181 * S.chest, 0.121 + S.bust, 0.115, -0.004, 1], [1.355, 0.187 * S.chest, 0.115 + S.bust * 0.55, 0.118, -0.008, 1], [1.405, 0.19 * S.sh, 0.096, 0.108, -0.012, 1], [1.44, 0.176 * S.sh, 0.076, 0.088, -0.014, 1], [1.47, 0.118 * S.sh, 0.061, 0.072, -0.013, 1], [1.497, 0.066, 0.052, 0.06, -0.011, 1]];
  const rings = (grow: number, from = 0, to = base.length, extra = (_: number) => 0): Ring[] => base.slice(from, to).map(([y, w, f, k, z, c], i) => ({ y, w: w + grow + extra(i + from), f: f + grow + extra(i + from), b: k + grow + extra(i + from), z, n: 2.35, k: [PELVIS, CHEST, c] as W3 }));
  const cloth = fit === 'jacket' || fit === 'suit' ? UNDER : TOP, belt = 3, fold = (_i: number, _ph: number) => 1, surf = (y: number) => { const i = Math.max(1, base.findIndex(r => r[0] >= y)), a = base[i - 1], q = base[i], t = (y - a[0]) / (q[0] - a[0]); return a[2] + a[4] + (q[2] + q[4] - a[2] - a[4]) * t; };
  s.tube(rings(0.004), T, (i, ph) => { const front = Math.min(ph, Math.PI * 2 - ph); if (fit === 'tank' && i >= 10) return front > 0.55 && front < 1.05 ? [TOP] : [SKIN]; if (fit === 'tank' && i >= 9 && front > 1.2 && front < 1.95) return [SKIN]; if (i >= base.length - 2 && fit !== 'hoodie') return bare || fit === 'tee' ? [SKIN] : [cloth, 0.9]; if (bare && i >= 10) return front > 0.62 && front < 1.0 ? [TOP] : [SKIN]; if (i < belt) return bare ? [TOP] : [LEGS, i === 2 ? 0.94 : 0.98]; if (i === belt && !bare && fit !== 'hoodie') return fit === 'tee' || fit === 'tank' ? [TOP, 0.9] : [WHITE, 0.035]; if ((fit === 'shirt' || fit === 'cop') && front < 0.075) return [cloth, 0.8]; return [cloth, fold(i, ph)]; });
  if (fit === 'jacket' || fit === 'shirt' || fit === 'cop') s.blob(0, fit === 'cop' ? 1.005 : 1.012, surf(1.01) + (fit === 'cop' ? 0.018 : 0.006), 0.021, 0.016, 0.005, 8, 5, [PELVIS, CHEST, 0.15], () => [WHITE, [0.72, 0.6, 0.36]]);
  /* the garment's hem hangs clear of the hips */
  if (fit === 'tee' || fit === 'tank' || fit === 'hoodie') s.tube([{ ...rings(0.018)[2], y: 0.925 }, { ...rings(0.017)[3] }, { ...rings(0.012)[4] }, { ...rings(0.004)[5] }], T, i => [TOP, i === 0 && fit === 'hoodie' ? 0.8 : 0.97], { caps: false });
  if (fit === 'hoodie') { s.tube([[1.4, 0.115, 0.06, 0.12], [1.445, 0.125, 0.085, 0.142], [1.49, 0.106, 0.088, 0.13], [1.53, 0.082, 0.074, 0.106]].map(([y, w, f, k]) => ({ y, z: -0.012, w: w * (0.5 + S.sh / 2), f, b: k, k: [CHEST, HEAD, y > 1.5 ? 0.25 : 0] as W3 })), T, i => [TOP, i === 2 ? 0.82 : 0.94], { arc: i => [0.1, 0.12, 0.25, 0.42][i] }); s.blob(0, 1.06, 0.106 + S.belly, 0.098, 0.055, 0.014, 12, 6, [PELVIS, CHEST, 0.4], () => [TOP, 0.84]); for (const d of [1, -1]) s.tube([{ x: d * 0.026, y: 1.3, z: 0.128 + S.bust, w: 0.0035, f: 0.0035, k: only(CHEST) }, { x: d * 0.034, y: 1.42, z: 0.09, w: 0.0035, f: 0.0035, k: only(CHEST) }], 4, () => [WHITE, 0.9]); }
  if (coat) {
    const hem = fit === 'suit' ? 1 : 3, body2 = rings(0.022, hem, base.length - 1, i => (i <= 3 ? 0.012 : i >= 11 ? -0.004 : 0)); if (hem === 1) body2[0].y = 0.8;
    const gap = (i: number) => { const y = body2[i].y; return fit === 'suit' ? (y < 1.0 ? 0.13 + (1 - y) * 0.6 : y < 1.13 ? 0.06 : 0.06 + (y - 1.13) * 1.45) : 0.3 + (y - 1) * 0.55; };
    s.tube(body2, T + 4, i => [TOP, i === 0 && fit === 'jacket' ? 0.72 : 1], { arc: gap });
    for (const d of [1, -1]) {                                      // lapels, or a zip edge and collar on the jacket
      const at = (i: number, off: number, out: number): [number, number, number] => { const r = body2[i], g = gap(i) + off, sn = Math.sin(g), c = Math.cos(g), e = 2 / 2.35; return [d * Math.sign(sn) * Math.abs(sn) ** e * (r.w + out), r.y, (r.z ?? 0) + Math.sign(c) * Math.abs(c) ** e * (r.f + out)]; }, k0 = body2.findIndex(r => r.y > (fit === 'suit' ? 1.12 : 1.2)); let last: number[] | null = null;
      for (let i = fit === 'suit' ? k0 : 0; i < body2.length; i++) { const t = (i - k0) / (body2.length - 1 - k0), w = fit === 'suit' ? 0.05 + 0.32 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) : 0.07, a = at(i, -0.015, 0.006), m = at(i, w * 0.5, 0.013), e = at(i, w, 0.004), row = [a, m, e].map(q => s.vert(q[0], q[1], q[2], body2[i].k)); if (last) for (let q = 0; q < 2; q++) { const [A0, B0, C0, D0] = [last[q], last[q + 1], row[q + 1], row[q]]; if (d > 0) { s.face(A0, B0, C0, TOP, fit === 'suit' ? 0.8 : 0.7); s.face(A0, C0, D0, TOP, fit === 'suit' ? 0.8 : 0.7); } else { s.face(A0, C0, B0, TOP, fit === 'suit' ? 0.8 : 0.7); s.face(A0, D0, C0, TOP, fit === 'suit' ? 0.8 : 0.7); } } last = row; }
    }
    s.tube([[1.455, 0.1, 0.07, 0.09], [1.49, 0.082, 0.07, 0.084], [1.525, 0.074, 0.06, 0.076]].map(([y, w, f, k]) => ({ y, z: -0.012, w: w * (0.6 + S.neck * 0.4), f, b: k, k: [CHEST, HEAD, 0] as W3 })), T, () => [TOP, 0.82], { arc: i => 0.75 - i * 0.08 });
    if (fit === 'suit') { const c = (y: number) => surf(y) + 0.008; s.tube([[1.06, 0.008], [1.085, 0.026], [1.2, 0.024], [1.32, 0.019], [1.43, 0.013]].map(([y, w]) => ({ y, z: c(y), w, f: 0.0055, k: [PELVIS, CHEST, y < 1.1 ? 0.5 : 1] as W3 })), 6, () => [ACCENT]); s.blob(0, 1.448, c(1.44) + 0.003, 0.0185, 0.017, 0.01, 8, 5, only(CHEST), () => [ACCENT, 0.86]); s.tube([{ x: 0.105 * S.chest, y: 1.29, z: 0.137 + S.bust, w: 0.02, f: 0.004, k: only(CHEST) }, { x: 0.105 * S.chest, y: 1.315, z: 0.135 + S.bust, w: 0.021, f: 0.005, k: only(CHEST) }], 6, () => [WHITE]); }
  }
  if (fit === 'shirt' || fit === 'cop' || fit === 'suit') for (const d of [1, -1]) s.blob(d * 0.034, 1.482, 0.047, 0.031, 0.017, 0.008, 8, 5, only(CHEST), () => [cloth, 1.02], p => { p.y -= p.x * d * 0.45; p.z -= Math.abs(p.x) * 0.42; });
  if (fit === 'cop') { s.tube([[1.09, 0.02], [1.17, 0.021], [1.24, 0.02], [1.3, 0.018], [1.355, 0.017], [1.405, 0.015], [1.452, 0.012]].map(([y, w]) => ({ y, z: surf(y) + 0.007, w, f: 0.005, k: only(CHEST) })), 6, () => [ACCENT]); s.blob(0.085 * S.chest, 1.325, 0.116 + S.bust, 0.018, 0.023, 0.008, 8, 6, only(CHEST), () => [WHITE, [0.95, 0.72, 0.25]]); s.blob(-0.085 * S.chest, 1.325, 0.115 + S.bust, 0.026, 0.008, 0.007, 8, 4, only(CHEST), () => [WHITE, [0.95, 0.72, 0.25]]); s.tube(rings(0.02, 3, 5).map((r, i) => ({ ...r, y: 0.985 + i * 0.042 })), T, () => [WHITE, 0.028], { caps: false }); for (const [a, w, h] of [[1.35, 0.03, 0.055], [2.2, 0.026, 0.035], [-0.75, 0.024, 0.032], [-1.5, 0.036, 0.075]] as const) s.blob(Math.sin(a) * 0.186 * S.hip, 0.985 - h * 0.35, Math.cos(a) * 0.135, w, h, w, 7, 6, only(PELVIS), () => [WHITE, 0.035]); s.blob(0.13 * S.sh, 1.43, 0.052, 0.016, 0.028, 0.014, 6, 5, only(CHEST), () => [WHITE, 0.05]); for (const d of [1, -1]) s.blob(d * 0.135 * S.sh, 1.452, -0.012, 0.045, 0.006, 0.022, 8, 4, only(CHEST), () => [ACCENT], p => { p.y -= p.x * d * 0.42; }); }
  if (bare) { const side2 = (x: number, k: W3): W3 => (k[2] ? [PELVIS, x > 0 ? THIGH : THIGH + 1, k[2]] : k); s.tube([[0.56, 0.205, 0.17, 0.62], [0.575, 0.204, 0.168, 0.6], [0.66, 0.192, 0.155, 0.5], [0.76, 0.182, 0.143, 0.38], [0.86, 0.178, 0.135, 0.2], [0.94, 0.176, 0.126, 0], [1.03, 0.155 * (S.hip + S.waist) / 2, 0.11, 0]].map(([y, w, f, k]) => ({ y, w, f, b: f + 0.008, z: -0.004, k: [PELVIS, k ? THIGH : CHEST, k || (y > 1 ? 0.3 : 0)] as W3 })), T + 4, (i, ph) => [TOP, 0.93 + 0.07 * Math.sin(ph * 9)], { caps: false, bend: (x, k) => (k[1] === THIGH ? side2(x, k) : k) }); s.tube(rings(0.013, 4, 6).map((r, i) => ({ ...r, y: 1.055 + i * 0.035 })), T, () => [ACCENT], { caps: false }); }

  for (const q of [0, 1]) {                                          // q = 0 left (+x), 1 right (-x)
    const d = q ? -1 : 1, a = S.arm, sh = P[ARM + q], el = P[FORE + q], wr = P[HAND + q], up = ARM + q, fo = FORE + q, ha = HAND + q, lerpX = (y: number) => (y > el[1] ? el[0] + ((sh[0] - el[0]) * (y - el[1])) / (sh[1] - el[1]) : wr[0] + ((el[0] - wr[0]) * (y - wr[1])) / (el[1] - wr[1]));
    const arm = (list: [number, number, number, number][], paint: Paint, caps = true) => s.tube(list.map(([y, r, z, m]) => ({ x: lerpX(y) - (y > 1.385 ? d * (y - 1.385) * 0.42 : 0), y, z: sh[2] + z, w: r * (0.94 + 0 * m), f: r * 1.04, k: (y < 0.93 ? [ha, fo, smooth(0.875, 0.915, y)] : y < 1.19 ? [fo, up, smooth(1.095, 1.175, y)] : only(up)) as W3 })), A, paint, { caps });
    const slim: [number, number, number, number][] = [[0.872, 0.0265, 0.008, 0], [0.9, 0.0275, 0.007, 0], [0.96, 0.034, 0.003, 0], [1.03, 0.0425, 0, 0], [1.08, 0.0415, -0.001, 0], [1.115, 0.0385, -0.002, 0], [1.14, 0.0385, -0.003, 0], [1.17, 0.041, -0.001, 0], [1.23, 0.0475, 0.002, 0], [1.29, 0.0495, 0.002, 0], [1.34, 0.0515, 0, 0], [1.385, 0.0545, -0.001, 0], [1.42, 0.0505, -0.002, 0], [1.445, 0.0385, -0.003, 0], [1.46, 0.016, -0.003, 0]], skinArm = slim.map(([y, r, z, m]) => [y, r * a, z, m] as [number, number, number, number]);
    if (!long) arm(skinArm, () => [SKIN]);
    if (long) { const g = coat ? 0.0135 : fit === 'hoodie' ? 0.014 : 0.007, list = skinArm.slice(1).map(([y, r, z, m]) => [y, Math.max(r, 0.031 * a) + g + (y < 1.19 && y > 1.06 && hi ? 0.0025 * Math.sin(y * 210) : 0), z, m] as [number, number, number, number]); arm([...skinArm.slice(0, 2)], () => [SKIN], true); arm([[0.893, fit === 'hoodie' ? 0.036 * a : list[0][1], 0.007, 0], ...list], i => (i === 0 ? (coat && fit === 'suit' ? [UNDER] : [TOP, 0.76]) : [TOP])); }
    else if (fit !== 'tank' && !bare) arm([[1.235, 0.058 * a + 0.008, 0.002, 0], [1.25, 0.058 * a + 0.008, 0.002, 0], ...skinArm.slice(10).map(([y, r, z, m]) => [y, r + 0.0095, z, m] as [number, number, number, number])], i => [TOP, i === 0 ? 0.8 : 1], false);
    /* hand: palm, four relaxed fingers and a thumb */
    const hx = wr[0], hz = 0.004; s.blob(hx, 0.836, hz + 0.003, 0.0165 * (0.7 + a * 0.3), 0.047, 0.036 * (0.75 + a * 0.25), hi ? 10 : 6, hi ? 8 : 5, only(ha), () => [SKIN]);
    if (hi) { for (let i = 0; i < 4; i++) { const z = hz + 0.027 - i * 0.0165, l = [0.056, 0.064, 0.06, 0.047][i], c = -d * 1; s.tube([[0, 0.0072, 0.02], [l * 0.3, 0.0084, 0.012], [l * 0.65, 0.009, 0.004], [l, 0.009, 0]].map(([y, r, x]) => ({ x: hx + c * x, y: 0.806 - l + y, z, w: r, f: r, k: only(ha) })), 6, () => [SKIN, 0.97]); } s.tube([[0.782, 0.0078, 0.046, 0.014], [0.806, 0.0098, 0.043, 0.012], [0.836, 0.012, 0.03, 0.006], [0.856, 0.012, 0.014, 0]].map(([y, r, z, x]) => ({ x: hx - d * x, y, z: hz + z, w: r, f: r, k: only(ha) })), 7, () => [SKIN, 0.98]); } else s.blob(hx - d * 0.006, 0.782, hz + 0.004, 0.014, 0.036, 0.031, 6, 4, only(ha), () => [SKIN]);

    /* leg: skin and trousers share one profile, trousers just sit further out */
    const th = P[THIGH + q], t = THIGH + q, sn = SHIN + q, ft = FOOT + q, L = S.leg, prof: [number, number, number, number, number][] = [[0.075, 0.036, 0.036, 0.042, -0.012], [0.12, 0.034, 0.034, 0.04, -0.011], [0.2, 0.041, 0.039, 0.05, -0.006], [0.31, 0.052, 0.046, 0.068, 0], [0.38, 0.053, 0.048, 0.066, 0.002], [0.45, 0.049, 0.051, 0.052, 0.006], [0.5, 0.049, 0.055, 0.047, 0.007], [0.55, 0.054, 0.058, 0.052, 0.005], [0.65, 0.066, 0.069, 0.066, 0.001], [0.76, 0.077, 0.08, 0.078, -0.003], [0.85, 0.083, 0.086, 0.092, -0.005], [0.92, 0.079, 0.082, 0.098, -0.006], [0.965, 0.052, 0.058, 0.07, -0.006]];
    const leg = (rows: typeof prof, g: number, paint: Paint) => s.tube(rows.map(([y, w, f, k, z]) => { const c = y < 0.3 ? g * 1.5 + (y < 0.13 ? 0.004 : 0) : g; return { x: th[0] + (y < 0.5 ? d * 0.004 : 0), y, z, w: Math.max(w * L + c, g > 0.004 ? 0.052 : 0), f: Math.max(f * L + c, g > 0.004 ? 0.052 : 0), b: Math.max(k * L + c, g > 0.004 ? 0.06 : 0), k: (y < 0.13 ? [ft, sn, smooth(0.05, 0.11, y)] : y < 0.62 ? [sn, t, smooth(0.44, 0.56, y)] : y > 0.88 ? [t, PELVIS, smooth(0.88, 0.98, y) * 0.5] : only(t)) as W3 }; }), hi ? 14 : 7, paint);
    if (bare) leg(prof, 0, () => [SKIN]); else leg(prof, 0.0075, i => [LEGS, i === 0 ? 0.8 : 1]);
    /* shoes are lofted heel to toe */
    const boot = fit === 'suit' || fit === 'cop', heel = bare ? 0.022 : 0.012; s.tube([[-0.082, 0.02, 0.034, 0.028], [-0.074, 0.034, 0.052, 0.04], [-0.04, 0.04, 0.062, 0.045], [0.0, 0.041, bare ? 0.04 : 0.064, 0.044], [0.05, 0.046, bare ? 0.03 : 0.05, 0.036], [0.1, 0.05, 0.034, 0.029], [0.145, 0.045, 0.026, 0.024], [0.178, 0.028, 0.018, 0.018], [0.188, 0.01, 0.009, 0.012]].map(([z, w, u, y]) => ({ x: th[0] + d * 0.004 + (z > 0 ? d * z * 0.08 : 0), y, z: z - 0.004, w: w * (b === 1 ? 0.8 : 0.94), f: u, b: y - 0.002, n: 2.5, k: only(ft) })), hi ? 14 : 7, (i, ph) => { const low = Math.abs(ph - Math.PI) < 1.18; return bare && i > 1 && i < 4 && !low ? [SKIN] : low ? (boot || bare ? [SHOES, 0.55] : [WHITE, 0.92]) : [SHOES, i > 5 && boot ? 1.15 : !boot && i === 4 ? 1.12 : 1]; }, { along: true }); void heel;
    if (!boot && !bare && hi) for (let i = 0; i < 3; i++) s.blob(th[0] + d * 0.006, 0.098 - i * 0.011, 0.028 + i * 0.022, 0.024, 0.0035, 0.004, 6, 4, only(ft), () => [WHITE, 0.95]);
  }
  return s.build();
}
