import * as THREE from 'three';
import type { Game, Interactable } from '../Game';
import { iconTexture, instanced, model, ownMaterial } from '../core/Assets';
import { box, ColliderSet, type Box } from '../core/Collision';
import { angleDiff, damp } from '../core/util';
import { entries, itemIcon, ITEMS, type ItemId, type Stock } from '../items';
import { BEACON, cellKey, DIRS, Factory, FUEL, SMELT, type Dir, type Machine, type MachineType } from './factory';
import type { Target } from '../player/Combat';
import type { Lamp } from '../dungeon/Dungeon';

export type BuildId = MachineType | 'tile';
export type BuildCat = 'Production' | 'Énergie' | 'Défense' | 'Structure';
export interface Build { id: BuildId; cat: BuildCat; name: string; cost: Stock; desc: string; tier: number; kw: number; max?: number; }
export const BUILD: Build[] = [
  { cat: 'Production', id: 'conveyor', tier: 1, kw: 0, name: 'Convoyeur', cost: { scrap: 1 }, desc: 'Transporte les objets d’une machine à l’autre' },
  { cat: 'Production', id: 'collector', tier: 1, kw: -1, name: 'Filet collecteur', cost: { scrap: 4, plastic: 3 }, desc: 'Récupère ferraille, plastique et pièces mécaniques' },
  { cat: 'Production', id: 'smelter', tier: 1, kw: -2, name: 'Fonderie', cost: { scrap: 6, gear: 1 }, desc: 'Acier, polymère ou circuits : choisissez la recette avec E' },
  { cat: 'Production', id: 'sorter', tier: 2, kw: -0.5, name: 'Trieur', cost: { ingot: 1, circuit: 1 }, desc: 'L’objet choisi va tout droit, le reste part sur les côtés' },
  { cat: 'Production', id: 'storage', tier: 1, kw: 0, name: 'Stockage', cost: { scrap: 4 }, desc: 'Reçoit la production, à vider avec E' },
  { cat: 'Production', id: 'farm', tier: 3, kw: -1, name: 'Ferme aquacole', cost: { polymer: 8, ingot: 4, fish: 2 }, desc: 'Élève un poisson toutes les 25 s' },
  { cat: 'Production', id: 'assembler', tier: 3, kw: -3, name: 'Assembleur', cost: { ingot: 10, circuit: 4, gear: 4 }, desc: 'Fabrique servomoteurs, batteries, bobines, alliages ou munitions' },
  { cat: 'Production', id: 'hub', tier: 4, kw: -2, name: 'Relais logistique', cost: { servo: 4, battery: 2, ingot: 8 }, desc: 'Envoie tout ce qui y entre droit dans l’inventaire' },
  { cat: 'Production', id: 'drill', tier: 4, kw: -3, name: 'Foreuse', cost: { servo: 6, ingot: 12, circuit: 3 }, desc: 'Remonte titane, ferraille et parfois des cristaux' },
  { cat: 'Énergie', id: 'generator', tier: 1, kw: 6, max: 4, name: 'Houlomoteur', cost: { scrap: 5, gear: 2 }, desc: 'Courant tiré de la houle, +12 kW par cœur d’énergie inséré. Quatre au plus' },
  { cat: 'Énergie', id: 'accu', tier: 2, kw: 0, name: 'Accumulateur', cost: { ingot: 4, circuit: 2 }, desc: 'Stocke 600 kJ de surplus et les rend quand le courant manque' },
  { cat: 'Énergie', id: 'solar', tier: 2, kw: 5, name: 'Panneau solaire', cost: { polymer: 3, circuit: 2, ingot: 2 }, desc: 'Jusqu’à 5 kW en plein soleil, rien la nuit' },
  { cat: 'Énergie', id: 'wind', tier: 3, kw: 12, name: 'Éolienne', cost: { ingot: 8, polymer: 4, servo: 1 }, desc: 'De 2 à 12 kW selon le vent : la tempête est son amie' },
  { cat: 'Énergie', id: 'bio', tier: 3, kw: 10, name: 'Biogénérateur', cost: { ingot: 8, circuit: 3, polymer: 4 }, desc: 'Brûle poisson, plastique et polymère, à la main ou par convoyeur' },
  { cat: 'Énergie', id: 'charger', tier: 3, kw: -1, name: 'Borne de recharge', cost: { circuit: 4, battery: 2, ingot: 4 }, desc: 'Recharge votre énergie à proximité, et fait des cellules plasma avec la réserve' },
  { cat: 'Énergie', id: 'rod', tier: 4, kw: 0, name: 'Paratonnerre', cost: { ingot: 8, coil: 3, titanium: 4 }, desc: 'Capte la foudre : +250 kJ par éclair et des éclats voltaïques. Stocke 300 kJ' },
  { cat: 'Énergie', id: 'thermo', tier: 5, kw: 18, max: 3, name: 'Turbine thermique', cost: { titanium: 12, servo: 6, coil: 4 }, desc: 'Puise la chaleur des fonds, jour et nuit. Trois au plus' },
  { cat: 'Énergie', id: 'fusion', tier: 6, kw: 40, name: 'Réacteur à fusion', cost: { alloy: 12, battery: 10, core: 1 }, desc: 'Alimente toute une usine à lui seul' },
  { cat: 'Énergie', id: 'singularity', tier: 8, kw: 120, name: 'Réacteur à singularité', cost: { supercell: 12, alloy: 25, core: 3, volt: 6 }, desc: 'Un trou noir de poche, tenu en laisse par des bobines' },
  { cat: 'Énergie', id: 'beacon', tier: 9, kw: 0, max: 1, name: 'Phare Hadal', cost: { supercell: 30, alloy: 60, volt: 20, relic: 8, core: 5 }, desc: 'Le grand œuvre : absorbe jusqu’à 150 kW de surplus. À 150 MJ, il rallume l’océan' },
  { cat: 'Défense', id: 'turret', tier: 2, kw: -1.5, name: 'Tourelle', cost: { ingot: 3, circuit: 1 }, desc: 'Abat les drones qui attaquent la nuit' },
  { cat: 'Défense', id: 'railgun', tier: 5, kw: -4, name: 'Canon à rail', cost: { titanium: 15, battery: 6, servo: 6 }, desc: 'Longue portée, perce les gardiens blindés' },
  { cat: 'Défense', id: 'tesla', tier: 5, kw: -3, name: 'Tour Tesla', cost: { coil: 8, titanium: 6, battery: 3 }, desc: 'Foudroie trois ennemis à la fois ; chaque arc prend 8 kJ dans la réserve' },
  { cat: 'Défense', id: 'repair', tier: 5, kw: -2, name: 'Station de réparation', cost: { titanium: 8, servo: 4, battery: 3 }, desc: 'Répare en continu les machines proches' },
  { cat: 'Défense', id: 'shield', tier: 6, kw: -5, name: 'Dôme de protection', cost: { alloy: 8, coil: 8, battery: 6 }, desc: 'La réserve encaisse les dégâts des machines à moins de 12 m' },
  { cat: 'Structure', id: 'tile', tier: 1, kw: 0, name: 'Plateforme', cost: { scrap: 2, plastic: 2 }, desc: 'Agrandit la base d’une dalle' },
  { cat: 'Structure', id: 'lamp', tier: 1, kw: -0.5, name: 'Projecteur', cost: { scrap: 2, plastic: 1 }, desc: 'Éclaire la base la nuit' },
];
export const BUILD_CATS = [...new Set(BUILD.map((b) => b.cat))];
const S = 2, DECK = 1.15;
interface View { m: Machine; g: THREE.Group; col: Box[]; spin?: THREE.Object3D; head?: THREE.Object3D; item?: THREE.Object3D; itemId?: ItemId; inter?: Interactable; target: Target; cd: number; lava?: THREE.MeshStandardMaterial; aim: number; bit?: THREE.Object3D; fish?: THREE.Object3D[]; holo?: THREE.Sprite; holoId?: string; scan: number; foe?: Target | null; lamp?: Lamp; dome?: THREE.Mesh; hit: number; beam?: THREE.Mesh; }

export class Base {
  group = new THREE.Group(); set = new ColliderSet(); factory = new Factory();
  tiles = new Set<string>();
  views = new Map<number, View>();
  private beaconT = -1;
  building = false; sel = 0; dir: Dir = 1;
  private ghost: THREE.Object3D | null = null; private ghostId = ''; private ghostMat = new THREE.MeshBasicMaterial({ color: 0x40ff90, transparent: true, opacity: 0.35, depthWrite: false });
  private deck = new THREE.Group(); private deckCols: Box[] = [];
  spawnPoint = new THREE.Vector3(-3.4, DECK + 0.1, -1.2);
  lampPos = new THREE.Vector3(-6, 3.4, -5);

  constructor(private g: Game) {
    for (let x = -4; x <= 4; x++) for (let z = -3; z <= 3; z++) this.tiles.add(cellKey(x, z));
    this.set.pos.set(0, DECK, 0); this.set.sync();
    const cab = model('base_cabin'); cab.position.set(-6, 0, -5); this.group.add(cab, this.deck);
    const W = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => this.set.boxes.push(box(cx - 6, cy, cz - 5, sx, sy, sz));
    W(0, 1.35, -2, 6, 2.7, 0.14); W(-3, 1.35, 0, 0.14, 2.7, 4); W(3, 1.35, 0, 0.14, 2.7, 4); W(-1.85, 1.35, 2, 2.3, 2.7, 0.14); W(1.85, 1.35, 2, 2.3, 2.7, 0.14); W(0, 2.45, 2, 1.5, 0.5, 0.14); W(0, 2.8, 0.15, 6.5, 0.2, 4.9);
    W(-2.3, 0.3, -1, 1, 0.6, 1.8); W(1.5, 0.6, -1.6, 2.4, 1.2, 0.7);
    this.group.position.copy(this.set.pos);
    g.scene.add(this.group); g.phys.sets.push(this.set);
    this.rebuildDeck();
    g.interactables.push(
      { pos: new THREE.Vector3(-5, DECK + 1.2, -6.5), r: 2.6, label: () => 'Établi — fabriquer', use: () => g.ui.openInventory() },
      { pos: new THREE.Vector3(-8.3, DECK + 0.6, -6), r: 2.2, label: () => (g.sky.day < 0.35 ? 'Dormir jusqu’à l’aube' : null), use: () => g.sleep() },
    );
    this.add('generator', -4, 2, 0); this.add('collector', 1, 3, 0); this.add('conveyor', 1, 2, 0); this.add('conveyor', 1, 1, 0); this.add('storage', 1, 0, 0);
  }
  private rebuildDeck() {
    this.deck.clear(); this.set.boxes = this.set.boxes.filter((b) => !this.deckCols.includes(b)); this.deckCols = [];
    const P = (x: number, z: number, r = 0) => new THREE.Matrix4().makeRotationY(r).setPosition(x, 0, z);
    const t: THREE.Matrix4[] = [], w: THREE.Matrix4[] = [], f: THREE.Matrix4[] = [], r: THREE.Matrix4[] = [];
    let mx = 0;
    for (const k of this.tiles) {
      const [x, z] = k.split(',').map(Number); mx = Math.max(mx, Math.hypot(x, z));
      ((x * 7 + z * 3) % 5 === 0 || x >= 3 ? w : t).push(P(x * S, z * S)); f.push(P(x * S, z * S));
      this.deckCols.push(box(x * S, -1.15, z * S, S, 2.3, S));
      for (const d of [0, 3] as Dir[]) if (!this.tiles.has(cellKey(x + DIRS[d][0], z + DIRS[d][1]))) { r.push(P(x * S + DIRS[d][0] * 0.95, z * S + DIRS[d][1] * 0.95, d === 3 ? Math.PI / 2 : 0)); this.deckCols.push(box(x * S + DIRS[d][0] * 0.95, 0.52, z * S + DIRS[d][1] * 0.95, d === 3 ? 0.1 : 2, 1.05, d === 3 ? 2 : 0.1)); }
    }
    this.deck.add(instanced('base_tile', t), instanced('base_wood', w), instanced('base_float', f), instanced('base_rail', r));
    this.set.boxes.push(...this.deckCols); this.set.radius = mx * S + 6;
  }
  addTile(x: number, z: number) { this.tiles.add(cellKey(x, z)); this.rebuildDeck(); }
  /** Correction à appliquer pour sortir un disque de l'emprise de la plateforme. */
  pushOut(x: number, z: number, r: number) {
    const cx = Math.round(x / S), cz = Math.round(z / S);
    let ox = 0, oz = 0;
    for (let i = cx - 2; i <= cx + 2; i++) for (let j = cz - 2; j <= cz + 2; j++) {
      if (!this.tiles.has(cellKey(i, j))) continue;
      const dx = x + ox - Math.max(i * S - 1, Math.min(x + ox, i * S + 1)), dz = z + oz - Math.max(j * S - 1, Math.min(z + oz, j * S + 1)), d = Math.hypot(dx, dz);
      if (d < r && d > 1e-4) { ox += (dx / d) * (r - d); oz += (dz / d) * (r - d); }
    }
    return ox || oz ? { x: ox, z: oz } : null;
  }
  private inCabin(x: number, z: number) { return x >= -4 && x <= -2 && z <= -2; }

  add(type: MachineType, x: number, z: number, dir: Dir) {
    const m = this.factory.place(type, x, z, dir);
    if (!m) return null;
    const G = new THREE.Group(), g = this.g;
    G.add(model('m_' + type)); G.position.set(x * S, 0, z * S); G.rotation.y = -dir * (Math.PI / 2);
    this.group.add(G);
    const h = { conveyor: 0.55, collector: 0.7, sorter: 1.6, smelter: 1.8, storage: 1.5, generator: 1.6, turret: 1.5, assembler: 1.7, drill: 2.8, farm: 1.6, repair: 1.9, railgun: 1.6, hub: 2, fusion: 1.7, solar: 1.3, wind: 3.6, accu: 1.5, bio: 1.7, thermo: 1.5, rod: 3.8, tesla: 2.2, charger: 1.8, shield: 1.9, singularity: 2.2, beacon: 5.6, lamp: 2.4 }[type];
    const col = [box(x * S, h / 2, z * S, type === 'conveyor' ? (dir % 2 ? 2 : 1.1) : type === 'lamp' ? 0.7 : 1.75, h, type === 'conveyor' ? (dir % 2 ? 1.1 : 2) : type === 'lamp' ? 0.7 : 1.75)];
    this.set.boxes.push(...col);
    const target: Target = { pos: new THREE.Vector3(x * S, DECK + Math.min(h * 0.7, 1.6), z * S), radius: 0.85, alive: true, team: 'friend', hurt: (d, _k, at) => { if (this.shielded(m, d)) { g.fx.sparks(at, new THREE.Vector3(0, 1, 0), 8, [0.3, 0.7, 1]); return; } m.hp -= d; g.fx.sparks(at, new THREE.Vector3(0, 1, 0), 6); if (m.hp <= 0) { g.fx.explosion(target.pos, false); g.audio.play('explode', 0.6); g.ui.toast(`${BUILD.find((b) => b.id === type)!.name} détruit !`, 'warn'); this.remove(m); } } };
    const v: View = { m, g: G, col, target, cd: 0, aim: 0, scan: 0, hit: 0 };
    if (type === 'generator') { v.spin = model('m_rotor'); v.spin.position.set(0, 0.95, 0.76); v.spin.rotation.y = Math.PI; G.add(v.spin); }
    if (type === 'drill') { v.bit = model('m_drill_bit'); v.bit.position.y = 0.3; G.add(v.bit); }
    if (type === 'farm') v.fish = [0, 1, 2].map((i) => { const f = model('fish'); f.scale.setScalar(0.55 + i * 0.1); G.add(f); return f; });
    if (type === 'turret' || type === 'railgun') { v.head = model(`m_${type}_head`); v.head.position.y = 1.0; v.head.rotation.order = 'YXZ'; G.add(v.head); }
    if (type === 'smelter') v.lava = ownMaterial(G, 'em_lava');
    if (type === 'wind') { v.spin = model('m_wind_rotor'); v.spin.position.set(0, 3.7, 0); G.add(v.spin); }
    if (type === 'lamp') { v.lamp = { pos: new THREE.Vector3(x * S, DECK + 2.7, z * S).addScaledVector(new THREE.Vector3(DIRS[dir][0], 0, DIRS[dir][1]), -0.9), phase: 0, kind: 'steady', color: new THREE.Color(1, 0.93, 0.8), power: 0 }; g.oceanLamps.push(v.lamp); }
    if (type === 'shield') { v.dome = new THREE.Mesh(new THREE.SphereGeometry(12, 40, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.9, 2), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, wireframe: true })); v.dome.visible = false; G.add(v.dome); }
    if (type === 'beacon') { v.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.28, 220, 20, 1, true).translate(0, 115, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.3, 2.4), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); v.beam.frustumCulled = false; G.add(v.beam); }
    const ip = target.pos.clone();
    const label: Partial<Record<MachineType, () => string | null>> = {
      storage: () => { const n = Object.values(m.buf).reduce((a, b) => a + (b ?? 0), 0); return n ? `Vider le stockage (${n})` : null; },
      sorter: () => `Trieur : ${ITEMS[m.filter].name} — choisir`,
      generator: () => (g.inv.count('core') ? 'Insérer un cœur d’énergie (+12 kW)' : null),
      smelter: () => `Fonderie : ${m.pick ? ITEMS[SMELT[m.pick]!.out].name : 'tout fondre'}${this.quick(m)}`,
      assembler: () => `Assembleur : ${ITEMS[m.filter].name}${this.quick(m)}`,
    };
    const fuels = () => (Object.keys(FUEL) as ItemId[]).filter((k) => k !== 'rarefish' && g.inv.count(k) && (m.buf[k] ?? 0) < 10), left = () => Object.entries(m.buf).reduce((a, [k, n]) => a + n! * (FUEL[k as ItemId] ?? 0), m.t);
    label.bio = () => (fuels().length ? `Charger le biogénérateur (${Math.round(left())} s de combustible)` : `Biogénérateur : ${Math.round(left())} s de combustible — apportez poisson ou plastique`);
    label.charger = () => (this.factory.stored >= 40 ? `Faire une cellule plasma (40 kJ sur ${Math.floor(this.factory.stored)})` : 'Borne de recharge : réserve trop basse pour une cellule');
    label.accu = () => `Accumulateurs : ${Math.floor(this.factory.stored)} / ${this.factory.capacity} kJ — tableau électrique`;
    label.rod = () => (m.buf.volt ? `Récupérer ${m.buf.volt} éclat${m.buf.volt > 1 ? 's' : ''} voltaïque${m.buf.volt > 1 ? 's' : ''}` : null);
    label.beacon = () => (m.t >= BEACON ? 'Le phare Hadal brille' : `Phare Hadal : ${(m.t / 1000).toFixed(1).replace('.', ',')} / ${BEACON / 1000} MJ — tableau électrique`);
    if (label[type]) {
      v.inter = { pos: ip, r: 2.6, alt: type === 'assembler' || type === 'smelter' ? () => this.service(m) : undefined, label: () => (this.building ? null : label[type]!()), use: () => {
        if (type === 'bio') { for (const k of fuels()) while (g.inv.count(k) && (m.buf[k] ?? 0) < 10) { g.inv.take({ [k]: 1 }); m.buf[k] = (m.buf[k] ?? 0) + 1; } g.audio.play('click'); }
        if (type === 'charger') { if (this.factory.drain(40)) { g.inv.add('cell'); g.audio.play('zap', 0.5); } else g.audio.play('dry'); }
        if (type === 'accu' || type === 'beacon') g.ui.openInventory('power');
        if (type === 'rod' && m.buf.volt) { g.inv.add('volt', m.buf.volt); m.buf.volt = 0; g.audio.play('pickup'); }
        if (type === 'storage') { for (const [k, n] of Object.entries(m.buf)) if (n) g.inv.add(k as ItemId, n); m.buf = {}; g.audio.play('pickup'); }
        if (type === 'assembler' || type === 'smelter' || type === 'sorter') g.ui.openMachine(m);
        if (type === 'generator' && g.inv.take({ core: 1 })) { m.cores++; g.audio.play('loot'); g.ui.toast('Générateur suralimenté', 'good'); }
      } };
      g.interactables.push(v.inter);
    }
    g.combat.targets.add(target); this.views.set(m.id, v);
    return m;
  }
  /** Matières que le joueur porte et qui tiennent encore dans la machine. */
  private room(m: Machine) { return entries(this.factory.needs(m)).map(([k, n]): [ItemId, number] => [k, Math.min(this.g.inv.count(k), n - (m.buf[k] ?? 0))]).filter(([, n]) => n > 0); }
  canLoad(m: Machine) { return this.room(m).length > 0; }
  private quick(m: Machine) { const a = m.out.length, b = this.canLoad(m); return a || b ? ` · [G] ${a && b ? 'récupérer et charger' : a ? `récupérer ${a} × ${ITEMS[m.out[0]].name}` : 'charger'}` : ''; }
  loadMachine(m: Machine) { const l = this.room(m); for (const [k, n] of l) if (this.g.inv.take({ [k]: n })) m.buf[k] = (m.buf[k] ?? 0) + n; if (l.length) this.g.audio.play('click'); }
  collect(m: Machine) { if (!m.out.length) return; for (const k of m.out.splice(0)) this.g.inv.add(k); this.g.audio.play('pickup'); }
  /** Raccourci G : vider puis recharger sans ouvrir le panneau. */
  service(m: Machine) { this.collect(m); this.loadMachine(m); }
  setRecipe(m: Machine, key: ItemId | null) { for (const [k, n] of entries(this.factory.choose(m, key))) this.g.inv.add(k, n, true); this.g.audio.play('click'); }
  /** Image flottante au-dessus de la machine : ce qu'elle fabrique ou trie. */
  private holo(v: View, on: boolean) {
    const m = v.m, id = !on ? '' : m.type === 'smelter' ? (m.pick ? SMELT[m.pick]!.out : '') : m.filter;
    if (id !== (v.holoId ?? '')) { v.holo?.removeFromParent(); v.holo = undefined; v.holoId = id; if (id) { v.holo = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(itemIcon(id as ItemId)), transparent: true, depthWrite: false })); v.holo.scale.setScalar(0.58); v.g.add(v.holo); } }
    if (v.holo) { v.holo.position.y = (m.type === 'smelter' ? 3.2 : 2.3) + Math.sin(this.g.time * 1.6 + m.id) * 0.04; v.holo.material.opacity = m.active ? 1 : 0.6; }
  }
  remove(m: Machine) {
    const v = this.views.get(m.id); if (!v) return;
    this.factory.remove(m.x, m.z); v.g.removeFromParent(); v.target.alive = false; this.g.combat.targets.delete(v.target);
    this.set.boxes = this.set.boxes.filter((b) => !v.col.includes(b)); this.views.delete(m.id); if (v.lamp) { v.lamp.power = 0; this.g.oceanLamps.splice(this.g.oceanLamps.indexOf(v.lamp), 1); }
    if (v.inter) this.g.interactables = this.g.interactables.filter((i) => i !== v.inter);
  }
  /** Un dôme alimenté proche encaisse les dégâts à la place de la machine. */
  private shielded(m: Machine, dmg: number) {
    for (const v of this.views.values()) if (v.dome && v.m.active && Math.hypot(v.m.x - m.x, v.m.z - m.z) * S < 12 && this.factory.drain(dmg * 2)) { v.hit = 1; return true; }
    return false;
  }
  /** Un éclair tombe sur la base : le paratonnerre l'avale, sinon une machine peut souffrir. */
  strike() {
    const g = this.g, all = [...this.views.values()], rods = all.filter((v) => v.m.type === 'rod' && !this.factory.off.has('rod')), sky = (x: number, z: number) => new THREE.Vector3(x + 14 * (Math.random() - 0.5), 75, z + 14 * (Math.random() - 0.5));
    if (rods.length) {
      const v = rods[Math.floor(Math.random() * rods.length)], f = this.factory, top = v.target.pos.clone().setY(DECK + 4.2);
      f.stored = Math.min(f.capacity, f.stored + 250); if (Math.random() < 0.5 && (v.m.buf.volt ?? 0) < 12) v.m.buf.volt = (v.m.buf.volt ?? 0) + 1;
      g.combat.arc(sky(top.x, top.z), top, 0.4, 0.16); g.fx.sparks(top, new THREE.Vector3(0, 1, 0), 20, [0.5, 0.85, 1]); g.audio.play('zap', g.falloff(top)); return 'rod';
    }
    const v = all[Math.floor(Math.random() * all.length)];
    if (!v || g.tier < 3 || Math.random() > 0.12) return null;
    g.combat.arc(sky(v.target.pos.x, v.target.pos.z), v.target.pos, 0.4, 0.16); g.ui.toast('La foudre a touché la base ! Un paratonnerre la capterait', 'warn'); v.target.hurt(30, 'shock', v.target.pos, new THREE.Vector3(0, -1, 0)); return 'hit';
  }
  machineTargets() { return [...this.views.values()].map((v) => v.target); }

  /** Cellule visée par le joueur (intersection avec le plan du pont). */
  aimCell(): [number, number] | null {
    const p = this.g.player, d = p.dir;
    if (d.y > -0.05) return null;
    const t = (p.eye.y - DECK - 0.1) / -d.y;
    if (t < 0 || t > 9) return null;
    return [Math.round((p.eye.x + d.x * t) / S), Math.round((p.eye.z + d.z * t) / S)];
  }
  canPlace(id: BuildId, x: number, z: number) {
    const has = this.tiles.has(cellKey(x, z));
    if (id === 'tile') return !has && DIRS.some(([a, b]) => this.tiles.has(cellKey(x + a, z + b))) && Math.max(Math.abs(x), Math.abs(z)) < 12;
    const p = this.g.player.pos;
    return has && !this.factory.at(x, z) && !this.inCabin(x, z) && !(Math.abs(p.x - x * S) < 1.25 && Math.abs(p.z - z * S) < 1.25);
  }
  toggleBuild(on = !this.building) { this.building = on; this.g.audio.play('click'); if (!on && this.ghost) { this.ghost.removeFromParent(); this.ghost = null; this.ghostId = ''; } this.g.ui.build(on ? this.sel : null, this.g.inv); }
  place(): boolean {
    const b = BUILD[this.sel], c = this.aimCell(), g = this.g;
    if (!c || !this.canPlace(b.id, ...c)) { g.audio.play('dry'); return false; }
    if (b.tier > g.tier) { g.ui.toast(`Palier ${b.tier} requis (Tab, onglet Recherche)`, 'warn'); g.audio.play('locked'); return false; }
    if (b.max && [...this.factory.grid.values()].filter((m) => m.type === b.id).length >= b.max) { g.ui.toast(`${b.name} : maximum atteint (${b.max})`, 'warn'); g.audio.play('dry'); return false; }
    if (!g.inv.take(b.cost)) { g.ui.toast('Ressources insuffisantes', 'warn'); g.audio.play('dry'); return false; }
    if (b.id === 'tile') this.addTile(...c); else this.add(b.id, ...c, this.dir);
    g.audio.play('build'); g.fx.smoke(new THREE.Vector3(c[0] * S, DECK + 0.2, c[1] * S), 6, 0.4, [0.5, 0.5, 0.5]); g.stats.built++;
    return true;
  }
  private updateBuild() {
    const i = this.g.input, b = BUILD[this.sel];
    if (i.wheel) { this.sel = (this.sel + i.wheel + BUILD.length) % BUILD.length; }
    const cat = BUILD.filter((q) => q.cat === b.cat);
    for (let k = 0; k < Math.min(9, cat.length); k++) if (i.hit('Digit' + (k + 1))) this.sel = BUILD.indexOf(cat[k]);
    if (i.hit('KeyT')) { this.sel = BUILD.findIndex((q) => q.cat === BUILD_CATS[(BUILD_CATS.indexOf(b.cat) + 1) % BUILD_CATS.length]); this.g.audio.play('click'); }
    if (i.hit('KeyR')) { this.dir = ((this.dir + 1) % 4) as Dir; this.g.audio.play('click'); }
    this.g.ui.build(this.sel, this.g.inv);
    const c = this.aimCell();
    if (b.id !== this.ghostId) { this.ghost?.removeFromParent(); this.ghost = model(b.id === 'tile' ? 'base_wood' : 'm_' + b.id); this.ghost.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = this.ghostMat; m.castShadow = false; } }); this.ghostId = b.id; this.group.add(this.ghost); }
    const G = this.ghost!; G.visible = !!c;
    if (c) { G.position.set(c[0] * S, 0.02, c[1] * S); G.rotation.y = -this.dir * (Math.PI / 2); this.ghostMat.color.set(this.canPlace(b.id, ...c) && this.g.inv.has(b.cost) && b.tier <= this.g.tier ? 0x40ff90 : 0xff4030); }
    if (i.clicked & 1) this.place();
    if (i.hit('KeyX') && c) { const m = this.factory.at(...c); if (m) { const cost = BUILD.find((q) => q.id === m.type)!.cost; for (const [k, n] of Object.entries(cost)) this.g.inv.add(k as ItemId, Math.ceil(n! / 2)); for (const [k, n] of Object.entries(m.buf)) if (n) this.g.inv.add(k as ItemId, n); for (const k of m.out) this.g.inv.add(k); this.remove(m); this.g.audio.play('build'); } }
  }

  update(dt: number) {
    const g = this.g;
    this.set.sync(); this.set.pos.y = DECK + Math.sin(g.time * 0.7) * 0.035; this.group.position.copy(this.set.pos);
    const f = this.factory, E = f.env;
    f.boost = 1 + g.upgrades.mastery * 0.05 + (g.flags.has('beacon') ? 0.25 : 0);
    E.sun = g.sky.day * (1 - g.sky.storm * 0.7); E.wind = Math.min(1, 0.22 + 0.16 * Math.sin(g.time * 0.05) + 0.1 * Math.sin(g.time * 0.23) + g.sky.storm * 0.75); E.extra = g.relays.power;
    f.tick(dt);
    // paliers de charge du phare (le premier passage après chargement ne déclenche rien)
    const now = this.beacon?.t ?? 0, was = this.beaconT < 0 ? now : this.beaconT; this.beaconT = now;
    for (let k = 1; k <= 3; k++) { const q = Math.floor((BEACON * k) / 3); if (now >= q && (was < q || (k === 3 && !g.flags.has('beacon')))) g.beaconStage(k); }
    if (this.building) this.updateBuild();
    const R = this.factory.ratio, near = g.mode === 'ocean' && Math.hypot(g.player.pos.x, g.player.pos.z) < 90;
    for (const v of this.views.values()) {
      const m = v.m;
      const on = !f.off.has(m.type);
      if (v.spin) v.spin.rotation.z += dt * (m.type === 'wind' ? (on ? 1 + E.wind * 9 : 0.2) : on ? 5 : 0);
      if (v.lamp) v.lamp.power = on && R > 0.1 ? 30 * R : 0;
      if (v.dome) { v.hit = Math.max(0, v.hit - dt * 2.5); v.dome.visible = v.hit > 0.01; (v.dome.material as THREE.MeshBasicMaterial).opacity = v.hit * 0.22; }
      if (v.beam) { const q = m.t / BEACON; (v.beam.material as THREE.MeshBasicMaterial).opacity = q >= 1 ? 0.5 : m.active ? 0.03 + q * 0.12 + Math.sin(g.time * 6) * 0.01 : 0; v.beam.visible = q >= 1 || m.active; }
      if (m.type === 'tesla') this.tesla(v, dt);
      if (m.type === 'charger' && m.active && R > 0.25 && g.mode === 'ocean' && g.player.pos.distanceTo(v.target.pos) < 3.6 && g.player.energy < g.player.maxEnergy) { g.player.energy = Math.min(g.player.maxEnergy, g.player.energy + dt * 45); if (Math.random() < dt * 4) g.combat.arc(v.target.pos.clone().add(new THREE.Vector3(0, 0.3, 0)), g.player.target.pos.clone().add(new THREE.Vector3(0, -0.4, 0)), 0.12, 0.012); }
      if (v.lava) v.lava.emissiveIntensity += ((m.active ? 6 + Math.sin(g.time * 9) : 0.5) - v.lava.emissiveIntensity) * damp(3, dt);
      if (v.head) this.turret(v, dt, R);
      if (m.type === 'hub') for (const [k, n] of entries(m.buf)) if (n) { g.inv.add(k, n, true); m.buf[k] = 0; }
      if (m.type === 'repair' && on && R > 0.25) for (const o of this.views.values()) if (o.m.hp < 100 && Math.hypot(o.m.x - m.x, o.m.z - m.z) < 7) { o.m.hp = Math.min(100, o.m.hp + dt * 4 * R); if (Math.random() < dt * 3) g.fx.emit(0, o.target.pos.clone().add(new THREE.Vector3(Math.random() - 0.5, 0.5, Math.random() - 0.5)), new THREE.Vector3(0, 0.8, 0), { life: 0.8, size: 0.12, color: [0.2, 1, 0.45], a: 0.8 }); }
      if (v.bit && m.active) { v.bit.rotation.y += dt * 9 * R; v.bit.position.y = 0.3 + Math.sin(g.time * 1.4 + m.id) * 0.22; }
      if (!near) continue;
      if (m.type === 'smelter' || m.type === 'assembler' || m.type === 'sorter') this.holo(v, g.player.pos.distanceTo(v.target.pos) < 13);
      v.fish?.forEach((f, i) => { const a = g.time * (0.5 + i * 0.13) + i * 2.1; f.position.set(Math.cos(a) * 0.42, 0.75 + i * 0.16 + Math.sin(a * 1.7) * 0.05, Math.sin(a) * 0.42); f.rotation.y = -a + Math.PI; });
      if (m.type === 'smelter' && m.active && Math.random() < dt * 7) g.fx.emit(1, v.g.localToWorld(new THREE.Vector3(0.1, 2.75, -0.2)), new THREE.Vector3(0.3, 0.9, 0.1), { life: 2.4, size: 0.25, grow: 0.5, color: [0.16, 0.16, 0.17], a: 0.4 });
      // objet transporté
      const show = m.item && (m.type === 'conveyor' || m.type === 'sorter') ? m.item : null;
      if (show !== (v.itemId ?? null)) { v.item?.removeFromParent(); v.item = undefined; v.itemId = show ?? undefined; if (show) { v.item = model(ITEMS[show].model); v.item.scale.setScalar(show === 'plastic' || show === 'scrap' ? 0.8 : 1.1); this.group.add(v.item); } }
      if (v.item) {
        const a = DIRS[m.from], b = DIRS[m.dir], t = m.t, k = t < 0.5 ? 1 - t * 2 : 0, q = t > 0.5 ? t * 2 - 1 : 0;
        v.item.position.set(m.x * S + a[0] * k + b[0] * q, 0.66, m.z * S + a[1] * k + b[1] * q); v.item.rotation.y = m.id + t * 0.4;
      }
    }
  }
  get beacon() { for (const m of this.factory.grid.values()) if (m.type === 'beacon') return m; return null; }
  private tesla(v: View, dt: number) {
    const g = this.g; if (!v.m.active || g.mode !== 'ocean' || (v.cd -= dt) > 0) return;
    v.cd = 0.25; const top = v.g.localToWorld(new THREE.Vector3(0, 2.1, 0));
    const near = g.enemies.filter((e) => e.alive && e.pos.y > -0.5 && e.pos.distanceTo(top) < 17).sort((a, b) => a.pos.distanceTo(top) - b.pos.distanceTo(top)).slice(0, 3);
    if (!near.length || !this.factory.drain(8 * near.length)) return;
    v.cd = 0.9; let from = top; g.audio.play('zap', g.falloff(top));
    for (const e of near) { g.combat.arc(from, e.pos.clone(), 0.22, 0.04); e.hurt(26 * (1 + g.upgrades.mastery * 0.04), 'turret', e.pos.clone(), e.pos.clone().sub(from).normalize()); from = e.pos.clone(); }
  }
  private turret(v: View, dt: number, power: number) {
    const g = this.g, p = v.target.pos, h = v.head!;
    const rail = v.m.type === 'railgun', range = rail ? 62 : 38, m = new THREE.Vector3(p.x, this.set.pos.y + 1.2, p.z);
    // l'ennemi visible le plus proche ; à défaut, le plus proche tout court (on garde le canon pointé)
    if ((v.scan -= dt) <= 0) {
      v.scan = 0.2; let bd = Infinity; v.foe = null;
      if (power > 0.25 && g.mode === 'ocean' && !this.factory.off.has(v.m.type)) for (const e of g.enemies) {
        const dist = e.pos.distanceTo(p); if (!e.alive || e.pos.y < -0.5 || dist > range) continue;
        const d = e.pos.clone().sub(m).normalize(), o = m.clone().addScaledVector(d, rail ? 1.8 : 1.15), k = dist + (g.phys.clear(o, e.pos) ? 0 : 100);
        if (k < bd) { bd = k; v.foe = e; }
      }
    }
    const best = v.foe?.alive ? v.foe : null;
    const base = v.g.rotation.y;
    if (!best) { v.aim += dt * 0.35; h.rotation.y = v.aim; h.rotation.x *= Math.exp(-2 * dt); return; }
    const d = best.pos.clone().sub(m), yaw = Math.atan2(-d.x, -d.z) - base;
    h.rotation.y += angleDiff(h.rotation.y, yaw) * damp(8, dt); v.aim = h.rotation.y; h.rotation.x += (Math.atan2(d.y, Math.hypot(d.x, d.z)) - h.rotation.x) * damp(8, dt);
    if ((v.cd -= dt * power) <= 0 && Math.abs(angleDiff(h.rotation.y, yaw)) < 0.12) { v.cd = rail ? 1.5 : 0.42; d.normalize(); g.combat.fire('turret', m.addScaledVector(d, rail ? 1.8 : 1.15), d, rail ? 95 : 55, (rail ? 60 : 10) * (1 + g.upgrades.mastery * 0.04)); g.audio.play('plasma', 0.6 * g.falloff(p)); }
  }
}
