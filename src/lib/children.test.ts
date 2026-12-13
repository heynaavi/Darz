// Children she adds herself, from Settings: names split from a list, and a visit for a child with no
// age and no last month, which must still be read, checked, read back and given a zone.
import { describe, it, expect, afterEach } from 'vitest';
import { splitNames, toChild, already, newName, sexOf } from './children';
import { canonical } from './reader';
import { setAdded, ROSTER } from '../data/roster';
import { onVisit, makeRecord } from './flow';
import { readBack } from './say';
import { emptyDraft, type View } from '../types';

afterEach(() => setAdded([]));

describe('names said or typed as a list', () => {
  it('splits on commas, lines and "aur", and drops numbering', () => {
    expect(splitNames('सुनीता, राजू और आरती').map((r) => r.nameHi)).toEqual(['सुनीता', 'राजू', 'आरती']);
    expect(splitNames('1. Sunita\n2. Raju Kumar\n3) Aarti').map((r) => r.nameEn)).toEqual(['Sunita', 'Raju Kumar', 'Aarti']);
    expect(splitNames('sunita aur raju, phir meena').map((r) => r.nameEn)).toEqual(['sunita', 'raju', 'meena']);
  });

  it('knows a name already on the list', () => {
    expect(already({ key: 'x', nameHi: 'पिंकी देवी', nameEn: 'x', sex: 'F', sexGuessed: false })?.id).toBe('c01');
    expect(already({ key: 'y', nameHi: 'सुनीता', nameEn: 'Sunita', sex: 'F', sexGuessed: false })).toBeUndefined();
  });
});

describe('a child she added', () => {
  const add = () => {
    const c = toChild({ key: 'k', nameHi: 'सुनीता', nameEn: 'Sunita', sex: 'F', sexGuessed: false });
    setAdded([c]);
    return c;
  };

  it('joins the list every screen reads', () => {
    const before = ROSTER.length;
    add();
    expect(ROSTER.length).toBe(before + 1);
    setAdded([]);
    expect(ROSTER.length).toBe(before);
  });

  it('is found by name, read back without an age, and given a zone', () => {
    const c = add();
    const v = onVisit('सुनीता नौ किलो लंबाई अस्सी', emptyDraft());
    expect(v.name).toBe('confirm');
    const d = (v as Extract<View, { name: 'confirm' }>).draft;
    expect([d.childId, d.weight, d.height]).toEqual([c.id, 9, 80]);
    expect(readBack(d)).toMatch(/^सुनीता।/);
    const rec = makeRecord(d, '2026-12-13', 0);
    expect(rec?.zone).toBeDefined();
  });

  it('with no last month, an ordinary number goes straight to the read-back', () => {
    add();
    expect(onVisit('sunita 12 kilo lambai 88', emptyDraft()).name).toBe('confirm');
  });
});

describe('a name on no list, said during a visit', () => {
  it('picks the name out of the sentence', () => {
    expect(newName('Mohan Yadav 9 kilo lambai 80')).toBe('Mohan Yadav');
    expect(newName('मोहन यादव का वज़न नौ किलो')).toBe('मोहन यादव');
    expect(newName('naya bachcha mohan, weight 9 kilo')).toBe('Mohan');
    expect(newName('9 kilo 80 cm')).toBeUndefined();
  });

  it('offers to add the child and keeps the numbers she said', () => {
    const v = onVisit('मोहन यादव का वज़न नौ किलो', emptyDraft(), ROSTER, true);
    expect(v.name).toBe('newchild');
    const d = (v as Extract<View, { name: 'newchild' }>).draft;
    expect([d.newName, d.weight]).toEqual(['मोहन यादव', 9]);
  });

  it('a name alone is offered too', () => {
    expect(onVisit('Mohan Yadav', emptyDraft(), ROSTER, true).name).toBe('newchild');
  });

  it('a known child is never offered as new, and the phone call keeps asking for the name', () => {
    expect(onVisit('पिंकी देवी नौ किलो', emptyDraft(), ROSTER, true).name).not.toBe('newchild');
    expect(onVisit('मोहन यादव का वज़न नौ किलो', emptyDraft()).name).toBe('listen');
  });

  it('hears girl or boy in any language', () => {
    expect(sexOf('haan, ladki hai')).toBe('F');
    expect(sexOf('लड़का')).toBe('M');
    expect(sexOf('it is a girl')).toBe('F');
    expect(sexOf('boy')).toBe('M');
    expect(sexOf('मुलगी आहे')).toBe('F');
    expect(sexOf('haan')).toBeUndefined();
  });

  it("Claude's reading of a new child keeps the name for the rules", () => {
    const view: View = { name: 'listen', purpose: 'visit', draft: emptyDraft() };
    const t = canonical({ intent: 'visit', child: null, weight_kg: 11.5, height_cm: 84, wrong_field: null, new_name: 'Mohan Yadav' }, view);
    expect(t).toBe('Mohan Yadav, vajan 11.5 kilo, lambai 84 cm');
    expect(onVisit(t!, emptyDraft(), ROSTER, true).name).toBe('newchild');
  });
});
