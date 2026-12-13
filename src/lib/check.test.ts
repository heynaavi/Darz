import { describe, expect, it } from 'vitest';
import { onCheck } from './flow';
import { understood } from './reader';
import { emptyDraft, type Draft, type View } from '../types';

// Sonu (c07): last month 8.7 kg. Darz heard 12.8 and asks whether to keep it.
const at = (): Draft => ({ ...emptyDraft(), childId: 'c07', weight: 12.8 });
const after = (text: string) => onCheck('weight', text, at());
const kept = (v: View) => v.name !== 'check' && 'draft' in v && v.draft.weight === 12.8 && v.draft.accepted.weight === 12.8;

describe('the last-month check: keep what was heard', () => {
  for (const s of ['sahi hai', 'haan sahi hai', 'naya hai', 'yahi likho', 'update mat karo', 'badalna nahi', 'mat badlo', 'rakh do', 'yes it is correct', "don't change it", 'it is new', 'सही है', 'यही लिख दो', 'नया है', 'हाँ', 'हो, बरोबर आहे', 'haan'])
    it(`"${s}" keeps 12.8`, () => {
      expect(kept(after(s))).toBe(true);
      expect(understood({ name: 'check', field: 'weight', draft: at() }, s)).toBe(true);
    });

  for (const s of ['sahi nahi hai', 'galat hai', 'nahi', 'not right', 'ठीक नहीं', 'rehne do'])
    it(`"${s}" does not keep it`, () => expect(kept(after(s))).toBe(false));

  it('a new number replaces it', () => {
    const v = after('nau kilo do sau');
    expect('draft' in v && v.draft.weight).toBe(9.2);
  });
  it('"sahi vajan nau kilo" takes the number, not a keep', () => {
    const v = after('sahi vajan nau kilo');
    expect('draft' in v && v.draft.weight).toBe(9);
  });
});

import { parseUtterance } from './parse';
import { progressLine, dayOf } from './progress';

describe('"how many are left?"', () => {
  for (const s of ['kitne baaki hain', 'kitne bache hai', 'aaj kitne ho gaye', 'kaun baaki hai', 'how many left', 'कितने बाकी हैं', 'किती राहिले'])
    it(`"${s}" asks for progress`, () => expect(parseUtterance(s).progress).toBe(true));
  for (const s of ['Ravi barah kilo', 'haan', 'baaki sab theek hai'])
    it(`"${s}" does not`, () => expect(!!parseUtterance(s).progress).toBe(false));
  it('counts done, away and left', () => {
    const day = dayOf({ records: [{ childId: 'c01', date: new Date().toISOString().slice(0, 10) } as never], away: [], pending: undefined });
    expect(progressLine('en', { ...day, done: day.done })).toMatch(/left/);
  });
});

import { canonical } from './reader';
describe("Claude's yes at the check", () => {
  it('becomes "haan", which keeps the number', () => {
    const view = { name: 'check' as const, field: 'weight' as const, draft: at() };
    const said = canonical({ working: '', intent: 'yes', child: null, weight_kg: null, height_cm: null, wrong_field: null } as never, view);
    expect(said).toBe('haan');
    expect(kept(onCheck('weight', said!, at()))).toBe(true);
  });
});
