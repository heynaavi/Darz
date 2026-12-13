// The lines Darz speaks, kept in one place so the app and the phone line say the same words.
// Every function takes the language last; left out, it is Hindi. The words themselves are in lang.ts.
import { childById, type Child } from '../data/roster';
import type { Draft, Field } from '../types';
import type { Rec } from './store';
import { T, ageTagIn, firstIn, nameIn, noteIn, sayAgeIn, sayHeightIn, sayWeightIn, type Lang } from './lang';

export const ASK = T.hi.ask;
export const askLine = (purpose: 'name' | Field, again: boolean, l: Lang = 'hi') => T[l].ask[purpose][again ? 1 : 0];
/** The ask for a number, or, when the last number heard could not be this child's, why it is asked again. */
export const askFor = (purpose: 'name' | Field, again: boolean, l: Lang, d?: Draft) => {
  const x = d?.dropped;
  if (x && purpose !== 'name' && x.field === purpose) return T[l].dropped(x.field, x.field === 'weight' ? sayWeightIn(l, x.value) : sayHeightIn(l, x.value));
  return askLine(purpose, again, l);
};

const sayValue = (l: Lang, f: Field, v: number) => (f === 'weight' ? sayWeightIn(l, v) : sayHeightIn(l, v));
export const firstName = (c: Child, l: Lang = 'hi') => firstIn(l, c);

/** "दो साल वाली": how she tells two children apart. */
export const ageTag = (months: number, sex: 'F' | 'M', l: Lang = 'hi') => ageTagIn(l, months, sex);

export function whichLine(d: Draft, l: Lang = 'hi'): string {
  const kids = (d.candidates || []).map(childById);
  const first = firstIn(l, kids[0]);
  // Two different names in one breath ("Ravi Sonu nau kilo"): ask by name, not by age.
  // Sameness is judged on the name as written in Hindi: the English spellings (Pinky, Pinki) can differ.
  if (kids.some((k) => firstIn('hi', k) !== firstIn('hi', kids[0]))) return T[l].whichOther(kids.map((k) => nameIn(l, k)));
  return T[l].whichSame(kids.length, first, kids[0].sex, kids.map((k) => ageTagIn(l, k.ageMonths, k.sex)));
}

export function checkLine(d: Draft, f: Field, l: Lang = 'hi'): string {
  const child = childById(d.childId!);
  const last = child.last[f];
  return last === undefined ? T[l].checkNew(f, sayValue(l, f, d[f]!)) : T[l].check(f, sayValue(l, f, last), sayValue(l, f, d[f]!));
}

/** The read-back. Nothing is saved before she says yes to this. */
export function readBack(d: Draft, alreadyToday = false, l: Lang = 'hi'): string {
  const child = childById(d.childId!);
  return T[l].readBack(nameIn(l, child), sayAgeIn(l, child.ageMonths), sayWeightIn(l, d.weight!), sayHeightIn(l, d.height!),
    d.notes.map((n) => noteIn(l, n)), alreadyToday);
}

/** Weight not gained since last month is the warning sign workers are trained to catch, even in the green zone. */
export function gainLine(child: Child, kg: number, l: Lang = 'hi'): string {
  if (child.last.weight === undefined) return '';
  const g = Math.round((kg - child.last.weight) * 1000);
  if (g > 0) return '';
  if (g === 0) return T[l].gainNone;
  return T[l].gainLost(sayWeightIn(l, -g / 1000).replace(/^(शून्य किलो|0 kilos) /, ''));
}

export function resultLine(rec: Rec, l: Lang = 'hi'): string {
  const child = childById(rec.childId);
  const lines = [T[l].zone(rec.zone, firstIn(l, child))];
  const g = gainLine(child, rec.weight, l);
  if (g) lines.push(g);
  return lines.join(' ');
}

export function summaryLine(recs: Rec[], l: Lang = 'hi'): string {
  const n = (z: string) => recs.filter((r) => r.zone === z).length;
  return T[l].summary(recs.length, n('green'), n('yellow'), n('red'));
}

/** The read-back cut into the lines the Confirm screen lights up one by one. */
export function readBackParts(d: Draft, l: Lang = 'hi') {
  const child = childById(d.childId!);
  const stop = l === 'hi' ? '।' : '.';
  const [name, weight, height, ask] = T[l].readBack(nameIn(l, child), sayAgeIn(l, child.ageMonths), sayWeightIn(l, d.weight!), sayHeightIn(l, d.height!), [], false).split(/(?<=[।.?]) /);
  return { name, weight, height, ask, notes: d.notes.length ? d.notes.map((n) => noteIn(l, n)).join(`${stop} `) + stop : '' };
}
