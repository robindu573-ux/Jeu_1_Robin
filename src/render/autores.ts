/**
 * Résolution automatique : baisse l'échelle de rendu quand la carte graphique ne suit pas, la remonte quand elle a de la marge.
 * Se fie à la durée médiane des images, insensible aux à-coups isolés.
 */
export class AutoRes {
  scale = 1;
  /** Vrai quand même l'échelle minimale ne suffit pas : il faut baisser la qualité. */
  struggling = false;
  fps = 60;
  private t: number[] = []; private sum = 0; private good = 0; private cap = 1; private capT = 0; private raised = 0; private from = { scale: 1, fps: 0, n: 0 }; private hold = 3;
  constructor(readonly min = 0.55) {}
  reset() { this.scale = this.cap = 1; this.good = this.raised = this.capT = this.from.n = 0; this.struggling = false; this.rest(2); }
  /** Ignore les prochaines secondes (chargement, changement de résolution). */
  rest(s: number) { this.hold = Math.max(this.hold, s); this.t.length = 0; this.sum = 0; }
  /** Rend la nouvelle échelle s'il faut en changer. */
  frame(dt: number): number | null {
    if (dt > 2) { this.rest(1); return null; } // onglet resté en arrière-plan
    if ((this.hold -= dt) > 0) return null;
    this.t.push(dt); this.sum += dt; if (this.sum < 1.2 || this.t.length < 5) return null;
    const s = this.t.sort((a, b) => a - b), fps = (this.fps = 1 / s[s.length >> 1]), span = this.sum; this.t = []; this.sum = 0;
    if (this.capT > 0 && (this.capT -= span) <= 0) this.cap = 1;
    this.raised = Math.max(0, this.raised - span);
    if (fps < 48) {
      this.good = 0;
      if (this.raised > 0) { this.cap = this.scale - 0.08; this.capT = 90; }
      if (this.from.n === 0) this.from = { scale: this.scale, fps, n: 0 };
      // trois baisses sans gain : ce n'est pas la carte graphique qui limite, on rend la netteté
      if (this.from.n >= 3 && fps < this.from.fps * 1.12) { const back = this.from.scale; this.struggling = fps < 34; this.from.n = 0; this.hold = 45; return back === this.scale ? null : (this.scale = back); }
      if (this.scale <= this.min + 0.001) { this.struggling = fps < 38; return null; }
      this.from.n++; this.hold = 0.5; return (this.scale = Math.max(this.min, this.scale * Math.min(0.94, Math.max(0.78, Math.sqrt(fps / 58)))));
    }
    this.from.n = 0; this.struggling = false;
    if (fps < 56) { this.good = 0; return null; }
    this.good += span;
    if (this.good > 5 && this.scale < this.cap - 0.001) { this.good = 0; this.raised = 6; this.hold = 0.5; return (this.scale = Math.min(this.cap, this.scale + 0.08)); }
    return null;
  }
}
