import { exportCode, importCode, onDisk, toGitHub } from '../core/saves';
import type { Game } from '../Game';
import { BUILD, BUILD_CATS } from '../base/Base';
import { BEACON, FILTERS, makings, OUT_MAX, STORE, type Machine, type MachineType } from '../base/factory';
import { entries, itemIcon, ITEMS, type Inventory, type ItemId, type Stock } from '../items';
import { contractHave, MAX_TIER, RECIPES, recipeCost, recipeTier, TIERS, type Category, type Recipe } from '../progress';
import { RELAYS, SITES, siteName } from '../world/layout';
import { ico, iconSheet } from './icons';
import { clamp } from '../core/util';

/** Pastilles illustrées « possédé / requis » ; le survol indique où trouver l'objet. */
const cost = (c: Stock, inv: Inventory) => `<span class="chips">${entries(c).map(([k, n]) => `<span class="chip ${inv.count(k) >= n ? '' : 'no'}" data-item="${k}" title="${ITEMS[k].name}">${ico(itemIcon(k))}<span>${Math.min(inv.count(k), 9999)}<small>/${n}</small></span></span>`).join('')}</span>`;
const give = (c: Stock) => `<span class="chips">${entries(c).map(([k, n]) => `<span class="chip" data-item="${k}" title="${ITEMS[k].name}">${ico(itemIcon(k))}<span>×${n}</span></span>`).join('')}</span>`;
const buildIcon = (id: string) => (id === 'tile' ? 'tile' : 'm_' + id);
const kw = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',').replace('-', '−');
type Tab = 'craft' | 'research' | 'jobs' | 'power';
const CATS: Category[] = ['Équipement', 'Énergie', 'Armes', 'Consommables', 'Composants', 'Bateau'];
interface FishInfo { state: string; depth: number; max: number; tension: number; zone: string; name?: string; luck: number; }

export class Hud {
  blocking = false;
  private e: Record<string, HTMLElement> = {};
  private ctx: CanvasRenderingContext2D;
  private hitA = 0; private dirA = 0; private buildKey = ''; private lastToast = ''; private lastToastT = 0;
  private cache = new Map<string, string>();
  private tab: Tab = 'craft'; private unlocked = 0; private invKey = ''; private held = false; private machine: Machine | null = null;

  constructor(private g: Game, root: HTMLElement) {
    root.innerHTML = `
    <div class="hud" data-e="hud">
      <div class="cross" data-e="cross"><i></i><i></i><i></i><i></i></div><div class="hit" data-e="hit"></div><div class="dmgdir" data-e="dir"></div>
      <div class="prompt" data-e="prompt"><kbd>E</kbd><span data-e="ptxt"></span></div>
      <div class="goal"><div class="t">Objectif</div><div class="d" data-e="goal"></div></div>
      <div class="clock"><div data-e="clock"></div><div data-e="where"></div></div>
      <div class="toasts" data-e="toasts" role="status"></div>
      <div class="boss" data-e="boss"><span data-e="bname"></span><i><b data-e="bbar"></b></i></div>
      <div class="vitals"><canvas class="sonar" data-e="sonar" width="296" height="296"></canvas><div class="bars">
        ${[['o2', 'Oxygène', 'var(--cyan)'], ['en', 'Énergie', 'var(--amber)'], ['hp', 'Santé', 'var(--red)']].map(([k, n, c]) => `<div class="bar" data-e="${k}" style="--c:${c}"><span>${n}</span><i><b data-e="${k}b"></b></i><span data-e="${k}t"></span></div>`).join('')}
      </div></div>
      <div class="weapon"><div class="pic" data-e="wpic"></div><div class="n" data-e="wname"></div><div class="a" data-e="ammo"></div><div class="r"><b data-e="rel"></b></div></div>
      <div class="fish" data-e="fish"><div class="row"><span data-e="fst"></span><span data-e="fdp"></span></div><div class="ten"><b data-e="ften"></b></div><div class="h" data-e="fh"></div></div>
      <div class="helm" data-e="helm"><span><b data-e="kn"></b> nœuds</span><span>Fond <b data-e="fond"></b> m</span><span><kbd>V</kbd> sonar</span><span><kbd>E</kbd> quitter la barre</span></div>
      <div class="buildbar" data-e="build"></div>
    </div>
    <div class="fps" data-e="fps"></div>
    <div class="panel" data-e="inv"></div>
    <video class="film" data-e="film" muted playsinline loop preload="none" aria-hidden="true"></video>
    <div class="panel menu" data-e="menu"></div>
    <button class="skip" data-e="skip"><span>Appuyez sur une touche pour passer</span></button>
    <div class="load" data-e="load"><span>Mise à l’eau…</span><i><b data-e="lbar"></b></i></div>`;
    root.querySelectorAll<HTMLElement>('[data-e]').forEach((x) => (this.e[x.dataset.e!] = x));
    root.style.setProperty('--icons', iconSheet()); this.bindInv();
    this.ctx = (this.e.sonar as HTMLCanvasElement).getContext('2d')!;
  }
  private txt(k: string, v: string) { if (this.cache.get(k) !== v) { this.cache.set(k, v); this.e[k].innerHTML = v; } }
  private vis(k: string, on: boolean, d = 'block') { const v = on ? d : 'none'; if (this.e[k].style.display !== v) this.e[k].style.display = v; }
  progress(p: number) { this.e.lbar.style.width = p * 100 + '%'; }
  loaded() { this.e.load.style.opacity = '0'; setTimeout(() => this.e.load.remove(), 900); }

  toast(msg: string, kind: '' | 'good' | 'warn' = '', icon = '') {
    const now = performance.now();
    if (msg === this.lastToast && now - this.lastToastT < 2500) return;
    this.lastToast = msg; this.lastToastT = now;
    const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = msg; if (icon) d.insertAdjacentHTML('afterbegin', ico(icon));
    this.e.toasts.append(d); while (this.e.toasts.children.length > 5) this.e.toasts.firstChild!.remove();
    setTimeout(() => d.remove(), 3800);
  }
  hitmarker(kill: boolean) { if (kill || this.hitA < 0.6) this.g.audio.play(kill ? 'kill' : 'hit'); this.hitA = 1; this.e.hit.style.color = kill ? 'var(--red)' : 'var(--ink)'; }
  damageFrom(a: number) { this.dirA = 1; this.e.dir.style.transform = `rotate(${-a}rad)`; }
  boss(n: string | null, f = 1) { this.vis('boss', !!n); if (n) { this.txt('bname', n); this.e.bbar.style.transform = `scaleX(${f})`; } }
  fishing(i: FishInfo | null) {
    this.vis('fish', !!i); if (!i) return;
    this.e.fish.classList.toggle('bite', i.state === 'bite');
    const st: Record<string, [string, string]> = {
      idle: ['Treuil prêt', '<b>Clic</b> : lancer le grappin · <kbd>E</kbd> quitter'],
      lowering: ['Descente…', '<b>Clic</b> : arrêter à cette profondeur · <b>clic droit</b> : descendre plus vite'],
      waiting: ['En attente d’une touche', i.luck ? 'Banc détecté à proximité · <b>molette</b> : remonter' : 'Rapprochez-vous d’un banc (sonar) pour des touches plus rapides'],
      bite: ['TOUCHE !', '<b>Cliquez</b> pour ferrer'],
      reeling: [i.name ?? '', '<b>Clic maintenu / molette haut</b> : remonter · <b>clic droit</b> : relâcher'],
    };
    this.txt('fst', st[i.state][0]); this.txt('fh', st[i.state][1]);
    this.txt('fdp', `${i.zone} · ${i.depth.toFixed(0)} / ${i.max.toFixed(0)} m`); this.e.ften.style.left = clamp(i.tension / 1.1, 0, 1) * 100 + '%';
  }
  build(sel: number | null, inv: Inventory) {
    this.vis('build', sel !== null); this.e.hud.classList.toggle('building', sel !== null); if (sel === null) return;
    const b = BUILD[sel], key = sel + JSON.stringify(inv.items);
    if (key === this.buildKey) return; this.buildKey = key;
    const locked = b.tier > this.g.tier;
    this.e.build.innerHTML = `<div class="sel ${locked ? 'lock' : ''}">${ico(buildIcon(b.id), 'xl')}<div><strong>${b.name}</strong>${b.kw ? `<em class="${b.kw > 0 ? 'plus' : ''}">${b.kw > 0 ? '+' : '−'}${('' + Math.abs(b.kw)).replace('.', ',')} kW</em>` : ''}<p>${b.desc}</p>${locked ? `<p class="need">Se débloque au palier ${b.tier} : ${TIERS[b.tier - 1].name}</p>` : cost(b.cost, inv)}</div></div>
      <div class="cats"><kbd>T</kbd>${BUILD_CATS.map((c) => `<span class="${c === b.cat ? 'on' : ''}">${c}</span>`).join('')}</div>
      <div class="l">${BUILD.filter((x) => x.cat === b.cat).map((x, i) => `<span class="${x === b ? 'on' : ''} ${x.tier > this.g.tier ? 'lock' : ''}">${ico(buildIcon(x.id))}${x.tier > this.g.tier ? `<b>P${x.tier}</b>` : i < 9 ? `<b>${i + 1}</b>` : ''}</span>`).join('')}</div>
      <div class="help"><kbd>Molette</kbd> choisir · <kbd>T</kbd> catégorie · <kbd>R</kbd> tourner · <kbd>Clic</kbd> poser · <kbd>X</kbd> démonter · <kbd>B</kbd> fermer</div>`;
  }

  // ------------------------------------------------------------------ panneau Tab : soute, fabrication, recherche, contrats
  openMachine(m: Machine) { this.openInventory(); this.machine = m; this.drawInv(true); }
  openInventory(tab?: Tab) { this.machine = null; if (tab) this.tab = tab; this.unlocked = 0; this.blocking = true; this.g.input.release(); this.e.inv.classList.add('on'); this.drawInv(true); }
  /** silent : sans reprendre la souris (on passe à un autre menu). */
  closeInventory(silent = false) { if (!this.blocking) return; this.blocking = false; this.machine = null; this.e.inv.classList.remove('on'); if (!silent) void this.g.input.capture(); }
  /** Un seul écouteur délégué : le contenu est redessiné quand la soute change. */
  private bindInv() {
    const p = this.e.inv, g = this.g;
    p.addEventListener('pointerdown', () => (this.held = true)); addEventListener('pointerup', () => setTimeout(() => (this.held = false)));
    p.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!b || b.disabled) return;
      const d = b.dataset;
      if ('close' in d) return this.closeInventory();
      if ('ok' in d) this.unlocked = 0;
      if (d.tab) this.tab = d.tab as Tab;
      const m = this.machine;
      if (m) { if (d.make !== undefined) g.base.setRecipe(m, (d.make || null) as ItemId | null); if ('load' in d) g.base.loadMachine(m); if ('take' in d) g.base.collect(m); if ('all' in d) { let n = 0; for (const o of g.base.factory.grid.values()) if (o.type === m.type && o !== m) { g.base.setRecipe(o, m.type === 'smelter' ? m.pick : m.filter); n++; } this.toast(`Réglage copié sur ${n} machine${n > 1 ? 's' : ''}`, 'good'); } }
      if (d.craft) g.craft(d.craft, +(d.n ?? 1));
      if (d.use) g.consume(d.use as ItemId);
      if (d.claim) g.claim(+d.claim);
      if (d.swap) g.swapContract(+d.swap);
      if (d.power) { const o = g.base.factory.off, k = d.power as MachineType; if (!o.delete(k)) o.add(k); g.audio.play('click'); }
      if ('research' in d && g.research()) this.unlocked = g.tier;
      this.drawInv(!!d.tab);
    });
    p.addEventListener('pointerover', (e) => {
      const k = (e.target as HTMLElement).closest<HTMLElement>('[data-item]')?.dataset.item as ItemId | undefined, t = p.querySelector('.tip');
      if (k && t) t.innerHTML = `${ico(itemIcon(k))}<span><strong>${ITEMS[k].name}</strong><br>${ITEMS[k].from}</span>`;
    });
  }
  /** Disponible, puis verrouillé (par palier), puis acquis. */
  private order(r: Recipe) { const g = this.g, lv = r.upgrade ? g.upgrades[r.upgrade] : 0, t = recipeTier(r, lv); return (r.max && lv >= r.max) || (r.weapon && g.weapons.owned.has(r.weapon)) ? 99 : t > g.tier ? t : 0; }
  /** L'atelier d'une arme n'apparaît qu'une fois l'arme obtenue. */
  private known(r: Recipe) { return !r.needs || this.g.weapons.owned.has(r.needs); }
  private rank(c: Category) { return Math.min(1, ...RECIPES.filter((r) => r.cat === c && this.known(r)).map((r) => this.order(r))); }
  private card(r: Recipe) {
    const g = this.g, inv = g.inv, lv = r.upgrade ? g.upgrades[r.upgrade] : 0, max = (!!r.max && lv >= r.max) || (!!r.weapon && g.weapons.owned.has(r.weapon));
    const need = recipeTier(r, lv), locked = !max && need > g.tier, c = recipeCost(r, lv), can = !max && !locked && inv.has(c), pips = r.max && r.max > 1 && r.max < 10;
    const five = r.gives && !locked && inv.has(Object.fromEntries(entries(c).map(([k, n]) => [k, n * 5])));
    return `<div class="card ${locked ? 'lock' : ''} ${max ? 'max' : ''} ${can ? 'can' : ''}">${ico(r.icons?.[Math.min(lv, r.icons.length - 1)] ?? r.icon, 'xl')}<div class="tx"><strong>${r.name}</strong>${pips ? `<span class="pips" title="Niveau ${lv} sur ${r.max}">${Array.from({ length: r.max! }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span>` : r.id === 'mastery' && lv ? `<em>niveau ${lv}</em>` : ''}<p>${r.levels ? r.levels[Math.min(lv, r.levels.length - 1)] : r.desc}</p>
      ${max ? '<p class="ok">Acquis</p>' : locked ? `<p class="need">${lv ? `Niveau ${lv + 1} au` : 'Se débloque au'} palier ${need} : ${TIERS[need - 1].name}</p>` : `<div class="row">${cost(c, inv)}<span class="act">${five ? `<button data-craft="${r.id}" data-n="5">×5</button>` : ''}<button data-craft="${r.id}" ${can ? '' : 'disabled'}>${r.upgrade && lv ? 'Améliorer' : 'Fabriquer'}</button></span></div>`}</div></div>`;
  }
  /** Tout ce que débloque un palier : machines, recettes, niveaux suivants. */
  private unlocks(t: number) {
    const out: [string, string][] = BUILD.filter((b) => b.tier === t).map((b) => [buildIcon(b.id), b.name]);
    for (const r of RECIPES) for (let l = 0; l < (r.step ? r.max ?? 1 : 1); l++) if (recipeTier(r, l) === t && (l === 0 || r.tier + (r.step ?? 0) * l === t)) out.push([r.icons?.[l] ?? r.icon, l ? `${r.name} ${l + 1}` : r.name]);
    return out.map(([i, n]) => `<span class="un">${ico(i, 'lg')}<span>${n}</span></span>`).join('');
  }
  private research() {
    const g = this.g;
    return `<p class="lead">Chaque palier débloque de nouvelles machines, armes et améliorations. Livrez les matériaux demandés pour avancer.</p>${TIERS.map((t, i) => {
      const n = i + 1, done = n <= g.tier, next = n === g.tier + 1, won = g.siteWon(t.site), sig = SITES.filter((s) => s.tier === n && n > 1);
      const have = entries(t.cost).reduce((s, [k, q]) => s + Math.min(1, g.inv.count(k) / q), 0) / Math.max(1, entries(t.cost).length);
      return `<div class="tier ${done ? 'done' : next ? 'next' : 'far'}"><div class="num">${n}</div><div class="bd"><strong>${t.name}</strong><em>${done ? 'Débloqué' : next ? `${Math.round(have * 100)} % réuni` : ''}</em><p>${t.desc}</p><div class="uns">${this.unlocks(n)}</div>
        ${sig.length ? `<p class="sig">Révèle au sonar : ${sig.map((s) => `${s.name} (${-s.y} m)`).join(', ')}</p>` : ''}
        ${done ? '' : `<div class="row">${cost(t.cost, g.inv)}${next ? `<button class="main" data-research ${g.canResearch() ? '' : 'disabled'}>Débloquer le palier ${n}</button>` : ''}</div>${t.site ? `<p class="${won ? 'ok' : 'need'}">${won ? 'Réacteur sécurisé' : 'Réacteur à sécuriser'} : ${siteName(t.site)}</p>` : ''}`}</div></div>`;
    }).join('')}`;
  }
  /** Tableau électrique : bilan, réserve, interrupteurs, relais, phare. */
  private power() {
    const g = this.g, f = g.base.factory, n = new Map<MachineType, number>(); for (const m of f.grid.values()) n.set(m.type, (n.get(m.type) ?? 0) + 1);
    const rows = (plus: boolean) => BUILD.filter((b) => b.id !== 'tile' && n.has(b.id as MachineType) && (plus ? b.kw > 0 : b.kw < 0)).map((b) => {
      const id = b.id as MachineType, off = f.off.has(id), v = f.flow[id] ?? 0;
      return `<div class="pw ${off ? 'off' : ''}">${ico(buildIcon(id), 'lg')}<div><strong>${b.name}</strong><em>×${n.get(id)}</em></div><b class="${plus ? 'plus' : ''}">${off ? 'coupé' : `${v > 0 ? '+' : ''}${kw(v)} kW`}</b><button data-power="${id}" aria-pressed="${!off}">${off ? 'Allumer' : 'Couper'}</button></div>`;
    }).join('');
    const fill = f.capacity ? f.stored / f.capacity : 0, bal = f.supply - f.demand, left = f.net < -0.05 ? `vide dans ${Math.ceil(f.stored / -f.net)} s` : f.net > 0.05 ? `pleine dans ${Math.ceil((f.capacity - f.stored) / f.net)} s` : '', bc = g.base.beacon, done = g.relays.done.size;
    return `<div class="gauges"><div><span>Production</span><b class="plus">${kw(f.supply)} kW</b></div><div><span>Consommation</span><b>${kw(f.demand)} kW</b></div><div><span>Bilan</span><b class="${bal >= 0 ? 'plus' : 'minus'}">${bal > 0 ? '+' : ''}${kw(bal)} kW</b></div><div><span>Cadence des machines</span><b class="${f.ratio < 0.99 ? 'minus' : ''}">${Math.round(f.ratio * 100)} %</b></div></div>
      <div class="card pwc">${ico('m_accu', 'xl')}<div class="tx"><strong>Réserve</strong><em>${left}</em><div class="prog"><b style="transform:scaleX(${fill})"></b><span>${Math.floor(f.stored)} / ${f.capacity} kJ</span></div><p>${f.capacity ? `Chaque accumulateur ajoute ${STORE.accu} kJ. Les tours Tesla, le dôme et la borne puisent dedans.` : 'Aucun accumulateur : le surplus est perdu. Construisez-en un avec [B], catégorie Énergie.'}</p></div></div>
      ${bc ? `<div class="card pwc can">${ico('m_beacon', 'xl')}<div class="tx"><strong>Phare Hadal</strong><em>${bc.t >= BEACON ? 'allumé' : f.flow.beacon ? `absorbe ${kw(-f.flow.beacon)} kW` : 'se charge dès que la réserve est pleine'}</em><div class="prog"><b style="transform:scaleX(${bc.t / BEACON})"></b><span>${kw(bc.t / 1000)} / ${BEACON / 1000} MJ</span></div></div></div>` : ''}
      <div class="cols"><div><h3>Production</h3>${rows(true) || '<p class="lead">Rien ne produit.</p>'}</div><div><h3>Consommation</h3>${rows(false) || '<p class="lead">Rien ne consomme.</p>'}</div></div>
      <h3>Bouées-relais : ${done}/${RELAYS.length} en ligne, +${g.relays.power} kW</h3><p class="lead">Réparez-les en mer (carrés bleus au sonar) : elles envoient leur courant à la base. Le réseau complet ajoute 30 kW.</p>
      <div class="rels">${RELAYS.map((r) => { const ok = g.relays.done.has(r.id), lock = r.tier > g.tier; return `<div class="rel ${ok ? 'on' : lock ? 'lock' : ''}">${ico('relay', 'lg')}<span><strong>Relais ${r.id + 1}</strong><br>${ok ? `+${r.kw} kW` : lock ? `Palier ${r.tier}` : `${Math.round(Math.hypot(r.x - g.player.pos.x, r.z - g.player.pos.z))} m · +${r.kw} kW`}</span></div>`; }).join('')}</div>`;
  }
  // ------------------------------------------------------------------ panneau d'une machine : recette, stocks, production
  private machineState(m: Machine): [string, string] {
    const f = this.g.base.factory, l = makings(m.type), r = l.find((x) => x.key === (m.type === 'smelter' ? m.pick : m.filter));
    if (f.off.has(m.type)) return ['Coupée au tableau électrique', 'warn'];
    if (!f.ratio) return ['Pas de courant : construisez un houlomoteur', 'warn'];
    if (m.item) return [f.ratio < 0.99 ? `En marche, ralentie à ${Math.round(f.ratio * 100)} % par manque de courant` : 'En marche', f.ratio < 0.99 ? 'warn' : 'ok'];
    if (m.out.length >= OUT_MAX) return ['Sortie pleine : récupérez la production', 'warn'];
    return [r ? `Attend ${entries(r.in).filter(([k, n]) => (m.buf[k] ?? 0) < n).map(([k, n]) => `${n - (m.buf[k] ?? 0)} × ${ITEMS[k].name}`).join(' et ')}` : 'Attend de la matière à fondre', ''];
  }
  private machineView(m: Machine) {
    const g = this.g, inv = g.inv, smelt = m.type === 'smelter', cur = smelt ? m.pick : m.filter, l = makings(m.type), b = BUILD.find((x) => x.id === m.type)!, same = [...g.base.factory.grid.values()].filter((o) => o.type === m.type).length;
    const copy = same > 1 ? `<button data-all>Copier ce réglage sur ${same > 2 ? `les ${same - 1} autres` : 'l’autre'}</button>` : '';
    const head = (st: string, c: string) => `<header>${ico('m_' + m.type, 'xl')}<div><h2>${b.name}</h2><p class="${c}" role="status">${st}</p></div><button data-close class="x">Fermer (Tab)</button></header>`;
    if (m.type === 'sorter') return `<div class="mach">${head(`${ITEMS[m.filter].name} va tout droit, le reste part sur les côtés`, '')}<div class="body"><h3>Objet à laisser passer</h3><div class="picks">${FILTERS.map((k) => `<button data-make="${k}" class="${k === cur ? 'on' : ''}" aria-pressed="${k === cur}">${ico(itemIcon(k), 'lg')}<span>${ITEMS[k].name}</span></button>`).join('')}</div>${copy}</div></div>`;
    const run = m.item && l.find((r) => r.key === m.item), need = g.base.factory.needs(m), out: Stock = {}; for (const k of m.out) out[k] = (out[k] ?? 0) + 1;
    const qty = (s: string, x: string, k: ItemId) => `<span class="chip" data-item="${k}" title="${ITEMS[k].name}">${ico(itemIcon(k))}<span>${s}<small>${x}</small></span></span>`;
    const card = (key: string, ic: string, name: string, desc: string, c: Stock | null, tier = 1) => { const lock = tier > g.tier, on = (cur ?? '') === key; return `<button data-make="${key}" class="${on ? 'on' : ''}" aria-pressed="${on}" ${lock ? 'disabled' : ''}>${ico(ic, 'xl')}<span class="tx"><strong>${name}</strong><span>${lock ? `Palier ${tier} : ${TIERS[tier - 1].name}` : desc}</span>${c ? cost(c, inv) : ''}</span>${on ? '<em>Choisie</em>' : ''}</button>`; };
    const sec = (v: number) => (v / g.base.factory.boost).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `<div class="mach">${head(...this.machineState(m))}<div class="flow"><div><span>Dans la machine</span><div class="chips">${entries(need).map(([k, n]) => qty('' + (m.buf[k] ?? 0), '/' + n, k)).join('')}</div><button data-load ${g.base.canLoad(m) ? '' : 'disabled'}>Charger depuis la soute</button></div>
      <div class="mid"><span>${run ? ITEMS[run.out].name : 'À l’arrêt'}</span><div class="prog"><b data-prog></b></div></div>
      <div><span>Production</span><div class="chips">${entries(out).map(([k, n]) => qty('' + n, '/' + OUT_MAX, k)).join('') || '<small>Rien pour l’instant</small>'}</div><button class="main" data-take ${m.out.length ? '' : 'disabled'}>Récupérer</button></div></div>
      <div class="body"><h3>Recette</h3><div class="makes">${smelt ? card('', 'm_smelter', 'Tout fondre', 'Accepte ferraille, plastique et pièces, dans cet ordre', null) : ''}${l.map((r) => card(r.key, itemIcon(r.out), `${ITEMS[r.out].name}${r.n > 1 ? ` ×${r.n}` : ''}`, `${sec(r.time)} s · ${Math.round((60 * r.n * g.base.factory.boost) / r.time)} par minute`, r.in, r.tier)).join('')}</div>
      <p class="lead">${smelt ? 'Avec une recette choisie, la fonderie refuse le reste : placez un trieur devant elle si son convoyeur transporte un mélange.' : 'Changer de recette rend les matières déjà chargées.'} Dehors, <kbd>G</kbd> récupère et recharge sans ouvrir ce panneau.</p>${copy}</div></div>`;
  }
  private jobs() {
    const g = this.g;
    return `<p class="lead">Des équipages vous paient en fragments de données et en matériel rare. Trois contrats à la fois, sans limite de temps. Honorés : ${g.stats.contracts}.</p>${g.contracts.map((c, i) => {
      const h = contractHave(c, g.stats, (k) => g.inv.count(k), g.base.factory.stored), ic = c.item ? itemIcon(c.item) : { kills: 'drone', caught: 'hook', cleared: 'site_wreck', energy: 'm_accu' }[c.kind as string]!;
      const t = c.item ? `Livrer ${c.n} × ${ITEMS[c.item].name}` : { kills: `Abattre ${c.n} ennemis`, caught: `Remonter ${c.n} prises au treuil`, cleared: 'Sécuriser un réacteur, même déjà visité', energy: `Fournir ${c.n} kJ depuis vos accumulateurs` }[c.kind as string];
      return `<div class="card job ${h >= c.n ? 'can' : ''}">${ico(ic, 'xl')}<div class="tx"><strong>${t}</strong><em>${c.who}</em><div class="prog"><b style="transform:scaleX(${h / c.n})"></b><span>${h} / ${c.n}</span></div><div class="row"><span class="rw">Récompense ${give(c.reward)}</span><span class="act"><button data-swap="${i}">Remplacer</button><button class="main" data-claim="${i}" ${h >= c.n ? '' : 'disabled'}>${c.item || c.kind === 'energy' ? 'Livrer' : 'Encaisser'}</button></span></div></div></div>`;
    }).join('')}`;
  }
  private drawInv(top = false) {
    const g = this.g, inv = g.inv, own = entries(inv.items).filter(([, n]) => n > 0), old = this.e.inv.querySelector('.body')?.scrollTop ?? 0;
    this.invKey = this.stateKey();
    if (this.machine) {
      const p = this.e.inv, foc = (document.activeElement as HTMLElement | null)?.closest?.('.mach button') as HTMLElement | null, sel = foc && Object.keys(foc.dataset).map((k) => `[data-${k}${foc.dataset[k] ? `="${foc.dataset[k]}"` : ''}]`).join('');
      p.innerHTML = this.machineView(this.machine); if (!top) p.querySelector('.body')!.scrollTop = old; if (sel) p.querySelector<HTMLElement>('.mach button' + sel)?.focus({ preventScroll: true }); this.machineProg(); return;
    }
    if (this.unlocked) {
      const t = this.unlocked, sig = SITES.filter((s) => s.tier === t);
      this.e.inv.innerHTML = `<div class="unlock"><p>Palier ${t}</p><h2>${TIERS[t - 1].name}</h2><div class="uns">${this.unlocks(t)}</div>${sig.length ? `<p class="sig">Nouveau signal au sonar : ${sig.map((s) => `${s.name} (${-s.y} m)`).join(', ')}</p>` : ''}<button class="main" data-ok>Continuer</button></div>`;
      return;
    }
    const ready = g.contracts.filter((c) => g.contractDone(c)).length, order = Object.keys(ITEMS);
    const body = this.tab === 'craft' ? [...CATS].sort((a, b) => this.rank(a) - this.rank(b)).map((c) => `<h3>${c}</h3><div class="cards">${RECIPES.filter((r) => r.cat === c && this.known(r)).sort((a, b) => this.order(a) - this.order(b)).map((r) => this.card(r)).join('')}</div>`).join('') : this.tab === 'research' ? this.research() : this.tab === 'power' ? this.power() : this.jobs();
    this.e.inv.innerHTML = `<div class="inv"><section class="hold"><h2>Soute</h2><div class="slots">${own.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([k, n]) => (ITEMS[k].use ? `<button class="slot" data-use="${k}" data-item="${k}" title="Utiliser ${ITEMS[k].use}">` : `<div class="slot" data-item="${k}">`) + `${ico(itemIcon(k))}<b>${n}</b><span>${ITEMS[k].name}</span>${ITEMS[k].use ? `<em>${ITEMS[k].use}</em></button>` : '</div>'}`).join('') || '<p class="lead">Vide. Les débris flottants autour de la base sont un bon début.</p>'}</div><div class="tip"><span>Survolez un objet pour savoir où le trouver.</span></div></section>
      <section class="work"><nav>${([['craft', 'Fabrication', ''], ['research', 'Recherche', g.canResearch() ? '!' : `${g.tier}/${MAX_TIER}`], ['power', 'Énergie', g.base.factory.ratio < 0.99 ? '!' : ''], ['jobs', 'Contrats', ready ? '' + ready : '']] as const).map(([k, n, b]) => `<button data-tab="${k}" class="${this.tab === k ? 'on' : ''}">${n}${b ? `<small class="${b.includes('/') ? '' : 'hot'}">${b}</small>` : ''}</button>`).join('')}<button data-close class="x">Fermer (Tab)</button></nav><div class="body">${body}</div></section></div>`;
    const el = this.e.inv.querySelector<HTMLElement>('.body')!, nx = el.querySelector<HTMLElement>('.tier.next');
    if (!top) el.scrollTop = old; else if (nx && g.tier > 1) el.scrollTop = nx.offsetTop - el.offsetTop - 8;
  }
  private machineProg() { const m = this.machine!, b = this.e.inv.querySelector<HTMLElement>('[data-prog]'), r = m.item && makings(m.type).find((x) => x.key === m.item); if (b) b.style.transform = `scaleX(${r ? clamp(m.t / r.time, 0, 1) : 0})`; }
  private stateKey() { const g = this.g, f = g.base.factory, m = this.machine; if (m) return JSON.stringify([m.buf, m.out, m.item, m.pick, m.filter, g.inv.items, g.tier, this.machineState(m)]); return JSON.stringify([g.inv.items, g.stats, g.tier, this.tab === 'power' ? [Math.round(f.supply), Math.round(f.stored / 5), [...f.off], Math.round((g.base.beacon?.t ?? 0) / 100)] : 0, this.tab === 'jobs' ? Math.round(f.stored / 20) : 0]); }

  /** La vidéo tourne derrière l'écran titre ; à l'ouverture du jeu, elle passe d'abord seule, en plein écran. */
  private film(on: boolean) {
    const v = this.e.film as HTMLVideoElement;
    if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) { v.classList.remove('on'); v.pause(); return; }
    if (!v.src) { // vidéo illisible : la vue du jeu en direct reste derrière le menu
      v.src = './assets/intro.webm'; v.onplaying = () => { if (this.e.menu.classList.contains('on')) v.classList.add('on'); };
      v.onerror = () => { v.classList.remove('on'); this.endOpening(); }; v.onended = () => { this.endOpening(); v.loop = true; void v.play().catch(() => {}); };
    }
    v.play().catch(() => this.endOpening());
  }
  opening() {
    let seen = false; try { seen = !!sessionStorage.getItem('deepdrift.vu'); sessionStorage.removeItem('deepdrift.vu'); } catch { /* sans importance */ }
    const v = this.e.film as HTMLVideoElement; if (seen || !v.src || v.error) return;
    v.loop = false; v.currentTime = 0; this.e.menu.classList.add('away'); this.e.skip.classList.add('on');
    this.e.skip.onclick = () => this.endOpening(); addEventListener('keydown', this.skipKey);
    v.classList.add('on'); setTimeout(() => { if (v.currentTime < 0.05) { v.classList.remove('on'); this.endOpening(); } }, 10000); // connexion trop lente : on n'attend pas
  }
  private skipKey = (e: KeyboardEvent) => { if (!e.ctrlKey && !e.altKey && !e.metaKey && !/^F\d/.test(e.key)) { e.preventDefault(); this.endOpening(); } };
  private endOpening() {
    if (!this.e.skip.classList.contains('on')) return;
    this.e.skip.classList.remove('on'); this.e.menu.classList.remove('away'); (this.e.film as HTMLVideoElement).loop = true; removeEventListener('keydown', this.skipKey);
    this.e.menu.querySelector<HTMLElement>('[data-go]')?.focus({ preventScroll: true });
  }
  /** Passer la partie d'une version du jeu à l'autre (page Claude, ordinateur). */
  private transfer() {
    const box = this.e.menu.querySelector<HTMLElement>('.move')!, g = this.g; box.classList.toggle('on'); if (!box.classList.contains('on')) return;
    box.innerHTML = `<p>${g.hasSave ? '<b>1.</b> Ici, copiez votre partie. <b>2.</b> Dans l’autre version du jeu, ouvrez ce même panneau et collez-la.' : 'Copiez votre partie depuis l’autre version du jeu, puis collez-la ici.'}</p>${g.hasSave ? '<button data-copy>Copier ma partie</button>' : ''}<label for="code">Partie à charger</label><textarea id="code" rows="3" spellcheck="false" autocomplete="off" placeholder="Collez ici le code, ou le contenu de deepdrift.json"></textarea><button data-paste>Charger cette partie</button><p class="note" role="status"></p>`;
    const ta = box.querySelector('textarea')!, say = (t: string) => (box.querySelector('.note')!.textContent = t), paste = box.querySelector<HTMLButtonElement>('[data-paste]')!, cp = box.querySelector<HTMLElement>('[data-copy]');
    if (cp) { const code = exportCode(); cp.onclick = async () => { const t = await code; try { await navigator.clipboard.writeText(t); say('Partie copiée.'); } catch { ta.value = t; ta.focus(); ta.select(); say('Copie automatique refusée : faites Ctrl + C, le code est sélectionné.'); } }; }
    ta.oninput = () => { delete paste.dataset.sure; paste.textContent = 'Charger cette partie'; };
    paste.onclick = async () => {
      if (!ta.value.trim()) { say('Collez d’abord le code dans le cadre.'); return; }
      if (g.hasSave && !paste.dataset.sure) { paste.dataset.sure = '1'; paste.textContent = 'Remplacer la partie d’ici ?'; return; }
      try { await importCode(ta.value); g.reload(Promise.resolve()); } catch { say('Ce code n’est pas une partie valide. Recopiez-le en entier.'); }
    };
  }
  /** Copie de la partie sur GitHub, version ordinateur seulement. */
  private github(say: (t: string) => void) {
    if (!onDisk) return;
    say('Partie sauvegardée dans le dossier « sauvegarde ». Envoi sur GitHub…');
    setTimeout(() => toGitHub().then(() => say('Partie sauvegardée dans le dossier « sauvegarde » et sur GitHub.'), (e) => { console.warn('GitHub', e.message); say('Partie sauvegardée dans le dossier « sauvegarde ». GitHub n’a pas répondu : nouvel essai à la prochaine sauvegarde.'); }), 300);
  }
  /** Vrai quand la vidéo cache entièrement la 3D : inutile de la calculer. */
  get filming() { const v = this.e.film as HTMLVideoElement; return this.e.skip.classList.contains('on') || v.classList.contains('on') && !v.paused && v.currentTime > 1.2; }
  menu(kind: 'start' | 'pause' | 'dead' | 'end' | 'light' | null, note = '') {
    const m = this.e.menu, g = this.g; m.classList.toggle('on', !!kind); this.e.hud.classList.toggle('on', !kind); this.film(kind === 'start');
    if (!kind) return;
    const T = {
      start: ['Deep<br>Drift', 'Une plateforme, un bateau, et huit ruines qui dorment sous la houle. Récupérez, automatisez, plongez.'],
      pause: ['Pause', 'La mer attend.'],
      dead: ['Perdu<br>en mer', 'Le courant vous a ramené à la base. Un dixième de vos matériaux a coulé.'],
      end: ['La mer<br>se calme', `Le Nexus s’est tu. ${g.stats.kills} créatures abattues, ${g.stats.caught} prises remontées, ${g.stats.built} constructions, ${g.stats.contracts} contrats. Mais l’orage gronde : récoltez la foudre et débloquez le palier 8, une centrale s’est réveillée à l’est.`],
      light: ['L’océan<br>rallumé', `Le phare Hadal perce la nuit. ${g.stats.kills} créatures abattues, ${g.stats.built} constructions, ${g.relays.done.size} relais en ligne. Les ruines se corrompent toujours : replongez, elles seront plus dures et mieux garnies.`],
    }[kind];
    m.innerHTML = `<div><h1>${T[0]}</h1><p class="sub">${T[1]}${matchMedia('(pointer: coarse)').matches ? '<br><br>Ce jeu se joue au clavier et à la souris, sur ordinateur.' : ''}</p><div class="b"><button class="main" data-go>${{ start: g.hasSave ? 'Continuer' : 'Prendre la mer', pause: 'Reprendre', dead: 'Se réveiller à la base', end: 'Continuer', light: 'Continuer' }[kind]}</button>${kind === 'start' ? (g.hasSave ? '<button data-new>Nouvelle partie</button>' : '') + '<button data-move>Transférer ma partie</button>' : '<button data-quit>Sauvegarder et retourner au menu</button>'}${kind === 'pause' ? '<button data-save>Sauvegarder</button>' : ''}</div><p class="note" data-note role="status">${note}</p><div class="move"></div>
      <div class="opts"><label for="q">Qualité</label><select id="q">${['Basse', 'Moyenne', 'Haute'].map((n, i) => `<option value="${i}" ${g.quality === i ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <label for="v">Volume</label><input id="v" type="range" min="0" max="1" step=".05" value="${g.volume}"><label for="s">Sensibilité</label><input id="s" type="range" min=".0006" max=".005" step=".0001" value="${g.player?.sens ?? 0.0021}"><label for="f">Images par seconde</label><input id="f" type="checkbox" ${g.meter ? 'checked' : ''}></div>
      <div class="keys">${([['ZQSD / WASD', 'se déplacer, piloter'], ['Souris', 'viser · clic : tirer · clic droit : épauler'], ['Espace / C', 'sauter, monter / descendre'], ['Maj', 'courir, nager vite, moteur à fond'], ['E', 'interagir'], ['R', 'recharger'], ['1 à 6 / molette', 'changer d’arme'], ['F', 'lampe torche'], ['B', 'construire · T : catégorie'], ['Tab', 'soute, fabrication, recherche, énergie, contrats'], ['G', 'récupérer et recharger une machine'], ['V', 'sonar'], ['H', 'se soigner']]).map(([k, d]) => `<div><kbd>${k}</kbd><span>${d}</span></div>`).join('')}</div></div>`;
    m.querySelector<HTMLElement>('[data-go]')!.onclick = () => g.resume();
    const FAIL = 'Ce navigateur refuse d’enregistrer : la partie sera perdue si vous fermez la page.', say = m.querySelector<HTMLElement>('[data-note]')!;
    const sv = m.querySelector<HTMLElement>('[data-save]'), qt = m.querySelector<HTMLElement>('[data-quit]');
    if (sv) sv.onclick = () => { const ok = g.save(); say.textContent = ok ? `Partie sauvegardée${g.dungeon ? ' : vous reprendrez devant le sas' : ''}.` : FAIL; if (ok) this.github((t) => (say.textContent = t)); };
    if (qt) qt.onclick = () => { const ok = g.toMenu(); this.e.menu.querySelector('[data-note]')!.textContent = ok ? 'Partie sauvegardée.' : FAIL; if (ok) this.github((t) => { const n = this.e.menu.querySelector('[data-note]'); if (n) n.textContent = t; }); };
    const mv = m.querySelector<HTMLElement>('[data-move]'); if (mv) mv.onclick = () => this.transfer();
    const n = m.querySelector<HTMLElement>('[data-new]');
    if (n) n.onclick = () => { if (n.dataset.sure) g.newGame(); else { n.dataset.sure = '1'; n.textContent = 'Effacer la sauvegarde ?'; } };
    m.querySelector<HTMLSelectElement>('#q')!.onchange = (e) => g.setQuality(+(e.target as HTMLSelectElement).value);
    m.querySelector<HTMLInputElement>('#f')!.onchange = (e) => g.setMeter((e.target as HTMLInputElement).checked);
    m.querySelector<HTMLInputElement>('#v')!.oninput = (e) => g.setVolume(+(e.target as HTMLInputElement).value);
    m.querySelector<HTMLInputElement>('#s')!.oninput = (e) => { g.player.sens = +(e.target as HTMLInputElement).value; };
  }

  private mt = 0; private mn = 0; private mw = 0;
  /** Compteur d'images par seconde (moyenne et image la plus lente sur une demi-seconde). */
  meter(dt: number, on: boolean, scale: number) {
    if (!on) { if (this.mt) { this.mt = this.mn = this.mw = 0; this.vis('fps', false); } return; }
    this.mt += dt; this.mn++; this.mw = Math.max(this.mw, dt); if (this.mt < 0.5) return;
    this.vis('fps', true); this.txt('fps', `${Math.round(this.mn / this.mt)} img/s · pire ${Math.round(this.mw * 1000)} ms · net ${Math.round(scale * 100)} %`); this.mt = 1e-6; this.mn = 0; this.mw = 0;
  }

  update(dt: number, prompt: string | null) {
    const g = this.g, p = g.player, w = g.weapons, d = w.def;
    this.vis('prompt', !!prompt, 'flex'); if (prompt) this.txt('ptxt', prompt);
    this.hitA = Math.max(0, this.hitA - dt * 5); this.dirA = Math.max(0, this.dirA - dt * 1.4); this.e.hit.style.opacity = '' + this.hitA; this.e.dir.style.opacity = '' + this.dirA;
    // réticule : s'écarte avec la dispersion, disparaît quand on épaule une arme à viseur
    const sight = w.current !== 'knife' && w.current !== 'arc'; this.e.cross.style.opacity = '' + (sight ? 0.9 * (1 - clamp(p.aim * 1.8, 0, 1)) : 0.9);
    this.e.cross.style.setProperty('--g', `${(sight && !p.seat ? 5 + w.spread * 420 + Math.hypot(p.vel.x, p.vel.z) * 0.7 : 0).toFixed(1)}px`); this.e.cross.classList.toggle('dot', !sight || !!p.seat);
    const bar = (k: string, v: number, m: number, low: number) => { this.e[k + 'b'].style.transform = `scaleX(${clamp(v / m, 0, 1)})`; this.txt(k + 't', '' + Math.ceil(v)); this.e[k].classList.toggle('low', v / m < low); };
    bar('hp', p.hp, p.maxHp, 0.25); bar('o2', p.o2, p.maxO2, 0.25); bar('en', p.energy, p.maxEnergy, 0.1);
    if (this.machine && this.blocking) { if (g.base.factory.at(this.machine.x, this.machine.z) !== this.machine) this.closeInventory(); else this.machineProg(); }
    if (this.blocking && !this.held && !this.unlocked && this.stateKey() !== this.invKey) this.drawInv();
    this.txt('wname', d.name); this.txt('wpic', ico(d.icon));
    this.txt('ammo', d.ammo ? `${w.mag[w.current]}<small> / ${g.inv.count(d.ammo)}</small>` : w.current === 'arc' ? `${Math.floor(p.energy)}<small> énergie</small>` : '<small>Corps à corps</small>');
    this.e.rel.style.transform = `scaleX(${w.reloading > 0 ? 1 - w.reloading / d.reload : 0})`;
    const h = Math.floor(g.sky.hour), mn = Math.floor((g.sky.hour % 1) * 6) * 10;
    this.txt('clock', `${('' + h).padStart(2, '0')}:${('' + mn).padStart(2, '0')}`);
    this.txt('where', g.dungeon ? g.dungeon.site.name : p.headUnder ? `Profondeur ${Math.max(0, -p.eye.y).toFixed(0)} m` : g.sky.storm > 0.5 ? 'Tempête' : `Énergie base ${kw(g.base.factory.supply)} / ${kw(g.base.factory.demand)} kW${g.base.factory.capacity ? ` · ${Math.floor(g.base.factory.stored)} kJ` : ''}`);
    this.txt('goal', g.goalText());
    const helm = p.seat === 'helm'; this.vis('helm', helm, 'flex');
    if (helm) { this.txt('kn', (Math.abs(g.boat.speed) * 1.94).toFixed(0)); this.txt('fond', Math.max(0, -g.terrain.height(g.boat.pos.x, g.boat.pos.z)).toFixed(0)); }
    this.sonar();
  }
  private sonar() {
    const c = this.ctx, g = this.g, p = g.player, R = 140, t = g.time;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 296, 296); c.translate(148, 148);
    c.fillStyle = 'rgba(6,18,22,.62)'; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill();
    c.strokeStyle = 'rgba(140,215,225,.2)'; c.lineWidth = 1.5; for (const r of [R, R * 0.66, R * 0.33]) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
    c.save(); c.beginPath(); c.arc(0, 0, R, 0, 7); c.clip();
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    if (g.dungeon) { // plan des salles visitées
      const s = 3.2, d = g.dungeon; c.rotate(p.yaw);
      for (const r of d.plan.rooms) { if (!g.visited.has(r.id)) continue; const boss = r.id === d.plan.boss; for (const [x, z] of r.cells) { c.fillStyle = boss ? 'rgba(255,90,70,.4)' : 'rgba(140,215,225,.3)'; c.fillRect((x * 12 - 5.5 - p.pos.x) * s, (z * 12 - 5.5 - p.pos.z) * s, 11 * s, 11 * s); }
        c.fillStyle = 'rgba(200,240,245,.75)'; for (const q of r.doors) { const o = [[0, -6], [6, 0], [0, 6], [-6, 0]][q.dir]; c.fillRect((q.cx * 12 + o[0] - 1 - p.pos.x) * s, (q.cz * 12 + o[1] - 1 - p.pos.z) * s, 2 * s, 2 * s); } }
      c.rotate(-p.yaw);
    } else {
      const range = p.seat === 'helm' ? 240 : 110;
      const at = (x: number, z: number, clampEdge = false) => { const dx = x - p.pos.x, dz = z - p.pos.z; let a = dx * cy - dz * sy, b = dx * sy + dz * cy; const l = Math.hypot(a, b), k = R / range; a *= k; b *= k; if (l * k > R - 13) { if (!clampEdge) return null; const q = (R - 13) / (l * k); a *= q; b *= q; } return [a, b, l]; };
      for (const s of g.fauna.schools) { const q = at(s.x, s.z); if (q) { c.fillStyle = 'rgba(120,230,215,.38)'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(q[0] + Math.sin(i * 2.4 + t) * 7, q[1] + Math.cos(i * 1.7 + t) * 7, 2.4, 0, 7); c.fill(); } } }
      const b = at(0, 0, true)!; c.fillStyle = '#e9ecea'; c.fillRect(b[0] - 5, b[1] - 5, 10, 10);
      const o = at(g.boat.pos.x, g.boat.pos.z, true)!; if (p.seat !== 'helm') { c.strokeStyle = '#e9ecea'; c.lineWidth = 2.5; c.beginPath(); c.arc(o[0], o[1], 5, 0, 7); c.stroke(); }
      for (const r of RELAYS) { if (r.tier > g.tier) continue; const q = at(r.x, r.z, true)!; c.fillStyle = g.relays.done.has(r.id) ? 'rgba(127,217,154,.7)' : '#58c9e0'; c.fillRect(q[0] - 4.5, q[1] - 4.5, 9, 9); }
      if (g.ping > 0 && g.upgrades.sonar) for (const n of g.pickups.minerals()) { const q = at(n.p.x, n.p.z); if (q) { c.fillStyle = n.id === 'crystal' ? '#3cf0c8' : '#dfe6ee'; c.beginPath(); c.arc(q[0], q[1], 3.5, 0, 7); c.fill(); } }
      c.font = '600 19px "Arial Narrow",sans-serif'; c.textAlign = 'center';
      const used: number[][] = [];
      for (const s of [...SITES].sort((a, b) => Math.hypot(a.x - p.pos.x, a.z - p.pos.z) - Math.hypot(b.x - p.pos.x, b.z - p.pos.z))) { if (s.tier > g.tier) continue; const q = at(s.x, s.z, true)!; c.fillStyle = g.sites[s.id].won ? '#7fd99a' : '#f0a13a'; c.save(); c.translate(q[0], q[1]); c.rotate(Math.PI / 4); c.fillRect(-6, -6, 12, 12); c.restore(); let f = 0.82; while (f > 0.3 && used.some(([x, y]) => Math.abs(x - q[0] * f) < 38 && Math.abs(y - q[1] * f) < 20)) f -= 0.08; used.push([q[0] * f, q[1] * f]); c.fillText(Math.round(q[2]) + '', q[0] * f, q[1] * f + 6); }
    }
    if (g.ping > 0) { c.strokeStyle = `rgba(150,240,250,${g.ping * 0.12})`; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, ((8 - g.ping) * 70) % 400, 0, 7); c.stroke();
      const k = g.dungeon ? 3.2 : R / 110; for (const e of g.enemies) if (e.alive) { const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z; c.fillStyle = '#ff5340'; c.beginPath(); c.arc((dx * cy - dz * sy) * k, (dx * sy + dz * cy) * k, 5, 0, 7); c.fill(); } }
    c.restore();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(-5.5, 6); c.fill();
    c.fillStyle = 'rgba(233,236,234,.8)'; c.font = '600 18px sans-serif'; c.textAlign = 'center'; c.fillText('N', Math.sin(p.yaw) * (R - 11), -Math.cos(p.yaw) * (R - 11) + 6);
  }
}
