// The repair loop, with no screen and no microphone: text in, the next step out.
// The app and the phone line both run on this, so a visit behaves the same whichever way she records it.
import { ROSTER, childById, type Child } from '../data/roster';
import { parseUtterance, type Parsed } from './parse';
import { matchChild, pickCandidate } from './match';
import { assess, checkValue, possible } from './growth';
import { newName } from './children';
import { emptyDraft, type Draft, type Field, type View } from '../types';
import type { Rec } from './store';

export const FIELDS: Field[] = ['weight', 'height'];
export const GIVE_UP_NAME = 'बच्चे का नाम समझ नहीं आया। सूची में से बच्चे को छू लीजिए।';
export const GIVE_UP_FIELD = 'यह रिकॉर्ड अधूरा रहा, इसलिए सेव नहीं किया। बाद में फिर कोशिश कीजिए।';

/** Decides the next screen from what is known. This is the whole repair loop in one place. */
export function nextView(d: Draft): View {
  if (!d.childId) {
    // A name on no list: ask whether this is a new child, and keep what she said about it meanwhile.
    if (d.newName) return { name: 'newchild', draft: d };
    if (d.candidates && d.candidates.length > 1) return { name: 'which', draft: d };
    if (d.tries.name >= 2) return { name: 'home', toast: GIVE_UP_NAME };
    return { name: 'listen', purpose: 'name', draft: d };
  }
  const child = childById(d.childId);
  // First question what was heard, then ask for what is missing.
  for (const f of FIELDS) {
    const v = d[f];
    if (v === undefined || d.accepted[f] === v) continue;
    if (!checkValue(child, f, v).ok) {
      if (d.tries.check >= 3) return { name: 'home', toast: GIVE_UP_FIELD };
      return { name: 'check', field: f, draft: d };
    }
  }
  for (const f of FIELDS) {
    if (d[f] !== undefined) continue;
    if (d.tries[f] >= 2) return { name: 'home', toast: GIVE_UP_FIELD };
    return { name: 'listen', purpose: f, draft: d };
  }
  return { name: 'confirm', draft: d };
}

export const ageOf = (p: Parsed) => ({ months: p.ageYearsOnly === undefined ? p.ageMonths : undefined, yearsOnly: p.ageYearsOnly });

const home = (): View => ({ name: 'home' });

/** Puts a heard number into the visit if this child could have it; otherwise notes it as dropped. */
function take(d: Draft, f: Field, v: number | undefined): boolean {
  if (v === undefined) return false;
  const child = d.childId ? childById(d.childId) : undefined;
  // Of two impossible numbers in one sentence, the first is the one said back (weight is asked for first).
  if (!possible(child, f, v)) { if (!d.dropped) d.dropped = { field: f, value: v }; return false; }
  d[f] = v;
  if (d.dropped?.field === f) d.dropped = undefined;
  return true;
}
const copy = (d: Draft): Draft => ({ ...d, tries: { ...d.tries }, accepted: { ...d.accepted }, low: [...d.low], notes: [...d.notes] });

/** A whole visit, or the child's name on its own. With allowNew, a name on no list is offered as a new child. */
export function onVisit(text: string, draft: Draft, roster: Child[] = ROSTER, allowNew = false): View {
  const p = parseUtterance(text);
  if (p.cancel) return home();
  const d = copy(draft);
  d.notes = Array.from(new Set([...draft.notes, ...p.notes]));
  d.followUp = p.followUp ?? draft.followUp;
  d.low = p.low;
  d.heard = text.trim();
  if (!d.childId) {
    const m = matchChild(text, roster, ageOf(p));
    // "Aman aaj nahi aaya": nothing to weigh, so nothing is recorded and no numbers are asked for.
    if (m.child && p.absent && p.weight === undefined && p.height === undefined) {
      return { name: 'home', absent: m.child.id, toast: `${m.child.nameHi.split(' ')[0]} आज ${m.child.sex === 'F' ? 'नहीं आई' : 'नहीं आया'}। रिकॉर्ड नहीं बनाया।` };
    }
    if (m.child) d.childId = m.child.id;
    else if (m.candidates.length > 1) d.candidates = m.candidates.map((c) => c.id);
    else {
      const name = allowNew && !p.done && !p.progress && !p.cancel ? newName(text) : undefined;
      if (name) d.newName = name;
      else d.tries.name++;
    }
  }
  d.dropped = undefined;
  take(d, 'weight', p.weight);
  take(d, 'height', p.height);
  return nextView(d);
}

/** "nahi, Sonu": partway through one child's visit she names a different child. */
export function namesAnother(text: string, draft: Draft, roster: Child[] = ROSTER): boolean {
  if (!draft.childId) return false;
  const m = matchChild(text, roster);
  return m.candidates.length > 0 && !m.candidates.some((c) => c.id === draft.childId);
}

/** One number she was asked for on its own. */
export function onField(field: Field, text: string, draft: Draft): View {
  const p = parseUtterance(text, field);
  if (p.cancel) return home();
  // She has moved on to another child before this one was finished: take the new sentence as that child's visit.
  if (namesAnother(text, draft)) return onVisit(text, emptyDraft());
  const d = copy(draft);
  d.low = draft.low.filter((f) => f !== field);
  d.heard = text.trim();
  const other: Field = field === 'weight' ? 'height' : 'weight';
  d.dropped = undefined;
  if (take(d, field, p[field])) delete d.accepted[field];
  else if (draft[field] === undefined) d.tries[field]++;
  if (p[other] !== undefined && d[field] !== undefined && p[field] !== undefined) take(d, other, p[other]);
  return nextView(d);
}

/** A number that could not be right, said again. */
export function onCheck(field: Field, text: string, draft: Draft): View {
  const p = parseUtterance(text, field);
  if (p.cancel) return home();
  if (namesAnother(text, draft)) return onVisit(text, emptyDraft());
  const d = copy(draft);
  d.tries.check++;
  d.heard = text.trim();
  const v = p[field];
  // "Sahi hai", "naya hai", "update mat karo": the number Darz heard is the right one. Keep it, do not ask again.
  if (v === undefined && (p.keep || (p.yes && !p.neg))) {
    d.accepted[field] = draft[field]!;
    return nextView(d);
  }
  d.dropped = undefined;
  if (v !== undefined && take(d, field, v)) {
    // Said the same unusual number twice: she means it. Accept it rather than argue.
    if (Math.abs(v - draft[field]!) < 0.051) d.accepted[field] = v;
  }
  return nextView(d);
}

/** Which of two children with the same name. */
export function onWhich(text: string, draft: Draft): View {
  const p = parseUtterance(text);
  if (p.cancel) return home();
  const picked = pickCandidate(text, (draft.candidates || []).map(childById), ageOf(p));
  if (picked) return nextView({ ...copy(draft), childId: picked.id, candidates: undefined });
  const d = copy(draft);
  d.tries.name++;
  if (d.tries.name >= 3) return { name: 'home', toast: GIVE_UP_NAME };
  return { name: 'which', draft: d };
}

/** A correction spoken over the read-back: "nahi, vajan aath kilo chaar sau". */
export function onCorrect(text: string, draft: Draft): View {
  const p = parseUtterance(text);
  if (namesAnother(text, draft)) {
    // "nahi, Sonu" drops this child. Without the no, another child's numbers must never land on this one:
    // stay at the read-back until she answers it.
    return p.neg ? onVisit(text, emptyDraft()) : { name: 'confirm', draft };
  }
  const d = copy(draft);
  d.heard = text.trim();
  d.dropped = undefined;
  for (const f of FIELDS) if (take(d, f, p[f])) { delete d.accepted[f]; d.low = d.low.filter((x) => x !== f); }
  return nextView(d);
}

/** The record a confirmed visit becomes, or null if the height falls outside the WHO table. */
export function makeRecord(d: Draft, date: string, at: number, via?: Rec['via']): Rec | null {
  const c = childById(d.childId!);
  const a = assess(c.sex, c.ageMonths, d.weight!, d.height!);
  if (!a) return null;
  return {
    childId: c.id, date, weight: d.weight!, height: d.height!, notes: d.notes, followUp: d.followUp,
    zone: a.zone, z: a.z, sd3: a.sd3, sd2: a.sd2, at, ...(via ? { via } : {}),
  };
}

/** Change since last month, in grams. Zero or less is the warning sign workers are trained to watch for. */
export const gainGrams = (child: Child, kg: number) => (child.last.weight === undefined ? undefined : Math.round((kg - child.last.weight) * 1000));
