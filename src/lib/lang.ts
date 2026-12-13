// The language Darz speaks. Hindi is the default and the path the tests guard; Marathi and English
// are the same lines said another way. What she may SAY is not limited by this setting: the rules read
// Hindi, Marathi and English words whichever language is chosen, and the second reader covers the rest.
import { HI_NUM, MR_NUM, MR_HUNDREDS } from './numbers';
export { MR_NUM, MR_HUNDREDS };
import type { Child } from '../data/roster';
import type { Zone } from './growth';

export type Lang = 'hi' | 'mr' | 'en';
export const LANGS: { id: Lang; label: string; locale: string }[] = [
  { id: 'hi', label: 'हिंदी', locale: 'hi-IN' },
  { id: 'mr', label: 'मराठी', locale: 'mr-IN' },
  { id: 'en', label: 'English', locale: 'en-IN' },
];
export const localeOf = (l: Lang) => LANGS.find((x) => x.id === l)!.locale;
export const isLang = (x: unknown): x is Lang => x === 'hi' || x === 'mr' || x === 'en';

/** "Marathi mein bolo", "English please", "हिंदी में": she can change the language by asking. */
export function wantsLang(text: string): Lang | undefined {
  const t = text.normalize('NFC').toLowerCase();
  if (!/(bol|बोल|बोला|speak|talk|please|mein|madhe|मध्ये|में|मराठीत|language|भाषा|bhasha)/.test(t) && (t.match(/[\p{L}\p{M}]+/gu) || []).length > 2) return undefined;
  if (/(marathi|मराठी)/.test(t)) return 'mr';
  if (/(english|angrezi|इंग्लिश|अंग्रेज़ी|अंग्रेजी|इंग्रजी)/.test(t)) return 'en';
  if (/(hindi|हिंदी|हिन्दी)/.test(t)) return 'hi';
  return undefined;
}

// Which language a sentence is in, from the small words that carry no information of their own. Names, numbers
// and the nouns everyone borrows (kilo, weight, height, record, refer) say nothing: "Ravi, 12.8 kilo, 94" is all
// three languages at once. Strong words count double. Roman Hindi counts as Hindi.
const SAID: Record<Lang, { strong: string[]; weak: string[] }> = {
  hi: {
    strong: ['है', 'हैं', 'था', 'थी', 'थे', 'नहीं', 'कितने', 'कितना', 'कितनी', 'लंबाई', 'लम्बाई', 'और', 'में', 'क्या', 'आया', 'आई', 'आए', 'गया', 'गई', 'दिया', 'करो', 'बताओ', 'वाली', 'वाला', 'अभी', 'कौन',
      'hai', 'hain', 'tha', 'thi', 'kitne', 'kitna', 'kitni', 'lambai', 'aur', 'mein', 'kya', 'aaya', 'aayi', 'aaye', 'gaya', 'gayi', 'diya', 'karo', 'batao', 'wali', 'wala', 'abhi', 'kaun', 'vajan', 'wazan', 'bacche', 'bachche', 'baccha', 'ladka', 'ladki'],
    weak: ['का', 'की', 'के', 'को', 'से', 'कल', 'हो', 'कर', 'वज़न', 'बच्चे', 'बच्चा', 'लड़का', 'लड़की', 'ka', 'ki', 'ke', 'ko', 'se', 'kal', 'ho', 'kar', 'baaki', 'baki', 'aaj', 'nahi', 'nahin'],
  },
  mr: {
    strong: ['आहे', 'आहेत', 'किती', 'उंची', 'झालं', 'झाली', 'झाले', 'झाला', 'आणि', 'मध्ये', 'काय', 'आला', 'आली', 'आले', 'उद्या', 'करा', 'सांगा', 'बाळ', 'बाळं', 'केलं', 'होतं', 'होती', 'मुलगा', 'मुलगी', 'कोण', 'आता', 'नको', 'काढा', 'राहिली', 'राहिले',
      'ahe', 'aahe', 'ahet', 'aahet', 'kiti', 'unchi', 'zala', 'zali', 'jhala', 'jhali', 'ani', 'madhe', 'kay', 'aala', 'aali', 'udya', 'kara', 'sanga', 'bal', 'kela', 'hota', 'hoti', 'mulga', 'mulgi', 'kon', 'ata', 'nako'],
    weak: ['चा', 'ची', 'चे', 'ला', 'नाही', 'वजन', 'cha', 'chi', 'che', 'la'],
  },
  en: {
    strong: ['the', 'is', 'are', 'was', 'were', 'did', "didn't", 'didnt', 'does', "doesn't", 'not', 'how', 'many', 'what', 'who', 'which', 'left', 'remaining', 'today', 'tomorrow', 'come', 'came', 'weighs', 'weighed', 'add', 'remove', 'delete', 'new', 'child', 'children', 'girl', 'boy', 'her', 'his', 'she', 'please', 'and', 'for', 'of', 'has', 'have', 'done', 'finished', 'wrong', 'change', 'last', 'month', 'next', 'show', 'tell', 'me', 'it', 'that', 'this', 'with',
      'द', 'इज़', 'इज', 'हाउ', 'मेनी', 'लेफ्ट', 'लेफ़्ट', 'टुडे', 'नॉट', 'डिड', 'डिडंट', 'चिल्ड्रन', 'चाइल्ड', 'वॉज़', 'वाज़', 'व्हाट', 'वॉट', 'एंड', 'प्लीज़', 'प्लीज'],
    weak: ['weight', 'height', 'kilos', 'kilograms', 'grams', 'centimetres', 'centimeters', 'point', 'yes', 'no', 'absent', 'to', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred'],
  },
};
const SAID_SCORE = new Map<string, [Lang, number]>();
for (const l of ['hi', 'mr', 'en'] as const) {
  for (const w of SAID[l].strong) SAID_SCORE.set(w, [l, 2]);
  for (const w of SAID[l].weak) SAID_SCORE.set(w, [l, 1]);
}

/**
 * The language she just spoke in, when the sentence makes it plain; undefined when it does not (a name and
 * two numbers), so the language stays what it was. One borrowed word never switches it: the winner has to
 * lead the others clearly.
 */
export function heardLang(text: string): Lang | undefined {
  const score: Record<Lang, number> = { hi: 0, mr: 0, en: 0 };
  for (const w of text.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}']+/gu) || []) {
    const hit = SAID_SCORE.get(w);
    if (hit) score[hit[0]] += hit[1];
  }
  const [top, second] = (Object.entries(score) as [Lang, number][]).sort((a, b) => b[1] - a[1]);
  return top[1] >= 2 && top[1] >= second[1] + 2 ? top[0] : undefined;
}

const EN_ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** 0-999 as she would say it. */
export function sayIntIn(l: Lang, n: number): string {
  n = Math.round(n);
  if (l === 'en') return String(n);
  if (l === 'mr') {
    if (n < 100) return MR_NUM[n];
    const h = Math.floor(n / 100);
    const r = n % 100;
    return (r ? (h === 1 ? 'एकशे' : MR_HUNDREDS[h]) + ' ' + MR_NUM[r] : MR_HUNDREDS[h]);
  }
  if (n < 100) return HI_NUM[n];
  const h = Math.floor(n / 100);
  const r = n % 100;
  return (h === 1 ? 'एक सौ' : HI_NUM[h] + ' सौ') + (r ? ' ' + HI_NUM[r] : '');
}

export function sayWeightIn(l: Lang, kg: number): string {
  const total = Math.round(kg * 1000);
  const k = Math.floor(total / 1000);
  const g = Math.round((total % 1000) / 10) * 10;
  if (l === 'en') return `${k} ${k === 1 ? 'kilo' : 'kilos'}` + (g ? ` ${g} grams` : '');
  return sayIntIn(l, k) + ' किलो' + (g ? ' ' + sayIntIn(l, g) + (l === 'mr' ? ' ग्रॅम' : ' ग्राम') : '');
}

export function sayHeightIn(l: Lang, cm: number): string {
  const t = Math.round(cm * 10);
  const whole = Math.floor(t / 10);
  const d = t % 10;
  if (l === 'en') return `${whole}${d ? ' point ' + d : ''} centimetres`;
  if (l === 'mr') return sayIntIn(l, whole) + (d ? ' पूर्णांक ' + MR_NUM[d] : '') + ' सेंटीमीटर';
  return sayIntIn(l, whole) + (d ? ' पॉइंट ' + HI_NUM[d] : '') + ' सेंटीमीटर';
}

export function sayAgeIn(l: Lang, months: number | undefined): string {
  if (months === undefined) return '';
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts: string[] = [];
  if (l === 'en') {
    if (y) parts.push(`${y} ${y === 1 ? 'year' : 'years'}`);
    if (m) parts.push(`${m} ${m === 1 ? 'month' : 'months'}`);
    return parts.join(' ') || 'newborn';
  }
  if (l === 'mr') {
    if (y) parts.push(MR_NUM[y] + (y === 1 ? ' वर्ष' : ' वर्षं'));
    if (m) parts.push(MR_NUM[m] + (m === 1 ? ' महिना' : ' महिने'));
    return parts.join(' ') || 'नवजात';
  }
  if (y) parts.push(HI_NUM[y] + ' साल');
  if (m) parts.push(HI_NUM[m] + (m === 1 ? ' महीना' : ' महीने'));
  return parts.join(' ') || 'नवजात';
}

/** The child's name as it is said in this language. */
export const nameIn = (l: Lang, c: Child) => (l === 'en' ? c.nameEn : c.nameHi);
export const firstIn = (l: Lang, c: Child) => nameIn(l, c).split(' ')[0];

/** "दो साल वाली": how she tells two children with one name apart. */
export function ageTagIn(l: Lang, months: number | undefined, sex: 'F' | 'M'): string {
  if (months === undefined) return l === 'en' ? (sex === 'F' ? 'the girl' : 'the boy') : l === 'mr' ? (sex === 'F' ? 'मुलगी' : 'मुलगा') : (sex === 'F' ? 'लड़की' : 'लड़का');
  const y = Math.floor(months / 12);
  const n = y ? y : months;
  if (l === 'en') return `the ${EN_ONES[n] ?? n}-${y ? 'year' : 'month'}-old`;
  if (l === 'mr') {
    const unit = y ? (n === 1 ? 'वर्षा' : 'वर्षां') : (n === 1 ? 'महिन्या' : 'महिन्यां');
    return `${MR_NUM[n]} ${unit}${sex === 'F' ? 'ची' : 'चा'}`;
  }
  return `${HI_NUM[n]} ${y ? 'साल' : 'महीने'} ${sex === 'F' ? 'वाली' : 'वाला'}`;
}

const NOTE: Record<string, [string, string]> = {
  'दस्त': ['जुलाब', 'diarrhoea'], 'बुखार': ['ताप', 'fever'], 'खांसी': ['खोकला', 'cough'], 'उल्टी': ['उलटी', 'vomiting'], 'सर्दी': ['सर्दी', 'a cold'],
  'ORS दिया': ['ओ आर एस दिलं', 'ORS given'],
};
/** Notes are stored the way the Hindi parser writes them; this says one in the chosen language. */
export function noteIn(l: Lang, note: string): string {
  if (l === 'hi') return note.replace(' · ', ', ').replace('ORS', 'ओ आर एस');
  const [what, since] = note.split(' · ');
  const days = since?.match(/(\d+)/)?.[1];
  const w = NOTE[what]?.[l === 'mr' ? 0 : 1] ?? what;
  if (!days) return w;
  return l === 'mr' ? `${w}, ${days} दिवसांपासून` : `${w} for ${days} ${days === '1' ? 'day' : 'days'}`;
}

type Field = 'weight' | 'height';

export interface Lines {
  hello(call: string): string;
  unfinished(name: string): string;
  askVisit: string;
  example: string;
  between: string;
  keypadChild: string;
  keypadNumber(f: Field): string;
  waitOk: string;
  whatWrong: string;
  yesOrFix: string;
  referTomorrow: string;
  referDone: string;
  cancelled: string;
  notHeard: string;
  hangup: string;
  noSuchNumber: string;
  saved: string;
  tailRed: string;
  tailNext: string;
  noneToday: string;
  thanks(call: string): string;
  listTail: string;
  nameMissed: string;
  notClear: string;
  bothFor(name: string): string;
  okChild(name: string): string;
  absent(name: string, sex: 'F' | 'M'): string;
  giveUpField: string;
  ask: Record<'name' | Field, [string, string]>;
  /** A number heard that this child cannot have: said back plainly, then asked for again. */
  dropped(f: Field, heard: string): string;
  whichSame(count: number, first: string, sex: 'F' | 'M', tags: string[]): string;
  whichOther(names: string[]): string;
  check(f: Field, last: string, now: string): string;
  /** The same question for a new child, with no last month to compare. */
  checkNew(f: Field, now: string): string;
  readBack(name: string, age: string, weight: string, height: string, notes: string[], already: boolean): string;
  gainNone: string;
  gainLost(amount: string): string;
  zone(z: Zone, name: string): string;
  summary(total: number, green: number, yellow: number, red: number): string;
  switched: string;
  tapAgain: string;
  slowNow: string;
  normalNow: string;
  voiceCheck(call: string): string;
  howTo: string;
}

const HI: Lines = {
  hello: (c) => `नमस्ते ${c}।`,
  unfinished: (n) => `पिछली कॉल में ${n} का रिकॉर्ड अधूरा रहा था।`,
  askVisit: 'बच्चे का नाम, वज़न और लंबाई एक साथ बोलिए।',
  example: 'बच्चे का नाम, वज़न और लंबाई बोलिए। जैसे: रवि, तेरह किलो, लंबाई चौरानवे।',
  between: 'अगले बच्चे का नाम, वज़न और लंबाई बोलिए। या बस बोलिए।',
  keypadChild: 'बच्चे का नंबर दबाइए, फिर हैश। सूची सुनने के लिए शून्य दबाइए।',
  keypadNumber: (f) => (f === 'weight'
    ? 'वज़न बटन से दबाइए। दशमलव के लिए स्टार, आख़िर में हैश। जैसे आठ, स्टार, तीन, हैश।'
    : 'लंबाई बटन से दबाइए। दशमलव के लिए स्टार, आख़िर में हैश। जैसे चौरासी, स्टार, पाँच, हैश।'),
  waitOk: 'ठीक है, रुकती हूँ। तैयार हों तो हाँ बोलिए।',
  whatWrong: 'क्या ग़लत है, वज़न या लंबाई?',
  yesOrFix: 'ठीक है तो हाँ कहिए, नहीं तो बताइए क्या ग़लत है।',
  referTomorrow: 'ठीक है, कल रेफ़र करने के लिए लिख लिया।',
  referDone: 'ठीक है, रेफ़र कर दिया लिख लिया।',
  cancelled: 'ठीक है, रद्द कर दिया।',
  notHeard: 'सुनाई नहीं दिया।',
  hangup: 'आवाज़ नहीं आ रही। कॉल बंद कर रही हूँ। जो सेव हुआ वह सुरक्षित है।',
  noSuchNumber: 'इस नंबर का बच्चा नहीं है।',
  saved: 'सेव हो गया।',
  tailRed: 'रेफ़र कर दिया हो तो हाँ कहिए, कल करेंगी तो कल कहिए। या अगले बच्चे का नाम बोलिए।',
  tailNext: 'अगला बच्चा, या बस?',
  noneToday: 'आज अभी कोई बच्चा नहीं तौला गया।',
  thanks: (c) => `धन्यवाद, ${c}।`,
  listTail: 'बच्चे का नंबर दबाइए, फिर हैश।',
  nameMissed: 'नाम समझ नहीं आया।',
  notClear: 'साफ़ नहीं सुना।',
  bothFor: (n) => `${n} का वज़न और लंबाई बोलिए।`,
  okChild: (n) => `ठीक है, ${n}।`,
  absent: (n, sex) => `${n} आज ${sex === 'F' ? 'नहीं आई' : 'नहीं आया'}। रिकॉर्ड नहीं बनाया।`,
  giveUpField: 'यह रिकॉर्ड अधूरा रहा, इसलिए सेव नहीं किया। बाद में फिर कोशिश कीजिए।',
  dropped: (f, h) => `${h} सुना, पर यह ${f === 'weight' ? 'वज़न' : 'लंबाई'} हो नहीं सकती। शायद ग़लत सुना। ${f === 'weight' ? 'वज़न' : 'लंबाई'} फिर से बोलिए।`,
  ask: {
    name: ['बच्चे का नाम बोलिए।', 'यह नाम सूची में नहीं मिला। बच्चे का नाम दोबारा बोलिए।'],
    weight: ['वज़न बोलिए।', 'साफ़ नहीं सुना। सिर्फ़ वज़न दोबारा बोलिए।'],
    height: ['लंबाई बोलिए।', 'साफ़ नहीं सुना। सिर्फ़ लंबाई दोबारा बोलिए।'],
  },
  whichSame: (count, first, sex, tags) => `इस नाम के ${HI_NUM[count]} बच्चे हैं। ${sex === 'F' ? 'कौन सी' : 'कौन सा'} ${first}? ${tags.join(', या ')}?`,
  whichOther: (names) => `किस बच्चे का रिकॉर्ड है? ${names.join(', या ')}?`,
  check: (f, last, now) => { const w = f === 'weight' ? 'वज़न' : 'लंबाई'; return `पिछले महीने ${w} ${last} था, आज ${now} सुना। यही लिखूँ? नहीं तो सही ${w} बोलिए।`; },
  checkNew: (f, now) => { const w = f === 'weight' ? 'वज़न' : 'लंबाई'; return `${w} ${now} सुना। यही लिखूँ? नहीं तो सही ${w} बोलिए।`; },
  readBack: (name, age, weight, height, notes, already) => [
    `${name}${age ? `, ${age}` : ''}।`, `वज़न: ${weight}।`, `लंबाई: ${height}।`,
    ...(notes.length ? [notes.join('। ') + '।'] : []),
    ...(already ? ['आज का रिकॉर्ड पहले से है, हाँ कहने पर बदल जाएगा।'] : []),
    'ठीक है?',
  ].join(' '),
  gainNone: 'पिछले महीने से वज़न नहीं बढ़ा।',
  gainLost: (a) => `पिछले महीने से ${a} कम हुआ।`,
  zone: (z, n) => (z === 'red' ? `${n} गंभीर कुपोषण में है। आज ही एन आर सी भेजिए।`
    : z === 'yellow' ? `${n} का वज़न कम है। पोषण की सलाह दीजिए, और पंद्रह दिन में दोबारा तौलिए।`
    : `${n} का विकास ठीक है।`),
  summary: (total, g, y, r) => {
    const parts = [g && `${HI_NUM[g]} ठीक`, y && `${HI_NUM[y]} का वज़न कम`, r && `${HI_NUM[r]} गंभीर`].filter(Boolean);
    return `आज ${HI_NUM[total]} ${total === 1 ? 'बच्चा तौला गया' : 'बच्चे तौले गए'}। ${parts.join(', ')}।`;
  },
  switched: 'ठीक है, अब हिंदी में।',
  tapAgain: 'आवाज़ साफ़ नहीं आई। बटन छूकर फिर बोलिए।',
  slowNow: 'अब मैं धीरे बोलूँगी।',
  normalNow: 'अब मैं सामान्य रफ़्तार से बोलूँगी।',
  voiceCheck: (c) => `नमस्ते ${c}। मेरी आवाज़ साफ़ आ रही है?`,
  howTo: 'बच्चे को तौलिए। फिर बड़ा बटन छूकर एक साथ बोलिए: बच्चे का नाम, वज़न और लंबाई। मैं दोहराऊँगी। ठीक हो तो हाँ कहिए।',
};

const MR: Lines = {
  hello: (c) => `नमस्कार ${c}.`,
  unfinished: (n) => `मागच्या कॉलमध्ये ${n} ची नोंद अर्धवट राहिली होती.`,
  askVisit: 'बाळाचं नाव, वजन आणि उंची एकत्र सांगा.',
  example: 'बाळाचं नाव, वजन आणि उंची सांगा. जसं: रवी, तेरा किलो, उंची चौऱ्याण्णव.',
  between: 'पुढच्या बाळाचं नाव, वजन आणि उंची सांगा. किंवा झालं म्हणा.',
  keypadChild: 'बाळाचा नंबर दाबा, मग हॅश. यादी ऐकण्यासाठी शून्य दाबा.',
  keypadNumber: (f) => (f === 'weight'
    ? 'वजन बटणांनी दाबा. दशांशासाठी स्टार, शेवटी हॅश. जसं आठ, स्टार, तीन, हॅश.'
    : 'उंची बटणांनी दाबा. दशांशासाठी स्टार, शेवटी हॅश. जसं चौऱ्याऐंशी, स्टार, पाच, हॅश.'),
  waitOk: 'ठीक आहे, थांबते. तयार झालात की हो म्हणा.',
  whatWrong: 'काय चुकलं, वजन की उंची?',
  yesOrFix: 'बरोबर असेल तर हो म्हणा, नाहीतर काय चुकलं ते सांगा.',
  referTomorrow: 'ठीक आहे, उद्या रेफर करायचं असं लिहिलं.',
  referDone: 'ठीक आहे, रेफर केलं असं लिहिलं.',
  cancelled: 'ठीक आहे, रद्द केलं.',
  notHeard: 'ऐकू आलं नाही.',
  hangup: 'आवाज येत नाही. कॉल बंद करते. जे सेव्ह झालं ते सुरक्षित आहे.',
  noSuchNumber: 'या नंबरचं बाळ नाही.',
  saved: 'सेव्ह झालं.',
  tailRed: 'रेफर केलं असेल तर हो म्हणा, उद्या करणार असाल तर उद्या म्हणा. किंवा पुढच्या बाळाचं नाव सांगा.',
  tailNext: 'पुढचं बाळ, की झालं?',
  noneToday: 'आज अजून एकाही बाळाचं वजन झालं नाही.',
  thanks: (c) => `धन्यवाद, ${c}.`,
  listTail: 'बाळाचा नंबर दाबा, मग हॅश.',
  nameMissed: 'नाव समजलं नाही.',
  notClear: 'नीट ऐकू आलं नाही.',
  bothFor: (n) => `${n} चं वजन आणि उंची सांगा.`,
  okChild: (n) => `ठीक आहे, ${n}.`,
  absent: (n, sex) => `${n} आज ${sex === 'F' ? 'आली नाही' : 'आला नाही'}. नोंद केली नाही.`,
  giveUpField: 'ही नोंद अर्धवट राहिली, म्हणून सेव्ह केली नाही. नंतर पुन्हा प्रयत्न करा.',
  dropped: (f, h) => `${h} ऐकलं, पण ${f === 'weight' ? 'इतकं वजन' : 'इतकी उंची'} असू शकत नाही. कदाचित चुकीचं ऐकलं. ${f === 'weight' ? 'वजन' : 'उंची'} पुन्हा सांगा.`,
  ask: {
    name: ['बाळाचं नाव सांगा.', 'हे नाव यादीत सापडलं नाही. बाळाचं नाव पुन्हा सांगा.'],
    weight: ['वजन सांगा.', 'नीट ऐकू आलं नाही. फक्त वजन पुन्हा सांगा.'],
    height: ['उंची सांगा.', 'नीट ऐकू आलं नाही. फक्त उंची पुन्हा सांगा.'],
  },
  whichSame: (count, first, sex, tags) => `या नावाची ${MR_NUM[count]} बाळं आहेत. ${sex === 'F' ? 'कोणती' : 'कोणता'} ${first}? ${tags.join(', की ')}?`,
  whichOther: (names) => `कोणत्या बाळाची नोंद आहे? ${names.join(', की ')}?`,
  check: (f, last, now) => (f === 'weight'
    ? `मागच्या महिन्यात वजन ${last} होतं, आज ${now} ऐकलं. हेच लिहू? नाहीतर बरोबर वजन सांगा.`
    : `मागच्या महिन्यात उंची ${last} होती, आज ${now} ऐकली. हेच लिहू? नाहीतर बरोबर उंची सांगा.`),
  checkNew: (f, now) => (f === 'weight' ? `वजन ${now} ऐकलं. हेच लिहू? नाहीतर बरोबर वजन सांगा.` : `उंची ${now} ऐकली. हीच लिहू? नाहीतर बरोबर उंची सांगा.`),
  readBack: (name, age, weight, height, notes, already) => [
    `${name}${age ? `, ${age}` : ''}.`, `वजन: ${weight}.`, `उंची: ${height}.`,
    ...(notes.length ? [notes.join('. ') + '.'] : []),
    ...(already ? ['आजची नोंद आधीच आहे, हो म्हटल्यावर ती बदलेल.'] : []),
    'बरोबर आहे का?',
  ].join(' '),
  gainNone: 'मागच्या महिन्यापासून वजन वाढलं नाही.',
  gainLost: (a) => `मागच्या महिन्यापासून ${a} कमी झालं.`,
  zone: (z, n) => (z === 'red' ? `${n} तीव्र कुपोषणात आहे. आजच एन आर सी ला पाठवा.`
    : z === 'yellow' ? `${n} चं वजन कमी आहे. पोषणाचा सल्ला द्या, आणि पंधरा दिवसांनी पुन्हा वजन करा.`
    : `${n} ची वाढ ठीक आहे.`),
  summary: (total, g, y, r) => {
    const parts = [g && `${MR_NUM[g]} ठीक`, y && `${MR_NUM[y]} चं वजन कमी`, r && `${MR_NUM[r]} गंभीर`].filter(Boolean);
    return `आज ${MR_NUM[total]} ${total === 1 ? 'बाळाचं' : 'बाळांचं'} वजन झालं. ${parts.join(', ')}.`;
  },
  switched: 'ठीक आहे, आता मराठीत.',
  tapAgain: 'आवाज नीट आला नाही. बटण दाबून पुन्हा बोला.',
  slowNow: 'आता मी हळू बोलेन.',
  normalNow: 'आता मी नेहमीच्या वेगाने बोलेन.',
  voiceCheck: (c) => `नमस्कार ${c}. माझा आवाज नीट येतोय का?`,
  howTo: 'बाळाचं वजन करा. मग मोठं बटण दाबून एकत्र सांगा: बाळाचं नाव, वजन आणि उंची. मी परत वाचून दाखवेन. बरोबर असेल तर हो म्हणा.',
};

const EN: Lines = {
  hello: (c) => `Hello ${c}.`,
  unfinished: (n) => `On the last call, the record for ${n} was left unfinished.`,
  askVisit: "Say the child's name, weight and height together.",
  example: "Say the child's name, weight and height. For example: Ravi, thirteen kilos, height ninety-four.",
  between: "Say the next child's name, weight and height. Or say done.",
  keypadChild: "Press the child's number, then hash. Press zero to hear the list.",
  keypadNumber: (f) => (f === 'weight'
    ? 'Key in the weight. Star for the decimal point, hash at the end. For example eight, star, three, hash.'
    : 'Key in the height. Star for the decimal point, hash at the end. For example eighty-four, star, five, hash.'),
  waitOk: "All right, I'll wait. Say yes when you are ready.",
  whatWrong: 'What is wrong, the weight or the height?',
  yesOrFix: 'Say yes if it is right, or tell me what is wrong.',
  referTomorrow: 'All right, noted to refer tomorrow.',
  referDone: 'All right, noted as referred.',
  cancelled: 'All right, cancelled.',
  notHeard: "I didn't hear anything.",
  hangup: "I can't hear you, so I am ending the call. Everything saved is safe.",
  noSuchNumber: 'There is no child with that number.',
  saved: 'Saved.',
  tailRed: "Say yes if you have referred the child, or tomorrow if you will do it tomorrow. Or say the next child's name.",
  tailNext: 'Next child, or done?',
  noneToday: 'No child has been weighed today yet.',
  thanks: (c) => `Thank you, ${c}.`,
  listTail: "Press the child's number, then hash.",
  nameMissed: "I didn't catch the name.",
  notClear: "I didn't hear that clearly.",
  bothFor: (n) => `Say the weight and height for ${n}.`,
  okChild: (n) => `All right, ${n}.`,
  absent: (n) => `${n} did not come today. No record made.`,
  giveUpField: 'This record was left incomplete, so it was not saved. Please try again later.',
  dropped: (f, h) => `I heard ${h}, but that cannot be the ${f}. I may have misheard. Please say the ${f} again.`,
  ask: {
    name: ["Say the child's name.", "That name is not on the list. Say the child's name again."],
    weight: ['Say the weight.', "I didn't hear that clearly. Say only the weight again."],
    height: ['Say the height.', "I didn't hear that clearly. Say only the height again."],
  },
  whichSame: (count, first, _sex, tags) => `There are ${EN_ONES[count] ?? count} children called ${first}. Which ${first}? ${tags.join(', or ')}?`,
  whichOther: (names) => `Which child is this for? ${names.join(', or ')}?`,
  check: (f, last, now) => `Last month the ${f} was ${last}. Today I heard ${now}. Shall I keep it? If not, say the correct ${f}.`,
  checkNew: (f, now) => `I heard ${now} for the ${f}. Shall I keep it? If not, say the correct ${f}.`,
  readBack: (name, age, weight, height, notes, already) => [
    `${name}${age ? `, ${age}` : ''}.`, `Weight: ${weight}.`, `Height: ${height}.`,
    ...(notes.length ? [notes.join('. ') + '.'] : []),
    ...(already ? ["Today's record already exists. Saying yes will replace it."] : []),
    'Is that right?',
  ].join(' '),
  gainNone: 'No weight gained since last month.',
  gainLost: (a) => `${a} lost since last month.`,
  zone: (z, n) => (z === 'red' ? `${n} is severely malnourished. Send the child to the NRC today.`
    : z === 'yellow' ? `${n} is underweight. Give nutrition advice, and weigh again in fifteen days.`
    : `${n} is growing well.`),
  summary: (total, g, y, r) => {
    const parts = [g && `${g} fine`, y && `${y} underweight`, r && `${r} severe`].filter(Boolean);
    return `${total} ${total === 1 ? 'child' : 'children'} weighed today. ${parts.join(', ')}.`;
  },
  switched: 'All right, English now.',
  tapAgain: "I didn't hear that clearly. Tap the button and say it again.",
  slowNow: 'I will speak slowly now.',
  normalNow: 'I will speak at normal speed now.',
  voiceCheck: (c) => `Hello ${c}. Can you hear me clearly?`,
  howTo: "Weigh the child. Then tap the big button and say it all together: the child's name, weight and height. I will read it back. Say yes if it is right.",
};

export const T: Record<Lang, Lines> = { hi: HI, mr: MR, en: EN };
