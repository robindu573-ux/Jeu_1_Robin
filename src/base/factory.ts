import type { ItemId, Stock } from '../items';

/** Simulation pure de l'usine (grille, sans rendu) — testée dans tests/factory.test.ts */
export type MachineType = 'conveyor' | 'collector' | 'sorter' | 'smelter' | 'storage' | 'generator' | 'turret' | 'assembler' | 'drill' | 'farm' | 'repair' | 'railgun' | 'hub' | 'fusion';
/** 0 = nord (-z), 1 = est (+x), 2 = sud (+z), 3 = ouest (-x) */
export type Dir = 0 | 1 | 2 | 3;
export const DIRS: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export interface Machine {
  id: number; type: MachineType; x: number; z: number; dir: Dir; hp: number;
  item: ItemId | null; t: number; from: Dir; buf: Stock; out: ItemId[]; filter: ItemId; cores: number; active: boolean;
}
export const POWER: Record<MachineType, number> = { conveyor: 0, collector: 1, sorter: 0.5, smelter: 2, storage: 0, generator: -6, turret: 1.5, assembler: 3, drill: 3, farm: 1, repair: 2, railgun: 4, hub: 2, fusion: -40 };
export const SMELT: Partial<Record<ItemId, { n: number; out: ItemId; time: number }>> = {
  scrap: { n: 2, out: 'ingot', time: 4 }, plastic: { n: 2, out: 'polymer', time: 3 }, gear: { n: 1, out: 'circuit', time: 5 },
};
/** Recettes de l'assembleur : la recette active est l'objet produit (champ `filter`). */
export const ASSEMBLE: Partial<Record<ItemId, { in: Stock; n: number; time: number; tier: number }>> = {
  servo: { in: { gear: 1, ingot: 1 }, n: 1, time: 6, tier: 3 }, battery: { in: { circuit: 1, polymer: 2 }, n: 1, time: 8, tier: 3 }, alloy: { in: { titanium: 2, ingot: 1 }, n: 1, time: 9, tier: 4 },
  harpoon: { in: { ingot: 1 }, n: 6, time: 5, tier: 3 }, cell: { in: { circuit: 1, polymer: 1 }, n: 3, time: 6, tier: 3 }, shell: { in: { ingot: 1, polymer: 1 }, n: 3, time: 6, tier: 4 },
};
export const FILTERS: ItemId[] = ['scrap', 'plastic', 'gear', 'ingot', 'polymer', 'circuit', 'titanium', 'crystal', 'servo', 'battery', 'alloy', 'fish'];
const BELT = 1.6, COLLECT = 6, DRILL = 9, FARM = 25;
export const cellKey = (x: number, z: number) => `${x},${z}`;

export class Factory {
  grid = new Map<string, Machine>();
  supply = 0; demand = 0; ratio = 0;
  /** Cadence des machines (maîtrise). */
  boost = 1;
  private nid = 1;
  constructor(private rnd: () => number = Math.random) {}
  at(x: number, z: number) { return this.grid.get(cellKey(x, z)); }
  place(type: MachineType, x: number, z: number, dir: Dir): Machine | null {
    if (this.at(x, z)) return null;
    const m: Machine = { id: this.nid++, type, x, z, dir, hp: 100, item: null, t: 0, from: ((dir + 2) % 4) as Dir, buf: {}, out: [], filter: type === 'assembler' ? 'servo' : 'scrap', cores: 0, active: false };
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
        if (!SMELT[it] || (m.buf[it] ?? 0) >= 4 || from === m.dir) return false;
        m.buf[it] = (m.buf[it] ?? 0) + 1; return true;
      case 'assembler': {
        const need = ASSEMBLE[m.filter]?.in[it];
        if (!need || (m.buf[it] ?? 0) >= need * 3 || from === m.dir) return false;
        m.buf[it] = (m.buf[it] ?? 0) + 1; return true;
      }
      case 'hub': case 'storage': if (m.type === 'hub' && !this.ratio) return false; m.buf[it] = (m.buf[it] ?? 0) + 1; return true;
      default: return false;
    }
  }
  private push(m: Machine, d: Dir, it: ItemId) {
    const [dx, dz] = DIRS[d];
    return this.accept(this.at(m.x + dx, m.z + dz), it, ((d + 2) % 4) as Dir);
  }
  tick(dt: number) {
    this.supply = 0; this.demand = 0;
    for (const m of this.grid.values()) { const p = POWER[m.type]; if (p < 0) this.supply += -p + m.cores * 12; else this.demand += p; }
    this.ratio = this.demand ? Math.min(1, this.supply / this.demand) : 1;
    for (const m of this.grid.values()) {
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
          if (r && !m.item && m.out.length < 6 && Object.entries(r.in).every(([k, n]) => (m.buf[k as ItemId] ?? 0) >= n!)) { for (const [k, n] of Object.entries(r.in)) m.buf[k as ItemId]! -= n!; m.item = m.filter; m.t = 0; }
          m.active = !!m.item && this.ratio > 0;
          if (m.item) { const q = ASSEMBLE[m.item]!; m.t += e; if (m.t >= q.time) { for (let i = 0; i < q.n; i++) m.out.push(m.item); m.item = null; m.t = 0; } }
          break;
        }
        case 'smelter': {
          if (m.out.length && this.push(m, m.dir, m.out[0])) m.out.shift();
          if (!m.item && m.out.length < 3) for (const k in SMELT) {
            const id = k as ItemId, r = SMELT[id]!;
            if ((m.buf[id] ?? 0) >= r.n) { m.buf[id]! -= r.n; m.item = id; m.t = 0; break; }
          }
          m.active = !!m.item && this.ratio > 0;
          if (m.item) { const r = SMELT[m.item]!; m.t += e; if (m.t >= r.time) { m.out.push(r.out); m.item = null; m.t = 0; } }
          break;
        }
        default: m.active = this.ratio > 0;
      }
    }
  }
}
