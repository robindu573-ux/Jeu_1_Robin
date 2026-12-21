// Rend la planche d'images des menus depuis les vrais modèles du jeu : npm run icons
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }
const srv = await createServer({ server: { port: 0 }, logLevel: 'error' }); await srv.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.error(e.message)); p.on('console', (m) => m.type() === 'error' && console.error(m.text()));
await p.goto(`http://localhost:${srv.httpServer.address().port}/?test`); await p.waitForFunction('window.game', null, { timeout: 60000 });
const url = await p.evaluate(async () => {
  const { sheet } = await import('/tools/icon-sheet.ts'); return sheet();
});
writeFileSync(new URL('../public/assets/icons.webp', import.meta.url), Buffer.from(url.split(',')[1], 'base64'));
await b.close(); await srv.close();
