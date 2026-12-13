// Numbers no child could have, from the phone in December: "160 kilo", "1 cm", "909 kilo" for Pinky (8.9 kg, 84 cm).
import { describe, it, expect } from 'vitest';
import { onVisit, onField, onCheck, onCorrect } from './flow';
import { understood } from './reader';
import { possible } from './growth';
import { askFor } from './say';
import { childById } from '../data/roster';
import { emptyDraft, type View } from '../types';

const pinky = childById('c01');

describe('a number no child could have', () => {
  it('is impossible, while an unusual one is only unusual', () => {
    expect(possible(pinky, 'weight', 160)).toBe(false);
    expect(possible(pinky, 'weight', 909)).toBe(false);
    expect(possible(pinky, 'height', 1)).toBe(false);
    expect(possible(pinky, 'height', 8)).toBe(false);
    expect(possible(pinky, 'weight', 10.5)).toBe(true);
    expect(possible(pinky, 'height', 84)).toBe(true);
  });

  it('is never put in the visit, and the weight is asked for again with the reason', () => {
    const v = onVisit('pinki devi 160 kilo lambai 1 cm', emptyDraft());
    expect(v).toMatchObject({ name: 'listen', purpose: 'weight' });
    const d = (v as Extract<View, { name: 'listen' }>).draft;
    expect(d.weight).toBeUndefined();
    expect(d.height).toBeUndefined();
    expect(d.dropped).toEqual({ field: 'weight', value: 160 });
    expect(askFor('weight', false, 'hi', d)).toContain('हो नहीं सकती');
    expect(askFor('weight', false, 'en', d)).toContain('cannot be the weight');
  });

  it('asked for on its own, it is dropped and asked again', () => {
    const v = onField('height', 'ek centimetre', { ...emptyDraft('c01'), weight: 9 });
    expect(v).toMatchObject({ name: 'listen', purpose: 'height' });
    expect((v as Extract<View, { name: 'listen' }>).draft.height).toBeUndefined();
  });

  it('at the check, the impossible number is not offered; a real one replaces it', () => {
    const d = { ...emptyDraft('c01'), weight: 10.5, height: 84 };
    const v = onCheck('weight', '909 kilo', d);
    expect(v).toMatchObject({ name: 'check', field: 'weight' });
    expect((v as Extract<View, { name: 'check' }>).draft.weight).toBe(10.5);
    expect(onCheck('weight', 'nau kilo', d)).toMatchObject({ name: 'confirm', draft: { weight: 9 } });
  });

  it('a correction over the read-back is held to the same limit', () => {
    const d = { ...emptyDraft('c01'), weight: 9, height: 84 };
    expect(onCorrect('nahi lambai aath', d)).toMatchObject({ name: 'confirm', draft: { height: 84 } });
  });

  it('goes to the second reader before it is used, and so does a number far from last month', () => {
    const d = { ...emptyDraft('c01'), weight: 9 };
    expect(understood({ name: 'listen', purpose: 'height', draft: d }, 'ek')).toBe(false);
    expect(understood({ name: 'listen', purpose: 'height', draft: d }, 'chauhattar')).toBe(false);
    expect(understood({ name: 'listen', purpose: 'height', draft: d }, 'chaurasi')).toBe(true);
    expect(understood({ name: 'listen', purpose: 'visit', draft: emptyDraft() }, 'pinki devi 160 kilo')).toBe(false);
    // The number she was asked about, said again at the check, is her answer.
    expect(understood({ name: 'check', field: 'weight', draft: { ...d, weight: 10.5 } }, 'saade das kilo')).toBe(true);
  });
});
