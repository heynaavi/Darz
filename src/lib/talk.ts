// The conversation: one sentence in, what Darz did and what it says back out.
//
// There is one screen and one thread, so this is the whole app's behaviour in one place. A sentence goes
// to the first of these that can use it:
//   1. An open question ("21 kilo?", "which Pinky?", "height?") takes the sentence as its answer.
//   2. The rules take a sentence they fully understand: a visit, a child who did not come, a correction
//      to the record just saved, a referral, "how many are left?", "done".
//   3. Anything else goes to the agent (src/lib/agent.ts), which answers with actions and words.
// Whoever understood it, a record is made the same way: through nextView, so a doubtful number is asked
// about and a plausible one is saved at once and read back. She corrects by saying so.
//
// No screen, no microphone and no network in this file: the reader and the agent are passed in.
import { ROSTER, childById, type Child } from '../data/roster';
import { parseUtterance } from './parse';
import { matchChild } from './match';
import { nextView, onVisit, onField, onCheck, onWhich, onCorrect, makeRecord, namesAnother, ageOf, GIVE_UP_NAME } from './flow';
import { understood, SMALL_TALK } from './reader';
import { possible } from './growth';
import { store, today, todays, chatStart, type Item, type ItemBody, type Rec } from './store';
import { dayOf, progressLine } from './progress';
import { T, firstIn, sayWeightIn, sayHeightIn, wantsLang, heardLang, type Lang } from './lang';
import { askFor, checkLine, whichLine, gainLine, summaryLine } from './say';
import { already, toChild, sexOf, opensWithName } from './children';
import { emptyDraft, type Draft, type Field, type View } from '../types';
import type { AgentReply, Snapshot } from './agent';

export interface TalkState {
  /** The question Darz is waiting on, if any. */
  open: View | null;
  /** The child whose record was saved last: "nahi, vajan…" with no name is about this one. */
  last?: string;
  /** The agent ended its turn with a question, so her next sentence is its answer. */
  asked: boolean;
  /** Visits from one sentence that are waiting for the question in front of them to be answered. */
  queue: Draft[];
}
export const freshState = (): TalkState => ({ open: null, asked: false, queue: [] });

export interface Out {
  items: ItemBody[];
  /** What Darz says aloud, line by line. */
  say: string[];
  /**
   * The spoken lines that also stay in the thread as text. A read-back or a question does not: the card it
   * belongs to already shows it, and the same thing twice is what makes a log hard to read. What stays is what
   * has no card: an answer, a "did not catch that", a change of language.
   */
  show: string[];
  state: TalkState;
  /** She said she is done: the microphone rests. */
  stop?: boolean;
  tone: 'ok' | 'warn' | 'none';
  /** She asked Darz to change language. */
  lang?: Lang;
  by: 'rules' | 'reader' | 'agent';
  /** She asked how to use Darz: show the tour. */
  tour?: boolean;
}

export interface IO {
  lang: Lang;
  /** The second reader, for an answer to an open question the rules cannot use. Returns the same words when it has nothing better. */
  read(text: string, view: View): Promise<string>;
  /** The agent, or null when it is off, offline or failing. */
  agent(text: string, sure?: boolean): Promise<AgentReply | null>;
  /** Her sentence showed its language plainly (set by handle). */
  sure?: boolean;
  /** False for a tapped answer: a button says nothing about which language she speaks. */
  auto?: boolean;
}

const L: Record<Lang, {
  saved(n: string, w: string, h: string): string; changed(n: string, w: string, h: string): string;
  added(n: string): string; removed(n: string): string; newQ(n: string): string; sexQ: string;
  lost: string; ok: string; referQ: string; unchanged: string;
}> = {
  hi: {
    saved: (n, w, h) => `${n}: ${w}, ${h}। दर्ज कर लिया।`,
    changed: (n, w, h) => `${n}: ${w}, ${h}। बदल दिया।`,
    added: (n) => `${n} को सूची में जोड़ लिया।`,
    removed: (n) => `${n} का आज का रिकॉर्ड हटा दिया।`,
    newQ: (n) => `${n}, यह नाम सूची में नहीं है। नया बच्चा जोड़ दूँ? लड़की है या लड़का?`,
    sexQ: 'लड़की है या लड़का?',
    lost: 'समझ नहीं आया। ऐसे बोलिए: रवि, तेरह किलो, लंबाई चौरानवे।',
    ok: 'ठीक है।',
    referQ: 'रेफ़र कर दिया हो तो बताइए, या कहिए कल।',
    unchanged: 'ठीक है, रिकॉर्ड वैसा ही रखा।',
  },
  mr: {
    saved: (n, w, h) => `${n}: ${w}, ${h}. नोंद केली.`,
    changed: (n, w, h) => `${n}: ${w}, ${h}. बदललं.`,
    added: (n) => `${n} ला यादीत जोडलं.`,
    removed: (n) => `${n} ची आजची नोंद काढली.`,
    newQ: (n) => `${n}, हे नाव यादीत नाही. नवीन बाळ जोडू? मुलगी आहे की मुलगा?`,
    sexQ: 'मुलगी आहे की मुलगा?',
    lost: 'समजलं नाही. असं सांगा: रवी, तेरा किलो, उंची चौऱ्याण्णव.',
    ok: 'ठीक आहे.',
    referQ: 'रेफर केलं असेल तर सांगा, किंवा उद्या म्हणा.',
    unchanged: 'ठीक आहे, नोंद तशीच ठेवली.',
  },
  en: {
    saved: (n, w, h) => `${n}: ${w}, ${h}. Saved.`,
    changed: (n, w, h) => `${n}: ${w}, ${h}. Changed.`,
    added: (n) => `Added ${n} to your list.`,
    removed: (n) => `Removed today's record for ${n}.`,
    newQ: (n) => `${n} is not on your list. Add as a new child? Girl or boy?`,
    sexQ: 'Girl or boy?',
    lost: 'I did not catch that. Say it like this: Ravi, thirteen kilos, height ninety-four.',
    ok: 'All right.',
    referQ: 'Tell me when you have referred the child, or say tomorrow.',
    unchanged: 'All right, the record stays as it is.',
  },
};

const NEW_KID = /\b(naya|nayi|nai|nava|navin|navi|new)\b|नया|नई|नयी|नवा|नवीन|नवी/i;

/** Says a line and keeps it in the thread. */
const tell = (b: Out, line: string) => { b.say.push(line); b.show.push(line); };

const REFER = /(refer|रेफ़र|रेफर|bhej|भेज|pathav|पाठव)/i;
const WRONG = /(galat|ग़लत|गलत|wrong|chuk|चूक|चुक|badal|बदल|change)/i;
const wordCount = (t: string) => (t.match(/[\p{L}\p{M}\d.]+/gu) || []).length;
const kid = (id: string): Child | undefined => ROSTER.find((c) => c.id === id);
const recOf = (id: string | undefined): Rec | undefined => (id ? todays(store.get()).find((r) => r.childId === id) : undefined);

/** A saved record as a visit in hand, so a correction goes through the same checks. Its numbers were already accepted. */
const draftOf = (r: Rec): Draft => ({ ...emptyDraft(r.childId), weight: r.weight, height: r.height, notes: [...(r.notes || [])], followUp: r.followUp, accepted: { weight: r.weight, height: r.height } });

/** The queue moves on once nothing is being asked. */
function next(b: Out, l: Lang): Out {
  if (!b.state.open && b.state.queue.length) return land(nextView(b.state.queue.shift()!), b, l);
  return b;
}

/** Saves a visit whose numbers all passed, and says it back. This is the only place a record is written. */
function commit(d: Draft, b: Out, l: Lang): Out {
  const c = childById(d.childId!);
  const prev = recOf(c.id);
  const rec = makeRecord(d, today(), Date.now(), 'app');
  if (!rec) {
    // The height is off the WHO table, so no zone can be worked out: ask for it rather than save a record with none.
    if (d.tries.check >= 2) { b.state.open = null; tell(b, T[l].giveUpField); return next(b, l); }
    b.state.open = { name: 'check', field: 'height', draft: { ...d, accepted: { ...d.accepted, height: undefined } } };
    b.say.push(checkLine(d, 'height', l));
    b.tone = 'warn';
    return b;
  }
  const same = prev && prev.weight === rec.weight && prev.height === rec.height && (prev.notes || []).join('|') === rec.notes.join('|');
  if (same) { b.state.open = null; b.state.last = c.id; tell(b, L[l].unchanged); return next(b, l); }
  if (prev?.referral && rec.zone === 'red') rec.referral = prev.referral;
  store.save(rec);
  b.items.push({ k: 'record', childId: c.id, ...(prev ? { was: { weight: prev.weight, height: prev.height } } : {}) });
  const first = firstIn(l, c);
  b.say.push((prev ? L[l].changed : L[l].saved)(first, sayWeightIn(l, rec.weight), sayHeightIn(l, rec.height)));
  if (rec.zone !== 'green') b.say.push(T[l].zone(rec.zone, first));
  const g = gainLine(c, rec.weight, l);
  if (g) b.say.push(g);
  if (rec.zone === 'red' && !rec.referral) b.say.push(L[l].referQ);
  b.tone = rec.zone === 'green' ? 'ok' : 'warn';
  b.state.open = null;
  b.state.last = c.id;
  return next(b, l);
}

/** Turns the engine's next step into what happens in the thread: a saved record, or the question to ask. */
function land(v: View, b: Out, l: Lang): Out {
  switch (v.name) {
    case 'confirm': return commit(v.draft, b, l);
    case 'check': b.state.open = v; b.say.push(checkLine(v.draft, v.field, l)); b.tone = 'warn'; return b;
    case 'which': b.state.open = v; b.say.push(whichLine(v.draft, l)); return b;
    case 'newchild': b.state.open = v; b.say.push(L[l].newQ(v.draft.newName || '')); return b;
    case 'listen': {
      const d = v.draft;
      // A child with no number yet is asked for both at once.
      const both = !!d.childId && d.weight === undefined && d.height === undefined && !d.dropped && d.tries.weight === 0;
      if (both) { b.state.open = { name: 'listen', purpose: 'visit', draft: d }; b.say.push(T[l].bothFor(firstIn(l, childById(d.childId!)))); return b; }
      b.state.open = v;
      if (v.purpose === 'weight' || v.purpose === 'height') b.say.push(askFor(v.purpose, d.tries[v.purpose] > 0, l, d));
      else b.say.push(askFor('name', d.tries.name > 0, l));
      return b;
    }
    case 'home': {
      b.state.open = null;
      if (v.absent) return away(v.absent, b, l);
      tell(b, v.toast ? (v.toast === GIVE_UP_NAME ? T[l].nameMissed : T[l].giveUpField) : T[l].cancelled);
      return next(b, l);
    }
    default:
      b.state.open = null;
      return next(b, l);
  }
}

function away(id: string, b: Out, l: Lang): Out {
  const c = kid(id);
  if (!c) return b;
  store.markAway(id);
  b.items.push({ k: 'note', tone: 'away', childId: id });
  b.say.push(T[l].absent(firstIn(l, c), c.sex));
  return next(b, l);
}

function refer(id: string, status: 'done' | 'tomorrow', b: Out, l: Lang): Out {
  store.setReferral(id, status);
  b.items.push({ k: 'note', tone: 'refer', childId: id, status });
  b.say.push(status === 'done' ? T[l].referDone : T[l].referTomorrow);
  return b;
}

/** Where the day stands, as a card and a spoken line. */
function dayCard(kind: 'progress' | 'summary', b: Out, l: Lang): Out {
  const s = store.get();
  const day = dayOf(s);
  const recs = todays(s);
  const n = (z: string) => recs.filter((r) => r.zone === z).length;
  b.items.push({ k: 'answer', kind, done: day.done.length, left: day.left.map((c) => c.id), away: day.away.map((c) => c.id), zones: [n('green'), n('yellow'), n('red')] });
  b.say.push(kind === 'progress' ? progressLine(l, day) : recs.length ? summaryLine(recs, l) : T[l].noneToday);
  return b;
}

/** "Mohan Yadav" is on no list: is this a new child, and a girl or a boy? */
function newChild(t: string, d: Draft, b: Out, l: Lang): Out {
  const p = parseUtterance(t);
  const sex = sexOf(t);
  if (sex) {
    const a = ageOf(p);
    const age = a.months ?? (a.yearsOnly !== undefined ? a.yearsOnly * 12 : undefined);
    const name = d.newName || '';
    const row = { key: 'new', nameHi: name, nameEn: name, sex, sexGuessed: false, ageMonths: age };
    const known = already(row);
    const c = known ?? toChild(row);
    if (!known) { store.addChildren([c]); b.items.push({ k: 'note', tone: 'added', childId: c.id }); }
    return land(nextView({ ...d, newName: undefined, childId: c.id }), b, l);
  }
  if (p.neg) return land({ name: 'listen', purpose: 'name', draft: { ...d, newName: undefined, tries: { ...d.tries, name: d.tries.name + 1 } } }, b, l);
  if (d.tries.check >= 1) { b.state.open = null; tell(b, T[l].cancelled); return next(b, l); }
  b.state.open = { name: 'newchild', draft: { ...d, tries: { ...d.tries, check: d.tries.check + 1 } } };
  b.say.push(L[l].sexQ);
  return b;
}

/** Her sentence is the answer to the question that is open. */
async function answerOpen(t: string, v: View, b: Out, io: IO): Promise<Out> {
  const l = io.lang;
  const p = parseUtterance(t);
  if (p.cancel) { b.state.open = null; tell(b, T[l].cancelled); return next(b, l); }
  if (v.name === 'newchild') return newChild(t, v.draft, b, l);
  let x = t;
  if (!understood(v, t)) { x = await io.read(t, v); if (x !== t) b.by = 'reader'; }
  switch (v.name) {
    case 'which': return land(onWhich(x, v.draft), b, l);
    case 'check': return land(onCheck(v.field, x, v.draft), b, l);
    case 'listen':
      return land(v.purpose === 'weight' || v.purpose === 'height' ? onField(v.purpose, x, v.draft) : onVisit(x, v.draft, ROSTER, true), b, l);
    case 'confirm': {
      // "What is wrong, the weight or the height?" about a record already saved.
      if (namesAnother(x, v.draft)) { b.state.open = null; return fresh(x, b, io); }
      const q = parseUtterance(x);
      if (q.weight !== undefined || q.height !== undefined) return land(onCorrect(x, v.draft), b, l);
      if (q.mentioned.length) { const f = q.mentioned[0]; return land({ name: 'listen', purpose: f, draft: { ...v.draft, [f]: undefined } }, b, l); }
      b.state.open = null;
      tell(b, L[l].unchanged);
      return next(b, l);
    }
    default:
      b.state.open = null;
      return next(b, l);
  }
}

/** A sentence with no question waiting for it. */
async function fresh(t: string, b: Out, io: IO): Promise<Out> {
  const l = io.lang;
  const p = parseUtterance(t);
  const m = matchChild(t, ROSTER);
  const named = m.candidates.length > 0;
  const numbers = p.weight !== undefined || p.height !== undefined;
  const last = recOf(b.state.last);
  const wc = wordCount(t);

  if (!named && !numbers) {
    if (last?.zone === 'red' && !last.referral) {
      if (p.tomorrow) return refer(last.childId, 'tomorrow', b, l);
      if (!p.neg && (p.yes || REFER.test(t))) return refer(last.childId, 'done', b, l);
    }
    if (p.done) { b.stop = true; return dayCard('summary', b, l); }
  }
  // "Nahi, vajan barah kilo": with no name, a correction is about the record just saved. A sentence that opens
  // with a name she has not used before, or says the child is new, is about somebody else: it must never be
  // written over the last child's record.
  const stranger = opensWithName(t) || NEW_KID.test(t);
  if (last && !named && !stranger) {
    const d = draftOf(last);
    if (numbers && (p.neg || p.mentioned.length)) return land(onCorrect(t, d), b, l);
    if (!numbers && p.mentioned.length && (p.neg || WRONG.test(t))) { const f: Field = p.mentioned[0]; return land({ name: 'listen', purpose: f, draft: { ...d, [f]: undefined } }, b, l); }
    if (!numbers && p.neg && wc <= 4) { b.state.open = { name: 'confirm', draft: d }; b.say.push(T[l].whatWrong); return b; }
  }
  // A bare "haan" or "theek hai" when nothing was asked: nothing to do.
  if (!named && !numbers && !b.state.asked && ((p.yes && !p.neg && wc <= 3) || p.cancel)) return b;

  // One child, and nothing in the sentence the rules did not read: the fast path. Two children in one breath go to the agent.
  const one = new Set(m.candidates.map((c) => firstIn('hi', c))).size === 1;
  const whole = p.absent || (p.weight !== undefined && p.height !== undefined);
  if (named && one && !SMALL_TALK.test(t) && (!b.state.asked || whole) && understood({ name: 'listen', purpose: 'visit', draft: emptyDraft() }, t)) {
    return land(onVisit(t, emptyDraft(), ROSTER, true), b, l);
  }

  b.by = 'agent';
  const r = await io.agent(t, !!io.sure);
  if (r) {
    // The agent heard a language the rules could not make out (English written in Devanagari, say): follow it.
    if (r.lang && r.lang !== l && io.auto !== false && !io.sure) { store.setLang(r.lang); b.lang = r.lang; return act(r, b, r.lang); }
    return act(r, b, l);
  }

  // No agent (offline, or the server has no key): the rules do what they can with it.
  b.by = 'rules';
  if (!named && !numbers) { tell(b, SMALL_TALK.test(t) ? T[l].example : L[l].lost); return b; }
  const v = onVisit(t, emptyDraft(), ROSTER, numbers);
  if (v.name === 'listen' && (v.purpose === 'name' || v.purpose === 'visit') && !v.draft.childId) { tell(b, L[l].lost); return b; }
  return land(v, b, l);
}

/** Carries out what the agent decided. Every record still goes through nextView, so the checks are the same as for the rules. */
function act(r: AgentReply, b: Out, l: Lang): Out {
  const ids = new Map<string, string>();
  const real = (x: string) => ids.get(x) ?? x;
  const added: Child[] = [];
  const visited = new Set<string>();
  for (const a of r.actions) {
    switch (a.t) {
      case 'add': {
        const row = { key: 'new', nameHi: a.nameHi, nameEn: a.nameEn, sex: a.sex, sexGuessed: false, ageMonths: a.ageMonths };
        const known = already(row);
        const c = known ?? toChild(row);
        if (!known) { store.addChildren([c]); b.items.push({ k: 'note', tone: 'added', childId: c.id }); added.push(c); }
        ids.set(a.ref, c.id);
        break;
      }
      case 'visit': {
        const c = kid(real(a.child));
        if (!c) break;
        visited.add(c.id);
        const rec = recOf(c.id);
        const d = rec ? draftOf(rec) : emptyDraft(c.id);
        for (const f of ['weight', 'height'] as const) {
          const v = a[f];
          if (v === undefined) continue;
          // A number this child cannot have is not written: Darz says so and asks for it again.
          if (!possible(c, f, v)) { if (!d.dropped) { d.dropped = { field: f, value: v }; d[f] = undefined; delete d.accepted[f]; } continue; }
          d[f] = v;
          if (a.confirmed) d.accepted[f] = v; else delete d.accepted[f];
        }
        if (a.note && !d.notes.includes(a.note)) d.notes.push(a.note);
        if (b.state.open) b.state.queue.push(d); else land(nextView(d), b, l);
        break;
      }
      case 'absent': away(real(a.child), b, l); break;
      case 'refer': if (recOf(real(a.child))) refer(real(a.child), a.status, b, l); break;
      case 'feedback': store.feedback(a.text); break;
      case 'tour': b.tour = true; break;
      case 'remove': {
        const c = kid(real(a.child));
        if (c && store.removeRecord(c.id)) {
          b.items.push({ k: 'note', tone: 'removed', childId: c.id });
          b.say.push(L[l].removed(firstIn(l, c)));
          if (b.state.last === c.id) b.state.last = undefined;
        }
        break;
      }
    }
  }
  // A child added with no numbers yet: say so, and ask for them.
  for (const c of added) {
    if (visited.has(c.id)) continue;
    b.say.push(L[l].added(firstIn(l, c)));
    if (!b.state.open) land({ name: 'listen', purpose: 'visit', draft: emptyDraft(c.id) }, b, l);
  }
  const words = r.say.trim();
  if (words) tell(b, words);
  if (!b.items.length && !b.say.length) tell(b, L[l].lost);
  b.state.asked = !b.state.open && /[?？]\s*$/.test(words);
  return b;
}

/** One sentence from her: carries out what it means and returns what to show and say. */
export async function handle(text: string, st: TalkState, io: IO): Promise<Out> {
  const t = text.trim();
  const b: Out = { items: [], say: [], show: [], state: { ...st, queue: [...st.queue] }, tone: 'none', by: 'rules' };
  if (!t) return b;
  const done = (o: Out) => {
    // The agent's question is answered by the next sentence only; after that the rules go first again.
    if (o.by !== 'agent') o.state.asked = false;
    if (o.show.length) o.items.push({ k: 'darz', text: o.show.join(' ') });
    return o;
  };
  const want = wantsLang(t);
  if (want) { store.setLang(want); b.lang = want; tell(b, T[want].switched); return done(b); }
  // She never sets a language: Darz answers in the one she just spoke, and stays in it until she speaks another.
  const heard = io.auto === false ? undefined : heardLang(t);
  if (heard && heard !== io.lang) { store.setLang(heard); b.lang = heard; }
  if (heard) io = { ...io, lang: heard, sure: true };
  const p = parseUtterance(t);
  // "Kitne baaki hain?" is answered whatever else is going on, and the open question stays open.
  if (p.progress && p.weight === undefined && p.height === undefined && !matchChild(t, ROSTER).candidates.length) return done(dayCard('progress', b, io.lang));
  return done(st.open ? await answerOpen(t, st.open, b, io) : await fresh(t, b, io));
}

/** She tapped a child in the register: that child's visit starts, and Darz asks for the numbers. */
export function startFor(childId: string, st: TalkState, l: Lang): Out {
  const b: Out = { items: [], say: [], show: [], state: { ...st, queue: [], asked: false }, tone: 'none', by: 'rules' };
  land({ name: 'listen', purpose: 'visit', draft: emptyDraft(childId) }, b, l);
  return b;
}

/** She tapped one of the children Darz asked her to choose between. */
export function choose(childId: string, st: TalkState, l: Lang): Out {
  const b: Out = { items: [], say: [], show: [], state: { ...st, queue: [...st.queue], asked: false }, tone: 'none', by: 'rules' };
  if (st.open?.name !== 'which') return b;
  land(nextView({ ...st.open.draft, childId, candidates: undefined }), b, l);
  return b;
}

/** She tapped an answer on the question card: the same as saying it. */
export const tapAnswer = (text: string, st: TalkState, io: IO) => handle(text, st, { ...io, read: async (x) => x, auto: false });

/** The register as the agent sees it: every child, last month, today, and the last lines of the thread. */
export function snapshot(lang: Lang, sure = false, thread: Item[] = (store.get().thread || []).filter((i) => i.at >= chatStart(store.get()))): Snapshot {
  const s = store.get();
  const d = today();
  const name = (id: string) => kid(id)?.nameEn ?? 'a child';
  const recent: Snapshot['recent'] = thread.slice(-12).flatMap((i): Snapshot['recent'] => {
    switch (i.k) {
      case 'said': return [{ who: 'worker', text: i.text }];
      case 'darz': return [{ who: 'darz', text: i.text }];
      case 'record': {
        const r = s.records.find((x) => x.childId === i.childId && x.date === i.date);
        return r ? [{ who: 'done', text: `${i.was ? 'Changed' : 'Saved'} ${name(i.childId)}: ${r.weight} kg, ${r.height} cm (${r.zone} zone)${i.was ? `, was ${i.was.weight} kg, ${i.was.height} cm` : ''}` }] : [];
      }
      case 'note': return [{ who: 'done', text: i.tone === 'away' ? `Marked ${name(i.childId)} as not come today` : i.tone === 'added' ? `Added ${name(i.childId)} to the list` : i.tone === 'refer' ? `Noted referral for ${name(i.childId)}: ${i.status}` : `Removed today's record for ${name(i.childId)}` }];
      default: return [];
    }
  });
  return {
    date: d,
    language: lang,
    ...(sure ? { language_certain: true } : {}),
    children: ROSTER.map((c) => {
      const rec = s.records.find((r) => r.childId === c.id && r.date === d);
      const notes = s.records.filter((r) => r.childId === c.id).flatMap((r) => r.notes || []);
      return {
        id: c.id, name: c.nameEn, name_hindi: c.nameHi, sex: c.sex,
        ...(c.ageMonths !== undefined ? { age_months: c.ageMonths } : {}),
        last_month: { weight_kg: c.last.weight, height_cm: c.last.height },
        ...(rec ? { today: { weight_kg: rec.weight, height_cm: rec.height, zone: rec.zone, ...(rec.referral ? { referral: rec.referral } : {}) } } : {}),
        ...(s.away.some((a) => a.childId === c.id && a.date === d) && !rec ? { absent_today: true } : {}),
        ...(!rec && s.records.some((r) => r.childId === c.id && r.referral === 'tomorrow' && r.date < d) ? { referral_owed: true } : {}),
        ...(notes.length ? { notes: notes.slice(-4) } : {}),
      };
    }),
    recent,
  };
}
