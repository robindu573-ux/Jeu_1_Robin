import * as THREE from 'three';
import { AudioSys } from './core/Audio';
import { kelpUniforms, model, shared } from './core/Assets';
import { box, ColliderSet, Physics } from './core/Collision';
import { Input } from './core/Input';
import { clamp, damp, lerp } from './core/util';
import { env } from './render/glsl';
import { Pipeline } from './render/Pipeline';
import { Fauna } from './world/Fauna';
import { SITES, type Site, type Theme } from './world/layout';
import { Ocean } from './world/Ocean';
import { Particles } from './world/Particles';
import { Pickups } from './world/Pickups';
import { Sky } from './world/Sky';
import { Terrain } from './world/Terrain';
import { Combat, type Target } from './player/Combat';
import { Player } from './player/Player';
import { Weapons, WEAPONS, type WeaponId } from './player/Weapons';
import { Enemy, type EnemyKind, type Nav } from './enemies/Enemy';
import { Dungeon, type Lamp, type SiteState } from './dungeon/Dungeon';
import { Boat } from './boat/Boat';
import { Base } from './base/Base';
import type { Dir, MachineType } from './base/factory';
import { Hud } from './ui/Hud';
import { Inventory, ITEMS, RECIPES, type ItemId, type Stock, type Upgrades } from './items';

export interface Interactable { pos: THREE.Vector3; r: number; label: () => string | null; use: () => void; }
type Mode = 'ocean' | 'dungeon';
const SAVE = 'deepdrift.save.v1', OPTS = 'deepdrift.opts.v1';
const store = { get(k: string) { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } }, set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } }, del(k: string) { try { localStorage.removeItem(k); } catch { /* idem */ } } };
const ABSORB: [number, number, number] = [0.15, 0.046, 0.034];
const FLIP = new THREE.Vector3();

const GOALS: { text: string; done: (g: Game) => boolean }[] = [
  { text: 'Récupérez 5 débris flottants autour de la base (sautez à l’eau, nagez dessus)', done: (g) => g.pickups.collected >= 5 },
  { text: 'Construisez une fonderie-recycleur [B] et obtenez un lingot d’acier', done: (g) => g.inv.count('ingot') > 0 || g.flags.has('ingot') },
  { text: 'Prenez la barre du bateau et lancez une impulsion sonar [V]', done: (g) => g.flags.has('sonar') },
  { text: 'Utilisez le treuil à l’arrière du bateau et remontez une prise', done: (g) => g.stats.caught > 0 },
  { text: 'Rejoignez l’épave du Kraken Noir (losange le plus proche au sonar) et plongez jusqu’au sas', done: (g) => g.dungeon?.site.id === 'wreck' || g.sites.wreck.cleared },
  { text: 'Épave : trouvez la carte d’accès, battez le gardien, sécurisez le réacteur', done: (g) => g.sites.wreck.cleared },
  { text: 'Bunker Hadal-7, 44 m de fond : fabriquez une bouteille d’oxygène et neutralisez la sentinelle', done: (g) => g.sites.bunker.cleared },
  { text: 'Fabriquez la combinaison abyssale (relique du bunker ou pêche profonde)', done: (g) => g.upgrades.suit > 0 },
  { text: 'Temple Abyssal, 68 m de fond : sécurisez le dernier réacteur', done: (g) => g.sites.temple.cleared },
];

export class Game {
  scene = new THREE.Scene(); overlay = new THREE.Scene(); world = new THREE.Group();
  cam = new THREE.PerspectiveCamera(75, 1, 0.06, 4000);
  renderer: THREE.WebGLRenderer; pipe: Pipeline;
  audio = new AudioSys(); input: Input; phys = new Physics(); fx = new Particles();
  sky: Sky; ocean = new Ocean(); terrain: Terrain; fauna: Fauna; pickups: Pickups;
  combat: Combat; player: Player; weapons: Weapons; boat: Boat; base: Base; ui: Hud;
  inv = new Inventory(); upgrades: Upgrades = { o2: 0, suit: 0, power: 0 };
  sites: Record<Theme, SiteState>; dungeon: Dungeon | null = null; visited = new Set<number>();
  enemies: Enemy[] = [];
  mode: Mode = 'ocean'; time = 0; paused = true; ping = 0; torchOn = false;
  stats = { kills: 0, caught: 0, built: 0 }; flags = new Set<string>(); goal = 0;
  quality = 2; volume = 0.7; hasSave = false;
  private interBy: Record<Mode, Interactable[]> = { ocean: [], dungeon: [] };
  private worldSets: ColliderSet[] = []; private worldGround: (x: number, z: number) => number;
  private torch = new THREE.SpotLight(0xfff0d8, 0, 42, 0.46, 0.65, 1.6);
  private pool: { l: THREE.PointLight; lamp: Lamp | null; k: number }[] = [];
  private muzzle = new THREE.PointLight(0x55ccff, 0, 12, 1.8);
  private oceanLamps: Lamp[] = []; private fade = 1; private fadeTo = 0; private onFade: (() => void) | null = null;
  private raidNight = -1; private day = 0; private saveT = 20; private beatT = 0; private strikeT = 8; private flashK = 0; private wildT = 6;
  private frames = 0; private fpsT = 0; private entryPos = new THREE.Vector3(); private back = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.NoToneMapping;
    env.uUtil.value = shared.util; env.uWaterNormal.value = shared.water;
    this.pipe = new Pipeline(this.renderer);
    this.input = new Input(canvas);
    this.sky = new Sky(this.renderer);
    this.scene.add(this.sky.dome, this.sky.sun, this.sky.sun.target, this.sky.hemi, this.world, this.torch, this.torch.target, this.muzzle);
    this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.camera.near = 0.3; this.torch.shadow.bias = -0.0006; this.torch.shadow.normalBias = 0.03;
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffffff, 0, 15, 1.7); this.pool.push({ l, lamp: null, k: 0 }); this.scene.add(l); }
    this.overlay.add(this.ocean.mesh, this.fx.points, this.fx.dust, this.fx.rain);
    this.terrain = new Terrain(); this.world.add(this.terrain.group);
    this.phys.sets.push(this.terrain.colliders); this.phys.ground = (x, z) => this.terrain.height(x, z);
    this.fauna = new Fauna(this.terrain); this.world.add(this.fauna.group);
    this.ui = new Hud(this, uiRoot);
    this.combat = new Combat(this); this.splitTargets();
    this.player = new Player(this); this.weapons = new Weapons(this);
    this.pickups = new Pickups(this);
    this.sites = { wreck: { looted: new Set(), key: false, cleared: false }, bunker: { looted: new Set(), key: false, cleared: false }, temple: { looted: new Set(), key: false, cleared: false } };
    this.base = new Base(this);
    this.boat = new Boat(this, new THREE.Vector3(11.1, 0, 1), 0);
    for (const s of SITES) this.buildSite(s);
    this.worldSets = this.phys.sets; this.worldGround = this.phys.ground;
    this.interactables.push({ pos: new THREE.Vector3(), r: 0, label: () => null, use: () => {} });
    this.oceanLamps.push({ pos: this.base.lampPos, phase: 0, kind: 'steady', color: new THREE.Color(1, 0.86, 0.66), power: 16 }, { pos: new THREE.Vector3(-6, 3.4, -2.6), phase: 2, kind: 'steady', color: new THREE.Color(1, 0.6, 0.25), power: 14 });
    this.inv.onAdd = (id, n) => { if (id === 'ingot') this.flags.add('ingot'); this.ui.toast(`+${n} ${ITEMS[id].name}`); };
    this.input.onUnlock = () => { if (!this.paused && !this.ui.blocking && this.player.alive) this.pause(); };
    const o = store.get(OPTS); if (o) { this.quality = o.q ?? 2; this.volume = o.v ?? 0.7; this.player.sens = o.s ?? 0.0021; }
    this.startStock(); this.load();
    this.player.teleport(this.base.spawnPoint, -2.2); this.player.hp = this.player.maxHp; this.player.o2 = this.player.maxO2;
    this.setQuality(this.quality); this.audio.setVolume(this.volume);
    addEventListener('resize', () => this.resize()); addEventListener('beforeunload', () => this.save());
    this.sky.update(0, this.cam.position, 0); this.sky.updateEnvironment(this.scene, 0, true);
    this.ui.menu('start');
  }
  private startStock() { for (const [k, n] of Object.entries({ harpoon: 16, scrap: 4, plastic: 2, medkit: 1 })) this.inv.add(k as ItemId, n, true); }
  /** Cibles et interactions sont propres à chaque mode (les deux mondes partagent l'origine). */
  private splitTargets() {
    const by: Record<Mode, Set<Target>> = { ocean: this.combat.targets, dungeon: new Set() };
    Object.defineProperty(this.combat, 'targets', { get: () => by[this.mode] });
    this.addToBoth = (t) => { by.ocean.add(t); by.dungeon.add(t); };
    this.clearDungeonTargets = () => { by.dungeon.clear(); by.dungeon.add(this.player.target); };
  }
  private addToBoth: (t: Target) => void = () => {}; private clearDungeonTargets = () => {};
  get interactables() { return this.interBy[this.mode]; }
  set interactables(v: Interactable[]) { this.interBy[this.mode] = v; }
  get power() { return 1 + this.upgrades.power * 0.3; }

  private buildSite(s: Site) {
    const o = new THREE.Group(); o.add(model(s.model)); o.position.set(s.x, s.y, s.z); o.rotation.y = s.yaw;
    const h = model('hatch'); h.position.set(...s.hatch); h.rotation.y = s.hatchYaw; o.add(h);
    const cs = new ColliderSet(); cs.pos.set(s.x, s.y, s.z); cs.yaw = s.yaw; cs.radius = 45; cs.sync();
    const B = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => cs.boxes.push(box(cx, cy, cz, sx, sy, sz));
    if (s.id === 'wreck') {
      for (const sx of [-1, 1]) { const w = model('w_wall'); w.position.set(sx * 3.5, -0.6, 3.5); w.rotation.y = Math.PI; o.add(w); }
      B(0, 0.4, 13.5, 8.8, 6.6, 19.6); B(-1, 6, 17, 6.5, 5, 7.5); B(4.5, 0, -17, 7.5, 7, 17);
    }
    if (s.id === 'bunker') { B(0, 2, 0, 15, 5, 15); B(0, 2, 8.4, 5.6, 5, 6); for (const x of [-3.4, 3.4]) B(x, 1.2, 13, 0.7, 3.4, 6); }
    if (s.id === 'temple') { for (let i = 0; i < 6; i++) { const w = 24 - i * 3.6; B(0, i * 1.8 - 0.4, 0, w, 2, w); } B(0, 2.8, 9.2, 7.6, 7, 8.6); for (let i = 0; i < 6; i++) for (const x of [-6, 6]) B(x, 2, 14 + i * 4, 1.5, 7, 1.5); }
    this.phys.sets.push(cs); this.world.add(o); o.updateMatrixWorld(true);
    const f = new THREE.Vector3(0, 1.6, 0.6), p = h.localToWorld(f.clone()), out = h.localToWorld(new THREE.Vector3(0, 0.8, 3.2));
    this.interactables.push({ pos: p, r: 4.2, label: () => `Entrer — ${s.name}`, use: () => this.enterDungeon(s, out) });
    this.oceanLamps.push({ pos: h.localToWorld(new THREE.Vector3(0, 3, 1.4)), phase: 0, kind: 'steady', color: new THREE.Color(0.35, 1, 0.6), power: 34 });
  }

  // ------------------------------------------------------------------ états
  private transition(fn: () => void) { if (this.onFade) return; this.fadeTo = 1; this.onFade = fn; }
  enterDungeon(s: Site, out: THREE.Vector3) {
    this.audio.play('door');
    this.transition(() => this.loadDungeon(s, out));
  }
  loadDungeon(s: Site, out: THREE.Vector3) {
    this.entryPos.copy(out); this.back.set(s.x, s.y, s.z);
    for (const e of this.enemies) e.dispose(); this.enemies = [];
    this.combat.reset(); this.mode = 'dungeon'; this.clearDungeonTargets(); this.visited.clear();
    this.world.visible = this.base.group.visible = this.sky.dome.visible = this.ocean.mesh.visible = false; this.boat.setVisible(false);
    this.dungeon = new Dungeon(this, s, this.sites[s.id]);
    this.phys.sets = [this.dungeon.cols]; this.phys.ground = () => -Infinity;
    this.player.teleport(this.dungeon.spawn, 0); this.player.o2 = this.player.maxO2;
    this.sky.sun.intensity = 0; this.sky.sun.shadow.autoUpdate = false; this.torchOn = true;
    env.uAbsorb.value.set(...this.dungeon.style.absorb); env.uScatter.value.setRGB(...this.dungeon.style.scatter);
    for (const p of this.pool) p.lamp = null;
    this.ui.toast(s.name);
  }
  leaveDungeon(surface = false) { this.audio.play('door'); this.transition(() => this.exitDungeon(surface)); }
  exitDungeon(surface = false) {
    if (!this.dungeon) return;
    for (const e of this.enemies) e.dispose(); this.enemies = [];
    this.combat.reset(); this.pickups.clearDungeon(); this.dungeon.dispose(); this.dungeon = null; this.clearDungeonTargets();
    this.mode = 'ocean'; this.phys.sets = this.worldSets; this.phys.ground = this.worldGround;
    this.world.visible = this.base.group.visible = this.sky.dome.visible = this.ocean.mesh.visible = true; this.boat.setVisible(true);
    this.sky.sun.shadow.autoUpdate = true; env.uAbsorb.value.set(...ABSORB);
    for (const p of this.pool) p.lamp = null;
    const p = this.entryPos.clone();
    if (surface) { const b = this.boat.pos; if (Math.hypot(b.x - this.back.x, b.z - this.back.z) < 90) this.boat.set.toWorld(new THREE.Vector3(0.7, 0.6, 1.2), p); else p.y = -2; }
    this.player.teleport(p, this.player.yaw); this.player.o2 = this.player.maxO2; this.save();
  }
  secure(d: Dungeon) {
    d.secured(); this.audio.play('loot'); this.audio.play('explode', 0.6); this.player.shake = 1;
    this.inv.add('core'); this.inv.add('relic'); this.ui.toast(`${d.site.name} : réacteur sécurisé`, 'good'); this.save();
    if (SITES.every((s) => this.sites[s.id].cleared) && !this.flags.has('end')) { this.flags.add('end'); setTimeout(() => { this.paused = true; this.input.release(); this.ui.menu('end'); }, 3500); }
  }
  spawn(k: EnemyKind, p: THREE.Vector3, nav: Nav | null) { const e = new Enemy(this, k, p); e.nav = nav; this.enemies.push(e); return e; }
  alertNearby(p: THREE.Vector3, r: number) { for (const e of this.enemies) if (e.alive && !e.c.boss && e.state === 'patrol' && e.pos.distanceTo(p) < r) e.state = 'search', e['last'].copy(p); }
  muzzleLight(p: THREE.Vector3, c: number) { this.muzzle.position.copy(p); this.muzzle.color.set(c); this.muzzle.intensity = 16; }
  falloff(p: THREE.Vector3) { return clamp(1.15 - p.distanceTo(this.player.eye) / 38, 0, 1); }
  surface(x: number, z: number) { return this.dungeon ? (this.dungeon.style.flooded ? 1000 : -1000) : this.ocean.height(x, z); }
  isWet(p: THREE.Vector3) { return this.dungeon ? this.dungeon.style.flooded : p.y < this.ocean.height(p.x, p.z); }

  resume() { this.audio.start(); if (!this.player.alive) this.respawn(); this.paused = false; this.ui.menu(null); void this.input.capture(); }
  pause() { this.paused = true; this.input.release(); this.save(); this.ui.menu('pause'); }
  newGame() { store.del(SAVE); this.save = () => {}; location.reload(); }
  onDeath() {
    this.input.buttons = 0; if (this.base.building) this.base.toggleBuild(false); this.boat.winch.stop();
    setTimeout(() => { this.paused = true; this.input.release(); this.ui.menu('dead'); }, 1800);
  }
  respawn() {
    if (this.dungeon) this.exitDungeon();
    const p = this.player;
    for (const k of ['scrap', 'plastic', 'gear', 'ingot', 'polymer', 'circuit', 'crystal'] as ItemId[]) this.inv.items[k] = Math.ceil(this.inv.count(k) * 0.75);
    p.alive = true; p.hp = p.maxHp; p.o2 = p.maxO2; p.energy = 100; p.hurtFx = 0;
    p.teleport(this.base.spawnPoint, -2.2);
    for (const e of this.enemies) e.dispose(); this.enemies = [];
    if (this.boat.pos.length() > 60) { this.boat.set.pos.set(11.1, 0, 1); this.boat.set.yaw = 0; this.boat.speed = 0; } this.boat.set.sync();
  }
  sleep() { this.transition(() => { const n = (24 - this.sky.hour + 7) % 24; for (let i = 0; i < Math.min(240, n * 20); i++) this.base.factory.tick(0.5); this.sky.hour = 7; this.day++; this.player.hp = this.player.maxHp; for (const e of this.enemies) e.dispose(); this.enemies = []; this.save(); }); }
  craft(id: string) {
    const r = RECIPES.find((x) => x.id === id)!;
    if (r.upgrade && this.upgrades[r.upgrade] >= (r.max ?? 1)) return;
    if (!this.inv.take(r.cost)) return;
    if (r.gives) for (const [k, n] of Object.entries(r.gives)) this.inv.add(k as ItemId, n!);
    if (r.upgrade) { this.upgrades[r.upgrade]++; this.ui.toast(`${r.name} équipée`, 'good'); if (r.upgrade === 'suit') this.player.hp += 50; }
    this.audio.play('build');
  }
  consume(id: ItemId) { const h = { medkit: 50, fish: 20, rarefish: 60 }[id as string]; if (!h || this.player.hp >= this.player.maxHp || !this.inv.take({ [id]: 1 })) return; this.player.hp = Math.min(this.player.maxHp, this.player.hp + h); this.audio.play('pickup'); }
  goalText() { return this.goal < GOALS.length ? GOALS[this.goal].text : 'Explorez librement : pêche abyssale, base, récolte'; }

  // ------------------------------------------------------------------ réglages & sauvegarde
  setQuality(q: number) { this.quality = q; this.pipe.scale = [0.62, 0.85, 1][q]; this.pipe.rays = q > 0; this.resize(); this.saveOpts(); }
  setVolume(v: number) { this.volume = v; this.audio.setVolume(v); this.saveOpts(); }
  private saveOpts() { store.set(OPTS, { q: this.quality, v: this.volume, s: this.player?.sens }); }
  resize() {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio, 1.5);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.pipe.setSize(w * pr, h * pr);
    this.cam.aspect = this.weapons.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.weapons.cam.updateProjectionMatrix();
    this.fx.dustU.uPx.value = (h * pr * this.pipe.scale) / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
  }
  save = () => {
    if (this.dungeon || !this.player.alive || (this.paused && !this.hasSave && this.time < 1)) return;
    this.hasSave = true;
    const b = this.base;
    store.set(SAVE, {
      inv: this.inv.items, up: this.upgrades, own: [...this.weapons.owned], mag: this.weapons.mag, hour: this.sky.hour, goal: this.goal, flags: [...this.flags], stats: this.stats, col: this.pickups.collected,
      boat: [this.boat.pos.x, this.boat.pos.z, this.boat.yaw], tiles: [...b.tiles], sites: Object.fromEntries(SITES.map((s) => [s.id, { l: [...this.sites[s.id].looted], k: this.sites[s.id].key, c: this.sites[s.id].cleared }])),
      mach: [...b.factory.grid.values()].map((m) => ({ y: m.type, x: m.x, z: m.z, d: m.dir, b: m.buf, f: m.filter, c: m.cores, h: m.hp })),
    });
    this.saveOpts();
  };
  private load() {
    const s = store.get(SAVE); if (!s) return;
    try {
      this.inv.items = s.inv; this.upgrades = s.up; this.weapons.owned = new Set(s.own as WeaponId[]); this.weapons.mag = s.mag; this.sky.hour = s.hour; this.goal = s.goal; this.flags = new Set(s.flags); this.stats = s.stats; this.pickups.collected = s.col;
      this.boat.set.pos.set(s.boat[0], 0, s.boat[1]); this.boat.set.yaw = s.boat[2]; this.boat.set.sync();
      for (const k of SITES) { const q = s.sites[k.id]; this.sites[k.id] = { looted: new Set(q.l), key: q.k, cleared: q.c }; }
      for (const m of [...this.base.factory.grid.values()]) this.base.remove(m);
      this.base.tiles = new Set(s.tiles); this.base['rebuildDeck']();
      for (const m of s.mach as { y: MachineType; x: number; z: number; d: Dir; b: Stock; f: ItemId; c: number; h: number }[]) { const n = this.base.add(m.y, m.x, m.z, m.d); if (n) Object.assign(n, { buf: m.b, filter: m.f, cores: m.c, hp: m.h }); }
      this.hasSave = true;
    } catch (e) { console.warn('sauvegarde illisible', e); }
  }

  // ------------------------------------------------------------------ boucle
  /** Avance la simulation ; séparé du rendu pour les tests automatisés. */
  update(dt: number) {
    const p = this.player, i = this.input;
    this.time += dt;
    // fondu entre les mondes
    this.fade += Math.sign(this.fadeTo - this.fade) * Math.min(dt * 2.2, Math.abs(this.fadeTo - this.fade));
    if (this.onFade && this.fade >= 1) { const f = this.onFade; this.onFade = null; f(); this.fadeTo = 0; }
    const free = i.enabled && p.alive && !this.ui.blocking;
    i.edge(dt); p.look();
    if (free) {
      if (i.hit('Tab')) { this.ui.openInventory(); i.pressed.delete('Tab'); }
      if (i.hit('KeyF')) { this.torchOn = !this.torchOn; this.audio.play('click'); }
      if (i.hit('KeyH')) this.consume('medkit');
      if (i.hit('KeyV') && this.ping <= 0) { if (p.energy >= 25) { p.energy -= 25; this.ping = 8; this.audio.play('sonar'); if (p.seat === 'helm') this.flags.add('sonar'); } else this.audio.play('dry'); }
      if (i.hit('KeyB') && this.mode === 'ocean' && !p.seat) { if (!this.base.building && Math.hypot(p.pos.x, p.pos.z) > 45) this.ui.toast('Construction possible sur la base uniquement', 'warn'); else this.base.toggleBuild(); }
    }
    this.ping = Math.max(0, this.ping - dt);
    const steps = Math.max(1, Math.ceil(dt / 0.034)), h = dt / steps;
    for (let k = 0; k < steps; k++) {
      this.ocean.update(h, this.cam.position);
      this.base.update(h);
      if (this.mode === 'ocean') this.boat.update(h); else { this.audio.loop('engine', 0); this.audio.loop('reel', 0); }
      p.update(h);
      for (const e of this.enemies) e.update(h);
      this.combat.update(h);
      if (this.dungeon) this.dungeon.update(h);
      i.clicked = k === steps - 1 ? i.clicked : 0; i.wheel = k === steps - 1 ? i.wheel : 0;
    }
    this.enemies = this.enemies.filter((e) => !e.gone);
    this.weapons.update(dt, free && !p.seat && !this.base.building);
    // interactions
    let best: Interactable | null = null, txt: string | null = null;
    if (free) {
      if (p.seat) { if (i.hit('KeyE')) this.boat.leave(); }
      else {
        let bs = 0.55; const d = p.dir;
        for (const it of this.interactables) {
          const v = FLIP.copy(it.pos).sub(p.eye), l = v.length();
          if (l > it.r + 0.8) continue;
          const s = v.dot(d) / l + (l < 1 ? 0.3 : 0) - l * 0.02;
          if (s > bs) { const t = it.label(); if (t) { bs = s; best = it; txt = t; } }
        }
        if (best && i.hit('KeyE')) { best.use(); txt = null; }
      }
    }
    this.pickups.update(dt);
    if (this.dungeon) { const r = this.dungeon.roomAt(p.pos); if (r >= 0) this.visited.add(r); }
    while (this.goal < GOALS.length && GOALS[this.goal].done(this)) { this.goal++; this.audio.play('loot', 0.7); }
    this.director(dt);
    this.ambience(dt);
    if (!this.dungeon && p.alive && (this.saveT -= dt) < 0) { this.saveT = 25; this.save(); }
    this.ui.update(dt, txt);
    i.endFrame();
  }

  /** Menaces dynamiques : raids nocturnes de drones, faune hostile en profondeur. */
  private director(dt: number) {
    if (this.mode !== 'ocean') return;
    const p = this.player, atBase = Math.hypot(p.pos.x, p.pos.z) < 120;
    if (this.sky.hour < 1 && this.raidNight === this.day) this.day++;
    if (this.sky.night > 0.8 && this.sky.hour > 20.5 && this.raidNight !== this.day && atBase && this.stats.built >= 2) {
      this.raidNight = this.day; this.ui.toast('Drones corrompus en approche !', 'warn'); this.audio.play('alert');
      const n = Math.min(7, 2 + Math.floor(this.stats.built / 5)), a = Math.random() * 6.28, m = this.base.machineTargets();
      for (let i = 0; i < n; i++) { const e = this.spawn('drone', new THREE.Vector3(Math.cos(a + i * 0.12) * 62, 7 + i * 0.7, Math.sin(a + i * 0.12) * 62), null); e.prey = m[Math.floor(Math.random() * m.length)] ?? null; e.provoke(); }
    }
    if ((this.wildT -= dt) < 0) {
      this.wildT = 9;
      for (const e of this.enemies) if (e.pos.distanceTo(p.pos) > 85) e.dispose();
      const wild = this.enemies.filter((e) => e.alive).length;
      if (p.headUnder && p.eye.y < -13 && Math.hypot(p.pos.x, p.pos.z) > 40 && wild < (p.eye.y < -35 ? 3 : 2)) {
        const a = Math.random() * 6.28, q = new THREE.Vector3(p.pos.x + Math.cos(a) * 30, p.pos.y, p.pos.z + Math.sin(a) * 30);
        q.y = Math.min(-5, Math.max(q.y, this.terrain.height(q.x, q.z) + 2.5));
        const e = this.spawn('angler', q, null); e.wander = 18; e.home.lerp(p.pos, 0.5); e.home.y = Math.max(e.home.y, this.terrain.height(e.home.x, e.home.z) + 2);
      }
    }
  }

  private ambience(dt: number) {
    const p = this.player, under = p.headUnder, d = this.dungeon, a = this.audio, S = this.sky;
    p.camera(this.cam, dt); this.cam.updateMatrixWorld();
    const depth = !d && under ? Math.max(0, -p.eye.y) : 0;
    if (!d) S.update(dt, this.cam.position, depth);
    else { S.hour = (S.hour + (dt * 24) / S.dayLength) % 24; S.sun.intensity = 0; S.hemi.color.set(d.style.amb[0]); S.hemi.groundColor.set(d.style.amb[0]).multiplyScalar(0.4); S.hemi.intensity = d.style.amb[1]; }
    // éclairs
    if (!d && S.storm > 0.75 && (this.strikeT -= dt) < 0) { this.strikeT = 5 + Math.random() * 12; this.flashK = 1; setTimeout(() => a.play('explode', 0.55), 500 + Math.random() * 1500); }
    this.flashK *= Math.exp(-7 * dt); if (!d) S.hemi.intensity += this.flashK * 5;
    this.scene.environmentIntensity = d ? 0.07 : lerp(0.75, 0.04, clamp(depth / 45, 0, 1));
    // lampe torche
    const t = this.torch, dark = d ? 1 : clamp(1 - S.day + depth / 30, 0, 1);
    const near = this.phys.ray(p.eye, p.dir, 6); // évite de brûler les surfaces toutes proches
    t.intensity += ((this.torchOn && p.alive ? 95 * (0.35 + 0.65 * dark) * clamp(((near?.dist ?? 6) / 5) ** 1.3, 0.07, 1) : 0) - t.intensity) * damp(10, dt);
    const dir = p.dir; t.position.copy(this.cam.position).addScaledVector(dir, 0.12); t.position.y += 0.14; t.position.x += Math.cos(p.yaw) * 0.16; t.position.z -= Math.sin(p.yaw) * 0.16;
    t.target.position.copy(t.position).addScaledVector(dir, 8); t.castShadow = true; t.shadow.autoUpdate = this.torchOn && dark > 0.2;
    this.pipe.torch = this.torchOn ? dark : 0;
    this.updateLights(dt); this.muzzle.intensity *= Math.exp(-24 * dt);
    // rendu
    this.pipe.mode = d ? 2 : under ? 1 : 0;
    const f = this.pipe.fx;
    f.uUnder.value = under ? 1 : 0; f.uHurt.value = Math.max(p.hurtFx, p.alive ? clamp(0.75 - p.hp / 50, 0, 0.75) * (0.7 + 0.3 * Math.sin(this.time * 5)) : 1);
    f.uLow.value = p.lowO2; f.uWet.value = under ? 0 : p.wet; f.uFade.value = this.fade;
    f.uSat.value = lerp(1.06, 0.45, clamp(1 - p.hp / 25, 0, 1));
    const ex = d ? 1.35 : lerp(1.75, 0.92, S.day) * (1 + clamp(depth / 60, 0, 1) * 1.3);
    f.uExp.value += (ex - f.uExp.value) * damp(1.6, dt);
    // vue FPS : lumière du monde ramenée dans le repère caméra
    const w = this.weapons; w.scene.environment = this.scene.environment; w.scene.environmentIntensity = this.scene.environmentIntensity * 1.1 + 0.02;
    w.light.color.copy(S.sun.color); const sh = !d && !this.phys.ray(p.eye, FLIP.copy(S.sun.position).sub(S.sun.target.position).normalize().clone(), 25, false);
    w.light.intensity += ((sh ? S.sun.intensity : 0) - w.light.intensity) * damp(8, dt); w.light.position.copy(S.sun.position).sub(S.sun.target.position).normalize().applyQuaternion(this.cam.quaternion.clone().invert());
    w.hemi.color.copy(S.hemi.color); w.hemi.groundColor.copy(S.hemi.groundColor); w.hemi.intensity = S.hemi.intensity * 1.3 + 0.08; w.torch.intensity = t.intensity * 0.0035;
    // particules et son
    this.fx.update(dt, this.cam.position); kelpUniforms.uTime.value = this.time;
    const wet = d ? d.style.flooded : under;
    this.fx.dustU.uA.value = wet ? 0.5 : d ? 0.12 : 0; this.fx.dustU.uCol.value.setRGB(...((wet ? [0.55, 0.85, 0.9] : [0.6, 0.55, 0.48]) as [number, number, number])).multiplyScalar(d ? 0.35 : Math.exp(-depth * 0.03) * (0.15 + S.day * 0.6));
    this.fx.rainU.uA.value = !d && !under ? S.storm * (0.25 + S.day * 0.75) : 0;
    this.terrain.update(this.cam.position, under); if (!d) this.fauna.update(this.time, this.cam.position);
    if (!d) S.updateEnvironment(this.scene, dt);
    a.muffle(wet); a.loop('sea', !d && !under ? 0.14 + S.storm * 0.16 : 0); a.loop('wind', !d && !under ? 0.02 + S.storm * 0.16 : 0); a.loop('rain', !d && !under ? S.storm * 0.09 : 0); a.loop('deep', wet || d ? 0.32 : 0); a.loop('hum', d ? 0.05 : 0, 52 + Math.sin(this.time * 0.4) * 3);
    if ((p.o2 < 15 && under) || p.hp < 25) { if ((this.beatT -= dt) < 0 && p.alive) { this.beatT = 0.85; a.play('beat'); } }
  }
  /** Quatre lumières ponctuelles réelles, réattribuées en fondu aux lampes les plus proches. */
  private updateLights(dt: number) {
    const c = this.cam.position, list = this.dungeon ? this.dungeon.lamps : this.oceanLamps;
    const near = list.filter((l) => l.power > 0).map((l) => ({ l, d: l.pos.distanceTo(c) / Math.sqrt(l.power) })).sort((a, b) => a.d - b.d).slice(0, 4).map((x) => x.l);
    const free = near.filter((l) => !this.pool.some((p) => p.lamp === l));
    for (const p of this.pool) {
      const keep = p.lamp && near.includes(p.lamp);
      p.k += ((keep ? 1 : 0) - p.k) * damp(keep ? 6 : 14, dt);
      if (!keep && p.k < 0.03) { p.lamp = free.shift() ?? null; if (p.lamp) { p.l.position.copy(p.lamp.pos); } }
      if (p.lamp) { p.l.color.copy(p.lamp.color); p.l.intensity = p.k * (this.dungeon ? this.dungeon.glow(p.lamp, this.time) : p.lamp.power * (p.lamp.pos.y > 0 ? clamp(1.1 - this.sky.day, 0.1, 1) : 1)); } else p.l.intensity = 0;
    }
  }
  render(dt: number) { this.pipe.render(this.scene, this.cam, this.dungeon ? null : this.ocean, this.overlay, this.weapons.scene, this.weapons.cam, dt); }
  /** Caméra de menu : lent travelling autour de la plateforme. */
  idle(dt: number) {
    dt = Math.min(dt, 0.034);
    this.time += dt; this.ocean.update(dt, this.cam.position); this.base.update(dt); this.boat.update(dt); this.pickups.update(dt); this.fx.update(dt, this.cam.position);
    this.fade = Math.max(0, this.fade - dt); this.pipe.fx.uFade.value = this.fade;
    const a = 0.75 + Math.sin(this.time * 0.03) * 0.35, R = 24;
    this.cam.position.set(Math.cos(a) * R, 4.6 + Math.sin(this.time * 0.2) * 0.4, Math.sin(a) * R); this.cam.lookAt(-7, 2.2, -1); this.cam.updateMatrixWorld();
    this.sky.update(dt * 0.3, this.cam.position, 0); this.sky.updateEnvironment(this.scene, dt); this.terrain.update(this.cam.position, false);
    this.pipe.mode = 0; this.pipe.fx.uExp.value = lerp(1.75, 0.92, this.sky.day); this.scene.environmentIntensity = 0.75; this.updateLights(dt);
    this.weapons.scene.visible = false; this.input.endFrame();
  }
  frame(dt: number) {
    if (this.paused) { if (this.time === 0 || this.menuCam) { this.menuCam = true; this.idle(dt); } }
    else { this.menuCam = false; this.weapons.scene.visible = true; if (this.ui.blocking) { if (this.input.hit('Tab') || this.input.hit('Escape')) { this.ui.closeInventory(); this.input.pressed.clear(); } } this.update(dt); }
    this.render(dt);
    // résolution dynamique : on descend si le GPU ne suit pas
    this.frames++; this.fpsT += dt;
    if (this.fpsT > 4) { const f = this.frames / this.fpsT; if (this.autoRes && f < 32 && this.pipe.scale > 0.5) { this.pipe.scale -= 0.12; this.resize(); } this.frames = 0; this.fpsT = 0; }
  }
  autoRes = true; private menuCam = true;
  registerBoth() { this.addToBoth(this.player.target); }
}
export { WEAPONS };
