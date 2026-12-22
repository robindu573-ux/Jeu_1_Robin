import { AutoRes } from '../src/render/autores';
import { describe, expect, it } from 'vitest';
import { BEACON, Factory, makings, type MachineType, type Dir } from '../src/base/factory';
import { bfs, DIR4, generate } from '../src/dungeon/generate';
import { Winch } from '../src/boat/fishing';
import { ITEMS, type ItemId } from '../src/items';
import { contractHave, makeContract, MAX_TIER, newStats, RECIPES, recipeCost, recipeTier, relayCost, TIERS } from '../src/progress';
import { RELAYS, SITES } from '../src/world/layout';
import { hasIcon } from '../src/ui/icons';
import { displace, waveHeight } from '../src/world/waves';
import { Rng } from '../src/core/util';
import { ColliderSet, Physics, box } from '../src/core/Collision';
import { Vector3 } from 'three';

describe('donjon', () => {
  it('est toujours solvable, sans chevauchement (400 graines)', () => {
    for (let s = 0; s < 400; s++) {
      const n = 8 + (s % 9), p = generate(s * 31, n), cells = new Set<string>();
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
  it('l’assembleur consomme sa recette et alimente le relais', () => {
    const f = line([['fusion', 9, 9, 0], ['assembler', 0, 0, 1], ['hub', 1, 0, 0]]), a = f.at(0, 0)!;
    for (let i = 0; i < 3; i++) { expect(f.accept(a, 'gear', 3)).toBe(true); expect(f.accept(a, 'ingot', 3)).toBe(true); } expect(f.accept(a, 'gear', 3)).toBe(false); expect(f.accept(a, 'scrap', 3)).toBe(false);
    run(f, 20); expect(f.at(1, 0)!.buf.servo).toBe(3); expect(a.buf).toEqual({ gear: 0, ingot: 0 });
  });
  it('la fonderie suit la recette choisie et rend le reste', () => {
    const f = line([['generator', 5, 5, 0], ['smelter', 0, 0, 1]]), m = f.at(0, 0)!; m.buf = { scrap: 4, plastic: 3, gear: 5 };
    expect(f.choose(m, 'gear')).toEqual({ scrap: 4, plastic: 3 }); expect(m.buf).toEqual({ gear: 5 }); expect(f.accept(m, 'scrap', 3)).toBe(false); expect(f.needs(m)).toEqual({ gear: 10 });
    run(f, 40); expect(m.out).toEqual(['circuit', 'circuit', 'circuit', 'circuit', 'circuit']);
    expect(f.choose(m, null)).toEqual({}); expect(f.accept(m, 'scrap', 3)).toBe(true); expect(Object.keys(f.needs(m)).sort()).toEqual(['gear', 'plastic', 'scrap']);
  });
  it('l’assembleur rend les matières quand on change de recette', () => {
    const f = line([['assembler', 0, 0, 1]]), m = f.at(0, 0)!; m.buf = { gear: 2, ingot: 3 };
    expect(f.choose(m, 'coil')).toEqual({ gear: 2 }); expect(m.filter).toBe('coil'); expect(m.buf).toEqual({ ingot: 3 });
    for (const t of ['smelter', 'assembler'] as const) for (const r of makings(t)) { expect(hasIcon(ITEMS[r.out].icon ?? ITEMS[r.out].model)).toBe(true); expect(r.time).toBeGreaterThan(0); }
  });
  it('foreuse et ferme produisent', () => { const f = line([['fusion', 9, 9, 0], ['drill', 0, 0, 1], ['storage', 1, 0, 0], ['farm', 0, 3, 1], ['storage', 1, 3, 0]]); run(f, 60); expect(f.at(1, 0)!.buf.titanium).toBe(6); expect(f.at(1, 3)!.buf.fish).toBe(2); });
  it('le trieur sépare', () => {
    const f = line([['generator', 9, 9, 0], ['sorter', 0, 0, 1], ['storage', 1, 0, 0], ['storage', 0, 1, 0]]);
    for (const it of ['scrap', 'plastic', 'scrap'] as const) { expect(f.accept(f.at(0, 0), it, 3)).toBe(true); run(f, 2); }
    expect(f.at(1, 0)!.buf.scrap).toBe(2); expect(f.at(0, 1)!.buf.plastic).toBe(1);
  });
});

describe('énergie', () => {
  const run = (f: Factory, s: number) => { for (let i = 0; i < s * 30; i++) f.tick(1 / 30); };
  it('le surplus se stocke, puis comble le manque, puis les machines ralentissent', () => {
    const f = new Factory(() => 0.1); f.env = { sun: 1, wind: 0, extra: 0 };
    for (let i = 0; i < 4; i++) f.place('solar', i, 0, 0);
    f.place('accu', 0, 1, 0); f.place('assembler', 1, 1, 0); // 20 kW produits, 3 consommés
    run(f, 10); expect(f.stored).toBeCloseTo(170, 0); expect(f.net).toBeCloseTo(17, 3); expect(f.ratio).toBe(1);
    run(f, 60); expect(f.stored).toBe(600);
    f.env.sun = 0; run(f, 100); expect(f.stored).toBeCloseTo(300, 0); expect(f.ratio).toBeCloseTo(1, 5);
    run(f, 101); expect(f.stored).toBe(0); expect(f.ratio).toBe(0);
    f.env.extra = 1.5; run(f, 1); expect(f.ratio).toBeCloseTo(0.5, 5);
  });
  it('couper un type de machine le retire du bilan et l’arrête', () => {
    const f = new Factory(() => 0.1); f.place('generator', 0, 0, 0); f.place('collector', 1, 0, 1); f.place('storage', 2, 0, 0); f.off.add('collector');
    run(f, 60); expect(f.demand).toBe(0); expect(f.at(2, 0)!.buf).toEqual({}); f.off.clear(); run(f, 60); expect(Object.keys(f.at(2, 0)!.buf).length).toBeGreaterThan(0);
  });
  it('le biogénérateur brûle son combustible puis s’éteint', () => {
    const f = new Factory(() => 0.1), m = f.place('bio', 0, 0, 0)!; expect(f.accept(m, 'fish', 0)).toBe(true); expect(f.accept(m, 'scrap', 0)).toBe(false);
    run(f, 39); expect(f.supply).toBe(10); run(f, 3); expect(f.supply).toBe(0); expect(m.buf.fish).toBe(0);
  });
  it('le phare ne prend que le surplus, après les accumulateurs, et plafonne', () => {
    const f = new Factory(() => 0.1); f.env.extra = 400; const b = f.place('beacon', 0, 0, 0)!; f.place('accu', 1, 0, 0);
    run(f, 1); expect(b.t).toBe(0); run(f, 10); expect(b.t).toBeGreaterThan(1200); expect(b.t).toBeLessThanOrEqual(1500);
    b.t = BEACON - 1; run(f, 1); expect(b.t).toBe(BEACON);
  });
  it('les relais sont réparables à leur palier et loin des ruines', () => {
    for (const r of RELAYS) { for (const k of Object.keys(relayCost(r))) if (k === 'supercell') expect(r.tier).toBeGreaterThanOrEqual(6); expect(Math.hypot(r.x, r.z)).toBeGreaterThan(40); }
  });
});

describe('progression', () => {
  const made = (id: ItemId) => Math.min(...RECIPES.filter((r) => r.gives?.[id]).map((r) => r.tier), ['servo', 'battery', 'alloy', 'coil', 'supercell', 'shell', 'torp'].includes(id) ? 99 : id === 'volt' ? 4 : 1);
  it('aucun palier ni recette ne réclame un composant encore verrouillé', () => {
    TIERS.forEach((t, i) => { for (const k of Object.keys(t.cost)) expect(made(k as ItemId), `palier ${i + 1} : ${k}`).toBeLessThanOrEqual(i); if (t.site) expect(SITES.find((s) => s.id === t.site)!.tier).toBeLessThanOrEqual(i); });
    for (const r of RECIPES) for (let l = 0; l < Math.min(r.max ?? 1, 10); l++) for (const k of Object.keys(recipeCost(r, l))) expect(made(k as ItemId), `${r.id} ${l} : ${k}`).toBeLessThanOrEqual(recipeTier(r, l));
  });
  it('chaque palier débloque quelque chose et chaque objet a son image', () => {
    for (let t = 2; t <= MAX_TIER; t++) expect(RECIPES.some((r) => Array.from({ length: r.max ?? 1 }, (_, l) => recipeTier(r, l)).includes(t)), 'palier ' + t).toBe(true);
    for (const d of Object.values(ITEMS)) expect(hasIcon(d.icon ?? d.model), d.name).toBe(true);
    for (const r of RECIPES) for (const i of r.icons ?? [r.icon]) expect(hasIcon(i), r.id).toBe(true);
  });
  it('les contrats restent réalisables à tous les paliers', () => {
    const rng = new Rng(5), st = { ...newStats(), kills: 12, caught: 4 };
    for (let i = 0; i < 700; i++) {
      const t = 1 + (i % MAX_TIER), a = makeContract(rng, t, st), b = makeContract(rng, t, st, [a]);
      expect(a.n).toBeGreaterThan(0); expect(a.reward.data).toBeGreaterThan(0); if (a.item) { expect(made(a.item)).toBeLessThanOrEqual(t); expect(b.item).not.toBe(a.item); }
      expect(contractHave(a, st, () => 0)).toBe(0); expect(contractHave(a, { ...st, kills: 99, caught: 99, cleared: 9 }, () => 999, 1e4)).toBe(a.n);
      if (a.kind === 'energy') expect(a.reward.coil === undefined || t >= 4).toBe(true);
    }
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

describe('résolution automatique', () => {
  /** Carte graphique simulée : la durée d'une image croît avec le nombre de pixels. */
  const play = (a: AutoRes, seconds: number, ms: (scale: number) => number) => { let max = 0; for (let t = 0; t < seconds; ) { const dt = Math.max(1000 / 60, ms(a.scale)) / 1000; const s = a.frame(dt); if (s !== null) max++; t += dt; } return max; };
  it('ne touche à rien quand tout va bien, même avec un à-coup', () => { const a = new AutoRes(); expect(play(a, 30, () => 10)).toBe(0); a.frame(0.1); play(a, 5, () => 10); expect(a.scale).toBe(1); });
  it('trouve une échelle fluide sans osciller', () => { const a = new AutoRes(); play(a, 20, (s) => 30 * s * s); expect(a.scale).toBeLessThan(0.86); expect(30 * a.scale ** 2).toBeLessThan(21); expect(play(a, 60, (s) => 30 * s * s)).toBeLessThan(5); });
  it('remonte quand la scène s’allège', () => { const a = new AutoRes(); play(a, 20, (s) => 40 * s * s); play(a, 200, () => 8); expect(a.scale).toBeCloseTo(1, 1); });
  it('rend la netteté si la résolution n’y change rien', () => { const a = new AutoRes(); play(a, 12, () => 33); expect(a.scale).toBe(1); });
  it('signale une machine dépassée', () => { const a = new AutoRes(); play(a, 20, (s) => 120 * s * s); expect(a.struggling).toBe(true); });
});
