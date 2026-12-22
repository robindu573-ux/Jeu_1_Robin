/** Planche d'images rendue depuis les modèles 3D du jeu (tools/icons.mjs). L'ordre fixe la case de chaque image. */
export interface IconDef { id: string; parts: [string, number?, number?, number?][]; yaw?: number; pitch?: number; tint?: number; roll?: number; }
const one = (id: string, o: Partial<IconDef> = {}): IconDef => ({ id, parts: [[id]], ...o });
const gun = { yaw: -1.25, pitch: 0.18, roll: -0.6 };
export const ICONS: IconDef[] = [
  one('d_scrap'), one('d_plastic'), one('d_gear', { pitch: 0.9 }), one('d_ingot'), one('d_polymer'), one('d_circuit', { pitch: 0.95 }), one('d_titanium'), one('d_servo'),
  one('d_battery', { yaw: 2.6 }), one('d_alloy'), one('fish', { yaw: -1.3, pitch: 0.2 }), { id: 'rarefish', parts: [['rarefish']], yaw: -1.3, pitch: 0.2 }, one('d_relic', { pitch: 0.25 }), one('d_core'), one('crystal', { pitch: 0.2 }), one('d_data', { yaw: 2.65, pitch: 0.2 }),
  one('harpoon_bolt', { ...gun, roll: -0.75 }), one('plasma_cell', { pitch: 0.3 }), one('shell', { pitch: 0.3 }), one('torp', gun), one('d_med', { pitch: 0.7 }),
  { id: 'harpoon_gun', parts: [['harpoon_gun'], ['harpoon_bolt', 0, 0.075, -0.3]], ...gun }, { id: 'plasma_gun', parts: [['plasma_gun'], ['plasma_cell', 0, -0.012, -0.079]], ...gun }, one('knife', gun), { id: 'scatter_gun', parts: [['scatter_gun'], ['scatter_pump', 0, 0.053, -0.19]], ...gun }, { id: 'torpedo_gun', parts: [['torpedo_gun'], ['torp', 0, 0.07, -0.29]], ...gun },
  one('e_tank', { pitch: 0.2 }), one('e_suit', { yaw: 2.65, pitch: 0.12 }), one('e_suit2', { yaw: 2.65, pitch: 0.12 }), one('e_fins', { pitch: 0.9 }), one('e_armor', { yaw: 2.65, pitch: 0.15 }), one('e_chip', { pitch: 0.8 }), one('e_engine', { pitch: 0.2, yaw: 0.9 }), one('e_line'), one('e_tool', { yaw: -1.1, pitch: 0.25 }), one('e_key', { yaw: 0.4, pitch: 0.12 }),
  one('m_conveyor'), one('m_collector', { yaw: 2.45 }), one('m_smelter', { yaw: 2.45 }), one('m_sorter', { yaw: 2.45 }), one('m_storage', { yaw: 2.45 }), { id: 'm_generator', parts: [['m_generator'], ['m_rotor', 0, 0.95, 0.76]], yaw: 2.4 }, { id: 'm_turret', parts: [['m_turret'], ['m_turret_head', 0, 1, 0]], yaw: 0.8 }, { id: 'tile', parts: [['base_wood'], ['base_float']] },
  one('m_farm', { yaw: 2.45 }), one('m_assembler', { yaw: 2.45 }), one('m_hub', { yaw: 2.45 }), { id: 'm_drill', parts: [['m_drill'], ['m_drill_bit', 0, 0.3, 0]], yaw: 2.3, pitch: 0.2 }, one('m_repair', { yaw: 2.45 }), { id: 'm_railgun', parts: [['m_railgun'], ['m_railgun_head', 0, 1, 0]], yaw: 0.85 }, one('m_fusion', { yaw: 2.45 }),
  { id: 'drone', parts: [['drone_body'], ['drone_ring']] }, { id: 'site_wreck', parts: [['site_wreck']], pitch: 0.3, yaw: 0.9 }, { id: 'site_bunker', parts: [['site_bunker']], pitch: 0.4 }, { id: 'site_temple', parts: [['site_temple']], pitch: 0.4 }, one('hook', { pitch: 0.1 }),
  one('d_coil', { pitch: 0.4 }), one('d_supercell', { pitch: 0.3 }), one('d_volt', { pitch: 0.3 }), one('arc_gun', gun),
  one('e_cap', { yaw: 2.65, pitch: 0.2 }), one('e_dyn', { yaw: 2.5, pitch: 0.25 }), one('e_shield', { yaw: 2.6, pitch: 0.15 }), one('e_dash', { yaw: 0.9, pitch: 0.35 }), one('e_sonar', { yaw: 2.7, pitch: 0.15 }),
  one('m_solar', { yaw: 2.45, pitch: 0.55 }), { id: 'm_wind', parts: [['m_wind'], ['m_wind_rotor', 0, 3.7, 0]], yaw: 0.6, pitch: 0.12 }, one('m_accu', { yaw: 2.45 }), one('m_bio', { yaw: 2.45 }), one('m_thermo', { yaw: 2.45, pitch: 0.65 }), one('m_rod', { yaw: 2.45, pitch: 0.15 }), one('m_tesla', { yaw: 2.45, pitch: 0.3 }), one('m_charger', { yaw: 2.6, pitch: 0.25 }), one('m_shield', { yaw: 2.45, pitch: 0.3 }), one('m_singularity', { yaw: 2.45, pitch: 0.35 }), one('m_beacon', { yaw: 2.6, pitch: 0.12 }), one('m_lamp', { yaw: 2.6, pitch: 0.12 }),
  { id: 'relay', parts: [['relay'], ['relay_light']], yaw: 2.6, pitch: 0.18 }, { id: 'eel', parts: [['eel_head'], ...[0, 1, 2, 3, 4].map((i): [string, number, number, number] => ['eel_seg', Math.sin(i) * 0.14, 0, 0.34 + i * 0.34])], yaw: 0.9, pitch: 0.4 },
];
export const COLS = 8, ROWS = Math.ceil(ICONS.length / COLS);
const index = new Map(ICONS.map((d, i) => [d.id, i]));
export function ico(id: string, cls = '') {
  const i = index.get(id) ?? 0;
  return `<span class="ico ${cls}" style="background-position:${((i % COLS) / (COLS - 1)) * 100}% ${(Math.floor(i / COLS) / (ROWS - 1)) * 100}%"></span>`;
}
/** Colonne, ligne, et taille d'une case dans la planche (0 à 1). */
export const iconCell = (id: string): [number, number, number, number] => { const i = index.get(id) ?? 0; return [i % COLS, Math.floor(i / COLS), 1 / COLS, 1 / ROWS]; };
export const hasIcon = (id: string) => index.has(id);
export const iconSheet = () => `url("${new URL(import.meta.env.BASE_URL + 'assets/icons.webp', location.href).href}")`;
