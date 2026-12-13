// What she is likely to do next, worked out from the register: shown on an empty chat as things she can say or tap.
// Nothing here guesses a number. A card names a child and what is missing; the numbers are hers to say.
import { ROSTER, type Child } from '../data/roster';
import { assess, type Zone } from './growth';
import { dayOf } from './progress';
import { today, type Pending, type Rec } from './store';
import type { Lang } from './lang';

export type Suggestion =
  /** A visit to do or finish: tapping starts it. */
  | { kind: 'visit'; child: Child; text: string; tag: string; why: 'pending' | 'red' | 'yellow' | 'away' | 'left'; last?: { weight?: number; zone?: Zone } }
  /** A red-zone child recorded today and not referred yet. */
  | { kind: 'refer'; child: Child; text: string; tag: string }
  /** A sentence to send as if she said it. */
  | { kind: 'say'; text: string; tag: string }
  /** The short tour of how Darz works, until she has seen it. */
  | { kind: 'tour'; text: string; tag: string };

const first = (c: Child, l: Lang) => (l === 'en' ? c.nameEn : c.nameHi).split(' ')[0];

const VISIT: Record<Lang, (n: string) => string> = {
  hi: (n) => `${n}, … किलो, लंबाई …`,
  mr: (n) => `${n}, … किलो, उंची …`,
  en: (n) => `${n}, … kilos, height …`,
};
const REFER: Record<Lang, (n: string) => string> = {
  hi: (n) => `${n} को रेफ़र कर दिया`,
  mr: (n) => `${n}ला रेफर केलं`,
  en: (n) => `Referred ${n}`,
};
const LEFT: Record<Lang, string> = { hi: 'कितने बच्चे बाकी हैं?', mr: 'किती बाळं बाकी आहेत?', en: 'How many children are left?' };
const DONE: Record<Lang, string> = { hi: 'बस, आज का काम खत्म', mr: 'बस, आजचं काम संपलं', en: 'That is all, done for today' };
const TOUR: Record<Lang, string> = { hi: 'दर्ज कैसे चलाते हैं? सिखाइए', mr: 'दर्ज कसं वापरायचं? शिकवा', en: 'How do I use Darz? Show me' };
const ASK: Record<Lang, string> = {
  hi: 'बच्चे का वज़न कम है तो क्या खिलाएँ?',
  mr: 'बाळाचं वजन कमी असेल तर काय खाऊ घालू?',
  en: 'What should I feed a child who is underweight?',
};

/** Last month's zone, when both numbers are known. */
export const lastZone = (c: Child): Zone | undefined =>
  c.last.weight !== undefined && c.last.height !== undefined ? assess(c.sex, c.ageMonths, c.last.weight, c.last.height)?.zone : undefined;

interface Data { records: Rec[]; away: { childId: string; date: string }[]; pending?: Pending; toured?: boolean }

/** At most four, most pressing first. */
export function suggest(s: Data, l: Lang): Suggestion[] {
  const out: Suggestion[] = [];
  // Until she has seen it, the tour comes first: it is how she learns everything else.
  if (!s.toured) out.push({ kind: 'tour', text: TOUR[l], tag: 'सीखें' });
  const day = dayOf(s);
  const d = today();
  const recs = s.records.filter((r) => r.date === d);

  // A visit she started and left.
  const p = s.pending && s.pending.date === d ? ROSTER.find((c) => c.id === s.pending!.childId) : undefined;
  if (p && !recs.some((r) => r.childId === p.id)) out.push({ kind: 'visit', child: p, text: VISIT[l](first(p, l)), tag: 'पूरा करें', why: 'pending' });

  // A child in the red zone today who still has to be referred.
  const red = recs.find((r) => r.zone === 'red' && !r.referral);
  const rc = red && ROSTER.find((c) => c.id === red.childId);
  if (rc) out.push({ kind: 'refer', child: rc, text: REFER[l](first(rc, l)), tag: 'काम' });

  // Children still to weigh: last month's red and yellow first, then those who missed a day, then the rest in order.
  const missed = new Set(s.away.filter((a) => a.date < d).map((a) => a.childId));
  const rank = (c: Child) => { const z = lastZone(c); return z === 'red' ? 0 : z === 'yellow' ? 1 : missed.has(c.id) ? 2 : 3; };
  const left = day.left.filter((c) => c.id !== p?.id).sort((a, b) => rank(a) - rank(b));
  for (const c of left.slice(0, out.length ? 1 : 2)) {
    const z = lastZone(c);
    out.push({ kind: 'visit', child: c, text: VISIT[l](first(c, l)), tag: 'दर्ज', why: z === 'red' ? 'red' : z === 'yellow' ? 'yellow' : missed.has(c.id) ? 'away' : 'left', last: { weight: c.last.weight, zone: z } });
  }

  // Where the day stands.
  if (recs.length && (!day.left.length || recs.length >= day.left.length)) out.push({ kind: 'say', text: DONE[l], tag: 'सार' });
  else if (recs.length) out.push({ kind: 'say', text: LEFT[l], tag: 'जवाब' });

  // Anything about her work can be asked.
  out.push({ kind: 'say', text: ASK[l], tag: 'सवाल' });
  return out.slice(0, 4);
}
