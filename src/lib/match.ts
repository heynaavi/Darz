// Finding which child she means. Names are matched only against her own list:
// a short closed list is far easier to hear correctly than "any name in India".
import { tokenize, dk, rk, lev } from './text';
import type { Child } from '../data/roster';

interface Keys { firstHi: string[]; firstEn: string[]; restHi: string[]; restEn: string[] }

function keysOf(c: Child): Keys {
  const hi = c.nameHi.split(/\s+/);
  const en = c.nameEn.split(/\s+/);
  const firstHi = [dk(hi[0])];
  const firstEn = [rk(en[0])];
  for (const a of c.alias || []) (/^[A-Za-z]+$/.test(a) ? firstEn : firstHi).push(/^[A-Za-z]+$/.test(a) ? rk(a) : dk(a));
  return { firstHi, firstEn, restHi: hi.slice(1).map(dk), restEn: en.slice(1).map(rk) };
}

const close = (a: string, b: string) => {
  if (a === b) return true;
  const n = Math.min(Array.from(a).length, Array.from(b).length);
  return n >= 4 && lev(a, b) <= 1;
};

export interface MatchResult { child?: Child; candidates: Child[] }

export function matchChild(text: string, roster: Child[], age?: { months?: number; yearsOnly?: number }): MatchResult {
  const words = tokenize(text).filter((t) => t.k === 'w') as Extract<ReturnType<typeof tokenize>[number], { k: 'w' }>[];
  const hits: { c: Child; surname: boolean }[] = [];
  for (const c of roster) {
    const k = keysOf(c);
    const first = words.some((w) => (w.roman ? k.firstEn : k.firstHi).some((x) => close(w.key, x)));
    if (!first) continue;
    const rest = w2(words, k);
    hits.push({ c, surname: rest });
  }
  if (hits.length === 0) return { candidates: [] };
  if (hits.length === 1) return { child: hits[0].c, candidates: [hits[0].c] };

  const withSurname = hits.filter((h) => h.surname);
  if (withSurname.length === 1) return { child: withSurname[0].c, candidates: hits.map((h) => h.c) };

  const pool = (withSurname.length ? withSurname : hits).map((h) => h.c);
  if (age?.yearsOnly !== undefined) {
    const y = pool.filter((c) => Math.floor(c.ageMonths / 12) === age.yearsOnly);
    if (y.length === 1) return { child: y[0], candidates: pool };
  } else if (age?.months !== undefined) {
    const near = pool.filter((c) => Math.abs(c.ageMonths - age.months!) <= 3);
    if (near.length === 1) return { child: near[0], candidates: pool };
  }
  return { candidates: pool };
}

function w2(words: { key: string; roman: boolean }[], k: Keys): boolean {
  if (k.restHi.length === 0 && k.restEn.length === 0) return false;
  return words.some((w) => (w.roman ? k.restEn : k.restHi).some((x) => close(w.key, x)));
}

/** Answer to "which Pinky?": by age ("do saal wali"), by surname, or "pehli / doosri". */
export function pickCandidate(text: string, candidates: Child[], age?: { months?: number; yearsOnly?: number }): Child | undefined {
  const m = matchChild(text, candidates, age);
  if (m.child) return m.child;
  const words = tokenize(text).filter((t) => t.k === 'w') as { k: 'w'; key: string; roman: boolean }[];
  for (const c of candidates) if (w2(words, keysOf(c))) return c;
  if (age?.yearsOnly !== undefined) {
    const y = candidates.filter((c) => Math.floor(c.ageMonths / 12) === age.yearsOnly);
    if (y.length === 1) return y[0];
  }
  if (age?.months !== undefined) {
    const near = candidates.filter((c) => Math.abs(c.ageMonths - age.months!) <= 3);
    if (near.length === 1) return near[0];
  }
  const t = text.normalize('NFC');
  if (/(पहल[ीा]|pehl[ia]|pahl[ia]|first)/i.test(t)) return candidates[0];
  if (/(दूसर[ीा]|dusr[ia]|doosr[ia]|second)/i.test(t)) return candidates[1];
  return undefined;
}
