// The second reader as Vercel functions, so the hosted app (darz.qwee.ai) can ask Claude too.
// Only the plain request-and-answer routes live here. The phone line and the test call need a
// long-lived WebSocket server, which Vercel functions cannot hold: those stay in server/index.ts.
//
// Built into api/_lib/vercel.js by `npm run api:build` (the files in api/ re-export from it).
// Keys are read from Vercel's own environment variables, never from the browser bundle.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { reader } from './claude';
import { runAgent } from './agent';
import { cleanSnapshot } from '../src/lib/agent';
import { voice } from './voice';
import { hear, MAX_CLIP } from './hear';
import { understood, contextFor, canonical } from '../src/lib/reader';
import type { View } from '../src/types';
import { ROSTER, cleanChild, type Child } from '../src/data/roster';

type Req = IncomingMessage & { body?: unknown };

const json = (res: ServerResponse, code: number, body: unknown) => {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};
const state = () => ({ on: reader.on, provider: reader.provider, model: reader.model, error: reader.error() });
const voiceState = () => ({ on: voice.on, error: voice.error() });
const hearState = () => ({ on: hear.on, error: hear.error() });

// The site is public and every reading is paid for, so each warm instance answers at most 40 a minute.
const reads: number[] = [];
const allowRead = () => {
  const now = Date.now();
  while (reads.length && now - reads[0] > 60_000) reads.shift();
  if (reads.length >= 40) return false;
  reads.push(now);
  return true;
};

async function bodyOf(req: Req): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') return req.body as Record<string, unknown>;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 120_000) break; }
  return raw ? JSON.parse(raw) : {};
}

export function health(_req: Req, res: ServerResponse) {
  json(res, 200, { ok: true, phone: false, token: false, host: 'vercel', reader: state(), voice: voiceState(), hear: hearState() });
}

/** What the app polls. There is no phone line on Vercel, so no shared records and no live calls: only the reader's state. */
export function status(_req: Req, res: ServerResponse) {
  json(res, 200, { records: [], calls: [], still: true, reader: state(), voice: voiceState(), hear: hearState() });
}

/** The centre's list plus the children the worker added on her phone, as she sent them. */
const withAdded = (x: unknown): Child[] => [...ROSTER, ...(Array.isArray(x) ? x.slice(0, 60).map(cleanChild).filter((c): c is Child => !!c) : [])];

/** A short list of short strings from the request, whatever was sent. */
const strings = (x: unknown, n: number): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string').map((s) => s.slice(0, 200)).slice(0, n) : []);

export async function read(req: Req, res: ServerResponse) {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  if (!reader.on || !allowRead()) return json(res, 200, { text: null });
  let body: Record<string, unknown>;
  try { body = await bodyOf(req); } catch { return json(res, 400, { error: 'bad json' }); }
  const text = String(body.text || '').slice(0, 300);
  const view = body.view as View | undefined;
  if (!text.trim() || !view || typeof view.name !== 'string') return json(res, 400, { error: 'text and view are needed' });
  const roster = withAdded(body.added);
  if (understood(view, text, roster)) return json(res, 200, { text: null });
  const reading = await reader.read(contextFor(view, text, String(body.last || '').slice(0, 300), roster, strings(body.guesses, 4), strings(body.notes, 6)));
  json(res, 200, { text: reading ? canonical(reading, view, roster, text) : null });
}

/** A trace of how the app tried to speak one line, from a phone, written to the log for debugging sound. No personal data. */
export async function diag(req: Req, res: ServerResponse) {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  let body: Record<string, unknown>;
  try { body = await bodyOf(req); } catch { return json(res, 400, { error: 'bad json' }); }
  console.log(`diag: ${JSON.stringify(body).slice(0, 3000)}`);
  res.statusCode = 204;
  res.end();
}

/** One spoken line as MP3 in the natural voice. 204 when it is off, so the app uses the phone's voice. */
export async function speakLine(req: Req, res: ServerResponse) {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  let body: Record<string, unknown>;
  try { body = await bodyOf(req); } catch { return json(res, 400, { error: 'bad json' }); }
  const [audio, marks] = await Promise.all([voice.speak(String(body.text || ''), String(body.lang || 'hi'), !!body.slow), voice.marks(String(body.text || ''), String(body.lang || 'hi'), !!body.slow)]);
  if (!audio) { res.statusCode = 204; res.setHeader('X-Darz-Voice', `${voice.on ? 'skipped' : 'off'}${voice.kind() ? `; ${voice.kind()}` : ''}`); return res.end(); }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Cache-Control', 'no-store');
  // When each word starts, so the app can light the words up as they are said.
  if (marks?.length) res.setHeader('X-Darz-Marks', marks.join(','));
  res.end(Buffer.from(audio));
}

/** What she said, from a short recording (?lang=hi). 204 when Deepgram is off or failed: the app then uses the phone's recogniser. */
export async function hearClip(req: Req, res: ServerResponse) {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST a recording' });
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > MAX_CLIP) return json(res, 413, { error: 'too long' }); chunks.push(c as Buffer); }
  const q = new URL(req.url || '/', 'http://x').searchParams;
  const names = (q.get('names') || '').split('|').filter(Boolean);
  const out = await hear.clip(Buffer.concat(chunks), String(req.headers['content-type'] || ''), names);
  if (!out) { res.statusCode = 204; res.setHeader('X-Darz-Hear', hear.on ? 'failed' : 'off'); return res.end(); }
  json(res, 200, out);
}

/** The children in a list she said or typed at once. {children: null} when the reader is off: the app then splits names itself. */
export async function listChildren(req: Req, res: ServerResponse) {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  if (!reader.on || !allowRead()) return json(res, 200, { children: null });
  let body: Record<string, unknown>;
  try { body = await bodyOf(req); } catch { return json(res, 400, { error: 'bad json' }); }
  const text = String(body.text || '').slice(0, 4000);
  if (!text.trim()) return json(res, 400, { error: 'text is needed' });
  json(res, 200, { children: await reader.children(text) });
}

/** One turn of the agent: her sentence and the register as it stands in, actions and a spoken reply out. {reply: null} when it is off. */
export async function agentTurn(req: Req, res: ServerResponse) {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  if (!reader.on || !allowRead()) return json(res, 200, { reply: null });
  let body: Record<string, unknown>;
  try { body = await bodyOf(req); } catch { return json(res, 400, { error: 'bad json' }); }
  const text = String(body.text || '').slice(0, 400);
  const snap = cleanSnapshot(body.state);
  if (!text.trim() || !snap) return json(res, 400, { error: 'text and state are needed' });
  json(res, 200, { reply: await runAgent(text, snap, strings(body.guesses, 4)) });
}
