export type ItemId = 'scrap' | 'plastic' | 'gear' | 'ingot' | 'polymer' | 'circuit' | 'fish' | 'rarefish' | 'relic' | 'core' | 'crystal' | 'harpoon' | 'cell' | 'medkit';
export interface ItemDef { name: string; model: string; color: string; use?: string; }
export const ITEMS: Record<ItemId, ItemDef> = {
  scrap: { name: 'Ferraille', model: 'd_scrap', color: '#b4734a' },
  plastic: { name: 'Plastique', model: 'd_plastic', color: '#4fa3a0' },
  gear: { name: 'Pièce mécanique', model: 'd_gear', color: '#a9b0b8' },
  ingot: { name: 'Lingot d’acier', model: 'd_ingot', color: '#d6dde4' },
  polymer: { name: 'Polymère', model: 'd_plastic', color: '#7fd1c4' },
  circuit: { name: 'Circuit', model: 'd_circuit', color: '#5be08a' },
  fish: { name: 'Poisson', model: 'fish', color: '#9fc0cf', use: '+20 PV' },
  rarefish: { name: 'Poisson abyssal', model: 'fish', color: '#58f0d0', use: '+60 PV' },
  relic: { name: 'Relique', model: 'd_relic', color: '#e3b04b' },
  core: { name: 'Cœur d’énergie', model: 'd_core', color: '#4aa8ff' },
  crystal: { name: 'Cristal abyssal', model: 'crystal', color: '#25f0c0' },
  harpoon: { name: 'Harpon', model: 'harpoon_bolt', color: '#e8e2d2' },
  cell: { name: 'Cellule plasma', model: 'plasma_cell', color: '#28d8ff' },
  medkit: { name: 'Trousse de soin', model: 'd_med', color: '#ff5a4a', use: '+50 PV' },
};
export type Stock = Partial<Record<ItemId, number>>;

export class Inventory {
  items: Stock = {};
  onAdd: (id: ItemId, n: number) => void = () => {};
  count(id: ItemId) { return this.items[id] ?? 0; }
  add(id: ItemId, n = 1, quiet = false) { this.items[id] = this.count(id) + n; if (!quiet && n > 0) this.onAdd(id, n); }
  has(c: Stock) { return Object.entries(c).every(([k, n]) => this.count(k as ItemId) >= n!); }
  take(c: Stock) {
    if (!this.has(c)) return false;
    for (const [k, n] of Object.entries(c)) this.items[k as ItemId] = this.count(k as ItemId) - n!;
    return true;
  }
}
export interface Upgrades { o2: number; suit: number; power: number; }
export interface Recipe { id: string; name: string; desc: string; cost: Stock; gives?: Stock; upgrade?: keyof Upgrades; max?: number; }
export const RECIPES: Recipe[] = [
  { id: 'harpoon', name: 'Harpons ×6', desc: 'Munitions du fusil pneumatique', cost: { ingot: 1 }, gives: { harpoon: 6 } },
  { id: 'cell', name: 'Cellule plasma ×2', desc: 'Chargeurs du fusil à impulsion', cost: { circuit: 1, polymer: 1 }, gives: { cell: 2 } },
  { id: 'medkit', name: 'Trousse de soin', desc: 'Rend 50 PV (touche H)', cost: { polymer: 1, fish: 1 }, gives: { medkit: 1 } },
  { id: 'o2', name: 'Bouteille d’oxygène', desc: '+45 s d’autonomie en plongée', cost: { ingot: 2, polymer: 2 }, upgrade: 'o2', max: 3 },
  { id: 'suit', name: 'Combinaison abyssale', desc: 'Résiste à la pression sous 55 m, +50 PV', cost: { relic: 1, polymer: 3, ingot: 2 }, upgrade: 'suit', max: 1 },
  { id: 'power', name: 'Surcharge d’armes', desc: '+30 % de dégâts', cost: { crystal: 2, circuit: 2 }, upgrade: 'power', max: 3 },
];
