import { describe, it, expect } from 'vitest';
import { parseUtterance } from './parse';
import { matchChild, pickCandidate } from './match';
import { assess, checkValue } from './growth';
import { ROSTER, childById } from '../data/roster';
import { sayWeight, sayHeight } from './numbers';
import { chooseBest } from './choose';
import { forVoice } from './speech';

const PINKY = 'Pinky Devi, do saal teen mahina, aath kilo teen sau gram, lambai chaurasi... nahi, chaurasi point paanch, maa keh rahi hai do din se dast lag raha hai, ORS de diya, next week follow-up.';

describe('must-pass sentences from the Round 1 prompt', () => {
  it('1. Pinky Devi: correction picked up, zone is red', () => {
    const p = parseUtterance(PINKY);
    expect(p.weight).toBe(8.3);
    expect(p.height).toBe(84.5);
    expect(p.ageMonths).toBe(27);
    expect(p.notes).toEqual(['दस्त · 2 दिन से', 'ORS दिया']);
    expect(p.followUp).toBe('अगले हफ़्ते');
    const m = matchChild(PINKY, ROSTER, { months: p.ageMonths });
    expect(m.child?.id).toBe('c01');
    const a = assess('F', 27, p.weight!, p.height!)!;
    expect(a.zone).toBe('red');
    expect(checkValue(childById('c01'), 'weight', 8.3).ok).toBe(true);
    expect(checkValue(childById('c01'), 'height', 84.5).ok).toBe(true);
  });

  it('2. Ravi: green', () => {
    const t = 'Ravi, baarah kilo aath sau, lambai tiranave';
    const p = parseUtterance(t);
    expect(p.weight).toBe(12.8);
    expect(p.height).toBe(93);
    expect(matchChild(t, ROSTER).child?.id).toBe('c03');
    expect(assess('M', 36, 12.8, 93)!.zone).toBe('green');
  });

  it('3. Pinky, 3.8 kg: asks which Pinky, then rejects the weight', () => {
    const t = 'Pinky, teen point aath kilo';
    const p = parseUtterance(t);
    expect(p.weight).toBe(3.8);
    const m = matchChild(t, ROSTER);
    expect(m.child).toBeUndefined();
    expect(m.candidates.map((c) => c.id)).toEqual(['c01', 'c02']);
    const ans = parseUtterance('do saal wali');
    expect(pickCandidate('do saal wali', m.candidates, { yearsOnly: ans.ageYearsOnly })?.id).toBe('c01');
    const chk = checkValue(childById('c01'), 'weight', 3.8);
    expect(chk.ok).toBe(false);
  });
});

describe('what the browser actually hears (Devanagari, digits)', () => {
  it('digits with units', () => {
    const p = parseUtterance('पिंकी देवी 2 साल 3 महीना 8 किलो 300 ग्राम लंबाई 84.5 सेंटीमीटर दो दिन से दस्त ORS दे दिया');
    expect(p.weight).toBe(8.3);
    expect(p.height).toBe(84.5);
    expect(p.notes).toEqual(['दस्त · 2 दिन से', 'ORS दिया']);
  });
  it('words in Devanagari', () => {
    const p = parseUtterance('रवि कुमार बारह किलो आठ सौ ग्राम लंबाई तिरानवे');
    expect(p.weight).toBe(12.8);
    expect(p.height).toBe(93);
    expect(matchChild('रवि कुमार बारह किलो आठ सौ ग्राम', ROSTER).child?.id).toBe('c03');
  });
  it('decimal kilo, nukta and spelling variants', () => {
    const p = parseUtterance('वज़न 8.3 किलो लम्बाई 84.5');
    expect(p.weight).toBe(8.3);
    expect(p.height).toBe(84.5);
    expect(matchChild('पिन्की कुमारी का वजन', ROSTER).child?.id).toBe('c02');
  });
  it('saade, sawa, paune, dedh', () => {
    expect(parseUtterance('saade aath kilo').weight).toBe(8.5);
    expect(parseUtterance('sawa nau kilo').weight).toBe(9.25);
    expect(parseUtterance('paune das kilo').weight).toBe(9.75);
    expect(parseUtterance('साढ़े बारह किलो').weight).toBe(12.5);
  });
  it('bare numbers are guessed by range and marked unsure', () => {
    const p = parseUtterance('Gudiya terah pachanve');
    expect(p.weight).toBe(13);
    expect(p.height).toBe(95);
    expect(p.low.sort()).toEqual(['height', 'weight']);
  });
  it('one hundred and five centimetres', () => {
    expect(parseUtterance('lambai ek sau paanch').height).toBe(105);
    expect(parseUtterance('लंबाई एक सौ तीन पॉइंट पाँच').height).toBe(103.5);
  });
  it('a single field asked on its own', () => {
    expect(parseUtterance('aath kilo chaar sau', 'weight').weight).toBe(8.4);
    expect(parseUtterance('आठ पॉइंट चार', 'weight').weight).toBe(8.4);
    expect(parseUtterance('pachasi', 'height').height).toBe(85);
  });
  it('yes, no and corrections', () => {
    expect(parseUtterance('हाँ ठीक है').yes).toBe(true);
    expect(parseUtterance('haan ji').yes).toBe(true);
    const c = parseUtterance('nahi, vajan aath kilo chaar sau');
    expect(c.neg).toBe(true);
    expect(c.weight).toBe(8.4);
    const bare = parseUtterance('नहीं');
    expect(bare.neg).toBe(true);
    expect(bare.weight).toBeUndefined();
    expect(parseUtterance('लंबाई गलत है').mentioned).toEqual(['height']);
  });
});

describe('growth zones against the WHO table', () => {
  it('girl, 84.5 cm standing: lines sit near 8.7 and 9.5 kg', () => {
    const a = assess('F', 27, 9, 84.5)!;
    expect(a.sd3).toBeGreaterThan(8.6);
    expect(a.sd3).toBeLessThan(8.9);
    expect(a.sd2).toBeGreaterThan(9.3);
    expect(a.sd2).toBeLessThan(9.6);
    expect(a.zone).toBe('yellow');
    expect(assess('F', 27, 10.5, 84.5)!.zone).toBe('green');
  });
  it('uses the lying-length table under two years', () => {
    expect(assess('F', 14, 8.1, 74)).not.toBeNull();
    expect(assess('M', 12, 8.9, 74.5)!.zone).toBe('green');
  });
  it('every seeded child has a zone last month', () => {
    for (const c of ROSTER) expect(assess(c.sex, c.ageMonths, c.last.weight!, c.last.height!)).not.toBeNull();
  });
});

describe('reading numbers back', () => {
  it('says weights and heights the way she does', () => {
    expect(sayWeight(8.3)).toBe('आठ किलो तीन सौ ग्राम');
    expect(sayWeight(12)).toBe('बारह किलो');
    expect(sayWeight(9.25)).toBe('नौ किलो दो सौ पचास ग्राम');
    expect(sayHeight(84.5)).toBe('चौरासी पॉइंट पाँच सेंटीमीटर');
    expect(sayHeight(103)).toBe('एक सौ तीन सेंटीमीटर');
  });
  it('what Darj says can be understood by Darj', () => {
    for (const w of [8.3, 12.8, 9.25, 10, 14.05]) expect(parseUtterance(sayWeight(w)).weight).toBe(Math.round(w * 100) / 100);
    for (const h of [84.5, 93, 103.5, 69]) expect(parseUtterance(sayHeight(h)).height).toBe(h);
  });
});

describe('choosing between the recogniser\'s guesses', () => {
  const ravi = ROSTER.find((c) => c.id === 'c03')!; // last visit 12.6 kg, 93.0 cm
  it('keeps the guess whose numbers fit the child', () => {
    const picked = chooseBest(['रवि बारह किलो आठ सौ ग्राम लंबाई तिरासी', 'रवि बारह किलो आठ सौ ग्राम लंबाई तिरानवे'], { roster: ROSTER });
    expect(picked).toContain('तिरानवे');
  });
  it('fixes a close-sounding number when only that field is asked', () => {
    expect(chooseBest(['83', '93'], { roster: ROSTER, child: ravi, hint: 'height' })).toBe('93');
  });
  it('prefers a guess that names a child on the roster', () => {
    expect(chooseBest(['हवा 12.8 किलो लंबाई 93', 'रवि 12.8 किलो लंबाई 93'], { roster: ROSTER })).toContain('रवि');
  });
  it('keeps the first guess on a tie, and never second-guesses a plain yes', () => {
    expect(chooseBest(['रवि 12.8 किलो लंबाई 93', 'रवि 12.7 किलो लंबाई 93'], { roster: ROSTER })).toContain('12.8');
    expect(chooseBest(['हाँ', 'हाँ 13 किलो'], { roster: ROSTER, child: ravi })).toBe('हाँ');
  });
});

describe('sample children', () => {
  it('every child has a believable last visit by the WHO tables', () => {
    for (const c of ROSTER) {
      const a = assess(c.sex, c.ageMonths, c.last.weight!, c.last.height!);
      expect(a, c.nameEn).not.toBeNull();
      expect(a!.z, c.nameEn).toBeGreaterThan(-3);
      expect(a!.z, c.nameEn).toBeLessThan(0.5);
      // The centre weighs children from six months to three years.
      expect(c.ageMonths, c.nameEn).toBeGreaterThanOrEqual(6);
      expect(c.ageMonths, c.nameEn).toBeLessThanOrEqual(36);
    }
  });
});

describe('what is sent to the voice', () => {
  it('respells the name Ravi so it is not read as Sunday, and leaves the real weekday alone', () => {
    expect(forVoice('रवि कुमार, तीन साल।')).toBe('रवी कुमार, तीन साल।');
    expect(forVoice('रवि का वज़न और लंबाई बोलिए।')).toBe('रवी का वज़न और लंबाई बोलिए।');
    expect(forVoice('रवि, ठीक है।')).toBe('रवी, ठीक है।');
    expect(forVoice('आज रविवार है।')).toBe('आज रविवार है।');
    expect(forVoice('पिंकी देवी, आठ किलो।')).toBe('पिंकी देवी, आठ किलो।');
  });
});
