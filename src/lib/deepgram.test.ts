// What Deepgram (nova-3, Hindi) actually wrote for spoken visits, word for word, with its full stops,
// English "gram" and "centimeter", and names run together ("Sonuka"). The rules must read all of it.
import { describe, it, expect } from 'vitest';
import { parseUtterance } from './parse';
import { onVisit } from './flow';
import { emptyDraft, type View } from '../types';

const draftOf = (v: View) => ('draft' in v ? v.draft : undefined);

describe('Deepgram transcripts', () => {
  it.each([
    ['पिंकी देवी नौ किलो दो सौ gram, लंबाई चौरासी centimeter.', 'c01', 9.2, 84],
    ['रवि कुमार का वज़न बारह किलो आठ सौ, लंबाई तिरानवे.', 'c03', 12.8, 93],
    ['पिंकी देवी 9 किलो 200 gram लंबाई 84 सेंटीमीटर.', 'c01', 9.2, 84],
  ])('%s', (text, id, w, h) => {
    const d = draftOf(onVisit(text, emptyDraft()))!;
    expect(d.childId).toBe(id);
    expect(d.weight).toBe(w);
    expect(d.height).toBe(h);
  });

  it('reads one number on its own, with a full stop', () => {
    expect(parseUtterance('लंबाई तिरासी.', 'height').height).toBe(83);
    expect(parseUtterance('तिरासी.', 'height').height).toBe(83);
    expect(parseUtterance('साढ़े नौ किलो.', 'weight').weight).toBe(9.5);
  });

  it('reads Hinglish and Indian English', () => {
    const p = parseUtterance('सोनू का weight 9.2 किलो, height 80 centimeter.');
    expect([p.weight, p.height]).toEqual([9.2, 80]);
    const q = parseUtterance('Sonuka weight, 9.2 kilo. Height, 80 centimeter.');
    expect([q.weight, q.height]).toEqual([9.2, 80]);
  });

  it('reads English and mixed speech heard by the Hindi model, whatever the screen language', () => {
    const p = parseUtterance('आरती का weight 9 किलो 300 gram है और height 78.');
    expect([p.weight, p.height]).toEqual([9.3, 78]);
    const q = parseUtterance('मोहन यादव, weight 11.5 kilos, height 84 centimeters.');
    expect([q.weight, q.height]).toEqual([11.5, 84]);
    const d = draftOf(onVisit('आरती का weight 9 किलो 300 gram है और height 78.', emptyDraft()))!;
    expect(d.childId).toBe('c08');
    expect(parseUtterance('Yes, that is correct, save it.').yes).toBe(true);
  });

  it('hears yes with a full stop', () => {
    expect(parseUtterance('हां, सही है, यही लिखो.').yes).toBe(true);
    expect(parseUtterance('हाँ.').yes).toBe(true);
  });
});
