import * as THREE from 'three';
import type { Game } from '../Game';
import type { HitKind, Target } from '../player/Combat';
import { assembly, model, ownMaterial } from '../core/Assets';
import { angleDiff, clamp, damp } from '../core/util';
import type { ItemId } from '../items';

export type EnemyKind = 'drone' | 'angler' | 'crawler' | 'stalker' | 'warden' | 'sentinel' | 'leviathan' | 'titan' | 'eel' | 'voltdrone' | 'tempest' | 'empress';
type Shape = 'drone' | 'sentinel' | 'angler' | 'crawler' | 'eel';
/** Renforcement selon le site, le palier et la corruption. */
export interface Threat { hp: number; dmg: number; }
interface Conf { shape: Shape; tint?: number; name: string; hp: number; r: number; speed: number; detect: number; dmg: number; move: 'fly' | 'swim' | 'walk'; scale: number; keep: number; loot: [ItemId, number][]; boss?: boolean; /** Énergie arrachée au joueur à chaque morsure ou tir. */ volt?: number; }
export const CONF: Record<EnemyKind, Conf> = {
  drone: { shape: 'drone', tint: 0x9d998e, name: 'Drone corrompu', hp: 46, r: 0.5, speed: 3.6, detect: 17, dmg: 7, move: 'fly', scale: 1, keep: 6, loot: [['scrap', 0.7], ['gear', 0.4], ['cell', 0.35], ['data', 0.08]] },
  angler: { shape: 'angler', name: 'Baudroie abyssale', hp: 62, r: 0.62, speed: 3.9, detect: 13, dmg: 15, move: 'swim', scale: 1, keep: 0, loot: [['rarefish', 0.35], ['crystal', 0.4], ['fish', 0.6]] },
  crawler: { shape: 'crawler', name: 'Rampant', hp: 52, r: 0.58, speed: 3.3, detect: 12, dmg: 13, move: 'walk', scale: 1, keep: 0, loot: [['crystal', 0.3], ['fish', 0.5], ['harpoon', 0.4]] },
  stalker: { shape: 'angler', tint: 0x6a5a9a, name: 'Traqueur des fosses', hp: 130, r: 0.85, speed: 5, detect: 16, dmg: 20, move: 'swim', scale: 1.45, keep: 0, loot: [['rarefish', 0.6], ['crystal', 0.5], ['data', 0.3]] },
  warden: { shape: 'sentinel', tint: 0x4a6a9a, name: 'Gardien blindé', hp: 170, r: 0.72, speed: 2.8, detect: 20, dmg: 10, move: 'fly', scale: 0.52, keep: 8, loot: [['servo', 0.6], ['circuit', 0.6], ['data', 0.4], ['cell', 0.5]] },
  sentinel: { shape: 'sentinel', tint: 0xa39f94, name: 'SENTINELLE HADAL', hp: 620, r: 1.35, speed: 3.0, detect: 40, dmg: 11, move: 'fly', scale: 1, keep: 9, loot: [['circuit', 1], ['circuit', 1], ['gear', 1]], boss: true },
  leviathan: { shape: 'angler', tint: 0x9a5a62, name: 'LÉVIATHAN', hp: 720, r: 1.75, speed: 5.2, detect: 40, dmg: 26, move: 'swim', scale: 2.8, keep: 0, loot: [['rarefish', 1], ['crystal', 1], ['crystal', 1]], boss: true },
  titan: { shape: 'sentinel', tint: 0x7a4a9a, name: 'CŒUR DU NEXUS', hp: 1050, r: 1.9, speed: 3.2, detect: 45, dmg: 13, move: 'fly', scale: 1.4, keep: 10, loot: [['core', 1], ['relic', 1], ['alloy', 1]], boss: true },
  eel: { shape: 'eel', volt: 30, name: 'Anguille voltaïque', hp: 95, r: 0.6, speed: 5.4, detect: 15, dmg: 14, move: 'swim', scale: 1, keep: 0, loot: [['volt', 0.55], ['rarefish', 0.3], ['crystal', 0.25]] },
  voltdrone: { shape: 'drone', tint: 0xe0a020, volt: 18, name: 'Drone voltaïque', hp: 85, r: 0.5, speed: 4.4, detect: 19, dmg: 9, move: 'fly', scale: 1.15, keep: 7, loot: [['volt', 0.35], ['coil', 0.3], ['cell', 0.5], ['data', 0.2]] },
  tempest: { shape: 'sentinel', tint: 0xe0a020, volt: 14, name: 'DYNAMO PRIME', hp: 1250, r: 1.9, speed: 3.6, detect: 45, dmg: 13, move: 'fly', scale: 1.4, keep: 10, loot: [['core', 1], ['volt', 1], ['volt', 1], ['supercell', 1]], boss: true },
  empress: { shape: 'eel', tint: 0xb070d0, volt: 35, name: 'IMPÉRATRICE DES ORAGES', hp: 1500, r: 1.7, speed: 6.2, detect: 45, dmg: 24, move: 'swim', scale: 2.7, keep: 0, loot: [['core', 1], ['volt', 1], ['volt', 1], ['relic', 1]], boss: true },
};
type State = 'patrol' | 'alert' | 'attack' | 'search' | 'dead';
/** Fournit les points de passage (donjon) ; null = ligne droite. */
export interface Nav { waypoint(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3 | null; reachable(from: THREE.Vector3, to: THREE.Vector3): boolean; }

export class Enemy implements Target {
  c: Conf;
  pos = new THREE.Vector3(); vel = new THREE.Vector3(); home = new THREE.Vector3();
  radius: number; hp: number; alive = true; team = 'foe' as const;
  state: State = 'patrol';
  gone = false;
  /** Les gardiens dorment, invulnérables, jusqu'à l'entrée du joueur dans l'arène. */
  awake: boolean;
  /** Cible alternative (machines de la base lors des raids). */
  prey: Target | null = null;
  nav: Nav | null = null;
  wander = 4;
  onDeath = () => {};
  private g3 = new THREE.Group(); private parts: Record<string, THREE.Object3D> = {}; private legs: THREE.Object3D[] = []; private segs: THREE.Object3D[] = [];
  private goal = new THREE.Vector3(); private last = new THREE.Vector3(); private yaw = Math.random() * 6; private pitch = 0;
  private t = 0; private st = 0; private cd = 1.2; private flash = 0; private phase = Math.random() * 9; private lunge = 0; private burst = 0; private burstT = 0; private special = 5; private minions = 0; private losT = 0; private sees = false; private stuckT = 0;
  private skin: THREE.MeshStandardMaterial;
  private tmp = new THREE.Vector3();

  constructor(private g: Game, public kind: EnemyKind, p: THREE.Vector3) {
    const th = g.threat; this.c = { ...CONF[kind] }; this.c.hp *= th.hp; this.c.dmg *= th.dmg; this.awake = !this.c.boss;
    this.hp = this.c.hp; this.radius = this.c.r;
    this.pos.copy(p); this.home.copy(p); this.goal.copy(p);
    const G = this.g3;
    const sh = this.c.shape;
    if (this.mech) { G.add(model(sh + '_body')); G.add((this.parts.ring = model(sh + '_ring'))); }
    else if (sh === 'crawler') {
      G.add(assembly('crawler_body', 'crawler_detail'));
      for (let i = 0; i < 6; i++) { const l = model('crawler_leg'), s = i % 2 ? 1 : -1; l.position.set(s * 0.32, -0.02, (Math.floor(i / 2) - 1) * 0.32); l.userData.y = (s > 0 ? 0 : Math.PI) + (Math.floor(i / 2) - 1) * -0.45 * s; l.rotation.y = l.userData.y; G.add(l); this.legs.push(l); }
    } else if (sh === 'eel') {
      G.add(model('eel_head'));
      for (let i = 0; i < 8; i++) { const q = model('eel_seg'); q.scale.setScalar(1.05 - i * 0.1); G.add(q); this.segs.push(q); }
    } else {
      G.add(assembly('angler_body', 'angler_detail'));
      const j = (this.parts.jaw = assembly('angler_jaw', 'angler_teeth')); j.position.set(0, -0.1, -0.35);
      const t = (this.parts.tail = model('angler_tail')); t.position.set(0, 0, 0.8);
      G.add(j, t);
    }
    this.skin = ownMaterial(G, this.mech ? 'gun_white' : 'skin');
    if (this.c.tint) this.skin.color.set(this.c.tint);
    G.scale.setScalar(this.c.scale); G.rotation.order = 'YXZ';
    g.scene.add(G);
    g.combat.targets.add(this);
  }
  get mech() { return this.c.shape === 'drone' || this.c.shape === 'sentinel'; }
  get hpFrac() { return Math.max(0, this.hp / this.c.hp); }
  private set(s: State) { this.state = s; this.st = 0; }

  hurt(dmg: number, kind: HitKind, at: THREE.Vector3, dir: THREE.Vector3) {
    if (!this.alive) return;
    if (!this.awake) { this.g.fx.sparks(at, dir.clone().negate(), 10, [0.4, 0.7, 1], this.g.isWet(at)); return; }
    const mech = this.mech;
    if (this.state === 'patrol' && kind !== 'turret') dmg *= 1.6; // attaque surprise
    this.hp -= dmg; this.flash = 1;
    this.vel.addScaledVector(dir, (kind === 'harpoon' ? 5 : 1.5) / (this.c.boss ? 8 : 1));
    if (mech) this.g.fx.sparks(at, dir.clone().negate(), 8); else this.g.fx.blood(at, this.g.isWet(at));
    if (kind !== 'turret') { this.g.ui.hitmarker(this.hp <= 0); this.last.copy(this.g.player.eye); if (this.state === 'patrol' || this.state === 'search') this.set('alert'); }
    if (this.hp <= 0) this.die();
  }
  private die() {
    const g = this.g, wet = g.isWet(this.pos);
    this.alive = false; this.set('dead');
    g.combat.targets.delete(this);
    const f = g.falloff(this.pos);
    if (this.mech) { g.fx.explosion(this.pos, wet, this.c.boss ? 2.4 : 1); g.audio.play('explode', f * (this.c.boss ? 1.3 : 0.7)); this.g3.visible = false; }
    else { g.fx.blood(this.pos, wet); g.audio.play('roar', f * 0.7); }
    for (const [id, p] of this.c.loot) if (Math.random() < p) g.pickups.drop(id, 1, this.pos);
    g.stats.kills++;
    this.onDeath();
  }
  dispose() { this.gone = true; this.g3.removeFromParent(); this.skin.dispose(); this.g.combat.targets.delete(this); }

  private canSee(p: THREE.Vector3) {
    const d = p.distanceTo(this.pos);
    if (d > this.c.detect * (this.state === 'patrol' ? 1 : 1.6)) return false;
    if (this.state === 'patrol' && d > 4) {
      const y = Math.atan2(-(p.x - this.pos.x), -(p.z - this.pos.z));
      if (Math.abs(angleDiff(this.yaw, y)) > 1.25) return false;
    }
    return this.g.phys.clear(this.pos, p);
  }
  private steer(to: THREE.Vector3, speed: number, dt: number, keep = 0) {
    const w = this.nav ? this.nav.waypoint(this.pos, to) ?? to : to;
    const d = this.tmp.copy(w).sub(this.pos);
    if (this.c.move === 'walk') d.y = 0;
    const l = d.length();
    let k = speed;
    if (w === to && keep) k = l > keep + 1 ? speed : l < keep - 1 ? -speed * 0.8 : 0;
    else if (l < 0.6) k = speed * l;
    if (l > 0.01) d.multiplyScalar(k / l);
    this.vel.x += (d.x - this.vel.x) * damp(3.5, dt); this.vel.z += (d.z - this.vel.z) * damp(3.5, dt);
    if (this.c.move !== 'walk') this.vel.y += (d.y - this.vel.y) * damp(3.5, dt);
    return l;
  }
  private face(p: THREE.Vector3, dt: number, rate = 6) {
    const dx = p.x - this.pos.x, dy = p.y - this.pos.y, dz = p.z - this.pos.z, h = Math.hypot(dx, dz);
    this.yaw += angleDiff(this.yaw, Math.atan2(-dx, -dz)) * damp(rate, dt);
    this.pitch += (clamp(Math.atan2(dy, h), -0.9, 0.9) * (this.c.move === 'walk' ? 0 : 1) - this.pitch) * damp(rate, dt);
  }
  private shoot(at: THREE.Vector3, spread = 0.03, speed = 17) {
    const m = this.c.boss ? 1.3 : 0.55, d = at.clone().sub(this.pos).normalize();
    const p = this.pos.clone().addScaledVector(d, m);
    d.x += (Math.random() - 0.5) * spread; d.y += (Math.random() - 0.5) * spread; d.z += (Math.random() - 0.5) * spread;
    this.g.combat.fire(this.c.volt ? 'shock' : 'bolt', p, d.normalize(), speed, this.c.dmg, true);
    this.g.audio.play('bolt', this.g.falloff(p));
  }

  update(dt: number) {
    const g = this.g, c = this.c, pl = g.player;
    this.t += dt; this.st += dt; this.flash = Math.max(0, this.flash - dt * 6);
    this.skin.emissive.setRGB(this.flash, this.flash * 0.3, this.flash * 0.15);
    if (this.state === 'dead') {
      const wet = g.isWet(this.pos);
      this.pos.y += (wet ? 0.25 : -0.4) * dt; if (!wet) g.phys.sphere(this.pos, 0.2);
      this.g3.position.copy(this.pos); this.g3.rotation.z += (Math.PI - this.g3.rotation.z) * damp(2, dt);
      if (this.st > 4) this.g3.scale.multiplyScalar(Math.exp(-3 * dt));
      if (this.st > 6) this.dispose();
      return;
    }
    const target = this.prey?.alive && !(pl.alive && pl.eye.distanceTo(this.pos) < 9) ? this.prey.pos : pl.eye;
    if ((this.losT -= dt) < 0) { this.losT = 0.15 + Math.random() * 0.1; this.sees = this.prey?.alive ? true : this.awake && pl.alive && !pl.hidden && this.canSee(pl.eye); }
    if (this.sees) this.last.copy(target);
    const dist = target.distanceTo(this.pos);

    switch (this.state) {
      case 'patrol':
        if (this.sees) { this.set('alert'); g.audio.play(this.mech ? 'alert' : 'roar', g.falloff(this.pos) * 0.6); break; }
        if (this.steer(this.goal, c.speed * 0.38, dt) < 1 || this.st > 7) {
          this.st = 0;
          const a = Math.random() * 6.28, r = Math.random() * this.wander;
          this.goal.set(this.home.x + Math.cos(a) * r, this.home.y + (c.move === 'walk' ? 0 : (Math.random() - 0.5) * 1.6), this.home.z + Math.sin(a) * r);
        }
        if (this.vel.lengthSq() > 0.05) this.face(this.tmp.copy(this.pos).add(this.vel), dt, 2.5);
        break;
      case 'alert':
        this.vel.multiplyScalar(Math.exp(-4 * dt)); this.face(this.last, dt, 7);
        if (this.st > (c.boss ? 1.4 : 0.55)) { this.set('attack'); this.cd = 0.4; }
        break;
      case 'attack': this.attack(dt, target, dist); if (!this.sees && this.st > 2.5) this.set('search'); if (this.sees) this.st = 0; break;
      case 'search':
        if (this.sees) { this.set('attack'); break; }
        if (this.steer(this.last, c.speed * 0.7, dt) < 1.2) this.yaw += dt * 1.6; else this.face(this.tmp.copy(this.pos).add(this.vel), dt, 4);
        if (this.st > 7) { this.set('patrol'); this.goal.copy(this.home); }
        break;
    }
    // intégration
    if (c.move === 'walk') this.vel.y -= 16 * dt;
    if (c.move === 'swim' && g.mode === 'ocean' && this.pos.y > -1.2) this.vel.y -= 5 * dt;
    if (c.move === 'fly' && g.mode === 'ocean') { const s = g.ocean.height(this.pos.x, this.pos.z) + 1.2; if (this.pos.y < s) this.vel.y += (s - this.pos.y) * 9 * dt; }
    const sp = this.vel.length(), mx = this.lunge > 0 ? 13 : c.speed * 1.6;
    if (sp > mx && c.move !== 'walk') this.vel.multiplyScalar(mx / sp);
    const px = this.pos.x, pz = this.pos.z;
    this.pos.addScaledVector(this.vel, dt);
    const vy = this.pos.y;
    if (g.phys.sphere(this.pos, this.radius * 0.95) && c.move === 'walk' && this.pos.y > vy + 1e-4) this.vel.y = Math.max(0, this.vel.y);
    for (const e of g.enemies) if (e !== this && e.alive) {
      const d = this.tmp.copy(this.pos).sub(e.pos), l = d.length(), m = this.radius + e.radius;
      if (l < m && l > 0.01) this.pos.addScaledVector(d, ((m - l) / l) * 0.5 / (c.boss ? 6 : 1));
    }
    this.stuckT = Math.hypot(this.pos.x - px, this.pos.z - pz) < 0.2 * dt ? this.stuckT + dt : 0;
    if (this.stuckT > 2 && this.state === 'patrol') { this.goal.copy(this.home); this.stuckT = 0; }
    this.animate(dt);
  }

  private attack(dt: number, target: THREE.Vector3, dist: number) {
    const g = this.g, c = this.c;
    this.cd -= dt; this.lunge -= dt;
    const rage = c.boss && this.hpFrac < 0.5 ? 1.45 : 1;
    if (this.lunge <= 0) this.face(target, dt, 7);
    if (this.mech) {
      this.steer(this.last, c.speed * rage, dt, c.keep);
      const s = Math.sin(this.t * 0.6 + this.phase) * c.speed * 0.6; // esquive latérale
      this.vel.x += Math.cos(this.yaw) * s * dt * 3; this.vel.z -= Math.sin(this.yaw) * s * dt * 3; this.vel.y += Math.sin(this.t * 1.7) * dt * 2;
      if (this.sees && this.cd <= 0 && dist < c.detect * 1.4) { this.burst = c.boss ? 5 : this.kind === 'warden' ? 4 : 2; this.burstT = 0; this.cd = (c.boss ? 2.3 : 1.9) / rage + Math.random() * 0.5; }
      if (this.burst > 0 && (this.burstT -= dt) <= 0) { this.burst--; this.burstT = 0.13; this.shoot(target, c.boss ? 0.07 : 0.05); }
      if (c.boss && (this.special -= dt * rage) <= 0) {
        const big = this.kind === 'titan' || this.kind === 'tempest'; this.special = big ? 5.5 : 7.5;
        const n = big ? 20 : 14; // salve en anneau
        for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; g.combat.fire('bolt', this.pos.clone(), new THREE.Vector3(Math.cos(a), -0.09, Math.sin(a)).normalize(), 9, c.dmg, true); }
        g.audio.play('alert');
        if (this.hpFrac < 0.55 && this.minions < 3) { this.minions++; g.spawn(this.kind === 'titan' ? 'warden' : this.kind === 'tempest' ? 'voltdrone' : 'drone', this.pos.clone().add(new THREE.Vector3(0, 0.6, 1.8)), this.nav).provoke(); }
      }
      return;
    }
    // corps-à-corps : approche, puis bond
    const reach = this.radius + 0.75;
    if (this.lunge > 0) {
      if (dist < reach + 0.35 && !g.player.invul) { g.player.damage(c.dmg, this.pos); if (c.volt) { g.player.shock(c.volt); g.combat.arc(this.pos, g.player.target.pos, 0.16, 0.02); } this.lunge = 0; this.vel.multiplyScalar(-0.35); g.audio.play('stab'); }
      return;
    }
    if (this.cd > 0 && this.cd < 0.9 && dist < 5) { this.steer(target, c.speed * 0.5, dt, 3.2 + this.radius); return; }
    this.steer(this.last, c.speed * rage, dt, this.cd > 0 ? 3 + this.radius : 0);
    if (this.cd <= 0 && this.sees && dist < 4.2 + this.radius * 2.6) {
      const d = this.tmp.copy(target).sub(this.pos).normalize();
      this.vel.copy(d).multiplyScalar(c.move === 'walk' ? 7.5 : 11); if (c.move === 'walk') this.vel.y = 3.6;
      this.lunge = 0.6; this.cd = (c.boss ? 2.1 : 1.7) / rage + Math.random() * 0.6;
      g.audio.play('roar', g.falloff(this.pos) * (c.boss ? 1 : 0.4));
    }
    if ((this.kind === 'leviathan' || this.kind === 'empress') && (this.special -= dt * rage) <= 0 && this.sees) { this.special = 6; for (let i = 0; i < 7; i++) this.shoot(target, 0.45, 11); }
  }
  provoke() { this.awake = true; this.last.copy(this.g.player.eye); this.set('attack'); return this; }

  private animate(dt: number) {
    const G = this.g3, sp = this.vel.length(), t = this.t + this.phase;
    G.position.copy(this.pos);
    G.rotation.set(this.pitch, this.yaw, 0);
    const r = this.parts.ring;
    if (r) { const b = this.state === 'attack' ? 5 : 1.6; r.rotation.y += dt * b; r.rotation.x = Math.sin(t * 0.8) * 0.35; G.position.y += Math.sin(t * 1.9) * 0.08; G.rotation.z = clamp(-(this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw)) * 0.07, -0.4, 0.4); }
    if (this.parts.tail) {
      this.parts.tail.rotation.y = Math.sin(t * (3 + sp * 1.4)) * 0.45; G.rotation.y += Math.sin(t * (3 + sp * 1.4) + 1.5) * 0.07;
      this.parts.jaw.rotation.x = -(this.lunge > 0 ? 0.75 : this.state === 'attack' ? 0.3 + Math.sin(t * 5) * 0.1 : 0.1 + Math.sin(t) * 0.05);
    }
    // corps d'anguille : une onde court de la tête à la queue
    let sx = 0, sy = 0, z = 0.34;
    for (let i = 0; i < this.segs.length; i++) {
      const q = this.segs[i], a = Math.sin(t * (3 + sp * 0.9) - i * 0.75) * (0.12 + i * 0.05), b = Math.sin(t * 1.4 - i * 0.6) * 0.05 * i;
      sx += (a - sx) * 0.7; sy += (b - sy) * 0.6; q.position.set(sx, sy, z); z += 0.34 * (1 - i * 0.1); q.rotation.y = -Math.cos(t * (3 + sp * 0.9) - i * 0.75) * 0.35;
    }
    if (this.segs.length && Math.random() < dt * (this.state === 'attack' ? 5 : 1.2)) { const i = Math.floor(Math.random() * 6), v = (k: number) => this.segs[k].getWorldPosition(new THREE.Vector3()); this.g.combat.arc(v(i), v(i + 2), 0.12, 0.012 * this.c.scale); }
    for (let i = 0; i < this.legs.length; i++) {
      const l = this.legs[i], p = t * (4 + sp * 3) + (i % 2 ? 0 : Math.PI) + Math.floor(i / 2) * 2.1, k = Math.min(1, sp * 0.5) + 0.08;
      l.rotation.y = l.userData.y + Math.sin(p) * 0.35 * k; l.rotation.z = Math.max(0, Math.cos(p)) * 0.4 * k;
    }
  }
}
