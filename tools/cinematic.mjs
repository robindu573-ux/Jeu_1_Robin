// Tourne la cinématique du menu dans le vrai moteur : node tools/cinematic.mjs <dossier> [--preview] [plan...]
// Chaque plan est rendu image par image, puis ffmpeg assemble public/assets/intro.webm (--join).
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }
const FPS = 24, W = 1152, H = 648;

const stage = () => {
  const g = window.game, P = g.player, V = P.pos.constructor, v = (...a) => new V(...a), mix = (a, b, t) => a.clone().lerp(b, t);
  const clear = () => { for (const e of g.enemies) e.dispose(); g.enemies = []; };
  const bigBase = () => {
    g.tier = 9; const B = g.base; for (let x = -5; x < 9; x++) for (let z = -9; z < 4; z++) if (!B.tiles.has(x + ',' + z) && (x + z) % 7 !== 6) B.addTile(x, z);
    const put = (t, x, z, d = 2) => B.add(t, x, z, d);
    [['wind', -4, -8], ['wind', 1, -8], ['wind', 7, -7], ['solar', -4, -5], ['solar', -3, -5], ['solar', -4, -4], ['solar', -3, -4], ['accu', 0, -4], ['accu', 1, -4], ['thermo', -1, -6], ['fusion', 4, -4], ['singularity', 2, -6], ['tesla', 6, -3], ['tesla', -4, -2], ['turret', 7, 0], ['turret', 7, 3], ['turret', -4, 1], ['railgun', 4, -7], ['shield', 0, -7], ['rod', 5, -8], ['beacon', 4, -1], ['assembler', 3, 1], ['drill', 6, -5], ['farm', -2, -7], ['lamp', 2, 2], ['lamp', 6, 2], ['lamp', -2, -3], ['charger', 3, -4]].forEach((a) => put(...a));
    g.base.factory.stored = 1e9; g.boat.set.pos.set(-15, 0, 4); g.boat.set.yaw = 0;
  };
  // figurant : animé, sans intelligence
  const puppet = (e) => { const real = e.update; e.update = function (dt) { if (!this.alive) return real.call(this, dt); this.t += dt; this.animate(dt); }; e.state = 'attack'; return e; };
  const dive = async (id) => {
    const S = (await import('/src/world/layout.ts')).SITES.find((q) => q.id === id); g.tier = 9; g.upgrades.suit = 2; g.upgrades.key = 1;
    const it = g.interactables.filter((q) => q.label?.()?.startsWith('Entrer')).sort((a, b) => Math.hypot(a.pos.x - S.x, a.pos.z - S.z) - Math.hypot(b.pos.x - S.x, b.pos.z - S.z))[0]; it.use(); for (let i = 0; i < 50; i++) g.update(1 / 30); return g.dungeon;
  };
  const drones = (n, c, r, kinds = ['drone', 'voltdrone', 'warden']) => { const m = g.base.machineTargets(); for (let i = 0; i < n; i++) { const a = -2.2 + i * 0.4, e = g.spawn(kinds[i % kinds.length], v(c.x + Math.cos(a) * r, 6 + (i % 3) * 2, c.z + Math.sin(a) * r), null); e.prey = m[(i * 3) % m.length]; e.provoke(); } };
  const bossRoom = (d) => { const c = d.plan.rooms[d.plan.boss].cells, m = v(0, 0, 0); for (const q of c) m.add(v(q[0] * 12, 0, q[1] * 12)); return m.multiplyScalar(1 / c.length); };
  const site = async (id) => (await import('/src/world/layout.ts')).SITES.find((q) => q.id === id);
  const SHOTS = {
    s01: { dur: 4, hour: 18.3, setup: () => { g.boat.set.pos.set(-20, 0, 34); g.boat.set.yaw = -0.9; }, tick: () => { g.boat.speed = 5; }, cam: (t) => [mix(v(-34, 2.6, 40), v(-27, 3.4, 42), t), mix(v(-12, 2.2, 22), v(-4, 2.4, 14), t), 48] },
    s02: { dur: 3.4, hour: 15, storm: 1, setup: () => { g.boat.set.pos.set(40, 0, 40); g.boat.set.yaw = 0.5; }, tick: () => { g.boat.speed = 7; }, cam: (t) => { const b = g.boat.set; return [b.toWorld(v(5.6 - t * 1.5, 0, -8.5 + t * 2.5), v()).setY(2.3), b.toWorld(v(0, 1.3, 0), v()), 52]; } },
    s03: { dur: 3.6, hour: 12, cam: async (t, s) => null, setup: async (s) => { const q = await site('wreck'), a = v(q.x, q.y, q.z); s.cam = (t) => [a.clone().add(v(30 - t * 7, 13 - t * 2, 27 - t * 5)), a.clone().add(v(0, 3, 0)), 64]; } },
    s03b: { dur: 3.4, hour: 12, setup: async (s) => { const A = await import('/src/core/Assets.ts'), F = await import('/src/world/fish.ts'); s.o = v(24, -8, 22); const K = ['snapper', 'sergeant', 'mackerel', 'snapper', 'sergeant']; s.f = Array.from({ length: 26 }, (_, i) => { const m = A.model('fish'), k = K[i % 5], q = 1.1 + ((i * 37) % 10) * 0.07; m.traverse((o) => { if (o.isMesh) o.material = F.fishSkin(k); }); m.scale.set(q, q * [1.22, 1.45, 1][i % 5 % 3], q); g.scene.add(m); return { m, x: ((i * 53) % 26) / 26, y: ((i * 31) % 13) / 13, z: ((i * 17) % 26) / 26, p: i * 1.7 }; }); }, tick: (t, i, s) => s.f.forEach((f) => { f.m.position.copy(s.o).add(v(4.4 - f.x * 6.4 - t * 2.6, f.y * 2.6 - 1.2 + Math.sin(i * 0.05 + f.p) * 0.06, 3.6 - f.z * 5.5)); f.m.rotation.set(0, Math.PI / 2 + Math.sin(i * 0.55 + f.p) * 0.14, 0); }), cam: (t, s) => [s.o.clone().add(v(0.6 - t * 0.9, 0.1, 5.1)), s.o.clone().add(v(-0.4 - t * 0.5, 0.05, 0)), 58] },
    s04: { dur: 4, hour: 9.4, setup: bigBase, cam: (t) => [mix(v(18.5, 5, 5.5), v(13.5, 4.2, 9), t), v(2, 2.4, -6), 54] },
    s05: { dur: 4, hour: 22.2, setup: () => { bigBase(); drones(12, v(3, 0, -6), 17); }, tick: (t, i) => { g.base.factory.stored = 1e9; if (i % 30 === 12) { g.flashK = 1; g.base.strike(); } }, cam: (t) => [mix(v(16.5, 3.6, 8), v(13.5, 3, 9.5), t), v(3, 4.8, -6), 62] },
    s06: { dur: 3.2, fp: 1, setup: async (s) => { const d = await dive('bunker'); clear(); s.c = d.plan.rooms[0].cells[0]; const o = v(s.c[0] * 12, 0, s.c[1] * 12); P.teleport(o.clone().add(v(0, 0.2, 4)), 0); g.weapons.owned.add('arc'); g.weapons.select('arc'); for (let i = 0; i < 40; i++) g.update(1 / 30); clear(); s.e = [['voltdrone', -1.2, 2.3, -3], ['warden', 1.8, 2, -3.6], ['drone', -2.6, 2.7, -4]].map(([k, x, y, z]) => { const e = g.spawn(k, o.clone().add(v(x, y, z)), d.nav); e.hp = 210; e.yaw = Math.PI; return puppet(e); }); }, tick: (t, i, s) => { P.energy = 100; const e = s.e.find((q) => q.alive); if (e) { const d = e.pos.clone().sub(P.eye); P.yaw += (Math.atan2(-d.x, -d.z) - P.yaw) * 0.2; P.pitch += (Math.atan2(d.y, Math.hypot(d.x, d.z)) - P.pitch) * 0.2; } g.input.buttons = e && i > 8 ? 1 : 0; } },
    s07: { dur: 3.6, setup: async (s) => { const d = await dive('ark'); clear(); const r = d.plan.rooms[4].cells[0]; s.o = v(r[0] * 12, 0, r[1] * 12); s.e = g.spawn('eel', s.o.clone().add(v(-1.5, 2.4, -2.5)), null); puppet(s.e); s.e.yaw = Math.PI / 2; }, tick: (t, i, s) => { s.e.pos.copy(s.o).add(v(2.6 - t * 5, 2.3 + Math.sin(t * 5) * 0.15, -0.2 + Math.sin(t * 3) * 0.5)); s.e.vel.set(-1.4, 0, 0); }, cam: (t, s) => [s.o.clone().add(v(0.8 - t * 0.8, 2.1, 3.4 - t * 0.3)), s.o.clone().add(v(1.2 - t * 2.4, 2.1, -1.2)), 66] },
    s08: { dur: 3.8, setup: async (s) => { const d = await dive('nexus'); s.d = d; s.o = bossRoom(d); for (const e of g.enemies) if (e !== d.bossEnemy) e.dispose(); g.enemies = [d.bossEnemy]; P.teleport(s.o.clone().add(v(5, 0.5, 5)), 0.8); for (let i = 0; i < 30; i++) g.update(1 / 30); }, tick: () => { P.hp = P.maxHp; }, cam: (t, s) => { const b = s.d.bossEnemy.pos; s.b = s.b ? s.b.lerp(b, 0.12) : b.clone(); const k = s.o.clone().sub(s.b).setY(0); if (k.length() < 1) k.set(1, 0, 1); k.normalize().applyAxisAngle(v(0, 1, 0), 0.35 - t * 0.5).multiplyScalar(6.6 - t * 1.2); return [s.b.clone().add(k).setY(1.5), s.b.clone(), 64]; } },
    s09: { dur: 5, hour: 21.6, setup: () => { bigBase(); g.base.beacon.t = 150000; g.flags.add('beacon'); }, cam: (t) => [mix(v(17, 2.8, 8), v(33, 8, 22), t * t * (3 - 2 * t)), mix(v(7, 5, -3), v(6, 12, -3), t), 54] },
  };
  window.shoot = async (id) => {
    const s = SHOTS[id]; window.S = s; g.menuCam = false; g.paused = false; g.input.enabled = g.input.fallback = true; g.ui.menu(null); g.fade = g.fadeTo = 0; g.setQuality(2); document.getElementById('ui').style.display = 'none'; P.invul = true; g.raidNight = 99999; g.save = () => true;
    g.sky.setStorm(s.storm ?? 0); g.sky.storm = s.storm ?? 0; if (s.hour) g.sky.hour = s.hour; await s.setup?.(s); g.fade = g.fadeTo = 0; s.i = 0; s.n = Math.round(s.dur * 24);
    for (let i = 0; i < 20; i++) window.frame(false); s.i = 0; return s.n;
  };
  window.frame = (draw = true) => {
    const s = window.S, t = s.i / s.n; if (s.hour) g.sky.hour = s.hour;
    s.tick?.(t, s.i, s); const c = s.fp ? null : s.cam(t, s);
    if (c) { P.seat = null; P.teleport(c[0].clone().add(v(0, -1.6, 0)), 0); }
    g.update(1 / 24); g.weapons.scene.visible = !!s.fp; g.fade = 0; P.o2 = P.maxO2; P.shake = s.fp ? P.shake : 0;
    if (c) { g.cam.position.copy(c[0]); g.cam.fov = c[2]; g.cam.updateProjectionMatrix(); g.cam.lookAt(c[1]); g.cam.updateMatrixWorld(); g.pipe.fx.uHurt.value = g.pipe.fx.uLow.value = g.pipe.fx.uWet.value = 0; }
    s.i++; if (draw) { g.render(1 / 24); return document.getElementById('view').toDataURL('image/jpeg', 0.95); }
  };
};

const args = process.argv.slice(2), out = args.shift(), preview = args.includes('--preview'), ids = args.filter((a) => !a.startsWith('--'));
const all = ['s01', 's02', 's03', 's03b', 's04', 's05', 's06', 's07', 's08', 's09'], list = ids.length ? ids : all, DUR = [4, 3.4, 3.6, 3.4, 4, 4, 3.2, 3.6, 3.8, 5], X = 0.5;
if (args.includes('--join')) {
  const inp = list.flatMap((id) => ['-framerate', '' + FPS, '-i', `${out}/${id}/%04d.jpg`]); let f = list.map((_, i) => `[${i}:v]settb=1/${FPS},format=yuv420p[v${i}];`).join(''), at = 0, last = 'v0';
  for (let i = 1; i < list.length; i++) { at += DUR[all.indexOf(list[i - 1])] - X; f += `[${last}][v${i}]xfade=transition=fade:duration=${X}:offset=${at.toFixed(3)}[x${i}];`; last = 'x' + i; }
  const total = at + DUR[all.indexOf(list.at(-1))]; f += `[${last}]fade=t=in:d=0.6,fade=t=out:st=${(total - 0.7).toFixed(2)}:d=0.7[o]`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inp, '-filter_complex', f, '-map', '[o]', '-c:v', 'libvpx-vp9', '-crf', '33', '-b:v', '0', '-row-mt', '1', '-threads', '4', '-cpu-used', '3', '-pix_fmt', 'yuv420p', '-an', 'public/assets/intro.webm']); process.exit(0);
}
const srv = await createServer({ server: { port: 0, watch: null, hmr: false }, logLevel: 'error' }); await srv.listen(); const url = `http://localhost:${srv.httpServer.address().port}/?test`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const queue = [...list];
await Promise.all((preview ? [0, 1, 2] : [0]).map(async () => {
  for (let id; (id = queue.shift());) {
    const p = await browser.newPage({ viewport: { width: W, height: H } }); p.on('pageerror', (e) => console.log(id, 'PAGEERR', e.message));
    try {
      await p.goto(url); await p.waitForFunction('window.game', null, { timeout: 60000 }); await p.evaluate(stage); const n = await p.evaluate((q) => window.shoot(q), id); mkdirSync(`${out}/${id}`, { recursive: true }); const t = Date.now();
      for (let i = 0; i < n; i++) {
        const draw = !preview || i === 2 || i === Math.floor(n * 0.6), f = preview ? `${out}/${id}_${i}.jpg` : `${out}/${id}/${String(i).padStart(4, '0')}.jpg`;
        const u = await p.evaluate((d) => window.frame(d), draw); if (draw) writeFileSync(f, Buffer.from(u.split(',')[1], 'base64'));
      }
      console.log(id, n, 'images', ((Date.now() - t) / 1000).toFixed(0) + ' s');
    } catch (e) { console.log(id, 'ERREUR', e.message.slice(0, 500)); }
    await p.close();
  }
}));
await browser.close(); await srv.close();
