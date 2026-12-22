import * as THREE from 'three';
import type { Game } from '../Game';
import { mats, model } from '../core/Assets';
import { hullTexture } from './hull';
import { box, ColliderSet } from '../core/Collision';
import { clamp, damp } from '../core/util';
import { Winch, zoneAt } from './fishing';
import { ITEMS } from '../items';
import { WORLD_R } from '../world/layout';

export class Boat {
  group = new THREE.Group(); set = new ColliderSet();
  speed = 0; throttle = 0; rudder = 0; pitch = 0; roll = 0;
  helm = new THREE.Vector3(0, 0.43, -0.72); winchSeat = new THREE.Vector3(0, 0.43, 1.75);
  winch = new Winch();
  private wheel = model('boat_wheel'); private drum = model('winch_drum'); private prop = model('boat_prop'); private hook = model('hook');
  private line: THREE.Line; private linePos = new Float32Array(3 * 14); private vy = 0; private vp = 0; private vr = 0; private reelKick = 0; private prey: THREE.Object3D | null = null; private wakeT = 0;
  private drift = new THREE.Vector3(); private hookW = new THREE.Vector3(0, -1, 0);
  cabinLight = new THREE.Object3D();

  constructor(private g: Game, p: THREE.Vector3, yaw: number) {
    const body = model('boat'), skin: THREE.Mesh[] = []; body.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material === mats.paint_navy) skin.push(m); });
    g.ocean.uniforms.tHull.value = hullTexture(skin);
    this.group.add(body, this.wheel, this.drum, this.prop);
    this.wheel.position.set(0, 1.5, -1.24); this.wheel.rotation.x = -0.35;
    this.drum.position.set(0, 0.86, 2.6); this.prop.position.set(0, -0.35, 4.15);
    this.group.rotation.order = 'YXZ';
    g.scene.add(this.group, this.hook);
    this.set.pos.copy(p); this.set.yaw = yaw; this.set.radius = 7; this.set.sync();
    const B = this.set.boxes, W = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => B.push(box(cx, cy, cz, sx, sy, sz));
    W(0, -0.3, 0.8, 2.95, 1.46, 6.4); W(0, -0.3, -3.2, 2.1, 1.46, 1.8);
    for (const s of [-1, 1]) { W(s * 1.52, 0.55, 0.9, 0.14, 1.05, 6.2); W(s * 1.15, 0.85, -3.1, 0.2, 1.3, 2.0); W(s * 1.05, 1.5, -0.85, 0.1, 2.2, 2.1); W(s * 0.82, 1.5, 0.2, 0.55, 2.2, 0.1); }
    W(0, 0.8, -4.2, 1.6, 1.3, 0.3); W(0, 0.5, 4.02, 3, 0.9, 0.16);
    W(0, 1.5, -1.9, 2.2, 2.2, 0.1); W(0, 0.95, -1.6, 1.9, 1.05, 0.5); W(0, 2.66, -0.85, 2.5, 0.12, 2.6); W(-1.05, 0.68, 1.7, 0.6, 0.5, 0.9); W(0, 0.7, 2.6, 1.1, 0.6, 0.6);
    g.phys.sets.push(this.set);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3));
    this.line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xd8d2c0 })); this.line.frustumCulled = false;
    g.scene.add(this.line);
    const L = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), at = (v: THREE.Vector3) => ({ get pos() { return g.boat.set.toWorld(v, new THREE.Vector3()); } });
    g.interactables.push(
      Object.assign(at(L(0, 1.5, -1.3)), { r: 2.3, label: () => (g.player.seat ? null : 'Prendre la barre'), use: () => { this.sit('helm'); } }) as never,
      Object.assign(at(L(0, 1.0, 2.6)), { r: 2.2, label: () => (g.player.seat ? null : 'Utiliser le treuil'), use: () => { this.sit('winch'); } }) as never,
    );
  }
  get pos() { return this.set.pos; }
  get yaw() { return this.set.yaw; }
  private sit(s: 'helm' | 'winch') { const p = this.g.player; p.seat = s; p.yaw = this.set.yaw + (s === 'winch' ? Math.PI : 0); p.pitch = -0.08; this.g.audio.play('click'); }
  leave() { const p = this.g.player; if (p.seat === 'winch') this.winch.stop(); p.seat = null; this.throttle = 0; this.rudder = 0; }

  update(dt: number) {
    const g = this.g, s = this.set, i = g.input, helm = g.player.seat === 'helm' && i.enabled;
    s.sync();
    const thr = helm ? i.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) : 0, rud = helm ? i.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) : 0;
    const boost = helm && i.down('ShiftLeft') ? 1.45 : 1;
    this.throttle += (thr - this.throttle) * damp(1.6, dt); this.rudder += (rud - this.rudder) * damp(2.6, dt);
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    this.speed += (this.throttle * (this.throttle > 0 ? 7.2 * boost * (1 + g.upgrades.engine * 0.25) : 3.5) - this.speed * 0.62) * dt;
    s.yaw += this.rudder * clamp(this.speed * 0.16, -0.5, 0.75) * dt;
    this.drift.multiplyScalar(Math.exp(-0.8 * dt));
    if (g.mode === 'ocean' && !g.player.seat && Math.abs(this.speed) < 0.4) this.speed *= Math.exp(-2 * dt);
    s.pos.x += (fx * this.speed + this.drift.x) * dt; s.pos.z += (fz * this.speed + this.drift.z) * dt;
    // échouage et collision avec la base
    for (const d of [-4.2, 0, 3.6]) {
      const x = s.pos.x + fx * -d, z = s.pos.z + fz * -d, h = g.terrain.height(x, z);
      if (h > -1.3) { const e = 1.5, nx = g.terrain.height(x + e, z) - g.terrain.height(x - e, z), nz = g.terrain.height(x, z + e) - g.terrain.height(x, z - e), l = Math.hypot(nx, nz) || 1; s.pos.x -= (nx / l) * dt * 5; s.pos.z -= (nz / l) * dt * 5; if (Math.abs(this.speed) > 2) { g.audio.play('thud'); g.player.shake = 0.6; } this.speed *= Math.exp(-5 * dt); }
      const q = g.base.pushOut(x, z, 1.75) ?? g.relays.pushOut(x, z, 1.75);
      if (q) { s.pos.x += q.x; s.pos.z += q.z; if (Math.abs(this.speed) > 3) { g.audio.play('metal'); g.player.shake = 0.5; } this.speed *= Math.exp(-6 * dt); }
    }
    const R = Math.hypot(s.pos.x, s.pos.z);
    if (R > WORLD_R) { s.pos.x *= WORLD_R / R; s.pos.z *= WORLD_R / R; g.ui.toast('Courants infranchissables — faites demi-tour', 'warn'); }
    // flottabilité : quatre points d'appui, ressorts amortis
    const H = (lx: number, lz: number) => { const c = Math.cos(s.yaw), k = Math.sin(s.yaw); return g.ocean.height(s.pos.x + lx * c + lz * k, s.pos.z - lx * k + lz * c); };
    const a = H(0, -3.4), b = H(0, 3.2), l = H(-1.4, 0), r = H(1.4, 0), ty = (a + b + l + r) / 4 + 0.03;
    this.vy += ((ty - s.pos.y) * 22 - this.vy * 6.5) * dt; s.pos.y += this.vy * dt;
    const tp = Math.atan2(a - b, 6.6) + this.speed * 0.006 + this.throttle * 0.02, tr = Math.atan2(r - l, 2.8) * 0.75 + this.rudder * this.speed * 0.012;
    this.vp += ((tp - this.pitch) * 15 - this.vp * 5) * dt; this.pitch += this.vp * dt;
    this.vr += ((tr - this.roll) * 13 - this.vr * 4) * dt; this.roll += this.vr * dt;
    this.group.position.copy(s.pos); this.group.rotation.set(this.pitch, s.yaw, this.roll);
    this.wheel.rotation.z = this.rudder * 2.4; this.prop.rotation.z += this.speed * dt * 9;
    this.group.updateMatrixWorld(); g.ocean.uniforms.uBoatInv.value.copy(this.group.matrixWorld).invert();
    g.ocean.uniforms.uBoat.value.set(s.pos.x, s.pos.z, s.yaw, Math.abs(this.speed));
    if (this.speed > 4 && (this.wakeT -= dt) < 0) {
      this.wakeT = 0.06;
      const p = s.toWorld(new THREE.Vector3(Math.random() < 0.5 ? -1.1 : 1.1, 0.25, -3.4), new THREE.Vector3());
      g.fx.splash(p, 2, 1 + this.speed * 0.22);
    }
    const near = clamp(1 - g.player.pos.distanceTo(s.pos) / 40, 0, 1);
    g.audio.loop('engine', near * (g.mode === 'ocean' ? (helm ? 0.05 : 0) + Math.abs(this.throttle) * 0.13 : 0), 42 + Math.abs(this.speed) * 7);
    this.updateWinch(dt);
  }

  private updateWinch(dt: number) {
    const g = this.g, w = this.winch, i = g.input, on = g.player.seat === 'winch' && i.enabled;
    const tip = this.group.localToWorld(new THREE.Vector3(0, 2.1, 3.95));
    if (on) {
      if (i.wheel < 0) this.reelKick = Math.min(1, this.reelKick + 0.34);
      this.reelKick = Math.max(0, this.reelKick - dt * 1.7);
      const reel = Math.max(i.buttons & 1 ? 0.8 : 0, this.reelKick), give = i.buttons & 4 || i.wheel > 0 ? 1 : 0, act = !!(i.clicked & 1);
      const ground = Math.max(2, -g.terrain.height(tip.x, tip.z));
      if (w.state === 'idle') { if (act) { w.start(ground); g.audio.play('splash', 0.5); } } else {
        w.luck = g.fauna.schools.some((s) => Math.hypot(s.x - tip.x, s.z - tip.z) < 18) ? 1 : 0;
        w.maxDepth = ground; w.strength = 1 + g.upgrades.line * 0.7;
        const c = w.catch, ev = w.update(dt, w.state === 'bite' ? 0 : reel, give, act);
        if (ev === 'bite') g.audio.play('bite');
        if (ev === 'hooked') { g.ui.toast('Ferré ! Remontez sans casser le fil', 'good'); this.prey = model(ITEMS[c?.id ?? w.catch!.id].model); this.prey.scale.setScalar((w.catch!.id === 'fish' ? 2.4 : w.catch!.id === 'rarefish' ? 3.6 : 1.1)); this.hook.add(this.prey); this.prey.position.y = -0.15; if (w.catch!.id.includes('fish')) this.prey.rotation.x = Math.PI / 2; }
        if (ev === 'missed') g.ui.toast('Trop tard…', 'warn');
        if (ev === 'snapped') { g.ui.toast('Le fil a cassé !', 'warn'); g.audio.play('snap'); }
        if (ev === 'escaped') g.ui.toast('La prise s’est décrochée', 'warn');
        if (ev === 'landed') { const n = c!.id === 'fish' && c!.weight > 1 ? 2 : c!.id === 'titanium' ? 4 : 1; g.inv.add(c!.id, n); g.ui.toast(`${c!.name} remonté`, 'good'); g.audio.play('loot'); g.fx.splash(new THREE.Vector3(tip.x, 0, tip.z), 40, 4); g.stats.caught++; w.stop(); }
        if (ev && ev !== 'bite' && ev !== 'hooked') { this.prey?.removeFromParent(); this.prey = null; }
      }
      g.audio.loop('reel', w.state !== 'idle' ? reel * 0.035 + w.tension * 0.012 : 0, 80 + reel * 60 + w.tension * 260);
      this.drum.rotation.x += (reel * 7 - give * 5 - (w.state === 'lowering' ? 6 : 0)) * dt;
      if (w.tension > 0.85) g.player.shake = Math.max(g.player.shake, 0.22);
      g.ui.fishing({ state: w.state, depth: w.depth, max: ground, tension: w.tension, zone: zoneAt(w.depth || ground).name, name: w.catch?.name, luck: w.luck });
    } else { g.audio.loop('reel', 0); g.ui.fishing(null); if (this.prey) { this.prey.removeFromParent(); this.prey = null; } }
    // fil + grappin
    const act = w.state !== 'idle', sway = w.state === 'reeling' ? Math.sin(g.time * 2.3) * 1.6 * Math.min(1, w.tension * 1.5) : 0;
    const tgt = act ? new THREE.Vector3(tip.x + sway, -w.depth, tip.z + sway * 0.6) : new THREE.Vector3(tip.x, tip.y - 0.75, tip.z);
    this.hookW.lerp(tgt, act ? damp(6, dt) : 1);
    if (g.mode !== 'ocean') return;
    this.hook.position.copy(this.hookW); this.hook.position.y -= 0.45;
    const slack = act ? Math.max(0, 0.35 - w.tension) * 2 : 0;
    for (let k = 0; k < 14; k++) {
      const t = k / 13, q = this.hookW;
      this.linePos.set([tip.x + (q.x - tip.x) * t + Math.sin(t * 9 + g.time) * slack * 0.12, tip.y + (q.y - tip.y) * t, tip.z + (q.z - tip.z) * t + Math.sin(t * Math.PI) * slack * 0.5], k * 3);
    }
    this.line.geometry.attributes.position.needsUpdate = true;
  }
  setVisible(v: boolean) { this.group.visible = this.line.visible = this.hook.visible = v; }
}
