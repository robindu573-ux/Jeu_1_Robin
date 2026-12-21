import * as THREE from 'three';

export interface Box {
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
  off?: boolean;
  tag?: unknown;
}
export const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, tag?: unknown): Box => ({
  x0: cx - sx / 2, y0: cy - sy / 2, z0: cz - sz / 2, x1: cx + sx / 2, y1: cy + sy / 2, z1: cz + sz / 2, tag,
});

/** Ensemble de boîtes rigides partageant un repère (position + lacet), éventuellement mobile. */
export class ColliderSet {
  boxes: Box[] = [];
  pos = new THREE.Vector3();
  yaw = 0;
  radius = Infinity;
  prevPos = new THREE.Vector3();
  prevYaw = 0;
  sync() { this.prevPos.copy(this.pos); this.prevYaw = this.yaw; }
  toLocal(p: THREE.Vector3, out: THREE.Vector3) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), x = p.x - this.pos.x, z = p.z - this.pos.z;
    return out.set(x * c - z * s, p.y - this.pos.y, x * s + z * c);
  }
  toWorld(p: THREE.Vector3, out: THREE.Vector3) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), x = p.x, z = p.z;
    return out.set(x * c + z * s + this.pos.x, p.y + this.pos.y, -x * s + z * c + this.pos.z);
  }
  /** Applique à p le déplacement de l'ensemble depuis la dernière frame. */
  carry(p: THREE.Vector3) {
    const dy = this.yaw - this.prevYaw;
    const c = Math.cos(dy), s = Math.sin(dy), x = p.x - this.prevPos.x, z = p.z - this.prevPos.z;
    p.set(x * c + z * s + this.pos.x, p.y + this.pos.y - this.prevPos.y, -x * s + z * c + this.pos.z);
    return dy;
  }
}

export interface RayHit { dist: number; normal: THREE.Vector3; box: Box | null; }
const L = new THREE.Vector3(), D = new THREE.Vector3();

export class Physics {
  sets: ColliderSet[] = [];
  /** Hauteur du sol (fond marin / île) ; -Infinity si aucun. */
  ground: (x: number, z: number) => number = () => -Infinity;

  /** Résout un cylindre vertical (pieds en pos). */
  resolve(pos: THREE.Vector3, vel: THREE.Vector3, r: number, h: number, step: number) {
    const res = { grounded: null as ColliderSet | 'ground' | null, wallTop: -Infinity, hitWall: false };
    for (const set of this.sets) {
      if (Math.hypot(pos.x - set.pos.x, pos.z - set.pos.z) > set.radius) continue;
      set.toLocal(pos, L);
      let moved = false;
      for (let it = 0; it < 2; it++) for (const b of set.boxes) {
        if (b.off || L.y >= b.y1 || L.y + h <= b.y0) continue;
        const cx = Math.max(b.x0, Math.min(L.x, b.x1)), cz = Math.max(b.z0, Math.min(L.z, b.z1));
        let dx = L.x - cx, dz = L.z - cz;
        const d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (b.y1 - L.y <= step && vel.y <= 0.01) {
          L.y = b.y1; vel.y = 0; res.grounded = set; moved = true;
          continue;
        }
        if (b.y0 > L.y + h * 0.6) {
          L.y = b.y0 - h; if (vel.y > 0) vel.y = 0; moved = true;
          continue;
        }
        if (d > 1e-5) { const k = (r - d) / d; dx *= k; dz *= k; } else {
          const o = [L.x - b.x0 + r, b.x1 - L.x + r, L.z - b.z0 + r, b.z1 - L.z + r];
          const m = Math.min(...o), i = o.indexOf(m);
          dx = i === 0 ? -m : i === 1 ? m : 0; dz = i === 2 ? -m : i === 3 ? m : 0;
        }
        L.x += dx; L.z += dz; moved = true; res.hitWall = true;
        res.wallTop = Math.max(res.wallTop, b.y1 + set.pos.y);
      }
      if (moved) set.toWorld(L, pos);
    }
    const g = this.ground(pos.x, pos.z);
    if (pos.y <= g + (vel.y <= 0 ? 0.04 : 0)) { pos.y = Math.max(pos.y, g); if (vel.y < 0) vel.y = 0; res.grounded ??= 'ground'; }
    return res;
  }

  /** Repousse une sphère hors des obstacles ; renvoie vrai si contact. */
  sphere(p: THREE.Vector3, r: number, useGround = true) {
    let hit = false;
    for (const set of this.sets) {
      if (Math.hypot(p.x - set.pos.x, p.z - set.pos.z) > set.radius + r) continue;
      set.toLocal(p, L);
      let m = false;
      for (const b of set.boxes) {
        if (b.off) continue;
        const dx = L.x - Math.max(b.x0, Math.min(L.x, b.x1)), dy = L.y - Math.max(b.y0, Math.min(L.y, b.y1)), dz = L.z - Math.max(b.z0, Math.min(L.z, b.z1));
        const d = Math.hypot(dx, dy, dz);
        if (d >= r) continue;
        if (d < 1e-5) { L.y = b.y1 + r; } else { const k = (r - d) / d; L.x += dx * k; L.y += dy * k; L.z += dz * k; }
        m = true;
      }
      if (m) { set.toWorld(L, p); hit = true; }
    }
    if (useGround) { const g = this.ground(p.x, p.z) + r; if (p.y < g) { p.y = g; hit = true; } }
    return hit;
  }

  ray(o: THREE.Vector3, d: THREE.Vector3, max: number, useGround = true): RayHit | null {
    let best = max, hit: RayHit | null = null;
    for (const set of this.sets) {
      set.toLocal(o, L);
      const c = Math.cos(set.yaw), s = Math.sin(set.yaw);
      D.set(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
      for (const b of set.boxes) {
        if (b.off) continue;
        let t0 = 0, t1 = best, ax = -1, sg = 0;
        const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1], oo = [L.x, L.y, L.z], dd = [D.x, D.y, D.z];
        let ok = true;
        for (let i = 0; i < 3 && ok; i++) {
          if (Math.abs(dd[i]) < 1e-9) { if (oo[i] < lo[i] || oo[i] > hi[i]) ok = false; continue; }
          let a = (lo[i] - oo[i]) / dd[i], e = (hi[i] - oo[i]) / dd[i], sn = -1;
          if (a > e) { [a, e] = [e, a]; sn = 1; }
          if (a > t0) { t0 = a; ax = i; sg = sn; }
          t1 = Math.min(t1, e);
          if (t0 > t1) ok = false;
        }
        if (!ok || ax < 0 || t0 >= best) continue;
        best = t0;
        const n = new THREE.Vector3().setComponent(ax, sg);
        hit = { dist: t0, normal: new THREE.Vector3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c), box: b };
      }
    }
    if (useGround && this.ground(o.x, o.z) > -Infinity) {
      const st = 0.6;
      for (let t = 0; t < best; t += st) {
        const e = Math.min(t + st, best);
        if (o.y + d.y * e < this.ground(o.x + d.x * e, o.z + d.z * e)) {
          let a = t, b = e;
          for (let i = 0; i < 5; i++) { const m = (a + b) / 2; if (o.y + d.y * m < this.ground(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
          const x = o.x + d.x * a, z = o.z + d.z * a, g = this.ground(x, z);
          return { dist: a, normal: new THREE.Vector3(g - this.ground(x + 0.5, z), 0.5, g - this.ground(x, z + 0.5)).normalize(), box: null };
        }
      }
    }
    return hit;
  }
  clear(a: THREE.Vector3, b: THREE.Vector3) {
    const d = b.clone().sub(a), l = d.length();
    return l < 0.01 || !this.ray(a, d.divideScalar(l), l);
  }
}
