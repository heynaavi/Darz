// Builds the Vercel functions' shared code (server/vercel.ts) into one file, api/_lib/vercel.js.
// Packages stay external: Vercel installs them from package.json.
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: { ssr: 'server/vercel.ts', outDir: 'api/_lib', emptyOutDir: true, target: 'node20', rollupOptions: { output: { entryFileNames: 'vercel.js' } } },
});
