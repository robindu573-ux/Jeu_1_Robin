import type { Game } from '../Game';
import { BUILD } from '../base/Base';
import { ITEMS, RECIPES, type Inventory, type ItemId, type Stock } from '../items';
import { SITES } from '../world/layout';
import { WEAPONS } from '../player/Weapons';
import { clamp } from '../core/util';

const cost = (c: Stock, inv: Inventory) => Object.entries(c).map(([k, n]) => `<span class="${inv.count(k as ItemId) >= n! ? '' : 'no'}">${ITEMS[k as ItemId].name} ×${n}</span>`).join(' · ');
interface FishInfo { state: string; depth: number; max: number; tension: number; zone: string; name?: string; luck: number; }

export class Hud {
  blocking = false;
  private e: Record<string, HTMLElement> = {};
  private ctx: CanvasRenderingContext2D;
  private hitA = 0; private dirA = 0; private buildKey = ''; private lastToast = ''; private lastToastT = 0;
  private cache = new Map<string, string>();

  constructor(private g: Game, root: HTMLElement) {
    root.innerHTML = `
    <div class="hud" data-e="hud">
      <div class="cross" data-e="cross"></div><div class="hit" data-e="hit"></div><div class="dmgdir" data-e="dir"></div>
      <div class="prompt" data-e="prompt"><kbd>E</kbd><span data-e="ptxt"></span></div>
      <div class="goal"><div class="t">Objectif</div><div class="d" data-e="goal"></div></div>
      <div class="clock"><div data-e="clock"></div><div data-e="where"></div></div>
      <div class="toasts" data-e="toasts" role="status"></div>
      <div class="boss" data-e="boss"><span data-e="bname"></span><i><b data-e="bbar"></b></i></div>
      <div class="vitals"><canvas class="sonar" data-e="sonar" width="296" height="296"></canvas><div class="bars">
        ${[['o2', 'Oxygène', 'var(--cyan)'], ['en', 'Énergie', 'var(--amber)'], ['hp', 'Santé', 'var(--red)']].map(([k, n, c]) => `<div class="bar" data-e="${k}" style="--c:${c}"><span>${n}</span><i><b data-e="${k}b"></b></i><span data-e="${k}t"></span></div>`).join('')}
      </div></div>
      <div class="weapon"><div class="n" data-e="wname"></div><div class="a" data-e="ammo"></div><div class="r"><b data-e="rel"></b></div></div>
      <div class="fish" data-e="fish"><div class="row"><span data-e="fst"></span><span data-e="fdp"></span></div><div class="ten"><b data-e="ften"></b></div><div class="h" data-e="fh"></div></div>
      <div class="helm" data-e="helm"><span><b data-e="kn"></b> nœuds</span><span>Fond <b data-e="fond"></b> m</span><span><kbd>V</kbd> sonar</span><span><kbd>E</kbd> quitter la barre</span></div>
      <div class="buildbar" data-e="build"></div>
    </div>
    <div class="panel" data-e="inv"></div>
    <div class="panel menu" data-e="menu"></div>
    <div class="load" data-e="load"><span>Mise à l’eau…</span><i><b data-e="lbar"></b></i></div>`;
    root.querySelectorAll<HTMLElement>('[data-e]').forEach((x) => (this.e[x.dataset.e!] = x));
    this.ctx = (this.e.sonar as HTMLCanvasElement).getContext('2d')!;
  }
  private txt(k: string, v: string) { if (this.cache.get(k) !== v) { this.cache.set(k, v); this.e[k].innerHTML = v; } }
  private vis(k: string, on: boolean, d = 'block') { const v = on ? d : 'none'; if (this.e[k].style.display !== v) this.e[k].style.display = v; }
  progress(p: number) { this.e.lbar.style.width = p * 100 + '%'; }
  loaded() { this.e.load.style.opacity = '0'; setTimeout(() => this.e.load.remove(), 900); }

  toast(msg: string, kind: '' | 'good' | 'warn' = '') {
    const now = performance.now();
    if (msg === this.lastToast && now - this.lastToastT < 2500) return;
    this.lastToast = msg; this.lastToastT = now;
    const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = msg;
    this.e.toasts.append(d); while (this.e.toasts.children.length > 5) this.e.toasts.firstChild!.remove();
    setTimeout(() => d.remove(), 3800);
  }
  hitmarker(kill: boolean) { this.hitA = 1; this.e.hit.style.color = kill ? 'var(--red)' : 'var(--ink)'; }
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
    this.e.build.innerHTML = `<div style="font-size:19px">${b.name} — ${cost(b.cost, inv)}</div><div style="color:var(--dim)">${b.desc}</div>
      <div class="l">${BUILD.map((x, i) => `<span class="${i === sel ? 'on' : ''}">${x.name}</span>`).join('')}</div>
      <div style="margin-top:8px;font-size:15px;color:var(--dim)"><kbd>Molette</kbd> choisir · <kbd>R</kbd> tourner · <kbd>Clic</kbd> poser · <kbd>X</kbd> démonter · <kbd>B</kbd> fermer</div>`;
  }

  openInventory() { this.blocking = true; this.g.input.release(); this.e.inv.classList.add('on'); this.drawInv(); }
  closeInventory() { if (!this.blocking) return; this.blocking = false; this.e.inv.classList.remove('on'); void this.g.input.capture(); }
  private drawInv() {
    const g = this.g, inv = g.inv, own = Object.entries(inv.items).filter(([, n]) => n! > 0) as [ItemId, number][];
    this.e.inv.innerHTML = `<div class="inv"><section><h2>Inventaire</h2><div class="items">${own.map(([k, n]) => `<div class="it" style="--c:${ITEMS[k].color}">${ITEMS[k].name}${ITEMS[k].use ? `<button data-use="${k}" style="padding:2px 10px;font-size:14px">Utiliser ${ITEMS[k].use}</button>` : ''}<b>${n}</b></div>`).join('') || '<p style="color:var(--dim)">Vide. Les débris flottants autour de la base sont un bon début.</p>'}</div></section>
      <section><h2>Fabrication</h2>${RECIPES.map((r) => { const lv = r.upgrade ? g.upgrades[r.upgrade] : 0, max = r.max && lv >= r.max; return `<div class="rec"><strong>${r.name}${r.max && r.max > 1 ? ` <span style="color:var(--dim)">${lv}/${r.max}</span>` : ''}</strong><p>${r.desc}</p><div class="c">${cost(r.cost, inv)}</div><button data-craft="${r.id}" ${max || !inv.has(r.cost) ? 'disabled' : ''}>${max ? 'Acquis' : 'Fabriquer'}</button></div>`; }).join('')}
      <div style="margin-top:16px;text-align:right"><button data-close class="main">Fermer (Tab)</button></div></section></div>`;
    this.e.inv.querySelectorAll<HTMLElement>('[data-craft]').forEach((b) => (b.onclick = () => { g.craft(b.dataset.craft!); this.drawInv(); }));
    this.e.inv.querySelectorAll<HTMLElement>('[data-use]').forEach((b) => (b.onclick = () => { g.consume(b.dataset.use as ItemId); this.drawInv(); }));
    this.e.inv.querySelector<HTMLElement>('[data-close]')!.onclick = () => this.closeInventory();
  }

  menu(kind: 'start' | 'pause' | 'dead' | 'end' | null) {
    const m = this.e.menu, g = this.g; m.classList.toggle('on', !!kind); this.e.hud.classList.toggle('on', !kind);
    if (!kind) return;
    const T = {
      start: ['Deep<br>Drift', 'Une plateforme, un bateau, et trois ruines qui dorment sous la houle. Récupérez, automatisez, plongez.'],
      pause: ['Pause', 'La mer attend.'],
      dead: ['Perdu<br>en mer', 'Le courant vous a ramené à la base. Un quart de vos matériaux a coulé.'],
      end: ['La mer<br>se calme', `Les trois réacteurs sont sécurisés. ${g.stats.kills} créatures abattues, ${g.stats.caught} prises remontées, ${g.stats.built} constructions. Vous pouvez continuer à explorer.`],
    }[kind];
    m.innerHTML = `<div><h1>${T[0]}</h1><p class="sub">${T[1]}${matchMedia('(pointer: coarse)').matches ? '<br><br>Ce jeu se joue au clavier et à la souris, sur ordinateur.' : ''}</p><div class="b"><button class="main" data-go>${{ start: g.hasSave ? 'Continuer' : 'Prendre la mer', pause: 'Reprendre', dead: 'Se réveiller à la base', end: 'Continuer' }[kind]}</button>${g.hasSave && kind !== 'dead' ? '<button data-new>Nouvelle partie</button>' : ''}</div>
      <div class="opts"><label for="q">Qualité</label><select id="q">${['Basse', 'Moyenne', 'Haute'].map((n, i) => `<option value="${i}" ${g.quality === i ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <label for="v">Volume</label><input id="v" type="range" min="0" max="1" step=".05" value="${g.volume}"><label for="s">Sensibilité</label><input id="s" type="range" min=".0006" max=".005" step=".0001" value="${g.player?.sens ?? 0.0021}"></div>
      <div class="keys">${[['ZQSD / WASD', 'se déplacer, piloter'], ['Souris', 'viser · clic : tirer · clic droit : épauler'], ['Espace / C', 'sauter, monter / descendre'], ['Maj', 'courir, nager vite, moteur à fond'], ['E', 'interagir'], ['R', 'recharger'], ['1 2 3 / molette', 'harpon, impulsion, couteau'], ['F', 'lampe torche'], ['B', 'construire'], ['Tab', 'inventaire et fabrication'], ['V', 'sonar'], ['H', 'se soigner']].map(([k, d]) => `<span><kbd>${k}</kbd></span><span>${d}</span>`).join('')}</div></div>`;
    m.querySelector<HTMLElement>('[data-go]')!.onclick = () => g.resume();
    const n = m.querySelector<HTMLElement>('[data-new]');
    if (n) n.onclick = () => { if (n.dataset.sure) g.newGame(); else { n.dataset.sure = '1'; n.textContent = 'Effacer la sauvegarde ?'; } };
    m.querySelector<HTMLSelectElement>('#q')!.onchange = (e) => g.setQuality(+(e.target as HTMLSelectElement).value);
    m.querySelector<HTMLInputElement>('#v')!.oninput = (e) => g.setVolume(+(e.target as HTMLInputElement).value);
    m.querySelector<HTMLInputElement>('#s')!.oninput = (e) => { g.player.sens = +(e.target as HTMLInputElement).value; };
  }

  update(dt: number, prompt: string | null) {
    const g = this.g, p = g.player, w = g.weapons, d = WEAPONS[w.current];
    this.vis('prompt', !!prompt, 'flex'); if (prompt) this.txt('ptxt', prompt);
    this.hitA = Math.max(0, this.hitA - dt * 5); this.dirA = Math.max(0, this.dirA - dt * 1.4); this.e.hit.style.opacity = '' + this.hitA; this.e.dir.style.opacity = '' + this.dirA;
    this.e.cross.style.opacity = p.aim > 0.5 && w.current === 'harpoon' ? '0' : '.85';
    const bar = (k: string, v: number, m: number, low: number) => { this.e[k + 'b'].style.transform = `scaleX(${clamp(v / m, 0, 1)})`; this.txt(k + 't', '' + Math.ceil(v)); this.e[k].classList.toggle('low', v / m < low); };
    bar('hp', p.hp, p.maxHp, 0.25); bar('o2', p.o2, p.maxO2, 0.25); bar('en', p.energy, 100, 0.1);
    this.txt('wname', d.name);
    this.txt('ammo', d.ammo ? `${w.mag[w.current]}<small> / ${g.inv.count(d.ammo)}</small>` : '<small>Corps à corps</small>');
    this.e.rel.style.transform = `scaleX(${w.reloading > 0 ? 1 - w.reloading / d.reload : 0})`;
    const h = Math.floor(g.sky.hour), mn = Math.floor((g.sky.hour % 1) * 6) * 10;
    this.txt('clock', `${('' + h).padStart(2, '0')}:${('' + mn).padStart(2, '0')}`);
    this.txt('where', g.dungeon ? g.dungeon.site.name : p.headUnder ? `Profondeur ${Math.max(0, -p.eye.y).toFixed(0)} m` : g.sky.storm > 0.5 ? 'Tempête' : `Énergie base ${g.base.factory.supply} / ${g.base.factory.demand} kW`);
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
      c.font = '600 19px "Arial Narrow",sans-serif'; c.textAlign = 'center';
      for (const s of SITES) { const q = at(s.x, s.z, true)!; c.fillStyle = g.sites[s.id].cleared ? '#7fd99a' : '#f0a13a'; c.save(); c.translate(q[0], q[1]); c.rotate(Math.PI / 4); c.fillRect(-6, -6, 12, 12); c.restore(); c.fillText(Math.round(q[2]) + '', q[0] * 0.84, q[1] * 0.84 + 6); }
    }
    if (g.ping > 0) { c.strokeStyle = `rgba(150,240,250,${g.ping * 0.12})`; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, ((8 - g.ping) * 70) % 400, 0, 7); c.stroke();
      const k = g.dungeon ? 3.2 : R / 110; for (const e of g.enemies) if (e.alive) { const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z; c.fillStyle = '#ff5340'; c.beginPath(); c.arc((dx * cy - dz * sy) * k, (dx * sy + dz * cy) * k, 5, 0, 7); c.fill(); } }
    c.restore();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(-5.5, 6); c.fill();
    c.fillStyle = 'rgba(233,236,234,.8)'; c.font = '600 18px sans-serif'; c.textAlign = 'center'; c.fillText('N', Math.sin(p.yaw) * (R - 11), -Math.cos(p.yaw) * (R - 11) + 6);
  }
}
