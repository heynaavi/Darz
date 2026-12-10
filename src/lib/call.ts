// One phone call to Darz, as a plain state machine: she says something (or presses a key), Darz answers with a line.
// No network, no Twilio here: the phone server feeds it text, and the tests feed it the same text.
import { ROSTER, childById, WORKER, type Child } from '../data/roster';
import { parseUtterance } from './parse';
import { matchChild } from './match';
import { HI_NUM } from './numbers';
import { nextView, onVisit, onField, onCheck, onWhich, onCorrect, makeRecord, FIELDS, GIVE_UP_NAME, GIVE_UP_FIELD } from './flow';
import { ASK, whichLine, checkLine, readBack, resultLine, summaryLine, firstName } from './say';
import { emptyDraft, type Draft, type Field, type View } from '../types';
import type { Rec } from './store';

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

const BETWEEN = 'अगले बच्चे का नाम, वज़न और लंबाई बोलिए। या बस बोलिए।';
const KEYPAD_CHILD = 'बच्चे का नंबर दबाइए, फिर हैश। सूची सुनने के लिए शून्य दबाइए।';
const keypadNumber = (f: Field) => f === 'weight'
  ? 'वज़न बटन से दबाइए। दशमलव के लिए स्टार, आख़िर में हैश। जैसे आठ, स्टार, तीन, हैश।'
  : 'लंबाई बटन से दबाइए। दशमलव के लिए स्टार, आख़िर में हैश। जैसे चौरासी, स्टार, पाँच, हैश।';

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

  constructor(private store: CallStore, private roster: Child[] = ROSTER) {}

  greeting(unfinishedChildId?: string): string {
    const lines = [`नमस्ते ${WORKER.callHi}।`];
    if (unfinishedChildId) lines.push(`पिछली कॉल में ${childById(unfinishedChildId).nameHi} का रिकॉर्ड अधूरा रहा था।`);
    lines.push('बच्चे का नाम, वज़न और लंबाई एक साथ बोलिए।');
    this.view = { name: 'listen', purpose: 'visit', draft: emptyDraft() };
    return this.remember(lines.join(' '));
  }

  /** What she said, as the speech recogniser heard it. */
  onSpeech(text: string): Reply {
    const t = text.trim();
    if (!t) return this.onSilence();
    this.silences = 0;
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
      return { say: 'ठीक है, रुकती हूँ। तैयार हों तो हाँ बोलिए।' };
    }

    const v = this.view;
    switch (v.name) {
      case 'listen':
        if (v.purpose === 'visit' || v.purpose === 'name') {
          if (p.done && !hasData) return this.finish();
          return this.go(onVisit(t, v.draft, this.roster), v);
        }
        return this.go(onField(v.purpose, t, v.draft), v);
      case 'which':
        return this.go(onWhich(t, v.draft), v);
      case 'check':
        return this.go(onCheck(v.field, t, v.draft), v);
      case 'confirm': {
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
        if (p.neg) { this.fixing = true; return { say: this.remember('क्या ग़लत है, वज़न या लंबाई?') }; }
        if (p.yes) return this.save(v.draft);
        return { say: this.remember('ठीक है तो हाँ कहिए, नहीं तो बताइए क्या ग़लत है।') };
      }
      case 'result': {
        const rec = this.store.todays().find((r) => r.childId === v.childId);
        if (rec?.zone === 'red' && !rec.referral && (p.yes || p.tomorrow) && !hasData) {
          this.store.setReferral(v.childId, p.tomorrow ? 'tomorrow' : 'done');
          return this.between(p.tomorrow ? 'ठीक है, कल रेफ़र करने के लिए लिख लिया।' : 'ठीक है, रेफ़र कर दिया लिख लिया।');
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
      if (!child) return { say: this.remember(`इस नंबर का बच्चा नहीं है। ${KEYPAD_CHILD}`) };
      this.keypad = null;
      const d = this.draftNow();
      return this.go(nextView({ ...d, childId: child.id, candidates: undefined }), this.view, `${child.nameHi}।`);
    }
    // A number: digits, * for the decimal point, # to finish.
    if (digit !== '#') { this.keys += digit === '*' ? '.' : digit; return { say: '' }; }
    const value = parseFloat(this.keys);
    this.keys = '';
    const { field } = this.keypad;
    if (!Number.isFinite(value)) return { say: this.remember(keypadNumber(field)) };
    this.keypad = null;
    const d = this.draftNow();
    // A number typed on purpose is taken as typed. The read-back still asks her to confirm it.
    return this.go(nextView({ ...d, [field]: value, accepted: { ...d.accepted, [field]: value } }), this.view);
  }

  /** Nothing heard for a while after Darz finished speaking. */
  onSilence(): Reply {
    this.silences++;
    if (this.waiting) return { say: '' };
    if (this.silences === 1) return { say: `सुनाई नहीं दिया। ${this.last}` };
    const v = this.view;
    if (this.silences === 2 && v.name === 'listen' && v.purpose !== 'visit' && v.purpose !== 'name') {
      this.keypad = { kind: 'number', field: v.purpose, check: false };
      return { say: this.remember(keypadNumber(v.purpose)) };
    }
    if (this.silences === 2 && v.name === 'listen') {
      this.keypad = { kind: 'child' };
      return { say: this.remember(KEYPAD_CHILD) };
    }
    if (this.silences >= 3) return { say: 'आवाज़ नहीं आ रही। कॉल बंद कर रही हूँ। जो सेव हुआ वह सुरक्षित है।', end: true };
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
    const tail = rec.zone === 'red'
      ? 'रेफ़र कर दिया हो तो हाँ कहिए, कल करेंगी तो कल कहिए। या अगले बच्चे का नाम बोलिए।'
      : 'अगला बच्चा, या बस?';
    return { say: this.remember(`सेव हो गया। ${resultLine(rec)} ${tail}`), saved: rec };
  }

  private between(prefix = ''): Reply {
    this.view = { name: 'listen', purpose: 'visit', draft: emptyDraft() };
    return { say: this.remember(`${prefix} ${BETWEEN}`.trim()) };
  }

  private finish(): Reply {
    const recs = this.store.todays();
    const line = recs.length ? summaryLine(recs) : 'आज अभी कोई बच्चा नहीं तौला गया।';
    return { say: `${line} धन्यवाद, ${WORKER.callHi}।`, end: true };
  }

  private listChildren(): Reply {
    this.keypad = { kind: 'child' };
    const list = this.roster.map((c, i) => `${HI_NUM[i + 1]}, ${c.nameHi}`).join('। ');
    return { say: this.remember(`${list}। बच्चे का नंबर दबाइए, फिर हैश।`) };
  }

  /** Move to the next view and say what it needs. */
  private go(next: View, prev: View, prefix = ''): Reply {
    this.keypad = null;
    this.keys = '';
    // On a phone there is nothing to touch, so a give-up becomes a keypad question instead.
    if (next.name === 'home' && next.toast === GIVE_UP_NAME) {
      this.keypad = { kind: 'child' };
      this.view = prev;
      return { say: this.remember(`नाम समझ नहीं आया। ${KEYPAD_CHILD}`) };
    }
    if (next.name === 'home' && next.toast === GIVE_UP_FIELD) {
      const field = prev.name === 'check' ? prev.field : prev.name === 'listen' && prev.purpose !== 'visit' && prev.purpose !== 'name' ? prev.purpose : missing(this.draftNow());
      this.keypad = { kind: 'number', field, check: prev.name === 'check' };
      this.view = prev;
      return { say: this.remember(`साफ़ नहीं सुना। ${keypadNumber(field)}`) };
    }
    if (next.name === 'home') return this.between(next.toast ?? 'ठीक है, रद्द कर दिया।');
    this.view = next;
    const ask = (s: string) => ({ say: this.remember(`${prefix} ${s}`.trim()) });
    switch (next.name) {
      case 'listen': {
        if (next.purpose === 'visit') return ask(BETWEEN);
        const again = prev.name === 'listen' && prev.purpose === next.purpose;
        if (next.purpose !== 'name' && next.draft.childId && !again && prev.name === 'listen' && prev.purpose === 'visit') {
          const c = childById(next.draft.childId);
          const need = FIELDS.filter((f) => next.draft[f] === undefined);
          if (need.length === 2) return ask(`${firstName(c)} का वज़न और लंबाई बोलिए।`);
        }
        return ask(ASK[next.purpose][again ? 1 : 0]);
      }
      case 'which': return ask(whichLine(next.draft));
      case 'check': return ask(checkLine(next.draft, next.field));
      case 'confirm': {
        const already = this.store.todays().some((r) => r.childId === next.draft.childId);
        return ask(readBack(next.draft, already));
      }
      default: return ask(BETWEEN);
    }
  }
}

const missing = (d: Draft): Field => (d.weight === undefined ? 'weight' : 'height');
