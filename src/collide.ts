// Static obstacles: upright boxes at any angle, each with a bottom and a top so things can pass over and under.
import { clamp } from './math';

export interface Solid { x: number; z: number; hw: number; hd: number; c: number; s: number; y0: number; y1: number; stamp: number; thin: boolean }
const CELL = 16, grid = new Map<number, Solid[]>();
export const solids: Solid[] = [];
const key = (cx: number, cz: number) => (cx + 200) * 1000 + cz + 200;
let stamp = 0;
/** `h` turns the box the same way a model with heading h is turned. `thin` marks rails: they stop cars, not sight. */
export function addSolid(x: number, z: number, w: number, d: number, y0: number, y1: number, h = 0, thin = false) {
  const c = Math.cos(h), s = Math.sin(h), o: Solid = { x, z, hw: w / 2, hd: d / 2, c, s, y0, y1, stamp: 0, thin }, ex = Math.abs(c) * w / 2 + Math.abs(s) * d / 2, ez = Math.abs(s) * w / 2 + Math.abs(c) * d / 2;
  solids.push(o);
  for (let i = Math.floor((x - ex) / CELL); i <= Math.floor((x + ex) / CELL); i++) for (let j = Math.floor((z - ez) / CELL); j <= Math.floor((z + ez) / CELL); j++) { const k = key(i, j), l = grid.get(k); if (l) l.push(o); else grid.set(k, [o]); }
}
export const hit = { nx: 0, nz: 0, depth: 0 };
/** Pushes a circle standing at height y out of anything solid. Fills `hit` with the deepest contact. */
export function pushOut(p: { x: number; z: number }, r: number, y: number): boolean {
  let any = false; stamp++; hit.depth = 0;
  for (let i = Math.floor((p.x - r) / CELL); i <= Math.floor((p.x + r) / CELL); i++) for (let j = Math.floor((p.z - r) / CELL); j <= Math.floor((p.z + r) / CELL); j++) {
    const l = grid.get(key(i, j)); if (!l) continue;
    for (const o of l) {
      if (o.stamp === stamp) continue; o.stamp = stamp; if (y + 0.45 > o.y1 || y + 1.4 < o.y0) continue;
      const dx = p.x - o.x, dz = p.z - o.z, a = dx * o.c - dz * o.s, b = dx * o.s + dz * o.c, qa = clamp(a, -o.hw, o.hw), qb = clamp(b, -o.hd, o.hd); let na = a - qa, nb = b - qb; const d2 = na * na + nb * nb; if (d2 >= r * r) continue; let depth: number;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); depth = r - d; na /= d; nb /= d; } else { const ga = o.hw - Math.abs(a), gb = o.hd - Math.abs(b); if (ga < gb) { na = Math.sign(a) || 1; nb = 0; depth = ga + r; } else { na = 0; nb = Math.sign(b) || 1; depth = gb + r; } }
      const nx = na * o.c + nb * o.s, nz = -na * o.s + nb * o.c; p.x += nx * depth; p.z += nz * depth; any = true; if (depth > hit.depth) { hit.depth = depth; hit.nx = nx; hit.nz = nz; }
    }
  }
  return any;
}
/** Fraction (0..1) along a segment where it first meets an obstacle, or 1. */
export function castBoxes(ax: number, ay: number, az: number, bx: number, by: number, bz: number, sight = false): number {
  const dx = bx - ax, dy = by - ay, dz = bz - az, n = Math.ceil(Math.hypot(dx, dz) / (CELL / 2)) + 1; let best = 1; stamp++;
  for (let i = 0; i <= n; i++) {
    const t = i / n; if (t - 1 / n > best) break; const l = grid.get(key(Math.floor((ax + dx * t) / CELL), Math.floor((az + dz * t) / CELL))); if (!l) continue;
    for (const o of l) {
      if (o.stamp === stamp) continue; o.stamp = stamp; if (sight && o.thin) continue; let t0 = 0, t1 = best; const px = ax - o.x, pz = az - o.z;
      const slab = (q: number, d: number, lo: number, hi: number) => { if (Math.abs(d) < 1e-9) { if (q < lo || q > hi) t1 = -1; return; } let u = (lo - q) / d, v = (hi - q) / d; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; };
      slab(px * o.c - pz * o.s, dx * o.c - dz * o.s, -o.hw, o.hw); if (t0 > t1) continue; slab(px * o.s + pz * o.c, dx * o.s + dz * o.c, -o.hd, o.hd); if (t0 > t1) continue; slab(ay, dy, o.y0, o.y1); if (t0 > t1) continue; best = t0;
    }
  }
  return best;
}
