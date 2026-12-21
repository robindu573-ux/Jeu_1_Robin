import { Rng } from '../core/util';

/** Génération pure du plan : salles modulaires sur grille, boss 2×2, porte de boss verrouillée par une carte. */
export type RoomKind = 'start' | 'normal' | 'loot' | 'key' | 'special' | 'boss';
export interface Door { dir: 0 | 1 | 2 | 3; cx: number; cz: number; to: number; locked: boolean; }
export interface Room { id: number; kind: RoomKind; cells: [number, number][]; doors: Door[]; depth: number; seed: number; }
export interface Plan { rooms: Room[]; boss: number; key: number; special: number; }
export const DIR4: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const K = (x: number, z: number) => `${x},${z}`;

export function generate(seed: number, count: number): Plan {
  for (let attempt = 0; attempt < 50; attempt++) { const p = tryGen(new Rng(seed + attempt * 7919), count); if (p) return p; }
  throw new Error('génération impossible');
}
function link(rooms: Room[], a: number, ca: [number, number], dir: number, b: number, locked = false) {
  const [dx, dz] = DIR4[dir];
  rooms[a].doors.push({ dir: dir as 0, cx: ca[0], cz: ca[1], to: b, locked });
  rooms[b].doors.push({ dir: ((dir + 2) % 4) as 0, cx: ca[0] + dx, cz: ca[1] + dz, to: a, locked });
}
export function bfs(rooms: Room[], from: number, blocked = -1): Map<number, { d: number; prev: number }> {
  const seen = new Map([[from, { d: 0, prev: -1 }]]), q = [from];
  while (q.length) {
    const i = q.shift()!;
    for (const d of rooms[i].doors) if (d.to !== blocked && !seen.has(d.to)) { seen.set(d.to, { d: seen.get(i)!.d + 1, prev: i }); q.push(d.to); }
  }
  return seen;
}
function tryGen(rng: Rng, count: number): Plan | null {
  const rooms: Room[] = [], used = new Map<string, number>();
  const add = (cells: [number, number][], kind: RoomKind) => {
    const r: Room = { id: rooms.length, kind, cells, doors: [], depth: 0, seed: rng.int(1e9) };
    rooms.push(r); cells.forEach((c) => used.set(K(...c), r.id)); return r.id;
  };
  add([[0, 0]], 'start');
  used.set(K(0, 1), -1); // réservé : mur du sas d'entrée
  // croissance : on favorise les salles récentes (couloirs) avec quelques embranchements
  while (rooms.length < count - 1) {
    const i = rng.chance(0.62) ? rooms.length - 1 : rng.int(rooms.length), r = rooms[i], c = r.cells[0];
    const opts = [0, 1, 2, 3].filter((d) => !used.has(K(c[0] + DIR4[d][0], c[1] + DIR4[d][1])) && !(i === 0 && d === 2));
    if (!opts.length || (i === 0 && r.doors.length >= 2)) { if (rooms.every((q) => [0, 1, 2, 3].every((d) => used.has(K(q.cells[0][0] + DIR4[d][0], q.cells[0][1] + DIR4[d][1]))))) return null; if (rng.chance(0.02)) return null; continue; }
    const d = rng.pick(opts), n = add([[c[0] + DIR4[d][0], c[1] + DIR4[d][1]]], 'normal');
    link(rooms, i, c, d, n);
  }
  // boucles
  let loops = 1 + rng.int(2);
  for (const r of rooms) for (const d of [1, 2]) {
    if (loops <= 0 || r.id === 0) continue;
    const c = r.cells[0], o = used.get(K(c[0] + DIR4[d][0], c[1] + DIR4[d][1]));
    if (o === undefined || o <= 0 || r.doors.some((x) => x.to === o) || !rng.chance(0.35)) continue;
    link(rooms, r.id, c, d, o); loops--;
  }
  // salle de boss 2×2 accrochée à la salle la plus lointaine possible
  const dist = bfs(rooms, 0);
  let boss = -1;
  for (const r of [...rooms].sort((a, b) => dist.get(b.id)!.d - dist.get(a.id)!.d)) {
    if (dist.get(r.id)!.d < 2) break;
    const c = r.cells[0];
    for (const d of [0, 1, 2, 3].sort(() => rng.next() - 0.5)) {
      const [dx, dz] = DIR4[d], e: [number, number] = [c[0] + dx, c[1] + dz];
      for (const s of [1, -1]) {
        const px = dx ? 0 : s, pz = dx ? s : 0;
        const cells: [number, number][] = [e, [e[0] + dx, e[1] + dz], [e[0] + px, e[1] + pz], [e[0] + dx + px, e[1] + dz + pz]];
        if (cells.some((q) => used.has(K(...q))))  continue;
        boss = add(cells, 'boss');
        link(rooms, r.id, c, d, boss, true);
        break;
      }
      if (boss >= 0) break;
    }
    if (boss >= 0) break;
  }
  if (boss < 0) return null;
  const reach = bfs(rooms, 0, boss), door = rooms[boss].doors[0].to;
  rooms.forEach((r) => (r.depth = r.id === boss ? reach.get(door)!.d + 1 : reach.get(r.id)!.d));
  // carte d'accès et salle spéciale : de préférence des culs-de-sac éloignés
  const cand = rooms.filter((r) => r.kind === 'normal' && r.id !== door).sort((a, b) => (a.doors.length - b.doors.length) * 3 + b.depth - a.depth);
  if (cand.length < 3) return null;
  cand[0].kind = 'key'; cand[1].kind = 'special';
  for (const r of cand.slice(2)) if (r.doors.length === 1 || rng.chance(0.25)) r.kind = 'loot';
  return { rooms, boss, key: cand[0].id, special: cand[1].id };
}
