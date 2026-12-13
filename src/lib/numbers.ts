// Hindi number words, 0-99, in Devanagari and in everyday Roman spelling.
// Hindi has no regular pattern for 21-99, so the whole list is spelled out.
export const HI_NUM: string[] = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पंचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];

export const ROMAN_NUM: string[] = [
  'shunya', 'ek', 'do', 'teen', 'char', 'paanch', 'chhah', 'saat', 'aath', 'nau',
  'das', 'gyarah', 'barah', 'terah', 'chaudah', 'pandrah', 'solah', 'satrah', 'atharah', 'unnis',
  'bees', 'ikkis', 'bais', 'teis', 'chaubis', 'pachchis', 'chhabbis', 'sattais', 'atthais', 'untis',
  'tees', 'ikatis', 'battis', 'taintis', 'chauntis', 'paintis', 'chhattis', 'saintis', 'adtis', 'untalis',
  'chalis', 'iktalis', 'bayalis', 'taintalis', 'chavalis', 'paintalis', 'chhiyalis', 'saintalis', 'adtalis', 'unchas',
  'pachas', 'ikyavan', 'bavan', 'tirpan', 'chauvan', 'pachpan', 'chhappan', 'sattavan', 'atthavan', 'unsath',
  'saath', 'iksath', 'basath', 'tirsath', 'chaunsath', 'painsath', 'chhiyasath', 'sadsath', 'adsath', 'unhattar',
  'sattar', 'ikhattar', 'bahattar', 'tihattar', 'chauhattar', 'pachhattar', 'chhihattar', 'sathattar', 'athhattar', 'unasi',
  'assi', 'ikyasi', 'bayasi', 'tirasi', 'chaurasi', 'pachasi', 'chhiyasi', 'sattasi', 'atthasi', 'navasi',
  'nabbe', 'ikyanve', 'banve', 'tiranve', 'chauranve', 'panchanve', 'chhiyanve', 'sattanve', 'atthanve', 'ninyanve',
];

// Other spellings people really use, including a few Bhojpuri and Marathi forms.
export const DEV_NUM_ALIASES: Record<string, number> = {
  'छः': 6, 'छे': 6, 'छै': 6, 'छ': 6, 'सहा': 6, 'दुइ': 2, 'दुई': 2, 'दोन': 2, 'तिन': 3, 'चारि': 4, 'पाच': 5,
  'ग्यारा': 11, 'बारा': 12, 'तेरा': 13, 'चौदा': 14, 'पंद्रा': 15, 'पंदरह': 15, 'सोला': 16, 'सतरह': 17, 'अठरह': 18,
  'उन्नीस': 19, 'इक्किस': 21, 'पचीस': 25, 'छब्बिस': 26, 'इकत्तीस': 31, 'इकसठ': 61, 'चौसठ': 64, 'पैसठ': 65,
  'नब्बै': 90, 'इक्यानबे': 91, 'बानबे': 92, 'तिरानबे': 93, 'चौरानबे': 94, 'पचानवे': 95, 'पंचानबे': 95,
  'छियानबे': 96, 'सत्तानबे': 97, 'अट्ठानबे': 98, 'निन्यानबे': 99, 'अट्ठासी': 88, 'अठासी': 88, 'इक्यासी': 81,
};

export const ROMAN_NUM_ALIASES: Record<string, number> = {
  zero: 0, dui: 2, don: 2, tini: 3, chari: 4, pach: 5, che: 6, chhe: 6, cheh: 6, chha: 6, chah: 6, aat: 8, dus: 10,
  pachis: 25, pachees: 25, pachchees: 25, chabbis: 26, ikattis: 31, ikatees: 31, chausath: 64, paisath: 65,
  pachattar: 75, ikyanave: 91, banave: 92, tiranave: 93, tiranbe: 93, chauranave: 94, panchanave: 95, pachanve: 95,
  chhiyanave: 96, sattanave: 97, atthanave: 98, ninyanave: 99, navve: 90, nabbey: 90, athasi: 88, pachaasi: 85,
};

/** 0-999 as spoken Hindi, for reading numbers back. */
export function sayInt(n: number): string {
  n = Math.round(n);
  if (n < 100) return HI_NUM[n];
  const h = Math.floor(n / 100);
  const r = n % 100;
  return (h === 1 ? 'एक सौ' : HI_NUM[h] + ' सौ') + (r ? ' ' + HI_NUM[r] : '');
}

/** 8.3 -> "आठ किलो तीन सौ ग्राम". Said the way a worker says it. */
export function sayWeight(kg: number): string {
  const total = Math.round(kg * 1000);
  const k = Math.floor(total / 1000);
  const g = Math.round((total % 1000) / 10) * 10;
  return sayInt(k) + ' किलो' + (g ? ' ' + sayInt(g) + ' ग्राम' : '');
}

/** 84.5 -> "चौरासी पॉइंट पाँच सेंटीमीटर". */
export function sayHeight(cm: number): string {
  const t = Math.round(cm * 10);
  const whole = Math.floor(t / 10);
  const d = t % 10;
  return sayInt(whole) + (d ? ' पॉइंट ' + HI_NUM[d] : '') + ' सेंटीमीटर';
}

export function sayAge(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts: string[] = [];
  if (y) parts.push(HI_NUM[y] + ' साल');
  if (m) parts.push(HI_NUM[m] + (m === 1 ? ' महीना' : ' महीने'));
  return parts.join(' ') || 'नवजात';
}

export function showAge(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts: string[] = [];
  if (y) parts.push(y + ' साल');
  if (m) parts.push(m + (m === 1 ? ' महीना' : ' महीने'));
  return parts.join(' ') || 'नवजात';
}

export function fmt(n: number | undefined): string {
  if (n === undefined || !Number.isFinite(n)) return '—';
  return (Math.round(n * 100) / 100).toString();
}

// Marathi has no regular pattern for 21-99 either, so the whole list is spelled out.
export const MR_NUM: string[] = [
  'शून्य', 'एक', 'दोन', 'तीन', 'चार', 'पाच', 'सहा', 'सात', 'आठ', 'नऊ',
  'दहा', 'अकरा', 'बारा', 'तेरा', 'चौदा', 'पंधरा', 'सोळा', 'सतरा', 'अठरा', 'एकोणीस',
  'वीस', 'एकवीस', 'बावीस', 'तेवीस', 'चोवीस', 'पंचवीस', 'सव्वीस', 'सत्तावीस', 'अठ्ठावीस', 'एकोणतीस',
  'तीस', 'एकतीस', 'बत्तीस', 'तेहतीस', 'चौतीस', 'पस्तीस', 'छत्तीस', 'सदतीस', 'अडतीस', 'एकोणचाळीस',
  'चाळीस', 'एकेचाळीस', 'बेचाळीस', 'त्रेचाळीस', 'चव्वेचाळीस', 'पंचेचाळीस', 'सेहेचाळीस', 'सत्तेचाळीस', 'अठ्ठेचाळीस', 'एकोणपन्नास',
  'पन्नास', 'एक्कावन्न', 'बावन्न', 'त्रेपन्न', 'चोपन्न', 'पंचावन्न', 'छप्पन्न', 'सत्तावन्न', 'अठ्ठावन्न', 'एकोणसाठ',
  'साठ', 'एकसष्ट', 'बासष्ट', 'त्रेसष्ट', 'चौसष्ट', 'पासष्ट', 'सहासष्ट', 'सदुसष्ट', 'अडुसष्ट', 'एकोणसत्तर',
  'सत्तर', 'एकाहत्तर', 'बाहत्तर', 'त्र्याहत्तर', 'चौऱ्याहत्तर', 'पंच्याहत्तर', 'शहात्तर', 'सत्त्याहत्तर', 'अठ्ठ्याहत्तर', 'एकोणऐंशी',
  'ऐंशी', 'एक्याऐंशी', 'ब्याऐंशी', 'त्र्याऐंशी', 'चौऱ्याऐंशी', 'पंच्याऐंशी', 'शहाऐंशी', 'सत्त्याऐंशी', 'अठ्ठ्याऐंशी', 'एकोणनव्वद',
  'नव्वद', 'एक्याण्णव', 'ब्याण्णव', 'त्र्याण्णव', 'चौऱ्याण्णव', 'पंच्याण्णव', 'शहाण्णव', 'सत्त्याण्णव', 'अठ्ठ्याण्णव', 'नव्व्याण्णव',
];
export const MR_HUNDREDS = ['', 'शंभर', 'दोनशे', 'तीनशे', 'चारशे', 'पाचशे', 'सहाशे', 'सातशे', 'आठशे', 'नऊशे'];

// Marathi numbers the way people type them in Roman letters.
export const MR_ROMAN: Record<string, number> = {
  saha: 6, daha: 10, akra: 11, pandhra: 15, sola: 16, satra: 17, athra: 18, ekonis: 19, vis: 20, vees: 20, ekvis: 21, pannas: 50,
  ainshi: 80, aishi: 80, navvad: 90, shambhar: 100, donshe: 200, tinshe: 300, teenshe: 300, charshe: 400, pachshe: 500,
  sahashe: 600, satshe: 700, athshe: 800, naushe: 900,
};
