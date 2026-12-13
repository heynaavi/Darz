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
  /** The height was said in feet or inches and turned into centimetres. */
  feet?: boolean;
  /** "aaj nahi aaya": the child did not come today. */
  absent?: boolean;
  /** "sahi hai", "naya hai", "update mat karo": keep the number Darz heard, it is right. */
  keep?: boolean;
  /** "kitne baaki hain?": how far the day has got. */
  progress?: boolean;
}

// "What you heard is right": the answer to "last month it was 8.7, today I heard 12.8, shall I keep it?".
// Spoken many ways: it is right, it is new, write this, do not change it.
const KEEP = new RegExp([
  String.raw`\b(sa?hi+|sahee|theek|thik)\s*(hai|he|h|tha|hain)?\b`, 'सही', 'ठीक',
  String.raw`\b(yahi|wahi|vahi|yehi)\b`, 'यही', 'वही', String.raw`\b(hech|tech)\b`, 'हेच', 'तेच',
  String.raw`\b(naya|nayi|naye|naveen|navin)\b`, 'नया', 'नई', 'नयी', 'नवीन', String.raw`\bnew\b`,
  String.raw`\b(likh|likho|likhiye|likh\s*do|lihaa?|liha)\b`, 'लिख', 'लिहा',
  String.raw`\b(rakho|rakh\s*do)\b`, 'रखो',
  String.raw`(update|badal|badlo|badli|change)\w*\s*(mat|nahi|na|nako|mut)\b`, String.raw`\bmat\s+(update|badal|badlo|change)`,
  String.raw`मत\s*बदल`, String.raw`बदल\S*\s*(मत|नहीं|ना)`, String.raw`बदलू\s*नको`, String.raw`\bbadlu\s*nako\b`,
  String.raw`don'?t\s*(change|update)`, String.raw`\bno\s*change\b`, String.raw`\bkeep\b`,
  String.raw`\b(correct|right)\b`, String.raw`\bbilkul\b`, 'बिल्कुल', String.raw`\b(barobar|barabar)\b`, 'बरोबर',
].join('|'), 'i');
// "It is not right": never a keep, even with "sahi" or "theek" in it.
const WRONG = new RegExp([
  String.raw`\b(sa?hi+|theek|thik|barobar)\s*(nahi|nahin|nai|nahee)\b`, String.raw`सही\s*नहीं`, String.raw`ठीक\s*नहीं`, String.raw`बरोबर\s*नाही`,
  String.raw`\b(galat|galt|chuk|chukiche)\b`, 'गलत', 'ग़लत', 'चूक', String.raw`\bwrong\b`, String.raw`not\s*(right|correct)`,
].join('|'), 'i');

// "Kitne baaki hain?", "kaun bacha hai", "how many left", "किती राहिले".
const PROGRESS = new RegExp([
  String.raw`\b(kitne|kitni|kitna|kiti|how\s*many)\b.*\b(baa?ki|bache?|bachey|reh|rah[ei]?|hue|ho\s*gaye|left|done|remaining|rahile|zale|jhale)\b`,
  String.raw`\b(baa?ki|bache?)\b.*\b(kitne|kitni|kiti|kaun|kon)\b`, String.raw`\b(kaun|kon)\s*(baa?ki|bacha|bachi|bache|reh)`,
  String.raw`(कितने|कितनी|किती).*(बाकी|बचे|रह|हुए|हो\s*गए|राहिले|झाले)`, String.raw`(बाकी|बचे).*(कितने|कितनी|किती|कौन)`, String.raw`कौन\s*(बाकी|बचा|बची|बचे)`,
].join('|'), 'i');

const UNIT_TAGS: Tag[] = ['KILO', 'GRAM', 'CM', 'FEET', 'INCH', 'YEAR', 'MONTH', 'DAY', 'HUNDRED', 'THOUSAND', 'WAIT'];
// Units that start a new quantity: a number in front of one of these is not the tail of the previous number.
const OWNS_NUMBER: Tag[] = ['KILO', 'FEET', 'INCH', 'YEAR', 'MONTH', 'DAY', 'HUNDRED', 'THOUSAND', 'WAIT'];
const ILL: Partial<Record<Tag, string>> = {
  ILL_DAST: 'दस्त', ILL_BUKHAR: 'बुखार', ILL_KHANSI: 'खांसी', ILL_ULTI: 'उल्टी', ILL_SARDI: 'सर्दी',
};

const tagAt = (toks: Tok[], i: number): Tag | undefined => {
  const t = toks[i];
  return t && t.k === 'tag' ? t.t : undefined;
};

/** Reads one spoken number starting at i: "saade aath", "teen sau", "chaurasi point paanch", "84.5". */
export function readNumber(toks: Tok[], i: number, tail = true): { v: number; next: number } | null {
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
    if (tail && more && more.k === 'num' && more.v < 100 && !OWNS_NUMBER.includes(tagAt(toks, i + 1) as Tag)) {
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
  // English "don't" / "do not" would read as Hindi "do" (two): say it the Hindi way first.
  text = text.replace(/\b(don'?t|do\s+not)\b/gi, 'mat');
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
      const g = readNumber(toks, i, false);
      if (g) {
        let grams = g.v;
        let end = g.next;
        // "aath sau pachas gram" is 850 grams, but in "aath sau, chhiyasi centimeter" the 86 is her height.
        const t = toks[end];
        if (tagAt(toks, end - 1) === 'HUNDRED' && t && t.k === 'num' && t.v < 100 && Number.isInteger(t.v)) {
          const afterTail = tagAt(toks, end + 1);
          const ownsUnit = afterTail !== undefined && afterTail !== 'GRAM' && UNIT_TAGS.includes(afterTail);
          const looksLikeHeight = afterTail !== 'GRAM' && t.v >= 55 && out.height === undefined;
          if (!ownsUnit && !looksLikeHeight) { grams += t.v; end++; }
        }
        const after = tagAt(toks, end);
        if (after === 'GRAM') { kg += grams / 1000; i = end + 1; }
        else if (grams >= 100 && grams < 1000 && !UNIT_TAGS.includes(after as Tag)) { kg += grams / 1000; i = end; }
      }
      set('weight', kg, true);
    } else if (unit === 'GRAM') {
      i++;
      if (num.v >= 1000) set('weight', num.v / 1000, true);
    } else if (unit === 'CM') {
      i++;
      set('height', num.v, true);
    } else if (unit === 'FEET') {
      // A tape in feet: "teen foot do inch". Turned into centimetres and read back, so she can catch it.
      i++;
      let cm = num.v * 30.48;
      const inch = readNumber(toks, i);
      if (inch && tagAt(toks, inch.next) === 'INCH') { cm += inch.v * 2.54; i = inch.next + 1; }
      set('height', Math.round(cm * 2) / 2, false);
      out.feet = true;
    } else if (unit === 'INCH') {
      i++;
      set('height', Math.round(num.v * 2.54 * 2) / 2, false);
      out.feet = true;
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
  // Marathi "हो" is yes, but "हो गया" is Hindi for done, so it counts only when it stands alone.
  if (/^\s*(ho|हो)[\s,.!]*((barobar|barabar|बरोबर|aahe|ahe|आहे)[\s,.!]*)*$/i.test(text.normalize('NFC'))) out.yes = true;
  if (/(aal[ai]\s+nahi|आल[ाी]\s+नाही|did\s*n[o']?t\s+come|not\s+come|nahi[n]?\s+aa?y[aie]\b|नहीं\s+आ(या|ई|यी|ए)|\babsent\b|gair\s*haa?zir|गैर\s*हाज़?िर|अनुपस्थित|chhutti\s+par|छुट्टी\s+पर)/i.test(text.normalize('NFC'))) out.absent = true;
  if (/(ho\s*ga?ya|हो\s*गया|that'?s\s*all)/i.test(text.normalize('NFC'))) out.done = true;
  if (PROGRESS.test(text.normalize('NFC'))) out.progress = true;
  if (WRONG.test(text.normalize('NFC'))) { out.yes = false; out.neg = true; }
  else if (KEEP.test(text.normalize('NFC'))) out.keep = true;
  if (/(next\s*week|agle\s*haft[ae]|अगले\s*हफ़?्ते|अगले\s*सप्ताह|नेक्स्ट\s*वीक)/i.test(text.normalize('NFC'))) out.followUp = 'अगले हफ़्ते';
  return out;
}
