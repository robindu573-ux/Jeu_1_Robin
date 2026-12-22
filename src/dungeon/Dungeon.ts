import * as THREE from 'three';
import type { Game, Interactable } from '../Game';
import { instanced, mats, model, ownMaterial } from '../core/Assets';
import { box, ColliderSet, type Box } from '../core/Collision';
import { damp, Rng } from '../core/util';
import type { ItemId } from '../items';
import type { Site, Theme } from '../world/layout';
import { bfs, DIR4, generate, type Door, type Plan, type Room } from './generate';
import { Enemy, type EnemyKind, type Nav } from '../enemies/Enemy';
import type { Target } from '../player/Combat';

export const CELL = 12, H = 5;
export interface Style { flooded: boolean; prefix: 'w' | 'b' | 't'; lamp: THREE.Color; safe: THREE.Color; absorb: [number, number, number]; scatter: [number, number, number]; amb: [number, number]; foes: Partial<Record<EnemyKind, number>>; boss: EnemyKind; }
export const STYLES: Record<Theme, Style> = {
  wreck: { flooded: true, prefix: 'w', lamp: new THREE.Color(1, 0.16, 0.07), safe: new THREE.Color(0.4, 0.9, 1), absorb: [0.115, 0.058, 0.05], scatter: [0.006, 0.022, 0.024], amb: [0x4a7a80, 0.3], foes: { angler: 3, drone: 1 }, boss: 'leviathan' },
  bunker: { flooded: false, prefix: 'b', lamp: new THREE.Color(1, 0.14, 0.06), safe: new THREE.Color(1, 0.85, 0.62), absorb: [0.017, 0.018, 0.019], scatter: [0.02, 0.019, 0.021], amb: [0x8a94a4, 0.3], foes: { drone: 3, crawler: 2 }, boss: 'sentinel' },
  temple: { flooded: true, prefix: 't', lamp: new THREE.Color(0.1, 0.95, 0.72), safe: new THREE.Color(0.35, 0.7, 1), absorb: [0.1, 0.05, 0.044], scatter: [0.004, 0.024, 0.028], amb: [0x3f8a86, 0.34], foes: { angler: 3, crawler: 2 }, boss: 'leviathan' },
};
/** Ambiance et faune propres à chaque site ; le thème fournit le reste. */
const VARIANT: Record<string, Partial<Style> & { bossName?: string }> = {
  temple: { foes: { angler: 3, crawler: 2, stalker: 1 }, bossName: 'LÉVIATHAN ANCIEN' },
  tanker: { lamp: new THREE.Color(1, 0.5, 0.08), scatter: [0.02, 0.018, 0.008], foes: { angler: 3, stalker: 1, drone: 2 }, bossName: 'MATRIARCHE DES CUVES' },
  station: { lamp: new THREE.Color(0.55, 0.2, 1), scatter: [0.014, 0.014, 0.028], foes: { drone: 2, crawler: 3, warden: 2 }, bossName: 'SENTINELLE ALPHA' },
  nexus: { lamp: new THREE.Color(1, 0.1, 0.6), safe: new THREE.Color(0.8, 0.85, 1), scatter: [0.02, 0.008, 0.026], foes: { stalker: 3, warden: 2, crawler: 1 }, boss: 'titan' },
  volta: { lamp: new THREE.Color(1, 0.72, 0.1), safe: new THREE.Color(0.5, 0.85, 1), scatter: [0.024, 0.02, 0.01], foes: { voltdrone: 4, warden: 2, crawler: 2 }, boss: 'tempest' },
  ark: { lamp: new THREE.Color(0.25, 0.45, 1), safe: new THREE.Color(1, 0.85, 0.5), scatter: [0.006, 0.012, 0.036], foes: { eel: 4, stalker: 2, voltdrone: 1 }, boss: 'empress' },
};
interface DoorObj { a: Door; leaf: THREE.Object3D; col: Box; open: number; want: boolean; locked: boolean; mat: THREE.MeshStandardMaterial; pos: THREE.Vector3; link: string; ends: [number, number]; }
export interface Lamp { pos: THREE.Vector3; phase: number; kind: 'alarm' | 'steady' | 'bio' | 'core'; color: THREE.Color; power: number; }
/** État conservé d'une visite à l'autre. */
export interface SiteState { looted: Set<string>; key: boolean; cleared: boolean; /** Corruption : 0 à la première visite, +1 à chaque retour après victoire. */ level: number; /** Déjà sécurisé au moins une fois. */ won: boolean; }
export const newSite = (): SiteState => ({ looted: new Set(), key: false, cleared: false, level: 0, won: false });

export class Dungeon implements Nav {
  group = new THREE.Group(); cols = new ColliderSet(); lamps: Lamp[] = [];
  plan: Plan; style: Style;
  private doors: DoorObj[] = []; private inter: Interactable[] = []; private props: Target[] = [];
  private cell = new Map<string, number>(); private vents: THREE.Vector3[] = []; private ventT = 0;
  private bossEnemy: Enemy | null = null; private bossFought = false; private core: THREE.Object3D; private corePos = new THREE.Vector3(); private lampMat: THREE.MeshStandardMaterial;
  spawn = new THREE.Vector3(0, 0.1, 3.6);

  constructor(private g: Game, public site: Site, public state: SiteState) {
    this.plan = generate(site.seed + state.level * 1013, site.rooms);
    const st = (this.style = { ...STYLES[site.theme], ...VARIANT[site.id] }), P = st.prefix;
    const m: Record<string, THREE.Matrix4[]> = {}, at: Record<string, number[]> = {}; let room = 0;
    const put = (n: string, x: number, y: number, z: number, ry = 0, s: number | [number, number, number] = 1) => { (m[n] ??= []).push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s))); (at[n] ??= []).push(room); };
    this.lampMat = (mats.em_lamp as THREE.MeshStandardMaterial).clone();
    this.lampMat.emissive.copy(state.cleared ? st.safe : st.lamp);
    const B = this.cols.boxes, doorKeys = new Set<string>();
    for (const r of this.plan.rooms) for (const c of r.cells) this.cell.set(c.join(), r.id);

    for (const r of this.plan.rooms) {
      const rng = new Rng(r.seed); room = r.id;
      for (const [cx, cz] of r.cells) {
        const X = cx * CELL, Z = cz * CELL;
        for (const i of [-4, 0, 4]) for (const j of [-4, 0, 4]) { put(P + '_floor', X + i, 0, Z + j); put(P + '_ceil', X + i, H, Z + j, rng.int(2) * Math.PI); }
        B.push(box(X, -0.5, Z, CELL, 1, CELL), box(X, H + 0.5, Z, CELL, 1, CELL));
        DIR4.forEach(([dx, dz], d) => {
          if (r.cells.some((c) => c[0] === cx + dx && c[1] === cz + dz)) return;
          const door = r.doors.find((q) => q.dir === d && q.cx === cx && q.cz === cz), ry = [0, -Math.PI / 2, Math.PI, Math.PI / 2][d];
          const nx = X + dx * 5.7, nz = Z + dz * 5.7, tx = -dz, tz = dx;
          for (const k of [-4, 0, 4]) put(k === 0 && door ? P + '_door' : P + '_wall', nx + tx * k, 0, nz + tz * k, ry);
          const wall = (off: number, w: number, y0: number, y1: number) => B.push(box(X + dx * 5.85 + tx * off, (y0 + y1) / 2, Z + dz * 5.85 + tz * off, dx ? 0.36 : w, y1 - y0, dx ? w : 0.36));
          if (door) {
            wall(-3.65, 4.8, 0, H); wall(3.65, 4.8, 0, H); wall(0, 2.6, 3.2, H);
            const link = [r.id, door.to].sort((a, b) => a - b).join('-');
            if (!doorKeys.has(link)) { doorKeys.add(link); this.addDoor(X + dx * 6, Z + dz * 6, !!dx, door, link, r); }
          } else wall(0, CELL, 0, H);
          // appliques murales
          if (!door || r.kind === 'boss') for (const k of r.kind === 'boss' ? [-3, 3] : [0]) if (rng.chance(0.62)) {
            const lx = X + dx * 5.5 + tx * k, lz = Z + dz * 5.5 + tz * k;
            put('lamp_wall', lx, 3.45, lz, ry);
            this.lamps.push({ pos: new THREE.Vector3(lx - dx * 0.5, 3.4, lz - dz * 0.5), phase: rng.next() * 6.28, kind: rng.chance(0.3) ? 'steady' : 'alarm', color: this.lampMat.emissive, power: 26 });
          }
        });
      }
      this.furnish(r, rng, put);
    }
    // sas de sortie dans la salle de départ (mur sud)
    const hatch = model('hatch'); hatch.position.set(0, 0, 5.75); hatch.rotation.y = Math.PI;
    this.group.add(hatch); this.cols.boxes.push(box(0, 1.7, 5.6, 3.4, 3.6, 0.5));
    this.lamps.push({ pos: new THREE.Vector3(0, 3.2, 4.6), phase: 0, kind: 'steady', color: new THREE.Color(0.3, 1, 0.55), power: 14 });
    this.inter.push({ pos: new THREE.Vector3(0, 1.6, 5.4), r: 3, label: () => 'Sortir par le sas', use: () => g.leaveDungeon() });

    // réacteur central
    const bc = this.plan.rooms[this.plan.boss].cells, cx = (bc.reduce((s, c) => s + c[0], 0) / 4) * CELL, cz = (bc.reduce((s, c) => s + c[1], 0) / 4) * CELL;
    this.corePos.set(cx, 1.4, cz); this.core = model('reactor'); this.core.position.set(cx, 0, cz); this.group.add(this.core);
    this.cols.boxes.push(box(cx, 2.5, cz, 2.9, 5, 2.9));
    this.lamps.push({ pos: new THREE.Vector3(cx, 2.6, cz), phase: 0, kind: 'core', color: new THREE.Color(0.35, 0.7, 1), power: 60 });
    this.inter.push({ pos: this.corePos, r: 3.6, label: () => (this.state.cleared ? 'Remonter à la surface' : !this.bossEnemy?.alive ? 'Sécuriser le réacteur' : null), use: () => { if (this.state.cleared) g.leaveDungeon(true); else g.secure(this); } });

    for (const n in m) {
      const q = instanced(n, m[n], { cast: !n.endsWith('_ceil') && !n.endsWith('_floor'), override: { em_lamp: this.lampMat } }); this.group.add(q);
      this.decor.push({ ims: q.children as THREE.InstancedMesh[], m: m[n], at: at[n] });
    }
    this.look(this.spawn);
    g.scene.add(this.group);
    g.interactables.push(...this.inter);
  }

  private addDoor(x: number, z: number, alongX: boolean, a: Door, link: string, r: Room) {
    const leaf = model('door_leaf'), mat = ownMaterial(leaf, 'em_door'), locked = a.locked && !this.state.cleared;
    leaf.position.set(x, 0, z); if (alongX) leaf.rotation.y = Math.PI / 2;
    this.group.add(leaf);
    const col = box(x, 1.6, z, alongX ? 0.24 : 2.5, 3.2, alongX ? 2.5 : 0.24);
    this.cols.boxes.push(col);
    const d: DoorObj = { a, leaf, col, open: 0, want: this.state.cleared, locked, mat, pos: new THREE.Vector3(x, 1.4, z), link, ends: [r.id, a.to] };
    if (locked) mat.emissive.set(0xff2a14);
    this.doors.push(d);
    this.inter.push({
      pos: d.pos, r: 3.2, label: () => (d.want || (this.bossEnemy?.alive && this.bossFought && locked) ? null : d.locked ? (this.state.key ? 'Déverrouiller (carte d’accès)' : 'Porte verrouillée — carte d’accès requise') : 'Ouvrir'),
      use: () => {
        if (d.locked) { if (!this.state.key) { this.g.audio.play('locked'); return; } d.locked = false; mat.emissive.set(0x35ff80); this.g.ui.toast('Accès autorisé', 'good'); }
        d.want = true; this.g.audio.play('door');
        if (this.style.flooded) this.g.fx.bubbles(d.pos, 24, 2.2);
      },
    });
    void r;
  }

  private furnish(r: Room, rng: Rng, put: (n: string, x: number, y: number, z: number, ry?: number, s?: number | [number, number, number]) => void) {
    const B = this.cols.boxes, g = this.g, st = this.style, cleared = this.state.cleared;
    const [c0x, c0z] = r.cells[0], X = c0x * CELL, Z = c0z * CELL;
    if (r.kind === 'boss') {
      for (const [cx, cz] of r.cells) for (const s of [-1, 1]) {
        const x = cx * CELL + s * 3.6, z = cz * CELL + s * 3.6;
        if (rng.chance(0.6)) { put(st.prefix + '_pillar', x, 0, z); B.push(box(x, 2.5, z, 0.9, 5, 0.9)); }
      }
      if (st.flooded) for (const c of [r.cells[0], r.cells[3]]) this.addVent(c[0] * CELL - 2, c[1] * CELL + 4, put);
      if (!cleared) {
        const cs = r.cells, mx = (cs.reduce((s, c) => s + c[0], 0) / 4) * CELL, mz = (cs.reduce((s, c) => s + c[1], 0) / 4) * CELL;
        const door = r.doors[0], [dx, dz] = DIR4[door.dir];
        const e = g.spawn(st.boss, new THREE.Vector3(mx - dx * 6 - (dx ? 0 : 5), 2.6, mz - dz * 6 - (dz ? 0 : 5)), this);
        e.wander = 3; e.c.name = VARIANT[this.site.id]?.bossName ?? e.c.name; if (this.state.level) e.c.name += ` · CORRUPTION ${this.state.level}`; this.bossEnemy = e; e.onDeath = () => { g.ui.boss(null); g.ui.toast('Gardien neutralisé — sécurisez le réacteur', 'good'); this.doors.forEach((d) => { if (d.a.locked) d.want = true; }); };
      }
      return;
    }
    // piliers
    if (rng.chance(0.42)) for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = X + sx * 3.3, z = Z + sz * 3.3; put(st.prefix + '_pillar', x, 0, z); B.push(box(x, 2.5, z, st.prefix === 't' ? 1.1 : 0.85, 5, st.prefix === 't' ? 1.1 : 0.85)); }
    // coins : caisses, barils, consoles, cristaux
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = X + sx * rng.range(4.5, 4.9), z = Z + sz * rng.range(4.5, 4.9), k = rng.next();
      if (r.kind === 'start' && sz > 0) continue;
      if (k < 0.3) { this.addCrate(x, 0, z, rng); if (rng.chance(0.5)) this.addCrate(x, 1, z, rng); if (rng.chance(0.5)) this.addCrate(x - sx * 1.05, 0, z + sz * 0.1, rng); }
      else if (k < 0.48 && st.prefix !== 't') { for (let i = 0; i < 2 + rng.int(2); i++) { const bx = x - sx * i * 0.72, bz = z + rng.range(-0.1, 0.1); put('barrel', bx, 0, bz, rng.next() * 6); B.push(box(bx, 0.5, bz, 0.6, 1, 0.6)); } }
      else if (k < 0.7) this.addCrystal(x, z, rng);
      else if (k < 0.85) { const s = rng.range(0.6, 1.1); put('rock' + rng.int(3), x, 0.1, z, rng.next() * 6, s); B.push(box(x, s * 0.4, z, s * 1.4, s, s * 1.4)); }
      if (st.flooded && rng.chance(0.55)) put(rng.chance(0.5) ? 'coral0' : 'coral2', x - sx * rng.range(0.8, 1.6), 0, z - sz * rng.range(0, 1.4), rng.next() * 6, rng.range(0.5, 1.1));
    }
    if (st.prefix !== 't' && rng.chance(0.4)) { const d = [0, 1, 2, 3].find((q) => !r.doors.some((o) => o.dir === q) && !(r.kind === 'start' && q === 2)); if (d !== undefined) { const [dx, dz] = DIR4[d], x = X + dx * 5.05, z = Z + dz * 5.05; put('console', x, 0, z, [0, -Math.PI / 2, Math.PI, Math.PI / 2][d]); B.push(box(x, 0.9, z, dx ? 0.7 : 1.8, 1.8, dx ? 1.8 : 0.7)); this.lamps.push({ pos: new THREE.Vector3(x - dx * 0.8, 1.6, z - dz * 0.8), phase: 1, kind: 'steady', color: new THREE.Color(0.2, 0.8, 1), power: 6 }); } }
    if (st.flooded && (r.kind === 'start' || r.depth % 2 === 0 || r.kind === 'key')) this.addVent(X + (rng.chance(0.5) ? 2.4 : -2.4), Z - 2.4, put);
    if (r.kind === 'loot' || r.kind === 'key' || r.kind === 'special') this.addChest(r, X, Z, rng);
    if (r.kind !== 'start' && !cleared) {
      const n = 1 + (rng.chance(0.3 + r.depth * 0.09) ? 1 : 0) + (r.kind === 'special' ? 1 : 0);
      for (let i = 0; i < n; i++) { const k = rng.weighted(st.foes) as EnemyKind; g.spawn(k, new THREE.Vector3(X + rng.range(-2.6, 2.6), k === 'crawler' ? 0.6 : rng.range(1.6, 3.2), Z + rng.range(-2.6, 2.6)), this); }
    }
  }
  private addVent(x: number, z: number, put: (n: string, x: number, y: number, z: number) => void) {
    put('o2_vent', x, 0, z); this.vents.push(new THREE.Vector3(x, 0.3, z));
    this.lamps.push({ pos: new THREE.Vector3(x, 1.0, z), phase: 0, kind: 'steady', color: new THREE.Color(0.2, 0.8, 1), power: 9 });
  }
  private addCrate(x: number, y: number, z: number, rng: Rng) {
    const o = model('crate'); o.position.set(x, y, z); o.rotation.y = rng.range(-0.15, 0.15); this.group.add(o);
    const col = box(x, y + 0.5, z, 1, 1, 1); this.cols.boxes.push(col);
    this.breakable(o, new THREE.Vector3(x, y + 0.5, z), 0.62, 30, col, 'thud', () => { const n = 1 + (Math.random() < 0.4 ? 1 : 0); for (let i = 0; i < n; i++) this.g.pickups.drop(rng.weighted<ItemId>({ scrap: 4, plastic: 2, gear: 2, harpoon: 3, cell: 2, medkit: 1, ...(this.site.tier >= 4 ? { titanium: 3, shell: 2 } : {}) }), 1, new THREE.Vector3(x, y + 0.5, z)); });
  }
  private addCrystal(x: number, z: number, rng: Rng) {
    const o = model('crystal'), s = rng.range(0.9, 1.5); o.position.set(x, 0, z); o.rotation.y = rng.next() * 6; o.scale.setScalar(s); this.group.add(o);
    const l: Lamp = { pos: new THREE.Vector3(x, 1.1, z), phase: rng.next() * 6, kind: 'bio', color: new THREE.Color(0.12, 0.95, 0.75), power: 11 };
    this.lamps.push(l);
    this.breakable(o, new THREE.Vector3(x, 0.55 * s, z), 0.6 * s, 60, null, 'metal', () => { l.power = 0; this.g.pickups.drop('crystal', 1 + rng.int(2), new THREE.Vector3(x, 0.8, z)); });
  }
  private breakable(o: THREE.Object3D, pos: THREE.Vector3, radius: number, hp: number, col: Box | null, snd: string, done: () => void) {
    const g = this.g, t: Target = {
      pos, radius, alive: true, team: 'prop', hurt: (d, _k, at) => {
        hp -= d; g.fx.sparks(at, new THREE.Vector3(0, 1, 0), 5, [0.6, 0.8, 0.9], this.style.flooded); g.audio.play(snd, 0.5);
        if (hp > 0 || !t.alive) return;
        t.alive = false; if (col) col.off = true; o.removeFromParent(); g.combat.targets.delete(t);
        if (this.style.flooded) g.fx.bubbles(pos, 18, 0.9); else g.fx.smoke(pos, 8, 0.4, [0.4, 0.34, 0.27]);
        done();
      },
    };
    g.combat.targets.add(t); this.props.push(t);
  }
  private addChest(r: Room, X: number, Z: number, rng: Rng) {
    const id = `${this.site.id}-${r.id}`, free = [0, 1, 2, 3].filter((d) => !r.doors.some((o) => o.dir === d)), d = free.length ? rng.pick(free) : 0, off = free.length ? 3.9 : 0;
    const [dx, dz] = DIR4[d], x = X + dx * off, z = Z + dz * off, ry = [0, -Math.PI / 2, Math.PI, Math.PI / 2][d];
    const body = model('chest'), lid = model('chest_lid'); lid.position.set(0, 0.56, -0.35); body.add(lid);
    body.position.set(x, 0, z); body.rotation.y = ry; this.group.add(body);
    this.cols.boxes.push(box(x, 0.35, z, dx ? 0.75 : 1.25, 0.7, dx ? 1.25 : 0.75));
    let open = this.state.looted.has(id), a = open ? 1 : 0;
    const lamp: Lamp = { pos: new THREE.Vector3(x - dx * 0.4, 1.1, z - dz * 0.4), phase: 0, kind: 'steady', color: new THREE.Color(1, 0.6, 0.2), power: open ? 0 : 8 }; this.lamps.push(lamp);
    this.anim.push((dt) => { a += ((open ? 1 : 0) - a) * damp(5, dt); lid.rotation.x = -a * 1.9; });
    this.inter.push({
      pos: new THREE.Vector3(x, 0.6, z), r: 2.6, label: () => (open ? null : r.kind === 'key' ? 'Ouvrir le coffre de sécurité' : r.kind === 'special' ? 'Ouvrir le coffre d’arme' : 'Ouvrir le coffre'),
      use: () => {
        if (open) return;
        open = true; lamp.power = 0; this.state.looted.add(id); this.g.audio.play('loot');
        const g = this.g, inv = g.inv;
        if (r.kind === 'key') { this.state.key = true; g.ui.toast('Carte d’accès récupérée', 'good'); inv.add('medkit'); inv.add('harpoon', 4); inv.add('data', 2); }
        else if (r.kind === 'special') {
          if (this.site.id === 'wreck' && !g.weapons.owned.has('plasma')) { g.weapons.owned.add('plasma'); g.weapons.mag.plasma = 30; g.weapons.select('plasma'); g.ui.toast('Fusil à impulsion récupéré ! [2]', 'good'); inv.add('cell', 4); }
          else { inv.add('relic', 2); inv.add('cell', 3); }
          if (this.site.theme === 'temple') inv.add('core');
          inv.add('circuit', 2); inv.add('data', 3);
        } else {
          for (let i = 0; i < 3; i++) { const k = rng.weighted<ItemId>({ gear: 3, circuit: 3, cell: 3, harpoon: 4, medkit: 2, crystal: 2, ingot: 3, relic: 1, ...(this.site.tier >= 3 ? { servo: 2, battery: 2 } : {}), ...(this.site.tier >= 4 ? { titanium: 3, shell: 2 } : {}), ...(this.site.tier >= 6 ? { alloy: 2, torp: 2, coil: 2 } : {}), ...(this.site.tier >= 8 ? { volt: 3, supercell: 2 } : {}) }); inv.add(k, k === 'harpoon' ? 3 : k === 'titanium' ? 5 : k === 'ingot' ? 2 : 1); }
          inv.add('data', 1 + (this.state.level > 1 ? 1 : 0));
        }
      },
    });
  }
  private anim: ((dt: number) => void)[] = [];

  private decor: { ims: THREE.InstancedMesh[]; m: THREE.Matrix4[]; at: number[] }[] = [];
  /** Salles visibles : celle du joueur et toutes celles reliées par des portes ouvertes. */
  private seen = new Set<number>(); private seenKey = '';
  private look(p: THREE.Vector3) {
    const r = this.roomAt(p); if (r < 0) return;
    const s = new Set([r]), todo = [r];
    while (todo.length) { const a = todo.pop()!; for (const d of this.doors) if (d.open > 0.005) { const [x, y] = d.ends, b = x === a ? y : y === a ? x : -1; if (b >= 0 && !s.has(b)) { s.add(b); todo.push(b); } } }
    const key = [...s].sort((a, b) => a - b).join(); if (key === this.seenKey) return;
    this.seenKey = key; this.seen = s;
    for (const d of this.decor) {
      let n = 0; for (let i = 0; i < d.m.length; i++) if (s.has(d.at[i])) { for (const im of d.ims) im.setMatrixAt(n, d.m[i]); n++; }
      for (const im of d.ims) { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; }
    }
  }
  private near(x: number, z: number) { const r = this.cell.get(`${Math.round(x / CELL)},${Math.round(z / CELL)}`); return r === undefined || this.seen.has(r); }
  /** Faux si l'objet se trouve dans une salle close (marge d'un mètre pour ce qui est dans l'embrasure). */
  sees(p: THREE.Vector3, m = 1) { return this.near(p.x, p.z) || (m > 0 && (this.near(p.x - m, p.z) || this.near(p.x + m, p.z) || this.near(p.x, p.z - m) || this.near(p.x, p.z + m))); }

  roomAt(p: THREE.Vector3) { return this.cell.get(`${Math.round(p.x / CELL)},${Math.round(p.z / CELL)}`) ?? -1; }
  private door(a: number, b: number) { return this.doors.find((d) => d.link === (a < b ? `${a}-${b}` : `${b}-${a}`)); }
  /** Prochaine porte à franchir sur le plus court chemin. */
  nextDoor(from: THREE.Vector3, to: THREE.Vector3) {
    const a = this.roomAt(from), b = this.roomAt(to);
    if (a === b || a < 0 || b < 0) return null;
    const seen = bfs(this.plan.rooms, b), prev = seen.get(a)?.prev;
    if (prev === undefined || prev < 0) return null;
    return this.door(a, prev) ?? null;
  }
  waypoint(from: THREE.Vector3, to: THREE.Vector3) {
    const d = this.nextDoor(from, to);
    if (!d) return null;
    if (d.open < 0.8) return from; // porte close : on attend
    const dx = d.pos.x - from.x, dz = d.pos.z - from.z, horiz = Math.abs(d.col.x1 - d.col.x0) < 1;
    const lateral = Math.abs(horiz ? dz : dx), side = Math.sign(horiz ? dx : dz), past = lateral < 0.7 ? 2 : -1.2;
    return new THREE.Vector3(d.pos.x + (horiz ? side * past : 0), Math.min(1.7, Math.max(0.6, from.y)), d.pos.z + (horiz ? 0 : side * past));
  }
  reachable() { return true; }

  secured() {
    this.state.cleared = true; this.lampMat.emissive.copy(this.style.safe); this.lampMat.emissiveIntensity = 4;
    for (const d of this.doors) d.want = true;
  }
  update(dt: number) {
    const g = this.g, p = g.player;
    for (const d of this.doors) {
      const o = d.open; d.open += Math.sign((d.want ? 1 : 0) - d.open) * Math.min(dt * 1.15, Math.abs((d.want ? 1 : 0) - d.open));
      if (o === d.open) continue;
      d.leaf.position.y = d.open * d.open * (3 - 2 * d.open) * 3.12; d.col.off = d.open > 0.55;
    }
    this.look(p.pos);
    for (const f of this.anim) f(dt);
    const t = g.time;
    if (!this.state.cleared) this.lampMat.emissiveIntensity = 1 + 7 * Math.max(0, Math.sin(t * 3.2));
    this.core.children.forEach((c) => (c.position.y = 0));
    // bulles d'oxygène
    if ((this.ventT -= dt) < 0) { this.ventT = 0.12; for (const v of this.vents) if (v.distanceTo(p.pos) < 18) g.fx.bubbles(v, 1, 0.5); }
    for (const v of this.vents) if (Math.hypot(v.x - p.pos.x, v.z - p.pos.z) < 1.5) { if (p.o2 < p.maxO2 - 2 && Math.random() < dt * 5) g.audio.play('bubble', 0.7); p.o2 = Math.min(p.maxO2, p.o2 + dt * 30); }
    // boss
    const b = this.bossEnemy;
    if (b?.alive && !this.bossFought && this.roomAt(p.pos) === this.plan.boss && this.doors.some((d) => d.a.locked && d.pos.distanceTo(p.pos) > 2.6)) {
      this.bossFought = true; b.provoke(); g.audio.play('roar', 1.2); g.audio.play('door');
      for (const d of this.doors) if (d.a.locked) d.want = false;
    }
    if (b?.alive && this.bossFought) g.ui.boss(b.c.name, b.hpFrac);
  }
  /** Intensité d'une lampe à l'instant t (clignotement d'alarme, pulsation...). */
  glow(l: Lamp, t: number) {
    if (l.kind === 'alarm' && !this.state.cleared) return l.power * (0.12 + 1.3 * Math.max(0, Math.sin(t * 3.2)));
    if (l.kind === 'bio') return l.power * (0.75 + 0.25 * Math.sin(t * 1.3 + l.phase));
    if (l.kind === 'core') return l.power * (0.8 + 0.2 * Math.sin(t * 5));
    return l.power * (this.state.cleared || Math.sin(t * 23 + l.phase) > -0.93 ? 1 : 0.35);
  }
  dispose() {
    this.group.removeFromParent(); this.g.ui.boss(null);
    this.group.traverse((o) => { const i = o as THREE.InstancedMesh; if (i.isInstancedMesh) i.dispose(); });
    for (const t of this.props) this.g.combat.targets.delete(t);
    this.g.interactables = this.g.interactables.filter((i) => !this.inter.includes(i));
  }
}
