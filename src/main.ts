import { loadAssets } from './core/Assets';
import { Game } from './Game';

const ui = document.getElementById('ui')!, canvas = document.getElementById('view') as HTMLCanvasElement;
const boot = document.createElement('div');
boot.className = 'load';
boot.innerHTML = '<span>Mise à l’eau…</span><i><b></b></i>';
document.body.append(boot);
const bar = boot.querySelector('b')!;

async function start() {
  await loadAssets((p) => (bar.style.width = p * 100 + '%'));
  const g = new Game(canvas, ui);
  g.registerBoth();
  boot.remove(); g.ui.loaded();
  const q = new URLSearchParams(location.search);
  (window as unknown as { game: Game }).game = g;
  if (q.has('test')) { g.autoRes = false; return; } // piloté par tests/e2e.mjs
  let last = performance.now();
  const loop = (t: number) => { requestAnimationFrame(loop); const dt = Math.min(0.1, (t - last) / 1000); last = t; if (dt > 0) g.frame(dt); };
  requestAnimationFrame(loop);
}
start().catch((e) => {
  console.error(e);
  boot.innerHTML = `<span>Impossible de lancer le jeu.<br>${/webgl/i.test(String(e)) ? 'WebGL 2 est requis : activez l’accélération matérielle du navigateur.' : String(e.message ?? e)}</span>`;
});
