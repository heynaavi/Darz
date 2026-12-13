import { describe, it, expect } from 'vitest';
import { Call, type CallStore } from './call';
import { understood, canonical, contextFor, type Reading } from './reader';
import { emptyDraft, type View } from '../types';
import type { Rec } from './store';

function memStore(): CallStore & { recs: Rec[] } {
  const recs: Rec[] = [];
  return {
    recs, today: () => '2026-12-13', now: () => 1, todays: () => recs,
    save: (r) => { const i = recs.findIndex((x) => x.childId === r.childId); if (i >= 0) recs[i] = r; else recs.push(r); },
    setReferral: (id, referral) => { const r = recs.find((x) => x.childId === id); if (r) r.referral = referral; },
  };
}
const visit: View = { name: 'listen', purpose: 'visit', draft: emptyDraft() };
const reading = (r: Partial<Reading>): Reading => ({ intent: 'visit', child: null, weight_kg: null, height_cm: null, wrong_field: null, ...r });

describe('when the second reader is asked', () => {
  it('never for the sentences the rules already read', () => {
    for (const s of ['Ravi tera kilo, lambai chauranve', 'Ravi', 'Ravi tera kilo', 'Pinky, teen point aath kilo', 'Aman aaj nahi aaya', 'bas', 'hello', 'dobara bolo', 'रवि कुमार का वज़न तेरह किलो है',
      'Pinky Devi, do saal teen mahina, aath kilo teen sau gram, lambai chaurasi... nahi, chaurasi point paanch, maa keh rahi hai do din se dast lag raha hai, ORS de diya, next week follow-up.']) {
      expect(understood(visit, s), s).toBe(true);
    }
  });

  it('for a sentence with words that went past the rules', () => {
    for (const s of ['Sonu edai onbadhu kilo irunooru gram, uyaram enbadhu', 'Sunny ka wajan terah kilo hai', 'woh ladka jo kal aaya tha', 'சோனு எடை ஒன்பது கிலோ இருநூறு']) {
      expect(understood(visit, s), s).toBe(false);
    }
  });

  it('for a number word the rules do not know, even when two numbers were found', () => {
    expect(understood(visit, 'Khushi da bhaar das kilo panj sau gram, lambai chhiyasi')).toBe(false);
    expect(understood(visit, 'Khushi das kilo paanch sau gram, lambai chhiyasi')).toBe(true);
  });

  it('another child named while one number is still wanted is judged as a new visit too', () => {
    const check: View = { name: 'check', field: 'height', draft: { ...emptyDraft('c09'), weight: 11.2, height: 66 } };
    expect(understood(check, 'Khushi da bhaar das kilo panj sau gram, lambai chhiyasi')).toBe(false);
    expect(understood(check, 'Khushi das kilo paanch sau gram, lambai chhiyasi')).toBe(true);
    expect(understood(check, 'lambai chhiyasi')).toBe(true);
  });

  it('after a saved record, the next sentence is judged as a new visit', () => {
    const result: View = { name: 'result', childId: 'c07' };
    expect(understood(result, 'Rahul er ojon egaro kilo dui sho, uchchota chhiyashi')).toBe(false);
    expect(understood(result, 'Rahul gyarah kilo do sau gram, lambai chhiyasi')).toBe(true);
    expect(understood(result, 'bas')).toBe(true);
    expect(understood(result, 'agla baccha')).toBe(true);
  });

  it('at the read-back, only for a reply that is neither yes, no nor a number', () => {
    const confirm: View = { name: 'confirm', draft: { ...emptyDraft('c03'), weight: 13, height: 94 } };
    expect(understood(confirm, 'haan')).toBe(true);
    expect(understood(confirm, 'nahi, vajan')).toBe(true);
    expect(understood(confirm, 'ho barobar aahe')).toBe(true);
    expect(understood(confirm, 'aamaam, adhu sari dhaan')).toBe(false);
  });
});

describe("what is done with the reader's answer", () => {
  it('becomes a plain sentence for the same rules', () => {
    expect(canonical(reading({ child: 'c07', weight_kg: 9.2, height_cm: 80 }), visit)).toBe('Sonu, vajan 9.2 kilo, lambai 80 cm');
    expect(canonical(reading({ intent: 'unclear' }), visit)).toBeNull();
    expect(canonical(reading({ intent: 'absent', child: 'c05' }), visit)).toBe('Aman Yadav nahi aaya');
  });

  it('drops a child that is not on her list, and numbers no child could have', () => {
    expect(canonical(reading({ child: 'c99', weight_kg: 9 }), visit)).toBe('vajan 9 kilo');
    expect(canonical(reading({ child: 'c07', weight_kg: 90, height_cm: 800 }), visit)).toBe('Sonu');
  });

  it('a different child named mid-visit is passed on by name, so the rules decide and the numbers never land on the child in hand', () => {
    const weight: View = { name: 'listen', purpose: 'weight', draft: emptyDraft('c03') };
    expect(canonical(reading({ child: 'c07', weight_kg: 9.2 }), weight)).toBe('Sonu, vajan 9.2 kilo');
    expect(canonical(reading({ child: 'c03', weight_kg: 12.8 }), weight)).toBe('vajan 12.8 kilo');
    // At an unfinished step that starts Sonu's visit; at Ravi's read-back it only asks for the yes again.
    const s = memStore();
    const c = new Call(s);
    c.greeting();
    c.onSpeech('Ravi tera kilo, lambai chauranve');
    expect(c.onSpeech(canonical(reading({ child: 'c07', weight_kg: 9.2, height_cm: 80 }), c.view)!).say).toBe('ठीक है तो हाँ कहिए, नहीं तो बताइए क्या ग़लत है।');
    expect(s.recs).toHaveLength(0);
  });

  it('where the rules and the reader disagree on a number, the one nearer last month is taken', () => {
    // Khushi last month: 10.5 kg, 85.5 cm. The rules lose "panj sau gram"; the reader misreads "chhiyasi" as 66.
    const heard = 'Khushi da bhaar das kilo panj sau gram, lambai chhiyasi';
    expect(canonical(reading({ child: 'c10', weight_kg: 10.5, height_cm: 66 }), visit, undefined, heard)).toBe('Khushi, vajan 10.5 kilo, lambai 86 cm');
    // Nothing from the rules to compare with: the reader's numbers stand, and the last-month check still follows.
    expect(canonical(reading({ child: 'c10', weight_kg: 10.5, height_cm: 66 }), visit, undefined, 'Khushi er ojon sare dosh, uchchota chhiyashi')).toBe('Khushi, vajan 10.5 kilo, lambai 66 cm');
  });

  it('a yes counts only at the read-back, and a saved record is never touched', () => {
    expect(canonical(reading({ intent: 'yes' }), visit)).toBeNull();
    expect(canonical(reading({ intent: 'yes' }), { name: 'result', childId: 'c01' })).toBeNull();
    expect(canonical(reading({ intent: 'no', wrong_field: 'height' }), { name: 'confirm', draft: emptyDraft('c03') })).toBe('nahi, lambai');
  });

  it('is told what Darz asked and who is on the list', () => {
    const c = contextFor(visit, 'sonu cha vajan', 'बच्चे का नाम बोलिए।');
    expect(c.children).toHaveLength(12);
    expect(c.current_child).toBeNull();
    expect(c.waiting_for).toContain('name, weight and height');
  });
});

describe('a call with the second reader', () => {
  // What the phone server does: rules first, the reader only when they cannot use the sentence.
  const hear = (c: Call, heard: string, answer: Reading | null) => {
    if (c.understands(heard)) return c.onSpeech(heard);
    return c.onSpeech((answer && c.rephrase(answer)) || heard);
  };

  it('a Tamil sentence is read, checked against last month and read back before anything is saved', () => {
    const s = memStore();
    const c = new Call(s);
    c.greeting();
    const r = hear(c, 'Sonu edai onbadhu kilo irunooru gram, uyaram enbadhu', reading({ child: 'c07', weight_kg: 9.2, height_cm: 80 }));
    expect(r.say).toMatch(/^सोनू, .*नौ किलो दो सौ ग्राम.*अस्सी सेंटीमीटर.*ठीक है\?$/);
    expect(s.recs).toHaveLength(0);
    expect(hear(c, 'aamaam, adhu sari dhaan', reading({ intent: 'yes' })).say).toContain('सेव हो गया');
    expect(s.recs).toHaveLength(1);
  });

  it("a number the reader gets wrong is still stopped by last month's check", () => {
    const c = new Call(memStore());
    c.greeting();
    // 19 kg cannot be Sonu's: it is never taken, and she is asked again with the reason.
    const r = hear(c, 'Sonu cha vajan ekonis kilo, unchi ainshi', reading({ child: 'c07', weight_kg: 19, height_cm: 80 }));
    expect(r.say).toContain('हो नहीं सकती');
    // 11 kg could be, but is far from last month: the check.
    const c2 = new Call(memStore());
    c2.greeting();
    expect(hear(c2, 'Sonu cha vajan akra kilo, unchi ainshi', reading({ child: 'c07', weight_kg: 11, height_cm: 80 })).say).toContain('पिछले महीने वज़न');
  });

  it('with no answer from the reader, the call carries on as before', () => {
    const c = new Call(memStore());
    c.greeting();
    expect(hear(c, 'woh ladka jo kal aaya tha', null).say).toBe('बच्चे का नाम बोलिए।');
  });
});
