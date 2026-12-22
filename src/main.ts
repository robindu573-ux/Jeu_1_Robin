import { loadAssets } from './core/Assets';
import { Game } from './Game';
import { syncDisk } from './core/saves';

const ui = document.getElementById('ui')!, canvas = document.getElementById('view') as HTMLCanvasElement;
const boot = document.createElement('div');
boot.className = 'load';
boot.innerHTML = '<span>Mise à l’eau…</span><i><b></b></i>';
document.body.append(boot);
const bar = boot.querySelector('b')!;

async function start() {
  await Promise.all([loadAssets((p) => (bar.style.width = p * 100 + '%')), Promise.race([syncDisk(), new Promise((r) => setTimeout(r, 9000))])]);
  const q = new URLSearchParams(location.search), g = new Game(canvas, ui);
  g.registerBoth(); if (!q.has('test') || q.has('warm')) await Promise.race([g.warm(), new Promise((r) => setTimeout(r, 20000))]);
  boot.remove(); g.ui.loaded(); if (!q.has('test') || q.has('film')) g.ui.opening();
  (window as unknown as { game: Game }).game = g;
  if (q.has('test')) { g.autoRes = false; return; } // piloté par tests/e2e.mjs
  let last = performance.now();
  const loop = (t: number) => { requestAnimationFrame(loop); const real = (t - last) / 1000; last = t; if (real > 0) g.frame(Math.min(0.1, real), real); };
  requestAnimationFrame(loop);
}
start().catch((e) => {
  console.error(e);
  boot.innerHTML = `<span>Impossible de lancer le jeu.<br>${/webgl/i.test(String(e)) ? 'WebGL 2 est requis : activez l’accélération matérielle du navigateur.' : String(e.message ?? e)}</span>`;
});
