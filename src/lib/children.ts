// Adding many children at once, from Settings: she says or types a list, Darz reads it into rows she can
// check, and the rows become children on this phone (store.addChildren), on every screen from then on.
import { ROSTER, type Child } from '../data/roster';
import { possible } from './growth';
import { tokenize } from './text';

/** One child as read from her list, before she adds it. */
export interface Row {
  key: string;
  nameHi: string;
  nameEn: string;
  sex: 'F' | 'M' | null;
  /** Judged from the name, not said: shown so she can change it. */
  sexGuessed: boolean;
  ageMonths?: number;
  weight?: number;
  height?: number;
}

let n = 0;
const key = () => `r${Date.now().toString(36)}${(n++).toString(36)}`;
const DEVANAGARI = /[ऀ-ॿ]/;

// Words between names that are not names.
const JOINERS = /\s*(?:[,;\n।|]+|\s(?:और|अउर|aur|or|and|fir|phir|फिर|फ़िर|next|अगला|agla)\s)\s*/i;
const NOISE = /^(?:\d+[.)]?\s*|(?:नाम|naam|name)\s*[:-]?\s*|(?:और|aur|and|fir|phir|फिर|फ़िर|next|agla|अगला)\s+)+/i;

/** Names only, by splitting her text: what is used when Claude cannot be asked. */
export function splitNames(text: string): Row[] {
  return text
    .split(JOINERS)
    .map((s) => s.replace(NOISE, '').replace(/[.!?:]+$/g, '').trim())
    .filter((s) => s.length >= 2 && s.length <= 40 && !/\d/.test(s))
    .map((name) => ({ key: key(), nameHi: name, nameEn: name, sex: null, sexGuessed: false }));
}

interface Listed { name_hindi: string; name_english: string; sex: 'F' | 'M' | null; sex_guessed: boolean; age_months: number | null; weight_kg: number | null; height_cm: number | null }

/** Claude's reading of the list when the server has it, else the names split here. Never throws. */
export async function readList(text: string): Promise<{ rows: Row[]; by: 'claude' | 'rules' }> {
  try {
    const ctl = new AbortController();
    const t = window.setTimeout(() => ctl.abort(), 28000);
    const r = await fetch('/api/children', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal: ctl.signal });
    window.clearTimeout(t);
    if (r.ok) {
      const { children } = (await r.json()) as { children: Listed[] | null };
      if (children) return { rows: children.map(fromListed).filter((x): x is Row => !!x), by: 'claude' };
    }
  } catch { /* offline or slow: split the names here */ }
  return { rows: splitNames(text), by: 'rules' };
}

function fromListed(c: Listed): Row | null {
  const hi = (c.name_hindi || '').trim();
  const en = (c.name_english || '').trim();
  if (!hi && !en) return null;
  const age = c.age_months !== null && c.age_months >= 0 && c.age_months <= 72 ? Math.round(c.age_months) : undefined;
  // A number no child could have is left out, as everywhere else in Darz.
  const w = c.weight_kg !== null && possible(undefined, 'weight', c.weight_kg) ? Math.round(c.weight_kg * 100) / 100 : undefined;
  const h = c.height_cm !== null && possible(undefined, 'height', c.height_cm) ? Math.round(c.height_cm * 10) / 10 : undefined;
  return { key: key(), nameHi: hi || en, nameEn: en || hi, sex: c.sex, sexGuessed: !!c.sex && c.sex_guessed, ageMonths: age, weight: w, height: h };
}

// Words that come before or after a child's name in a visit but are not part of it.
const NOT_NAME = new Set([
  'ka', 'ki', 'ke', 'kaa', 'hai', 'he', 'aur', 'or', 'and', 'is', 'the', 'of', 'ji', 'naam', 'name', 'aaj', 'ye', 'yeh', 'ek', 'new', 'naya', 'nayi',
  'bachcha', 'bachchi', 'bacha', 'baccha', 'bacchi', 'bachi', 'child', 'baby', 'ladka', 'ladki', 'beta', 'beti', 'boy', 'girl', 'mera', 'meri', 'wala', 'wali', 'please', 'hello',
  'उसका', 'का', 'की', 'के', 'है', 'हैं', 'और', 'जी', 'नाम', 'आज', 'यह', 'ये', 'एक', 'नया', 'नई', 'बच्चा', 'बच्ची', 'लड़का', 'लड़की', 'बेटा', 'बेटी', 'मेरा', 'मेरी',
  'वाला', 'वाली', 'चा', 'ची', 'चे', 'आहे', 'आणि', 'नवीन', 'बाळ', 'मुलगा', 'मुलगी',
]);

/** The name at the start of a visit sentence for a child not on her list ("Mohan Yadav 9 kilo" → "Mohan Yadav"). */
export function newName(text: string): string | undefined {
  const words: string[] = [];
  for (const t of tokenize(text)) {
    if (t.k !== 'w') { if (words.length) break; continue; }
    const raw = t.raw;
    if (NOT_NAME.has(raw.toLowerCase())) { if (words.length) break; continue; }
    if (Array.from(raw).length < 2) continue;
    words.push(raw.charAt(0).toUpperCase() + raw.slice(1));
    if (words.length === 3) break;
  }
  return words.length ? words.join(' ') : undefined;
}

/** True when the sentence opens with a word that could be somebody's name: not a field, not a "no", not a number. */
export function opensWithName(text: string): boolean {
  for (const t of tokenize(text)) return t.k === 'w' && Array.from(t.raw).length >= 2 && !NOT_NAME.has(t.raw.toLowerCase());
  return false;
}

/** "Ladki", "beta", "girl", "मुलगा": the sex she said, if she said one. */
export function sexOf(text: string): 'F' | 'M' | undefined {
  const t = text.toLowerCase();
  const girl = /(ladki|ladaki|beti|girl|female|mulgi|लड़की|लडकी|बेटी|बच्ची|मुलगी|लेकरी)/.test(t);
  const boy = /(ladka|ladaka|beta\b|boy|male|mulga|लड़का|लडका|बेटा|मुलगा)/.test(t.replace(/female/g, ''));
  return girl && !boy ? 'F' : boy && !girl ? 'M' : undefined;
}

const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

/** The child already on her list with this name, if any (same Hindi or English name). */
export function already(r: Row): Child | undefined {
  const hi = norm(r.nameHi), en = norm(r.nameEn);
  return ROSTER.find((c) => norm(c.nameHi) === hi || norm(c.nameEn) === en);
}

export const ready = (r: Row) => !!r.sex && !!(r.nameHi.trim() || r.nameEn.trim());

/** A row she has checked, as a child of this centre. */
export function toChild(r: Row): Child {
  const hi = r.nameHi.trim() || r.nameEn.trim();
  const en = r.nameEn.trim() || hi;
  return {
    id: `a${Date.now().toString(36)}${(n++).toString(36)}`,
    nameHi: DEVANAGARI.test(hi) || !DEVANAGARI.test(en) ? hi : en,
    nameEn: en,
    sex: r.sex!,
    ageMonths: r.ageMonths,
    last: { weight: r.weight, height: r.height },
    added: true,
  };
}
