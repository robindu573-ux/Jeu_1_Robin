import * as THREE from 'three';
import type { Game } from '../Game';
import { model } from '../core/Assets';

export type HitKind = 'harpoon' | 'plasma' | 'knife' | 'bolt' | 'turret';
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
  private proto = { plasma: glow(0x3fd8ff, 7, 0.035, 0.34), bolt: glow(0xff4a1c, 7, 0.05, 0.3), turret: glow(0x6ff0ff, 6, 0.045, 0.6) };
  private d = new THREE.Vector3(); private c = new THREE.Vector3();
  constructor(private g: Game) {}

  fire(kind: HitKind, p: THREE.Vector3, dir: THREE.Vector3, speed: number, dmg: number, foe = false) {
    const o = kind === 'harpoon' ? model('harpoon_bolt') : this.proto[kind as 'plasma'].clone();
    o.traverse((c) => (c.castShadow = false));
    o.position.copy(p); o.lookAt(p.clone().sub(dir));
    if (kind !== 'harpoon') o.lookAt(p.clone().add(dir));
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
    const g = this.g;
    this.shots = this.shots.filter((s) => {
      s.life -= dt;
      const wet = g.isWet(s.p);
      if (s.kind === 'harpoon') { s.v.y -= (wet ? 1.6 : 7) * dt; s.v.multiplyScalar(Math.exp(-(wet ? 0.55 : 0.05) * dt)); s.o.lookAt(s.p.clone().sub(s.v)); }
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
        else g.fx.emit(0, s.p, new THREE.Vector3(), { life: 0.16, size: 0.22, color: s.foe ? [1, 0.25, 0.08] : [0.2, 0.75, 1], a: 0.6 });
      }
      const col: [number, number, number] = s.kind === 'harpoon' ? [1, 0.75, 0.4] : s.foe ? [1, 0.35, 0.12] : [0.35, 0.85, 1];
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
  reset() { for (const s of [...this.shots, ...this.stuck]) g_remove(s.o); this.shots = []; this.stuck = []; }
}
const g_remove = (o: THREE.Object3D) => o.removeFromParent();
