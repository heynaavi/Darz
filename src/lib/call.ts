// One phone call to Darz, as a plain state machine: she says something (or presses a key), Darz answers with a line.
// No network, no Twilio here: the phone server feeds it text, and the tests feed it the same text.
import { ROSTER, childById, WORKER, type Child } from '../data/roster';
import { T, firstIn, nameIn, sayIntIn, wantsLang, type Lang } from './lang';
import { parseUtterance } from './parse';
import { matchChild } from './match';
import { nextView, onVisit, onField, onCheck, onWhich, onCorrect, makeRecord, FIELDS, GIVE_UP_NAME, GIVE_UP_FIELD , namesAnother } from './flow';
import { askLine, askFor, whichLine, checkLine, readBack, resultLine, summaryLine } from './say';
import { emptyDraft, type Draft, type Field, type View } from '../types';
import type { Rec } from './store';
import { SMALL_TALK, understood, contextFor, canonical, type Reading, type ReadContext } from './reader';

export interface CallStore {
  today(): string;
  now(): number;
  todays(): Rec[];
  save(rec: Rec): void;
  setReferral(childId: string, referral: 'done' | 'tomorrow'): void;
}

export interface Reply {
  say: string;
  /** Hang up after saying it. */
  end?: boolean;
  /** A record was just saved. */
  saved?: Rec;
}

type Keypad = { kind: 'child' } | { kind: 'number'; field: Field; check: boolean } | null;

export class Call {
  view: View = { name: 'home' };
  private keypad: Keypad = null;
  private keys = '';
  private last = '';
  private silences = 0;
  private fixing = false;
  private waiting = false;
  /** The child of a visit left unfinished when she hung up. */
  unfinished?: string;

  constructor(private store: CallStore, private roster: Child[] = ROSTER, public lang: Lang = 'hi') {}

  /** The lines of the language this call is in. */
  private get t() { return T[this.lang]; }
  private get who() { return this.lang === 'en' ? WORKER.callEn : WORKER.callHi; }

  greeting(unfinishedChildId?: string): string {
    const lines = [this.t.hello(this.who)];
    if (unfinishedChildId) lines.push(this.t.unfinished(nameIn(this.lang, childById(unfinishedChildId))));
    lines.push(this.t.askVisit);
    this.view = { name: 'listen', purpose: 'visit', draft: emptyDraft() };
    return this.remember(lines.join(' '));
  }

  /** Would the rules get anywhere with this? When not, the server may ask the second reader first. */
  understands(text: string): boolean {
    return this.waiting || this.keypad !== null || understood(this.view, text, this.roster);
  }

  /** What the second reader is told about where the call is. */
  context(heard: string): ReadContext { return contextFor(this.view, heard, this.last, this.roster); }

  /** The second reader's answer as a sentence for onSpeech, or null to carry on with her own words. */
  rephrase(reading: Reading, heard = ''): string | null { return canonical(reading, this.view, this.roster, heard); }

  /** What she said, as the speech recogniser heard it. */
  onSpeech(text: string): Reply {
    const t = text.trim();
    if (!t) return this.onSilence();
    this.silences = 0;
    // "Marathi mein bolo", "English please": the language changes on the spot, and the question is asked again in it.
    const want = wantsLang(t);
    if (want) {
      this.lang = want;
      const v0 = this.view;
      if (v0.name === 'home' || v0.name === 'result' || (v0.name === 'listen' && v0.purpose === 'visit')) return { say: this.remember(`${this.t.switched} ${this.t.between}`) };
      return this.go(v0, { name: 'home' }, this.t.switched);
    }
    const p = parseUtterance(t);
    const hasData = p.weight !== undefined || p.height !== undefined || matchChild(t, this.roster).candidates.length > 0;

    if (p.repeat && !hasData) return { say: this.last };
    if (this.waiting) {
      if (!hasData && !p.yes) return { say: '' };
      this.waiting = false;
      if (!hasData) return { say: this.last };
    }
    if (p.wait && !hasData) {
      this.waiting = true;
      return { say: this.t.waitOk };
    }

    const v = this.view;
    // "nahi, Sonu": she was on one child and names another. Start that child's visit, keeping what she said.
    // At an unfinished step (one number still wanted) the new name is enough. At the read-back it needs the no,
    // so a record she has not confirmed is never dropped or overwritten by another child's numbers.
    const other = 'draft' in v && namesAnother(t, v.draft, this.roster);
    if (other && v.name === 'confirm' && !p.neg) return { say: this.remember(this.t.yesOrFix) };
    if (other && (p.neg || v.name === 'check' || (v.name === 'listen' && v.purpose !== 'visit' && v.purpose !== 'name'))) {
      this.fixing = false;
      const next = onVisit(t, emptyDraft(), this.roster);
      const id = 'draft' in next ? next.draft.childId : undefined;
      return this.go(next, { name: 'listen', purpose: 'visit', draft: emptyDraft() }, id ? this.t.okChild(firstIn(this.lang, childById(id))) : '');
    }
    switch (v.name) {
      case 'listen':
        if (v.purpose === 'visit' || v.purpose === 'name') {
          if (p.done && !hasData) return this.finish();
          // A greeting or "what do I say?" is not a wrong name: answer it with an example, and do not count a miss.
          if (!hasData && !v.draft.childId && (SMALL_TALK.test(t) || (p.yes && !p.neg))) return { say: this.remember(this.t.example) };
          return this.go(onVisit(t, v.draft, this.roster), v);
        }
        return this.go(onField(v.purpose, t, v.draft), v);
      case 'which':
        return this.go(onWhich(t, v.draft), v);
      case 'check':
        return this.go(onCheck(v.field, t, v.draft), v);
      case 'confirm': {
        if (p.cancel) return this.between(this.t.cancelled);
        const numbers = p.weight !== undefined || p.height !== undefined;
        if (numbers) { this.fixing = false; return this.go(onCorrect(t, v.draft), v); }
        if (this.fixing || (p.neg && p.mentioned.length)) {
          const f = p.mentioned[0];
          if (f) {
            this.fixing = false;
            const d = { ...v.draft, [f]: undefined };
            return this.go({ name: 'listen', purpose: f, draft: d }, v);
          }
        }
        if (p.neg) { this.fixing = true; return { say: this.remember(this.t.whatWrong) }; }
        if (p.yes) return this.save(v.draft);
        return { say: this.remember(this.t.yesOrFix) };
      }
      case 'result': {
        const rec = this.store.todays().find((r) => r.childId === v.childId);
        if (rec?.zone === 'red' && !rec.referral && (p.yes || p.tomorrow) && !hasData) {
          this.store.setReferral(v.childId, p.tomorrow ? 'tomorrow' : 'done');
          return this.between(p.tomorrow ? this.t.referTomorrow : this.t.referDone);
        }
        if (p.done && !hasData) return this.finish();
        if (p.next && !hasData) return this.between();
        return this.go(onVisit(t, emptyDraft(), this.roster), v);
      }
      default:
        if (p.done && !hasData) return this.finish();
        return this.go(onVisit(t, emptyDraft(), this.roster), { name: 'listen', purpose: 'visit', draft: emptyDraft() });
    }
  }

  /** A key on her phone's keypad. */
  onDigit(digit: string): Reply {
    this.silences = 0;
    if (!this.keypad) {
      // The keypad always works: a digit while Darz waits for a number starts typing it, and
      // a digit while Darz waits for a name picks the child by number.
      const v = this.view;
      const field = v.name === 'check' ? v.field : v.name === 'listen' && (v.purpose === 'weight' || v.purpose === 'height') ? v.purpose : undefined;
      if (field && /[0-9]/.test(digit)) this.keypad = { kind: 'number', field, check: v.name === 'check' };
      else if (v.name === 'listen' && /[1-9]/.test(digit)) this.keypad = { kind: 'child' };
      else if (digit === '*') return { say: this.last };
      else if (digit === '0') return this.listChildren();
      else return { say: '' };
    }
    if (this.keypad.kind === 'child') {
      if (digit === '0' && !this.keys) return this.listChildren();
      if (digit !== '#') { this.keys += digit; if (this.keys.length < 2) return { say: '' }; }
      const n = parseInt(this.keys, 10);
      this.keys = '';
      const child = this.roster[n - 1];
      if (!child) return { say: this.remember(`${this.t.noSuchNumber} ${this.t.keypadChild}`) };
      this.keypad = null;
      const d = this.draftNow();
      return this.go(nextView({ ...d, childId: child.id, candidates: undefined }), this.view, `${nameIn(this.lang, child)}${this.lang === 'hi' ? '।' : '.'}`);
    }
    // A number: digits, * for the decimal point, # to finish.
    if (digit !== '#') { this.keys += digit === '*' ? '.' : digit; return { say: '' }; }
    const value = parseFloat(this.keys);
    this.keys = '';
    const { field } = this.keypad;
    if (!Number.isFinite(value)) return { say: this.remember(this.t.keypadNumber(field)) };
    this.keypad = null;
    const d = this.draftNow();
    // A number typed on purpose is taken as typed. The read-back still asks her to confirm it.
    return this.go(nextView({ ...d, [field]: value, accepted: { ...d.accepted, [field]: value } }), this.view);
  }

  /** Nothing heard for a while after Darz finished speaking. */
  onSilence(): Reply {
    this.silences++;
    if (this.waiting) return { say: '' };
    if (this.silences === 1) return { say: `${this.t.notHeard} ${this.last}` };
    const v = this.view;
    if (this.silences === 2 && v.name === 'listen' && v.purpose !== 'visit' && v.purpose !== 'name') {
      this.keypad = { kind: 'number', field: v.purpose, check: false };
      return { say: this.remember(this.t.keypadNumber(v.purpose)) };
    }
    if (this.silences === 2 && v.name === 'listen') {
      this.keypad = { kind: 'child' };
      return { say: this.remember(this.t.keypadChild) };
    }
    if (this.silences >= 3) return { say: this.t.hangup, end: true };
    return { say: this.last };
  }

  /** She hung up. Whatever was not confirmed is dropped, and remembered so the next call can mention it. */
  onHangup() {
    const d = this.draftNow();
    if (d.childId && this.view.name !== 'result' && this.view.name !== 'home') this.unfinished = d.childId;
  }

  private draftNow(): Draft {
    const v = this.view;
    return 'draft' in v ? v.draft : emptyDraft();
  }

  private remember(line: string) { this.last = line; return line; }

  private save(d: Draft): Reply {
    const rec = makeRecord(d, this.store.today(), this.store.now(), 'phone');
    if (!rec) return this.go({ name: 'check', field: 'height', draft: d }, this.view);
    this.store.save(rec);
    this.view = { name: 'result', childId: rec.childId };
    const tail = rec.zone === 'red' ? this.t.tailRed : this.t.tailNext;
    return { say: this.remember(`${this.t.saved} ${resultLine(rec, this.lang)} ${tail}`), saved: rec };
  }

  private between(prefix = ''): Reply {
    this.view = { name: 'listen', purpose: 'visit', draft: emptyDraft() };
    return { say: this.remember(`${prefix} ${this.t.between}`.trim()) };
  }

  private finish(): Reply {
    const recs = this.store.todays();
    const line = recs.length ? summaryLine(recs, this.lang) : this.t.noneToday;
    return { say: `${line} ${this.t.thanks(this.who)}`, end: true };
  }

  private listChildren(): Reply {
    this.keypad = { kind: 'child' };
    const stop = this.lang === 'hi' ? '। ' : '. ';
    const list = this.roster.map((c, i) => `${sayIntIn(this.lang, i + 1)}, ${nameIn(this.lang, c)}`).join(stop);
    return { say: this.remember(`${list}${stop}${this.t.listTail}`) };
  }

  /** Move to the next view and say what it needs. */
  private go(next: View, prev: View, prefix = ''): Reply {
    this.keypad = null;
    this.keys = '';
    // On a phone there is nothing to touch, so a give-up becomes a keypad question instead.
    if (next.name === 'home' && next.toast === GIVE_UP_NAME) {
      this.keypad = { kind: 'child' };
      this.view = prev;
      return { say: this.remember(`${this.t.nameMissed} ${this.t.keypadChild}`) };
    }
    if (next.name === 'home' && next.toast === GIVE_UP_FIELD) {
      const field = prev.name === 'check' ? prev.field : prev.name === 'listen' && prev.purpose !== 'visit' && prev.purpose !== 'name' ? prev.purpose : missing(this.draftNow());
      this.keypad = { kind: 'number', field, check: prev.name === 'check' };
      this.view = prev;
      return { say: this.remember(`${this.t.notClear} ${this.t.keypadNumber(field)}`) };
    }
    if (next.name === 'home' && next.absent) { const c = childById(next.absent); return this.between(this.t.absent(firstIn(this.lang, c), c.sex)); }
    if (next.name === 'home') return this.between(next.toast && this.lang === 'hi' ? next.toast : next.toast ? this.t.giveUpField : this.t.cancelled);
    this.view = next;
    const ask = (s: string) => ({ say: this.remember(`${prefix} ${s}`.trim()) });
    switch (next.name) {
      case 'listen': {
        if (next.purpose === 'visit') return ask(this.t.between);
        const again = prev.name === 'listen' && prev.purpose === next.purpose;
        if (next.purpose !== 'name' && next.draft.childId && !again && prev.name === 'listen' && prev.purpose === 'visit') {
          const c = childById(next.draft.childId);
          const need = FIELDS.filter((f) => next.draft[f] === undefined);
          if (need.length === 2) return ask(this.t.bothFor(firstIn(this.lang, c)));
        }
        return ask(askFor(next.purpose, again, this.lang, next.draft));
      }
      case 'which': return ask(whichLine(next.draft, this.lang));
      case 'check': return ask(checkLine(next.draft, next.field, this.lang));
      case 'confirm': {
        const already = this.store.todays().some((r) => r.childId === next.draft.childId);
        return ask(readBack(next.draft, already, this.lang));
      }
      default: return ask(this.t.between);
    }
  }
}

const missing = (d: Draft): Field => (d.weight === undefined ? 'weight' : 'height');
