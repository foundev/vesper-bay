export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Frame-rate independent smoothing factor. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const TAU = Math.PI * 2;
/** Shortest signed difference b - a between two angles. */
export function angDiff(a: number, b: number) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
export const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
/** Heading convention: forward = (sin h, cos h), right = (-cos h, sin h) on the x/z plane. */
export const headingTo = (ax: number, az: number, bx: number, bz: number) => Math.atan2(bx - ax, bz - az);

export function seeded(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rnd = (a = 1, b?: number) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = <T>(list: readonly T[], r: () => number = Math.random): T => list[Math.floor(r() * list.length)];
export const money = (n: number) => '$' + Math.floor(n).toLocaleString('en-US');
