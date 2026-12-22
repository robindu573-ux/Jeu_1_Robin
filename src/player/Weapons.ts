import * as THREE from 'three';
import { BATCH } from '../render/Batcher';
import type { Game } from '../Game';
import { assembly, model, ownMaterial } from '../core/Assets';
import { ITEMS } from '../items';
import { clamp, damp, lerp, smooth } from '../core/util';
import type { Target } from './Combat';

export type WeaponId = 'harpoon' | 'plasma' | 'knife' | 'scatter' | 'torpedo' | 'arc';
export const SLOTS: WeaponId[] = ['harpoon', 'plasma', 'knife', 'scatter', 'torpedo', 'arc'];
interface Def { name: string; dmg: number; rate: number; mag: number; reload: number; ammo: 'harpoon' | 'cell' | 'shell' | 'torp' | null; icon: string; kick: number; auto: boolean; pos: [number, number, number]; aim: [number, number, number]; /** Bout du canon (y, z) dans le repère de l'arme. */ muz: [number, number]; }
export const WEAPONS: Record<WeaponId, Def> = {
  harpoon: { name: 'Harpon pneumatique', dmg: 78, rate: 0.5, mag: 1, reload: 1.9, ammo: 'harpoon', icon: 'harpoon_gun', kick: 1, auto: false, pos: [0.15, -0.17, -0.3], aim: [0, -0.1195, -0.24], muz: [0.075, -0.52] },
  plasma: { name: 'Fusil à impulsion', dmg: 15, rate: 0.115, mag: 30, reload: 1.7, ammo: 'cell', icon: 'plasma_gun', kick: 0.3, auto: true, pos: [0.14, -0.175, -0.31], aim: [0, -0.139, -0.26], muz: [0.072, -0.47] },
  knife: { name: 'Outil de découpe', dmg: 34, rate: 0.42, mag: 0, reload: 0, ammo: null, icon: 'knife', kick: 0, auto: true, pos: [0.2, -0.17, -0.36], aim: [0.17, -0.15, -0.34], muz: [0, -0.2] },
  scatter: { name: 'Canon à dispersion', dmg: 14, rate: 0.62, mag: 6, reload: 2.1, ammo: 'shell', icon: 'scatter_gun', kick: 1.1, auto: false, pos: [0.15, -0.17, -0.3], aim: [0, -0.1325, -0.24], muz: [0.086, -0.48] },
  torpedo: { name: 'Lance-torpilles', dmg: 210, rate: 0.9, mag: 1, reload: 2.5, ammo: 'torp', icon: 'torpedo_gun', kick: 1.3, auto: false, pos: [0.16, -0.19, -0.3], aim: [0, -0.158, -0.26], muz: [0.07, -0.44] },
  arc: { name: 'Projecteur d’arcs', dmg: 13, rate: 0.1, mag: 0, reload: 0, ammo: null, icon: 'arc_gun', kick: 0.12, auto: true, pos: [0.17, -0.19, -0.39], aim: [0.05, -0.16, -0.32], muz: [0.074, -0.45] },
};

export class Weapons {
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(55, 1, 0.01, 10);
  current: WeaponId = 'harpoon';
  owned = new Set<WeaponId>(['harpoon', 'knife']);
  mag: Record<WeaponId, number> = { harpoon: 1, plasma: 30, knife: 0, scatter: 6, torpedo: 1, arc: 0 };
  reloading = 0;
  heat = 0;
  light = new THREE.DirectionalLight(0xffffff, 2);
  hemi = new THREE.HemisphereLight(0xffffff, 0x334455, 1);
  torch = new THREE.PointLight(0xfff0dd, 0, 3, 1.5);
  private flash = new THREE.PointLight(0x55ccff, 0, 3, 1.5);
  private rig = new THREE.Group();
  private guns: Record<WeaponId, { g: THREE.Group; r: THREE.Object3D; l: THREE.Object3D; mag?: THREE.Object3D; pump?: THREE.Object3D; lp: THREE.Vector3; lr: THREE.Euler }>;
  private muzzle: THREE.Mesh; private flashCol = new THREE.Color();
  /** Écran de munitions du fusil à impulsion. */
  private screen = Object.assign(document.createElement('canvas'), { width: 128, height: 80 }); private screenTex = new THREE.CanvasTexture(this.screen); private shown = '';
  /** Douilles éjectées, dans le repère de la vue. */
  private brass: { o: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; t: number }[] = []; private brassN = 0; private pumpT = 1; private racked = true;
  private coil: THREE.MeshStandardMaterial;
  private cd = 0; private equip = 0; private next: WeaponId | null = null;
  private kick = 0; private kickV = 0; private swayX = 0; private swayY = 0; private slash = 0; private combo = 1; private struck = true; private low = 0; private roll = 0;

  constructor(private g: Game) {
    this.scene.add(this.light, this.hemi, this.torch, this.flash, this.rig);
    this.light.position.set(1, 2, 1);
    this.torch.position.set(0.1, 0.25, 0.1);
    this.cam.rotation.order = 'YXZ'; this.cam.layers.enable(BATCH);
    const mk = (gun: string, grip: [number, number, number], tilt: number, lp: [number, number, number], lr: [number, number, number], mag?: string, mp?: [number, number, number]) => {
      const g = new THREE.Group();
      g.add(model(gun));
      const r = assembly('hand_r', 'hand_r_cuff'); r.position.set(...grip); r.rotation.x = tilt; g.add(r);
      const l = assembly('hand_l', 'hand_l_cuff'); l.position.set(...lp); l.rotation.set(...lr); g.add(l);
      let m: THREE.Object3D | undefined;
      if (mag) { m = model(mag); m.position.set(...mp!); m.userData.p = m.position.clone(); g.add(m); }
      g.traverse((o) => { o.frustumCulled = false; o.castShadow = o.receiveShadow = false; });
      this.rig.add(g); g.visible = false;
      return { g, r, l, mag: m, lp: new THREE.Vector3(...lp), lr: new THREE.Euler(...lr) };
    };
    // le tube du projecteur d'arcs est tout près de l'œil : version adoucie de la matière lumineuse
    const soften = <T extends { g: THREE.Group }>(w: T) => { w.g.traverse((o) => { const m = o as THREE.Mesh, a = m.material as THREE.MeshStandardMaterial; if (m.isMesh && a.emissiveIntensity && a.emissive.getHex()) { m.material = a.clone(); (m.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.min(a.emissiveIntensity, 0.9); } }); return w; };
    this.guns = {
      harpoon: mk('harpoon_gun', [0, -0.03, 0.17], -0.21, [0, 0.022, -0.17], [0.95, 0.25, 0.1], 'harpoon_bolt', [0, 0.075, -0.3]),
      plasma: mk('plasma_gun', [0, -0.03, 0.12], -0.21, [0, 0.018, -0.22], [0.95, 0.25, 0.1], 'plasma_cell', [0, -0.012, -0.079]),
      scatter: mk('scatter_gun', [0, -0.03, 0.12], -0.21, [0, 0.036, -0.17], [0.95, 0.25, 0.1], 'shell', [0, 0.03, -0.06]),
      torpedo: mk('torpedo_gun', [0, -0.03, 0.12], -0.21, [0, -0.035, -0.168], [-0.1, 0.1, 0.05], 'torp', [0, 0.07, -0.29]),
      arc: soften(mk('arc_gun', [0, -0.03, 0.12], -0.21, [0, -0.03, -0.16], [-0.1, 0.1, 0.05])),
      knife: mk('knife', [0, 0.005, 0], -1.35, [-0.42, -0.3, 0.02], [0.2, 0.3, 0.2]),
    };
    { const s = this.guns.scatter; s.pump = model('scatter_pump'); s.pump.position.set(0, 0.053, -0.19); s.pump.traverse((o) => { o.frustumCulled = false; o.castShadow = o.receiveShadow = false; }); s.g.add(s.pump); }
    { // écran incliné vers l'œil, à l'arrière du fusil
      this.screenTex.colorSpace = THREE.SRGBColorSpace; const q = new THREE.Mesh(new THREE.PlaneGeometry(0.0285, 0.0165), new THREE.MeshBasicMaterial({ map: this.screenTex })); q.position.set(0, 0.1137, 0.0508); q.rotation.x = -0.23; q.frustumCulled = false; this.guns.plasma.g.add(q);
    }
    for (let i = 0; i < 6; i++) { const o = model('shell'); o.scale.setScalar(0.5); o.visible = false; o.traverse((c) => { c.frustumCulled = false; c.castShadow = c.receiveShadow = false; }); this.scene.add(o); this.brass.push({ o, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 0 }); }
    this.coil = ownMaterial(this.guns.plasma.g, 'em_cyan');
    this.muzzle = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { a: { value: 0 }, s: { value: 0 }, c: { value: this.flashCol } },
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; uniform float a, s; uniform vec3 c; void main(){ float r = length(u), t = atan(u.y, u.x); float k = pow(max(1. - r, 0.), 3.) * 3. + pow(max(1. - r * (1.3 + .9 * sin(t * 5. + s)), 0.), 2.) * 1.4; k *= smoothstep(1., .45, r); gl_FragColor = vec4(c * k * 3., k * a); }',
    }));
    this.rig.add(this.muzzle);
    this.show('harpoon');
  }
  /** Caractéristiques de l'arme en main, améliorations d'atelier comprises. */
  get def(): Def { return this.stats(this.current); }
  stats(w: WeaponId): Def {
    const d = WEAPONS[w], n = w === 'knife' ? 0 : this.g.upgrades[w]; if (!n) return d; const o = { ...d };
    if (w === 'harpoon' || w === 'torpedo') o.reload *= 0.65; if (w === 'plasma') o.mag = 45; if (w === 'scatter') o.mag = 9; if (w === 'arc' && n >= 3) o.dmg *= 1.3; if (w === 'torpedo' && n >= 3) o.dmg *= 1.3;
    return o;
  }
  private show(w: WeaponId) { this.current = w; for (const k in this.guns) this.guns[k as WeaponId].g.visible = k === w; this.equip = 1; this.reloading = 0; this.cd = 0.3; this.pumpT = 1; }
  select(w: WeaponId) { if (!this.owned.has(w) || w === this.current || this.next) return; this.next = w; this.reloading = 0; this.g.audio.play('click', 0.7); }
  cycle(d: number) { const o = SLOTS.filter((w) => this.owned.has(w)); this.select(o[(o.indexOf(this.current) + d + o.length) % o.length]); }
  reload() {
    const d = this.def;
    if (!d.ammo || this.reloading > 0 || this.mag[this.current] >= d.mag || this.next) return;
    if (!this.g.inv.count(d.ammo)) { this.g.audio.play('dry'); this.g.ui.toast(`Plus de munitions : ${ITEMS[d.ammo].name}`, 'warn'); return; }
    this.reloading = d.reload; this.g.audio.play('reload1');
  }

  /** usable : le joueur a les mains libres. */
  update(dt: number, usable: boolean) {
    const g = this.g, p = g.player, i = g.input, was = this.current;
    this.cd -= dt; this.heat = Math.max(0, this.heat - dt * 0.8);
    // rangement / sortie
    if (this.next) { this.equip = Math.min(1, this.equip + dt * 5); if (this.equip >= 1) { this.show(this.next); this.next = null; } } else this.equip = Math.max(0, this.equip - dt * 3.6);
    const d = this.def, cur = this.guns[this.current]; if (was !== this.current) this.shown = '';
    this.low += ((usable ? 0 : 1) - this.low) * damp(8, dt);
    const ready = usable && this.equip < 0.25 && !this.next;
    p.aim = lerp(p.aim, ready && i.buttons & 4 && this.current !== 'knife' && this.reloading <= 0 ? 1 : 0, damp(11, dt));
    if (p.aim < 0.01) p.aim = 0;
    if (usable) {
      SLOTS.forEach((w, k) => { if (i.hit('Digit' + (k + 1))) this.select(w); });
      if (i.wheel) this.cycle(i.wheel);
      if (i.hit('KeyR')) this.reload();
    }
    if (this.reloading > 0) {
      const was = this.reloading; this.reloading -= dt;
      if (was > d.reload * 0.42 && this.reloading <= d.reload * 0.42) g.audio.play('reload2');
      if (this.reloading <= 0) { g.inv.take({ [d.ammo!]: 1 }); this.mag[this.current] = d.mag; }
    } else if (ready && this.cd <= 0 && (d.auto ? i.buttons & 1 : i.clicked & 1)) this.fire(d);
    if (ready && d.mag === 1 && !this.mag[this.current] && this.cd < -0.05 && !this.reloading && g.inv.count(d.ammo!)) this.reload();

    // --- animation de la vue FPS ---
    this.kickV += (-this.kick * 190 - this.kickV * 17) * dt; this.kick += this.kickV * dt; this.roll *= Math.exp(-9 * dt);
    this.swayX += (clamp(-i.dx * 0.0011, -0.05, 0.05) - this.swayX) * damp(9, dt); this.swayY += (clamp(i.dy * 0.0011, -0.05, 0.05) - this.swayY) * damp(9, dt);
    const t = g.time, a = p.aim, k = 1 - a * 0.85, e = this.equip * this.equip * (3 - 2 * this.equip) + this.low * 1.1;
    const run = p.grounded && Math.hypot(p.vel.x, p.vel.z) > 5.2 && !p.seat ? 1 : 0;
    const G = cur.g;
    G.position.set(lerp(d.pos[0], d.aim[0], a), lerp(d.pos[1], d.aim[1], a), lerp(d.pos[2], d.aim[2], a));
    G.position.x += (Math.sin(p.bobT) * 0.011 + this.swayX * 0.5) * k; G.position.y += (-Math.abs(Math.cos(p.bobT)) * 0.012 + Math.sin(t * 1.6) * 0.0025 + this.swayY * 0.4) * k - e * 0.34 - p.landKick * 0.05;
    G.position.z += this.kick * 0.085 * d.kick;
    G.rotation.set(this.kick * 0.22 * d.kick - e * 0.7 + this.swayY * 1.2 * k - run * 0.12, this.swayX * 1.4 * k + run * 0.35 + (p.swimming ? Math.sin(t * 1.1) * 0.02 : 0), this.swayX * 1.1 * k + Math.sin(p.bobT) * 0.012 * k + this.roll);
    if (p.swimming) G.position.y += Math.sin(t * 1.15 + 0.6) * 0.007 * k;
    cur.l.position.copy(cur.lp); cur.l.rotation.copy(cur.lr);
    if (cur.mag) { cur.mag.position.copy(cur.mag.userData.p); cur.mag.visible = this.current === 'plasma' || (d.mag === 1 && this.mag[this.current] > 0); cur.mag.rotation.set(0, 0, 0); }
    if (this.current === 'scatter') this.animPump(dt, cur);
    if (this.current === 'plasma') this.drawScreen();
    this.shells(dt);
    if (this.reloading > 0) this.animReload(1 - this.reloading / d.reload, cur, G);
    if (this.current === 'knife') this.animKnife(dt, G);
    // lumières de bouche
    const m = this.muzzle.material as THREE.ShaderMaterial;
    m.uniforms.a.value *= Math.exp(-28 * dt); this.flash.intensity *= Math.exp(-22 * dt);
    this.muzzle.visible = m.uniforms.a.value > 0.02;
    this.muzzle.position.copy(G.position).add(new THREE.Vector3(0, ...d.muz).applyEuler(G.rotation)); this.flash.position.copy(this.muzzle.position);
    this.coil.emissiveIntensity = 1.6 + this.heat * 7;
  }
  /** Pompe : recul puis retour, la main suit, la douille sort au bout de la course. */
  private animPump(dt: number, cur: Weapons['guns']['harpoon']) {
    if (this.pumpT < 1) {
      this.pumpT = Math.min(1, this.pumpT + dt / 0.46);
      if (!this.racked && this.pumpT > 0.5) { this.racked = true; this.g.audio.play('reload2', 0.8); const b = this.brass[this.brassN++ % this.brass.length]; b.t = 0.9; b.o.visible = true; b.o.position.set(0.03, 0.082, 0.02).applyEuler(cur.g.rotation).add(cur.g.position); b.v.set(0.75 + Math.random() * 0.3, 0.75 + Math.random() * 0.3, 0.25); b.w.set(9, 4 + Math.random() * 8, 14); }
    }
    const q = this.pumpT, z = smooth(0.18, 0.5, q) * smooth(0.95, 0.6, q) * 0.085;
    cur.pump!.position.z = -0.19 + z; cur.l.position.z += z; cur.g.rotation.x += z * 0.6; cur.g.rotation.z += z * 0.9;
  }
  private shells(dt: number) {
    for (const b of this.brass) { if (b.t <= 0) continue; b.t -= dt; b.v.y -= (this.g.player.headUnder ? 0.8 : 4.6) * dt; b.o.position.addScaledVector(b.v, dt); b.o.rotation.x += b.w.x * dt; b.o.rotation.y += b.w.y * dt; b.o.rotation.z += b.w.z * dt; if (b.t <= 0) b.o.visible = false; }
  }
  private drawScreen() {
    const n = this.reloading > 0 ? -1 : this.mag.plasma, hot = this.heat > 0.6, key = `${n}|${hot}|${this.def.mag}`; if (key === this.shown) return; this.shown = key;
    const c = this.screen.getContext('2d')!, low = n >= 0 && n <= 8; c.fillStyle = '#04161c'; c.fillRect(0, 0, 128, 80); c.fillStyle = low ? '#ff6a4a' : hot ? '#ffb347' : '#6fe6ff';
    c.font = '700 54px "Arial Narrow", sans-serif'; c.textAlign = 'center'; c.fillText(n < 0 ? '--' : ('' + n).padStart(2, '0'), 64, 52);
    c.globalAlpha = 0.3; c.fillRect(10, 64, 108, 7); c.globalAlpha = 1; c.fillRect(10, 64, 108 * Math.max(0, n) / this.def.mag, 7); this.screenTex.needsUpdate = true;
  }
  private animReload(q: number, cur: Weapons['guns']['harpoon'], G: THREE.Group) {
    const tilt = smooth(0, 0.16, q) * smooth(1, 0.84, q);
    G.rotation.z += tilt * 0.42; G.rotation.x += tilt * 0.2; G.position.y -= tilt * 0.02; G.position.x -= tilt * 0.05;
    const down = smooth(0.12, 0.34, q) * smooth(0.66, 0.44, q); // la main descend chercher la munition
    const base = cur.mag!.userData.p as THREE.Vector3;
    if (this.def.mag === 1) {
      const ins = smooth(0.46, 0.62, q), push = smooth(0.62, 0.8, q), hold = smooth(0.4, 0.5, q) * smooth(0.92, 0.82, q);
      cur.mag!.visible = q > 0.36;
      cur.mag!.position.set(lerp(-0.12, base.x, ins), lerp(-0.34, base.y, ins), lerp(base.z - 0.26, base.z, push)); cur.mag!.rotation.x = (1 - ins) * 0.6;
      cur.l.position.y -= down * 0.4; cur.l.position.x -= down * 0.06;
      cur.l.position.lerp(new THREE.Vector3(0, base.y - 0.02, cur.mag!.position.z - 0.12), hold * ins);
    } else {
      if (this.current === 'scatter') cur.mag!.visible = q > 0.2 && q < 0.7;
      const out = smooth(0.14, 0.32, q), inn = smooth(0.48, 0.66, q), c = q < 0.4 ? out : 1 - inn;
      cur.mag!.position.set(base.x - c * 0.04, base.y - c * 0.36, base.z + c * 0.03); cur.mag!.rotation.z = c * 0.5;
      const h = smooth(0.06, 0.16, q) * smooth(0.95, 0.78, q);
      cur.l.position.lerp(new THREE.Vector3(cur.mag!.position.x, cur.mag!.position.y - 0.045, cur.mag!.position.z), h);
      cur.l.rotation.set(lerp(cur.lr.x, 0, h), 0, lerp(cur.lr.z, 0, h));
      if (q > 0.62 && q < 0.7) G.position.y += 0.012;
    }
  }
  private animKnife(dt: number, G: THREE.Group) {
    if (this.slash > 0) this.slash = Math.max(0, this.slash - dt / 0.36);
    const q = 1 - this.slash;
    if (!this.struck && q > 0.28) {
      this.struck = true;
      const p = this.g.player, r = this.g.combat.melee(p.eye, p.dir, 2.3, WEAPONS.knife.dmg * this.g.power * (1 + this.g.upgrades.tool * 0.5));
      if (r === 'flesh') { this.g.audio.play('stab'); p.shake = Math.min(1, p.shake + 0.12); } else if (r) { this.g.audio.play('metal', 0.7); p.shake = Math.min(1, p.shake + 0.1); }
    }
    G.rotation.y += 0.45; G.rotation.x += 0.1; G.rotation.z += -0.35;
    if (this.slash > 0) {
      const w = Math.sin(Math.min(1, q * 1.5) * Math.PI), s = this.combo;
      G.position.x += -s * lerp(-0.16, 0.34, smooth(0.05, 0.5, q)) * w; G.position.z -= w * 0.16; G.position.y += w * 0.07;
      G.rotation.y += s * w * 0.9; G.rotation.z += s * w * 0.9; G.rotation.x -= w * 0.3;
    }
  }
  /** Faisceau : touche l'ennemi le plus proche de la mire, puis rebondit sur deux voisins. */
  private zap(d: Def) {
    const g = this.g, p = g.player, lv = g.upgrades.arc, cost = lv ? 1.33 : 1.9; this.cd = d.rate;
    if (p.energy < cost) { this.cd = 0.35; if (g.input.clicked & 1) { g.audio.play('dry'); g.ui.toast('Énergie épuisée', 'warn'); } return; }
    p.energy -= cost; p.drainT = 1.1;
    const dir = p.dir, right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw)), from = p.eye.clone().addScaledVector(dir, 0.75).addScaledVector(right, 0.13).add(new THREE.Vector3(0, -0.09, 0)), range = (g.isWet(p.eye) ? 15 : 12) * (lv >= 3 ? 1.4 : 1);
    let best: Target | null = null, bs = 0;
    for (const t of g.combat.targets) {
      if (!t.alive || t.team === 'friend') continue; const v = t.pos.clone().sub(p.eye), l = v.length(); if (l > range + t.radius) continue;
      const a = v.dot(dir) / l, s = a - l * 0.004 - (t.team === 'prop' ? 0.05 : 0); if (a > Math.cos(0.16 + t.radius / Math.max(l, 0.5)) && s > bs && (t.team === 'prop' || g.phys.clear(p.eye, t.pos))) { bs = s; best = t; }
    }
    const hit = new Set<Target>(); let a = from, t = best, k = 1;
    if (!t) { const w = g.phys.ray(p.eye, dir, 9), e = p.eye.clone().addScaledVector(dir, w?.dist ?? 9); g.combat.arc(from, e, 0.09, 0.009); if (w) g.fx.sparks(e, w.normal, 3, [0.5, 0.85, 1], g.isWet(e)); }
    while (t && hit.size < (lv >= 2 ? 5 : 3)) {
      hit.add(t); const c = t.pos.clone(); g.combat.arc(a, c, 0.1, 0.014 * k); t.hurt(d.dmg * g.power * k, 'arc', c, c.clone().sub(a).normalize()); a = c; k *= 0.7;
      t = null; let bd = 6.5; for (const o of g.combat.targets) { const l = o.pos.distanceTo(c); if (o.alive && o.team === 'foe' && !hit.has(o) && l < bd) { bd = l; t = o; } }
    }
    g.audio.play('zap', 0.45); g.muzzleLight(from, 0x88ccff); this.kickV += 1.5; this.burstFlash(0.5, 0.45, 0.8, 1); p.shake = Math.min(1, p.shake + 0.03); this.flash.intensity = 0.35; g.alertNearby(p.pos, 14);
  }
  /** Dispersion actuelle, partagée avec le réticule. */
  get spread() {
    const p = this.g.player, w = this.current, a = 1 - p.aim * 0.8, u = this.g.upgrades;
    if (w === 'scatter') return 0.075 * (1 - p.aim * 0.35) * (u.scatter >= 2 ? 0.6 : 1);
    if (w === 'plasma') return a * (0.012 + this.heat * 0.03) * (u.plasma >= 2 ? 0.5 : 1);
    return a * 0.002;
  }
  private burstFlash(a: number, r: number, g: number, b: number) { const m = this.muzzle.material as THREE.ShaderMaterial; m.uniforms.a.value = a; m.uniforms.s.value = Math.random() * 9; this.flashCol.setRGB(r, g, b); this.muzzle.rotation.z = Math.random() * 6; }
  private fire(d: Def) {
    const g = this.g, p = g.player, i = g.input;
    if (this.current === 'arc') return this.zap(d);
    if (this.current === 'knife') { this.cd = d.rate; this.slash = 1; this.combo *= -1; this.struck = false; g.audio.play('knife'); return; }
    if (this.mag[this.current] <= 0) { this.cd = 0.3; if (i.clicked & 1) g.audio.play('dry'); this.reload(); return; }
    this.mag[this.current]--; this.cd = d.rate;
    const lv = g.upgrades[this.current as 'plasma'], calm = this.current === 'plasma' && lv >= 2 ? 0.5 : 1;
    const dir = p.dir, spread = this.spread * (this.current === 'scatter' ? 0 : 1);
    dir.x += (Math.random() - 0.5) * spread * 2; dir.y += (Math.random() - 0.5) * spread * 2; dir.z += (Math.random() - 0.5) * spread * 2; dir.normalize();
    const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw)), o = p.eye.clone();
    // départ décalé vers le canon, convergence sur le point visé
    const h = g.phys.ray(o, dir, 60), aim = o.clone().addScaledVector(dir, h ? Math.max(h.dist, 2) : 60), clear = !h || h.dist > 1.4;
    let from = clear ? o.clone().addScaledVector(p.dir, 0.55).addScaledVector(right, 0.13 * (1 - p.aim)).add(new THREE.Vector3(0, -0.1 * (1 - p.aim * 0.5), 0)) : o;
    // canon gêné par un angle de mur : on tire depuis l'œil
    { const v = aim.clone().sub(from), l = v.length(), b = g.phys.ray(from, v.divideScalar(l), l); if (b && b.dist < l - 0.5) from = o.clone(); }
    const wet = g.isWet(o), heavy = this.current !== 'plasma', to = aim.sub(from).normalize();
    const speed = { harpoon: wet ? 40 : 62, plasma: 58, scatter: 52, torpedo: wet ? 26 : 34, knife: 0, arc: 0 }[this.current];
    if (this.current === 'scatter') for (let k = 0; k < 8; k++) { const s = this.spread, v = to.clone().add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(s * 2)).normalize(); g.combat.fire('scatter', from, v, speed, d.dmg * g.power, false, lv >= 3 ? { burn: 14 * g.power } : {}); }
    else g.combat.fire(this.current, from, to, speed, d.dmg * g.power * (this.current === 'plasma' && lv >= 3 && this.heat > 0.6 ? 1.4 : 1), false,
      this.current === 'harpoon' ? { pierce: lv >= 2 ? 3 : 0, blast: lv >= 3 ? 0.6 : 0 } : this.current === 'torpedo' ? { home: lv >= 2, radius: lv >= 3 ? 7 : 5 } : {});
    if (this.current === 'scatter') { g.audio.play('explode', 0.32); g.audio.play('thud'); } else g.audio.play(this.current === 'torpedo' ? 'harpoon' : this.current);
    if (this.current === 'scatter') { this.pumpT = 0; this.racked = false; }
    this.kickV += 13 * (heavy ? 1 : 0.75) * calm; this.roll += (Math.random() - 0.5) * (heavy ? 0.12 : 0.035);
    p.recoilP += heavy ? 0.05 : 0.0085 * calm; p.recoilY += (Math.random() - 0.5) * (heavy ? 0.02 : 0.008 * calm); p.pitch = Math.min(1.53, p.pitch + (this.current === 'plasma' ? 0.0022 : 0.004));
    p.shake = Math.min(1, p.shake + (heavy ? 0.32 : 0.08));
    if (this.current === 'plasma') { this.heat = Math.min(1, this.heat + 0.075); this.burstFlash(1, 0.35, 0.85, 1); this.flash.color.set(0x55ccff); this.flash.intensity = 1.2; g.muzzleLight(from, 0x55ccff); }
    else if (this.current === 'scatter' && !wet) { this.burstFlash(1.3, 1, 0.55, 0.18); this.flash.color.set(0xffa040); this.flash.intensity = 1.6; g.muzzleLight(from, 0xffa040); g.fx.smoke(from.clone().addScaledVector(p.dir, 0.4), 3, 0.12, [0.7, 0.75, 0.78]); }
    else if (wet) g.fx.bubbles(from, 16, 0.25); else g.fx.smoke(from.clone().addScaledVector(p.dir, 0.4), 3, 0.12, [0.7, 0.75, 0.78]);
    g.alertNearby(p.pos, this.current === 'harpoon' ? 9 : this.current === 'plasma' ? 15 : 24);
  }
}
