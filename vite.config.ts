import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// /voice and /relay are Twilio's: with them here, one tunnel to this dev server carries the app, the API and real calls.
const phone = { '/api': 'http://localhost:8080', '/voice': 'http://localhost:8080', '/test-line': { target: 'ws://localhost:8080', ws: true }, '/relay': { target: 'ws://localhost:8080', ws: true } };

const tunnels = ['.trycloudflare.com', '.ngrok-free.app', '.ngrok.app'];

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The phone server (npm run server) answers these in development, as nginx does in Docker.
    proxy: phone,
    // A real phone needs https for its microphone, so it reaches this server through a tunnel.
    allowedHosts: tunnels,
  },
  preview: { proxy: phone, allowedHosts: tunnels },
});
