/** Planche d'images rendue depuis les modèles 3D du jeu (tools/icons.mjs). L'ordre fixe la case de chaque image. */
export interface IconDef { id: string; parts: [string, number?, number?, number?][]; yaw?: number; pitch?: number; tint?: number; roll?: number; }
const one = (id: string, o: Partial<IconDef> = {}): IconDef => ({ id, parts: [[id]], ...o });
const gun = { yaw: -1.25, pitch: 0.18, roll: -0.6 };
export const ICONS: IconDef[] = [
  one('d_scrap'), one('d_plastic'), one('d_gear', { pitch: 0.9 }), one('d_ingot'), one('d_polymer'), one('d_circuit', { pitch: 0.95 }), one('d_titanium'), one('d_servo'),
  one('d_battery', { yaw: 2.6 }), one('d_alloy'), one('fish', { yaw: -1.3, pitch: 0.2 }), { id: 'rarefish', parts: [['fish']], yaw: -1.3, pitch: 0.2, tint: 0x20ffc0 }, one('d_relic', { pitch: 0.25 }), one('d_core'), one('crystal', { pitch: 0.2 }), one('d_data', { yaw: 2.65, pitch: 0.2 }),
  one('harpoon_bolt', { ...gun, roll: -0.75 }), one('plasma_cell', { pitch: 0.3 }), one('shell', { pitch: 0.3 }), one('torp', gun), one('d_med', { pitch: 0.7 }),
  one('harpoon_gun', gun), one('plasma_gun', gun), one('knife', gun), one('scatter_gun', gun), one('torpedo_gun', gun),
  one('e_tank', { pitch: 0.2 }), one('e_suit', { yaw: 2.65, pitch: 0.12 }), one('e_suit2', { yaw: 2.65, pitch: 0.12 }), one('e_fins', { pitch: 0.9 }), one('e_armor', { yaw: 2.65, pitch: 0.15 }), one('e_chip', { pitch: 0.8 }), one('e_engine', { pitch: 0.2, yaw: 0.9 }), one('e_line'), one('e_tool', { yaw: -1.1, pitch: 0.25 }), one('e_key', { yaw: 0.4, pitch: 0.12 }),
  one('m_conveyor'), one('m_collector', { yaw: 2.45 }), one('m_smelter', { yaw: 2.45 }), one('m_sorter', { yaw: 2.45 }), one('m_storage', { yaw: 2.45 }), { id: 'm_generator', parts: [['m_generator'], ['m_rotor', 0, 0.95, 0.76]], yaw: 2.4 }, { id: 'm_turret', parts: [['m_turret'], ['m_turret_head', 0, 1, 0]], yaw: 0.8 }, { id: 'tile', parts: [['base_wood'], ['base_float']] },
  one('m_farm', { yaw: 2.45 }), one('m_assembler', { yaw: 2.45 }), one('m_hub', { yaw: 2.45 }), { id: 'm_drill', parts: [['m_drill'], ['m_drill_bit', 0, 0.3, 0]], yaw: 2.3, pitch: 0.2 }, one('m_repair', { yaw: 2.45 }), { id: 'm_railgun', parts: [['m_railgun'], ['m_railgun_head', 0, 1, 0]], yaw: 0.85 }, one('m_fusion', { yaw: 2.45 }),
  { id: 'drone', parts: [['drone_body'], ['drone_ring']] }, { id: 'site_wreck', parts: [['site_wreck']], pitch: 0.3, yaw: 0.9 }, { id: 'site_bunker', parts: [['site_bunker']], pitch: 0.4 }, { id: 'site_temple', parts: [['site_temple']], pitch: 0.4 }, one('hook', { pitch: 0.1 }),
];
export const COLS = 8, ROWS = Math.ceil(ICONS.length / COLS);
const index = new Map(ICONS.map((d, i) => [d.id, i]));
export function ico(id: string, cls = '') {
  const i = index.get(id) ?? 0;
  return `<span class="ico ${cls}" style="background-position:${((i % COLS) / (COLS - 1)) * 100}% ${(Math.floor(i / COLS) / (ROWS - 1)) * 100}%"></span>`;
}
export const hasIcon = (id: string) => index.has(id);
export const iconSheet = () => `url("${new URL(import.meta.env.BASE_URL + 'assets/icons.webp', location.href).href}")`;
