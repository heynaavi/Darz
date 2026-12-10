// One spoken sentence in, structured fields out. No model, no network:
// the same sentence always gives the same answer, and a number is never invented.
import { tokenize, type Tok, type Tag } from './text';

export type Field = 'weight' | 'height';

export interface Parsed {
  weight?: number;
  height?: number;
  ageMonths?: number;
  ageYearsOnly?: number;
  notes: string[];
  followUp?: string;
  /** Fields guessed from a bare number with no unit or keyword. */
  low: Field[];
  /** Fields the speaker named ("vajan", "lambai"), with or without a value. */
  mentioned: Field[];
  yes: boolean;
  neg: boolean;
  cancel: boolean;
  next: boolean;
  done: boolean;
  tomorrow: boolean;
  /** "dobara bolo": say the last line again. */
  repeat: boolean;
  /** "ruko", "ek minute": she needs a moment, usually to weigh the child. */
  wait: boolean;
}

const UNIT_TAGS: Tag[] = ['KILO', 'GRAM', 'CM', 'YEAR', 'MONTH', 'DAY', 'HUNDRED', 'THOUSAND', 'WAIT'];
// Units that start a new quantity: a number in front of one of these is not the tail of the previous number.
const OWNS_NUMBER: Tag[] = ['KILO', 'YEAR', 'MONTH', 'DAY', 'HUNDRED', 'THOUSAND', 'WAIT'];
const ILL: Partial<Record<Tag, string>> = {
  ILL_DAST: 'दस्त', ILL_BUKHAR: 'बुखार', ILL_KHANSI: 'खांसी', ILL_ULTI: 'उल्टी', ILL_SARDI: 'सर्दी',
};

const tagAt = (toks: Tok[], i: number): Tag | undefined => {
  const t = toks[i];
  return t && t.k === 'tag' ? t.t : undefined;
};

/** Reads one spoken number starting at i: "saade aath", "teen sau", "chaurasi point paanch", "84.5". */
export function readNumber(toks: Tok[], i: number): { v: number; next: number } | null {
  let add = 0;
  const first = tagAt(toks, i);
  if (first === 'ONE_HALF') return { v: 1.5, next: i + 1 };
  if (first === 'TWO_HALF') return { v: 2.5, next: i + 1 };
  if (first === 'HALF_PLUS') { add = 0.5; i++; }
  else if (first === 'QUARTER_PLUS') { add = 0.25; i++; }
  else if (first === 'QUARTER_MINUS') { add = -0.25; i++; }
  else if (first === 'HUNDRED') return { v: 100, next: i + 1 };

  const t = toks[i];
  if (!t || t.k !== 'num') return null;
  let v = t.v;
  i++;

  // "aath hazaar teen sau gram" = 8300 grams.
  if (tagAt(toks, i) === 'THOUSAND') {
    v *= 1000;
    i++;
    const rest = readNumber(toks, i);
    if (rest && rest.v < 1000 && !OWNS_NUMBER.includes(tagAt(toks, rest.next) as Tag)) { v += rest.v; i = rest.next; }
    return { v: v + add, next: i };
  }

  if (tagAt(toks, i) === 'HUNDRED') {
    v *= 100;
    i++;
    const more = toks[i];
    // "ek sau paanch" = 105, but not "teen sau gram do din": a number that owns a unit is not ours.
    if (more && more.k === 'num' && more.v < 100 && !OWNS_NUMBER.includes(tagAt(toks, i + 1) as Tag)) {
      v += more.v;
      i++;
    }
  }

  if (tagAt(toks, i) === 'POINT') {
    let digits = '';
    let j = i + 1;
    while (j < toks.length && digits.length < 2) {
      const d = toks[j];
      if (!d || d.k !== 'num' || !Number.isInteger(d.v) || d.v > 99) break;
      // "point paanch, do din se dast": the "do" belongs to "din", not to the decimal.
      if (digits.length > 0 && UNIT_TAGS.includes(tagAt(toks, j + 1) as Tag)) break;
      digits += String(d.v);
      j++;
    }
    if (digits) {
      v += parseFloat('0.' + digits);
      i = j;
    }
  }
  return { v: v + add, next: i };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function parseUtterance(text: string, hint?: Field): Parsed {
  const toks = tokenize(text);
  const out: Parsed = {
    notes: [], low: [], mentioned: [],
    yes: false, neg: false, cancel: false, next: false, done: false, tomorrow: false, repeat: false, wait: false,
  };
  let pending: Field | undefined;
  let last: Field | undefined;
  let correcting = false;
  let years: number | undefined;
  let months: number | undefined;
  let days: number | undefined;

  const set = (f: Field, v: number, sure: boolean) => {
    out[f] = round2(v);
    out.low = out.low.filter((x) => x !== f);
    if (!sure) out.low.push(f);
    last = f;
    pending = undefined;
    correcting = false;
  };

  let i = 0;
  while (i < toks.length) {
    const tag = tagAt(toks, i);
    if (tag) {
      if (tag === 'WT') { pending = 'weight'; if (!out.mentioned.includes('weight')) out.mentioned.push('weight'); }
      else if (tag === 'HT') { pending = 'height'; if (!out.mentioned.includes('height')) out.mentioned.push('height'); }
      else if (tag === 'NEG') { out.neg = true; correcting = true; }
      else if (tag === 'YES') out.yes = true;
      else if (tag === 'CANCEL') out.cancel = true;
      else if (tag === 'NEXT') out.next = true;
      else if (tag === 'DONE') out.done = true;
      else if (tag === 'TOMORROW') out.tomorrow = true;
      else if (tag === 'REPEAT') out.repeat = true;
      else if (tag === 'WAIT') out.wait = true;
      else if (tag === 'ORS') { if (!out.notes.includes('ORS दिया')) out.notes.push('ORS दिया'); }
      else if (ILL[tag]) { if (!out.notes.includes(ILL[tag]!)) out.notes.push(ILL[tag]!); }
    }

    const num = readNumber(toks, i);
    if (!num) { i++; continue; }
    i = num.next;
    const unit = tagAt(toks, i);

    if (unit === 'KILO') {
      i++;
      let kg = num.v;
      const g = readNumber(toks, i);
      if (g) {
        const after = tagAt(toks, g.next);
        if (after === 'GRAM') { kg += g.v / 1000; i = g.next + 1; }
        else if (g.v >= 100 && g.v < 1000 && !UNIT_TAGS.includes(after as Tag)) { kg += g.v / 1000; i = g.next; }
      }
      set('weight', kg, true);
    } else if (unit === 'GRAM') {
      i++;
      if (num.v >= 1000) set('weight', num.v / 1000, true);
    } else if (unit === 'CM') {
      i++;
      set('height', num.v, true);
    } else if (unit === 'YEAR') { i++; years = num.v; }
    else if (unit === 'MONTH') { i++; months = num.v; }
    else if (unit === 'DAY') { i++; days = num.v; }
    else if (unit === 'WAIT') { i++; out.wait = true; }
    else if (pending) set(pending, num.v, true);
    else if (correcting && last) set(last, num.v, true);
    else if (hint) set(hint, num.v, true);
    else if (num.v >= 30 && num.v <= 130 && out.height === undefined) set('height', num.v, false);
    else if (num.v >= 1.5 && num.v < 30 && out.weight === undefined) set('weight', num.v, false);
  }

  if (years !== undefined || months !== undefined) {
    out.ageMonths = Math.round((years || 0) * 12 + (months || 0));
    if (months === undefined && years !== undefined) out.ageYearsOnly = years;
  }
  if (days !== undefined) {
    const idx = out.notes.findIndex((n) => Object.values(ILL).includes(n));
    if (idx >= 0) out.notes[idx] = `${out.notes[idx]} · ${days} दिन से`;
  }
  if (/(next\s*week|agle\s*haft[ae]|अगले\s*हफ़?्ते|अगले\s*सप्ताह|नेक्स्ट\s*वीक)/i.test(text.normalize('NFC'))) out.followUp = 'अगले हफ़्ते';
  return out;
}
