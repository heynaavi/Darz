// Darz on any phone. Twilio answers the call, ConversationRelay turns her Hindi into text and our
// replies back into speech, and this server runs the same repair loop the app uses (src/lib/call.ts).
//
// Starts with no keys at all, so `docker compose up` never breaks: without Twilio settings it still
// serves the records API and the free test line, and /voice answers with a short "not set up" line.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { Call, type CallStore } from '../src/lib/call';
import { ROSTER } from '../src/data/roster';
import type { Rec } from '../src/lib/store';

const env = process.env;
const PORT = Number(env.PORT || 8080);
const PUBLIC_URL = (env.PUBLIC_URL || '').replace(/\/$/, '');
const AUTH_TOKEN = env.TWILIO_AUTH_TOKEN || '';
const WORKERS = (env.DARZ_WORKERS || '').split(',').map((s) => s.trim()).filter(Boolean);
const DATA_DIR = env.DATA_DIR || join(process.cwd(), 'data');

// ---------- records, kept on disk so a restart loses nothing ----------
mkdirSync(DATA_DIR, { recursive: true });
const FILE = join(DATA_DIR, 'records.json');
let records: Rec[] = [];
try { records = JSON.parse(readFileSync(FILE, 'utf8')); } catch { /* first run */ }
const persist = () => { writeFileSync(FILE + '.tmp', JSON.stringify(records)); renameSync(FILE + '.tmp', FILE); };

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const store: CallStore = {
  today,
  now: () => Date.now(),
  todays: () => records.filter((r) => r.date === today()),
  save(rec) { records = [...records.filter((r) => !(r.childId === rec.childId && r.date === rec.date)), rec]; persist(); },
  setReferral(childId, referral) {
    records = records.map((r) => (r.childId === childId && r.date === today() ? { ...r, referral, at: Date.now() } : r));
    persist();
  },
};

// ---------- live calls, for the card on the app's home screen ----------
interface Live { id: string; from: string; channel: 'phone' | 'test'; heard: string; said: string; childId?: string; at: number }
const live = new Map<string, Live>();
const unfinished = new Map<string, string>();

// ---------- helpers ----------
const send = (res: ServerResponse, code: number, body: string, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
};
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const readBody = (req: IncomingMessage) => new Promise<string>((resolve) => {
  let b = '';
  req.on('data', (c) => { b += c; if (b.length > 1e5) req.destroy(); });
  req.on('end', () => resolve(b));
});

/** A key in the relay address, so only calls this server answered can open a relay session. */
const relayKey = () => (AUTH_TOKEN ? createHmac('sha256', AUTH_TOKEN).update('darz-relay').digest('hex').slice(0, 32) : '');
const TEST_LINE = env.DARZ_TEST_LINE !== 'off';

/** Twilio signs every webhook. Without the auth token (local testing) the check is skipped. */
function signedByTwilio(req: IncomingMessage, params: URLSearchParams): boolean {
  if (!AUTH_TOKEN) return true;
  const sig = String(req.headers['x-twilio-signature'] || '');
  const url = PUBLIC_URL + (req.url || '');
  const data = url + [...params.keys()].sort().map((k) => k + params.get(k)).join('');
  const want = createHmac('sha1', AUTH_TOKEN).update(data).digest('base64');
  return sig.length === want.length && timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}

// Names she will say, passed to the recogniser so it listens for them.
const HINTS = [...new Set(ROSTER.flatMap((c) => [c.nameEn.split(' ')[0], c.nameHi.split(' ')[0]]))]
  .concat(['किलो', 'ग्राम', 'लंबाई', 'वज़न', 'हाँ', 'नहीं', 'बस', 'अगला']).join(',');

const sayAndHang = (line: string) => `<?xml version="1.0" encoding="UTF-8"?><Response><Say language="hi-IN" voice="Polly.Aditi">${xml(line)}</Say><Hangup/></Response>`;

async function voice(req: IncomingMessage, res: ServerResponse) {
  const params = new URLSearchParams(await readBody(req));
  if (!signedByTwilio(req, params)) return send(res, 403, 'bad signature', 'text/plain');
  const from = params.get('From') || '';
  if (!PUBLIC_URL) return send(res, 200, sayAndHang('दर्ज की फ़ोन लाइन अभी चालू नहीं है।'), 'text/xml');
  if (WORKERS.length && !WORKERS.includes(from)) return send(res, 200, sayAndHang('यह नंबर दर्ज में नहीं है। अपनी सुपरवाइज़र से बात कीजिए।'), 'text/xml');

  const greeting = new Call(store).greeting(unfinished.get(from));
  const wss = PUBLIC_URL.replace(/^http/, 'ws') + '/relay?k=' + relayKey();
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="${xml(wss)}" language="hi-IN" welcomeGreeting="${xml(greeting)}" hints="${xml(HINTS)}" dtmfDetection="true" interruptible="speech">
      <Parameter name="from" value="${xml(from)}"/>
    </ConversationRelay>
  </Connect>
  <Hangup/>
</Response>`;
  send(res, 200, body, 'text/xml');
}

/** One ConversationRelay session. The free test line speaks the same messages, so both run here. */
function relay(ws: WebSocket, channel: 'phone' | 'test') {
  const call = new Call(store);
  let id = '';
  let from = '';
  let silence: ReturnType<typeof setTimeout> | undefined;

  const say = (line: string, end = false) => {
    if (silence) clearTimeout(silence);
    const l = live.get(id);
    if (l && line) { l.said = line; l.at = Date.now(); }
    if (line) ws.send(JSON.stringify({ type: 'text', token: line, last: true }));
    if (end) { setTimeout(() => ws.send(JSON.stringify({ type: 'end', handoffData: JSON.stringify({ reason: 'done' }) })), 200); return; }
    // ConversationRelay has no silence event: wait about as long as the line takes to say, then a few seconds more.
    silence = setTimeout(() => { const r = call.onSilence(); say(r.say, r.end); }, 7000 + line.length * 90);
  };
  const track = () => {
    const l = live.get(id);
    const v = call.view;
    if (l) l.childId = 'draft' in v ? v.draft.childId : v.name === 'result' ? v.childId : undefined;
  };

  ws.on('message', (raw) => {
    let m: any;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (m.type === 'setup') {
      id = m.callSid || m.sessionId || String(Date.now());
      from = m.customParameters?.from || m.from || '';
      live.set(id, { id, from, channel, heard: '', said: '', at: Date.now() });
      const greeting = call.greeting(unfinished.get(from));
      unfinished.delete(from);
      // On a real call Twilio already spoke the greeting (welcomeGreeting); the test line needs it sent.
      if (channel === 'test') say(greeting); else say('');
      return;
    }
    if (m.type === 'prompt' && m.last !== false) {
      const l = live.get(id);
      if (l) { l.heard = m.voicePrompt; l.at = Date.now(); }
      const r = call.onSpeech(String(m.voicePrompt || ''));
      track();
      return say(r.say, r.end);
    }
    if (m.type === 'dtmf') {
      const r = call.onDigit(String(m.digit || ''));
      track();
      if (r.say || r.end) say(r.say, r.end);
      return;
    }
    if (m.type === 'interrupt' && silence) clearTimeout(silence);
    if (m.type === 'error') console.error('relay error', m.description);
  });
  ws.on('close', () => {
    if (silence) clearTimeout(silence);
    call.onHangup();
    if (call.unfinished && from) unfinished.set(from, call.unfinished);
    live.delete(id);
  });
}

// ---------- the browser "Call Darz" button: a Twilio Voice access token (optional) ----------
function voiceToken(): string | null {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_API_KEY: key, TWILIO_API_SECRET: secret, TWILIO_TWIML_APP_SID: app } = env;
  if (!sid || !key || !secret || !app) return null;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ typ: 'JWT', alg: 'HS256', cty: 'twilio-fpa;v=1' });
  const body = b64({
    jti: `${key}-${now}`, iss: key, sub: sid, iat: now, exp: now + 3600,
    grants: { identity: 'darz-demo', voice: { outgoing: { application_sid: app } } },
  });
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

// ---------- routes ----------
const server = createServer(async (req, res) => {
  const path = (req.url || '').split('?')[0];
  try {
    if (req.method === 'OPTIONS') return send(res, 204, '');
    if (path === '/api/health') return send(res, 200, JSON.stringify({ ok: true, phone: !!PUBLIC_URL, token: !!voiceToken() }));
    if (path === '/api/state') {
      const calls = [...live.values()].filter((l) => Date.now() - l.at < 5 * 60_000);
      return send(res, 200, JSON.stringify({ records: store.todays(), calls }));
    }
    if (path === '/api/token') {
      const t = voiceToken();
      return t ? send(res, 200, JSON.stringify({ token: t })) : send(res, 404, JSON.stringify({ error: 'not set up' }));
    }
    if (path === '/voice' && req.method === 'POST') return voice(req, res);
    send(res, 404, JSON.stringify({ error: 'not found' }));
  } catch (e) {
    console.error(e);
    send(res, 500, JSON.stringify({ error: 'server error' }));
  }
});

const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  const path = (req.url || '').split('?')[0];
  const key = new URL(req.url || '/', 'http://x').searchParams.get('k') || '';
  if (path === '/relay' && key !== relayKey()) return socket.destroy();
  if (path === '/test-line' && !TEST_LINE) return socket.destroy();
  if (path !== '/relay' && path !== '/test-line') return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => relay(ws, path === '/relay' ? 'phone' : 'test'));
});

server.listen(PORT, () => {
  console.log(`Darz phone server on :${PORT}`);
  console.log(PUBLIC_URL ? `Twilio Voice webhook: ${PUBLIC_URL}/voice` : 'No PUBLIC_URL set: the phone line is off, the test line and records API still work.');
});
