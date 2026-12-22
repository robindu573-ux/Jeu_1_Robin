import type { ItemId, Stock } from '../items';

/** Simulation pure de l'usine (grille, sans rendu) — testée dans tests/factory.test.ts */
export type MachineType = 'conveyor' | 'collector' | 'sorter' | 'smelter' | 'storage' | 'generator' | 'turret' | 'assembler' | 'drill' | 'farm' | 'repair' | 'railgun' | 'hub' | 'fusion' | 'solar' | 'wind' | 'accu' | 'bio' | 'thermo' | 'rod' | 'tesla' | 'charger' | 'shield' | 'singularity' | 'beacon' | 'lamp';
/** 0 = nord (-z), 1 = est (+x), 2 = sud (+z), 3 = ouest (-x) */
export type Dir = 0 | 1 | 2 | 3;
export const DIRS: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export interface Machine {
  id: number; type: MachineType; x: number; z: number; dir: Dir; hp: number;
  item: ItemId | null; t: number; from: Dir; buf: Stock; out: ItemId[]; filter: ItemId; cores: number; active: boolean;
  /** Fonderie : seule matière acceptée ; null = tout fondre dans l'ordre d'arrivée. */
  pick: ItemId | null;
}
/** Une recette vue par le panneau de machine ; `key` est ce qu'on choisit. */
export interface Making { key: ItemId; out: ItemId; in: Stock; n: number; time: number; tier: number; }
export const POWER: Record<MachineType, number> = { conveyor: 0, collector: 1, sorter: 0.5, smelter: 2, storage: 0, generator: -6, turret: 1.5, assembler: 3, drill: 3, farm: 1, repair: 2, railgun: 4, hub: 2, fusion: -40, solar: -5, wind: -12, accu: 0, bio: -10, thermo: -18, rod: 0, tesla: 3, charger: 1, shield: 5, singularity: -120, beacon: 0, lamp: 0.5 };
/** Réserve de courant (kJ) apportée par une machine. */
export const STORE: Partial<Record<MachineType, number>> = { accu: 600, rod: 300 };
/** Durée de combustion (s) dans le biogénérateur. */
export const FUEL: Partial<Record<ItemId, number>> = { plastic: 12, polymer: 30, fish: 40, rarefish: 90 };
/** Énergie à réunir pour allumer le phare Hadal (kJ), et puissance maximale absorbée (kW). */
export const BEACON = 150000, BEACON_KW = 150;
export const SMELT: Partial<Record<ItemId, { n: number; out: ItemId; time: number }>> = {
  scrap: { n: 2, out: 'ingot', time: 4 }, plastic: { n: 2, out: 'polymer', time: 3 }, gear: { n: 1, out: 'circuit', time: 5 },
};
/** Recettes de l'assembleur : la recette active est l'objet produit (champ `filter`). */
export const ASSEMBLE: Partial<Record<ItemId, { in: Stock; n: number; time: number; tier: number }>> = {
  servo: { in: { gear: 1, ingot: 1 }, n: 1, time: 6, tier: 3 }, battery: { in: { circuit: 1, polymer: 2 }, n: 1, time: 8, tier: 3 }, alloy: { in: { titanium: 2, ingot: 1 }, n: 1, time: 9, tier: 4 },
  coil: { in: { circuit: 1, ingot: 1 }, n: 1, time: 6, tier: 4 }, supercell: { in: { battery: 2, coil: 1, crystal: 1 }, n: 1, time: 14, tier: 6 },
  harpoon: { in: { ingot: 1 }, n: 6, time: 5, tier: 3 }, cell: { in: { circuit: 1, polymer: 1 }, n: 3, time: 6, tier: 3 }, shell: { in: { ingot: 1, polymer: 1 }, n: 3, time: 6, tier: 4 },
};
/** Recettes proposées par un type de machine. */
export const makings = (t: MachineType): Making[] => t === 'smelter'
  ? Object.entries(SMELT).map(([k, r]) => ({ key: k as ItemId, out: r!.out, in: { [k]: r!.n }, n: 1, time: r!.time, tier: 1 }))
  : t === 'assembler' ? Object.entries(ASSEMBLE).map(([k, r]) => ({ key: k as ItemId, out: k as ItemId, in: r!.in, n: r!.n, time: r!.time, tier: r!.tier })) : [];
/** Produits finis gardés dans la machine avant qu'elle s'arrête, et lots qu'on peut charger d'avance à la main. */
export const OUT_MAX = 12, BATCHES = 10;
export const FILTERS: ItemId[] = ['scrap', 'plastic', 'gear', 'ingot', 'polymer', 'circuit', 'titanium', 'crystal', 'servo', 'battery', 'alloy', 'coil', 'supercell', 'fish'];
const BELT = 1.6, COLLECT = 6, DRILL = 9, FARM = 25;
export const cellKey = (x: number, z: number) => `${x},${z}`;

export class Factory {
  grid = new Map<string, Machine>();
  supply = 0; demand = 0; ratio = 0;
  /** Réserve des accumulateurs (kJ), sa capacité, et ce qui y entre ou en sort (kW). */
  stored = 0; capacity = 0; net = 0;
  /** Conditions extérieures : ensoleillement et vent de 0 à 1, courant reçu des bouées-relais (kW). */
  env = { sun: 1, wind: 0.3, extra: 0 };
  /** Types de machines coupés depuis le tableau électrique. */
  off = new Set<MachineType>();
  /** Bilan par type (kW, positif = production), pour l'affichage. */
  flow: Partial<Record<MachineType, number>> = {};
  /** Cadence des machines (maîtrise). */
  boost = 1;
  private nid = 1;
  constructor(private rnd: () => number = Math.random) {}
  at(x: number, z: number) { return this.grid.get(cellKey(x, z)); }
  place(type: MachineType, x: number, z: number, dir: Dir): Machine | null {
    if (this.at(x, z)) return null;
    const m: Machine = { id: this.nid++, type, x, z, dir, hp: 100, item: null, t: 0, from: ((dir + 2) % 4) as Dir, buf: {}, out: [], filter: type === 'assembler' ? 'servo' : 'scrap', cores: 0, active: false, pick: null };
    this.grid.set(cellKey(x, z), m);
    return m;
  }
  remove(x: number, z: number) { const m = this.at(x, z); this.grid.delete(cellKey(x, z)); return m; }

  /** Tente d'insérer un objet venant du côté `from` (direction pointant vers la source). */
  accept(m: Machine | undefined, it: ItemId, from: Dir): boolean {
    if (!m) return false;
    switch (m.type) {
      case 'conveyor': case 'sorter':
        if (m.item || (m.type === 'conveyor' && from === m.dir)) return false;
        m.item = it; m.t = 0; m.from = from; return true;
      case 'smelter':
        if (!SMELT[it] || (m.pick && m.pick !== it) || (m.buf[it] ?? 0) >= 4 || from === m.dir) return false;
        m.buf[it] = (m.buf[it] ?? 0) + 1; return true;
      case 'bio': if (!FUEL[it] || (m.buf[it] ?? 0) >= 10) return false; m.buf[it] = (m.buf[it] ?? 0) + 1; return true;
      case 'assembler': {
        const need = ASSEMBLE[m.filter]?.in[it];
        if (!need || (m.buf[it] ?? 0) >= need * 3 || from === m.dir) return false;
        m.buf[it] = (m.buf[it] ?? 0) + 1; return true;
      }
      case 'hub': case 'storage': if (m.type === 'hub' && !this.ratio) return false; m.buf[it] = (m.buf[it] ?? 0) + 1; return true;
      default: return false;
    }
  }
  /** Matières acceptées par une machine de production, avec la quantité maximale chargeable à la main. */
  needs(m: Machine): Stock {
    const l = m.type === 'smelter' ? makings('smelter').filter((r) => !m.pick || r.key === m.pick) : makings(m.type).filter((r) => r.key === m.filter);
    return Object.assign({}, ...l.map((r) => Object.fromEntries(Object.entries(r.in).map(([k, n]) => [k, n! * BATCHES]))));
  }
  /** Change la recette ; rend les matières qui ne servent plus. */
  choose(m: Machine, key: ItemId | null): Stock {
    if (m.type === 'smelter') m.pick = key; else if (key) m.filter = key;
    const keep = this.needs(m), back: Stock = {};
    if (m.type !== 'sorter') for (const k of Object.keys(m.buf) as ItemId[]) if (!(k in keep)) { if (m.buf[k]) back[k] = m.buf[k]; delete m.buf[k]; }
    return back;
  }
  private push(m: Machine, d: Dir, it: ItemId) {
    const [dx, dz] = DIRS[d];
    return this.accept(this.at(m.x + dx, m.z + dz), it, ((d + 2) % 4) as Dir);
  }
  /** Production actuelle d'un générateur (kW). */
  output(m: Machine) {
    switch (m.type) {
      case 'solar': return 5 * this.env.sun;
      case 'wind': return 2 + 10 * this.env.wind;
      case 'bio': return m.t > 0 ? 10 : 0;
      default: return -POWER[m.type] + m.cores * 12;
    }
  }
  /** Puise dans la réserve ; refuse si elle ne suffit pas. */
  drain(kj: number) { if (this.stored < kj) return false; this.stored -= kj; return true; }
  /** Bilan électrique : le surplus charge les accumulateurs puis le phare, le manque les vide. */
  private power(dt: number) {
    const F: Partial<Record<MachineType, number>> = {}, beacons: Machine[] = [];
    this.supply = this.env.extra; this.demand = 0; this.capacity = 0;
    for (const m of this.grid.values()) {
      this.capacity += STORE[m.type] ?? 0; if (this.off.has(m.type)) continue;
      const p = POWER[m.type]; let kw = 0;
      if (m.type === 'bio') { if ((m.t -= dt) <= 0) { m.t = 0; for (const k in FUEL) if (m.buf[k as ItemId]) { m.buf[k as ItemId]!--; m.t = FUEL[k as ItemId]!; break; } } m.active = m.t > 0; }
      if (p < 0) { kw = this.output(m); this.supply += kw; } else if (p > 0) { kw = -p; this.demand += p; }
      if (m.type === 'beacon') { m.active = false; if (m.t < BEACON) beacons.push(m); }
      if (kw) F[m.type] = (F[m.type] ?? 0) + kw;
    }
    let rest = this.supply - this.demand; this.stored = Math.min(this.stored, this.capacity);
    if (rest >= 0) {
      const c = Math.min(rest * dt, this.capacity - this.stored); this.stored += c; this.net = c / dt; rest -= this.net; this.ratio = 1;
      for (const m of beacons) { const k = Math.min(rest, BEACON_KW); if (k <= 0.01) break; m.t = Math.min(BEACON, m.t + k * dt); m.active = true; rest -= k; F.beacon = (F.beacon ?? 0) - k; }
    } else { const d = Math.min(-rest * dt, this.stored); this.stored -= d; this.net = -d / dt; this.ratio = Math.min(1, (this.supply + d / dt) / this.demand); }
    this.flow = F;
  }
  tick(dt: number) {
    this.power(dt);
    for (const m of this.grid.values()) {
      if (this.off.has(m.type)) { m.active = false; continue; }
      const e = dt * this.ratio * this.boost;
      switch (m.type) {
        case 'conveyor':
          m.active = true;
          if (m.item) { m.t = Math.min(1, m.t + dt * BELT); if (m.t >= 1 && this.push(m, m.dir, m.item)) { m.item = null; m.t = 0; } }
          break;
        case 'sorter':
          m.active = this.ratio > 0;
          if (m.item) {
            m.t = Math.min(1, m.t + e * BELT);
            if (m.t >= 1) {
              const L = ((m.dir + 3) % 4) as Dir, R = ((m.dir + 1) % 4) as Dir;
              const ok = m.item === m.filter ? this.push(m, m.dir, m.item) : (L !== m.from && this.push(m, L, m.item)) || (R !== m.from && this.push(m, R, m.item));
              if (ok) { m.item = null; m.t = 0; }
            }
          }
          break;
        case 'collector':
          m.active = !m.item && this.ratio > 0;
          if (!m.item) { m.t += e; if (m.t >= COLLECT) { const r = this.rnd(); m.item = r < 0.52 ? 'scrap' : r < 0.86 ? 'plastic' : 'gear'; m.t = 0; } }
          if (m.item && this.push(m, m.dir, m.item)) m.item = null;
          break;
        case 'drill': case 'farm':
          m.active = !m.item && this.ratio > 0;
          if (!m.item) { m.t += e; if (m.t >= (m.type === 'drill' ? DRILL : FARM)) { const r = this.rnd(); m.item = m.type === 'farm' ? 'fish' : r < 0.62 ? 'titanium' : r < 0.9 ? 'scrap' : 'crystal'; m.t = 0; } }
          if (m.item && this.push(m, m.dir, m.item)) m.item = null;
          break;
        case 'assembler': {
          if (m.out.length && this.push(m, m.dir, m.out[0])) m.out.shift();
          const r = ASSEMBLE[m.filter];
          if (r && !m.item && m.out.length < OUT_MAX && Object.entries(r.in).every(([k, n]) => (m.buf[k as ItemId] ?? 0) >= n!)) { for (const [k, n] of Object.entries(r.in)) m.buf[k as ItemId]! -= n!; m.item = m.filter; m.t = 0; }
          m.active = !!m.item && this.ratio > 0;
          if (m.item) { const q = ASSEMBLE[m.item]!; m.t += e; if (m.t >= q.time) { for (let i = 0; i < q.n; i++) m.out.push(m.item); m.item = null; m.t = 0; } }
          break;
        }
        case 'smelter': {
          if (m.out.length && this.push(m, m.dir, m.out[0])) m.out.shift();
          if (!m.item && m.out.length < OUT_MAX) for (const k in SMELT) {
            const id = k as ItemId, r = SMELT[id]!; if (m.pick && m.pick !== id) continue;
            if ((m.buf[id] ?? 0) >= r.n) { m.buf[id]! -= r.n; m.item = id; m.t = 0; break; }
          }
          m.active = !!m.item && this.ratio > 0;
          if (m.item) { const r = SMELT[m.item]!; m.t += e; if (m.t >= r.time) { m.out.push(r.out); m.item = null; m.t = 0; } }
          break;
        }
        case 'bio': case 'beacon': break; // gérés avec le courant
        default: m.active = this.ratio > 0;
      }
    }
  }
}
