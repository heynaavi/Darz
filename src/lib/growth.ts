// Growth zone from the WHO 2006 standards, and sanity checks against last month's record.
import { WFL, WFH, type Lms } from '../data/who';
import type { Child } from '../data/roster';

export type Zone = 'red' | 'yellow' | 'green';

export interface Assessment {
  zone: Zone;
  z: number;
  /** Weight at -3 SD and -2 SD for this child's length: the red and yellow lines. */
  sd3: number;
  sd2: number;
  median: number;
}

function lmsAt(table: Lms[], cm: number): { l: number; m: number; s: number } | null {
  const lo = table[0][0];
  const hi = table[table.length - 1][0];
  if (cm < lo || cm > hi) return null;
  const pos = (cm - lo) / 0.5;
  const i = Math.min(Math.floor(pos), table.length - 2);
  const f = pos - i;
  const a = table[i];
  const b = table[i + 1];
  return { l: a[1] + (b[1] - a[1]) * f, m: a[2] + (b[2] - a[2]) * f, s: a[3] + (b[3] - a[3]) * f };
}

const weightAt = (x: { l: number; m: number; s: number }, z: number) => x.m * Math.pow(1 + x.l * x.s * z, 1 / x.l);

/** Under 24 months WHO measures lying length; from 24 months, standing height. */
/** Lying length under two years; when the age is not known, WHO's field rule: lying under 87 cm. */
export const lyingDown = (ageMonths: number | undefined, cm: number) => (ageMonths === undefined ? cm < 87 : ageMonths < 24);

export function assess(sex: 'F' | 'M', ageMonths: number | undefined, kg: number, cm: number): Assessment | null {
  const table = (lyingDown(ageMonths, cm) ? WFL : WFH)[sex];
  const x = lmsAt(table, cm);
  if (!x) return null;
  const z = (Math.pow(kg / x.m, x.l) - 1) / (x.l * x.s);
  const sd3 = weightAt(x, -3);
  const sd2 = weightAt(x, -2);
  const zone: Zone = kg < sd3 ? 'red' : kg < sd2 ? 'yellow' : 'green';
  return { zone, z, sd3, sd2, median: x.m };
}

export type Check = { ok: true } | { ok: false; reason: 'range' | 'jump'; last?: number };

/**
 * Whether a number could be this child's at all, as opposed to unusual. A misheard number ("160 kilo",
 * "1 cm", "909") is never shown or offered for keeping: it is dropped, read again, and asked for again.
 * Unusual but possible numbers still go to the last-month check.
 */
export function possible(child: Child | undefined, field: 'weight' | 'height', v: number): boolean {
  if (field === 'weight') {
    if (!(v >= 1.5 && v <= 30)) return false;
    const w = child?.last.weight;
    return w === undefined || (v >= w * 0.6 && v <= w * 1.6);
  }
  if (!(v >= 40 && v <= 130)) return false;
  const h = child?.last.height;
  return h === undefined || (v >= h - 15 && v <= h + 20);
}

export function checkValue(child: Child, field: 'weight' | 'height', v: number): Check {
  if (field === 'weight') {
    if (v < 2 || v > 25) return { ok: false, reason: 'range', last: child.last.weight };
    const w = child.last.weight;
    if (w === undefined) return { ok: true };
    const d = Math.abs(v - w);
    if (d > 1 || d / w > 0.1) return { ok: false, reason: 'jump', last: child.last.weight };
    return { ok: true };
  }
  if (v < 45 || v > 120) return { ok: false, reason: 'range', last: child.last.height };
  const h = child.last.height;
  if (h === undefined) return { ok: true };
  if (v < h - 1 || v > h + 4) return { ok: false, reason: 'jump', last: child.last.height };
  return { ok: true };
}
