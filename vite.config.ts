import { defineConfig } from 'vitest/config';
import { savesPlugin } from './tools/saves.mjs';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
/** Compresse les modèles du jeu construit : trois fois moins à télécharger. */
const zip = { name: 'modeles', apply: 'build' as const, closeBundle() { for (const f of readdirSync('dist/assets')) if (f.endsWith('.glb')) { const p = 'dist/assets/' + f; writeFileSync(p.replace(/glb$/, 'bin'), gzipSync(readFileSync(p), { level: 9 })); rmSync(p); } } };
export default defineConfig({
  base: './',
  plugins: [savesPlugin(), zip],
  server: { watch: { ignored: ['**/sauvegarde/**'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
  test: { include: ['tests/*.test.ts'] },
});
