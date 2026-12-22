import * as THREE from 'three';
import { AudioSys } from './core/Audio';
import { kelpUniforms, mats, model, modelNames, shared } from './core/Assets';
import { box, ColliderSet, Physics } from './core/Collision';
import { Input } from './core/Input';
import { clamp, damp, lerp, Rng } from './core/util';
import { env } from './render/glsl';
import { Pipeline } from './render/Pipeline';
import { AutoRes } from './render/autores';
import { Batcher } from './render/Batcher';
import { Fauna } from './world/Fauna';
import { SITES, type Site } from './world/layout';
import { Ocean } from './world/Ocean';
import { Particles } from './world/Particles';
import { Pickups } from './world/Pickups';
import { Relays } from './world/Relays';
import { eraseSave, SAVE, store, writeSave } from './core/saves';
import { Sky } from './world/Sky';
import { drowned, Terrain } from './world/Terrain';
import { Combat, type Target } from './player/Combat';
import { Player } from './player/Player';
import { SLOTS, Weapons, WEAPONS, type WeaponId } from './player/Weapons';
import { Enemy, type EnemyKind, type Nav, type Threat } from './enemies/Enemy';
import { Dungeon, newSite, type Lamp, type SiteState } from './dungeon/Dungeon';
import { Boat } from './boat/Boat';
import { Base } from './base/Base';
import type { Dir, MachineType } from './base/factory';
import { Hud } from './ui/Hud';
import { entries, Inventory, itemIcon, ITEMS, type ItemId, type Stock } from './items';
import { contractHave, makeContract, newStats, newUpgrades, recipe, recipeCost, recipeTier, TIERS, type Contract } from './progress';

/** Ce que coûte chaque niveau : échelle de rendu, densité de pixels maximale, anticrénelage, rayons sous-marins, halo, ombres, lampes. */
const QUALITY = [
  { scale: 0.7, ratio: 1, msaa: 0, rays: 0, bloom: 0.5, shadow: 1024, shadowEvery: 3, lamps: 2 },
  { scale: 0.85, ratio: 1.25, msaa: 2, rays: 8, bloom: 0.5, shadow: 1024, shadowEvery: 2, lamps: 3 },
  { scale: 1, ratio: 1.5, msaa: 4, rays: 11, bloom: 1, shadow: 2048, shadowEvery: 2, lamps: 4 },
];
export interface Interactable { pos: THREE.Vector3; r: number; label: () => string | null; use: () => void; /** Action secondaire, touche G. */ alt?: () => void; }
type Mode = 'ocean' | 'dungeon';
const OPTS = 'deepdrift.opts.v1';
const ABSORB: [number, number, number] = [0.15, 0.046, 0.034];
const FLIP = new THREE.Vector3();

const RESEARCH = '[Tab], onglet Recherche';
const GOALS: { text: string; done: (g: Game) => boolean }[] = [
  { text: 'Récupérez 5 débris flottants autour de la base (sautez à l’eau, nagez dessus)', done: (g) => g.pickups.collected >= 5 },
  { text: 'Construisez une fonderie [B], chargez-la et obtenez un lingot d’acier', done: (g) => g.inv.seen('ingot') },
  { text: `Réunissez de quoi débloquer le palier 2 : ${RESEARCH}`, done: (g) => g.tier >= 2 },
  { text: 'Prenez la barre du bateau et lancez une impulsion sonar [V]', done: (g) => g.flags.has('sonar') },
  { text: 'Utilisez le treuil à l’arrière du bateau et remontez une prise', done: (g) => g.stats.caught > 0 },
  { text: 'Rejoignez l’épave du Kraken Noir (losange au sonar) et plongez jusqu’au sas', done: (g) => g.dungeon?.site.id === 'wreck' || g.sites.wreck.won },
  { text: 'Épave : trouvez la carte d’accès, battez le gardien, sécurisez le réacteur', done: (g) => g.sites.wreck.won },
  { text: `Débloquez le palier 3 pour accéder à l’électronique : ${RESEARCH}`, done: (g) => g.tier >= 3 },
  { text: 'Le courant ne se perd plus : posez un accumulateur ([B], catégorie Énergie avec [T])', done: (g) => g.base.factory.capacity > 0 || g.tier >= 5 },
  { text: 'Construisez un assembleur [B] et produisez un servomoteur', done: (g) => g.inv.seen('servo') },
  { text: 'Bunker Hadal-7, 44 m de fond : fabriquez une bouteille d’oxygène et neutralisez la sentinelle', done: (g) => g.sites.bunker.won },
  { text: 'Réparez une bouée-relais (carré bleu au sonar) : 2 servomoteurs et 2 batteries', done: (g) => g.relays.done.size > 0 || g.tier >= 6 },
  { text: 'Honorez un contrat pour gagner des fragments de données : [Tab], onglet Contrats', done: (g) => g.stats.contracts > 0 || g.tier >= 4 },
  { text: `Débloquez le palier 4 : ${RESEARCH}`, done: (g) => g.tier >= 4 },
  { text: 'Pétrolier Meridian, 52 m de fond, au nord-ouest : sécurisez son réacteur', done: (g) => g.sites.tanker.won },
  { text: 'Fabriquez la combinaison abyssale pour descendre sous 55 m', done: (g) => g.upgrades.suit > 0 },
  { text: 'Forez du titane et débloquez le palier 5', done: (g) => g.tier >= 5 },
  { text: 'Temple Abyssal, 68 m de fond : sécurisez son réacteur', done: (g) => g.sites.temple.won },
  { text: 'Automatisez l’alliage abyssal et débloquez le palier 6', done: (g) => g.tier >= 6 },
  { text: 'Station Hadal-9, 82 m de fond : abattez la Sentinelle Alpha', done: (g) => g.sites.station.won },
  { text: 'Débloquez le palier 7, le Protocole Hadal', done: (g) => g.tier >= 7 },
  { text: 'Forgez la clé du Nexus et améliorez la combinaison pour 105 m', done: (g) => g.upgrades.key > 0 && g.upgrades.suit > 1 },
  { text: 'Nexus Noyé : éteignez le cœur du réseau corrompu', done: (g) => g.sites.nexus.won },
  { text: 'Plantez un paratonnerre et récoltez des éclats voltaïques pendant l’orage', done: (g) => g.inv.seen('volt') },
  { text: 'Débloquez le palier 8, le Réseau Volta', done: (g) => g.tier >= 8 },
  { text: 'Centrale Volta, 92 m de fond, à l’est : renversez Dynamo Prime', done: (g) => g.sites.volta.won },
  { text: 'Débloquez le palier 9 et bâtissez le phare Hadal', done: (g) => g.tier >= 9 && !!g.base.beacon },
  { text: 'Arche Tempête, 122 m de fond : affrontez l’Impératrice des Orages', done: (g) => g.sites.ark.won },
  { text: 'Donnez 150 MJ au phare : ajoutez des réacteurs, défendez-le ([Tab], onglet Énergie)', done: (g) => g.flags.has('beacon') },
];

export class Game {
  scene = new THREE.Scene(); overlay = new THREE.Scene(); world = new THREE.Group();
  cam = new THREE.PerspectiveCamera(75, 1, 0.06, 4000);
  renderer: THREE.WebGLRenderer; pipe: Pipeline;
  audio = new AudioSys(); input: Input; phys = new Physics(); fx = new Particles();
  sky: Sky; ocean = new Ocean(); terrain: Terrain; fauna: Fauna; pickups: Pickups;
  combat: Combat; player: Player; weapons: Weapons; boat: Boat; base: Base; relays: Relays; ui: Hud;
  inv = new Inventory(); upgrades = newUpgrades();
  /** Palier de recherche atteint (1 à 9). */
  tier = 1; contracts: Contract[] = []; private rng = new Rng((Math.random() * 1e9) | 0); private siteThreat: Threat | null = null;
  sites: Record<string, SiteState> = Object.fromEntries(SITES.map((s) => [s.id, newSite()])); dungeon: Dungeon | null = null; visited = new Set<number>();
  enemies: Enemy[] = [];
  mode: Mode = 'ocean'; time = 0; paused = true; ping = 0; torchOn = false;
  stats = newStats(); flags = new Set<string>(); goal = 0;
  quality = 2; volume = 0.7; hasSave = false;
  private interBy: Record<Mode, Interactable[]> = { ocean: [], dungeon: [] };
  private worldSets: ColliderSet[] = []; private worldGround: (x: number, z: number) => number;
  private torch = new THREE.SpotLight(0xfff0d8, 0, 42, 0.46, 0.65, 1.6);
  private pool: { l: THREE.PointLight; lamp: Lamp | null; k: number }[] = [];
  private muzzle = new THREE.PointLight(0x55ccff, 0, 12, 1.8);
  oceanLamps: Lamp[] = []; fade = 1; private fadeTo = 0; private onFade: (() => void) | null = null;
  private raidNight = -1; private day = 0; private saveT = 20; private beatT = 0; private strikeT = 8; private flashK = 0; private wildT = 6;
  /** Qualité choisie, qualité effective (baissée d'elle-même si la machine ne suit pas), compteur d'images affiché. */
  level = 2; meter = false; auto = new AutoRes(); batch = new Batcher(new Set(Object.values(mats)));
  private lampN = 4; private shadowEvery = 1; private tick = 0; private castAt = new THREE.Vector3(); private still = 0; private entryPos = new THREE.Vector3(); private back = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.NoToneMapping;
    env.uUtil.value = shared.util; env.uWaterNormal.value = shared.water;
    this.pipe = new Pipeline(this.renderer);
    this.input = new Input(canvas);
    this.sky = new Sky(this.renderer);
    this.scene.matrixWorldAutoUpdate = false; this.batch.group.name = 'lots'; this.scene.add(this.batch.group, this.sky.dome, this.sky.sun, this.sky.sun.target, this.sky.hemi, this.world, this.torch, this.torch.target, this.muzzle);
    this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.camera.near = 0.3; this.torch.shadow.bias = -0.0006; this.torch.shadow.normalBias = 0.03;
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffffff, 0, 15, 1.7); this.pool.push({ l, lamp: null, k: 0 }); this.scene.add(l); }
    this.overlay.add(this.ocean.mesh, this.fx.points, this.fx.dust, this.fx.rain);
    this.terrain = new Terrain(this.batch); this.world.add(this.terrain.group);
    this.phys.sets.push(this.terrain.colliders); this.phys.ground = (x, z) => this.terrain.height(x, z);
    this.fauna = new Fauna(this.terrain); this.world.add(this.fauna.group);
    this.ui = new Hud(this, uiRoot);
    this.combat = new Combat(this); this.splitTargets();
    this.player = new Player(this); this.weapons = new Weapons(this);
    this.pickups = new Pickups(this);
    this.base = new Base(this);
    this.boat = new Boat(this, new THREE.Vector3(11.1, 0, 1), 0);
    this.relays = new Relays(this);
    for (const s of SITES) this.buildSite(s);
    this.worldSets = this.phys.sets; this.worldGround = this.phys.ground;
    this.interactables.push({ pos: new THREE.Vector3(), r: 0, label: () => null, use: () => {} });
    this.oceanLamps.push({ pos: this.base.lampPos, phase: 0, kind: 'steady', color: new THREE.Color(1, 0.86, 0.66), power: 16 }, { pos: new THREE.Vector3(-6, 3.4, -2.6), phase: 2, kind: 'steady', color: new THREE.Color(1, 0.6, 0.25), power: 14 });
    this.inv.onAdd = (id, n) => this.ui.toast(`+${n} ${ITEMS[id].name}`, '', itemIcon(id));
    this.input.onUnlock = () => { if (!this.paused && !this.ui.blocking && this.player.alive) this.pause(); };
    const o = store.get(OPTS); if (o) { this.quality = o.q ?? 2; this.volume = o.v ?? 0.7; this.meter = !!o.f; this.player.sens = o.s ?? 0.0021; }
    this.startStock(); this.load(); this.fillContracts();
    while (this.goal < GOALS.length && GOALS[this.goal].done(this)) this.goal++;
    this.player.teleport(this.base.spawnPoint, -2.2); this.player.hp = this.player.maxHp; this.place(); this.player.o2 = this.player.maxO2;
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
  get power() { return (1 + this.upgrades.power * 0.3) * (1 + this.upgrades.mastery * 0.04); }
  /** Robustesse des ennemis à faire apparaître : site en cours, ou palier en mer. */
  get threat(): Threat { return this.siteThreat ?? { hp: 1 + (this.tier - 1) * 0.12, dmg: 1 + (this.tier - 1) * 0.06 }; }

  private buildSite(s: Site) {
    const o = new THREE.Group(); o.add(model(s.model)); o.position.set(s.x, s.y, s.z); o.rotation.y = s.yaw;
    const h = model('hatch'); h.position.set(...s.hatch); h.rotation.y = s.hatchYaw; o.add(h);
    const cs = new ColliderSet(); cs.pos.set(s.x, s.y, s.z); cs.yaw = s.yaw; cs.radius = 45; cs.sync();
    const B = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => cs.boxes.push(box(cx, cy, cz, sx, sy, sz));
    if (s.theme === 'wreck') {
      for (const sx of [-1, 1]) { const w = model('w_wall'); w.position.set(sx * 3.5, -0.6, 3.5); w.rotation.y = Math.PI; o.add(w); }
      B(0, 0.4, 13.5, 8.8, 6.6, 19.6); B(-1, 6, 17, 6.5, 5, 7.5); B(4.5, 0, -17, 7.5, 7, 17);
    }
    if (s.theme === 'bunker') { B(0, 2, 0, 15, 5, 15); B(0, 2, 8.4, 5.6, 5, 6); for (const x of [-3.4, 3.4]) B(x, 1.2, 13, 0.7, 3.4, 6); }
    if (s.theme === 'temple') { for (let i = 0; i < 6; i++) { const w = 24 - i * 3.6; B(0, i * 1.8 - 0.4, 0, w, 2, w); } B(0, 2.8, 9.2, 7.6, 7, 8.6); for (let i = 0; i < 6; i++) for (const x of [-6, 6]) B(x, 2, 14 + i * 4, 1.5, 7, 1.5); }
    this.phys.sets.push(cs); this.world.add(o); o.updateMatrixWorld(true);
    const f = new THREE.Vector3(0, 1.6, 0.6), p = h.localToWorld(f.clone()), out = h.localToWorld(new THREE.Vector3(0, 0.8, 3.2));
    this.interactables.push({ pos: p, r: 4.2, label: () => { const q = this.sites[s.id]; return s.id === 'nexus' && !this.upgrades.key ? 'Sas scellé — clé du Nexus requise' : q.cleared ? `Replonger — ${s.name}, corruption ${q.level + 1} (plus dur, meilleur butin)` : `Entrer — ${s.name}${q.level ? `, corruption ${q.level}` : ''}`; }, use: () => this.enterDungeon(s, out) });
    this.oceanLamps.push({ pos: h.localToWorld(new THREE.Vector3(0, 3, 1.4)), phase: 0, kind: 'steady', color: new THREE.Color(0.35, 1, 0.6), power: 34 });
  }

  // ------------------------------------------------------------------ états
  private transition(fn: () => void) { if (this.onFade) return; this.fadeTo = 1; this.onFade = fn; }
  enterDungeon(s: Site, out: THREE.Vector3) {
    if (s.id === 'nexus' && !this.upgrades.key) { this.audio.play('locked'); return; }
    if (this.onFade) return;
    const q = this.sites[s.id]; if (q.cleared) this.sites[s.id] = { ...newSite(), level: q.level + 1, won: true };
    this.audio.play('door');
    this.transition(() => this.loadDungeon(s, out));
  }
  loadDungeon(s: Site, out: THREE.Vector3) {
    this.entryPos.copy(out); this.back.set(s.x, s.y, s.z);
    for (const e of this.enemies) e.dispose(); this.enemies = [];
    this.combat.reset(); this.mode = 'dungeon'; this.clearDungeonTargets(); this.visited.clear();
    this.world.visible = this.base.group.visible = this.sky.dome.visible = this.ocean.mesh.visible = false; this.boat.setVisible(false);
    const lv = this.sites[s.id].level; this.siteThreat = { hp: s.diff * (1 + lv * 0.25), dmg: 1 + (s.diff - 1) * 0.35 + lv * 0.1 };
    this.dungeon = new Dungeon(this, s, this.sites[s.id]);
    this.phys.sets = [this.dungeon.cols]; this.phys.ground = () => -Infinity;
    this.player.teleport(this.dungeon.spawn, 0); this.player.o2 = this.player.maxO2;
    this.sky.sun.intensity = 0; this.torchOn = true;
    env.uAbsorb.value.set(...this.dungeon.style.absorb); env.uScatter.value.setRGB(...this.dungeon.style.scatter);
    for (const p of this.pool) p.lamp = null;
    this.ui.toast(s.name);
  }
  leaveDungeon(surface = false) { this.audio.play('door'); this.transition(() => this.exitDungeon(surface)); }
  exitDungeon(surface = false) {
    if (!this.dungeon) return;
    for (const e of this.enemies) e.dispose(); this.enemies = [];
    this.combat.reset(); this.pickups.clearDungeon(); this.dungeon.dispose(); this.dungeon = null; this.clearDungeonTargets();
    this.siteThreat = null; this.mode = 'ocean'; this.phys.sets = this.worldSets; this.phys.ground = this.worldGround;
    this.world.visible = this.base.group.visible = this.sky.dome.visible = this.ocean.mesh.visible = true; this.boat.setVisible(true);
    env.uAbsorb.value.set(...ABSORB);
    for (const p of this.pool) p.lamp = null;
    const p = this.entryPos.clone();
    if (surface) { const b = this.boat.pos; if (Math.hypot(b.x - this.back.x, b.z - this.back.z) < 90) this.boat.set.toWorld(new THREE.Vector3(0.7, 0.6, 1.2), p); else p.y = -2; }
    this.player.teleport(p, this.player.yaw); this.player.o2 = this.player.maxO2; this.save();
  }
  secure(d: Dungeon) {
    d.secured(); this.audio.play('loot'); this.audio.play('explode', 0.6); this.player.shake = 1;
    d.state.won = true; this.stats.cleared++;
    this.inv.add('core'); this.inv.add('relic'); this.inv.add('data', 4 + Math.floor(d.site.tier / 2) + d.state.level * 2); this.ui.toast(`${d.site.name} : réacteur sécurisé`, 'good'); this.save();
    if (this.sites.nexus.won && !this.flags.has('end')) { this.flags.add('end'); setTimeout(() => { this.paused = true; this.input.release(); this.ui.menu('end'); }, 3500); }
  }
  spawn(k: EnemyKind, p: THREE.Vector3, nav: Nav | null) { const e = new Enemy(this, k, p); e.nav = nav; this.enemies.push(e); return e; }
  alertNearby(p: THREE.Vector3, r: number) { for (const e of this.enemies) if (e.alive && !e.c.boss && e.state === 'patrol' && e.pos.distanceTo(p) < r) e.state = 'search', e['last'].copy(p); }
  muzzleLight(p: THREE.Vector3, c: number) { this.muzzle.position.copy(p); this.muzzle.color.set(c); this.muzzle.intensity = 16; }
  falloff(p: THREE.Vector3) { return clamp(1.15 - p.distanceTo(this.player.eye) / 38, 0, 1); }
  surface(x: number, z: number) { return this.dungeon ? (this.dungeon.style.flooded ? 1000 : -1000) : this.ocean.height(x, z); }
  isWet(p: THREE.Vector3) { return this.dungeon ? this.dungeon.style.flooded : p.y < this.ocean.height(p.x, p.z); }

  resume() { this.audio.start(); if (!this.player.alive) this.respawn(); this.paused = false; this.started = true; this.ui.menu(null); void this.input.capture(); }
  pause() { this.paused = true; this.input.release(); this.save(); this.ui.menu('pause'); }
  /** Repart d'une page neuve sans que la partie en cours n'écrase la nouvelle. */
  reload(after: Promise<unknown>) { this.save = () => true; void after.then(() => { try { sessionStorage.setItem('deepdrift.vu', '1'); } catch { /* sans importance */ } location.reload(); }); }
  newGame() { this.reload(eraseSave()); }
  onDeath() {
    this.input.buttons = 0; if (this.base.building) this.base.toggleBuild(false); this.boat.winch.stop();
    setTimeout(() => { this.paused = true; this.input.release(); this.ui.menu('dead'); }, 1800);
  }
  /** Reprise là où la partie a été quittée : pont du bateau, base ou pleine mer. */
  private at: 'boat' | [number, number, number, number] | null = null; private hp0 = 0;
  private place() {
    const p = this.player, a = this.at; if (!a) return;
    if (a === 'boat') p.teleport(this.boat.set.toWorld(new THREE.Vector3(0.9, 0.6, 1.2), new THREE.Vector3()), this.boat.yaw); else p.teleport(new THREE.Vector3(a[0], a[1], a[2]), a[3]);
    if (this.hp0) p.hp = clamp(this.hp0, 20, p.maxHp);
  }
  /** Sauvegarde puis retour à l'écran titre. Renvoie false si le navigateur refuse d'enregistrer. */
  toMenu() {
    if (!this.player.alive) this.respawn();
    if (this.onFade) { const f = this.onFade; this.onFade = null; f(); }
    this.fade = this.fadeTo = 0; if (this.dungeon) this.exitDungeon();
    if (this.player.seat) this.boat.leave(); if (this.base.building) this.base.toggleBuild(false); this.ui.closeInventory(true);
    for (const e of this.enemies) e.dispose(); this.enemies = []; this.combat.reset();
    this.paused = true; this.menuCam = true; this.input.release(); const ok = this.save(); this.audio.quiet(); this.fade = 1;
    const f = this.pipe.fx; f.uUnder.value = f.uHurt.value = f.uLow.value = f.uWet.value = 0; f.uSat.value = 1.06; this.pipe.torch = 0; this.torch.intensity = 0; this.fx.dustU.uA.value = 0;
    this.ui.menu('start'); return ok;
  }
  respawn() {
    if (this.dungeon) this.exitDungeon();
    const p = this.player;
    for (const k of ['scrap', 'plastic', 'gear', 'ingot', 'polymer', 'circuit', 'crystal', 'titanium', 'servo', 'battery', 'alloy'] as ItemId[]) this.inv.items[k] = Math.ceil(this.inv.count(k) * 0.9);
    p.alive = true; p.hp = p.maxHp; p.o2 = p.maxO2; p.energy = 100; p.hurtFx = 0;
    p.teleport(this.base.spawnPoint, -2.2);
    for (const e of this.enemies) e.dispose(); this.enemies = [];
    if (this.boat.pos.length() > 60) { this.boat.set.pos.set(11.1, 0, 1); this.boat.set.yaw = 0; this.boat.speed = 0; } this.boat.set.sync();
  }
  sleep() { this.transition(() => { const n = (24 - this.sky.hour + 7) % 24; this.base.factory.env.sun = 0.1; for (let i = 0; i < Math.min(240, n * 20); i++) this.base.factory.tick(0.5); this.sky.hour = 7; this.day++; this.player.hp = this.player.maxHp; for (const e of this.enemies) e.dispose(); this.enemies = []; this.save(); }); }
  craft(id: string, times = 1) {
    const r = recipe(id);
    for (let k = 0; k < times; k++) {
      const lv = r.upgrade ? this.upgrades[r.upgrade] : 0;
      if ((r.max && lv >= r.max) || (r.weapon && this.weapons.owned.has(r.weapon)) || (r.needs && !this.weapons.owned.has(r.needs)) || recipeTier(r, lv) > this.tier || !this.inv.take(recipeCost(r, lv))) return;
      if (r.gives) for (const [i, n] of entries(r.gives)) this.inv.add(i, n);
      if (r.upgrade) { this.upgrades[r.upgrade]++; this.ui.toast(`${r.name}${(r.max ?? 1) > 1 ? ` niveau ${lv + 1}` : ''}`, 'good', r.icon); if (r.upgrade === 'suit') this.player.hp += 50; }
      if (r.weapon) { this.weapons.owned.add(r.weapon); if (r.weapon !== 'arc') this.inv.add(r.weapon === 'scatter' ? 'shell' : 'torp', 3); this.ui.toast(`${r.name} : touche ${SLOTS.indexOf(r.weapon) + 1}`, 'good', r.icon); }
      this.audio.play('build');
    }
  }
  // ------------------------------------------------------------------ progression
  siteWon(id?: string) { return !id || this.sites[id].won; }
  canResearch() { const t = TIERS[this.tier]; return !!t && this.siteWon(t.site) && this.inv.has(t.cost); }
  research() {
    if (!this.canResearch() || !this.inv.take(TIERS[this.tier].cost)) return false;
    this.tier++; this.audio.play('loot'); this.audio.play('build'); this.fillContracts(); this.save(); return true;
  }
  private fillContracts() { while (this.contracts.length < 3) this.contracts.push(makeContract(this.rng, this.tier, this.stats, this.contracts)); }
  contractDone(c: Contract) { return contractHave(c, this.stats, (id) => this.inv.count(id), this.base.factory.stored) >= c.n; }
  claim(i: number) {
    const c = this.contracts[i]; if (!c || !this.contractDone(c) || (c.item && !this.inv.take({ [c.item]: c.n })) || (c.kind === 'energy' && !this.base.factory.drain(c.n))) return;
    this.stats.contracts++; for (const [k, n] of entries(c.reward)) this.inv.add(k, n); this.audio.play('loot'); this.swapContract(i); this.save();
  }
  swapContract(i: number) { const rest = this.contracts.filter((_, k) => k !== i); this.contracts[i] = makeContract(this.rng, this.tier, this.stats, [...rest, this.contracts[i]]); }
  consume(id: ItemId) { const h = { medkit: 50, fish: 20, rarefish: 60 }[id as string]; if (!h || this.player.hp >= this.player.maxHp || !this.inv.take({ [id]: 1 })) return; this.player.hp = Math.min(this.player.maxHp, this.player.hp + h); this.audio.play('pickup'); }
  goalText() { return this.goal < GOALS.length ? GOALS[this.goal].text : 'L’océan est rallumé. Replongez dans les ruines corrompues, complétez le réseau de relais, poussez la maîtrise'; }

  // ------------------------------------------------------------------ réglages & sauvegarde
  setQuality(q: number, keep = true) {
    const Q = QUALITY[(this.level = q)]; if (keep) { this.quality = q; this.saveOpts(); }
    this.pipe.configure(Q.msaa, Q.rays, Q.bloom); this.auto.reset(); this.lampN = Q.lamps; this.shadowEvery = Q.shadowEvery;
    for (const [l, n] of [[this.sky.sun, Q.shadow], [this.torch, Q.shadow / 2]] as const) if (l.shadow.mapSize.x !== n) { l.shadow.mapSize.set(n, n); l.shadow.map?.dispose(); l.shadow.map = null; l.shadow.needsUpdate = true; }
    this.pool.forEach((p, i) => (p.l.visible = i < Q.lamps)); this.resize();
  }
  /** Dessine une fois, en tout petit, chaque modèle et chaque matériau : la carte graphique prépare tout pendant le chargement et non en pleine partie. */
  async warm() {
    const G = new THREE.Group(), done = new Set<THREE.Material>(), at = this.cam.position.clone().add(this.cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(3)), M = new THREE.Matrix4().makeScale(1e-3, 1e-3, 1e-3).setPosition(at);
    const put = (o: THREE.Mesh) => { o.frustumCulled = false; o.castShadow = o.receiveShadow = true; G.add(o); };
    for (const n of modelNames()) model(n).traverse((c) => {
      const m = c as THREE.Mesh, a = m.material as THREE.Material; if (!m.isMesh) return;
      const im = new THREE.InstancedMesh(m.geometry, a, 1); im.setMatrixAt(0, M); put(im);
      // hors lots : seuls les objets à matériau propre (lampes, portes, coque) et les armes
      if (!done.has(a) && (n === 'door_leaf' || n === 'drone_body' || n === 'relay_light' || n === 'boat')) { done.add(a); const s = new THREE.Mesh(m.geometry, a); s.scale.setScalar(1e-3); s.position.copy(at); put(s); }
    });
    // effets créés en cours de partie : tirs, plan de construction, bouclier, faisceau, pastille de recette
    const plane = new THREE.PlaneGeometry(1e-3, 1e-3).translate(at.x, at.y, at.z), basic = { transparent: true, depthWrite: false };
    for (const m of [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial(basic), new THREE.MeshBasicMaterial({ ...basic, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })]) put(new THREE.Mesh(plane, m));
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: shared.icons, ...basic })); badge.scale.setScalar(1e-3); badge.position.copy(at); badge.frustumCulled = false; G.add(badge);
    const W = this.weapons, ws = W.scene.visible, hid: THREE.Object3D[] = [], mode = this.pipe.mode; this.scene.add(G); W.scene.visible = true; W.scene.environment = this.scene.environment;
    W.scene.traverse((o) => { if (!o.visible) { hid.push(o); o.visible = true; } }); this.fx.dust.visible = this.fx.rain.visible = true;
    const cull: THREE.Object3D[] = []; this.scene.traverse((o) => { if (o.frustumCulled) { cull.push(o); o.frustumCulled = false; } }); // ce qui est derrière la caméra compte aussi
    this.torch.shadow.needsUpdate = true; this.pipe.setSize(64, 36);
    this.scene.updateMatrixWorld(); await Promise.all([this.pipe.compile(this.scene, this.cam), this.pipe.compile(this.overlay, this.cam), this.pipe.compile(W.scene, W.cam)]);
    for (const m of [1, 0]) { this.pipe.mode = m; this.tick = 0; this.render(0.016); }
    for (const o of cull) o.frustumCulled = true; for (const o of hid) o.visible = false; W.scene.visible = ws; this.pipe.mode = mode; this.tick = 0;
    G.traverse((o) => { const i = o as THREE.InstancedMesh; if (i.isInstancedMesh) i.dispose(); }); G.removeFromParent(); this.resize();
  }
  setMeter(on: boolean) { this.meter = on; this.saveOpts(); }
  setVolume(v: number) { this.volume = v; this.audio.setVolume(v); this.saveOpts(); }
  private saveOpts() { store.set(OPTS, { q: this.quality, v: this.volume, s: this.player?.sens, f: this.meter }); }
  resize() {
    const w = innerWidth, h = innerHeight, Q = QUALITY[this.level], pr = Math.min(devicePixelRatio, Q.ratio); this.pipe.scale = Q.scale * this.auto.scale; this.still = 0;
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.pipe.setSize(w * pr, h * pr);
    this.cam.aspect = this.weapons.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.weapons.cam.updateProjectionMatrix();
    this.fx.dustU.uPx.value = (h * pr * this.pipe.scale) / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
  }
  save = (): boolean => {
    if (!this.player.alive || !this.started) return this.hasSave;
    const b = this.base, p = this.player, r = (v: number) => Math.round(v * 100) / 100, q = this.dungeon ? this.entryPos : p.pos;
    const ok = writeSave({
      at: !this.dungeon && (p.seat || p.grounded === this.boat.set) ? 'boat' : [r(q.x), r(q.y), r(q.z), r(p.yaw)], hp: Math.round(p.hp), kj: Math.round(b.factory.stored), off: [...b.factory.off], rel: [...this.relays.done], day: this.day, raid: this.raidNight,
      inv: this.inv.items, up: this.upgrades, tier: this.tier, con: this.contracts, own: [...this.weapons.owned], mag: this.weapons.mag, hour: this.sky.hour, goal: this.goal, flags: [...this.flags], stats: this.stats, col: this.pickups.collected,
      boat: [this.boat.pos.x, this.boat.pos.z, this.boat.yaw], tiles: [...b.tiles], sites: Object.fromEntries(SITES.map((s) => [s.id, { l: [...this.sites[s.id].looted], k: this.sites[s.id].key, c: this.sites[s.id].cleared, v: this.sites[s.id].level, w: this.sites[s.id].won }])),
      mach: [...b.factory.grid.values()].map((m) => ({ y: m.type, x: m.x, z: m.z, d: m.dir, b: m.buf, f: m.filter, c: m.cores, h: m.hp, t: r(m.t), r: m.pick, o: m.out, i: m.item })),
    });
    if (ok) this.hasSave = true; this.saveOpts(); return ok;
  };
  /** Vrai dès que le joueur a pris la main (évite d'écraser une sauvegarde depuis l'écran titre). */
  private started = false;
  private load() {
    const s = store.get(SAVE); if (!s) return;
    try {
      this.inv.items = s.inv; Object.assign(this.upgrades, s.up); this.weapons.owned = new Set(s.own as WeaponId[]); Object.assign(this.weapons.mag, s.mag); this.sky.hour = s.hour; this.flags = new Set(s.flags); Object.assign(this.stats, s.stats); this.pickups.collected = s.col;
      this.boat.set.pos.set(s.boat[0], 0, s.boat[1]); this.boat.set.yaw = s.boat[2]; this.boat.set.sync();
      for (const k of SITES) { const q = s.sites[k.id]; if (q) this.sites[k.id] = { looted: new Set(q.l), key: q.k, cleared: q.c, level: q.v ?? 0, won: q.w ?? q.c }; }
      // sauvegarde d'avant les paliers : on déduit le palier des ruines déjà sécurisées
      const S = this.sites; this.tier = s.tier ?? (S.bunker.won ? 4 : S.wreck.won ? 3 : s.stats.built > 1 ? 2 : 1); this.contracts = s.con ?? [];
      for (const m of [...this.base.factory.grid.values()]) this.base.remove(m);
      this.base.tiles = new Set(s.tiles); this.base['rebuildDeck']();
      for (const m of s.mach as { y: MachineType; x: number; z: number; d: Dir; b: Stock; f: ItemId; c: number; h: number; t?: number; r?: ItemId | null; o?: ItemId[]; i?: ItemId | null }[]) { const n = this.base.add(m.y, m.x, m.z, m.d); if (n) Object.assign(n, { buf: m.b, filter: m.f, cores: m.c, hp: m.h, t: m.t ?? 0, pick: m.r ?? null, out: m.o ?? [], item: m.i ?? null }); }
      this.base.factory.stored = s.kj ?? 0; this.base.factory.off = new Set(s.off ?? []); this.relays.done = new Set(s.rel ?? []); this.at = s.at ?? null; this.hp0 = s.hp ?? 0; this.day = s.day ?? 0; this.raidNight = s.raid ?? -1;
      this.hasSave = true;
    } catch (e) { console.warn('sauvegarde illisible', e); }
  }

  // ------------------------------------------------------------------ boucle
  /** Avance la simulation ; séparé du rendu pour les tests automatisés. */
  update(dt: number) {
    const p = this.player, i = this.input;
    this.time += dt; this.started = true;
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
        if (best?.alt && i.hit('KeyG')) best.alt();
        if (best && i.hit('KeyE')) { best.use(); txt = null; }
      }
    }
    this.pickups.update(dt); if (!this.dungeon) this.relays.update();
    if (this.dungeon) { const r = this.dungeon.roomAt(p.pos); if (r >= 0) this.visited.add(r); }
    while (this.goal < GOALS.length && GOALS[this.goal].done(this)) { this.goal++; this.audio.play('loot', 0.7); }
    this.director(dt);
    this.ambience(dt);
    if (p.alive && (this.saveT -= dt) < 0) { this.saveT = 25; this.save(); }
    this.ui.update(dt, txt);
    i.endFrame();
  }

  raid(n: number) {
    const a = Math.random() * 6.28, m = this.base.machineTargets(); this.ui.toast('Drones corrompus en approche !', 'warn'); this.audio.play('alert');
    for (let i = 0; i < n; i++) { const e = this.spawn(this.tier >= 5 && i % 4 === 3 ? 'warden' : this.tier >= 4 && i % 3 === 2 ? 'voltdrone' : 'drone', new THREE.Vector3(Math.cos(a + i * 0.12) * 62, 7 + i * 0.7, Math.sin(a + i * 0.12) * 62), null); e.prey = m[Math.floor(Math.random() * m.length)] ?? null; e.provoke(); }
  }
  /** Le phare franchit un tiers de sa charge : la corruption réagit, ou l'océan se rallume. */
  beaconStage(k: number) {
    if (k < 3) { this.ui.toast(`Phare Hadal chargé à ${k === 1 ? 33 : 66} % : il attire la tempête`, 'warn', 'm_beacon'); this.sky.setStorm(1); if (this.mode === 'ocean') this.raid(9 + k * 3); return; }
    if (this.flags.has('beacon')) return;
    this.flags.add('beacon'); this.sky.setStorm(0); this.audio.play('loot'); this.player.shake = 1; this.ui.toast('Le phare Hadal est allumé ! Machines +25 %', 'good', 'm_beacon'); this.save();
    setTimeout(() => { if (this.paused) return; this.paused = true; this.input.release(); this.ui.closeInventory(true); this.ui.menu('light'); }, 4500);
  }
  /** Menaces dynamiques : raids nocturnes de drones, faune hostile en profondeur. */
  private director(dt: number) {
    if (this.mode !== 'ocean') return;
    const p = this.player, atBase = Math.hypot(p.pos.x, p.pos.z) < 120;
    if (this.sky.hour < 1 && this.raidNight === this.day) this.day++;
    if (this.sky.night > 0.8 && this.sky.hour > 20.5 && this.raidNight !== this.day && atBase && this.stats.built >= 2) {
      this.raidNight = this.day; this.raid(Math.min(10, 2 + Math.floor(this.stats.built / 6) + Math.floor(this.tier / 2)));
    }
    if ((this.wildT -= dt) < 0) {
      this.wildT = 9;
      for (const e of this.enemies) if (e.pos.distanceTo(p.pos) > 85) e.dispose();
      const wild = this.enemies.filter((e) => e.alive).length;
      if (p.headUnder && p.eye.y < -13 && Math.hypot(p.pos.x, p.pos.z) > 40 && wild < (p.eye.y < -35 ? 3 : 2)) {
        const a = Math.random() * 6.28, q = new THREE.Vector3(p.pos.x + Math.cos(a) * 30, p.pos.y, p.pos.z + Math.sin(a) * 30);
        q.y = Math.min(-5, Math.max(q.y, this.terrain.height(q.x, q.z) + 2.5));
        const e = this.spawn(this.tier >= 4 && q.y < -24 && Math.random() < 0.35 ? 'eel' : this.tier >= 4 && q.y < -40 && Math.random() < 0.45 ? 'stalker' : 'angler', q, null); e.wander = 18; e.home.lerp(p.pos, 0.5); e.home.y = Math.max(e.home.y, this.terrain.height(e.home.x, e.home.z) + 2);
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
    if (!d && S.storm > 0.75 && (this.strikeT -= dt) < 0) { this.strikeT = 5 + Math.random() * 12; this.flashK = 1; if (Math.hypot(p.pos.x, p.pos.z) < 160 && Math.random() < 0.6) this.base.strike(); setTimeout(() => a.play('explode', 0.55), 500 + Math.random() * 1500); }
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
    this.terrain.update(this.cam.position, under); if (!d) this.fauna.update(this.time, this.cam, under);
    if (!d) S.updateEnvironment(this.scene, dt);
    a.muffle(wet); a.loop('sea', !d && !under ? 0.14 + S.storm * 0.16 : 0); a.loop('wind', !d && !under ? 0.02 + S.storm * 0.16 : 0); a.loop('rain', !d && !under ? S.storm * 0.09 : 0); a.loop('deep', wet || d ? 0.32 : 0); a.loop('hum', d ? 0.05 : 0, 52 + Math.sin(this.time * 0.4) * 3);
    if ((p.o2 < 15 && under) || p.hp < 25) { if ((this.beatT -= dt) < 0 && p.alive) { this.beatT = 0.85; a.play('beat'); } }
  }
  /** Quatre lumières ponctuelles réelles, réattribuées en fondu aux lampes les plus proches. */
  private updateLights(dt: number) {
    const c = this.cam.position, list = this.dungeon ? this.dungeon.lamps : this.oceanLamps;
    const near = list.filter((l) => l.power > 0 && (!this.dungeon || this.dungeon.sees(l.pos, 0))).map((l) => ({ l, d: l.pos.distanceTo(c) / Math.sqrt(l.power) })).sort((a, b) => a.d - b.d).slice(0, this.lampN).map((x) => x.l);
    const free = near.filter((l) => !this.pool.some((p) => p.lamp === l));
    for (const p of this.pool) {
      if (!p.l.visible) { p.lamp = null; continue; }
      const keep = p.lamp && near.includes(p.lamp);
      p.k += ((keep ? 1 : 0) - p.k) * damp(keep ? 6 : 14, dt);
      if (!keep && p.k < 0.03) { p.lamp = free.shift() ?? null; if (p.lamp) { p.l.position.copy(p.lamp.pos); } }
      if (p.lamp) { p.l.color.copy(p.lamp.color); p.l.intensity = p.k * (this.dungeon ? this.dungeon.glow(p.lamp, this.time) : p.lamp.power * (p.lamp.pos.y > 0 ? clamp(1.1 - this.sky.day, 0.1, 1) : 1)); } else p.l.intensity = 0;
    }
  }
  render(dt: number) {
    const S = this.sky.sun, d = this.dungeon;
    // ombre du soleil : une image sur deux ou trois suffit, aucune quand il n'éclaire plus
    S.shadow.autoUpdate = false; const cast = !d && S.intensity > 0.015 && (this.tick++ % this.shadowEvery === 0 || this.castAt.distanceToSquared(S.target.position) > 1); if (cast) { S.shadow.needsUpdate = true; this.castAt.copy(S.target.position); }
    this.sky.dome.visible = this.pipe.mode === 0; // sous l'eau, le ciel n'est vu qu'à travers la surface
    this.scene.updateMatrixWorld(); this.batch.update(this.scene, this.cam, cast, d ? this.closed : this.drowned);
    this.pipe.render(this.scene, this.cam, this.dungeon ? null : this.ocean, this.overlay, this.weapons.scene, this.weapons.cam, dt);
  }
  private closed = (s: THREE.Sphere) => !this.dungeon!.sees(s.center);
  private drowned = (s: THREE.Sphere) => drowned(this.cam.position, this.pipe.mode === 1, s.center.distanceTo(this.cam.position) - s.radius, s.center.y + s.radius);
  /** Caméra de menu : lent travelling autour de la plateforme. */
  idle(dt: number) {
    dt = Math.min(dt, 0.034);
    this.time += dt; this.ocean.update(dt, this.cam.position); this.base.update(dt); this.boat.update(dt); this.relays.update(); this.pickups.update(dt); this.combat.update(dt); this.fx.update(dt, this.cam.position);
    this.fade = Math.max(0, this.fade - dt); this.pipe.fx.uFade.value = this.fade;
    const a = 0.75 + Math.sin(this.time * 0.03) * 0.35, R = 24;
    this.cam.position.set(Math.cos(a) * R, 4.6 + Math.sin(this.time * 0.2) * 0.4, Math.sin(a) * R); this.cam.lookAt(-7, 2.2, -1); this.cam.updateMatrixWorld();
    this.sky.update(dt * 0.3, this.cam.position, 0); this.sky.updateEnvironment(this.scene, dt); this.terrain.update(this.cam.position, false);
    this.pipe.mode = 0; this.pipe.fx.uExp.value = lerp(1.75, 0.92, this.sky.day); this.scene.environmentIntensity = 0.75; this.updateLights(dt);
    this.weapons.scene.visible = false; this.input.endFrame();
  }
  /** `real` : durée réelle de l'image, `dt` étant plafonné pour la simulation. */
  frame(dt: number, real = dt) {
    if (this.paused && this.ui.filming) return;
    if (this.paused) { if (this.time === 0 || this.menuCam) { this.menuCam = true; this.idle(dt); } }
    else { this.menuCam = false; this.weapons.scene.visible = true; if (this.ui.blocking) { if (this.input.hit('Tab') || this.input.hit('Escape')) { this.ui.closeInventory(); this.input.pressed.clear(); } } this.update(dt); }
    // en pause, l'image est fixe : inutile de la recalculer
    if (this.paused && !this.menuCam) { if (this.still++ > 3) return; } else this.still = 0;
    this.render(dt);
    this.ui.meter(real, this.meter, this.pipe.scale);
    if (this.autoRes) {
      if (this.auto.frame(real) !== null) this.resize();
      if (this.auto.struggling && this.level > 0) { this.setQuality(this.level - 1, false); this.ui.toast(`Qualité abaissée pour rester fluide (${['basse', 'moyenne'][this.level]})`); }
    }
  }
  autoRes = true; private menuCam = true;
  registerBoth() { this.addToBoth(this.player.target); }
}
export { WEAPONS };
