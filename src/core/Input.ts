/** Clavier (codes physiques : ZQSD sur AZERTY = WASD), souris, molette, repli sans pointer lock. */
export class Input {
  keys = new Set<string>();
  pressed = new Set<string>();
  buttons = 0;
  clicked = 0;
  dx = 0; dy = 0; wheel = 0;
  locked = false;
  /** Pointer lock indisponible (iframe sandbox) : visée en glissant la souris. */
  fallback = false;
  onUnlock = () => {};

  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code) || (e.ctrlKey && this.active)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (e.code === 'Escape' && this.fallback && this.enabled) this.onUnlock();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.buttons = 0; });
    el.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      this.buttons |= 1 << e.button; this.clicked |= 1 << e.button;
    });
    addEventListener('mouseup', (e) => (this.buttons &= ~(1 << e.button)));
    addEventListener('mousemove', (e) => {
      if (this.locked || (this.fallback && this.active)) { this.dx += clampMove(e.movementX); this.dy += clampMove(e.movementY); }
      // le navigateur émet parfois un faux mouvement à (0, 0) au chargement
      if (e.movementX || e.movementY) { this.mx = e.clientX / innerWidth; this.my = e.clientY / innerHeight; }
    });
    document.addEventListener('mouseleave', () => (this.mx = this.my = 0.5));
    addEventListener('wheel', (e) => (this.wheel += Math.sign(e.deltaY)), { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === el;
      if (was && !this.locked) { this.buttons = 0; this.onUnlock(); }
    });
  }
  enabled = false;
  get active() { return this.enabled && (this.locked || this.fallback); }
  async capture() {
    this.enabled = true;
    if (this.fallback) return;
    for (let i = 0; i < 2 && this.enabled; i++) {
      try { await this.el.requestPointerLock?.(); } catch { /* refusé : trop tôt après Échap, ou iframe */ }
      await new Promise((r) => setTimeout(r, 250));
      if (document.pointerLockElement) { this.worked = true; return; }
      if (!this.worked) break;
      await new Promise((r) => setTimeout(r, 1100));
    }
    if (!this.enabled) return;
    if (this.worked) this.onUnlock(); else this.fallback = true;
  }
  private worked = false; private mx = 0.5; private my = 0.5;
  /** Sans capture, garder le curseur au bord de l'écran fait tourner la vue. */
  edge(dt: number) {
    if (!this.fallback || !this.enabled) return;
    const k = 900 * dt, m = 0.03;
    if (this.mx < m) this.dx -= k; else if (this.mx > 1 - m) this.dx += k;
    if (this.my < m) this.dy -= k * 0.5; else if (this.my > 1 - m) this.dy += k * 0.5;
  }
  release() { this.enabled = false; this.buttons = 0; if (document.pointerLockElement) document.exitPointerLock(); }
  down(...c: string[]) { return c.some((k) => this.keys.has(k)); }
  hit(c: string) { return this.pressed.has(c); }
  axis(neg: string[], pos: string[]) { return (this.down(...pos) ? 1 : 0) - (this.down(...neg) ? 1 : 0); }
  endFrame() { this.pressed.clear(); this.clicked = 0; this.dx = this.dy = this.wheel = 0; }
}
const clampMove = (v: number) => (Math.abs(v) > 300 ? 0 : v);
