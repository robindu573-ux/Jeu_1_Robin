// Parcours de jeu automatisé dans Chromium : node tests/e2e.mjs [scénario...]
// Pilote les vraies entrées (touches, souris) et avance la simulation à pas fixe, sans rendu.
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
const saves = (process.env.DEEPDRIFT_SAVES = mkdtempSync(tmpdir() + '/deepdrift-')); // jamais la vraie sauvegarde du joueur
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }

const helpers = () => {
  const g = window.game, I = g.input, V = g.player.pos.constructor;
  Object.assign(window, {
    g, V, start() { g.paused = false; g.menuCam = false; I.enabled = I.fallback = true; g.ui.menu(null); g.fade = g.fadeTo = 0; g.sky.setStorm(0); },
    step(s, f) { const n = Math.round(s * 30); for (let i = 0; i < n; i++) { if (f && f(i) === true) return true; g.update(1 / 30); } return false; },
    keys(...k) { I.keys = new Set(k); }, tap(k) { I.pressed.add(k); g.update(1 / 30); }, click() { I.clicked |= 1; I.buttons |= 1; g.update(1 / 30); I.buttons = 0; },
    aim(p) { const e = g.player.eye, d = p.clone().sub(e); g.player.yaw = Math.atan2(-d.x, -d.z); g.player.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); return d.length(); },
    ok(c, m) { if (!c) throw new Error('ÉCHEC : ' + m); },
    // robot : traverse le donjon par les portes jusqu'à la cible, combat ce qu'il voit
    bot(goal, max = 90, near = 2.2) {
      const p = g.player, d = g.dungeon; let last = 1e9, stuck = 0, lp = null, dodge = 0;
      const done = step(max, () => {
        const wet = d.style.flooded, room = d.roomAt(p.pos), foe = g.enemies.filter((e) => e.alive && g.phys.clear(p.eye, e.pos)).sort((a, b) => a.pos.distanceTo(p.eye) - b.pos.distanceTo(p.eye))[0];
        const w = g.weapons; I.buttons = 0; keys();
        if (foe && foe.pos.distanceTo(p.eye) < 14) { aim(foe.pos); if (w.reloading <= 0 && w.equip < 0.2) { I.buttons = 1; I.clicked = 1; } if (w.current === 'plasma' && !w.mag.plasma && !g.inv.count('cell')) w.select('harpoon'); I.keys = new Set(foe.pos.distanceTo(p.eye) < 4 ? ['KeyS', 'KeyA'] : [(g.time | 0) % 3 ? 'KeyD' : 'KeyA', (g.time | 0) % 4 === 3 ? 'KeyW' : '']); if (p.hp < 45) I.pressed.add('KeyH'); return; }
        const wp = d.waypoint(p.pos, goal) ?? goal, t = wp.equals(p.pos) ? null : wp;
        // porte fermée ?
        const door = [d.nextDoor(p.pos, goal)].filter((o) => o && o.open < 0.8)[0];
        if ((!t && door) || (door && door.pos.distanceTo(p.eye) < 3.2 && !door.want && (!door.locked || d.state.key))) { const q = door.pos; aim(new V(q.x, 1.5, q.z)); if (door.pos.distanceTo(p.eye) < 3) { if (!door.want) I.pressed.add('KeyE'); } else { const mv = lp ? p.pos.distanceTo(lp) : 1; lp = p.pos.clone(); stuck = mv < 0.02 ? stuck + 1 : Math.max(0, stuck - 2); if (stuck > 130) stuck = 0; if (stuck > 12) dodge = 25; const e = dodge-- > 0; keys(e && dodge > 12 ? 'KeyS' : 'KeyW', e ? 'KeyD' : ''); if (e && wet) I.keys.add('Space'); } return; }
        const tt = t && new V(t.x, wet ? t.y + 0.6 : p.eye.y, t.z); if (!t) return; aim(tt);
        const h = Math.hypot(goal.x - p.pos.x, goal.z - p.pos.z); if (h < near && room === d.roomAt(goal)) return true;
        const k = ['KeyW']; const sp = Math.hypot(p.vel.x, p.vel.z); stuck = sp < 0.6 ? stuck + 1 : Math.max(0, stuck - 2); if (stuck > 12) { k.push((stuck >> 5) % 2 ? 'KeyA' : 'KeyD'); if (!wet) k.push('Space'); if (stuck > 90) k.shift(), stuck > 130 && (stuck = 0); }
        keys(...k); last = h;
      });
      keys(); I.buttons = 0; return done;
    },
  });
};

const scenarios = {
  async mouvement(p) { return p.evaluate(() => {
    start(); const P = g.player; P.yaw = -2.2; step(1); ok(P.grounded === g.base.set, 'posé sur la plateforme'); ok(Math.abs(P.pos.y - 1.15) < 0.08, 'hauteur du pont ' + P.pos.y);
    P.teleport(new V(6.5, 1.2, 4.5)); step(0.3); P.yaw = Math.PI; keys('KeyW'); step(1.2); step(2.5); ok(P.swimming, 'à l’eau : ' + P.pos.toArray());
    keys(); step(2); ok(!P.headUnder, 'flotte tête hors de l’eau'); keys('KeyC'); step(3); ok(P.headUnder && P.pos.y < -5 && P.o2 < P.maxO2, 'plonge'); keys('Space'); step(6); ok(!P.headUnder, 'remonte');
    P.yaw = 0; keys('KeyW'); const up = step(9, () => P.grounded === g.base.set && P.pos.y > 1); ok(up, 'se hisse sur la base ' + P.pos.toArray()); keys(); step(0.5); ok(P.grounded === g.base.set, 'stable');
    return P.pos.toArray().map((x) => +x.toFixed(2));
  }); },
  async bateau(p) { return p.evaluate(() => {
    start(); const P = g.player, b = g.boat; b.set.toWorld(new V(0.9, 0.6, 1.2), P.pos); P.teleport(P.pos.clone()); step(1); ok(P.grounded === b.set, 'debout sur le pont du bateau');
    const l0 = b.set.toLocal(P.pos, new V()); b.speed = 5; step(2); const l1 = b.set.toLocal(P.pos, new V()); ok(l0.distanceTo(l1) < 0.4, 'entraîné par le bateau ' + l0.distanceTo(l1));
    // marche jusqu'à la cabine et prend la barre
    P.teleport(b.set.toWorld(new V(0, 0.5, 1.3), new V())); step(0.3); aim(b.set.toWorld(new V(0, 1.5, -1.3), new V())); keys('KeyW'); step(0.6); keys(); aim(b.set.toWorld(new V(0, 1.5, -1.3), new V())); tap('KeyE'); ok(P.seat === 'helm', 'prend la barre');
    const s = b.pos.clone(); keys('KeyW'); step(8); const d = b.pos.distanceTo(s); ok(d > 35, 'avance ' + d); const y = b.yaw; keys('KeyW', 'KeyA'); step(3); ok(Math.abs(b.yaw - y) > 0.8, 'vire'); ok(Math.abs(b.roll) < 0.5 && Math.abs(b.pitch) < 0.5, 'stable'); keys(); tap('KeyV'); ok(g.flags.has('sonar'), 'sonar'); tap('KeyE'); ok(!P.seat, 'quitte');
    g.sky.setStorm(1); step(12); ok(Math.abs(b.roll) < 0.6 && Math.abs(b.pos.y) < 2.5, 'tient la tempête ' + b.roll);
    // collision avec la base
    b.set.pos.set(0, 0, 25); b.set.yaw = 0; b.speed = 8; P.seat = 'helm'; keys('KeyW'); step(8); ok(b.pos.z > 10.5, 'ne traverse pas la base ' + b.pos.z); return { d, z: b.pos.z };
  }); },
  async peche(p) { return p.evaluate(() => {
    start(); const P = g.player, b = g.boat, w = b.winch; P.seat = 'winch'; step(0.2); let got = 0;
    for (let k = 0; k < 6 && got < 3; k++) { click(); ok(w.state === 'lowering', 'descend'); step(2); click(); step(90, () => { if (w.state === 'idle') return true; I().buttons = w.state === 'reeling' ? (w.tension < 0.7 ? 1 : w.tension > 0.9 ? 4 : 0) : 0; if (w.state === 'bite') I().clicked = 1; }); I().buttons = 0; got = g.stats.caught; }
    function I() { return g.input; } ok(got >= 3, 'prises ' + got); return g.inv.items;
  }); },
  async base(p) { return p.evaluate(() => {
    start(); g.tier = 2; const P = g.player, B = g.base; g.inv.add('scrap', 30); g.inv.add('gear', 6); g.inv.add('plastic', 10); g.inv.add('ingot', 6); g.inv.add('circuit', 3);
    P.teleport(new V(4, 1.2, 4)); step(0.3); tap('KeyB'); ok(B.building, 'mode construction'); tap('Digit3'); ok(B.sel === 2, 'choix dans la catégorie'); aim(new V(4, 1.2, 0)); const n = B.factory.grid.size; click(); ok(B.factory.grid.size === n + 1 && B.factory.at(2, 0).type === 'smelter', 'pose une fonderie');
    tap('KeyT'); tap('KeyT'); tap('Digit1'); aim(new V(2, 1.2, 6)); // occupé par le collecteur
    const c = g.inv.count('ingot'); click(); ok(g.inv.count('ingot') === c, 'case occupée refusée'); aim(new V(7.9, 1.2, 4)); click(); ok(B.factory.at(4, 2)?.type === 'turret', 'tourelle'); tap('KeyB');
    const m = B.factory.at(2, 0); P.teleport(new V(4, 1.2, 2.4)); step(0.2); aim(new V(4, 2.2, 0)); tap('KeyG'); ok(m.buf.scrap >= 4 || m.item, 'fonderie chargée ' + JSON.stringify(m.buf)); step(12); ok(m.out.length >= 2, 'lingots produits ' + m.out); const i0 = g.inv.count('ingot'); aim(new V(4, 2.2, 0)); tap('KeyG'); ok(g.inv.count('ingot') > i0 || g.inv.count('polymer') > 0, 'récupérés');
    step(30); ok(Object.keys(B.factory.at(1, 0).buf).length, 'la chaîne de départ remplit le stockage');
    // raid nocturne : la tourelle se défend
    g.stats.built = 5; g.sky.hour = 21.5; P.invul = true; step(1); const e = g.enemies.length; ok(e >= 3, 'raid ' + e); step(45); ok(g.stats.kills >= 1, 'tourelle : ' + g.stats.kills + ' drones abattus'); return { raid: e, kills: g.stats.kills, machines: B.factory.grid.size };
  }); },
  async armes(p) { return p.evaluate(() => {
    start(); const P = g.player, W = g.weapons; P.teleport(new V(4, 1.2, 5)); P.invul = true; step(0.8);
    const foe = (k, z) => { const e = g.spawn(k, new V(4, 2.4, z), null); e.update = () => {}; e.state = 'attack'; return e; };
    let e = foe('drone', -8); aim(e.pos); g.input.buttons = 4; step(0.4); aim(e.pos); g.input.clicked = 1; g.update(1 / 30); step(0.6); ok(!e.alive, 'harpon : drone tué en un tir, pv ' + e.hp); ok(W.mag.harpoon === 0 || W.reloading > 0, 'chargeur vide'); step(3); ok(W.mag.harpoon === 1, 'rechargé'); g.input.buttons = 0;
    W.owned.add('plasma'); g.inv.add('cell', 2); tap('Digit2'); step(1); ok(W.current === 'plasma', 'change d’arme'); e = foe('drone', -6); aim(e.pos); g.input.buttons = 1; const k = step(3, () => { aim(e.pos); return !e.alive; }); g.input.buttons = 0; ok(k, 'plasma tue ' + JSON.stringify([e.hp, g.weapons.mag, g.weapons.current, g.weapons.reloading, P.pos, P.eye, e.pos, P.aim, P.seat, g.base.building])); const m = W.mag.plasma; tap('KeyR'); step(2.2); ok(m < 30 && W.mag.plasma === 30, 'recharge plasma');
    tap('Digit3'); step(1); e = foe('crawler', 3.4); aim(e.pos); g.input.buttons = 1; ok(step(4, () => { aim(e.pos); return !e.alive; }), 'couteau tue'); g.input.buttons = 0; return g.stats;
  }); },
};
for (const [id] of [['wreck'], ['bunker'], ['temple'], ['tanker'], ['station'], ['nexus'], ['volta'], ['ark']]) scenarios['donjon_' + id] = (p) => p.evaluate(async ({ id }) => {
  const S = (await import('/src/world/layout.ts')).SITES.find((q) => q.id === id), hard = S.diff > 1.5 ? 1 : 0;
  start(); const P = g.player; g.inv.add('harpoon', 60); g.inv.add('medkit', 12); g.upgrades.suit = 1 + (S.tier >= 7 ? 1 : 0); g.upgrades.o2 = 3; if (hard) Object.assign(g.upgrades, { power: 3, armor: 2, key: 1 }); g.tier = S.tier; if (id !== 'wreck') { g.weapons.owned.add('plasma'); g.inv.add('cell', 14); g.weapons.select('plasma'); }
  // entrée par le sas extérieur, avec la vraie interaction
  const it = g.interactables.find((q) => q.label?.()?.startsWith('Entrer') && Math.hypot(q.pos.x - S.x, q.pos.z - S.z) < 25);
  P.hp = P.maxHp; const c = g.phys.sets.find((s) => Math.hypot(s.pos.x - it.pos.x, s.pos.z - it.pos.z) < 25 && s.radius === 45);
  let out = null; it.use.toString(); g.enterDungeon = new Proxy(g.enterDungeon, { apply(t, th, a) { out = a[1]; return Reflect.apply(t, th, a); } });
  const dir = it.pos.clone().sub(c.pos).setY(0).normalize().multiplyScalar(S.theme === 'wreck' ? -1 : 1); P.teleport(it.pos.clone().addScaledVector(S.theme === 'wreck' ? new V(Math.sin(S.yaw + Math.PI), 0, Math.cos(S.yaw + Math.PI)) : dir, 2.6).add(new V(0, -1.6, 0))); step(0.1, () => { aim(it.pos); }); aim(it.pos); tap('KeyE'); step(1.5); ok(g.dungeon?.site.id === id, 'entre dans le donjon');
  const d = g.dungeon, plan = d.plan, R = (i) => new V(plan.rooms[i].cells[0][0] * 12, 1, plan.rooms[i].cells[0][1] * 12); const log = {}, hp0 = P.hp; P.damage = new Proxy(P.damage, { apply(t, th, a) { log.degats = (log.degats ?? 0) + a[0]; const r = Reflect.apply(t, th, a); if (P.hp < 40 && P.alive) { P.hp = P.maxHp; log.soins = (log.soins ?? 0) + 1; } return r; } });
  const chest = (i, n) => { ok(bot(R(i), 150), `atteint ${n} (salle ${i}) depuis ${d.roomAt(P.pos)} munitions ${JSON.stringify([g.weapons.mag, g.inv.items, g.weapons.current])} hp ${P.hp} o2 ${P.o2} t ${g.time.toFixed(0)} visites ${[...g.visited]} portes ${JSON.stringify(d.doors.map((o) => [o.link, +o.open.toFixed(1), o.want, o.locked, o.pos.x, o.pos.z]).filter((o) => Math.hypot(o[4] - P.pos.x, o[5] - P.pos.z) < 12))} chemin ${JSON.stringify([d.waypoint(P.pos, R(i)), plan.rooms[i].cells, P.vel])} ennemis ${JSON.stringify(g.enemies.filter((e) => e.alive && g.phys.clear(P.eye, e.pos)).map((e) => [e.kind, e.state, e.hp | 0, ...e.pos.toArray().map((x) => +x.toFixed(1))]))} pos ${P.pos.toArray().map((x) => x.toFixed(1))}`); const q = d.inter.filter((x) => x.label()?.includes('coffre')).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos))[0]; ok(bot(q.pos, 25, 2), 'approche coffre ' + n); aim(q.pos); tap('KeyE'); };
  chest(plan.key, 'clé'); ok(d.state.key, 'carte obtenue'); chest(plan.special, 'coffre spécial'); if (id === 'wreck') ok(g.weapons.owned.has('plasma'), 'plasma obtenu');
  const bc = plan.rooms[plan.boss].cells; const door = plan.rooms[plan.boss].doors[0]; g.inv.add('cell', 14); g.weapons.select('plasma');
  bot(new V(door.cx * 12, 1, door.cz * 12), 150, 2.5); const boss = d.bossEnemy; let t0 = g.time; for (let k = 0; k < 40 && boss.alive && P.alive; k++) { const c = bc[k % 4]; bot(new V(c[0] * 12 + (c[0] === bc[0][0] ? -1 : 1), 1, c[1] * 12 + (c[1] === bc[0][1] ? -1 : 1)), 14, 2.6); } ok(!boss.alive, `boss vaincu, vivant ${P.alive} pos ${P.pos.toArray().map((x) => x.toFixed(1))} ennemis ${JSON.stringify(g.enemies.filter((e) => e.alive).map((e) => [e.kind, e.state, e.hp | 0, +e.pos.distanceTo(P.pos).toFixed(1)]).sort((a, b) => a[3] - b[3]).slice(0, 5))} mun ${JSON.stringify([g.weapons.current, g.weapons.mag, g.inv.count('cell'), g.inv.count('harpoon')])} o2 ${P.o2} t ${g.time.toFixed(0)} pv ${boss.hp} engagé ${d.bossFought} salle ${d.roomAt(P.pos)}/${plan.boss}`); log.boss_s = +(g.time - t0).toFixed(1); void bc;
  ok(bot(d.corePos, 40, 2.9), 'atteint le réacteur'); aim(d.corePos); tap('KeyE'); ok(d.state.cleared, 'réacteur sécurisé'); step(1); aim(d.corePos); tap('KeyE'); step(1.5); ok(!g.dungeon && g.mode === 'ocean', 'ressort'); ok(P.alive, 'vivant'); ok(g.sites[id].cleared && g.sites[id].won, 'état conservé');
  if (id === 'wreck') { const it2 = g.interactables.find((q) => q.label?.()?.startsWith('Replonger')); it2.use(); step(1.5); ok(g.dungeon && g.sites.wreck.level === 1 && !g.sites.wreck.cleared && g.dungeon.bossEnemy.hp > 850, 'corruption : donjon relancé, plus dur'); g.exitDungeon(); ok(g.siteWon('wreck'), 'victoire conservée'); } log.kills = g.stats.kills; void hp0; return log;
}, { id });
scenarios.sauvegarde = async (p) => {
  await p.evaluate(() => { start(); step(0.5); g.inv.add('relic', 3); g.weapons.owned.add('plasma'); g.base.add('turret', 3, 2, 1); g.base.addTile(5, 0); g.sites.wreck.cleared = true; g.tier = 4; g.sites.tanker.level = 2; g.boat.set.pos.set(30, 0, 30); g.save(); });
  await p.reload(); await p.waitForFunction('window.game', null, { timeout: 60000 }); await p.evaluate(helpers);
  return p.evaluate(() => { ok(g.inv.count('relic') === 3, 'inventaire'); ok(g.weapons.owned.has('plasma'), 'armes'); ok(g.base.factory.at(3, 2)?.type === 'turret', 'machines'); ok(g.base.tiles.has('5,0'), 'dalles'); ok(g.tier === 4 && g.contracts.length === 3 && g.sites.tanker.level === 2, 'progression'); ok(g.sites.wreck.cleared && Math.abs(g.boat.pos.x - 30) < 1, 'monde'); start(); g.player.damage(999); ok(!g.player.alive, 'mort'); g.respawn(); step(0.5); ok(g.player.alive && g.player.hp > 90, 'réapparition'); return 'ok'; });
};
scenarios.ancienne_sauvegarde = async (p) => { // format d'avant les paliers
  await p.evaluate(() => { start(); step(0.5); g.save(); const k = 'deepdrift.save.v1', s = JSON.parse(localStorage[k]); for (const q of ['tier', 'con']) delete s[q]; s.up = { o2: 2, suit: 0, power: 1 }; s.mag = { harpoon: 1, plasma: 12, knife: 0 }; s.stats = { kills: 5, caught: 2, built: 9 }; s.goal = 6; s.sites = { wreck: { l: [], k: true, c: true }, bunker: { l: [], k: false, c: false }, temple: { l: [], k: false, c: false } }; g.save = () => {}; localStorage[k] = JSON.stringify(s); });
  await p.reload(); await p.waitForFunction('window.game', null, { timeout: 60000 }); await p.evaluate(helpers);
  return p.evaluate(() => { start(); step(1); ok(g.tier === 3, 'palier déduit ' + g.tier); ok(g.upgrades.o2 === 2 && g.upgrades.fins === 0 && g.weapons.mag.scatter === 6 && g.stats.cleared === 0, 'champs complétés'); ok(g.sites.wreck.won && !g.sites.nexus.won && g.contracts.length === 3, 'sites et contrats'); return g.goalText(); });
};
scenarios.progression = async (p) => {
  await p.evaluate(() => { start(); step(0.3); Object.assign(g.inv.items, { scrap: 60, plastic: 40, ingot: 60, polymer: 60, circuit: 20, fish: 9, medkit: 0 }); });
  const click = (q) => p.click(q, { timeout: 15000 }), st = (f) => p.evaluate(f);
  await st(() => tap('Tab')); await click('[data-tab=research]'); await click('[data-research]'); await click('[data-ok]'); if (await st(() => g.tier) !== 2) throw new Error('palier 2 non débloqué');
  if (await p.isEnabled('[data-research]')) throw new Error('palier 3 accessible sans l’épave');
  await click('[data-tab=craft]'); await click('[data-craft=o2]'); if (await st(() => g.upgrades.o2) !== 1) throw new Error('bouteille');
  if (await p.isVisible('[data-craft=suit]')) throw new Error('combinaison fabricable trop tôt');
  await click('[data-craft=medkit][data-n="5"]'); if (await st(() => g.inv.count('medkit')) !== 5) throw new Error('×5');
  await st(() => { g.contracts[0] = { kind: 'deliver', item: 'scrap', n: 10, from: 0, reward: { data: 2 }, who: 'Test' }; }); await click('[data-tab=jobs]'); await click('[data-claim="0"]'); 
  return st(() => { ok(g.inv.count('data') === 2 && g.stats.contracts === 1 && g.contracts.length === 3, 'contrat honoré'); g.ui.closeInventory();
    const B = g.base; g.tier = 7; Object.assign(g.inv.items, { scrap: 400, ingot: 400, gear: 99, circuit: 99, polymer: 99, titanium: 99, servo: 99, battery: 99, alloy: 99, core: 9, fish: 9 });
    ['farm', 'assembler', 'hub', 'drill', 'repair', 'railgun', 'fusion'].forEach((t, i) => { ok(B.add(t, -2 + i, -3, 2), t); }); const a = B.factory.at(-1, -3); step(0.2); const it = g.interactables.find((q) => q.label?.()?.includes('Servomoteur') && !q.label().includes('bouée')); it.alt(); ok(a.buf.gear >= 3, 'assembleur chargé'); B.setRecipe(a, 'battery'); ok(a.filter === 'battery' && !a.buf.gear, 'recette changée'); it.alt();
    const hub = B.factory.at(0, -3), n = g.inv.count('titanium'); ok(B.factory.accept(hub, 'titanium', 0), 'relais'); step(0.1); ok(g.inv.count('titanium') === n + 1, 'relais → soute'); a.hp = 40; step(20); ok(a.hp > 90, 'réparation ' + a.hp); ok(a.out.length > 0, 'batteries');
    const W = g.weapons, P = g.player; g.craft('scatter'); g.craft('torpedo'); ok(W.owned.has('scatter') && W.owned.has('torpedo'), 'armes fabriquées'); P.invul = true; P.teleport(new V(4, 1.2, 5)); step(0.6);
    const foe = (k, z) => { const e = g.spawn(k, new V(4, 2.4, z), null); e.update = () => {}; e.state = 'attack'; return e; };
    tap('Digit4'); step(1); let e = foe('warden', 0); const h0 = e.hp; aim(e.pos); click(); step(0.4); ok(e.hp < h0 - 40, 'dispersion ' + (h0 - e.hp)); e.dispose(); g.enemies = [];
    tap('Digit5'); step(1); e = foe('drone', -1.5); const e2 = foe('drone', -2.8); aim(e.pos); click(); step(1.2); ok(!e.alive && !e2.alive, 'torpille de zone ' + e.hp + ' ' + e2.hp); return { palier: g.tier, contrats: g.stats.contracts };
  });
};
scenarios.menu_principal = async (p) => {
  const st = (f) => p.evaluate(f), load = async () => { await p.reload(); await p.waitForFunction('window.game', null, { timeout: 60000 }); await p.evaluate(helpers); };
  // vrais clics : jouer, pause, sauvegarder et quitter, continuer
  await st(() => { start(); g.paused = false; step(0.5); g.inv.add('volt', 3); g.player.teleport(new V(3, 1.2, 5), 1); g.player.hp = 70; step(0.5); g.pause?.(); if (!g.paused) { g.paused = true; g.ui.menu('pause'); } });
  await p.click('[data-save]', { timeout: 15000 }); if (!(await p.textContent('[data-note]')).includes('sauvegardée')) throw new Error('message de sauvegarde');
  await p.click('[data-quit]', { timeout: 15000 }); if (!(await p.textContent('.menu h1, h1')).toLowerCase().includes('deep')) throw new Error('écran titre absent');
  await st(() => ok(g.paused && g.menuCam && g.hasSave, 'au menu'));
  await p.click('[data-go]', { timeout: 15000 }); await st(() => { ok(!g.paused && g.inv.count('volt') === 3, 'reprise sans recharger'); ok(Math.hypot(g.player.pos.x - 3, g.player.pos.z - 5) < 1, 'même endroit'); });
  await load(); await st(() => { ok(g.inv.count('volt') === 3 && Math.hypot(g.player.pos.x - 3, g.player.pos.z - 5) < 1 && Math.round(g.player.hp) >= 69, 'position et santé rechargées ' + g.player.pos.toArray() + ' ' + g.player.hp); });
  // depuis un donjon : on reprend devant le sas ; à la barre : sur le bateau
  await st(() => { start(); step(0.2); g.upgrades.suit = 1; const it = g.interactables.find((q) => q.label?.()?.startsWith('Entrer')); g.player.teleport(it.pos.clone()); it.use(); step(1.5); ok(g.dungeon, 'dans la ruine'); g.inv.add('relic', 2); ok(g.toMenu() && !g.dungeon && g.mode === 'ocean', 'menu depuis la ruine'); });
  await load(); await st(() => { start(); step(0.3); ok(g.inv.count('relic') === 2 && g.player.pos.y < -8, 'devant le sas ' + g.player.pos.y); g.player.seat = 'helm'; step(0.2); g.toMenu(); ok(!g.player.seat, 'barre lâchée'); });
  await load(); return st(() => { start(); step(0.6); ok(g.player.grounded === g.boat.set, 'sur le bateau'); return 'ok'; });
};
scenarios.energie = async (p) => p.evaluate(() => {
  start(); const B = g.base, F = B.factory, P = g.player; g.tier = 9; g.sky.hour = 12; P.invul = true; step(0.2);
  const all = { scrap: 999, ingot: 999, gear: 99, circuit: 99, polymer: 99, plastic: 99, titanium: 99, servo: 99, battery: 99, alloy: 300, coil: 99, supercell: 99, volt: 60, core: 30, fish: 9, relic: 20, crystal: 20 }; Object.assign(g.inv.items, all);
  for (let x = -2; x < 6; x++) for (const z of [-3, -4, -5]) if (!B.tiles.has(x + ',' + z)) B.addTile(x, z);
  const kinds = ['solar', 'wind', 'accu', 'bio', 'charger', 'rod', 'thermo', 'tesla', 'shield', 'singularity', 'lamp', 'beacon']; const M = {}; kinds.forEach((t, i) => { M[t] = B.add(t, -2 + (i % 6), -3 - Math.floor(i / 6) * 2, 2); ok(M[t], 'pose ' + t); });
  step(8); ok(F.stored > 300, 'réserve ' + F.stored); ok(F.supply > 140, 'production ' + F.supply); ok(M.beacon.t > 0 || F.stored < F.capacity, 'phare');
  // interactions
  const near = (s) => g.interactables.find((q) => q.label?.()?.includes(s)); near('biogénérateur').use(); step(0.1); ok(M.bio.t > 0, 'bio allumé'); const c0 = g.inv.count('cell'); near('cellule plasma').use(); ok(g.inv.count('cell') === c0 + 1, 'cellule');
  P.energy = 10; P.teleport(new V(M.charger.x * 2, 1.2, M.charger.z * 2 + 2)); step(1.5); ok(P.energy > 60, 'recharge ' + P.energy);
  // foudre, dôme, tesla
  F.stored = 100; ok(B.strike() === 'rod' && F.stored === 350, 'paratonnerre ' + F.stored); for (let i = 0; i < 30; i++) B.strike(); ok(M.rod.buf.volt > 4, 'éclats'); near('Récupérer').use(); ok(g.inv.count('volt') > 64, 'éclats récoltés');
  F.stored = F.capacity; const v = B.machineTargets(), hp = M.solar.hp; v.find((t) => t.pos.distanceTo(new V(M.solar.x * 2, 1.5, M.solar.z * 2)) < 1.5).hurt(20, 'bolt', new V(0, 2, 0), new V(0, 0, 1)); ok(M.solar.hp === hp && F.stored < F.capacity, 'dôme');
  const e = g.spawn('drone', new V(M.tesla.x * 2, 6, M.tesla.z * 2 - 6), null); e.update = () => {}; step(6); ok(!e.alive, 'tour Tesla ' + e.hp);
  // interrupteur, relais
  F.off.add('singularity'); step(0.1); ok(F.supply < 90, 'coupé'); F.off.clear(); const r = near('bouée-relais'); r.use(); ok(g.relays.done.size === 1 && g.relays.power === 4, 'relais'); step(0.2); ok(F.env.extra === 4, 'courant du relais'); for (const q of g.enemies) q.dispose(); g.enemies = [];
  // projecteur d'arcs
  g.craft('arc'); ok(g.weapons.owned.has('arc'), 'arme fabriquée'); P.teleport(new V(4, 1.2, 5)); step(0.6); tap('Digit6'); step(1); ok(g.weapons.current === 'arc', 'en main'); P.energy = 100;
  const foe = (k, x, z) => { const q = g.spawn(k, new V(x, 2.6, z), null); q.update = () => {}; q.state = 'attack'; return q; }, a = foe('drone', 4, 0), b = foe('drone', 7, -1), b0 = b.hp; aim(a.pos); g.input.buttons = 1; step(2, () => { aim(a.pos); return !a.alive; }); g.input.buttons = 0; ok(!a.alive && b.hp < b0 && P.energy < 95, 'arcs en chaîne ' + [a.hp, b.hp, P.energy]); step(4); b.dispose(); g.enemies = [];
  // améliorations
  for (const u of ['cap', 'dyn', 'shield', 'dash', 'sonar']) { Object.assign(g.inv.items, all); g.craft(u); ok(g.upgrades[u] === 1, u); } ok(P.maxEnergy === 125, 'énergie max'); P.invul = false; P.hp = 100; P.energy = 100; P.damage(20, new V(0, 1, 0)); ok(P.hp > 80 && P.energy < 100, 'bouclier ' + P.hp); P.damage(0); P.invul = true;
  const eel = g.spawn('eel', new V(16, -8, 14), null); P.teleport(new V(16, -8, 20)); P.energy = 125; eel.provoke(); P.invul = false; P.hp = P.maxHp; step(14, () => P.energy < 100); ok(P.energy < 100, 'l’anguille vide l’énergie'); P.invul = true; P.hp = 100; eel.dispose(); g.enemies = [];
  // contrat, phare
  F.stored = 1e9; step(0.05); g.contracts[0] = { kind: 'energy', n: 400, from: 0, reward: { data: 2 }, who: 'Test' }; const s0 = F.stored; g.claim(0); ok(F.stored <= s0 - 399 && g.stats.contracts === 1, 'contrat d’énergie');
  P.teleport(new V(4, 1.2, 5)); F.env.extra = 0; for (const q of [49990, 99990, 149999]) { M.beacon.t = q; g.enemies = []; F.stored = 1e9; step(1.5); if (q < 1e5) ok(g.enemies.length >= 8, 'raid du phare ' + g.enemies.length); for (const o of g.enemies) o.dispose(); g.enemies = []; } ok(g.flags.has('beacon'), 'phare allumé');
  g.save(); return { kw: +F.supply.toFixed(1), kj: Math.round(F.stored) };
});
scenarios.recettes = async (p) => p.evaluate(() => {
  start(); g.tier = 4; const P = g.player, B = g.base, q = (s) => document.querySelector('.mach ' + s), n = (k) => g.inv.count(k);
  B.add('fusion', 2, -3, 0); const m = B.add('smelter', 2, 0, 0), a = B.add('assembler', 3, -2, 0), z = B.add('sorter', -1, 1, 0), m2 = B.add('smelter', 3, 0, 0); for (const k of ['scrap', 'plastic', 'gear', 'ingot', 'titanium']) g.inv.add(k, 40);
  P.teleport(new V(4, 1.2, 2.4)); step(0.3); aim(new V(4, 2.2, 0)); tap('KeyE'); ok(g.ui.blocking && q('.makes'), 'E ouvre le panneau'); ok(q('[data-make=""].on'), 'réglée sur tout fondre');
  q('[data-load]').click(); ok(m.buf.scrap === 20 && m.buf.gear === 10, 'chargée à la main ' + JSON.stringify(m.buf)); const s0 = n('scrap');
  q('[data-make="gear"]').click(); ok(m.pick === 'gear' && !m.buf.scrap && n('scrap') === s0 + 20, 'recette circuits, ferraille rendue'); ok(q('[data-make="gear"].on'), 'choix visible');
  step(16); ok(m.out.length >= 1 && m.out.every((k) => k === 'circuit'), 'produit des circuits ' + m.out); g.ui.update(0.03, null); const c0 = n('circuit'), k = m.out.length; q('[data-take]').click(); ok(n('circuit') === c0 + k && !m.out.length, 'récupérés');
  q('[data-all]').click(); ok(m2.pick === 'gear', 'réglage copié'); q('[data-close]').click(); ok(!g.ui.blocking, 'fermé'); step(0.2); ok(B.views.get(m.id).holo, 'image au-dessus de la machine');
  g.ui.openMachine(a); q('[data-make="alloy"]').click(); q('[data-load]').click(); ok(a.filter === 'alloy' && a.buf.titanium === 20, 'assembleur'); ok(q('[data-make="supercell"]').disabled, 'recette verrouillée'); step(10); ok(a.out.includes('alloy'), 'alliage');
  g.ui.openMachine(z); q('[data-make="titanium"]').click(); ok(z.filter === 'titanium', 'trieur'); B.remove(z); step(0.1); ok(!g.ui.blocking, 'machine disparue : panneau fermé');
  g.save(); const M = JSON.parse(localStorage.getItem('deepdrift.save.v1') ?? 'null'); const sv = (M ?? {}).mach?.find((x) => x.x === 2 && x.z === 0); if (M) ok(sv.r === 'gear', 'recette sauvegardée'); return !!M;
});
scenarios.atelier = async (p) => p.evaluate(() => {
  start(); g.tier = 9; const P = g.player, W = g.weapons, I = g.input; P.teleport(new V(4, 1.2, 5)); P.invul = true; step(0.8); for (const w of ['plasma', 'scatter', 'torpedo', 'arc']) W.owned.add(w);
  const foe = (x, z, hp = 400, y = 3) => { const e = g.spawn('drone', new V(x, y, z), null); e.update = () => {}; e.state = 'attack'; e.hp = hp; return e; }, clear = () => { for (const e of g.enemies) e.dispose(); g.enemies = []; };
  const mats = ['ingot', 'gear', 'circuit', 'polymer', 'crystal', 'titanium', 'servo', 'coil', 'battery', 'alloy']; for (const k of mats) g.inv.add(k, 500); for (const k of ['harpoon', 'cell', 'shell', 'torp']) g.inv.add(k, 50);
  const up = (w, n) => { while (g.upgrades[w] < n) { const b = g.upgrades[w]; g.craft('mod_' + w); ok(g.upgrades[w] === b + 1, 'atelier ' + w); } }, shoot = (e) => { aim(e.pos); I.buttons = 4; step(0.4); aim(e.pos); I.clicked = 1; I.buttons = 5; g.update(1 / 30); I.buttons = 0; };
  up('harpoon', 2); W.select('harpoon'); step(1); let a = foe(4, -6), b = foe(4, -10); b.pos.copy(P.eye.clone().add(a.pos.clone().sub(P.eye).multiplyScalar(1.35))); shoot(a); step(0.7); ok(a.hp < 400 && b.hp < 400, 'harpon perforant ' + [a.hp, b.hp]); clear();
  up('harpoon', 3); step(2.2); a = foe(4, -6); b = foe(5.8, -6); shoot(a); step(0.7); ok(b.hp < 400, 'pointe explosive'); clear();
  up('plasma', 3); W.select('plasma'); step(1); tap('KeyR'); step(2.5); ok(W.mag.plasma === 45, 'chargeur 45 : ' + W.mag.plasma);
  up('scatter', 3); W.select('scatter'); step(1); a = foe(4, -1, 2000); shoot(a); step(0.3); const h = a.hp; ok(h < 2000, 'plombs'); step(2); ok(a.hp < h - 5, 'brûlure ' + [h, a.hp]); ok(W.pumpT === 1 && W.racked, 'pompe'); clear();
  up('torpedo', 3); W.select('torpedo'); step(1); a = foe(9, -14, 2000); aim(new V(6, 3, -14)); I.clicked = 1; g.update(1 / 30); step(2); ok(a.hp < 1900, 'autoguidage ' + a.hp); clear();
  up('arc', 3); W.select('arc'); step(1); const l = [0, 1, 2, 3, 4].map((i) => foe(4 + i * 1.6, -5)); P.energy = 100; I.buttons = 1; step(0.6, () => { aim(l[0].pos); }); I.buttons = 0; ok(l.every((e) => e.hp < 400), 'cinq cibles ' + l.map((e) => e.hp | 0)); return W.def.dmg;
});
scenarios.cinematique = async (p) => {
  const on = (q) => p.waitForFunction(q, null, { timeout: 25000 }), film = p.url().replace('?test', '?test&film'), go = async () => { await p.goto(film); await p.waitForFunction('window.game', null, { timeout: 60000 }); };
  await go(); await on(() => { const v = document.querySelector('.film'); return v.classList.contains('on') && v.currentTime > 0.3 && document.querySelector('.menu').classList.contains('away') && document.querySelector('.skip').classList.contains('on'); });
  await p.keyboard.press('Space'); await on(() => !document.querySelector('.menu').classList.contains('away') && window.game.paused); // une touche passe, sans lancer la partie
  await go(); await on(() => document.querySelector('.film').currentTime > 0.2); await p.click('.skip'); await on(() => !document.querySelector('.menu').classList.contains('away'));
  await go(); await on(() => document.querySelector('.film').currentTime > 0.2); await p.evaluate(() => { const v = document.querySelector('.film'); v.currentTime = v.duration - 0.3; }); // la fin mène au menu, et la vidéo tourne derrière
  await on(() => { const v = document.querySelector('.film'); return !document.querySelector('.menu').classList.contains('away') && v.loop && !v.paused; });
  await p.click('[data-go]', { timeout: 15000 }); await on(() => { const v = document.querySelector('.film'); return v.paused && !v.classList.contains('on') && !window.game.paused; });
  return p.evaluate(() => +document.querySelector('.film').duration.toFixed(1));
};
scenarios.transfert = async (p) => {
  const ready = async () => { await p.waitForFunction('window.game', null, { timeout: 60000 }); await p.evaluate(helpers); }, st = (f, a) => p.evaluate(f, a);
  await st(() => { start(); step(0.3); g.inv.items.relic = 7; g.tier = 5; g.toMenu(); });
  const code = await st(async () => (await import('/src/core/saves.ts')).exportCode()); if (!code.startsWith('DEEPDRIFT1.')) throw new Error('code ' + code.slice(0, 40));
  await st(() => { g.inv.items.relic = 1; g.tier = 2; g.toMenu(); });
  await p.click('[data-move]'); await p.fill('#code', 'DEEPDRIFT1.abcd'); await p.click('[data-paste]'); await p.click('[data-paste]'); await p.waitForFunction(() => document.querySelector('.move .note').textContent.includes('pas une partie valide'));
  await p.fill('#code', code.replace(/(.{60})/g, '$1\n')); await p.click('[data-paste]'); await Promise.all([p.waitForNavigation(), p.click('[data-paste]')]); await ready();
  return st((n) => { ok(g.inv.count('relic') === 7 && g.tier === 5, 'partie transférée'); ok(JSON.parse(localStorage['deepdrift.save.v1.avant']).tier === 2, 'ancienne partie gardée'); return n; }, code.length + ' caractères');
};
scenarios.fichier = async (p) => { // version ordinateur : la partie suit dans un autre navigateur grâce au fichier
  const url = p.url().replace('?test', '?test&disque'), open = async (q) => { await q.goto(url); await q.waitForFunction('window.game', null, { timeout: 60000 }); await q.evaluate(helpers); }, file = saves + '/deepdrift.json', wait = async (f) => { for (let i = 0; i < 50; i++) { if (existsSync(file) && f(JSON.parse(readFileSync(file, 'utf8')))) return; await p.waitForTimeout(100); } throw new Error('fichier non écrit'); };
  await open(p); await p.evaluate(() => { start(); step(0.3); g.inv.items.relic = 9; ok(g.save(), 'enregistre'); }); await wait((s) => s.inv.relic === 9);
  const ctx = await p.context().browser().newContext({ viewport: { width: 640, height: 360 } }), q = await ctx.newPage(); await open(q); await q.evaluate(() => { ok(g.hasSave && g.inv.count('relic') === 9, 'reprise depuis le fichier'); });
  await Promise.all([q.waitForNavigation(), q.evaluate(() => { g.newGame(); })]); await q.waitForFunction('window.game'); await wait((s) => s.neuf); await ctx.close();
  // le premier navigateur a une partie plus ancienne que la remise à zéro : elle ne revient pas
  await p.evaluate(() => { g.save = () => true; }); await open(p); const r = (await fetch(new URL('/__sauvegarde/', url))).status; if (r !== 403) throw new Error('accès sans en-tête : ' + r); if (!existsSync(saves + '/deepdrift.partie-precedente.json')) throw new Error('copie de la partie précédente');
  return p.evaluate(() => { ok(!g.hasSave, 'nouvelle partie respectée'); return 'ok'; });
};
scenarios.rendu = async (p) => { await p.evaluate(() => { start(); step(0.5); g.render(0.016); g.player.teleport(new V(16, -8, 14)); step(0.3); g.render(0.016); }); return 'ok'; };

scenarios.fluidite = async (p) => { // budgets d'affichage et aucun shader compilé en pleine partie
  await p.goto(p.url().replace('?test', '?test&warm')); await p.waitForFunction('window.game', null, { timeout: 60000 }); await p.evaluate(helpers);
  return p.evaluate(async () => {
    start(); const R = g.renderer, I2 = R.info, P = g.player, B = g.base; P.invul = true; g.tier = 9; g.sky.hour = 10; I2.autoReset = false; const out = {};
    const known = new Set(I2.programs.map((q) => q.cacheKey)), draw = (n, max) => { step(0.2); g.render(0.016); I2.reset(); g.castAt.set(1e3, 0, 0); g.render(0.016); out[n] = I2.render.calls; ok(I2.render.calls < max, `${n} : ${I2.render.calls} dessins`); const late = I2.programs.filter((q) => !known.has(q.cacheKey)).length; ok(!late, `${n} : ${late} shaders compilés en jeu`); };
    for (let x = -5; x < 9; x++) for (let z = -9; z < 4; z++) if (!B.tiles.has(x + ',' + z)) B.addTile(x, z);
    const T = ['smelter', 'assembler', 'storage', 'conveyor', 'sorter', 'accu', 'bio', 'charger', 'hub', 'collector', 'drill', 'farm', 'repair', 'lamp', 'railgun', 'turret', 'tesla', 'fusion', 'shield', 'generator', 'solar', 'wind']; let k = 0;
    for (let z = -9; z < 3; z++) for (let x = -1; x < 9; x++) if ((x + z) % 2 === 0) B.add(T[k++ % T.length], x, z, 2);
    P.teleport(new V(-6, 1.2, 5), -0.9); draw('base', 460); for (const e of ['drone', 'crawler', 'warden', 'voltdrone']) g.spawn(e, new V(-2, 4, 2), null); g.sky.hour = 23; draw('nuit', 620);
    g.sky.hour = 10; P.yaw = -0.9; P.pitch = -0.4; tap('KeyB'); ok(B.building, 'mode construction'); step(0.2); draw('chantier', 560); tap('KeyB'); g.weapons.owned.add('plasma'); g.weapons.select('plasma'); g.inv.add('cell', 50); step(0.8); g.input.buttons = 1; step(0.3); g.input.buttons = 0; g.fx.explosion(new V(0, 3, 0), false); draw('tir', 560);
    P.teleport(new V(30, -9, 20), 0.8); draw('eau', 560);
    const { SITES } = await import('/src/world/layout.ts'); g.loadDungeon(SITES.find((s) => s.id === 'bunker'), new V(0, 1, 0)); step(0.3); draw('ruine', 260);
    // les salles closes sont masquées, puis apparaissent quand la porte s'ouvre
    const d = g.dungeon, n = d.seen.size, floor = () => d.decor.reduce((s, q) => s + q.ims[0].count, 0), f = floor(); ok(n === 1, 'une seule salle : ' + n); d.doors.find((q) => q.ends.includes(d.roomAt(P.pos))).want = true; step(0.2); ok(d.seen.size > 1 && floor() > f, 'porte ouverte, salle suivante dessinée'); draw('porte', 300);
    g.exitDungeon(); for (const q of [0, 1, 2]) { g.setQuality(q); step(0.1); g.render(0.016); } ok(R.getContext().getError() === 0, 'erreur WebGL'); return out;
  });
};

const want = process.argv.slice(2), names = want.length ? want : Object.keys(scenarios);
const srv = await createServer({ server: { port: 0 }, logLevel: 'error' }); await srv.listen();
const url = `http://localhost:${srv.httpServer.address().port}/?test`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = 0; const queue = [...names];
await Promise.all([0, 1, 2, 3].map(async () => {
  for (let n; (n = queue.shift());) {
    const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } }), p = await ctx.newPage(), errs = [];
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    const t = Date.now();
    try {
      await p.goto(url); await p.waitForFunction('window.game', null, { timeout: 60000 }); await p.evaluate(helpers);
      const r = await scenarios[n](p); if (errs.length) throw new Error('erreurs console : ' + errs.slice(0, 3).join(' | '));
      console.log(`✓ ${n} (${((Date.now() - t) / 1000).toFixed(1)} s)`, JSON.stringify(r));
    } catch (e) { fail++; console.log(`✗ ${n}`, e.message.split('\n').slice(0, 14).join('\n   ')); }
    await ctx.close();
  }
}));
await browser.close(); await srv.close();
process.exit(fail ? 1 : 0);
