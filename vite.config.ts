import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const phone = { '/api': 'http://localhost:8080', '/test-line': { target: 'ws://localhost:8080', ws: true } };

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The phone server (npm run server) answers these in development, as nginx does in Docker.
    proxy: phone,
  },
  preview: { proxy: phone },
});
