import * as THREE from 'three';
import type { Game } from '../Game';
import { model } from '../core/Assets';
import { Rng } from '../core/util';
import { ITEMS, type ItemId } from '../items';
import { SITES } from './layout';
import type { Target } from '../player/Combat';

interface Pick { id: ItemId; n: number; o: THREE.Object3D; p: THREE.Vector3; v: THREE.Vector3; t: number; mode: string; }
interface Debris { id: ItemId; o: THREE.Object3D; p: THREE.Vector3; ph: number; }
interface Node { o: THREE.Object3D; p: THREE.Vector3; id: ItemId; t: Target; regrow: number; }

/** Objets lâchés, débris flottants, filons à récolter au couteau. */
export class Pickups {
  private list: Pick[] = [];
  debris: Debris[] = [];
  private nodes: Node[] = [];
  private rng = new Rng(99);
  collected = 0;
  constructor(private g: Game) {
    for (let i = 0; i < 46; i++) this.debris.push(this.mkDebris(i < 14 ? 13 : 30, i < 14 ? 34 : 210));
    for (let i = 0; i < 170; i++) {
      const near = i < 80, s = SITES[i % SITES.length], a = this.rng.range(0, 6.28), r = near ? this.rng.range(20, 60) : this.rng.range(12, 260), x = (near ? s.x : 0) + Math.cos(a) * r, z = (near ? s.z : 0) + Math.sin(a) * r, y = g.terrain.height(x, z);
      if (y > -6) continue;
      const id: ItemId = y < -34 && this.rng.chance(0.72) ? (this.rng.chance(0.55) ? 'titanium' : 'crystal') : this.rng.weighted<ItemId>({ scrap: 5, gear: 2, plastic: 2 });
      this.mkNode(id, new THREE.Vector3(x, y, z));
    }
  }
  minerals() { return this.nodes.filter((n) => n.t.alive && (n.id === 'titanium' || n.id === 'crystal')); }
  private mkNode(id: ItemId, p: THREE.Vector3) {
    const g = this.g, o = model(ITEMS[id].model), big = id === 'crystal' ? 1.4 : 2;
    o.position.copy(p); o.position.y += id === 'crystal' ? 0 : 0.2; o.scale.setScalar(big); o.rotation.set(id === 'crystal' ? 0 : 0.25, this.rng.next() * 6, 0); g.world.add(o);
    let hp = 60;
    const n: Node = { o, p, id, regrow: 0, t: { pos: p.clone().add(new THREE.Vector3(0, 0.6, 0)), radius: 0.85, alive: true, team: 'prop', hurt: (d, _k, at) => {
      hp -= d; g.audio.play('metal', 0.5); g.fx.sparks(at, new THREE.Vector3(0, 1, 0), 5, [0.6, 0.85, 0.9], true); g.fx.bubbles(at, 5);
      if (hp <= 0 && n.t.alive) { hp = 60; n.t.alive = false; n.o.visible = false; n.regrow = 420; this.drop(id, 2 + (Math.random() < 0.5 ? 1 : 0), n.t.pos); }
    } } };
    g.combat.targets.add(n.t); this.nodes.push(n);
  }
  private mkDebris(r0: number, r1: number): Debris {
    const id = this.rng.weighted<ItemId>({ scrap: 5, plastic: 4, gear: 1 }), o = model(ITEMS[id].model); if (id === 'gear') o.scale.setScalar(1.4);
    const a = this.rng.range(0, 6.28), r = this.rng.range(r0, r1); this.g.world.add(o);
    return { id, o, p: new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), ph: this.rng.next() * 6 };
  }
  drop(id: ItemId, n: number, at: THREE.Vector3) {
    const o = model(ITEMS[id].model); o.position.copy(at); this.g.scene.add(o);
    if (id === 'crystal') o.scale.setScalar(0.35); if (id === 'harpoon' || id === 'cell' || id === 'shell' || id === 'torp') o.scale.setScalar(1.6);
    this.list.push({ id, n, o, p: at.clone(), v: new THREE.Vector3((Math.random() - 0.5) * 2.5, 2.2, (Math.random() - 0.5) * 2.5), t: 0, mode: this.g.mode });
  }
  private take(id: ItemId, n: number, p: THREE.Vector3) { this.g.inv.add(id, n); this.collected += n; this.g.audio.play('pickup'); if (this.g.isWet(p)) this.g.fx.bubbles(p, 5, 0.3); }
  update(dt: number) {
    const g = this.g, pl = g.player, c = pl.target.pos, t = g.time;
    this.list = this.list.filter((k) => {
      k.o.visible = k.mode === g.mode; if (!k.o.visible) return true;
      k.t += dt;
      const wet = g.isWet(k.p), d = k.p.distanceTo(c);
      if (pl.alive && k.t > 0.45 && d < 2.3) { k.v.lerp(c.clone().sub(k.p).normalize().multiplyScalar(9), 0.2); if (d < 0.75) { this.take(k.id, k.n, k.p); k.o.removeFromParent(); return false; } }
      else { k.v.y -= (wet ? 0.7 : 12) * dt; k.v.multiplyScalar(Math.exp(-(wet ? 2.2 : 0.6) * dt)); }
      k.p.addScaledVector(k.v, dt);
      if (g.phys.sphere(k.p, 0.18)) k.v.multiplyScalar(0.6);
      k.o.position.copy(k.p); k.o.position.y += Math.sin(t * 2 + k.t) * 0.03; k.o.rotation.y += dt * 1.2;
      return true;
    });
    if (g.mode !== 'ocean') return;
    const boatOn = pl.seat === 'helm', b = g.boat.pos;
    for (const d of this.debris) {
      d.p.x += Math.sin(t * 0.03 + d.ph) * 0.12 * dt + 0.1 * dt; d.p.z += Math.cos(t * 0.027 + d.ph) * 0.14 * dt;
      const q = g.base.pushOut(d.p.x, d.p.z, 0.5); if (q) { d.p.x += q.x; d.p.z += q.z; }
      const near = Math.hypot(d.p.x - pl.pos.x, d.p.z - pl.pos.z); d.o.visible = near < 170;
      if (!d.o.visible) continue;
      d.p.y = g.ocean.height(d.p.x, d.p.z) + 0.02;
      d.o.position.copy(d.p); d.o.rotation.set(Math.sin(t * 0.9 + d.ph) * 0.2, d.ph + t * 0.05, Math.cos(t * 0.8 + d.ph) * 0.22);
      if ((pl.alive && d.p.distanceTo(c) < 1.9) || (boatOn && Math.hypot(d.p.x - b.x, d.p.z - b.z) < 3.6)) {
        this.take(d.id, 1, d.p);
        const a = Math.random() * 6.28, r = 22 + Math.random() * 60; // un autre débris dérive jusqu'ici plus tard
        d.p.set(pl.pos.x + Math.cos(a) * r, 0, pl.pos.z + Math.sin(a) * r);
        if (g.terrain.height(d.p.x, d.p.z) > -1) d.p.set(Math.cos(a) * 40, 0, Math.sin(a) * 40);
      }
    }
    for (const n of this.nodes) {
      if (!n.t.alive && (n.regrow -= dt) < 0) { n.t.alive = true; n.o.visible = true; }
      if (n.t.alive) n.o.visible = n.p.distanceTo(pl.pos) < 80;
    }
  }
  clearDungeon() { this.list = this.list.filter((k) => { if (k.mode === 'ocean') return true; k.o.removeFromParent(); return false; }); }
}
