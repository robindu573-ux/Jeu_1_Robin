/** Disposition fixe du monde (mètres, y = 0 au niveau de la mer). */
export type Theme = 'wreck' | 'bunker' | 'temple';
/** tier : palier à partir duquel le sonar révèle le site ; diff : robustesse des ennemis. */
export interface Site { id: string; theme: Theme; name: string; x: number; y: number; z: number; yaw: number; model: string; flat: number; seed: number; rooms: number; hatch: [number, number, number]; hatchYaw: number; tier: number; diff: number; }
const W = { theme: 'wreck', model: 'site_wreck', flat: 24, hatch: [0, 0.1, 3.4], hatchYaw: Math.PI } as const, B = { theme: 'bunker', model: 'site_bunker', flat: 20, hatch: [0, 0, 11.7], hatchYaw: 0 } as const, T = { theme: 'temple', model: 'site_temple', flat: 42, hatch: [0, 0.3, 13.6], hatchYaw: 0 } as const;
const site = (k: typeof W | typeof B | typeof T, s: Omit<Site, 'theme' | 'model' | 'flat' | 'hatch' | 'hatchYaw'>): Site => ({ ...k, ...s, hatch: [...k.hatch] });
export const SITES: Site[] = [
  site(W, { id: 'wreck', name: 'Épave du Kraken Noir', x: -95, y: -27, z: -70, yaw: 0.5, seed: 1207, rooms: 9, tier: 1, diff: 1 }),
  site(B, { id: 'bunker', name: 'Bunker Hadal-7', x: 170, y: -44, z: 45, yaw: -0.9, seed: 7741, rooms: 11, tier: 3, diff: 1 }),
  site(T, { id: 'temple', name: 'Temple Abyssal', x: 25, y: -68, z: -225, yaw: 0.15, seed: 9313, rooms: 13, tier: 4, diff: 1.5 }),
  site(W, { id: 'tanker', name: 'Pétrolier Meridian', x: -235, y: -52, z: -185, yaw: 2.1, seed: 4409, rooms: 12, tier: 4, diff: 1.3 }),
  site(B, { id: 'station', name: 'Station Hadal-9', x: 262, y: -82, z: 150, yaw: -2.2, seed: 6151, rooms: 14, tier: 6, diff: 1.9 }),
  site(T, { id: 'nexus', name: 'Nexus Noyé', x: -45, y: -105, z: -352, yaw: -0.2, seed: 2027, rooms: 16, tier: 7, diff: 2.4 }),
  site(B, { id: 'volta', name: 'Centrale Volta', x: 335, y: -92, z: -50, yaw: 1.3, seed: 8087, rooms: 16, tier: 8, diff: 2.7 }),
  site(T, { id: 'ark', name: 'Arche Tempête', x: 150, y: -122, z: 310, yaw: 2.6, seed: 3331, rooms: 18, tier: 9, diff: 3.1 }),
];
/** Bouées-relais : une fois réparées, elles envoient leur courant à la base, où qu'elle en soit. */
export interface Relay { id: number; x: number; z: number; tier: number; kw: number; }
export const RELAYS: Relay[] = ([[62, -48, 3, 4], [-78, 62, 3, 4], [28, 92, 4, 6], [-165, -62, 4, 6], [122, -118, 5, 9], [228, 78, 5, 9], [-120, -270, 6, 14], [60, 262, 6, 14], [-300, -70, 8, 22], [300, -220, 8, 22]] as const).map(([x, z, tier, kw], id) => ({ id, x, z, tier, kw }));
export const siteName = (id: string) => SITES.find((s) => s.id === id)!.name;
export const ISLES = [
  { x: 105, z: 135, r: 58, h: 7 }, { x: -205, z: 60, r: 72, h: 11 }, { x: -60, z: 215, r: 46, h: 5 }, { x: 215, z: -150, r: 66, h: 14 },
];
export const WORLD_R = 400;
