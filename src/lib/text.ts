// Turning messy speech text into tokens the parser can reason about.
// Works on Devanagari (what the browser hears) and Roman Hindi (what people type).
import { HI_NUM, ROMAN_NUM, DEV_NUM_ALIASES, ROMAN_NUM_ALIASES, MR_NUM, MR_HUNDREDS, MR_ROMAN } from './numbers';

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
  | 'KILO' | 'GRAM' | 'CM' | 'FEET' | 'INCH' | 'YEAR' | 'MONTH' | 'DAY'
  | 'WT' | 'HT' | 'POINT' | 'HUNDRED' | 'THOUSAND'
  | 'REPEAT' | 'WAIT'
  | 'HALF_PLUS' | 'QUARTER_PLUS' | 'QUARTER_MINUS' | 'ONE_HALF' | 'TWO_HALF'
  | 'NEG' | 'YES' | 'CANCEL' | 'NEXT' | 'DONE' | 'TOMORROW'
  | 'ILL_DAST' | 'ILL_BUKHAR' | 'ILL_KHANSI' | 'ILL_ULTI' | 'ILL_SARDI' | 'ORS';

const WORDS: Record<Tag, { hi: string[]; en: string[] }> = {
  KILO: { hi: ['किलो', 'किलोग्राम', 'केजी'], en: ['kilo', 'kg', 'kilogram', 'kilos', 'kgs'] },
  GRAM: { hi: ['ग्राम', 'ग्रॅम'], en: ['gram', 'grams', 'gm', 'gms'] },
  CM: { hi: ['सेमी', 'सेंटीमीटर', 'सेंटी', 'सेन्टीमीटर', 'सेंमी'], en: ['cm', 'cms', 'centimeter', 'centimetre', 'centimeters', 'senti', 'centimetres'] },
  FEET: { hi: ['फुट', 'फ़ुट', 'फीट', 'फ़ीट'], en: ['feet', 'foot', 'ft', 'fut', 'phut'] },
  INCH: { hi: ['इंच', 'इन्च'], en: ['inch', 'inches', 'inchi'] },
  YEAR: { hi: ['साल', 'वर्ष', 'बरस', 'वर्षं', 'वर्षे', 'वर्षांची', 'वर्षांचा', 'वर्षाची', 'वर्षाचा'], en: ['saal', 'year', 'years', 'varsh', 'varsha'] },
  MONTH: { hi: ['महीना', 'महीने', 'माह', 'महिना', 'महिने'], en: ['mahina', 'mahine', 'month', 'months'] },
  DAY: { hi: ['दिन', 'दिनों', 'दिवस', 'दिवसांपासून'], en: ['din', 'day', 'days', 'divas'] },
  WT: { hi: ['वजन', 'वेट', 'भार'], en: ['vajan', 'vazan', 'wajan', 'weight', 'vajn'] },
  HT: { hi: ['लंबाई', 'लम्बाई', 'हाइट', 'ऊंचाई', 'उंचाई', 'लंबाइ', 'उंची'], en: ['lambai', 'height', 'lambayi', 'unchai', 'uchai', 'hight', 'unchi', 'uchi', 'oonchi'] },
  POINT: { hi: ['पॉइंट', 'पाइंट', 'प्वाइंट', 'पॉइन्ट', 'दशमलव', 'पोइंट', 'पूर्णांक'], en: ['point', 'dashamlav', 'decimal', 'dot', 'purnank'] },
  HUNDRED: { hi: ['सौ'], en: ['sau', 'sao', 'hundred'] },
  THOUSAND: { hi: ['हज़ार', 'हजार'], en: ['hazaar', 'hazar', 'hajar', 'thousand'] },
  REPEAT: { hi: ['दोबारा', 'दुबारा', 'फिर', 'रिपीट', 'पुन्हा', 'परत'], en: ['dobara', 'dubara', 'phir', 'fir', 'repeat', 'again', 'punha', 'parat'] },
  WAIT: { hi: ['रुको', 'रुकिए', 'रुकिये', 'ठहरो', 'मिनट', 'रुक', 'थांबा', 'थांब'], en: ['ruko', 'rukiye', 'ruk', 'wait', 'minute', 'thehro', 'thamba', 'thamb'] },
  HALF_PLUS: { hi: ['साढ़े', 'साढे', 'साडे'], en: ['saade', 'sadhe', 'sade', 'saadhe'] },
  QUARTER_PLUS: { hi: ['सवा', 'सव्वा'], en: ['sawa', 'sava'] },
  QUARTER_MINUS: { hi: ['पौने', 'पावणे'], en: ['paune', 'pone', 'pauney', 'pavne', 'paavne'] },
  ONE_HALF: { hi: ['डेढ़', 'डेढ', 'दीड'], en: ['dedh', 'derh', 'ded', 'deed'] },
  TWO_HALF: { hi: ['ढाई', 'अढ़ाई', 'अडीच'], en: ['dhai', 'adhai', 'dhaai', 'adich', 'adeech'] },
  NEG: { hi: ['नहीं', 'नही', 'ना', 'गलत', 'मतलब', 'नाही', 'मत', 'नको', 'चूक', 'चुकलं', 'चुकीचं', 'कोनी', 'कोन्या'], en: ['nahi', 'nahin', 'nai', 'galat', 'no', 'matlab', 'sorry', 'nope', 'mat', 'wrong', 'nako', 'chuk', 'chukla', 'koni', 'kona', 'naa', 'nahin ji'] },
  YES: { hi: ['हाँ', 'हां', 'हा', 'जी', 'ठीक', 'सही', 'हाँजी', 'बिल्कुल', 'सेव', 'दर्ज', 'लिख', 'लिखो', 'होय', 'बरोबर', 'हौ', 'हव', 'अच्छा', 'हांजी'], en: ['haan', 'han', 'ha', 'ji', 'theek', 'thik', 'sahi', 'yes', 'ok', 'okay', 'correct', 'bilkul', 'save', 'darj', 'likh', 'likho', 'yeah', 'yep', 'right', 'hoy', 'barobar', 'barabar', 'haanji', 'hau', 'hav', 'haao', 'achha', 'accha', 'thik hai', 'hanji'] },
  CANCEL: { hi: ['रद्द', 'कैंसिल', 'हटाओ', 'छोड़ो', 'छोड़िए', 'छोड़', 'रहने'], en: ['radd', 'cancel', 'hatao', 'chhodo', 'chhodiye', 'chhod', 'rehne', 'rahne'] },
  NEXT: { hi: ['अगला', 'अगली', 'नेक्स्ट', 'पुढचं', 'पुढचा', 'पुढची', 'पुढे'], en: ['agla', 'agli', 'next', 'pudhcha', 'pudhche', 'pudhe'] },
  DONE: { hi: ['बस', 'खत्म', 'समाप्त', 'झालं', 'संपलं'], en: ['bas', 'khatam', 'done', 'finish', 'zala', 'zhala', 'jhala', 'sampla'] },
  TOMORROW: { hi: ['कल', 'उद्या'], en: ['kal', 'tomorrow', 'udya'] },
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
// Marathi: the number words, and the hundreds, which are single words there ("दोनशे" = 200).
// A Hindi word already in the table keeps its meaning.
MR_NUM.forEach((w, i) => { if (!HI_NUMS.has(dk(w))) HI_NUMS.set(dk(w), i); });
MR_HUNDREDS.forEach((w, i) => { if (w) HI_NUMS.set(dk(w), i * 100); });
HI_NUMS.set(dk('एकशे'), 100);
for (const [w, n] of Object.entries(MR_ROMAN)) if (!EN_NUMS.has(rk(w))) EN_NUMS.set(rk(w), n);

// English number words: code-mixed speech ("eight point three kilo") is everyday Hindi too.
const EN_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const ENGLISH = new Map<string, number>();
EN_WORDS.forEach((w, i) => ENGLISH.set(rk(w), i));
EN_TENS.forEach((w, i) => { if (w) ENGLISH.set(rk(w), i * 10); });
ENGLISH.set(rk('fourty'), 40);

// "kar do", "likh do", "chhod do": after a verb, "do" means "do it", not the number two.
const GIVE_VERBS_EN = new Set(['kar', 'likh', 'chhod', 'bata', 'rehne', 'rahne', 'hata', 'bhej', 'jaane', 'rakh', 'suna', 'dikha', 'daal', 'badal', 'de', 'bol', 'karke', 'ruk', 'hone', 'jane'].map(rk));
const GIVE_VERBS_HI = new Set(['कर', 'लिख', 'छोड़', 'बता', 'रहने', 'हटा', 'भेज', 'जाने', 'रख', 'सुना', 'दिखा', 'डाल', 'बदल', 'दे', 'बोल', 'करके', 'रुक', 'होने'].map(dk));
const COUNTS_AFTER_DO: Tag[] = ['KILO', 'GRAM', 'CM', 'FEET', 'INCH', 'YEAR', 'MONTH', 'DAY', 'HUNDRED', 'THOUSAND', 'POINT'];
const isRoman = (p: string) => /^[A-Za-z]+$/.test(p);
const tagOf = (p?: string): Tag | undefined => (p === undefined || /^\d/.test(p) ? undefined : isRoman(p) ? EN_TAGS.get(rk(p)) : HI_TAGS.get(dk(p)));
const DO_HI = dk('दो');

export type Tok =
  | { k: 'num'; v: number; digits: boolean; en?: boolean; hundreds?: boolean }
  | { k: 'tag'; t: Tag }
  | { k: 'w'; key: string; roman: boolean; raw: string };

const DEV_DIGITS = '०१२३४५६७८९';

export function tokenize(text: string): Tok[] {
  const t = text.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d)));
  const parts = t.match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) || [];
  const out: Tok[] = [];
  for (let pi = 0; pi < parts.length; pi++) {
    const p = parts[pi];
    if (/^\d/.test(p)) {
      out.push({ k: 'num', v: parseFloat(p), digits: true });
      continue;
    }
    const roman = /^[A-Za-z]+$/.test(p);
    const key = roman ? rk(p) : dk(p);
    const num = roman ? EN_NUMS.get(key) : HI_NUMS.get(key);
    const tag = roman ? EN_TAGS.get(key) : HI_TAGS.get(key);
    const eng = roman && num === undefined ? ENGLISH.get(key) : undefined;
    // "save kar do" is a yes, not two kilos. It stays a number when a unit follows ("de do din se").
    if ((roman ? key === 'do' : key === DO_HI) && pi > 0 && !/^\d/.test(parts[pi - 1])) {
      const before = parts[pi - 1];
      const verb = isRoman(before) ? GIVE_VERBS_EN.has(rk(before)) : GIVE_VERBS_HI.has(dk(before));
      const unitNext = COUNTS_AFTER_DO.includes(tagOf(parts[pi + 1]) as Tag);
      if (verb && !unitNext) { out.push({ k: 'w', key, roman, raw: p }); continue; }
    }
    // "do" is the number two far more often than anything else here, so numbers win over tags.
    if (num !== undefined) {
      // "तीनशे पन्नास" is one number, 350.
      const prev = out[out.length - 1];
      if (prev && prev.k === 'num' && prev.hundreds && num < 100) { prev.v += num; prev.hundreds = false; }
      else out.push({ k: 'num', v: num, digits: false, ...(num >= 100 ? { hundreds: true } : {}) });
    }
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
