// The lines Darz speaks, kept in one place so the app and the phone line say the same words.
import { childById, type Child } from '../data/roster';
import { HI_NUM, sayAge, sayHeight, sayWeight } from './numbers';
import { ZONES } from './zones';
import type { Draft, Field } from '../types';
import type { Rec } from './store';

export const ASK: Record<'name' | Field, [string, string]> = {
  name: ['बच्चे का नाम बोलिए।', 'यह नाम सूची में नहीं मिला। बच्चे का नाम दोबारा बोलिए।'],
  weight: ['वज़न बोलिए।', 'साफ़ नहीं सुना। सिर्फ़ वज़न दोबारा बोलिए।'],
  height: ['लंबाई बोलिए।', 'साफ़ नहीं सुना। सिर्फ़ लंबाई दोबारा बोलिए।'],
};

const word = (f: Field) => (f === 'weight' ? 'वज़न' : 'लंबाई');
const sayValue = (f: Field, v: number) => (f === 'weight' ? sayWeight(v) : sayHeight(v));
export const firstName = (c: Child) => c.nameHi.split(' ')[0];

/** "दो साल वाली" — how she tells two children apart. */
export function ageTag(months: number, sex: 'F' | 'M') {
  const y = Math.floor(months / 12);
  const n = y ? y : months;
  return `${HI_NUM[n]} ${y ? 'साल' : 'महीने'} ${sex === 'F' ? 'वाली' : 'वाला'}`;
}

export function whichLine(d: Draft): string {
  const kids = (d.candidates || []).map(childById);
  const first = firstName(kids[0]);
  return `इस नाम के ${HI_NUM[kids.length]} बच्चे हैं। ${kids[0].sex === 'F' ? 'कौन सी' : 'कौन सा'} ${first}? `
    + kids.map((k) => ageTag(k.ageMonths, k.sex)).join(', या ') + '?';
}

export function checkLine(d: Draft, f: Field): string {
  const child = childById(d.childId!);
  return `पिछले महीने ${word(f)} ${sayValue(f, child.last[f])} था। आज ${sayValue(f, d[f]!)} सुन रही हूँ। सही ${word(f)} बोलिए।`;
}

/** The read-back. Nothing is saved before she says "haan" to this. */
export function readBack(d: Draft, alreadyToday = false): string {
  const child = childById(d.childId!);
  const parts = [
    `${child.nameHi}, ${sayAge(child.ageMonths)}।`,
    `वज़न: ${sayWeight(d.weight!)}।`,
    `लंबाई: ${sayHeight(d.height!)}।`,
  ];
  if (d.notes.length) parts.push(d.notes.map((n) => n.replace(' · ', ', ').replace('ORS', 'ओ आर एस')).join('। ') + '।');
  if (alreadyToday) parts.push('आज का रिकॉर्ड पहले से है, हाँ कहने पर बदल जाएगा।');
  parts.push('ठीक है?');
  return parts.join(' ');
}

/** Weight not gained since last month is the warning sign workers are trained to catch, even in the green zone. */
export function gainLine(child: Child, kg: number): string {
  const g = Math.round((kg - child.last.weight) * 1000);
  if (g > 0) return '';
  if (g === 0) return 'पिछले महीने से वज़न नहीं बढ़ा।';
  return `पिछले महीने से ${sayWeight(-g / 1000).replace(/^शून्य किलो /, '')} कम हुआ।`;
}

export function resultLine(rec: Rec): string {
  const child = childById(rec.childId);
  const z = ZONES[rec.zone];
  const lines = [z.say(firstName(child))];
  const g = gainLine(child, rec.weight);
  if (g) lines.push(g);
  return lines.join(' ');
}

export function summaryLine(recs: Rec[]): string {
  const n = (z: string) => recs.filter((r) => r.zone === z).length;
  const parts = [
    n('green') && `${HI_NUM[n('green')]} ठीक`,
    n('yellow') && `${HI_NUM[n('yellow')]} का वज़न कम`,
    n('red') && `${HI_NUM[n('red')]} गंभीर`,
  ].filter(Boolean);
  return `आज ${HI_NUM[recs.length] ?? recs.length} ${recs.length === 1 ? 'बच्चा तौला गया' : 'बच्चे तौले गए'}। ${parts.join(', ')}।`;
}
