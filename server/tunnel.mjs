// npm run tunnel: a free Cloudflare quick tunnel to the dev server (port 5173), which also proxies the phone
// server. Prints the https address to open on any phone, and writes it to data/public-url.txt so the phone
// server knows where Twilio can reach it (a real number, later). No account needed.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const cf = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', 'http://localhost:5173'], { stdio: ['ignore', 'pipe', 'pipe'] });
let shown = false;
const look = (buf) => {
  const m = String(buf).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!m || shown) return;
  shown = true;
  mkdirSync('data', { recursive: true });
  writeFileSync('data/public-url.txt', m[0]);
  console.log(`\nDarz is reachable at  ${m[0]}\nOpen it on your phone, tap "कॉल", and talk. Ctrl+C to stop.\n`);
};
cf.stdout.on('data', look);
cf.stderr.on('data', look);
cf.on('exit', (c) => process.exit(c ?? 0));
process.on('SIGINT', () => cf.kill('SIGINT'));
