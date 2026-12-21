import type { ItemId } from '../items';
import { clamp, Rng } from '../core/util';

/** Mécanique de treuil pure : descente, touche, tension, casse. */
export interface Catch { id: ItemId; name: string; weight: number; fight: number; }
export const ZONES: { max: number; name: string; table: [Catch, number][] }[] = [
  { max: 18, name: 'Zone éclairée', table: [
    [{ id: 'fish', name: 'Maquereau', weight: 0.7, fight: 0.8 }, 5], [{ id: 'scrap', name: 'Tôle rouillée', weight: 1.1, fight: 0.15 }, 3], [{ id: 'plastic', name: 'Bidon', weight: 0.5, fight: 0.1 }, 2]] },
  { max: 38, name: 'Zone crépusculaire', table: [
    [{ id: 'fish', name: 'Thon obèse', weight: 1.3, fight: 1.2 }, 4], [{ id: 'gear', name: 'Pièce mécanique', weight: 1.2, fight: 0.2 }, 4], [{ id: 'crystal', name: 'Cristal abyssal', weight: 1.0, fight: 0.3 }, 1]] },
  { max: 62, name: 'Zone abyssale', table: [
    [{ id: 'rarefish', name: 'Régalec abyssal', weight: 1.7, fight: 1.7 }, 3], [{ id: 'relic', name: 'Relique engloutie', weight: 1.5, fight: 0.35 }, 2], [{ id: 'crystal', name: 'Cristal abyssal', weight: 1.1, fight: 0.3 }, 3], [{ id: 'gear', name: 'Turbine', weight: 1.6, fight: 0.25 }, 2], [{ id: 'titanium', name: 'Nodule de titane', weight: 1.5, fight: 0.2 }, 3]] },
  { max: 999, name: 'Fosse hadale', table: [
    [{ id: 'rarefish', name: 'Grandgousier', weight: 1.9, fight: 2.1 }, 4], [{ id: 'data', name: 'Boîte noire', weight: 1.4, fight: 0.4 }, 3], [{ id: 'relic', name: 'Idole engloutie', weight: 1.8, fight: 0.4 }, 2], [{ id: 'titanium', name: 'Plaque de titane', weight: 2, fight: 0.3 }, 3]] },
];
export const zoneAt = (d: number) => ZONES.find((z) => d <= z.max)!;
export type FishState = 'idle' | 'lowering' | 'waiting' | 'bite' | 'reeling';
export type FishEvent = 'bite' | 'missed' | 'hooked' | 'snapped' | 'escaped' | 'landed' | 'empty';

export class Winch {
  state: FishState = 'idle';
  depth = 0; maxDepth = 60;
  tension = 0;
  catch: Catch | null = null;
  /** Bonus de proximité d'un banc 0..1 */
  luck = 0;
  /** Tolérance du câble à la surtension (amélioration). */
  strength = 1;
  private t = 0; private over = 0; private slack = 0; private surge = 0; private surgeT = 0; private drive = 0;
  constructor(private rng = new Rng((Math.random() * 1e9) | 0)) {}
  start(maxDepth: number) { this.state = 'lowering'; this.depth = 1; this.maxDepth = maxDepth; this.tension = 0; this.catch = null; this.drive = 0; }
  stop() { this.state = 'idle'; this.depth = 0; this.tension = 0; this.catch = null; }
  /**
   * reel : effort de remontée (0..1, clic maintenu + impulsions de molette) ; give : relâche du fil.
   */
  update(dt: number, reel: number, give: number, action: boolean): FishEvent | null {
    this.drive += (reel - this.drive) * (1 - Math.exp(-7 * dt));
    switch (this.state) {
      case 'lowering':
        this.depth = Math.min(this.maxDepth, this.depth + dt * (give > 0 ? 9 : 4.5));
        if (action || this.depth >= this.maxDepth) { this.state = 'waiting'; this.t = this.rng.range(2.5, 7) * (1 - 0.6 * this.luck); }
        return null;
      case 'waiting':
        if (reel > 0.1) { this.depth -= dt * 7 * reel; if (this.depth <= 1) { this.stop(); return 'empty'; } return null; }
        if ((this.t -= dt) <= 0) {
          this.state = 'bite'; this.t = 1.6;
          const tb = zoneAt(this.depth).table;
          let r = this.rng.next() * tb.reduce((s, x) => s + x[1], 0);
          this.catch = tb[tb.length - 1][0];
          for (const [c, w] of tb) if ((r -= w) <= 0) { this.catch = c; break; }
          return 'bite';
        }
        return null;
      case 'bite':
        this.tension = 0.25 + 0.15 * Math.sin(this.t * 30);
        if (action) { this.state = 'reeling'; this.tension = 0.4; this.over = this.slack = 0; this.surge = 0; this.surgeT = 1; return 'hooked'; }
        if ((this.t -= dt) <= 0) { this.state = 'waiting'; this.t = this.rng.range(3, 7); this.catch = null; this.tension = 0; return 'missed'; }
        return null;
      case 'reeling': {
        const c = this.catch!;
        if ((this.surgeT -= dt) <= 0) { this.surge = this.surge > 0.1 ? 0 : this.rng.range(0.5, 1) * c.fight; this.surgeT = this.surge > 0.1 ? this.rng.range(0.6, 1.5) : this.rng.range(1, 2.8); }
        const target = 0.1 + this.drive * (0.42 + c.weight * 0.2) + this.surge * 0.42 - give * 0.5;
        this.tension = clamp(this.tension + (target - this.tension) * (1 - Math.exp(-3.2 * dt)), 0, 1.25);
        const eff = this.tension > 0.2 ? 1 : this.tension / 0.2;
        this.depth += dt * (-this.drive * (7.5 / (0.6 + c.weight * 0.5)) * eff + this.surge * 1.6 + give * 2);
        this.depth = Math.min(this.depth, this.maxDepth);
        this.over = this.tension > 0.95 ? this.over + dt : Math.max(0, this.over - dt * 2);
        this.slack = this.tension < 0.13 ? this.slack + dt : 0;
        if (this.over > 0.55 * this.strength) { this.stop(); return 'snapped'; }
        if (this.slack > 2.2 && c.fight > 0.5) { this.stop(); return 'escaped'; }
        if (this.depth <= 0.8) { this.state = 'idle'; this.depth = 0; this.tension = 0; return 'landed'; }
        return null;
      }
    }
    return null;
  }
}
