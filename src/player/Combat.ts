import * as THREE from 'three';
import type { Game } from '../Game';
import { model } from '../core/Assets';

export type HitKind = 'harpoon' | 'plasma' | 'knife' | 'bolt' | 'turret' | 'scatter' | 'torpedo' | 'arc' | 'shock';
export interface Target { pos: THREE.Vector3; radius: number; alive: boolean; team: 'foe' | 'friend' | 'prop'; hurt(dmg: number, kind: HitKind, at: THREE.Vector3, dir: THREE.Vector3): void; }
interface Shot { kind: HitKind; o: THREE.Object3D; p: THREE.Vector3; v: THREE.Vector3; dmg: number; life: number; foe: boolean; trail: number; }

const glow = (c: number, k: number, r: number, l: number) => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 8).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }));
  return m;
};

/** Projectiles, impacts et cibles — commun au joueur, aux ennemis et aux tourelles. */
export class Combat {
  targets = new Set<Target>();
  private shots: Shot[] = [];
  private stuck: { o: THREE.Object3D; t: number }[] = [];
  private proto = { plasma: glow(0x3fd8ff, 7, 0.035, 0.34), bolt: glow(0xff4a1c, 7, 0.05, 0.3), turret: glow(0x6ff0ff, 6, 0.045, 0.6), scatter: glow(0xffc060, 6, 0.016, 0.16), shock: glow(0xffd23c, 7, 0.06, 0.34) };
  private arcs: { a: THREE.Vector3; b: THREE.Vector3; t: number; w: number }[] = []; private arcMesh: THREE.InstancedMesh; private arcT = 0;
  private d = new THREE.Vector3(); private c = new THREE.Vector3();
  constructor(private g: Game) {
    this.arcMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 5, 8) }), 260);
    this.arcMesh.count = 0; this.arcMesh.frustumCulled = false; g.scene.add(this.arcMesh);
  }
  /** Éclair entre deux points, pendant t secondes. */
  arc(a: THREE.Vector3, b: THREE.Vector3, t = 0.14, w = 0.02) { this.arcs.push({ a: a.clone(), b: b.clone(), t, w }); this.arcT = 0; }
  private drawArcs(dt: number) {
    this.arcs = this.arcs.filter((k) => (k.t -= dt) > 0);
    if (!this.arcs.length) { this.arcMesh.count = 0; return; }
    if ((this.arcT -= dt) > 0) return; this.arcT = 0.045; // le tracé change une vingtaine de fois par seconde
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), S = new THREE.Vector3(), mid = new THREE.Vector3(), d = new THREE.Vector3(); let n = 0;
    const seg = (p: THREE.Vector3, q: THREE.Vector3, w: number) => { if (n >= 260) return; d.copy(q).sub(p); const l = d.length() || 1e-3; Q.setFromUnitVectors(Z, d.divideScalar(l)); this.arcMesh.setMatrixAt(n++, M.compose(mid.copy(p).add(q).multiplyScalar(0.5), Q, S.set(w, w, l))); };
    for (const k of this.arcs) {
      const L = k.a.distanceTo(k.b), N = Math.min(16, Math.max(4, Math.round(L * 1.6))), j = Math.min(L * 0.07, 2.2); let p = k.a.clone();
      for (let i = 1; i <= N; i++) {
        const q = k.a.clone().lerp(k.b, i / N); if (i < N) q.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(j * 2));
        seg(p, q, k.w); if (i < N && Math.random() < 0.25) seg(q, q.clone().add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.7, Math.random() - 0.5).multiplyScalar(j * 4)), k.w * 0.45); p = q;
      }
    }
    this.arcMesh.count = n; this.arcMesh.instanceMatrix.needsUpdate = true;
  }

  fire(kind: HitKind, p: THREE.Vector3, dir: THREE.Vector3, speed: number, dmg: number, foe = false) {
    const solid = kind === 'harpoon' || kind === 'torpedo', o = solid ? model(kind === 'harpoon' ? 'harpoon_bolt' : 'torp') : this.proto[kind as 'plasma'].clone();
    o.traverse((c) => (c.castShadow = false));
    o.position.copy(p); o.lookAt(p.clone().sub(dir));
    if (!solid) o.lookAt(p.clone().add(dir));
    this.g.scene.add(o);
    this.shots.push({ kind, o, p: p.clone(), v: dir.clone().multiplyScalar(speed), dmg, life: 4, foe, trail: 0 });
  }
  /** Intersection segment / sphère : distance ou -1. */
  segHit(p: THREE.Vector3, d: THREE.Vector3, len: number, t: Target, grow = 0) {
    this.c.copy(t.pos).sub(p);
    const b = this.c.dot(d), r = t.radius + grow, q = this.c.lengthSq() - r * r;
    if (q < 0) return 0;
    const disc = b * b - q;
    if (disc < 0) return -1;
    const h = b - Math.sqrt(disc);
    return h >= 0 && h <= len ? h : -1;
  }
  melee(p: THREE.Vector3, dir: THREE.Vector3, range: number, dmg: number): 'flesh' | 'wall' | null {
    const w = this.g.phys.ray(p, dir, range);
    let best: Target | null = null, bd = w ? w.dist + 0.25 : range;
    for (const t of this.targets) { if (!t.alive || t.team === 'friend') continue; const h = this.segHit(p, dir, range, t, 0.25); if (h >= 0 && h < bd) { best = t; bd = h; } }
    if (best) { best.hurt(dmg, 'knife', p.clone().addScaledVector(dir, bd + 0.1), dir); return 'flesh'; }
    if (w) { this.g.fx.sparks(p.clone().addScaledVector(dir, w.dist), w.normal, 8, [1, 0.7, 0.4], this.g.isWet(p)); return 'wall'; }
    return null;
  }
  update(dt: number) {
    const g = this.g; this.drawArcs(dt);
    this.shots = this.shots.filter((s) => {
      s.life -= dt;
      const wet = g.isWet(s.p);
      if (s.kind === 'harpoon') { s.v.y -= (wet ? 1.6 : 7) * dt; s.v.multiplyScalar(Math.exp(-(wet ? 0.55 : 0.05) * dt)); s.o.lookAt(s.p.clone().sub(s.v)); }
      else if (s.kind === 'torpedo') { s.v.y -= (wet ? 0 : 4) * dt; s.o.lookAt(s.p.clone().sub(s.v)); s.o.rotateZ(s.life * 9); }
      else if (s.kind === 'scatter') s.dmg *= Math.exp(-(wet ? 5 : 3.2) * dt); // efficace de près seulement
      else if (wet && s.kind === 'plasma') s.dmg *= Math.exp(-1.4 * dt); // le plasma se dissipe dans l'eau
      const sp = s.v.length(), len = sp * dt;
      this.d.copy(s.v).divideScalar(sp || 1);
      const w = g.phys.ray(s.p, this.d, len);
      let bd = w ? w.dist : len, hit: Target | null = null;
      for (const t of this.targets) {
        if (!t.alive || (s.foe ? t.team !== 'friend' : t.team === 'friend')) continue;
        const h = this.segHit(s.p, this.d, len, t, 0.05);
        if (h >= 0 && h <= bd) { bd = h; hit = t; }
      }
      s.p.addScaledVector(this.d, bd);
      s.o.position.copy(s.p);
      if ((s.trail -= len) < 0) {
        s.trail = 0.9;
        if (s.kind === 'harpoon') { if (wet) g.fx.bubbles(s.p, 2, 0.08); }
        else if (s.kind === 'torpedo') { if (wet) g.fx.bubbles(s.p, 4, 0.12); else g.fx.smoke(s.p, 1, 0.1, [0.6, 0.6, 0.6]); }
        else if (s.kind !== 'scatter') g.fx.emit(0, s.p, new THREE.Vector3(), { life: 0.16, size: 0.22, color: s.kind === 'shock' ? [1, 0.8, 0.2] : s.foe ? [1, 0.25, 0.08] : [0.2, 0.75, 1], a: 0.6 });
      }
      const col: [number, number, number] = s.kind === 'harpoon' || s.kind === 'scatter' ? [1, 0.75, 0.4] : s.foe ? [1, 0.35, 0.12] : [0.35, 0.85, 1];
      if (s.kind === 'torpedo' && (hit || w || s.life <= 0)) { this.blast(s.p, s.dmg, this.d); s.o.removeFromParent(); return false; }
      if (hit) {
        const own = hit.team === 'prop' || s.foe;
        hit.hurt(s.dmg, s.kind, s.p, this.d);
        g.fx.sparks(s.p, this.d.clone().negate(), own ? 6 : 10, col, wet);
        g.scene.remove(s.o); return false;
      }
      if (w) {
        g.fx.sparks(s.p, w.normal, 12, col, wet);
        g.audio.play(s.kind === 'harpoon' ? 'metal' : 'thud', 0.6 * g.falloff(s.p));
        if (s.kind === 'harpoon') { s.o.position.addScaledVector(this.d, -0.18); this.stuck.push({ o: s.o, t: 12 }); return false; }
        g.scene.remove(s.o); return false;
      }
      if (s.life <= 0) { g.scene.remove(s.o); return false; }
      return true;
    });
    this.stuck = this.stuck.filter((k) => { if ((k.t -= dt) > 0) return true; g.scene.remove(k.o); return false; });
  }
  /** Explosion : dégâts décroissants sur 5 m, derrière un mur on est à l'abri. */
  private blast(p: THREE.Vector3, dmg: number, dir: THREE.Vector3) {
    const g = this.g, R = 5, o = p.clone().addScaledVector(dir, -0.3);
    g.fx.explosion(p, g.isWet(p), 1.5); g.audio.play('explode', g.falloff(p)); g.player.shake = Math.min(1, g.player.shake + 0.7 * g.falloff(p));
    for (const t of [...this.targets]) {
      if (!t.alive || (t.team === 'friend' && t !== g.player.target)) continue;
      const v = t.pos.clone().sub(o), l = Math.max(0, v.length() - t.radius); if (l > R || (l > 1.2 && t.team !== 'prop' && !g.phys.clear(o, t.pos))) continue;
      const k = 1 - (l / R) * 0.75; t.hurt(t === g.player.target ? dmg * k * 0.16 : dmg * k, 'torpedo', t.pos.clone(), v.normalize());
    }
  }
  reset() { for (const s of [...this.shots, ...this.stuck]) g_remove(s.o); this.shots = []; this.stuck = []; this.arcs = []; this.arcMesh.count = 0; }
}
const g_remove = (o: THREE.Object3D) => o.removeFromParent();
