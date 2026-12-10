import { describe, it, expect } from 'vitest';
import { Call, type CallStore } from './call';
import { parseUtterance } from './parse';
import type { Rec } from './store';

function memStore(): CallStore & { recs: Rec[] } {
  const recs: Rec[] = [];
  return {
    recs,
    today: () => '2026-12-13',
    now: () => 1,
    todays: () => recs,
    save: (r) => { const i = recs.findIndex((x) => x.childId === r.childId); if (i >= 0) recs[i] = r; else recs.push(r); },
    setReferral: (id, referral) => { const r = recs.find((x) => x.childId === id); if (r) r.referral = referral; },
  };
}

describe('the parser, round 3 additions', () => {
  it('grams in thousands', () => {
    expect(parseUtterance('aath hazaar teen sau gram').weight).toBe(8.3);
    expect(parseUtterance('वज़न आठ हज़ार तीन सौ ग्राम').weight).toBe(8.3);
  });
  it('English number words, code-mixed', () => {
    expect(parseUtterance('Ravi weight eight point three kilo').weight).toBe(8.3);
    expect(parseUtterance('height eighty four point five').height).toBe(84.5);
    expect(parseUtterance('twelve kilo eight hundred, lambai ninety three').weight).toBe(12.8);
  });
  it('repeat and wait', () => {
    expect(parseUtterance('dobara bolo').repeat).toBe(true);
    expect(parseUtterance('फिर से बोलिए').repeat).toBe(true);
    const w = parseUtterance('ek minute ruko', 'weight');
    expect(w.wait).toBe(true);
    expect(w.weight).toBeUndefined();
  });
  it('nothing old breaks: "do" is still two', () => {
    expect(parseUtterance('do saal teen mahina').ageMonths).toBe(27);
  });
});

describe('a phone call', () => {
  it('Ravi in one sentence, then haan: saved green, by phone', () => {
    const s = memStore();
    const c = new Call(s);
    expect(c.greeting()).toContain('नमस्ते');
    const r1 = c.onSpeech('Ravi, baarah kilo aath sau, lambai tiranave');
    expect(c.view.name).toBe('confirm');
    expect(r1.say).toContain('ठीक है?');
    const r2 = c.onSpeech('haan');
    expect(r2.saved?.zone).toBe('green');
    expect(r2.saved?.via).toBe('phone');
    expect(s.recs).toHaveLength(1);
  });

  it('two Pinkys, a weight that cannot be right, then said again', () => {
    const c = new Call(memStore());
    c.greeting();
    expect(c.onSpeech('Pinky, teen point aath kilo').say).toContain('कौन सी');
    expect(c.onSpeech('do saal wali').say).toContain('पिछले महीने');
    c.onSpeech('aath kilo teen sau');
    expect(c.view.name).toBe('listen');
    c.onSpeech('lambai chaurasi point paanch');
    expect(c.view.name).toBe('confirm');
    expect(c.onSpeech('haan').saved?.zone).toBe('red');
  });

  it('red zone: "kal" marks the referral for tomorrow', () => {
    const s = memStore();
    const c = new Call(s);
    c.greeting();
    c.onSpeech('Pinky Devi aath kilo teen sau gram lambai chaurasi point paanch');
    const r = c.onSpeech('haan');
    expect(r.say).toContain('रेफ़र');
    c.onSpeech('kal');
    expect(s.recs[0].referral).toBe('tomorrow');
  });

  it('no weight gained is said out loud', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Aman Yadav nau kilo chaar sau gram lambai assi');
    expect(c.onSpeech('haan').say).toContain('वज़न नहीं बढ़ा');
  });

  it('"nahi" over the read-back asks what is wrong, then takes only that number', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Ravi baarah kilo aath sau lambai tiranave');
    expect(c.onSpeech('nahi').say).toContain('वज़न या लंबाई');
    c.onSpeech('vajan');
    expect(c.view.name).toBe('listen');
    c.onSpeech('baarah kilo chhah sau');
    expect(c.view.name).toBe('confirm');
    expect((c.view as any).draft.weight).toBe(12.6);
  });

  it('keypad: child by number, weight by digits', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSilence();
    expect(c.onSilence().say).toContain('नंबर दबाइए');
    c.onDigit('3'); c.onDigit('#'); // Ravi is number 3
    expect(c.view.name).toBe('listen');
    for (const d of ['1', '2', '*', '8', '#']) c.onDigit(d);
    c.onSpeech('lambai tiranave');
    expect(c.view.name).toBe('confirm');
    expect((c.view as any).draft.weight).toBe(12.8);
  });

  it('a name it cannot find twice turns into the keypad, not a dead end', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Zubair aath kilo');
    expect(c.onSpeech('Zubair').say).toContain('नंबर दबाइए');
  });

  it('dobara repeats, ruko pauses', () => {
    const c = new Call(memStore());
    c.greeting();
    const r = c.onSpeech('Ravi baarah kilo aath sau lambai tiranave');
    expect(c.onSpeech('dobara bolo').say).toBe(r.say);
    expect(c.onSpeech('ruko').say).toContain('रुकती हूँ');
    expect(c.onSpeech('haan').say).toBe(r.say);
  });

  it('same child twice in a day: the read-back says it will replace today\'s record', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Ravi baarah kilo aath sau lambai tiranave');
    c.onSpeech('haan');
    expect(c.onSpeech('Ravi barah kilo nau sau lambai tiranave').say).toContain('पहले से है');
  });

  it('hanging up mid-visit saves nothing and is remembered', () => {
    const s = memStore();
    const c = new Call(s);
    c.greeting();
    c.onSpeech('Ravi baarah kilo aath sau');
    c.onHangup();
    expect(s.recs).toHaveLength(0);
    expect(c.unfinished).toBe('c03');
    expect(new Call(s).greeting('c03')).toContain('अधूरा');
  });

  it('bas ends the call with the day\'s count', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Ravi baarah kilo aath sau lambai tiranave');
    c.onSpeech('haan');
    const r = c.onSpeech('bas');
    expect(r.end).toBe(true);
    expect(r.say).toContain('एक बच्चा तौला गया');
  });
});
