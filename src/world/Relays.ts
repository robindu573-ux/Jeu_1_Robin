import * as THREE from 'three';
import type { Game } from '../Game';
import { model } from '../core/Assets';
import { box, ColliderSet } from '../core/Collision';
import { entries, ITEMS } from '../items';
import { relayCost } from '../progress';
import { RELAYS, type Relay } from './layout';

interface Buoy { r: Relay; g: THREE.Group; set: ColliderSet; light: THREE.MeshStandardMaterial; pos: THREE.Vector3; }

/** Bouées-relais en pleine mer : réparées, elles alimentent la base à distance. */
export class Relays {
  done = new Set<number>(); private list: Buoy[] = [];
  constructor(private g: Game) {
    for (const r of RELAYS) {
      const G = new THREE.Group(), lamp = model('relay_light'), light = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xff2a14, emissiveIntensity: 4 });
      lamp.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = light; }); G.add(model('relay'), lamp); G.position.set(r.x, 0, r.z); g.world.add(G);
      const set = new ColliderSet(); set.pos.set(r.x, 0, r.z); set.radius = 3; set.boxes.push(box(0, -0.1, 0, 1.9, 0.9, 1.9), box(0, 0.75, 0, 0.7, 0.8, 0.5)); set.sync(); g.phys.sets.push(set);
      const b: Buoy = { r, g: G, set, light, pos: new THREE.Vector3(r.x, 1.2, r.z) }; this.list.push(b);
      g.interactables.push({ pos: b.pos, r: 5.2, label: () => this.label(r), use: () => this.repair(b) });
    }
  }
  /** Courant reçu par la base ; le réseau complet donne un bonus. */
  get power() { let p = 0; for (const r of RELAYS) if (this.done.has(r.id)) p += r.kw; return p + (this.done.size === RELAYS.length ? 30 : 0); }
  private label(r: Relay) {
    if (this.done.has(r.id)) return null;
    if (r.tier > this.g.tier) return `Bouée-relais : palier ${r.tier} requis`;
    return `Réparer la bouée-relais (+${r.kw} kW) : ${entries(relayCost(r)).map(([k, n]) => `${n} ${ITEMS[k].name} (${this.g.inv.count(k)})`).join(', ')}`;
  }
  private repair(b: Buoy) {
    const g = this.g, r = b.r; if (this.done.has(r.id)) return;
    if (r.tier > g.tier || !g.inv.take(relayCost(r))) { g.audio.play('locked'); g.ui.toast(r.tier > g.tier ? `Palier ${r.tier} requis` : 'Il manque des pièces', 'warn'); return; }
    this.done.add(r.id); g.audio.play('loot'); g.audio.play('zap'); g.combat.arc(b.g.localToWorld(new THREE.Vector3(0, 4.2, 0)), b.g.localToWorld(new THREE.Vector3(0, 0.8, 0)), 0.5, 0.05);
    g.ui.toast(`Relais ${this.done.size}/${RELAYS.length} en ligne : +${r.kw} kW à la base`, 'good', 'relay');
    if (this.done.size === RELAYS.length) g.ui.toast('Réseau complet : +30 kW', 'good', 'relay');
    // la remise sous tension attire les drones du secteur
    const n = 1 + Math.floor(r.tier / 2); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; g.spawn(r.tier >= 5 && i % 2 ? 'voltdrone' : 'drone', new THREE.Vector3(r.x + Math.cos(a) * 32, 8 + i, r.z + Math.sin(a) * 32), null).provoke(); }
    g.save();
  }
  /** Repousse un disque (le bateau) hors des bouées. */
  pushOut(x: number, z: number, rad: number) { for (const b of this.list) { const dx = x - b.r.x, dz = z - b.r.z, d = Math.hypot(dx, dz), m = rad + 1.25; if (d < m && d > 1e-3) return { x: (dx / d) * (m - d), z: (dz / d) * (m - d) }; } return null; }
  update() {
    const g = this.g, t = g.time;
    for (const b of this.list) {
      const near = Math.hypot(b.r.x - g.cam.position.x, b.r.z - g.cam.position.z); b.g.visible = near < 420; if (near > 420) continue;
      const y = g.ocean.height(b.r.x, b.r.z); b.g.position.y = b.set.pos.y = y; b.pos.y = y + 1.2; b.set.sync();
      b.g.rotation.set(Math.sin(t * 0.9 + b.r.id) * 0.05, b.r.id, Math.cos(t * 0.75 + b.r.id) * 0.05);
      const on = this.done.has(b.r.id); b.light.emissive.set(on ? 0x35ff80 : 0xff2a14); b.light.emissiveIntensity = on ? 5 : Math.sin(t * 2.6 + b.r.id) > 0.55 ? 7 : 0.3;
    }
  }
}
