import { describe, expect, it } from 'vitest';
import { Factory, type MachineType, type Dir } from '../src/base/factory';
import { bfs, DIR4, generate } from '../src/dungeon/generate';
import { Winch } from '../src/boat/fishing';
import { displace, waveHeight } from '../src/world/waves';
import { Rng } from '../src/core/util';
import { ColliderSet, Physics, box } from '../src/core/Collision';
import { Vector3 } from 'three';

describe('donjon', () => {
  it('est toujours solvable, sans chevauchement (400 graines)', () => {
    for (let s = 0; s < 400; s++) {
      const n = 8 + (s % 7), p = generate(s * 31, n), cells = new Set<string>();
      expect(p.rooms.length).toBe(n);
      for (const r of p.rooms) for (const c of r.cells) { const k = c.join(); expect(cells.has(k)).toBe(false); cells.add(k); }
      const noBoss = bfs(p.rooms, 0, p.boss);
      expect(noBoss.size).toBe(n - 1); // clé et butin accessibles sans la carte
      expect(p.rooms[p.boss].doors.length).toBe(1);
      expect(p.rooms[p.boss].doors[0].locked).toBe(true);
      expect(new Set([0, p.boss, p.key, p.special]).size).toBe(4);
      for (const r of p.rooms) for (const d of r.doors) {
        const [dx, dz] = DIR4[d.dir];
        expect(p.rooms[d.to].cells.some((c) => c[0] === d.cx + dx && c[1] === d.cz + dz)).toBe(true);
      }
      expect(cells.has('0,1')).toBe(false); // côté du sas d'entrée
    }
  });
  it('est déterministe', () => expect(generate(42, 10)).toEqual(generate(42, 10)));
});

describe('usine', () => {
  const run = (f: Factory, s: number) => { for (let i = 0; i < s * 30; i++) f.tick(1 / 30); };
  const line = (types: [MachineType, number, number, Dir][], rnd = () => 0.1) => { const f = new Factory(rnd); types.forEach((t) => f.place(...t)); return f; };
  it('collecteur → convoyeur → fonderie → stockage produit des lingots', () => {
    const f = line([['generator', 5, 5, 0], ['collector', 0, 0, 1], ['conveyor', 1, 0, 1], ['smelter', 2, 0, 1], ['conveyor', 3, 0, 1], ['storage', 4, 0, 0]]);
    run(f, 90);
    const n = f.at(4, 0)!.buf.ingot ?? 0;
    expect(n).toBeGreaterThanOrEqual(5); expect(n).toBeLessThanOrEqual(8);
  });
  it('s’arrête sans courant', () => { const f = line([['collector', 0, 0, 1], ['storage', 1, 0, 0]]); run(f, 60); expect(f.at(1, 0)!.buf).toEqual({}); });
  it('le trieur sépare', () => {
    const f = line([['generator', 9, 9, 0], ['sorter', 0, 0, 1], ['storage', 1, 0, 0], ['storage', 0, 1, 0]]);
    for (const it of ['scrap', 'plastic', 'scrap'] as const) { expect(f.accept(f.at(0, 0), it, 3)).toBe(true); run(f, 2); }
    expect(f.at(1, 0)!.buf.scrap).toBe(2); expect(f.at(0, 1)!.buf.plastic).toBe(1);
  });
});

describe('treuil', () => {
  const play = (seed: number, policy: (w: Winch) => [number, number]) => {
    const w = new Winch(new Rng(seed)); w.start(30);
    for (let i = 0; i < 60 * 240; i++) {
      const [r, g] = w.state === 'reeling' ? policy(w) : [0, 0];
      const e = w.update(1 / 60, r, g, w.state === 'bite');
      if (e && ['snapped', 'escaped', 'landed'].includes(e)) return e;
    }
    return 'timeout';
  };
  const rate = (p: (w: Winch) => [number, number]) => { let n = 0; for (let s = 0; s < 80; s++) if (play(s, p) === 'landed') n++; return n / 80; };
  it('doser la tension réussit, forcer casse le fil sur les grosses prises', () => {
    const good = rate((w) => [w.tension < 0.7 ? 1 : 0, w.tension > 0.9 ? 1 : 0]), brute = rate(() => [1, 0]);
    expect(good).toBeGreaterThan(0.9); expect(brute).toBeLessThan(good - 0.2);
  });
});

describe('physique', () => {
  it('la hauteur d’eau inverse bien le déplacement de Gerstner', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 3.7 - 300, z = i * 1.9, d = displace(x, z, i * 0.3, 1.5, [0, 0, 0]);
      expect(Math.abs(waveHeight(x + d[0], z + d[2], i * 0.3, 1.5) - d[1])).toBeLessThan(0.03);
    }
  });
  it('collision, marche et rayon dans un repère tourné', () => {
    const ph = new Physics(), s = new ColliderSet();
    s.boxes.push(box(0, 1, -3, 4, 2, 1), box(0, -0.5, 0, 20, 1, 20)); s.yaw = 0.7; s.pos.set(5, 0, 5); ph.sets.push(s);
    const o = s.toWorld(new Vector3(0, 1, 0), new Vector3()), t = s.toWorld(new Vector3(0, 1, -3), new Vector3());
    const hit = ph.ray(o, t.clone().sub(o).normalize(), 10)!;
    expect(hit.dist).toBeCloseTo(2.5, 4);
    const p = s.toWorld(new Vector3(0, -0.01, -2.4), new Vector3()), r = ph.resolve(p, new Vector3(0, -1, 0), 0.35, 1.75, 0.45);
    expect(r.grounded).toBe(s); expect(s.toLocal(p, new Vector3()).z).toBeCloseTo(-2.15, 4);
  });
});
