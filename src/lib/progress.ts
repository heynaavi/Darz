// Where the day stands: who is done, who did not come, who is left, and a visit left half done.
// The same numbers drive the home screen and the spoken answer to "kitne baaki hain?".
import { ROSTER, type Child } from '../data/roster';
import { today, type Pending } from './store';
import type { Rec } from './store';
import type { Lang } from './lang';

export interface Day { done: Child[]; away: Child[]; left: Child[]; next?: Child; pending?: Pending }

export function dayOf(s: { records: Rec[]; away: { childId: string; date: string }[]; pending?: Pending }): Day {
  const d = today();
  const doneIds = new Set(s.records.filter((r) => r.date === d).map((r) => r.childId));
  const awayIds = new Set(s.away.filter((a) => a.date === d).map((a) => a.childId));
  const done = ROSTER.filter((c) => doneIds.has(c.id));
  const away = ROSTER.filter((c) => awayIds.has(c.id) && !doneIds.has(c.id));
  const left = ROSTER.filter((c) => !doneIds.has(c.id) && !awayIds.has(c.id));
  // Owed referrals jump the queue; then a half-done visit; then the list's order.
  const owed = s.records.filter((r) => r.referral === 'tomorrow' && r.date < d).map((r) => r.childId);
  const pending = s.pending && s.pending.date === d && left.some((c) => c.id === s.pending!.childId) ? s.pending : undefined;
  const next = left.find((c) => owed.includes(c.id)) ?? (pending ? left.find((c) => c.id === pending.childId) : undefined) ?? left[0];
  return { done, away, left, next, pending };
}

const first = (l: Lang, c: Child) => (l === 'en' ? c.nameEn : c.nameHi).split(' ')[0];

/** The spoken answer to "kitne baaki hain?". */
export function progressLine(l: Lang, day: Day): string {
  const { done, away, left, next } = day;
  if (l === 'en') {
    if (!left.length) return `All done for today: ${done.length} children weighed${away.length ? `, ${away.length} did not come` : ''}.`;
    return `${done.length} done, ${left.length} left${away.length ? `, ${away.length} did not come` : ''}. Next: ${first(l, next!)}.`;
  }
  if (l === 'mr') {
    if (!left.length) return `आजचं सगळं झालं: ${done.length} मुलांचं वजन झालं${away.length ? `, ${away.length} आली नाहीत` : ''}.`;
    return `${done.length} झाली, ${left.length} बाकी${away.length ? `, ${away.length} आली नाहीत` : ''}. पुढचं: ${first(l, next!)}.`;
  }
  if (!left.length) return `आज का सब हो गया: ${done.length} बच्चों का वज़न हुआ${away.length ? `, ${away.length} नहीं आए` : ''}।`;
  return `${done.length} हो गए, ${left.length} बाकी${away.length ? `, ${away.length} नहीं आए` : ''}। अगला: ${first(l, next!)}।`;
}
