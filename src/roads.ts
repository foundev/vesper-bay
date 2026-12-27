// The road network: one graph for traffic, police and GPS, plus the raised surfaces ("decks") that cars drive on.
import * as THREE from 'three';
import { COLS, D, HX, HZ, JETTIES, RAMPS, ROWS, SUPER, X, Z } from './config';
import { addSolid } from './collide';
import { SEA, carve, press, cityH, gridH, inCity, kerbAt, landH } from './terrain';
import { clamp, lerp } from './math';

export interface V3 { x: number; y: number; z: number }
export type Kind = 'street' | 'road' | 'lane' | 'freeway' | 'ramp' | 'bridge' | 'pier' | 'stunt';
export interface Edge { id: number; a: number; b: number; p: V3[]; cum: number[]; len: number; hw: number; lanes: number[]; kind: Kind; one: boolean; v: number; ra: number; rb: number; park: number; name: string }
export interface Node { x: number; y: number; z: number; out: { e: number; dir: 1 | -1 }[]; sig: boolean; r: number }
export const nodes: Node[] = [], edges: Edge[] = [];
interface Seg { ax: number; ay: number; az: number; bx: number; by: number; bz: number; hw: number; e: Edge; stamp: number }
export const segs: Seg[] = []; const segGrid = new Map<number, Seg[]>(), SC = 16, sk = (i: number, j: number) => (i + 200) * 1000 + j + 200;
let stamp = 0;

const addNode = (x: number, z: number, y = NaN) => { nodes.push({ x, y, z, out: [], sig: false, r: 8 }); return nodes.length - 1; };
function addEdge(a: number, b: number, p: V3[], hw: number, lanes: number[], kind: Kind, v: number, o: Partial<Edge> = {}) {
  const cum = [0]; for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
  const e: Edge = { id: edges.length, a, b, p, cum, len: cum[cum.length - 1], hw, lanes, kind, one: false, v, ra: hw + 3, rb: hw + 3, park: 0, name: '', ...o }; edges.push(e); nodes[a].out.push({ e: e.id, dir: 1 }); if (!e.one) nodes[b].out.push({ e: e.id, dir: -1 }); return e;
}
const spline = (pts: [number, number][], closed = false, step = 8): V3[] => { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed, 'centripetal'); const n = Math.max(2, Math.round(c.getLength() / step)); const o = c.getSpacedPoints(n).map(q => ({ x: q.x, y: 0, z: q.z })); if (closed) o.pop(); return o; };

/** Position and direction at distance s along an edge (a to b). */
export const at = (e: Edge, s: number, o = { x: 0, y: 0, z: 0, dx: 0, dz: 1 }) => {
  s = clamp(s, 0, e.len); let i = 1; if (e.p.length > 12) { let lo = 1, hi = e.p.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (e.cum[m] < s) lo = m + 1; else hi = m; } i = lo; } else while (i < e.p.length - 1 && e.cum[i] < s) i++;
  const a = e.p[i - 1], b = e.p[i], l = e.cum[i] - e.cum[i - 1] || 1, t = (s - e.cum[i - 1]) / l; o.x = lerp(a.x, b.x, t); o.z = lerp(a.z, b.z, t); o.y = e.kind === 'street' ? cityH(o.x, o.z) : lerp(a.y, b.y, t); o.dx = (b.x - a.x) / l; o.dz = (b.z - a.z) / l; return o;
};
/** Distance along the edge closest to a point; only looks near `guess` when one is given. */
export function project(e: Edge, x: number, z: number, guess = -1) {
  let best = 1e9, bs = 0; for (let i = 1; i < e.p.length; i++) {
    if (guess >= 0 && (e.cum[i] < guess - 24 || e.cum[i - 1] > guess + 32)) continue; const a = e.p[i - 1], b = e.p[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1), d = (a.x + dx * t - x) ** 2 + (a.z + dz * t - z) ** 2; if (d < best) { best = d; bs = e.cum[i - 1] + Math.sqrt(l2) * t; }
  } return bs;
}

/* ------------------------------------------------------------------ surfaces */

/** Height of the highest drivable surface at (x, z) that isn't above `ref` (so you stay under a bridge when you're under it). */
/** Rooms sit far beneath their own front doors, one level apart, so the map, radar and police still know where you are. */
export const DEEP = -80, below = (y: number) => y < -40, roomFloor = (ref: number) => DEEP - 10 * Math.max(0, Math.round((DEEP + 2 - ref) / 10));
export function surfaceY(x: number, z: number, ref = 1e9) {
  if (below(ref)) return roomFloor(ref);
  let y = landH(x, z); if (ref > 1e8 && y > SEA) ref = y + 0.9;      // unspecified means street level, or the deck when there's only water below
  const l = segGrid.get(sk(Math.floor(x / SC), Math.floor(z / SC))); if (!l) return y;
  for (const s of l) { const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz, t = ((x - s.ax) * dx + (z - s.az) * dz) / l2; if (t < -0.04 || t > 1.04) continue; const lat = Math.abs((x - s.ax) * dz - (z - s.az) * dx) / Math.sqrt(l2); if (lat > s.hw) continue; const q = s.ay + (s.by - s.ay) * clamp(t, 0, 1); if (q > y && q <= ref + 1.15) y = q; }
  return y;
}
export const floorY = (x: number, z: number, ref = 1e9) => { if (below(ref)) return roomFloor(ref); const b = landH(x, z), y = surfaceY(x, z, ref); return y > b + 0.01 ? y : b + kerbAt(x, z); };
/** Is any road surface within `pad` of this point? */
export function onRoad(x: number, z: number, pad: number, skip?: Edge, minY = -99) {
  stamp++; const R = Math.ceil(pad / SC); for (let i = Math.floor(x / SC) - R; i <= Math.floor(x / SC) + R; i++) for (let j = Math.floor(z / SC) - R; j <= Math.floor(z / SC) + R; j++) for (const s of segGrid.get(sk(i, j)) ?? []) {
    if (s.stamp === stamp || s.e === skip) continue; s.stamp = stamp; if (s.ay < minY) continue; const dx = s.bx - s.ax, dz = s.bz - s.az, t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz), 0, 1); if (Math.hypot(s.ax + dx * t - x, s.az + dz * t - z) < s.hw + pad) return s;
  } return null;
}
function deck(e: Edge) { for (let i = 1; i < e.p.length; i++) { const a = e.p[i - 1], b = e.p[i], s: Seg = { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, hw: e.hw, e, stamp: 0 }; segs.push(s); const r = e.hw + 1; for (let u = Math.floor((Math.min(a.x, b.x) - r) / SC); u <= Math.floor((Math.max(a.x, b.x) + r) / SC); u++) for (let v = Math.floor((Math.min(a.z, b.z) - r) / SC); v <= Math.floor((Math.max(a.z, b.z) + r) / SC); v++) { const k = sk(u, v), l = segGrid.get(k); if (l) l.push(s); else segGrid.set(k, [s]); } } }

/* ------------------------------------------------------------------ city streets */

const gid = (i: number, j: number) => j * (COLS + 1) + i;
for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) addNode(X[i], Z[j], cityH(X[i], Z[j]));
const lanesFor = (h: number) => (h === 20 ? [3.7, 7.3] : h >= 10 ? [2.7, 6.1] : [h === 7 ? 2.5 : 2.9]);
const inside = (i: number, j: number, vertical: boolean) => SUPER.some(s => (vertical ? i > s.c0 && i <= s.c1 && j >= s.r0 && j <= s.r1 : j > s.r0 && j <= s.r1 && i >= s.c0 && i <= s.c1));
for (let i = 0; i <= COLS; i++) for (let j = 0; j < ROWS; j++) if (!inside(i, j, true)) addEdge(gid(i, j), gid(i, j + 1), [{ x: X[i], y: 0, z: Z[j] }, { x: X[i], y: 0, z: Z[j + 1] }], HX[i], lanesFor(HX[i]), 'street', HX[i] >= 10 ? 14 : 11, { ra: HZ[j] + 3.6, rb: HZ[j + 1] + 3.6, park: HX[i] === 20 ? 0 : HX[i] - 1.2 });
for (let j = 0; j <= ROWS; j++) for (let i = 0; i < COLS; i++) if (!inside(i, j, false)) addEdge(gid(i, j), gid(i + 1, j), [{ x: X[i], y: 0, z: Z[j] }, { x: X[i + 1], y: 0, z: Z[j] }], HZ[j], lanesFor(HZ[j]), 'street', HZ[j] >= 10 ? 14 : 11, { ra: HX[i] + 3.6, rb: HX[i + 1] + 3.6, park: HZ[j] === 20 ? 0 : HZ[j] - 1.2 });
for (const n of nodes) n.sig = n.out.length >= 3;

/* ------------------------------------------------------------------ country roads */

// The freeway's line comes first: land beneath it is graded before other roads read their heights
const mid = spline([[-95, 262], [-50, 267], [40, 267], [160, 267], [290, 267], [330, 267], [364, 260], [392, 238], [406, 206], [409, 170], [409, 80], [409, 0], [409, -90], [409, -180], [407, -260], [392, -330], [350, -382], [280, -404], [194, -406], [90, -404], [0, -396], [-70, -366], [-116, -310], [-132, -230], [-133, -140], [-131, -20], [-129, 100], [-128, 180], [-119, 232]], true);
export const ring = mid; const RN = mid.length;
const tan = (i: number) => { const a = mid[(i - 1 + RN) % RN], b = mid[(i + 1) % RN], l = Math.hypot(b.x - a.x, b.z - a.z); return [(b.x - a.x) / l, (b.z - a.z) / l]; };
mid.forEach(q => { q.y = 11.5; if (q.z < -200) q.y = 16; if (q.x < -100) q.y = 11.5 + 7 * Math.exp(-(((q.z + 60) / 110) ** 2)); });
for (let k = 0; k < 6; k++) { const c = mid.map(q => q.y); mid.forEach((q, i) => (q.y = (c[(i - 1 + RN) % RN] + 2 * c[i] + c[(i + 1) % RN]) / 4)); }
carve(mid, 11, 'under');


const soft = (x: number, z: number) => { let t = 0; for (let i = 0; i < 9; i++) t += gridH(x + (i % 3 - 1) * 14, z + (Math.floor(i / 3) - 1) * 14); return Math.max(1.6, t / 9); };
const N: Record<string, number> = {}; const named = (k: string, x: number, z: number, y?: number) => (N[k] = addNode(x, z, y ?? soft(x, z)));
/** A road through the listed points whose height follows the land, evened out the way a real grade is. */
function road(a: number, mid: [number, number][], b: number, hw: number, kind: Kind, v: number, o: Partial<Edge> = {}, win = 6) {
  const A = nodes[a], B = nodes[b], p = spline([[A.x, A.z], ...mid, [B.x, B.z]]), h = p.map(q => soft(q.x, q.z)); let g = h; for (let k = 0; k < 3; k++) g = g.map((_, i) => { let t = 0, n = 0; for (let j = Math.max(0, i - win); j <= Math.min(g.length - 1, i + win); j++) { t += g[j]; n++; } return t / n; });
  const e0 = A.y - g[0], e1 = B.y - g[g.length - 1]; p.forEach((q, i) => (q.y = g[i] + lerp(e0, e1, i / (p.length - 1)))); return addEdge(a, b, p, hw, [hw >= 7 ? 3 : hw * 0.45], kind, v, o);
}
function span(a: number, mid: [number, number][], b: number, hw: number, top: number, v: number, name: string) {
  const A = nodes[a], B = nodes[b], p = spline([[A.x, A.z], ...mid, [B.x, B.z]]); p.forEach((q, i) => { const t = i / (p.length - 1), arch = Math.min(1, Math.min(t, 1 - t) * 2.1); q.y = Math.max(lerp(A.y, B.y, t), lerp(lerp(A.y, B.y, t), top, arch * arch * (3 - 2 * arch))); }); return addEdge(a, b, p, hw, [hw * 0.45], 'bridge', v, { name, ra: a < gid(COLS, ROWS) + 1 ? 14 : hw + 3 });
}

named('iron', 194, -190); named('north', 194, -452); named('south', 194, -352); named('eastK', 560, -322); named('gate', 650, -352); named('term', 930, -364);
named('w1', -50, -232); named('w2', -330, -392); named('r0', -60, -478); named('r3', -432, -700); named('summit', -345, -812); named('m1', 194, -524); named('m2', 196, -696); named('m3', 352, -590); named('m4', 330, -684); named('m5', 60, -596); named('m6', 66, -676); named('cul', 446, -604); named('run', 520, -584);
named('pE', -262, 392, 2.6); named('pS', -402, 440); named('pW', -574, 330); named('pN', -466, 214); named('pNE', -330, 236); named('pC', -432, 330);
const G7 = 7, R = (a: string, mid: [number, number][], b: string, hw = G7, v = 14, o: Partial<Edge> = {}, win = 6) => road(N[a], mid, N[b], hw, hw < 5 ? 'lane' : 'road', v, o, win);
R('iron', [[194, -270]], 'south'); R('south', [[194, -402]], 'north'); R('north', [], 'm1'); R('m1', [[208, -610]], 'm2', 7, 13);
R('iron', [[330, -222], [450, -262]], 'eastK', 7, 17, { name: 'Coast Road' }); R('eastK', [[600, -324]], 'gate'); R('gate', [[760, -358]], 'term'); R('south', [[300, -338], [420, -322]], 'eastK');
R('iron', [[90, -206]], 'w1', 7, 17, { name: 'Coast Road' }); R('w1', [[-140, -232], [-250, -300]], 'w2', 7, 17, { name: 'Coast Road' }); R('north', [[90, -456]], 'r0', 7, 15); R('w1', [[-24, -340]], 'r0', 6, 13);
R('r0', [[-150, -494], [-236, -548], [-196, -622], [-262, -690], [-360, -640]], 'r3', 6, 13, { name: 'Ridge Road' }, 9); R('r3', [[-452, -772], [-396, -826]], 'summit', 5.5, 11, { name: 'Ridge Road' }, 7);
R('r3', [[-545, -676], [-584, -560], [-500, -452], [-410, -470]], 'w2', 6, 14, { name: 'Ridge Road' }, 9); R('r0', [[-190, -440]], 'w2', 6, 14, {}, 8);
R('m1', [[278, -520], [336, -546]], 'm3', 6, 11); R('m3', [[368, -640]], 'm4', 6, 11); R('m4', [[270, -712]], 'm2', 6, 11); R('m1', [[120, -530], [76, -552]], 'm5', 6, 11); R('m5', [[44, -636]], 'm6', 6, 11); R('m6', [[120, -716]], 'm2', 6, 11); R('m3', [], 'cul', 5.5, 9); R('m4', [[430, -676]], 'run', 7, 15); R('run', [[508, -450]], 'eastK', 7, 15); R('m6', [[-20, -640], [-20, -540]], 'r0', 6, 12); R('m5', [[130, -606]], 'm1', 5.5, 9);
R('pE', [[-320, 436]], 'pS', 5, 10); R('pS', [[-510, 420]], 'pW', 5, 10); R('pW', [[-548, 246]], 'pN', 5, 10); R('pN', [[-396, 206]], 'pNE', 5, 10); R('pNE', [[-280, 300]], 'pE', 5, 10); R('pE', [[-350, 366]], 'pC', 3.8, 7); R('pC', [[-500, 340]], 'pW', 3.8, 7); R('pN', [[-452, 270]], 'pC', 3.8, 7); R('pC', [[-400, 390]], 'pS', 3.8, 7); R('pNE', [[-380, 280]], 'pC', 3.8, 7);
for (const e of edges) if (e.kind === 'road' || e.kind === 'lane') { carve(e.p, e.hw, 'meet'); }
for (const e of edges) if (e.kind === 'road' || e.kind === 'lane') for (const n of [e.a, e.b]) carve([nodes[n]], e.hw, 'meet');
for (let k = 0; k < 6; k++) for (const e of edges) if (e.kind === 'road' || e.kind === 'lane') for (let i = 1; i < e.p.length; i++) { const a = e.p[i - 1], b = e.p[i], l = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l; for (const t of [0, 0.5]) for (const w of [-1, -0.5, 0, 0.5, 1]) press(lerp(a.x, b.x, t) + nx * w * e.hw, lerp(a.z, b.z, t) + nz * w * e.hw, lerp(a.y, b.y, t) - 0.07); }
span(gid(3, 0), [[194, -30], [194, -100]], N.iron, 7.5, 8.5, 15, 'Iron Bridge'); span(gid(0, 6), [[-30, 407], [-140, 404]], N.pE, 6.5, 5, 15, 'Perla Causeway');

/* ------------------------------------------------------------------ the freeway: a stacked ring with ramps */

const FH = 5.25, OFF = 5.24, side = (dir: 1 | -1, i: number) => { const [dx, dz] = tan(i), q = mid[(i + RN) % RN]; return { x: q.x - dz * OFF * dir, y: q.y, z: q.z + dx * OFF * dir }; };
const way = { 1: mid.map((_, i) => side(1, i)), [-1]: mid.map((_, i) => side(-1, i)).reverse() } as Record<1 | -1, V3[]>;
const nearIdx = (l: V3[], x: number, z: number) => { let b = 1e9, k = 0; l.forEach((q, i) => { const d = Math.hypot(q.x - x, q.z - z); if (d < b) { b = d; k = i; } }); return k; };
interface RampSpec { way: 1 | -1; off: boolean; x: number; z: number; run: number; to: number; ends: [number, number][] }
const g = gid; const ramps: RampSpec[] = [
  { way: 1, off: true, x: -24, z: 272, run: 134, to: g(2, 4), ends: [] }, { way: 1, off: false, x: 350, z: 272, run: 132, to: g(3, 4), ends: [] },
  { way: -1, off: true, x: 350, z: 262, run: 132, to: g(3, 4), ends: [] }, { way: -1, off: false, x: -24, z: 262, run: 134, to: g(2, 4), ends: [] },
  { way: 1, off: true, x: 414, z: 222, run: 132, to: g(6, 1), ends: [] }, { way: 1, off: false, x: 414, z: -90, run: 132, to: g(6, 1), ends: [] },
  { way: -1, off: true, x: 404, z: -90, run: 132, to: g(6, 1), ends: [] }, { way: -1, off: false, x: 404, z: 222, run: 132, to: g(6, 1), ends: [] },
  { way: 1, off: true, x: 350, z: -388, run: 100, to: N.north, ends: [[214, -444]] }, { way: 1, off: false, x: 40, z: -404, run: 100, to: N.north, ends: [[172, -444]] },
  { way: -1, off: true, x: 40, z: -398, run: 100, to: N.south, ends: [[172, -364]] }, { way: -1, off: false, x: 350, z: -378, run: 100, to: N.south, ends: [[214, -364]] },
];
const cuts: Record<1 | -1, { i: number; node: number }[]> = { 1: [], [-1]: [] };
const made = ramps.map(s => { const l = way[s.way], i = nearIdx(l, s.x, s.z), n = addNode(l[i].x, l[i].z, l[i].y); nodes[n].r = 0; cuts[s.way].push({ i, node: n }); return { s, i, n }; });
for (const w of [1, -1] as const) { const l = way[w], c = cuts[w].sort((a, b) => a.i - b.i); c.forEach((q, k) => { const nx = c[(k + 1) % c.length], p: V3[] = []; for (let i = q.i; ; i = (i + 1) % l.length) { p.push(l[i]); if (i === nx.i && p.length > 1) break; } addEdge(q.node, nx.node, p, FH, [1.75 - 0.05, -1.75], 'freeway', 24, { one: true, ra: 0, rb: 0, name: 'Bayfront Freeway' }); }); }
for (const { s, i, n } of made) {
  const l = way[s.way], step = s.off ? 1 : -1, pts: [number, number][] = [], RW = 3.5; let d = 0, k = i;
  for (;;) { const q = l[(k + l.length) % l.length], q2 = l[(k + 1 + l.length) % l.length], a = Math.hypot(q2.x - q.x, q2.z - q.z) || 1, dx = (q2.x - q.x) / a, dz = (q2.z - q.z) / a, t = clamp(d / 40, 0, 1), o = 1.7 + (FH + RW + 0.25 - 1.7) * t * t * (3 - 2 * t); pts.push([q.x - dz * o, q.z + dx * o]); if (d >= s.run) break; const b = l[(k + step + l.length) % l.length]; d += Math.hypot(b.x - q.x, b.z - q.z); k += step; }
  pts.push(...s.ends); const p = spline(pts, false, 6); let len = 0; const acc = p.map((q, j) => (len += j ? Math.hypot(q.x - p[j - 1].x, q.z - p[j - 1].z) : 0)); const y0 = l[i].y, end = p[p.length - 1], y1 = s.ends.length ? nodes[s.to].y : landH(end.x, end.z);
  p.forEach((q, j) => { const t = clamp((acc[j] - 34) / (len - 34 - (s.ends.length ? 6 : 3)), 0, 1), f = t * 0.55 + t * t * (3 - 2 * t) * 0.45, fy = l[nearIdx(l, q.x, q.z)].y; q.y = Math.max(lerp(acc[j] < 40 ? fy : y0, y1, f), landH(q.x, q.z) + 0.04); });
  if (s.ends.length) carve(p.filter(q => q.y - gridH(q.x, q.z) < 2.2), RW, 'meet'); if (!s.off) p.reverse(); const rEnd = s.ends.length ? 10 : 0;
  if (s.off) addEdge(n, s.to, p, RW, [0], 'ramp', 14, { one: true, ra: 0, rb: rEnd }); else addEdge(s.to, n, p, RW, [0], 'ramp', 17, { one: true, ra: rEnd, rb: 0 });
}
// The pleasure pier and the beach steps are walkable decks that no traffic uses
export const extras: Edge[] = []; { const mk = (p: V3[], hw: number) => { const e = { id: -1, a: 0, b: 0, p, cum: [0], len: 1, hw, lanes: [], kind: 'pier' as Kind, one: false, v: 0, ra: 0, rb: 0, park: 0, name: '' }; for (let i = 1; i < p.length; i++) e.cum.push(e.cum[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z)); e.len = e.cum[e.cum.length - 1]; extras.push(e); };
  mk([{ x: 268, y: 0.2, z: D + 24 }, { x: 268, y: 1.4, z: D + 44 }, { x: 268, y: 1.4, z: D + 130 }], 9); for (const j of JETTIES) mk([{ x: j.x, y: Math.max(0.5, gridH(j.x, j.z0) + 0.1), z: j.z0 }, { x: j.x, y: 0.5, z: (j.z0 + j.z1) / 2 }, { x: j.x, y: 0.5, z: j.z1 }], 2.2);
  for (const r of RAMPS) { const s = Math.sin(r.h), c = Math.cos(r.h), y = landH(r.x, r.z) + kerbAt(r.x, r.z), p = [0, 4, 8, 12, 15].map(d => ({ x: r.x + s * d, y: y + 0.02 + r.rise * (d / 15) ** 1.35, z: r.z + c * d })); mk(p, 2.3); extras[extras.length - 1].kind = 'stunt'; addSolid(r.x + s * 14.6, r.z + c * 14.6, 4.4, 0.6, y - 1, y + r.rise - 0.75, r.h); }
  for (const x of [160, 400]) mk([{ x, y: 0.12, z: D + 24 }, { x, y: 0.12, z: D + 31 }, { x, y: gridH(x, D + 44) + 0.05, z: D + 44 }], 4); }
for (const e of edges) if (e.kind !== 'street') deck(e); for (const e of extras) deck(e);

/* ------------------------------------------------------------------ rails: solid, and skipped where two decks join */

export interface Rail { a: V3; b: V3; base0: number; base1: number; kind: Kind }
export const rails: Rail[] = [], walls: { x: number; z: number; h: number; w: number; y0: number; y1: number }[] = [];
for (const e of [...edges, ...extras]) {
  if (e.kind !== 'freeway' && e.kind !== 'ramp' && e.kind !== 'bridge' && e.kind !== 'pier') continue; let blocked = false; const down = e.kind === 'ramp' && e.p[0].y < e.p[e.p.length - 1].y; const L = e.p.length;
  for (let q = 1; q < L; q++) { const i = down ? L - q : q, a = e.p[i - 1], b = e.p[i], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2, h = Math.atan2(dx, dz);
    const clear = my - landH(mx, mz);
    if (e.kind === 'ramp' && !blocked && clear < 2.7 && clear > 0.8) { blocked = true; walls.push({ x: mx, z: mz, h, w: e.hw * 2, y0: my - clear - 0.3, y1: my - 0.55 }); addSolid(mx, mz, e.hw * 2, 0.6, my - clear - 0.5, my - 0.55, h); }
    if (clear < 0.55 && e.kind !== 'bridge') continue; if (e.kind === 'bridge' && inCity(mx, mz) && mx > -20 && mz > -20) continue;
    for (const s of [1, -1]) {
      const ox = mx - dz * s * (e.hw + 0.7), oz = mz + dx * s * (e.hw + 0.7); let join = false; for (const t of segGrid.get(sk(Math.floor(ox / SC), Math.floor(oz / SC))) ?? []) { if (t.e === e) continue; const ux = t.bx - t.ax, uz = t.bz - t.az, l2 = ux * ux + uz * uz, k = ((ox - t.ax) * ux + (oz - t.az) * uz) / l2; if (k < -0.05 || k > 1.05) continue; if (Math.abs((ox - t.ax) * uz - (oz - t.az) * ux) / Math.sqrt(l2) < t.hw - 0.1 && Math.abs(t.ay + (t.by - t.ay) * k - my) < 1.1) { join = true; break; } }
      if (join) continue; const w = e.hw - 0.12, ra = { x: a.x - dz * s * w, y: a.y, z: a.z + dx * s * w }, rb = { x: b.x - dz * s * w, y: b.y, z: b.z + dx * s * w }, low = clear < 3 && e.kind === 'ramp'; rails.push({ a: ra, b: rb, base0: low ? landH(ra.x, ra.z) - 0.4 : a.y - 0.75, base1: low ? landH(rb.x, rb.z) - 0.4 : b.y - 0.75, kind: e.kind });
      addSolid((ra.x + rb.x) / 2, (ra.z + rb.z) / 2, 0.36, l + 0.4, low ? landH(ra.x, ra.z) - 0.5 : Math.min(a.y, b.y) - 0.75, Math.max(a.y, b.y) + 1, h, true);
    } }
}

/* ------------------------------------------------------------------ route finding */

const into: { from: number; e: number; dir: 1 | -1 }[][] = nodes.map(() => []); edges.forEach(e => { into[e.b].push({ from: e.a, e: e.id, dir: 1 }); if (!e.one) into[e.a].push({ from: e.b, e: e.id, dir: -1 }); });
/** Travel time from every crossing to the target. */
export function field(tx: number, tz: number, ty = NaN) {
  const F = new Float32Array(nodes.length).fill(1e9), t = nearestLane(tx, tz, ty), e = edges[t.e]; if (t.dir > 0 || !e.one) F[e.a] = project(e, tx, tz) / e.v; if (!e.one) F[e.b] = (e.len - project(e, tx, tz)) / e.v;
  const done = new Uint8Array(nodes.length); for (;;) { let b = 1e9, k = -1; for (let i = 0; i < F.length; i++) if (!done[i] && F[i] < b) { b = F[i]; k = i; } if (k < 0) return { F, e: t.e, x: tx, z: tz }; done[k] = 1; for (const q of into[k]) { const c = b + edges[q.e].len / edges[q.e].v + 0.6; if (c < F[q.from]) F[q.from] = c; } }
}
export type Field = ReturnType<typeof field>;
/** Best way out of a crossing towards the field's target. */
export function best(n: number, F: Field, avoid = -1) { let b = 1e9, o = nodes[n].out[0]; for (const q of nodes[n].out) { const e = edges[q.e], far = q.dir > 0 ? e.b : e.a, c = (q.e === F.e ? project(e, F.x, F.z) / e.v * (q.dir > 0 ? 1 : 0) + (q.dir < 0 ? (e.len - project(e, F.x, F.z)) / e.v : 0) : e.len / e.v + F.F[far]) + (q.e === avoid ? 6 : 0); if (c < b) { b = c; o = q; } } return o; }

export interface Slot { x: number; y: number; z: number; e: number; dir: 1 | -1; s: number; h: number }
const slotGrid = new Map<number, Slot[]>(), LC = 40; export const laneSlots: Slot[] = [];
for (const e of edges) for (const dir of e.one ? [1] as const : [1, -1] as const) for (let s = Math.min(6, e.len / 3); s < e.len - 4; s += 14) { const q = at(e, s), o = e.lanes[0], sl: Slot = { x: q.x - q.dz * dir * o, y: q.y, z: q.z + q.dx * dir * o, e: e.id, dir, s: dir > 0 ? s : e.len - s, h: Math.atan2(q.dx * dir, q.dz * dir) }; laneSlots.push(sl); const k = sk(Math.floor(sl.x / LC), Math.floor(sl.z / LC)), l = slotGrid.get(k); if (l) l.push(sl); else slotGrid.set(k, [sl]); }
export function nearestLane(x: number, z: number, y = NaN, h = NaN): Slot {
  let b = 1e9, o = laneSlots[0]; const ci = Math.floor(x / LC), cj = Math.floor(z / LC); for (let R = 1; R < 16; R += 2) { for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) for (const s of slotGrid.get(sk(i, j)) ?? []) { let d = Math.hypot(s.x - x, s.z - z); if (y === y) d += Math.abs(s.y - y) * 4; if (h === h) d += (1 - Math.cos(s.h - h)) * 14; if (d < b) { b = d; o = s; } } if (b < R * LC) break; } return o;
}
export function slotsAround(x: number, z: number, r0: number, r1: number) { const o: Slot[] = [], n = Math.ceil(r1 / LC); for (let i = Math.floor(x / LC) - n; i <= Math.floor(x / LC) + n; i++) for (let j = Math.floor(z / LC) - n; j <= Math.floor(z / LC) + n; j++) for (const s of slotGrid.get(sk(i, j)) ?? []) { const d = Math.hypot(s.x - x, s.z - z); if (d > r0 && d < r1) o.push(s); } return o; }
/** Points to draw a GPS line through. */
export function gps(x: number, y: number, z: number, to: Field) {
  const s = nearestLane(x, z, y), e = edges[s.e], here = project(e, x, z), pts: number[][] = [[x, z]]; if (s.e === to.e || Math.hypot(x - to.x, z - to.z) < 40) return [...pts, [to.x, to.z]];
  const ca = e.one ? 1e9 : here / e.v + to.F[e.a], cb = (e.len - here) / e.v + to.F[e.b]; let n = ca < cb ? e.a : e.b; const push = (q: Edge, dir: number, s0: number, s1: number) => { const l = dir > 0 ? q.p.map((p, i) => [p.x, p.z, q.cum[i]]) : q.p.map((p, i) => [p.x, p.z, q.cum[i]]).reverse(); for (const [a, b, c] of l) if (c >= s0 && c <= s1) pts.push([a, b]); };
  push(e, ca < cb ? -1 : 1, ca < cb ? 0 : here, ca < cb ? here : e.len); for (let k = 0; k < 60; k++) { const o = best(n, to), q = edges[o.e]; if (o.e === to.e) { const m = project(q, to.x, to.z); push(q, o.dir, o.dir > 0 ? 0 : m, o.dir > 0 ? m : q.len); break; } push(q, o.dir, 0, q.len); n = o.dir > 0 ? q.b : q.a; if (to.F[n] <= 0.01) break; } pts.push([to.x, to.z]); return pts;
}
export const node = (k: string) => nodes[N[k]]; export { gid };
