import { describe, expect, it } from 'vitest';
import { suggest, lastZone } from './suggest';
import { ROSTER } from '../data/roster';
import { today, type Rec } from './store';

const rec = (childId: string, zone: Rec['zone'], referral?: Rec['referral']): Rec =>
  ({ childId, date: today(), weight: 8, height: 80, notes: [], zone, z: 0, sd3: 0, sd2: 0, at: 1, ...(referral ? { referral } : {}) });

describe('what the empty chat offers', () => {
  it('starts with children to weigh, last month\'s weakest first, and always offers a question', () => {
    const out = suggest({ records: [], away: [], toured: true }, 'hi');
    expect(out.length).toBeLessThanOrEqual(4);
    expect(out[0].kind).toBe('visit');
    const first = out[0].kind === 'visit' ? out[0].child : undefined;
    const ranks = ROSTER.map((c) => lastZone(c));
    if (ranks.includes('red')) expect(lastZone(first!)).toBe('red');
    else if (ranks.includes('yellow')) expect(lastZone(first!)).toBe('yellow');
    expect(out.some((s) => s.tag === 'सवाल')).toBe(true);
    expect(out.every((s) => !/\d/.test(s.text))).toBe(true);
  });

  it('puts an unreferred red child before anything else to weigh', () => {
    const out = suggest({ records: [rec(ROSTER[0].id, 'red')], away: [], toured: true }, 'hi');
    expect(out[0]).toMatchObject({ kind: 'refer', child: { id: ROSTER[0].id } });
    expect(suggest({ records: [rec(ROSTER[0].id, 'red', 'done')], away: [], toured: true }, 'hi')[0].kind).toBe('visit');
  });

  it('offers the half-done visit first, and speaks her language', () => {
    const c = ROSTER[3];
    const out = suggest({ records: [], away: [], toured: true, pending: { childId: c.id, weight: 9, notes: [], date: today() } }, 'en');
    expect(out[0]).toMatchObject({ kind: 'visit', why: 'pending' });
    expect(out[0].text).toContain(c.nameEn.split(' ')[0]);
    expect(out[0].text).toContain('kilos');
  });

  it('offers the summary once most of the day is done', () => {
    const recs = ROSTER.slice(0, Math.ceil(ROSTER.length / 2) + 1).map((c) => rec(c.id, 'green'));
    expect(suggest({ records: recs, away: [], toured: true }, 'hi').some((s) => s.tag === 'सार')).toBe(true);
  });

  it('offers the tour first until she has seen it, and not after', () => {
    const fresh = suggest({ records: [], away: [] }, 'hi');
    expect(fresh[0].kind).toBe('tour');
    expect(fresh.length).toBeLessThanOrEqual(4);
    expect(suggest({ records: [], away: [], toured: true }, 'hi').some((x) => x.kind === 'tour')).toBe(false);
  });
});
