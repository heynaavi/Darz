// The free test line: talk to the phone server from a terminal, exactly as a Twilio call would,
// without spending any Twilio credit.
//   npm run test-call                 (server on localhost:8080)
//   npm run test-call -- ws://host:8080/test-line
// Type what she would say. Start a line with # to press keys: "#3#" presses 3 then #.
import { WebSocket } from 'ws';
import readline from 'node:readline';

const url = process.argv[2] || 'ws://localhost:8080/test-line';
const ws = new WebSocket(url);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: 'वह: ' });

ws.on('open', () => ws.send(JSON.stringify({ type: 'setup', callSid: 'test-' + Date.now(), from: 'test-line' })));
ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === 'text') { console.log('\nदर्ज: ' + m.token); rl.prompt(); }
  if (m.type === 'end') { console.log('\n(call ended)'); process.exit(0); }
});
ws.on('error', (e) => { console.error('Cannot reach the phone server at ' + url + ': ' + e.message); process.exit(1); });
rl.on('line', (line) => {
  const t = line.trim();
  if (t.startsWith('#')) for (const d of t.slice(1)) ws.send(JSON.stringify({ type: 'dtmf', digit: d }));
  else ws.send(JSON.stringify({ type: 'prompt', voicePrompt: t, lang: 'hi-IN', last: true }));
});
rl.on('close', () => { ws.close(); process.exit(0); });
