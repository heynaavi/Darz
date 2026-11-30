// The browser's speech recognition often hears two close numbers and keeps only its first guess:
// "पैंतालीस" (45) comes back as "पैंतीस" (35), "चौरासी" (84) as "चौहत्तर" (74).
// It can also hand back its other guesses. We ask for them, and keep the one that fits what we
// already know: a child on the roster, and numbers close to that child's last weight and height.
import type { Child } from '../data/roster';
import type { Field } from '../types';
import { parseUtterance } from './parse';
import { matchChild } from './match';
import { checkValue } from './growth';

export interface ChooseCtx { roster: Child[]; child?: Child; hint?: Field }

const FIELDS: Field[] = ['weight', 'height'];

export function scoreGuess(text: string, ctx: ChooseCtx): number {
  const p = parseUtterance(text, ctx.hint);
  let child = ctx.child;
  let score = 0;
  if (!child) {
    const m = matchChild(text, ctx.roster, { months: p.ageYearsOnly === undefined ? p.ageMonths : undefined, yearsOnly: p.ageYearsOnly });
    child = m.child;
    if (m.child) score += 3;
    else if (m.candidates.length > 1) score += 1;
  }
  for (const f of FIELDS) {
    const v = p[f];
    if (v === undefined) continue;
    score += 1;
    // A number that fits this child's last visit is far more likely to be what she said.
    if (child && checkValue(child, f, v).ok) score += 3;
  }
  if (p.yes || p.neg || p.next || p.done || p.cancel) score += 1;
  return score;
}

/** Picks the guess that makes most sense. The recogniser's own first guess wins any tie. */
export function chooseBest(guesses: string[], ctx: ChooseCtx): string {
  let best = guesses[0] ?? '';
  // A plain "haan", "nahi" or "agla" is never second-guessed.
  const top = parseUtterance(best, ctx.hint);
  if (top.weight === undefined && top.height === undefined && (top.yes || top.neg || top.next || top.done || top.cancel)) return best;
  let bestScore = -1;
  for (const g of guesses) {
    if (!g || !g.trim()) continue;
    const s = scoreGuess(g, ctx);
    if (s > bestScore) { best = g; bestScore = s; }
  }
  return best;
}
