// The second reader: what happens when the rules cannot make sense of a sentence.
//
// The rules always go first. They are instant, free, and never invent a number. Only when they get
// nowhere does the server ask Claude to read the sentence, and Claude's reading is not trusted as a
// record: it is turned back into a plain sentence and sent through the same rules, the same roster
// match, the same last-month check and the same read-back. Nothing is saved until she says yes.
//
// This file is the half that needs no network, so the tests cover it. The call to Claude is in server/claude.ts.
import { ROSTER, type Child } from '../data/roster';
import { parseUtterance } from './parse';
import { matchChild, pickCandidate } from './match';
import { tokenize, rk, dk } from './text';
import { ageOf, namesAnother } from './flow';
import { checkValue, possible } from './growth';
import type { View } from '../types';

export interface Reading {
  intent: 'visit' | 'yes' | 'no' | 'cancel' | 'done' | 'next' | 'repeat' | 'wait' | 'absent' | 'unclear';
  /** A child's id from the list given to the reader, or null. */
  child: string | null;
  weight_kg: number | null;
  height_cm: number | null;
  /** With intent "no": which value she says is wrong, if she said. */
  wrong_field: 'weight' | 'height' | null;
  /** A child's name she said that is not on the list, as she said it, or null. */
  new_name?: string | null;
}

export interface ReadContext {
  heard: string;
  /** The recogniser's other guesses for the same speech, when it gave any. */
  also_heard?: string[];
  /** What Darz asked just before she spoke. */
  darz_asked: string;
  waiting_for: string;
  current_child: string | null;
  /** Notes from her earlier visits with the child in hand ("was ill", "eats little"). */
  child_notes?: string[];
  /** Numbers already taken for this child in this visit, if any. */
  so_far: { weight_kg?: number; height_cm?: number } | null;
  /** Her list, with last month's numbers: what a reading can be weighed against. */
  children: { id: string; name: string; name_hindi: string; age_months?: number; last_weight_kg?: number; last_height_cm?: number }[];
}

/** A greeting, or "what do I say?". Answered with an example, never counted as a wrong name. */
export const SMALL_TALK = /(hello|hallo|\bhi\b|namaste|namaskar|kaise|kya\s+kar|kya\s+bol|madad|\bhelp\b|samajh|हेलो|हैलो|नमस्ते|नमस्कार|कैसे|क्या\s+कर|क्या\s+बोल|मदद|समझ)/i;

const words = (t: string) => (t.match(/[\p{L}\p{M}\d.]+/gu) || []).length;

// Small words that carry no information here. Anything else the rules did not recognise is a "stranger":
// a sign that part of the sentence went past them (another language, a misheard word).
const FILLER_EN = new Set(['ka', 'ki', 'ke', 'ko', 'se', 'hai', 'hain', 'h', 'aur', 'or', 'mein', 'me', 'aaj', 'abhi', 'uska', 'uski', 'iska', 'iski', 'yeh', 'ye', 'woh', 'vo', 'to', 'bhi', 'tha', 'thi', 'the', 'is', 'and', 'his', 'her', 'of', 'a', 'baccha', 'bachcha', 'bachche', 'bachchi', 'wali', 'wala', 'likho', 'likhiye', 'bolo', 'naam', 'name', 'child', 'has', 'weighs'].map(rk));
const FILLER_HI = new Set(['का', 'की', 'के', 'को', 'से', 'है', 'हैं', 'और', 'में', 'आज', 'अभी', 'उसका', 'उसकी', 'इसका', 'इसकी', 'यह', 'ये', 'वह', 'वो', 'तो', 'भी', 'था', 'थी', 'बच्चा', 'बच्चे', 'बच्ची', 'वाली', 'वाला', 'लिखो', 'लिखिए', 'बोलो', 'नाम'].map(dk));

function strangers(t: string, roster: Child[]): number {
  const surnames = new Set(roster.flatMap((c) => [...c.nameEn.split(/\s+/).slice(1).map(rk), ...c.nameHi.split(/\s+/).slice(1).map(dk)]));
  return tokenize(t).filter((x) => x.k === 'w'
    && !(x.roman ? FILLER_EN : FILLER_HI).has(x.key)
    && !surnames.has(x.key)
    && matchChild(x.raw, roster).candidates.length === 0).length;
}

const UNITS = new Set(['HUNDRED', 'THOUSAND', 'KILO', 'GRAM', 'CM', 'FEET', 'INCH']);
/** "panj sau gram": an unknown word sitting right where a number should be. The rules read past it and get the value wrong. */
function unreadNumber(t: string, roster: Child[]): boolean {
  const toks = tokenize(t);
  return toks.some((x, i) => {
    const next = toks[i + 1];
    return x.k === 'w' && !!next && next.k === 'tag' && UNITS.has(next.t)
      && !(x.roman ? FILLER_EN : FILLER_HI).has(x.key) && matchChild(x.raw, roster).candidates.length === 0;
  });
}

/**
 * Would the rules get anywhere with this sentence at this point in the visit? A number the rules found that
 * this child could not have, or that is far from last month, counts as not understood: recognisers swap
 * sound-alike numbers ("chaurasi"/"chauhattar"), so Claude reads it too, and the reading nearer last month wins.
 */
export function understood(view: View, text: string, roster: Child[] = ROSTER): boolean {
  if (!rulesGetIt(view, text, roster)) return false;
  const draft = 'draft' in view ? view.draft : undefined;
  const hint = view.name === 'listen' && (view.purpose === 'weight' || view.purpose === 'height') ? view.purpose : view.name === 'check' ? view.field : undefined;
  const p = parseUtterance(text.trim(), hint);
  const named = draft?.childId ? undefined : matchChild(text, roster).child;
  const kid = draft?.childId && !namesAnother(text, draft, roster) ? roster.find((c) => c.id === draft.childId) : named;
  for (const f of ['weight', 'height'] as const) {
    const v = p[f];
    if (v === undefined) continue;
    if (!possible(kid, f, v)) return false;
    // At the check she was asked about this very number: saying it again is an answer, not a mishearing.
    if (kid && !checkValue(kid, f, v).ok && !(view.name === 'check' && view.field === f && draft && Math.abs((draft[f] ?? -1) - v) < 0.051)) return false;
  }
  return true;
}

function rulesGetIt(view: View, text: string, roster: Child[]): boolean {
  const t = text.trim();
  if (!t) return true;
  const p = parseUtterance(t);
  if (p.repeat || p.wait || p.cancel) return true;
  const named = matchChild(t, roster).candidates.length > 0;
  const numbers = p.weight !== undefined || p.height !== undefined;
  /** A sentence that opens a visit: no child chosen yet. */
  const fresh = () => {
    if (!named) return p.done || !!p.progress || SMALL_TALK.test(t) || (p.yes && !p.neg && words(t) <= 3);
    // Both numbers found, or the child did not come: nothing more to learn. Otherwise it is understood
    // only when no word went past the rules ("Ravi", "Ravi tera kilo"), so a half-read sentence gets a second look.
    if ((p.weight !== undefined && p.height !== undefined) || p.absent) return !unreadNumber(t, roster);
    return strangers(t, roster) === 0;
  };
  // She has moved on to another child partway through this one ("Khushi das kilo…" while Rahul's height is
  // still being asked): the rules will start that child's visit, so the sentence is judged as a new visit.
  if ('draft' in view && view.name !== 'confirm' && namesAnother(t, view.draft, roster)) return fresh();
  switch (view.name) {
    case 'listen': {
      if (view.purpose === 'visit' || view.purpose === 'name') {
        if (view.draft.childId) return numbers || named || p.done;
        return fresh();
      }
      return parseUtterance(t, view.purpose)[view.purpose] !== undefined || (p.neg && named);
    }
    case 'which':
      return !!pickCandidate(t, (view.draft.candidates || []).map((id) => roster.find((c) => c.id === id)).filter((c): c is Child => !!c), ageOf(p));
    case 'check':
      return parseUtterance(t, view.field)[view.field] !== undefined || (p.neg && named) || !!p.keep || (p.yes && !p.neg);
    case 'confirm':
      return numbers || p.yes || p.neg || p.mentioned.length > 0;
    case 'result':
      // After a saved record the next thing she says is usually the next child: judge it as a new visit.
      return p.tomorrow || p.next || fresh();
    default:
      return fresh();
  }
}

const WAITING: Record<string, string> = {
  visit: "a child's name, weight and height",
  name: "the child's name",
  weight: 'the weight only',
  height: 'the height only',
  which: 'which of the listed children she means',
  check: 'whether to keep the number Darz heard (it is far from last month) or the correct number',
  confirm: 'yes or no to the read-back, or a correction',
  result: 'the next child, or that she is done',
};

export function contextFor(view: View, heard: string, lastLine: string, roster: Child[] = ROSTER, alsoHeard: string[] = [], notes: string[] = []): ReadContext {
  const draft = 'draft' in view ? view.draft : undefined;
  const stage = view.name === 'listen' ? view.purpose : view.name === 'check' ? `check` : view.name;
  const pool = view.name === 'which' && draft?.candidates?.length ? draft.candidates.map((id) => roster.find((c) => c.id === id)).filter((c): c is Child => !!c) : roster;
  return {
    heard,
    ...(alsoHeard.length ? { also_heard: alsoHeard.slice(0, 4) } : {}),
    darz_asked: lastLine,
    waiting_for: (WAITING[stage] || WAITING.visit) + (view.name === 'check' ? ` (${view.field})` : ''),
    current_child: draft?.childId ?? null,
    ...(notes.length ? { child_notes: notes.slice(-6) } : {}),
    so_far: draft && (draft.weight !== undefined || draft.height !== undefined) ? { weight_kg: draft.weight, height_cm: draft.height } : null,
    children: pool.map((c) => ({ id: c.id, name: c.nameEn, name_hindi: c.nameHi, age_months: c.ageMonths, last_weight_kg: c.last.weight, last_height_cm: c.last.height })),
  };
}

/**
 * Claude's reading, as a sentence the rules understand. Returns null when there is nothing usable,
 * and the original words then go to the rules as before.
 */
export function canonical(r: Reading, view: View, roster: Child[] = ROSTER, heard = ''): string | null {
  const draft = 'draft' in view ? view.draft : undefined;
  const child = r.child ? roster.find((c) => c.id === r.child) : undefined;
  // Anything outside what a child under three can weigh or measure is dropped, not passed on.
  let w = r.weight_kg !== null && r.weight_kg > 0.5 && r.weight_kg < 40 ? Math.round(r.weight_kg * 100) / 100 : undefined;
  let h = r.height_cm !== null && r.height_cm > 20 && r.height_cm < 140 ? Math.round(r.height_cm * 10) / 10 : undefined;
  // Two readers, one sentence. Where the rules also found a number and the two disagree, the one nearer this
  // child's last month is taken ("das kilo panj sau gram": rules 10, Claude 10.5; "lambai chhiyasi": rules 86,
  // Claude 66). Whichever is taken is still checked against last month and read back to her.
  const kid = child ?? (draft?.childId ? roster.find((c) => c.id === draft.childId) : undefined);
  const own = heard ? parseUtterance(heard) : undefined;
  const nearer = (claude: number | undefined, rules: number | undefined, last: number | undefined) =>
    claude === undefined ? rules : rules === undefined || last === undefined ? claude : Math.abs(rules - last) < Math.abs(claude - last) ? rules : claude;
  if (r.intent === 'visit' && own) { w = nearer(w, own.weight, kid?.last.weight); h = nearer(h, own.height, kid?.last.height); }
  // After a record is saved, the reader may start the next child or end the call, nothing else:
  // marking a referral as done stays with words the rules know.
  if (view.name === 'result' && !['visit', 'done', 'next'].includes(r.intent)) return null;
  switch (r.intent) {
    // A yes means something only where Darz asked a yes-or-no: the read-back, and "shall I keep the number I heard?".
    case 'yes': return view.name === 'confirm' || view.name === 'check' ? 'haan' : null;
    case 'no': return r.wrong_field ? `nahi, ${r.wrong_field === 'weight' ? 'vajan' : 'lambai'}` : 'nahi';
    case 'cancel': return 'cancel';
    case 'done': return 'bas';
    case 'next': return 'agla';
    case 'repeat': return 'dobara';
    case 'wait': return 'ruko';
    case 'absent': return child && !draft?.childId ? `${child.nameEn} nahi aaya` : null;
    case 'visit': {
      const parts: string[] = [];
      if (child && !draft?.childId) {
        if (view.name === 'which' && !(draft?.candidates || []).includes(child.id)) return null;
        parts.push(child.nameEn);
      } else if (!child && !draft?.childId && r.new_name && /^[\p{L}\p{M} ]{2,40}$/u.test(r.new_name.trim())) {
        // A child who is not on her list yet: the name goes on so that Darz can offer to add the child.
        parts.push(r.new_name.trim());
      } else if (child && draft?.childId && child.id !== draft.childId) {
        // She named a different child mid-visit. The name is passed on so that the rules decide, as they do
        // for her own words: at an unfinished step that child's visit starts, at the read-back the yes is asked
        // for again. Without the name, that child's numbers would be taken for the child in hand.
        parts.push(child.nameEn);
      }
      if (w !== undefined) parts.push(`vajan ${w} kilo`);
      if (h !== undefined) parts.push(`lambai ${h} cm`);
      return parts.length ? parts.join(', ') : null;
    }
    default: return null;
  }
}
