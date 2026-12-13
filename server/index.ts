// Darz on any phone. Twilio answers the call, ConversationRelay turns her Hindi into text and our
// replies back into speech, and this server runs the same repair loop the app uses (src/lib/call.ts).
//
// Starts with no keys at all, so `docker compose up` never breaks: without Twilio settings it still
// serves the records API and the free test line, and /voice answers with a short "not set up" line.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { parseUtterance } from '../src/lib/parse';
import { matchChild } from '../src/lib/match';
import type { Snapshot } from '../src/lib/agent';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { Call, type CallStore } from '../src/lib/call';
import { ROSTER, cleanChild, type Child } from '../src/data/roster';
import type { Rec } from '../src/lib/store';
import { reader } from './claude';
import { runAgent } from './agent';
import { cleanSnapshot } from '../src/lib/agent';
import { voice as tts } from './voice';
import { hear, MAX_CLIP } from './hear';
import { understood, contextFor, canonical } from '../src/lib/reader';
import type { View } from '../src/types';
import { isLang, localeOf, type Lang } from '../src/lib/lang';

// The language the phone line starts in. She can change it on the call by asking ("Marathi mein bolo").
const LINE_LANG: Lang = isLang(process.env.DARZ_LANG) ? process.env.DARZ_LANG : 'hi';

const env = process.env;
const DATA_DIR_EARLY = env.DATA_DIR || join(process.cwd(), 'data');
const PORT = Number(env.PORT || 8080);
/**
 * The public https address Twilio reaches this server at. Set PUBLIC_URL, or run `npm run tunnel`, which opens a
 * Cloudflare quick tunnel and writes its address to data/public-url.txt: read fresh each time, so a new tunnel
 * needs no restart.
 */
const publicUrl = (): string => {
  if (env.PUBLIC_URL) return env.PUBLIC_URL.replace(/\/$/, '');
  try { return readFileSync(join(DATA_DIR_EARLY, 'public-url.txt'), 'utf8').trim().replace(/\/$/, ''); } catch { return ''; }
};
const AUTH_TOKEN = env.TWILIO_AUTH_TOKEN || '';
const WORKERS = (env.DARZ_WORKERS || '').split(',').map((s) => s.trim()).filter(Boolean);
const DATA_DIR = DATA_DIR_EARLY;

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
interface Live { id: string; from: string; channel: 'phone' | 'test'; heard: string; said: string; childId?: string; at: number; read?: string }
const live = new Map<string, Live>();
const unfinished = new Map<string, string>();

// The second reader costs money per call, so one browser cannot ask it more than this often.
const reads: number[] = [];
const allowRead = () => {
  const now = Date.now();
  while (reads.length && now - reads[0] > 60_000) reads.shift();
  if (reads.length >= 40) return false;
  reads.push(now);
  return true;
};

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
  const url = publicUrl() + (req.url || '');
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
  // A call Darz placed ("call me") comes from the Twilio number: the worker is the one called.
  const from = (params.get('Direction') || '').startsWith('outbound') ? params.get('To') || '' : params.get('From') || '';
  const PUBLIC_URL = publicUrl();
  if (!PUBLIC_URL) return send(res, 200, sayAndHang('दर्ज की फ़ोन लाइन अभी चालू नहीं है।'), 'text/xml');
  if (WORKERS.length && !WORKERS.includes(from)) return send(res, 200, sayAndHang('यह नंबर दर्ज में नहीं है। अपनी सुपरवाइज़र से बात कीजिए।'), 'text/xml');

  const greeting = new Call(store, undefined, LINE_LANG).greeting(unfinished.get(from));
  const wss = PUBLIC_URL.replace(/^http/, 'ws') + '/relay?k=' + relayKey();
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="${xml(wss)}" language="${localeOf(LINE_LANG)}" welcomeGreeting="${xml(greeting)}" hints="${xml(HINTS)}" dtmfDetection="true" interruptible="speech">
      <Parameter name="from" value="${xml(from)}"/>
    </ConversationRelay>
  </Connect>
  <Hangup/>
</Response>`;
  send(res, 200, body, 'text/xml');
}

/** One ConversationRelay session. The free test line speaks the same messages, so both run here. */
function relay(ws: WebSocket, channel: 'phone' | 'test', startLang: Lang = LINE_LANG) {
  const call = new Call(store, undefined, startLang);
  let spoken: Lang = startLang;
  let id = '';
  let from = '';
  let silence: ReturnType<typeof setTimeout> | undefined;

  const recent: Snapshot['recent'] = [];
  const say = (line: string, end = false) => {
    if (silence) clearTimeout(silence);
    if (line) recent.push({ who: 'darz', text: line });
    if (recent.length > 12) recent.splice(0, recent.length - 12);
    const l = live.get(id);
    if (l && line) { l.said = line; l.at = Date.now(); }
    // She asked for another language: tell the line to listen and speak in it from here on.
    if (call.lang !== spoken) {
      spoken = call.lang;
      ws.send(JSON.stringify({ type: 'language', ttsLanguage: localeOf(spoken), transcriptionLanguage: localeOf(spoken) }));
    }
    if (line) ws.send(JSON.stringify({ type: 'text', token: line, last: true, lang: localeOf(spoken) }));
    if (end) { setTimeout(() => ws.send(JSON.stringify({ type: 'end', handoffData: JSON.stringify({ reason: 'done' }) })), 200); return; }
    // ConversationRelay has no silence event: wait about as long as the line takes to say, then a few seconds more.
    silence = setTimeout(() => { const r = call.onSilence(); say(r.say, r.end); }, 7000 + line.length * 90);
  };
  const track = () => {
    const l = live.get(id);
    const v = call.view;
    if (l) l.childId = 'draft' in v ? v.draft.childId : v.name === 'result' ? v.childId : undefined;
  };

  // One message at a time: a sentence may wait on the second reader, and the next must not overtake it.
  let queue: Promise<void> = Promise.resolve();
  ws.on('message', (raw) => { queue = queue.then(() => handle(raw.toString())).catch((e) => console.error(e)); });

  const handle = async (raw: string) => {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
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
      if (silence) clearTimeout(silence);
      const heard = String(m.voicePrompt || '');
      const l = live.get(id);
      if (l) { l.heard = heard; l.read = undefined; l.at = Date.now(); }
      recent.push({ who: 'worker', text: heard });
      // Between visits, a sentence with no child and no number is a question or a chat ("kitne baaki hain",
      // "kam vazan mein kya khilaun"): the same agent the app uses answers it in words. A visit stays with the rules.
      const v = call.view;
      const atRest = v.name === 'home' || v.name === 'result' || (v.name === 'listen' && (v.purpose === 'visit' || v.purpose === 'name') && !v.draft.childId);
      const p = parseUtterance(heard);
      const reply = p.yes || p.neg || p.done || p.repeat || p.wait || p.cancel || heard.trim().split(/\s+/).length < 2;
      if (atRest && !reply && p.weight === undefined && p.height === undefined && !matchChild(heard, ROSTER).candidates.length) {
        const a = await runAgent(heard, callSnapshot(call.lang, recent), []);
        if (a && a.say.trim() && a.actions.every((x) => x.t === 'feedback' || x.t === 'tour')) {
          for (const x of a.actions) if (x.t === 'feedback') console.log(`feedback (phone): ${x.text}`);
          if (l) l.read = undefined;
          return say(a.say.trim());
        }
      }
      // The rules go first. Only a sentence they cannot use is shown to Claude, and Claude's reading
      // goes back through the same rules as a plain sentence, so it is checked and read back like any other.
      let text = heard;
      if (reader.on && !call.understands(heard)) {
        const reading = await reader.read(call.context(heard));
        const better = reading && call.rephrase(reading, heard);
        if (better) {
          text = better;
          if (l) l.read = better;
          if (channel === 'test' && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'info', reader: 'claude', read: better }));
        }
      }
      const r = call.onSpeech(text);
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
  };
  ws.on('close', () => {
    if (silence) clearTimeout(silence);
    call.onHangup();
    if (call.unfinished && from) unfinished.set(from, call.unfinished);
    live.delete(id);
  });
}

/** What the agent is told on a call: every child with last month's numbers and today's record, and the call so far. */
function callSnapshot(lang: Lang, recent: Snapshot['recent']): Snapshot {
  const todays = store.todays();
  return {
    date: today(),
    language: lang,
    children: ROSTER.map((c) => {
      const r = todays.find((x) => x.childId === c.id);
      return {
        id: c.id, name: c.nameEn, name_hindi: c.nameHi, sex: c.sex,
        ...(c.ageMonths !== undefined ? { age_months: c.ageMonths } : {}),
        last_month: { weight_kg: c.last.weight, height_cm: c.last.height },
        ...(r ? { today: { weight_kg: r.weight, height_cm: r.height, zone: r.zone, ...(r.referral ? { referral: r.referral } : {}) } } : {}),
      };
    }),
    recent: recent.slice(-12),
  };
}

// ---------- "Call me": Darz rings the worker's phone (works on a Twilio trial, to a verified number) ----------
const CALL_TO = (env.DARZ_CALL_TO || WORKERS[0] || '').trim();
const canCallMe = () => !!(env.TWILIO_ACCOUNT_SID && AUTH_TOKEN && env.TWILIO_NUMBER && CALL_TO && publicUrl());
let lastCallMe = 0;
async function callMe(): Promise<{ ok: boolean; error?: string }> {
  if (!canCallMe()) return { ok: false, error: 'not set up' };
  if (Date.now() - lastCallMe < 20_000) return { ok: false, error: 'busy' };
  lastCallMe = Date.now();
  const sid = env.TWILIO_ACCOUNT_SID!;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${AUTH_TOKEN}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: CALL_TO, From: env.TWILIO_NUMBER!, Url: publicUrl() + '/voice', Method: 'POST' }).toString(),
  }).catch(() => null);
  if (!r || !r.ok) { const t = r ? await r.text().catch(() => '') : 'no network'; console.error('call me failed:', r?.status, t.slice(0, 300)); return { ok: false, error: 'twilio' }; }
  console.log('call me: ringing the worker');
  return { ok: true };
}
const lineState = () => ({ on: !!publicUrl(), callMe: canCallMe(), number: env.TWILIO_NUMBER || '' });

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
    const readerState = { on: reader.on, provider: reader.provider, model: reader.model, error: reader.error() };
    const voiceState = { on: tts.on, error: tts.error() };
    const hearState = { on: hear.on, error: hear.error() };
    if (path === '/api/health') return send(res, 200, JSON.stringify({ ok: true, phone: !!publicUrl(), token: !!voiceToken(), reader: readerState, voice: voiceState, hear: hearState }));
    // What she said, from a short recording. 204 when Deepgram is off or failed: the app then uses the phone's recogniser.
    if (path === '/api/hear' && req.method === 'POST') {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const c of req) { size += (c as Buffer).length; if (size > MAX_CLIP) return send(res, 413, JSON.stringify({ error: 'too long' })); chunks.push(c as Buffer); }
      const q = new URL(req.url || '/', 'http://x').searchParams;
      const names = (q.get('names') || '').split('|').filter(Boolean);
      const out = await hear.clip(Buffer.concat(chunks), String(req.headers['content-type'] || ''), names);
      if (!out) { res.writeHead(204, { 'X-Darz-Hear': hear.on ? 'failed' : 'off' }); return res.end(); }
      return send(res, 200, JSON.stringify(out));
    }
    // A spoken line in the natural voice, for the app. 204 when it is off: the app then uses the phone's own voice.
    if (path === '/api/diag' && req.method === 'POST') {
      const body = await readBody(req);
      console.log(`diag: ${body.slice(0, 3000)}`);
      res.writeHead(204); return res.end();
    }
    if (path === '/api/speak' && req.method === 'POST') {
      let body: { text?: string; lang?: string; slow?: boolean };
      try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, JSON.stringify({ error: 'bad json' })); }
      const [audio, marks] = await Promise.all([tts.speak(String(body.text || ''), String(body.lang || 'hi'), !!body.slow), tts.marks(String(body.text || ''), String(body.lang || 'hi'), !!body.slow)]);
      if (!audio) { res.writeHead(204, { 'X-Darz-Voice': tts.on ? 'skipped' : 'off' }); return res.end(); }
      // When each word starts, so the app can light the words up as they are said.
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', ...(marks?.length ? { 'X-Darz-Marks': marks.join(',') } : {}) });
      return res.end(Buffer.from(audio));
    }
    // The app's own second read: the same question the phone line asks, for a sentence typed or spoken in the browser.
    if (path === '/api/read' && req.method === 'POST') {
      if (!reader.on || !allowRead()) return send(res, 200, JSON.stringify({ text: null }));
      let body: { text?: string; view?: View; last?: string; guesses?: unknown; notes?: unknown; added?: unknown };
      try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, JSON.stringify({ error: 'bad json' })); }
      const text = String(body.text || '').slice(0, 300);
      const view = body.view;
      if (!text.trim() || !view || typeof view.name !== 'string') return send(res, 400, JSON.stringify({ error: 'text and view are needed' }));
      const roster: Child[] = [...ROSTER, ...(Array.isArray(body.added) ? body.added.slice(0, 60).map(cleanChild).filter((c): c is Child => !!c) : [])];
      if (understood(view, text, roster)) return send(res, 200, JSON.stringify({ text: null }));
      const list = (x: unknown, n: number) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string').map((s) => s.slice(0, 200)).slice(0, n) : []);
      const reading = await reader.read(contextFor(view, text, String(body.last || '').slice(0, 300), roster, list(body.guesses, 4), list(body.notes, 6)));
      return send(res, 200, JSON.stringify({ text: reading ? canonical(reading, view, roster, text) : null }));
    }
    // One turn of the agent, for a sentence the rules could not place.
    if (path === '/api/agent' && req.method === 'POST') {
      if (!reader.on || !allowRead()) return send(res, 200, JSON.stringify({ reply: null }));
      let body: { text?: string; state?: unknown; guesses?: unknown };
      try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, JSON.stringify({ error: 'bad json' })); }
      const text = String(body.text || '').slice(0, 400);
      const snap = cleanSnapshot(body.state);
      if (!text.trim() || !snap) return send(res, 400, JSON.stringify({ error: 'text and state are needed' }));
      const also = Array.isArray(body.guesses) ? body.guesses.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 200)).slice(0, 4) : [];
      return send(res, 200, JSON.stringify({ reply: await runAgent(text, snap, also) }));
    }
    // The children in a list she said or typed at once. {children: null} when the reader is off: the app then splits names itself.
    if (path === '/api/children' && req.method === 'POST') {
      if (!reader.on || !allowRead()) return send(res, 200, JSON.stringify({ children: null }));
      let body: { text?: string };
      try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, JSON.stringify({ error: 'bad json' })); }
      const text = String(body.text || '').slice(0, 4000);
      if (!text.trim()) return send(res, 400, JSON.stringify({ error: 'text is needed' }));
      return send(res, 200, JSON.stringify({ children: await reader.children(text) }));
    }
    // "Reset today's records" in the evaluator panel: clears today's records here too, so a demo starts clean.
    if (path === '/api/reset' && req.method === 'POST') {
      if (!TEST_LINE) return send(res, 403, JSON.stringify({ error: 'off' }));
      const d = today();
      records = records.filter((r) => r.date !== d);
      persist();
      return send(res, 200, JSON.stringify({ ok: true }));
    }
    if (path === '/api/state') {
      const calls = [...live.values()].filter((l) => Date.now() - l.at < 5 * 60_000);
      return send(res, 200, JSON.stringify({ records: store.todays(), calls, line: lineState(), reader: readerState, voice: voiceState, hear: hearState }));
    }
    if (path === '/api/call-me' && req.method === 'POST') {
      const out = await callMe();
      return send(res, out.ok ? 200 : out.error === 'busy' ? 429 : 503, JSON.stringify(out));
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
  const asked = new URL(req.url || '/', 'http://x').searchParams.get('lang');
  wss.handleUpgrade(req, socket, head, (ws) => relay(ws, path === '/relay' ? 'phone' : 'test', path === '/test-line' && isLang(asked) ? asked : LINE_LANG));
});

server.listen(PORT, () => {
  console.log(`Darz phone server on :${PORT}`);
  console.log(publicUrl() ? `Twilio Voice webhook: ${publicUrl()}/voice` : 'No public address yet: run `npm run tunnel`, or set PUBLIC_URL. The test line and records API work meanwhile.');
  console.log(canCallMe() ? `Call me: rings ${CALL_TO.slice(0, 4)}…${CALL_TO.slice(-2)} from ${env.TWILIO_NUMBER}.` : 'Call me: off (needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_NUMBER, DARZ_CALL_TO and a public address).');
  console.log(reader.on ? `Second reader: Claude (${reader.model}) through ${reader.provider === 'bedrock' ? 'Amazon Bedrock' : 'the Claude API'}.` : 'Second reader: off (no Bedrock or Claude key set). The rules work alone.');
  if (reader.on) void reader.warm();
});
