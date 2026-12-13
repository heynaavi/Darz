// The phone line and the app are one product: records made on a call show up here within seconds,
// and a call in progress shows as a live card on the home screen.
// On a host with no Darz server (the static demo site) the requests fail quietly and nothing shows.
import { useEffect, useState } from 'react';
import { store, type Rec } from './store';
import type { View } from '../types';
import { setCloudVoice, setCloudEars } from './speech';
import { ROSTER } from '../data/roster';
import type { AgentReply, Snapshot } from './agent';

export interface LiveCall { id: string; channel: 'phone' | 'test'; heard: string; said: string; childId?: string; at: number; read?: string }

export interface ReaderState { on: boolean; provider: 'bedrock' | 'anthropic' | null; model: string | null; error: string }

let calls: LiveCall[] = [];
let reader: ReaderState | undefined;
let online = false;
/** True on a host that answers the reader but has no phone line (Vercel). */
let still = false;
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

async function poll() {
  let wait = 2000;
  try {
    const r = await fetch('/api/state', { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const s = (await r.json()) as { records: Rec[]; calls: LiveCall[]; reader?: ReaderState; still?: boolean; voice?: { on: boolean }; hear?: { on: boolean } };
    setCloudVoice(!!s.voice?.on);
    setCloudEars(!!s.hear?.on);
    reader = s.reader;
    store.merge(s.records);
    calls = s.calls;
    online = true;
    // A host with no phone line (Vercel) has nothing new to say between visits: ask once a minute, not every 2 s.
    still = !!s.still;
    if (still) wait = 60000;
  } catch {
    calls = [];
    setCloudVoice(false);
    setCloudEars(false);
    online = false;
    still = false;
    reader = undefined;
    wait = 30000;
  }
  subs.forEach((f) => f());
  timer = setTimeout(poll, document.visibilityState === 'visible' ? wait : 15000);
}

export function usePhoneLine() {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((x) => x + 1);
    subs.add(f);
    if (!timer) poll();
    return () => { subs.delete(f); };
  }, []);
  return { calls, online, reader, still };
}

/** Clears today's records on the Darz server too, so records made by phone do not come back after a reset. */
export const resetServer = () => fetch('/api/reset', { method: 'POST' }).catch(() => undefined);

/**
 * Asks the second reader about a sentence the rules could not use. Resolves to a plainer sentence,
 * or to the same words when there is no server, no key, no answer in time, or nothing better.
 */
export async function secondRead(text: string, view: View, last = '', guesses: string[] = [], notes: string[] = []): Promise<string> {
  if (!online || !reader?.on) return text;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 7000);
    const r = await fetch('/api/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, view, last, guesses, notes, added: ROSTER.filter((c) => c.added).slice(0, 60) }), signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return text;
    const j = (await r.json()) as { text: string | null };
    return j.text || text;
  } catch { return text; }
}

/** One turn of the agent, for a sentence the rules could not place. Null when there is no server, no key, or no answer in time. */
export async function askAgent(text: string, state: Snapshot, guesses: string[] = []): Promise<AgentReply | null> {
  if (!online || !reader?.on) return null;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 19000);
    const r = await fetch('/api/agent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, state, guesses }), signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = (await r.json()) as { reply: AgentReply | null };
    return j.reply && Array.isArray(j.reply.actions) ? j.reply : null;
  } catch { return null; }
}
