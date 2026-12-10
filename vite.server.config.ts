// Builds the phone server (server/index.ts) into one Node file. The app's own build uses vite.config.ts.
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: { ssr: 'server/index.ts', outDir: 'dist-server', emptyOutDir: true, target: 'node22' },
});
