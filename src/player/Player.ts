import * as THREE from 'three';
import type { Game } from '../Game';
import type { ColliderSet } from '../core/Collision';
import type { HitKind, Target } from './Combat';
import { clamp, damp, lerp } from '../core/util';
import { env } from '../render/glsl';
import { waveHeight } from '../world/waves';

const R = 0.32, H = 1.75, EYE = 1.62;
export class Player {
  pos = new THREE.Vector3(3, 2, 3); vel = new THREE.Vector3(); eye = new THREE.Vector3();
  yaw = -0.6; pitch = -0.05;
  hp = 100; o2 = 60; energy = 100;
  alive = true; swimming = false; headUnder = false;
  grounded: ColliderSet | 'ground' | null = null;
  /** Poste occupé : barre du bateau ou treuil. */
  seat: 'helm' | 'winch' | null = null;
  invul = false; hidden = false;
  shake = 0; hurtFx = 0; wet = 0; lowO2 = 0; roll = 0;
  bobT = 0; bob = new THREE.Vector2(); landKick = 0; fov = 75; aim = 0;
  recoilP = 0; recoilY = 0;
  /** Délai avant que l'énergie remonte. */
  drainT = 0;
  sens = 0.0021;
  target: Target;
  private mantle: { to: THREE.Vector3; t: number; set: ColliderSet | null } | null = null;
  private stepT = 0; private swimT = 0; private drownT = 0; private air = 0; private regenT = 0; private wasIn = false;

  constructor(private g: Game) {
    const self = this;
    this.target = { pos: new THREE.Vector3(), radius: 0.5, get alive() { return self.alive; }, team: 'friend', hurt: (d: number, k: HitKind, at: THREE.Vector3) => { this.damage(d, at); if (k === 'shock') this.shock(18); } };
    g.combat.targets.add(this.target);
  }
  get maxHp() { return 100 + this.g.upgrades.suit * 50; }
  /** Profondeur supportée (m). */
  get maxDepth() { return [55, 90, 130][this.g.upgrades.suit] ?? 130; }
  get maxO2() { return 60 + this.g.upgrades.o2 * 35; }
  get dir() { return new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }
  get maxEnergy() { return 100 + this.g.upgrades.cap * 25; }
  /** Décharge : vide une partie de l'énergie. */
  shock(n: number) { if (this.invul) return; this.energy = Math.max(0, this.energy - n); this.drainT = 1.5; this.g.audio.play('zap', 0.6); }
  damage(d: number, from?: THREE.Vector3) {
    if (!this.alive || this.invul) return;
    d *= 1 - this.g.upgrades.armor * 0.12;
    const sh = [0, 0.25, 0.4, 0.55][this.g.upgrades.shield] ?? 0;
    if (sh && from) { const k = Math.min(d * sh, this.energy / 0.8); this.energy -= k * 0.8; d -= k; this.drainT = 1; }
    this.hp -= d; this.hurtFx = Math.min(1, this.hurtFx + d / 28); this.shake = Math.min(1, this.shake + d / 30); this.regenT = 7;
    this.g.audio.play('hurt');
    if (from) this.g.ui.damageFrom(Math.atan2(-(from.x - this.pos.x), -(from.z - this.pos.z)) - this.yaw);
    if (this.hp <= 0) { this.hp = 0; this.alive = false; this.seat = null; this.g.onDeath(); }
  }
  teleport(p: THREE.Vector3, yaw = this.yaw) { this.pos.copy(p); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = 0; this.seat = null; this.mantle = null; this.grounded = null; this.wet = 0; this.air = 0; this.eye.copy(p).y += EYE; }

  look() {
    const i = this.g.input, s = this.sens * lerp(1, 0.55, this.aim);
    if (i.active && this.alive) { this.yaw -= i.dx * s; this.pitch = clamp(this.pitch - i.dy * s, -1.53, 1.53); }
  }

  update(dt: number) {
    const g = this.g, i = g.input;
    // déplacement entraîné par la plateforme / le bateau
    if (this.grounded && this.grounded !== 'ground') this.yaw += this.grounded.carry(this.pos);
    if (this.mantle?.set) this.mantle.set.carry(this.mantle.to);
    const on = i.enabled && this.alive && !g.ui.blocking;
    const f = on ? i.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) : 0, s = on ? i.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) : 0;
    const surf = g.surface(this.pos.x, this.pos.z);
    const depthFeet = surf - this.pos.y;
    this.swimming = depthFeet > (this.swimming ? 1.0 : 1.25) && !this.seat;
    const sprint = on && i.down('ShiftLeft', 'ShiftRight') && f > 0 && this.energy > 1 && !this.aim;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);

    if (this.seat) {
      const p = this.seat === 'helm' ? g.boat.helm : g.boat.winchSeat;
      g.boat.set.toWorld(p, this.pos); this.vel.set(0, 0, 0); this.grounded = g.boat.set;
      this.bobT = 0;
    } else if (this.mantle) {
      const m = this.mantle; m.t += dt * 2.6;
      this.pos.lerp(m.to, damp(9, dt)); if (this.pos.y < m.to.y) this.pos.y = Math.min(m.to.y, this.pos.y + dt * 4.5);
      if (m.t >= 1) { this.pos.copy(m.to); this.pos.y += 0.02; this.grounded = m.set ?? 'ground'; this.mantle = null; this.vel.set(0, 0, 0); }
    } else if (this.swimming) {
      const d = this.dir, up = on ? i.axis(['ControlLeft', 'KeyC'], ['Space']) : 0, sp = (sprint ? 5.6 * (1 + g.upgrades.dash * 0.3) : 3.3) * (1 + g.upgrades.fins * 0.15);
      const w = new THREE.Vector3(d.x * f + cy * s, d.y * f + up * 0.9, d.z * f - sy * s);
      if (w.lengthSq() > 1) w.normalize();
      w.multiplyScalar(sp * (this.aim ? 0.6 : 1));
      const top = surf - this.pos.y - EYE + 0.16; // position d'équilibre : yeux juste au-dessus de l'eau
      if (top < 0.5 && w.y > -0.5) w.y = clamp(top * 3.5, -3, 3) + (top > 0.05 ? w.y : 0);
      else if (up === 0 && f === 0) w.y += 0.12;
      const vy = this.vel.y; this.vel.lerp(w, damp(3.2, dt));
      // à la surface, le corps suit la houle (vitesse verticale de la vague)
      if (top < 0.5 && top > -0.9 && w.y > -0.5 && !g.dungeon) { const e = 0.05, dv = (g.ocean.height(this.pos.x, this.pos.z) - waveHeight(this.pos.x, this.pos.z, g.ocean.time - e, env.uAmp.value)) / e; this.vel.y = vy + (clamp(dv + top * 5, -3, 3) - vy) * damp(14, dt); }
      if (this.vel.lengthSq() > 2 && (this.swimT -= dt) < 0) { this.swimT = sprint ? 0.7 : 1.1; g.audio.play('swim', 0.7); if (this.headUnder) g.fx.bubbles(this.eye.clone().addScaledVector(d, 0.5).add(new THREE.Vector3(0, -0.3, 0)), 3, 0.3); }
      this.move(dt, 0.2);
    } else {
      const sp = (sprint ? 6.4 : 3.9) * (this.aim ? 0.55 : 1) * (depthFeet > 0.4 ? 0.6 : 1), l = Math.hypot(f, s) || 1;
      const wx = ((-sy * f + cy * s) / l) * sp, wz = ((-cy * f - sy * s) / l) * sp, k = damp(this.grounded ? 11 : 2.2, dt);
      this.vel.x += (wx - this.vel.x) * k; this.vel.z += (wz - this.vel.z) * k;
      if (on && this.grounded && i.down('Space')) { this.vel.y = 6.6; this.grounded = null; }
      this.vel.y -= 19 * dt;
      const vy = this.vel.y, was = this.grounded;
      this.move(dt, 0.46);
      if (this.grounded && !was && vy < -5) { this.landKick = Math.min(1, -vy / 14); g.audio.play('thud', 0.5); if (vy < -15) this.damage((-vy - 15) * 6); }
      const hs = Math.hypot(this.vel.x, this.vel.z);
      if (this.grounded && hs > 0.6) { this.bobT += dt * hs * 1.75; if ((this.stepT -= hs * dt) < 0) { this.stepT = 2.1; g.audio.play('step', sprint ? 1 : 0.7); } }
    }
    // jauges
    if (sprint && (f || s)) this.energy = Math.max(0, this.energy - dt * 11 * (this.swimming ? 1 - g.upgrades.dash * 0.2 : 1)); else if ((this.drainT -= dt) <= 0) this.energy = Math.min(this.maxEnergy, this.energy + dt * 9 * (1 + g.upgrades.dyn * 0.35));
    this.eye.set(this.pos.x, this.pos.y + EYE, this.pos.z);
    const under = this.eye.y < g.surface(this.eye.x, this.eye.z) - 0.02;
    if (under !== this.headUnder) { if (!under) this.wet = 1; if (Math.abs(this.vel.y) > 2 || !this.wasIn) g.audio.play('splash', 0.7); if (under) { g.fx.bubbles(this.eye, 14, 0.7); } this.wasIn = under; }
    this.headUnder = under;
    if (this.swimming && this.air > 0.25 && this.vel.y < -3) g.fx.splash(new THREE.Vector3(this.pos.x, surf, this.pos.z), 40, 5);
    this.air = this.swimming || this.grounded ? 0 : this.air + dt;
    if (under && this.alive) {
      this.o2 = Math.max(0, this.o2 - dt * (sprint ? 1.5 : 1));
      if (this.o2 <= 0 && (this.drownT -= dt) < 0) { this.drownT = 1; this.damage(12); }
    } else this.o2 = Math.min(this.maxO2, this.o2 + dt * 24);
    const deep = -this.eye.y;
    if (g.mode === 'ocean' && deep > g.stats.depth) g.stats.depth = Math.floor(deep);
    if (g.mode === 'ocean' && deep > this.maxDepth && this.alive && (this.drownT -= dt) < 0) { this.drownT = 1.2; this.damage(8); g.ui.toast(`Pression critique sous ${this.maxDepth} m ! Améliorez la combinaison`, 'warn'); }
    if ((this.regenT -= dt) < 0 && this.alive && this.hp < this.maxHp * 0.4) this.hp = Math.min(this.maxHp * 0.4, this.hp + dt * 3);
    this.lowO2 = lerp(this.lowO2, under ? clamp(1 - this.o2 / 14, 0, 1) : 0, damp(3, dt));
    this.target.pos.set(this.pos.x, this.pos.y + 1.05, this.pos.z);
  }
  private move(dt: number, step: number) {
    const g = this.g, n = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.2));
    this.grounded = null;
    let wall = -Infinity;
    for (let k = 0; k < n; k++) {
      this.pos.addScaledVector(this.vel, dt / n);
      const r = g.phys.resolve(this.pos, this.vel, R, H, step);
      if (r.grounded) this.grounded = r.grounded;
      if (r.hitWall) wall = Math.max(wall, r.wallTop);
    }
    // se hisser hors de l'eau (plateforme, bateau) en poussant vers l'obstacle
    const i = g.input;
    if (this.swimming && g.mode === 'ocean' && wall > this.pos.y + 0.4 && wall < this.pos.y + 3.2 && i.enabled && i.down('KeyW', 'Space', 'ArrowUp')) {
      const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), to = new THREE.Vector3();
      for (const d of [0.7, 1.0, 1.3]) {
        to.copy(this.pos).addScaledVector(f, d); to.y = wall + 1.2;
        const h = g.phys.ray(to, new THREE.Vector3(0, -1, 0), 2.6);
        if (h && h.normal.y > 0.7 && 1.2 - h.dist < 0.3) { to.y -= h.dist; this.mantle = { to: to.clone(), t: 0, set: g.phys.sets.find((s) => h.box && s.boxes.includes(h.box)) ?? null }; g.audio.play('splash', 0.35); break; }
      }
    }
  }

  camera(cam: THREE.PerspectiveCamera, dt: number) {
    const sw = Math.sin(this.bobT), k = this.grounded && !this.swimming ? 1 : 0, t = this.g.time;
    this.bob.x += (sw * 0.035 * k - this.bob.x) * damp(12, dt); this.bob.y += (-Math.abs(Math.cos(this.bobT)) * 0.045 * k - this.bob.y) * damp(12, dt);
    this.landKick *= Math.exp(-7 * dt); this.shake *= Math.exp(-4.5 * dt); this.hurtFx = Math.max(0, this.hurtFx - dt * 0.9); this.wet = Math.max(0, this.wet - dt * 0.5);
    this.recoilP *= Math.exp(-7 * dt); this.recoilY *= Math.exp(-7 * dt);
    const swim = this.swimming ? 1 : 0, sh = this.shake * this.shake * 0.09;
    const boat = this.grounded === this.g.boat?.set ? this.g.boat : null;
    this.roll += ((this.swimming ? Math.sin(t * 0.9) * 0.022 : 0) + (boat ? boat.roll * 0.55 : 0) - this.roll) * damp(5, dt);
    cam.position.set(this.eye.x + Math.cos(this.yaw) * this.bob.x, this.eye.y + this.bob.y - this.landKick * 0.22 + swim * Math.sin(t * 1.15) * 0.05, this.eye.z - Math.sin(this.yaw) * this.bob.x);
    if (!this.alive) cam.position.y -= 1.0;
    const n = (q: number) => Math.sin(t * 47 + q * 13) * Math.cos(t * 31 + q * 7);
    cam.rotation.set(this.pitch + this.recoilP + n(1) * sh + (boat ? boat.pitch * 0.4 : 0), this.yaw + this.recoilY + n(2) * sh, this.roll + n(3) * sh + (this.alive ? 0 : 0.7), 'YXZ');
    const fov = lerp(this.fov, this.fov * 0.72, this.aim);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
}
