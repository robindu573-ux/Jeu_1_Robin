/** Disposition fixe du monde (mètres, y = 0 au niveau de la mer). */
export type Theme = 'wreck' | 'bunker' | 'temple';
export interface Site { id: Theme; name: string; x: number; y: number; z: number; yaw: number; model: string; flat: number; seed: number; rooms: number; hatch: [number, number, number]; hatchYaw: number; }
export const SITES: Site[] = [
  { id: 'wreck', name: 'Épave du Kraken Noir', x: -95, y: -27, z: -70, yaw: 0.5, model: 'site_wreck', flat: 24, seed: 1207, rooms: 9, hatch: [0, 0.1, 3.4], hatchYaw: Math.PI },
  { id: 'bunker', name: 'Bunker Hadal-7', x: 170, y: -44, z: 45, yaw: -0.9, model: 'site_bunker', flat: 20, seed: 7741, rooms: 11, hatch: [0, 0, 11.7], hatchYaw: 0 },
  { id: 'temple', name: 'Temple Abyssal', x: 25, y: -68, z: -225, yaw: 0.15, model: 'site_temple', flat: 42, seed: 9313, rooms: 13, hatch: [0, 0.3, 13.6], hatchYaw: 0 },
];
export const ISLES = [
  { x: 105, z: 135, r: 58, h: 7 }, { x: -205, z: 60, r: 72, h: 11 }, { x: -60, z: 215, r: 46, h: 5 }, { x: 215, z: -150, r: 66, h: 14 },
];
export const WORLD_R = 400;
