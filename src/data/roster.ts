// A sample centre. In the real product this list comes from the government app's own beneficiary list.
//
// The children are made up, but their numbers are not arbitrary. Every "last visit" weight and height
// was checked against the WHO 2006 standards for that child's age and sex (height-for-age,
// weight-for-age, weight-for-height), and the group is shaped like a real centre in NFHS-5 (2019-21):
// about a third of under-fives short for their age, about a fifth thin for their height.
// Every child is between six months and three years old: that is the group the worker we met weighs
// each month at her centre.
// Here: 4 of 12 are stunted (Aman, Khushi, Rahul, Neha), 2 of 12 are moderately wasted at their last
// visit (Pinky Devi, Sonu), and nobody is taller or heavier than the WHO median.
export interface Child {
  id: string;
  nameHi: string;
  nameEn: string;
  /** Other ways the first name is heard or typed. */
  alias?: string[];
  sex: 'F' | 'M';
  /** Unknown for a child she added by name only. */
  ageMonths?: number;
  /** Last month's numbers. A child she added herself may come with neither, or only one. */
  last: { weight?: number; height?: number };
  /** Added by the worker on her phone, not from the centre's list. */
  added?: boolean;
}

export const ROSTER: Child[] = [
  { id: 'c01', nameHi: 'पिंकी देवी', nameEn: 'Pinky Devi', alias: ['पिंकि', 'pinki'], sex: 'F', ageMonths: 27, last: { weight: 8.9, height: 84.0 } },
  { id: 'c02', nameHi: 'पिंकी कुमारी', nameEn: 'Pinki Kumari', alias: ['पिंकि', 'pinky'], sex: 'F', ageMonths: 14, last: { weight: 8.1, height: 74.0 } },
  { id: 'c03', nameHi: 'रवि कुमार', nameEn: 'Ravi Kumar', alias: ['रवी', 'रबि', 'rabi'], sex: 'M', ageMonths: 36, last: { weight: 12.6, height: 93.0 } },
  { id: 'c04', nameHi: 'गुड़िया', nameEn: 'Gudiya', alias: ['गुडिया', 'guriya', 'gudia'], sex: 'F', ageMonths: 34, last: { weight: 12.2, height: 92.5 } },
  { id: 'c05', nameHi: 'अमन यादव', nameEn: 'Aman Yadav', sex: 'M', ageMonths: 22, last: { weight: 9.4, height: 80.0 } },
  { id: 'c06', nameHi: 'सीमा कुमारी', nameEn: 'Seema Kumari', alias: ['सिमा', 'sima'], sex: 'F', ageMonths: 30, last: { weight: 10.2, height: 87.5 } },
  { id: 'c07', nameHi: 'सोनू', nameEn: 'Sonu', alias: ['सोनु'], sex: 'M', ageMonths: 18, last: { weight: 8.7, height: 79.5 } },
  { id: 'c08', nameHi: 'आरती', nameEn: 'Aarti', alias: ['आरति', 'arti'], sex: 'F', ageMonths: 9, last: { weight: 7.6, height: 69.0 } },
  { id: 'c09', nameHi: 'राहुल पासवान', nameEn: 'Rahul Paswan', sex: 'M', ageMonths: 31, last: { weight: 11.0, height: 85.5 } },
  { id: 'c10', nameHi: 'खुशी', nameEn: 'Khushi', alias: ['खुशि', 'khusi', 'kushi'], sex: 'F', ageMonths: 33, last: { weight: 10.5, height: 85.5 } },
  { id: 'c11', nameHi: 'अंकित', nameEn: 'Ankit', sex: 'M', ageMonths: 12, last: { weight: 8.9, height: 74.5 } },
  { id: 'c12', nameHi: 'नेहा', nameEn: 'Neha', sex: 'F', ageMonths: 20, last: { weight: 9.0, height: 76.5 } },
];

export const WORKER = { nameHi: 'सुनीता देवी', callHi: 'सुनीता दीदी', callEn: 'Sunita', centreHi: 'रामपुर 2', centreEn: 'Rampur 2' };

export const childById = (id: string) => ROSTER.find((c) => c.id === id)!;

/** The centre's list plus the children she added on this phone. Changed in place, so every screen sees them. */
export function setAdded(list: Child[]) {
  for (let i = ROSTER.length - 1; i >= 0; i--) if (ROSTER[i].added) ROSTER.splice(i, 1);
  ROSTER.push(...list.map((c) => ({ ...c, added: true })));
}

/** A child as the server accepts it from the phone: only known fields, cut to size. Null if unusable. */
export function cleanChild(x: unknown): Child | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : undefined);
  const id = str(o.id, 40), nameHi = str(o.nameHi, 60), nameEn = str(o.nameEn, 60);
  if (!id || !(nameHi || nameEn) || (o.sex !== 'F' && o.sex !== 'M')) return null;
  const last = (o.last && typeof o.last === 'object' ? o.last : {}) as Record<string, unknown>;
  return {
    id, nameHi: nameHi || nameEn, nameEn: nameEn || nameHi, sex: o.sex, added: true,
    ageMonths: num(o.ageMonths, 0, 72),
    last: { weight: num(last.weight, 1.5, 30), height: num(last.height, 40, 130) },
  };
}
