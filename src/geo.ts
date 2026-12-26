import * as THREE from 'three';

const tmp = new THREE.Color();

/**
 * Collects many primitives into one vertex-coloured, flat-shaded buffer,
 * so a whole neighbourhood costs a single draw call.
 */
export class Geo {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = [];
  private fx = 0; private fz = 0; private c = 1; private s = 0; private fy = 0;

  /** Local frame: following primitives are placed at (x, z), rotated by h (local +z = front). */
  frame(x = 0, z = 0, h = 0, y = 0) { this.fy = y; this.fx = x; this.fz = z; this.c = Math.cos(h); this.s = Math.sin(h); return this; }

  private v(x: number, y: number, z: number, n: number[], r: number, g: number, b: number, u: number, w: number) {
    const { c, s } = this;
    this.pos.push(this.fx + x * c + z * s, y + this.fy, this.fz - x * s + z * c);
    this.nor.push(n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c);
    this.col.push(r, g, b); this.uv.push(u, w);
  }

  /** Counter-clockwise quad. `shade` multiplies the colour of the first two vertices (fake ground occlusion). */
  quad(a: number[], b: number[], c: number[], d: number[], color: number, uv = [0, 0, 0, 0, 0, 0, 0, 0], shade = 1) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map(q => q / l);
    tmp.set(color); const { r, g, b: bl } = tmp;
    const put = (p: number[], i: number, k: number) => this.v(p[0], p[1], p[2], n, r * k, g * k, bl * k, uv[i * 2], uv[i * 2 + 1]);
    put(a, 0, shade); put(b, 1, shade); put(c, 2, 1);
    put(a, 0, shade); put(c, 2, 1); put(d, 3, 1);
  }

  /** Box whose top can be a different size and shifted along z. `y` is the base. `cell` enables facade UVs. */
  prism(x: number, y: number, z: number, wb: number, lb: number, wt: number, lt: number, h: number, color: number, o: { dz?: number; cell?: number; shade?: number; top?: number; noTop?: boolean } = {}) {
    const dz = o.dz ?? 0, t = y + h, sh = o.shade ?? 1;
    const B = [[x - wb / 2, y, z - lb / 2], [x + wb / 2, y, z - lb / 2], [x + wb / 2, y, z + lb / 2], [x - wb / 2, y, z + lb / 2]];
    const T = [[x - wt / 2, t, z + dz - lt / 2], [x + wt / 2, t, z + dz - lt / 2], [x + wt / 2, t, z + dz + lt / 2], [x - wt / 2, t, z + dz + lt / 2]];
    const face = (i: number, j: number, len: number) => {
      let uv: number[] | undefined;
      if (o.cell) { const n = Math.max(1, Math.round(len / o.cell)) / 4, m = Math.max(1, Math.round(h / o.cell)) / 4; uv = [0, 0, n, 0, n, m, 0, m]; }
      this.quad(B[i], B[j], T[j], T[i], color, uv, sh);
    };
    face(3, 2, wb); face(2, 1, lb); face(1, 0, wb); face(0, 3, lb);
    if (!o.noTop) this.quad(T[3], T[2], T[1], T[0], o.top ?? color);
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, o: { cell?: number; shade?: number; top?: number; noTop?: boolean } = {}) {
    this.prism(x, y, z, w, d, w, d, h, color, o);
  }
  /** Merge a three.js primitive. */
  add(g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const n = g.index ? g.toNonIndexed() : g.clone();
    n.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    n.computeVertexNormals();
    const p = n.attributes.position, q = n.attributes.normal; tmp.set(color); const { r, g: gg, b } = tmp;
    for (let i = 0; i < p.count; i++) this.v(p.getX(i), p.getY(i), p.getZ(i), [q.getX(i), q.getY(i), q.getZ(i)], r, gg, b, 0, 0);
    n.dispose(); g.dispose();
  }
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, color: number, seg = 8) {
    this.add(new THREE.CylinderGeometry(r1, r0, h, seg), color, x, y + h / 2, z);
  }
  /** Square bar between two points: cables, girders, handrails. */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number, color: number) {
    const d = new THREE.Vector3(bx - ax, by - ay, bz - az), l = d.length(), g = new THREE.BoxGeometry(t, t, l).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize())); this.add(g, color, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  }
  /** Flat ground rectangle. */
  flat(x: number, z: number, w: number, d: number, y: number, color: number) {
    this.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], color);
  }
  get empty() { return !this.pos.length; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}
