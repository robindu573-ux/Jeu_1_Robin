import { defineConfig } from 'vitest/config';
import { savesPlugin } from './tools/saves.mjs';
export default defineConfig({
  base: './',
  plugins: [savesPlugin()],
  server: { watch: { ignored: ['**/sauvegarde/**'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
  test: { include: ['tests/*.test.ts'] },
});
