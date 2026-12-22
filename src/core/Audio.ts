/** Tous les sons sont synthétisés (WebAudio) : aucun fichier audio. */
export class AudioSys {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private lp!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private loops: Record<string, { g: GainNode; f: BiquadFilterNode | null; o?: OscillatorNode }> = {};
  private vol = 0.7;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.vol;
    this.lp = c.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 20000;
    const comp = c.createDynamicsCompressor();
    this.lp.connect(this.master).connect(comp).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = b * 0.97 + w * 0.03; d[i] = w * 0.35 + b * 2.2; }
    this.loopNoise('sea', 420); this.loopNoise('wind', 900, 'bandpass'); this.loopNoise('rain', 5200, 'highpass'); this.loopNoise('deep', 130);
    this.loopOsc('engine', 'sawtooth', 48, 260); this.loopOsc('hum', 'sine', 55, 400); this.loopOsc('reel', 'square', 90, 900);
  }
  setVolume(v: number) { this.vol = v; if (this.ctx) this.master.gain.value = v; }
  private loopNoise(n: string, f: number, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx!, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; fl.type = type; fl.frequency.value = f; g.gain.value = 0;
    s.connect(fl).connect(g).connect(this.lp); s.start();
    this.loops[n] = { g, f: fl };
  }
  private loopOsc(n: string, t: OscillatorType, f: number, cut: number) {
    const c = this.ctx!, o = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain();
    o.type = t; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = cut; g.gain.value = 0;
    o.connect(fl).connect(g).connect(this.lp); o.start();
    this.loops[n] = { g, f: fl, o };
  }
  loop(n: string, gain: number, freq?: number) {
    const l = this.loops[n];
    if (!l || !this.ctx) return;
    l.g.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.12);
    if (freq && l.o) l.o.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.1);
  }
  /** Coupe toutes les ambiances (retour au menu). */
  quiet() { for (const n in this.loops) this.loop(n, 0); }
  muffle(on: boolean) { if (this.ctx) this.lp.frequency.setTargetAtTime(on ? 650 : 20000, this.ctx.currentTime, 0.08); }

  private burst(dur: number, f0: number, f1: number, vol: number, type: BiquadFilterType = 'lowpass', q = 1, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(this.lp); s.start(t, Math.random() * 2, dur + 0.05);
  }
  private tone(dur: number, f0: number, f1: number, vol: number, type: OscillatorType = 'sine', delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.lp); o.start(t); o.stop(t + dur + 0.05);
  }
  play(name: string, v = 1) {
    if (!this.ctx || v < 0.01) return;
    const b = this.burst.bind(this), t = this.tone.bind(this);
    switch (name) {
      case 'harpoon': b(0.35, 5200, 300, 0.9 * v); t(0.18, 170, 45, 0.8 * v); b(0.5, 7000, 2500, 0.18 * v, 'highpass', 1, 0.05); break;
      case 'plasma': t(0.16, 1500, 160, 0.32 * v, 'sawtooth'); t(0.1, 2600, 500, 0.18 * v, 'square'); b(0.1, 4000, 600, 0.3 * v); break;
      case 'bolt': t(0.2, 900, 130, 0.22 * v, 'sawtooth'); break;
      case 'hit': t(0.05, 2100, 1700, 0.1 * v, 'triangle'); break;
      case 'kill': t(0.07, 1500, 1500, 0.13 * v, 'triangle'); t(0.12, 2250, 2200, 0.12 * v, 'triangle', 0.06); break;
      case 'knife': b(0.16, 1200, 5200, 0.35 * v, 'bandpass', 2); break;
      case 'stab': b(0.12, 1400, 200, 0.6 * v); t(0.1, 200, 70, 0.4 * v); break;
      case 'metal': t(0.25, 1900, 1750, 0.14 * v, 'triangle'); t(0.18, 3130, 2900, 0.08 * v); b(0.05, 6000, 2000, 0.4 * v); break;
      case 'thud': b(0.12, 700, 90, 0.7 * v); break;
      case 'click': b(0.03, 5000, 2600, 0.4 * v, 'bandpass', 3); break;
      case 'reload1': b(0.05, 3000, 1500, 0.45 * v, 'bandpass', 3); t(0.05, 420, 300, 0.12 * v, 'square'); break;
      case 'reload2': b(0.06, 4200, 1800, 0.55 * v, 'bandpass', 3); b(0.3, 7000, 5000, 0.12 * v, 'highpass', 1, 0.05); break;
      case 'dry': t(0.04, 900, 700, 0.12 * v, 'square'); break;
      case 'explode': b(1.1, 1400, 40, 1.2 * v); t(0.7, 110, 28, 1.0 * v); break;
      case 'hurt': t(0.18, 240, 90, 0.45 * v, 'triangle'); b(0.14, 900, 200, 0.5 * v); break;
      case 'roar': t(0.9, 130, 48, 0.55 * v, 'sawtooth'); b(0.9, 500, 120, 0.7 * v, 'bandpass', 2); break;
      case 'alert': t(0.12, 780, 780, 0.18 * v, 'square'); t(0.16, 1040, 1040, 0.18 * v, 'square', 0.14); break;
      case 'splash': b(0.7, 2600, 350, 0.75 * v); b(0.5, 6000, 2500, 0.25 * v, 'highpass', 1, 0.05); break;
      case 'step': b(0.07, 520, 140, 0.22 * v); break;
      case 'swim': b(0.4, 380, 160, 0.3 * v); break;
      case 'bubble': for (let i = 0; i < 4; i++) t(0.07, 320 + Math.random() * 400, 900, 0.07 * v, 'sine', i * 0.06); break;
      case 'pickup': t(0.09, 620, 660, 0.16 * v, 'triangle'); t(0.14, 930, 940, 0.16 * v, 'triangle', 0.07); break;
      case 'loot': [523, 659, 784, 1046].forEach((f, i) => t(0.35, f, f, 0.13 * v, 'triangle', i * 0.08)); break;
      case 'door': b(0.9, 260, 130, 0.7 * v, 'bandpass', 2); t(0.8, 70, 95, 0.25 * v, 'sawtooth'); b(0.12, 900, 100, 0.5 * v, 'lowpass', 1, 0.8); break;
      case 'locked': t(0.12, 220, 210, 0.2 * v, 'square'); t(0.16, 180, 170, 0.2 * v, 'square', 0.15); break;
      case 'sonar': t(1.4, 1180, 1120, 0.2 * v); t(1.2, 1180, 1120, 0.06 * v, 'sine', 0.45); break;
      case 'build': b(0.1, 1800, 300, 0.6 * v); t(0.2, 520, 480, 0.12 * v, 'triangle', 0.03); break;
      case 'bite': t(0.1, 900, 1200, 0.2 * v, 'triangle'); t(0.1, 1200, 1500, 0.2 * v, 'triangle', 0.1); b(0.3, 1500, 300, 0.4 * v); break;
      case 'snap': b(0.09, 7000, 900, 0.8 * v); t(0.15, 1400, 200, 0.2 * v, 'sawtooth'); break;
      case 'zap': b(0.14, 7000, 1200, 0.4 * v, 'highpass'); t(0.13, 140 + Math.random() * 60, 70, 0.3 * v, 'sawtooth'); t(0.05, 3200, 500, 0.1 * v, 'square', 0.03); break;
      case 'beat': t(0.12, 62, 40, 0.8 * v); t(0.12, 55, 38, 0.6 * v, 'sine', 0.2); break;
    }
  }
}
