// The agent: what Darz does with a sentence the rules cannot place.
//
// Its one goal is to keep today's register right. It is given the register as it stands (every child,
// last month's numbers, what is already done today, the last few lines of the conversation) and a small
// set of tools. It never writes a record itself: a tool call becomes an *action*, and the app carries
// each action out through the same checks a spoken visit goes through (could this child weigh that,
// is it far from last month, which WHO zone). A number the checks doubt is asked about, not saved.
//
// This file is the half with no network and no model in it, so the tests cover it: the snapshot the
// agent sees, the tools and what each one answers, and the actions that come back to the app.
// The loop that calls Claude is in server/agent.ts.
import type { Child } from '../data/roster';
import { assess, checkValue, possible, type Zone } from './growth';
import type { Lang } from './lang';
import { parseUtterance } from './parse';

export interface SnapChild {
  id: string;
  name: string;
  name_hindi: string;
  sex: 'F' | 'M';
  age_months?: number;
  last_month?: { weight_kg?: number; height_cm?: number };
  today?: { weight_kg: number; height_cm: number; zone: Zone; referral?: 'done' | 'tomorrow' };
  absent_today?: boolean;
  /** A red-zone child from an earlier day whose referral she put off. */
  referral_owed?: boolean;
  notes?: string[];
}

export interface Snapshot {
  date: string;
  /** The language Darz answers in. She may speak any. */
  language: Lang;
  /** Her last sentence showed its language plainly, so the answer is in `language` whatever the agent thinks it heard. */
  language_certain?: boolean;
  children: SnapChild[];
  /** The last lines of the conversation, oldest first. "done" lines are what Darz did. */
  recent: { who: 'worker' | 'darz' | 'done'; text: string }[];
}

export type Action =
  | { t: 'visit'; child: string; weight?: number; height?: number; note?: string; confirmed?: boolean }
  | { t: 'absent'; child: string }
  | { t: 'add'; ref: string; nameHi: string; nameEn: string; sex: 'F' | 'M'; ageMonths?: number }
  | { t: 'refer'; child: string; status: 'done' | 'tomorrow' }
  | { t: 'remove'; child: string }
  | { t: 'feedback'; text: string }
  /** She asked how to use Darz: the app shows its short visual tour. */
  | { t: 'tour' };

export interface AgentReply {
  actions: Action[];
  /** What Darz says back, in her language. Empty when the actions speak for themselves. */
  say: string;
  /** How many times the model was asked, and how long it took in all. */
  steps: number;
  ms: number;
  /** The language she spoke this sentence in, when the agent could tell. */
  lang?: Lang;
}

/** The tools as the model sees them. Descriptions say what each does and when to use it. */
export const TOOLS = [
  {
    name: 'record_visit',
    description: "Write a child's weight and/or height for today. Use it for a new visit and for a correction to a visit already recorded today: give only the number that changes and the other is kept. Darz checks every number against last month. If a number is missing or looks doubtful, Darz itself asks her on screen and by voice, and the result says so. Set confirmed to true only when she has already been asked about that exact number and said it is right.",
    input_schema: {
      type: 'object' as const,
      properties: {
        child_id: { type: 'string', description: 'An id from the children list. For a child you are adding in this same turn, the name_english you gave to add_child.' },
        weight_kg: { type: 'number', description: 'Only if she said it. Kilograms, e.g. 9.2 for "nau kilo do sau".' },
        height_cm: { type: 'number', description: 'Only if she said it. Centimetres.' },
        said: { type: 'string', description: "Her exact words for this child's numbers, copied from worker_said without changing them (for example \"saat kilo aath sau, unhattar\"). Darz reads them a second time to check your numbers." },
        note: { type: 'string', description: 'Something she said about the child (ill, not eating), in her words. Optional.' },
        confirmed: { type: 'boolean', description: 'True only after she confirmed a number Darz doubted.' },
      },
      required: ['child_id'],
    },
  },
  {
    name: 'mark_absent',
    description: 'Note that one or more children did not come today. They are not weighed and no longer count as left to do.',
    input_schema: { type: 'object' as const, properties: { child_ids: { type: 'array', items: { type: 'string' } } }, required: ['child_ids'] },
  },
  {
    name: 'add_child',
    description: "Add a child who is not on the list. Use it only when she has said the child is new, or has answered yes when asked, and the sex is known (she said it, or it is certain from words like beti, ladka). To record numbers for the new child in the same turn, call record_visit after it with child_id set to the same name_english.",
    input_schema: {
      type: 'object' as const,
      properties: {
        name_hindi: { type: 'string', description: 'The name in Devanagari.' },
        name_english: { type: 'string', description: 'The same name in Roman letters.' },
        sex: { type: 'string', enum: ['F', 'M'] },
        age_months: { type: 'number', description: 'Only if she said the age.' },
      },
      required: ['name_hindi', 'name_english', 'sex'],
    },
  },
  {
    name: 'set_referral',
    description: 'For a child in the red zone today: note that she has referred the child to the NRC ("done"), or will do it tomorrow ("tomorrow").',
    input_schema: { type: 'object' as const, properties: { child_id: { type: 'string' }, status: { type: 'string', enum: ['done', 'tomorrow'] } }, required: ['child_id', 'status'] },
  },
  {
    name: 'note_feedback',
    description: "Keep something she says about the Darz app itself for the team that builds it: a complaint, a wish, praise, something that did not work (\"aawaz nahi aati\", \"yeh button chhota hai\", \"accha app hai\"). Not for anything about a child. After it, thank her in one short sentence.",
    input_schema: { type: 'object' as const, properties: { text: { type: 'string', description: 'What she said, in her words.' } }, required: ['text'] },
  },
  {
    name: 'show_tour',
    description: 'Show her the short visual tour of how Darz works (how to say a visit, what the colours mean, how to correct, where her records are, what she can ask). Use it when she asks how to use the app, what it can do, or to be taught or shown ("kaise chalate hain", "sikhao", "kya kya kar sakti ho", "help"). After it, end your turn with no text: the tour speaks for itself.',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'remove_record',
    description: "Take out today's record for a child, when she says it was recorded by mistake or for the wrong child. To change a number, use record_visit instead.",
    input_schema: { type: 'object' as const, properties: { child_id: { type: 'string' } }, required: ['child_id'] },
  },
];

const num = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const str = (x: unknown, n = 80): string => (typeof x === 'string' ? x.slice(0, n).trim() : '');
const round = (v: number, f: 'weight' | 'height') => (f === 'weight' ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10);

/** A snapshot from the browser, cut down to what is expected. The endpoint is public, so nothing is taken on trust. */
export function cleanSnapshot(x: unknown): Snapshot | null {
  if (!x || typeof x !== 'object') return null;
  const s = x as Record<string, unknown>;
  if (!Array.isArray(s.children)) return null;
  const zone = (z: unknown): Zone => (z === 'red' || z === 'yellow' ? z : 'green');
  const children: SnapChild[] = [];
  for (const raw of s.children.slice(0, 90)) {
    if (!raw || typeof raw !== 'object') continue;
    const c = raw as Record<string, unknown>;
    const id = str(c.id, 40);
    if (!id || (c.sex !== 'F' && c.sex !== 'M')) continue;
    const lm = (c.last_month || {}) as Record<string, unknown>;
    const td = c.today as Record<string, unknown> | undefined;
    children.push({
      id, name: str(c.name), name_hindi: str(c.name_hindi), sex: c.sex,
      ...(num(c.age_months) !== undefined ? { age_months: num(c.age_months) } : {}),
      last_month: { weight_kg: num(lm.weight_kg), height_cm: num(lm.height_cm) },
      ...(td && num(td.weight_kg) !== undefined && num(td.height_cm) !== undefined
        ? { today: { weight_kg: num(td.weight_kg)!, height_cm: num(td.height_cm)!, zone: zone(td.zone), ...(td.referral === 'done' || td.referral === 'tomorrow' ? { referral: td.referral } : {}) } } : {}),
      ...(c.absent_today ? { absent_today: true } : {}),
      ...(c.referral_owed ? { referral_owed: true } : {}),
      ...(Array.isArray(c.notes) ? { notes: c.notes.map((n) => str(n, 120)).filter(Boolean).slice(-4) } : {}),
    });
  }
  const recent = (Array.isArray(s.recent) ? s.recent : []).slice(-12).flatMap((r): Snapshot['recent'] => {
    const o = r as Record<string, unknown>;
    const who: Snapshot['recent'][number]['who'] | null = o?.who === 'worker' || o?.who === 'darz' || o?.who === 'done' ? o.who : null;
    const text = str(o?.text, 300);
    return who && text ? [{ who, text }] : [];
  });
  return {
    date: str(s.date, 10),
    language: s.language === 'mr' || s.language === 'en' ? s.language : 'hi',
    ...(s.language_certain === true ? { language_certain: true } : {}),
    children, recent,
  };
}

const asChild = (c: SnapChild): Child => ({ id: c.id, nameHi: c.name_hindi, nameEn: c.name, sex: c.sex, ageMonths: c.age_months, last: { weight: c.last_month?.weight_kg, height: c.last_month?.height_cm } });
const WORD = { weight: 'weight', height: 'height' } as const;
const UNIT = { weight: 'kg', height: 'cm' } as const;

export interface ToolOutcome {
  /** What the model is told. */
  result: Record<string, unknown>;
  /** False when the model has to hear the result and say or do something more (a wrong id, an impossible number). */
  settled: boolean;
}

/**
 * Carries out one tool call against the snapshot. Nothing is saved here: a call that can go ahead adds an
 * action for the app, and the snapshot is updated so a later call in the same turn sees it.
 */
export function runTool(snap: Snapshot, name: string, input: unknown, actions: Action[]): ToolOutcome {
  const a = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const kid = (id: unknown) => snap.children.find((c) => c.id === str(id, 40)) ?? snap.children.find((c) => c.id.startsWith('new') && c.name.toLowerCase() === str(id, 40).toLowerCase());
  const unknown = (id: unknown): ToolOutcome => ({ settled: false, result: { ok: false, problem: `There is no child with id "${str(id, 40)}". Use an id from the children list, or ask her which child she means.` } });

  switch (name) {
    case 'record_visit': {
      const c = kid(a.child_id);
      if (!c) return unknown(a.child_id);
      const child = asChild(c);
      const said: Partial<Record<'weight' | 'height', number>> = {};
      // Two readers, one sentence: the rules read her words for this child too. Where both found a number and
      // they differ, the one nearer last month is taken (a model drops "aath sau" as easily as a recogniser swaps
      // two sound-alike numbers). Whichever is taken is still checked against last month and read back to her.
      const own = str(a.said, 200) ? parseUtterance(str(a.said, 200)) : undefined;
      for (const f of ['weight', 'height'] as const) {
        const model = num(f === 'weight' ? a.weight_kg : a.height_cm);
        const rules = model !== undefined ? own?.[f] : undefined;
        const last = child.last[f];
        const v = model === undefined ? undefined : rules === undefined || last === undefined || !possible(child, f, rules) ? model : Math.abs(rules - last) < Math.abs(model - last) ? rules : model;
        if (v !== undefined) said[f] = round(v, f);
      }
      if (said.weight === undefined && said.height === undefined && !c.today) {
        actions.push({ t: 'visit', child: c.id, ...(str(a.note, 200) ? { note: str(a.note, 200) } : {}) });
        return { settled: true, result: { ok: true, saved: false, darz_is_asking: 'the weight and height', say_nothing_more: true } };
      }
      // A number this child cannot have: the visit still goes to the app with what she said, and the app's own
      // engine drops that number, keeps the other, tells her why and asks for it again.
      const off = (['weight', 'height'] as const).find((f) => said[f] !== undefined && !possible(child, f, said[f]!));
      if (off) {
        actions.push({ t: 'visit', child: c.id, ...(said.weight !== undefined ? { weight: said.weight } : {}), ...(said.height !== undefined ? { height: said.height } : {}), ...(str(a.note, 200) ? { note: str(a.note, 200) } : {}) });
        return { settled: true, result: { ok: true, saved: false, darz_is_asking: `for the ${WORD[off]} again, because ${said[off]} ${UNIT[off]} cannot be right (last month ${child.last[off] ?? 'unknown'})`, say_nothing_more: true } };
      }
      const confirmed = a.confirmed === true;
      const weight = said.weight ?? c.today?.weight_kg;
      const height = said.height ?? c.today?.height_cm;
      const action: Action = { t: 'visit', child: c.id, ...(said.weight !== undefined ? { weight: said.weight } : {}), ...(said.height !== undefined ? { height: said.height } : {}), ...(str(a.note, 200) ? { note: str(a.note, 200) } : {}), ...(confirmed ? { confirmed } : {}) };
      const doubt = (['weight', 'height'] as const).find((f) => said[f] !== undefined && !confirmed && !checkValue(child, f, said[f]!).ok);
      if (doubt) {
        actions.push(action);
        return { settled: true, result: { ok: true, saved: false, darz_is_asking: `whether ${said[doubt]} ${UNIT[doubt]} is right (last month ${child.last[doubt] ?? 'unknown'})`, say_nothing_more: true } };
      }
      if (weight === undefined || height === undefined) {
        actions.push(action);
        return { settled: true, result: { ok: true, saved: false, darz_is_asking: `the ${weight === undefined ? 'weight' : 'height'}`, say_nothing_more: true } };
      }
      const z = assess(child.sex, child.ageMonths, weight, height);
      if (!z) return { settled: false, result: { ok: false, problem: `A height of ${height} cm is outside the growth table for this child. Nothing was written. Ask her for the height again.` } };
      actions.push(action);
      const before = c.today;
      c.today = { weight_kg: weight, height_cm: height, zone: z.zone, ...(before?.referral ? { referral: before.referral } : {}) };
      c.absent_today = false;
      return { settled: true, result: { ok: true, saved: true, zone: z.zone, ...(before ? { replaced: `${before.weight_kg} kg, ${before.height_cm} cm` } : {}), darz_reads_it_back: true, say_nothing_more: true } };
    }
    case 'mark_absent': {
      const ids = Array.isArray(a.child_ids) ? a.child_ids : [];
      const found = ids.map(kid).filter((c): c is SnapChild => !!c);
      if (!found.length) return unknown(ids[0]);
      for (const c of found) { c.absent_today = true; actions.push({ t: 'absent', child: c.id }); }
      const missing = ids.length - found.length;
      return { settled: missing === 0, result: { ok: true, marked: found.map((c) => c.name), ...(missing ? { problem: `${missing} of the ids were not on the list.` } : { say_nothing_more: true }) } };
    }
    case 'add_child': {
      const nameHi = str(a.name_hindi, 40), nameEn = str(a.name_english, 40);
      if (!(nameHi || nameEn) || (a.sex !== 'F' && a.sex !== 'M')) return { settled: false, result: { ok: false, problem: 'A name and the sex (F or M) are needed. Ask her.' } };
      const same = snap.children.find((c) => c.name.toLowerCase() === nameEn.toLowerCase() || (nameHi && c.name_hindi === nameHi));
      if (same) return { settled: false, result: { ok: false, problem: `${same.name} is already on the list with id ${same.id}. Use that id.` } };
      const ref = `new${snap.children.length + 1}`;
      const age = num(a.age_months);
      snap.children.push({ id: ref, name: nameEn || nameHi, name_hindi: nameHi || nameEn, sex: a.sex, ...(age !== undefined && age >= 0 && age <= 72 ? { age_months: Math.round(age) } : {}), last_month: {} });
      actions.push({ t: 'add', ref, nameHi: nameHi || nameEn, nameEn: nameEn || nameHi, sex: a.sex, ...(age !== undefined && age >= 0 && age <= 72 ? { ageMonths: Math.round(age) } : {}) });
      return { settled: true, result: { ok: true, added: true, child_id: ref, next: 'If she gave a weight or a height for this child (in this sentence or earlier in recent), call record_visit now with this child_id. Otherwise end your turn with no text: Darz tells her the child was added and asks for the numbers.' } };
    }
    case 'set_referral': {
      const c = kid(a.child_id);
      if (!c) return unknown(a.child_id);
      if (c.today?.zone !== 'red') return { settled: false, result: { ok: false, problem: `${c.name} is not in the red zone today, so there is no referral to note.` } };
      const status = a.status === 'tomorrow' ? 'tomorrow' : 'done';
      c.today.referral = status;
      actions.push({ t: 'refer', child: c.id, status });
      return { settled: true, result: { ok: true, say_nothing_more: true } };
    }
    case 'remove_record': {
      const c = kid(a.child_id);
      if (!c) return unknown(a.child_id);
      if (!c.today) return { settled: false, result: { ok: false, problem: `${c.name} has no record today.` } };
      c.today = undefined;
      actions.push({ t: 'remove', child: c.id });
      return { settled: true, result: { ok: true, say_nothing_more: true } };
    }
    case 'show_tour':
      actions.push({ t: 'tour' });
      return { settled: true, result: { ok: true, say_nothing_more: true } };
    case 'note_feedback': {
      const text = str(a.text, 500);
      if (!text) return { settled: false, result: { ok: false, problem: 'text is empty.' } };
      actions.push({ t: 'feedback', text });
      return { settled: false, result: { ok: true, kept: true } };
    }
    default:
      return { settled: false, result: { ok: false, problem: `There is no tool called ${name}.` } };
  }
}
