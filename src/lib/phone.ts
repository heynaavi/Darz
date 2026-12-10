// The phone line and the app are one product: records made on a call show up here within seconds,
// and a call in progress shows as a live card on the home screen.
// On a host with no Darz server (the static demo site) the requests fail quietly and nothing shows.
import { useEffect, useState } from 'react';
import { store, type Rec } from './store';

export interface LiveCall { id: string; channel: 'phone' | 'test'; heard: string; said: string; childId?: string; at: number }

let calls: LiveCall[] = [];
let online = false;
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

async function poll() {
  let wait = 2000;
  try {
    const r = await fetch('/api/state', { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const s = (await r.json()) as { records: Rec[]; calls: LiveCall[] };
    store.merge(s.records);
    calls = s.calls;
    online = true;
  } catch {
    calls = [];
    online = false;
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
  return { calls, online };
}
