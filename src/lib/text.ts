// Turning messy speech text into tokens the parser can reason about.
// Works on Devanagari (what the browser hears) and Roman Hindi (what people type).
import { HI_NUM, ROMAN_NUM, DEV_NUM_ALIASES, ROMAN_NUM_ALIASES } from './numbers';

/** Devanagari key: drop nukta and joiners, fold nasal marks, so spelling variants compare equal. */
export function dk(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[़‌‍]/g, '')
    .replace(/ँ/g, 'ं')
    .replace(/[नमङञण]्(?=[क-ह])/g, 'ं')
    .replace(/ॉ/g, 'ा');
}

/** Roman key: fold the usual spelling variation (aa/a, ee/i, chh/ch, doubled letters). */
export function rk(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/a{2,}/g, 'a')
    .replace(/e{2,}/g, 'i')
    .replace(/o{2,}/g, 'u')
    .replace(/chh/g, 'ch')
    .replace(/w/g, 'v')
    .replace(/([bcdfgjklmnpqrstvz])\1+/g, '$1')
    .replace(/y$/, 'i')
    .replace(/ah$/, 'a');
}

export type Tag =
  | 'KILO' | 'GRAM' | 'CM' | 'YEAR' | 'MONTH' | 'DAY'
  | 'WT' | 'HT' | 'POINT' | 'HUNDRED' | 'THOUSAND'
  | 'REPEAT' | 'WAIT'
  | 'HALF_PLUS' | 'QUARTER_PLUS' | 'QUARTER_MINUS' | 'ONE_HALF' | 'TWO_HALF'
  | 'NEG' | 'YES' | 'CANCEL' | 'NEXT' | 'DONE' | 'TOMORROW'
  | 'ILL_DAST' | 'ILL_BUKHAR' | 'ILL_KHANSI' | 'ILL_ULTI' | 'ILL_SARDI' | 'ORS';

const WORDS: Record<Tag, { hi: string[]; en: string[] }> = {
  KILO: { hi: ['किलो', 'किलोग्राम', 'केजी'], en: ['kilo', 'kg', 'kilogram', 'kilos', 'kgs'] },
  GRAM: { hi: ['ग्राम'], en: ['gram', 'grams', 'gm', 'gms'] },
  CM: { hi: ['सेमी', 'सेंटीमीटर', 'सेंटी', 'सेन्टीमीटर'], en: ['cm', 'cms', 'centimeter', 'centimetre', 'centimeters', 'senti'] },
  YEAR: { hi: ['साल', 'वर्ष', 'बरस'], en: ['saal', 'year', 'years', 'varsh'] },
  MONTH: { hi: ['महीना', 'महीने', 'माह', 'महिना', 'महिने'], en: ['mahina', 'mahine', 'month', 'months'] },
  DAY: { hi: ['दिन', 'दिनों'], en: ['din', 'day', 'days'] },
  WT: { hi: ['वजन', 'वेट', 'भार'], en: ['vajan', 'vazan', 'wajan', 'weight', 'vajn'] },
  HT: { hi: ['लंबाई', 'लम्बाई', 'हाइट', 'ऊंचाई', 'उंचाई', 'लंबाइ'], en: ['lambai', 'height', 'lambayi', 'unchai', 'uchai', 'hight'] },
  POINT: { hi: ['पॉइंट', 'पाइंट', 'प्वाइंट', 'पॉइन्ट', 'दशमलव', 'पोइंट'], en: ['point', 'dashamlav', 'decimal', 'dot'] },
  HUNDRED: { hi: ['सौ'], en: ['sau', 'sao', 'hundred'] },
  THOUSAND: { hi: ['हज़ार', 'हजार'], en: ['hazaar', 'hazar', 'hajar', 'thousand'] },
  REPEAT: { hi: ['दोबारा', 'दुबारा', 'फिर', 'रिपीट'], en: ['dobara', 'dubara', 'phir', 'fir', 'repeat', 'again'] },
  WAIT: { hi: ['रुको', 'रुकिए', 'रुकिये', 'ठहरो', 'मिनट', 'रुक'], en: ['ruko', 'rukiye', 'ruk', 'wait', 'minute', 'thehro'] },
  HALF_PLUS: { hi: ['साढ़े', 'साढे'], en: ['saade', 'sadhe', 'sade', 'saadhe'] },
  QUARTER_PLUS: { hi: ['सवा'], en: ['sawa', 'sava'] },
  QUARTER_MINUS: { hi: ['पौने'], en: ['paune', 'pone', 'pauney'] },
  ONE_HALF: { hi: ['डेढ़', 'डेढ'], en: ['dedh', 'derh', 'ded'] },
  TWO_HALF: { hi: ['ढाई', 'अढ़ाई'], en: ['dhai', 'adhai', 'dhaai'] },
  NEG: { hi: ['नहीं', 'नही', 'ना', 'गलत', 'मतलब', 'नाही'], en: ['nahi', 'nahin', 'nai', 'galat', 'no', 'matlab', 'sorry', 'nope'] },
  YES: { hi: ['हाँ', 'हां', 'हा', 'जी', 'ठीक', 'सही', 'हाँजी'], en: ['haan', 'han', 'ha', 'ji', 'theek', 'thik', 'sahi', 'yes', 'ok', 'okay', 'correct'] },
  CANCEL: { hi: ['रद्द', 'कैंसिल', 'हटाओ'], en: ['radd', 'cancel', 'hatao'] },
  NEXT: { hi: ['अगला', 'अगली', 'नेक्स्ट'], en: ['agla', 'agli', 'next'] },
  DONE: { hi: ['बस', 'खत्म', 'समाप्त'], en: ['bas', 'khatam', 'done', 'finish'] },
  TOMORROW: { hi: ['कल'], en: ['kal', 'tomorrow'] },
  ILL_DAST: { hi: ['दस्त', 'पेचिश', 'जुलाब'], en: ['dast', 'diarrhea', 'diarrhoea', 'loose', 'julab'] },
  ILL_BUKHAR: { hi: ['बुखार', 'ताप'], en: ['bukhar', 'bukhaar', 'fever', 'taap'] },
  ILL_KHANSI: { hi: ['खांसी', 'खाँसी', 'खोकला'], en: ['khansi', 'khasi', 'cough', 'khaansi'] },
  ILL_ULTI: { hi: ['उल्टी', 'उलटी'], en: ['ulti', 'vomiting', 'vomit'] },
  ILL_SARDI: { hi: ['सर्दी', 'जुकाम'], en: ['sardi', 'jukam', 'cold'] },
  ORS: { hi: ['ओआरएस', 'ओरएस'], en: ['ors'] },
};

const HI_TAGS = new Map<string, Tag>();
const EN_TAGS = new Map<string, Tag>();
for (const tag of Object.keys(WORDS) as Tag[]) {
  for (const w of WORDS[tag].hi) HI_TAGS.set(dk(w), tag);
  for (const w of WORDS[tag].en) EN_TAGS.set(rk(w), tag);
}

const HI_NUMS = new Map<string, number>();
const EN_NUMS = new Map<string, number>();
HI_NUM.forEach((w, i) => HI_NUMS.set(dk(w), i));
ROMAN_NUM.forEach((w, i) => EN_NUMS.set(rk(w), i));
for (const [w, n] of Object.entries(DEV_NUM_ALIASES)) HI_NUMS.set(dk(w), n);
for (const [w, n] of Object.entries(ROMAN_NUM_ALIASES)) EN_NUMS.set(rk(w), n);

// English number words: code-mixed speech ("eight point three kilo") is everyday Hindi too.
const EN_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const ENGLISH = new Map<string, number>();
EN_WORDS.forEach((w, i) => ENGLISH.set(rk(w), i));
EN_TENS.forEach((w, i) => { if (w) ENGLISH.set(rk(w), i * 10); });
ENGLISH.set(rk('fourty'), 40);

export type Tok =
  | { k: 'num'; v: number; digits: boolean; en?: boolean }
  | { k: 'tag'; t: Tag }
  | { k: 'w'; key: string; roman: boolean; raw: string };

const DEV_DIGITS = '०१२३४५६७८९';

export function tokenize(text: string): Tok[] {
  const t = text.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d)));
  const parts = t.match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) || [];
  const out: Tok[] = [];
  for (const p of parts) {
    if (/^\d/.test(p)) {
      out.push({ k: 'num', v: parseFloat(p), digits: true });
      continue;
    }
    const roman = /^[A-Za-z]+$/.test(p);
    const key = roman ? rk(p) : dk(p);
    const num = roman ? EN_NUMS.get(key) : HI_NUMS.get(key);
    const tag = roman ? EN_TAGS.get(key) : HI_TAGS.get(key);
    const eng = roman && num === undefined ? ENGLISH.get(key) : undefined;
    // "do" is the number two far more often than anything else here, so numbers win over tags.
    if (num !== undefined) out.push({ k: 'num', v: num, digits: false });
    else if (eng !== undefined) {
      // "eighty four" is one number in English.
      const prev = out[out.length - 1];
      if (prev && prev.k === 'num' && prev.en && prev.v >= 20 && prev.v % 10 === 0 && eng < 10) prev.v += eng;
      else out.push({ k: 'num', v: eng, digits: false, en: true });
    }
    else if (tag) out.push({ k: 'tag', t: tag });
    else out.push({ k: 'w', key, roman, raw: p });
  }
  return out;
}

/** Edit distance, small strings only. */
export function lev(a: string, b: string): number {
  const A = Array.from(a);
  const B = Array.from(b);
  let prev = B.map((_, j) => j + 1);
  prev.unshift(0);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[B.length];
}
