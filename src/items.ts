export type ItemId = 'scrap' | 'plastic' | 'gear' | 'ingot' | 'polymer' | 'circuit' | 'titanium' | 'servo' | 'battery' | 'alloy' | 'coil' | 'supercell' | 'volt' | 'fish' | 'rarefish' | 'relic' | 'core' | 'crystal' | 'data' | 'harpoon' | 'cell' | 'shell' | 'torp' | 'medkit';
/** `from` : où trouver l'objet, affiché dans l'inventaire. */
export interface ItemDef { name: string; model: string; color: string; from: string; icon?: string; use?: string; }
export const ITEMS: Record<ItemId, ItemDef> = {
  scrap: { name: 'Ferraille', model: 'd_scrap', color: '#b4734a', from: 'Débris flottants, filet collecteur, fonds marins' },
  plastic: { name: 'Plastique', model: 'd_plastic', color: '#4fa3a0', from: 'Débris flottants, filet collecteur' },
  gear: { name: 'Pièce mécanique', model: 'd_gear', color: '#a9b0b8', from: 'Filet collecteur, treuil sous 18 m, drones' },
  ingot: { name: 'Lingot d’acier', model: 'd_ingot', color: '#d6dde4', from: 'Fonderie : 2 ferrailles' },
  polymer: { name: 'Polymère', model: 'd_polymer', color: '#7fd1c4', from: 'Fonderie : 2 plastiques' },
  circuit: { name: 'Circuit', model: 'd_circuit', color: '#5be08a', from: 'Fonderie : 1 pièce mécanique' },
  titanium: { name: 'Minerai de titane', model: 'd_titanium', color: '#c3cbd6', from: 'Filons sous 34 m (couteau), foreuse' },
  servo: { name: 'Servomoteur', model: 'd_servo', color: '#e07b3a', from: 'Assembleur : pièce mécanique + acier' },
  battery: { name: 'Batterie', model: 'd_battery', color: '#6be08a', from: 'Assembleur : circuit + 2 polymères' },
  alloy: { name: 'Alliage abyssal', model: 'd_alloy', color: '#5b8fd0', from: 'Assembleur : 2 titanes + acier' },
  coil: { name: 'Bobine', model: 'd_coil', color: '#d9a441', from: 'Assembleur : circuit + acier' },
  supercell: { name: 'Supercondensateur', model: 'd_supercell', color: '#4aa8ff', from: 'Assembleur : 2 batteries + bobine + cristal' },
  volt: { name: 'Éclat voltaïque', model: 'd_volt', color: '#ffb52e', from: 'Paratonnerre pendant l’orage, anguilles, drones voltaïques' },
  fish: { name: 'Poisson', model: 'fish', color: '#9fc0cf', from: 'Treuil, ferme aquacole', use: '+20 PV' },
  rarefish: { name: 'Poisson abyssal', model: 'rarefish', icon: 'rarefish', color: '#58f0d0', from: 'Treuil sous 38 m, baudroies', use: '+60 PV' },
  relic: { name: 'Relique', model: 'd_relic', color: '#e3b04b', from: 'Coffres d’arme, réacteurs, contrats' },
  core: { name: 'Cœur d’énergie', model: 'd_core', color: '#4aa8ff', from: 'Réacteurs des ruines' },
  crystal: { name: 'Cristal abyssal', model: 'crystal', color: '#25f0c0', from: 'Ruines et grands fonds (couteau)' },
  data: { name: 'Fragment de données', model: 'd_data', color: '#58d8ff', from: 'Coffres, gardiens, contrats' },
  harpoon: { name: 'Harpon', model: 'harpoon_bolt', color: '#e8e2d2', from: 'Fabrication, coffres' },
  cell: { name: 'Cellule plasma', model: 'plasma_cell', color: '#28d8ff', from: 'Fabrication, drones' },
  shell: { name: 'Boîte de cartouches', model: 'shell', color: '#e0b040', from: 'Fabrication (palier 4)' },
  torp: { name: 'Torpille', model: 'torp', color: '#e07040', from: 'Fabrication (palier 6)' },
  medkit: { name: 'Trousse de soin', model: 'd_med', color: '#ff5a4a', from: 'Fabrication, coffres', use: '+50 PV' },
};
export const itemIcon = (id: ItemId) => ITEMS[id].icon ?? ITEMS[id].model;
export type Stock = Partial<Record<ItemId, number>>;
export const entries = (s: Stock) => Object.entries(s) as [ItemId, number][];

export class Inventory {
  items: Stock = {};
  onAdd: (id: ItemId, n: number) => void = () => {};
  count(id: ItemId) { return this.items[id] ?? 0; }
  /** Déjà possédé au moins une fois (les clés restent à zéro une fois dépensées). */
  seen(id: ItemId) { return id in this.items; }
  add(id: ItemId, n = 1, quiet = false) { this.items[id] = this.count(id) + n; if (!quiet && n > 0) this.onAdd(id, n); }
  has(c: Stock) { return entries(c).every(([k, n]) => this.count(k) >= n); }
  take(c: Stock) {
    if (!this.has(c)) return false;
    for (const [k, n] of entries(c)) this.items[k] = this.count(k) - n;
    return true;
  }
}
