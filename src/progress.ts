import type { ItemId, Stock } from './items';
import type { Relay } from './world/layout';
import type { Rng } from './core/util';

/** Progression pure : paliers de recherche, recettes, contrats. Testée dans tests/logic.test.ts. */
export interface Stats { kills: number; caught: number; built: number; cleared: number; depth: number; contracts: number; }
export const newStats = (): Stats => ({ kills: 0, caught: 0, built: 0, cleared: 0, depth: 0, contracts: 0 });

/** cost / site : ce qu'il faut pour atteindre ce palier. */
export interface Tier { name: string; desc: string; cost: Stock; site?: string; }
export const TIERS: Tier[] = [
  { name: 'Naufragé', desc: 'Survivre et mettre les premières machines en route.', cost: {} },
  { name: 'Atelier flottant', desc: 'Plonger plus longtemps, trier la production, défendre la base.', cost: { scrap: 20, plastic: 12, ingot: 6 } },
  { name: 'Électronique', desc: 'L’assembleur ouvre la production de composants.', cost: { ingot: 30, polymer: 20, circuit: 8 }, site: 'wreck' },
  { name: 'Métallurgie des profondeurs', desc: 'Titane, combinaison abyssale et logistique automatique.', cost: { ingot: 60, servo: 15, circuit: 20, data: 6 }, site: 'bunker' },
  { name: 'Défense avancée', desc: 'Tenir face à des raids de plus en plus lourds.', cost: { titanium: 60, battery: 30, servo: 30, data: 15 }, site: 'tanker' },
  { name: 'Ingénierie abyssale', desc: 'Fusion, torpilles et plongée sous 90 m.', cost: { alloy: 40, battery: 50, circuit: 60, data: 30, relic: 4 }, site: 'temple' },
  { name: 'Protocole Hadal', desc: 'Forger la clé qui ouvre le Nexus Noyé.', cost: { alloy: 100, servo: 100, battery: 100, crystal: 40, data: 60, core: 3 }, site: 'station' },
  { name: 'Réseau Volta', desc: 'Dompter la foudre : le réacteur à singularité et la route de la Centrale.', cost: { alloy: 80, coil: 80, supercell: 20, volt: 12, data: 70 }, site: 'nexus' },
  { name: 'Phare Hadal', desc: 'Bâtir le phare et lui donner 150 MJ pour rallumer l’océan.', cost: { supercell: 60, alloy: 120, coil: 120, volt: 40, data: 100, core: 5 }, site: 'volta' },
];
/** Pièces nécessaires pour réparer une bouée-relais. */
export function relayCost(r: Relay): Stock {
  const t = r.tier; return t <= 3 ? { servo: 2, battery: 2 } : t === 4 ? { battery: 4, coil: 3 } : t === 5 ? { battery: 6, coil: 6, titanium: 8 } : t === 6 ? { supercell: 2, coil: 8, alloy: 4 } : { supercell: 6, alloy: 10, volt: 4 };
}
export const MAX_TIER = TIERS.length;

export interface Upgrades { o2: number; suit: number; power: number; fins: number; armor: number; tool: number; engine: number; line: number; key: number; mastery: number; cap: number; dyn: number; shield: number; dash: number; sonar: number; harpoon: number; plasma: number; scatter: number; arc: number; torpedo: number; }
export const newUpgrades = (): Upgrades => ({ o2: 0, suit: 0, power: 0, fins: 0, armor: 0, tool: 0, engine: 0, line: 0, key: 0, mastery: 0, cap: 0, dyn: 0, shield: 0, dash: 0, sonar: 0, harpoon: 0, plasma: 0, scatter: 0, arc: 0, torpedo: 0 });
export type Category = 'Consommables' | 'Composants' | 'Équipement' | 'Énergie' | 'Armes' | 'Bateau';
export interface Recipe {
  id: string; name: string; desc: string; icon: string; cat: Category; tier: number; cost: Stock;
  gives?: Stock; upgrade?: keyof Upgrades; weapon?: 'scatter' | 'torpedo' | 'arc';
  /** Niveaux : chacun demande `step` paliers de plus ; `costs` remplace cost × niveau. */
  max?: number; step?: number; costs?: Stock[]; icons?: string[];
  /** Effet de chaque niveau, et arme à posséder d'abord. */
  levels?: string[]; needs?: 'harpoon' | 'plasma' | 'scatter' | 'torpedo' | 'arc';
}
export const RECIPES: Recipe[] = [
  { id: 'harpoon', name: 'Harpons ×6', desc: 'Munitions du fusil pneumatique', icon: 'harpoon_bolt', cat: 'Consommables', tier: 1, cost: { ingot: 1 }, gives: { harpoon: 6 } },
  { id: 'medkit', name: 'Trousse de soin', desc: 'Rend 50 PV (touche H)', icon: 'd_med', cat: 'Consommables', tier: 1, cost: { polymer: 1, fish: 1 }, gives: { medkit: 1 } },
  { id: 'cell', name: 'Cellules plasma ×2', desc: 'Chargeurs du fusil à impulsion', icon: 'plasma_cell', cat: 'Consommables', tier: 1, cost: { circuit: 1, polymer: 1 }, gives: { cell: 2 } },
  { id: 'shell', name: 'Cartouches ×2', desc: 'Boîtes de 6 pour le canon à dispersion', icon: 'shell', cat: 'Consommables', tier: 4, cost: { ingot: 1, polymer: 1 }, gives: { shell: 2 } },
  { id: 'torp', name: 'Torpilles ×2', desc: 'Dégâts de zone, gare au recul de l’explosion', icon: 'torp', cat: 'Consommables', tier: 6, cost: { titanium: 1, battery: 1 }, gives: { torp: 2 } },
  { id: 'servo', name: 'Servomoteur', desc: 'À la main ; l’assembleur coûte deux fois moins', icon: 'd_servo', cat: 'Composants', tier: 3, cost: { gear: 2, ingot: 2 }, gives: { servo: 1 } },
  { id: 'battery', name: 'Batterie', desc: 'À la main ; l’assembleur coûte deux fois moins', icon: 'd_battery', cat: 'Composants', tier: 3, cost: { circuit: 2, polymer: 4 }, gives: { battery: 1 } },
  { id: 'alloy', name: 'Alliage abyssal', desc: 'À la main ; l’assembleur coûte deux fois moins', icon: 'd_alloy', cat: 'Composants', tier: 4, cost: { titanium: 4, ingot: 2 }, gives: { alloy: 1 } },
  { id: 'coil', name: 'Bobine', desc: 'À la main ; l’assembleur coûte deux fois moins', icon: 'd_coil', cat: 'Composants', tier: 4, cost: { circuit: 2, ingot: 2 }, gives: { coil: 1 } },
  { id: 'supercell', name: 'Supercondensateur', desc: 'À la main ; l’assembleur coûte deux fois moins', icon: 'd_supercell', cat: 'Composants', tier: 6, cost: { battery: 4, coil: 2, crystal: 2 }, gives: { supercell: 1 } },
  { id: 'cap', name: 'Batterie dorsale', desc: '+25 d’énergie maximale', icon: 'e_cap', cat: 'Énergie', tier: 3, step: 1, cost: { battery: 2, polymer: 3 }, upgrade: 'cap', max: 7 },
  { id: 'dash', name: 'Propulseur sous-marin', desc: '+30 % de vitesse en nage rapide, pour moins d’énergie', icon: 'e_dash', cat: 'Énergie', tier: 3, step: 2, cost: { servo: 4, battery: 3 }, upgrade: 'dash', max: 3 },
  { id: 'dyn', name: 'Dynamo', desc: 'L’énergie remonte 35 % plus vite', icon: 'e_dyn', cat: 'Énergie', tier: 4, step: 1, cost: { coil: 3, servo: 2 }, upgrade: 'dyn', max: 4 },
  { id: 'sonar', name: 'Sonar minéral', desc: 'L’impulsion [V] révèle titane et cristaux', icon: 'e_sonar', cat: 'Énergie', tier: 4, cost: { circuit: 8, coil: 2 }, upgrade: 'sonar', max: 1 },
  { id: 'shield', name: 'Bouclier personnel', desc: 'L’énergie encaisse 25 % des dégâts, puis 40 %, puis 55 %', icon: 'e_shield', cat: 'Énergie', tier: 6, step: 1, cost: { supercell: 3, alloy: 5 }, upgrade: 'shield', max: 3 },
  { id: 'o2', name: 'Bouteille d’oxygène', desc: '+35 s d’autonomie en plongée', icon: 'e_tank', cat: 'Équipement', tier: 2, step: 1, cost: { ingot: 3, polymer: 3 }, upgrade: 'o2', max: 5 },
  { id: 'fins', name: 'Palmes', desc: '+15 % de vitesse de nage', icon: 'e_fins', cat: 'Équipement', tier: 2, step: 1, cost: { polymer: 5 }, upgrade: 'fins', max: 3 },
  { id: 'tool', name: 'Tête de découpe', desc: '+50 % de dégâts au couteau, récolte plus rapide', icon: 'e_tool', cat: 'Équipement', tier: 2, step: 1, cost: { ingot: 3, gear: 2 }, upgrade: 'tool', max: 3 },
  { id: 'suit', name: 'Combinaison abyssale', desc: 'Résiste à la pression jusqu’à 90 m, puis 130 m ; +50 PV', icon: 'e_suit', icons: ['e_suit', 'e_suit2'], cat: 'Équipement', tier: 4, step: 2, cost: {}, costs: [{ relic: 1, polymer: 8, ingot: 8, servo: 2 }, { alloy: 20, battery: 10, relic: 3, core: 1 }], upgrade: 'suit', max: 2 },
  { id: 'armor', name: 'Blindage', desc: '−12 % de dégâts subis', icon: 'e_armor', cat: 'Équipement', tier: 4, step: 1, cost: { titanium: 6, polymer: 4 }, upgrade: 'armor', max: 5 },
  { id: 'power', name: 'Surcharge d’armes', desc: '+30 % de dégâts des armes', icon: 'e_chip', cat: 'Armes', tier: 3, step: 1, cost: { crystal: 2, circuit: 3 }, upgrade: 'power', max: 6 },
  { id: 'scatter', name: 'Canon à dispersion', desc: 'Huit plombs par tir, dévastateur de près', icon: 'scatter_gun', cat: 'Armes', tier: 4, cost: { titanium: 8, servo: 4, ingot: 10 }, weapon: 'scatter' },
  { id: 'arc', name: 'Projecteur d’arcs', desc: 'Foudre qui saute d’ennemi en ennemi ; tire sur votre énergie, sans munitions', icon: 'arc_gun', cat: 'Armes', tier: 5, cost: { coil: 10, battery: 6, titanium: 8 }, weapon: 'arc' },
  { id: 'torpedo', name: 'Lance-torpilles', desc: 'Explosion de zone, sur l’eau comme dessous', icon: 'torpedo_gun', cat: 'Armes', tier: 6, cost: { alloy: 12, battery: 6, servo: 8 }, weapon: 'torpedo' },
  { id: 'mod_harpoon', name: 'Atelier : harpon', desc: '', levels: ['Recharge 35 % plus rapide', 'Le harpon traverse ses cibles', 'Pointe explosive : dégâts de zone à l’impact'], icon: 'harpoon_gun', cat: 'Armes', tier: 2, step: 1, cost: { ingot: 6, gear: 6 }, upgrade: 'harpoon', max: 3, needs: 'harpoon' },
  { id: 'mod_plasma', name: 'Atelier : impulsion', desc: '', levels: ['Chargeur de 45 tirs', 'Dispersion et recul réduits de moitié', 'Bobines en surchauffe : +40 % de dégâts en tir continu'], icon: 'plasma_gun', cat: 'Armes', tier: 3, step: 1, cost: { circuit: 5, polymer: 5, crystal: 1 }, upgrade: 'plasma', max: 3, needs: 'plasma' },
  { id: 'mod_scatter', name: 'Atelier : dispersion', desc: '', levels: ['Magasin de 9 cartouches', 'Gerbe resserrée de 40 %', 'Plombs incendiaires : brûlent 3 secondes'], icon: 'scatter_gun', cat: 'Armes', tier: 4, step: 1, cost: { titanium: 6, servo: 3, polymer: 4 }, upgrade: 'scatter', max: 3, needs: 'scatter' },
  { id: 'mod_arc', name: 'Atelier : arcs', desc: '', levels: ['Consomme 30 % d’énergie en moins', 'La foudre touche cinq ennemis', 'Portée +40 %, dégâts +30 %'], icon: 'arc_gun', cat: 'Armes', tier: 5, step: 1, cost: { coil: 6, battery: 4, crystal: 2 }, upgrade: 'arc', max: 3, needs: 'arc' },
  { id: 'mod_torpedo', name: 'Atelier : torpilles', desc: '', levels: ['Recharge 35 % plus rapide', 'Autoguidage vers l’ennemi le plus proche', 'Souffle élargi à 7 m, dégâts +30 %'], icon: 'torpedo_gun', cat: 'Armes', tier: 6, step: 1, cost: { alloy: 6, battery: 5, circuit: 8 }, upgrade: 'torpedo', max: 3, needs: 'torpedo' },
  { id: 'line', name: 'Câble renforcé', desc: 'Le treuil supporte plus longtemps la surtension', icon: 'e_line', cat: 'Bateau', tier: 2, step: 1, cost: { ingot: 4, polymer: 2 }, upgrade: 'line', max: 3 },
  { id: 'engine', name: 'Moteur gonflé', desc: '+25 % de vitesse du bateau', icon: 'e_engine', cat: 'Bateau', tier: 3, step: 1, cost: { servo: 3, ingot: 6 }, upgrade: 'engine', max: 3 },
  { id: 'key', name: 'Clé du Nexus', desc: 'Ouvre le sas du Nexus Noyé, 105 m de fond', icon: 'e_key', cat: 'Équipement', tier: 7, cost: { alloy: 20, battery: 15, relic: 5, core: 2 }, upgrade: 'key', max: 1 },
  { id: 'mastery', name: 'Maîtrise', desc: 'Sans limite : +4 % de dégâts et +5 % de cadence des machines', icon: 'd_data', cat: 'Équipement', tier: 7, cost: { data: 10, alloy: 5 }, upgrade: 'mastery', max: 99 },
];
export const recipe = (id: string) => RECIPES.find((r) => r.id === id)!;
export const recipeTier = (r: Recipe, level: number) => Math.min(MAX_TIER, r.tier + (r.step ?? 0) * level);
export function recipeCost(r: Recipe, level: number): Stock {
  if (r.costs) return r.costs[Math.min(level, r.costs.length - 1)];
  return r.upgrade ? Object.fromEntries(Object.entries(r.cost).map(([k, n]) => [k, n! * (level + 1)])) : r.cost;
}

// ------------------------------------------------------------------ contrats
export interface Contract { kind: 'deliver' | 'kills' | 'caught' | 'cleared' | 'energy'; item?: ItemId; n: number; from: number; reward: Stock; who: string; }
const WHO = ['Cargo Aurore', 'Station Vigie-3', 'Capitaine Morvan', 'Institut océanique', 'Flottille Sud', 'Plateforme Brisant'];
const WANTED: [number, ItemId, number][] = [[1, 'scrap', 16], [1, 'plastic', 14], [1, 'ingot', 6], [1, 'fish', 4], [2, 'polymer', 8], [2, 'circuit', 5], [2, 'gear', 6], [3, 'servo', 5], [3, 'battery', 4], [3, 'crystal', 4], [4, 'titanium', 14], [4, 'alloy', 5], [4, 'coil', 6], [5, 'rarefish', 4], [6, 'supercell', 3], [7, 'volt', 5]];
export function makeContract(rng: Rng, tier: number, stats: Stats, avoid: Contract[] = []): Contract {
  const pool: Contract['kind'][] = ['deliver', 'deliver', 'deliver', 'kills', 'caught']; if (tier >= 3) pool.push('cleared', 'energy');
  const free = pool.filter((k) => k === 'deliver' || !avoid.some((c) => c.kind === k)), kind = rng.pick(free);
  const c: Contract = { kind, n: 1, from: 0, reward: { data: 1 + Math.floor(tier / 2) }, who: rng.pick(WHO) };
  if (kind === 'deliver') {
    const w = WANTED.filter(([t, id]) => t <= tier && t >= tier - 3 && !avoid.some((a) => a.item === id)), [t, id, n] = rng.pick(w);
    c.item = id; c.n = Math.round(n * (1 + (tier - t) * 0.35) * rng.range(0.85, 1.25));
  } else if (kind === 'energy') { c.n = Math.min(3, tier - 2) * 400; c.reward.data! += 1; c.reward[tier >= 4 ? 'coil' : 'battery'] = 2; }
  else { c.n = kind === 'kills' ? 3 + tier * 2 : kind === 'caught' ? 2 + Math.ceil(tier / 2) : 1; c.from = stats[kind]; }
  if (kind === 'cleared') { c.reward.data! += 4; c.reward.relic = 1; }
  const bonus: [ItemId, number][] = [['medkit', 2], ['harpoon', 10], ['cell', 3], ['crystal', 2]]; if (tier >= 3) bonus.push(['relic', 1], ['servo', 3], ['battery', 2]); if (tier >= 4) bonus.push(['titanium', 10], ['shell', 3]); if (tier >= 6) bonus.push(['torp', 3], ['alloy', 4], ['volt', 2]); if (tier >= 8) bonus.push(['supercell', 2], ['core', 1]);
  const b = rng.pick(bonus.filter(([id]) => id !== c.item)); c.reward[b[0]] = (c.reward[b[0]] ?? 0) + b[1];
  return c;
}
export const contractHave = (c: Contract, stats: Stats, count: (id: ItemId) => number, kj = 0) => Math.min(c.n, c.kind === 'deliver' ? count(c.item!) : c.kind === 'energy' ? Math.floor(kj) : stats[c.kind] - c.from);
