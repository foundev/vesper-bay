// The shape of the land. The city core uses a smooth formula; everything else is a height grid that roads are cut into.
import { COLS, D, HX, HZ, KERB, ROWS, SHORE, SUPER, W, WORLD, X, Z } from './config';
import { clamp, lerp } from './math';

export const SEA = -1.3;
const bump = (x: number, z: number, cx: number, cz: number, r: number, h: number) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * r * r));
/** City hills. The steepest streets on Crest Hill reach about 24%, like the steep parts of San Francisco. */
export const cityH = (x: number, z: number) => bump(x, z, 95, 95, 75, 30) + bump(x, z, 330, 88, 66, 7) + bump(x, z, 58, 430, 58, 6) + bump(x, z, 575, 60, 85, 4) + bump(x, z, 300, 452, 46, 6);
export const inCity = (x: number, z: number) => x >= -SHORE && x <= W + SHORE && z >= -SHORE && z <= D + SHORE;

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x: number, y: number) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); }
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const PADS = [{ x0: 545, x1: 1050, z0: -655, z1: -345, y: 5, f: 55 }];    // graded flat for the airfield

function raw(x: number, z: number) {
  let h = -9; const n = noise(x * 0.012 + 9, z * 0.012), n2 = noise(x * 0.03, z * 0.03 + 5);
  const coast = -172 + 14 * Math.sin(x * 0.011) + 9 * Math.sin(x * 0.027 + 1) - 60 * smooth((-x - 560) / 160) - 60 * smooth((x - 960) / 120), land = smooth((coast - z) / 42) * smooth((x + 735) / 70) * smooth((1105 - x) / 60);
  if (land > 0) {
    const ridge = 1 - Math.abs(noise(x * 0.011 + 3, z * 0.011 + 7) * 2 - 1);
    let l = 4 + n * 15 + 108 * Math.exp(-(((x + 345) / 175) ** 2 + ((z + 770) / 150) ** 2)) * (0.72 + 0.4 * ridge) + 34 * Math.exp(-(((x + 560) / 110) ** 2 + ((z + 560) / 130) ** 2)) * (0.6 + 0.6 * ridge);
    l += smooth((-z - 790) / 150) * (30 + 46 * ridge) * smooth((x + 200) / 200); h = lerp(h, l, land);
  }
  const e = Math.hypot((x + 430) / 188, (z - 328) / 152) + (n2 - 0.5) * 0.1; if (e < 1.25) h = Math.max(h, lerp(-9, 3 + bump(x, z, -432, 326, 62, 13) + n * 1.5, smooth((1.12 - e) / 0.2)));
  if (z > D + SHORE - 10 && x > 60 && x < 520) h = Math.max(h, lerp(-9, 0.1 - Math.max(0, z - D - SHORE - 8) * 0.045, smooth((x - 60) / 50) * smooth((520 - x) / 50)));
  for (const p of PADS) { const d = Math.hypot(Math.max(p.x0 - x, 0, x - p.x1), Math.max(p.z0 - z, 0, z - p.z1)); h = lerp(h, p.y, 1 - smooth(d / p.f)); }
  return h;
}

export const CELL = 8, NX = Math.round((WORLD.x1 - WORLD.x0) / CELL), NZ = Math.round((WORLD.z1 - WORLD.z0) / CELL);
export const H = new Float32Array((NX + 1) * (NZ + 1));
for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) H[j * (NX + 1) + i] = raw(WORLD.x0 + i * CELL, WORLD.z0 + j * CELL);

/** Height of the open land, matching the drawn triangles exactly. */
export function gridH(x: number, z: number) {
  const u = clamp((x - WORLD.x0) / CELL, 0, NX - 0.001), v = clamp((z - WORLD.z0) / CELL, 0, NZ - 0.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * (NX + 1) + i, a = H[k], b = H[k + 1], c = H[k + NX + 1], d = H[k + NX + 2];
  return f + g < 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g);
}
export const landH = (x: number, z: number) => (inCity(x, z) ? cityH(x, z) : gridH(x, z));

/** Grades the land to meet a road: full strength near it, fading out as an embankment or cutting. */
export function carve(pts: { x: number; y: number; z: number }[], hw: number, mode: 'meet' | 'under') {
  const best = new Map<number, { w: number; y: number }>(), full = mode === 'meet' ? hw + 9 : hw + 6, fade = mode === 'meet' ? 22 : 24;
  for (const p of pts) for (let j = Math.floor((p.z - WORLD.z0 - full - fade) / CELL); j <= (p.z - WORLD.z0 + full + fade) / CELL; j++) for (let i = Math.floor((p.x - WORLD.x0 - full - fade) / CELL); i <= (p.x - WORLD.x0 + full + fade) / CELL; i++) {
    if (i < 0 || j < 0 || i > NX || j > NZ) continue; const d = Math.hypot(WORLD.x0 + i * CELL - p.x, WORLD.z0 + j * CELL - p.z), w = 1 - smooth((d - full) / fade); if (w <= 0) continue; const k = j * (NX + 1) + i, o = best.get(k); const rank = w - d * 0.0005; if (!o || rank > o.w) best.set(k, { w: rank, y: p.y });
  }
  for (const [k, { w, y }] of best) { const c = clamp(w + 0.02, 0, 1); if (mode === 'meet') H[k] = lerp(H[k], y - 0.14, c); else if (H[k] > y - 8.5) H[k] = lerp(H[k], y - 8.5, c); }
}

/** Lowers the ground where it would poke through a road at (x, z). */
export function press(x: number, z: number, top: number) { const over = gridH(x, z) - top; if (over <= 0) return; const i = Math.floor((x - WORLD.x0) / CELL), j = Math.floor((z - WORLD.z0) / CELL), k = j * (NX + 1) + i; for (const q of [k, k + 1, k + NX + 1, k + NX + 2]) H[q] -= over; }

export interface Block { x0: number; x1: number; z0: number; z1: number; c: number; r: number; kind: string }
export const blocks: Block[] = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const s = SUPER.find(q => c >= q.c0 && c <= q.c1 && r >= q.r0 && r <= q.r1); if (s && (c !== s.c0 || r !== s.r0)) continue; const c1 = s ? s.c1 : c, r1 = s ? s.r1 : r;
  blocks.push({ x0: X[c] + HX[c], x1: X[c1 + 1] - HX[c1 + 1], z0: Z[r] + HZ[r], z1: Z[r1 + 1] - HZ[r1 + 1], c, r, kind: s ? s.kind : '' });
}
const byCell: (Block | null)[][] = Array.from({ length: ROWS }, () => Array<Block | null>(COLS).fill(null));
for (const b of blocks) { const s = b.kind ? SUPER.find(q => q.c0 === b.c && q.r0 === b.r)! : { c0: b.c, c1: b.c, r0: b.r, r1: b.r }; for (let r = s.r0; r <= s.r1; r++) for (let c = s.c0; c <= s.c1; c++) byCell[r][c] = b; }
const cellOf = (l: number[], v: number) => { for (let i = 1; i < l.length; i++) if (v < l[i]) return i - 1; return l.length - 2; };
export const blockNear = (x: number, z: number) => byCell[cellOf(Z, z)][cellOf(X, x)];
/** Pavements sit a kerb higher than the road. */
export function kerbAt(x: number, z: number) {
  if (!inCity(x, z)) return 0; if (x < -HX[0] || z < -HZ[0] || x > W + HX[COLS] || z > D + HZ[ROWS]) return KERB;
  const b = blockNear(x, z); return b && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 ? KERB : 0;
}
