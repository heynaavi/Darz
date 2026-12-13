import { describe, it, expect } from 'vitest';
import { Call, type CallStore } from './call';
import { parseUtterance } from './parse';
import type { Rec } from './store';

function memStore(): CallStore & { recs: Rec[] } {
  const recs: Rec[] = [];
  return {
    recs,
    today: () => '2026-12-13',
    now: () => 1,
    todays: () => recs,
    save: (r) => { const i = recs.findIndex((x) => x.childId === r.childId); if (i >= 0) recs[i] = r; else recs.push(r); },
    setReferral: (id, referral) => { const r = recs.find((x) => x.childId === id); if (r) r.referral = referral; },
  };
}

describe('the parser, round 3 additions', () => {
  it('grams in thousands', () => {
    expect(parseUtterance('aath hazaar teen sau gram').weight).toBe(8.3);
    expect(parseUtterance('वज़न आठ हज़ार तीन सौ ग्राम').weight).toBe(8.3);
  });
  it('English number words, code-mixed', () => {
    expect(parseUtterance('Ravi weight eight point three kilo').weight).toBe(8.3);
    expect(parseUtterance('height eighty four point five').height).toBe(84.5);
    expect(parseUtterance('twelve kilo eight hundred, lambai ninety three').weight).toBe(12.8);
  });
  it('repeat and wait', () => {
    expect(parseUtterance('dobara bolo').repeat).toBe(true);
    expect(parseUtterance('फिर से बोलिए').repeat).toBe(true);
    const w = parseUtterance('ek minute ruko', 'weight');
    expect(w.wait).toBe(true);
    expect(w.weight).toBeUndefined();
  });
  it('nothing old breaks: "do" is still two', () => {
    expect(parseUtterance('do saal teen mahina').ageMonths).toBe(27);
  });
});

describe('a phone call', () => {
  it('Ravi in one sentence, then haan: saved green, by phone', () => {
    const s = memStore();
    const c = new Call(s);
    expect(c.greeting()).toContain('नमस्ते');
    const r1 = c.onSpeech('Ravi, baarah kilo aath sau, lambai tiranave');
    expect(c.view.name).toBe('confirm');
    expect(r1.say).toContain('ठीक है?');
    const r2 = c.onSpeech('haan');
    expect(r2.saved?.zone).toBe('green');
    expect(r2.saved?.via).toBe('phone');
    expect(s.recs).toHaveLength(1);
  });

  it('two Pinkys, a weight that cannot be right, then said again', () => {
    const c = new Call(memStore());
    c.greeting();
    expect(c.onSpeech('Pinky, teen point aath kilo').say).toContain('कौन सी');
    expect(c.onSpeech('do saal wali').say).toContain('पिछले महीने');
    c.onSpeech('aath kilo teen sau');
    expect(c.view.name).toBe('listen');
    c.onSpeech('lambai chaurasi point paanch');
    expect(c.view.name).toBe('confirm');
    expect(c.onSpeech('haan').saved?.zone).toBe('red');
  });

  it('red zone: "kal" marks the referral for tomorrow', () => {
    const s = memStore();
    const c = new Call(s);
    c.greeting();
    c.onSpeech('Pinky Devi aath kilo teen sau gram lambai chaurasi point paanch');
    const r = c.onSpeech('haan');
    expect(r.say).toContain('रेफ़र');
    c.onSpeech('kal');
    expect(s.recs[0].referral).toBe('tomorrow');
  });

  it('no weight gained is said out loud', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Aman Yadav nau kilo chaar sau gram lambai assi');
    expect(c.onSpeech('haan').say).toContain('वज़न नहीं बढ़ा');
  });

  it('"nahi" over the read-back asks what is wrong, then takes only that number', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Ravi baarah kilo aath sau lambai tiranave');
    expect(c.onSpeech('nahi').say).toContain('वज़न या लंबाई');
    c.onSpeech('vajan');
    expect(c.view.name).toBe('listen');
    c.onSpeech('baarah kilo chhah sau');
    expect(c.view.name).toBe('confirm');
    expect((c.view as any).draft.weight).toBe(12.6);
  });

  it('keypad: child by number, weight by digits', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSilence();
    expect(c.onSilence().say).toContain('नंबर दबाइए');
    c.onDigit('3'); c.onDigit('#'); // Ravi is number 3
    expect(c.view.name).toBe('listen');
    for (const d of ['1', '2', '*', '8', '#']) c.onDigit(d);
    c.onSpeech('lambai tiranave');
    expect(c.view.name).toBe('confirm');
    expect((c.view as any).draft.weight).toBe(12.8);
  });

  it('a name it cannot find twice turns into the keypad, not a dead end', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Zubair aath kilo');
    expect(c.onSpeech('Zubair').say).toContain('नंबर दबाइए');
  });

  it('dobara repeats, ruko pauses', () => {
    const c = new Call(memStore());
    c.greeting();
    const r = c.onSpeech('Ravi baarah kilo aath sau lambai tiranave');
    expect(c.onSpeech('dobara bolo').say).toBe(r.say);
    expect(c.onSpeech('ruko').say).toContain('रुकती हूँ');
    expect(c.onSpeech('haan').say).toBe(r.say);
  });

  it('same child twice in a day: the read-back says it will replace today\'s record', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Ravi baarah kilo aath sau lambai tiranave');
    c.onSpeech('haan');
    expect(c.onSpeech('Ravi barah kilo nau sau lambai tiranave').say).toContain('पहले से है');
  });

  it('hanging up mid-visit saves nothing and is remembered', () => {
    const s = memStore();
    const c = new Call(s);
    c.greeting();
    c.onSpeech('Ravi baarah kilo aath sau');
    c.onHangup();
    expect(s.recs).toHaveLength(0);
    expect(c.unfinished).toBe('c03');
    expect(new Call(s).greeting('c03')).toContain('अधूरा');
  });

  it('bas ends the call with the day\'s count', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Ravi baarah kilo aath sau lambai tiranave');
    c.onSpeech('haan');
    const r = c.onSpeech('bas');
    expect(r.end).toBe(true);
    expect(r.say).toContain('एक बच्चा तौला गया');
  });
});

// Sentences a mentor might say off-script at the finale. Each one used to go wrong.
describe('off-script', () => {
  const start = () => { const s = memStore(); const c = new Call(s); c.greeting(); return { s, c }; };
  const RAVI = 'Ravi tera kilo, lambai chauranve';

  it('"kar do" after a verb is not the number two', () => {
    for (const yes of ['haan save kar do', 'theek hai likh do', 'हाँ सेव कर दो']) {
      const { s, c } = start();
      c.onSpeech(RAVI);
      expect(c.onSpeech(yes).say).toContain('सेव हो गया');
      expect(s.todays()).toHaveLength(1);
    }
    for (const no of ['chhod do', 'rehne do']) {
      const { s, c } = start();
      c.onSpeech(RAVI);
      expect(c.onSpeech(no).say).toContain('रद्द');
      expect(s.todays()).toHaveLength(0);
    }
    expect(parseUtterance('Ravi do kilo').weight).toBe(2);
    expect(parseUtterance('do din se dast, ORS de do').weight).toBeUndefined();
    expect(parseUtterance('Ravi ka vajan bata do').weight).toBeUndefined();
  });

  it('a name after "nahi" replaces the first name', () => {
    const { c } = start();
    expect(c.onSpeech('Ravi, nahi, Sonu, nau kilo, lambai assi').say).toMatch(/^सोनू, .*नौ किलो.*अस्सी सेंटीमीटर/);
  });

  it('two names with no "nahi" asks which child, by name', () => {
    const { c } = start();
    expect(c.onSpeech('Ravi Sonu nau kilo lambai assi').say).toBe('किस बच्चे का रिकॉर्ड है? रवि कुमार, या सोनू?');
    expect(c.onSpeech('Sonu').say).toMatch(/^सोनू, /);
  });

  it('changing the child at the read-back starts that child, and saves nothing for the first', () => {
    const { s, c } = start();
    c.onSpeech(RAVI);
    expect(c.onSpeech('nahi, Sonu').say).toBe('ठीक है, सोनू। सोनू का वज़न और लंबाई बोलिए।');
    expect(s.todays()).toHaveLength(0);
  });

  it('grams, then a height with its unit, stay two numbers', () => {
    const p = parseUtterance('Khushi das kilo aath sau, chhiyasi centimeter');
    expect(p.weight).toBe(10.8);
    expect(p.height).toBe(86);
    expect(parseUtterance('Sonu aath kilo aath sau pachas gram, lambai assi').weight).toBe(8.85);
    expect(parseUtterance('Sonu aath kilo aath sau pachas, lambai assi').weight).toBe(8.85);
  });

  it('a height in feet and inches is turned into centimetres and read back', () => {
    const { c } = start();
    c.onSpeech('Ravi tera kilo');
    expect(c.onSpeech('teen foot ek inch').say).toContain('लंबाई: चौरानवे सेंटीमीटर');
    expect(parseUtterance('lambai char feet').height).toBe(122);
  });

  it('"chhoti wali" and "badi wali" pick between the two Pinkys', () => {
    const a = start().c;
    a.onSpeech('Pinky nau kilo, lambai pachasi');
    expect(a.onSpeech('badi wali').say).toMatch(/^पिंकी देवी/);
    const b = start().c;
    b.onSpeech('Pinky aath kilo do sau, lambai pachhattar');
    expect(b.onSpeech('chhoti wali').say).toMatch(/^पिंकी कुमारी/);
  });

  it('a child who did not come makes no record and asks for no numbers', () => {
    const { s, c } = start();
    expect(c.onSpeech('Aman aaj nahi aaya').say).toMatch(/^अमन आज नहीं आया। रिकॉर्ड नहीं बनाया।/);
    expect(s.todays()).toHaveLength(0);
  });

  it('a greeting gets an example, not the keypad', () => {
    const { c } = start();
    expect(c.onSpeech('hello').say).toContain('जैसे: रवि');
    expect(c.onSpeech('kaise ho').say).toContain('जैसे: रवि');
    expect(c.onSpeech('Ravi').say).toBe('रवि का वज़न और लंबाई बोलिए।');
  });

  it('"ho gaya" ends the call with the summary', () => {
    const { c } = start();
    c.onSpeech(RAVI);
    c.onSpeech('haan');
    const r = c.onSpeech('ho gaya');
    expect(r.end).toBe(true);
    expect(r.say).toContain('एक बच्चा तौला गया');
  });

  it('"keh rahi hai" is not Ravi', () => {
    const { c } = start();
    expect(c.onSpeech('Sonu nau kilo, lambai assi, maa keh rahi hai bukhar hai').say).toMatch(/^सोनू, /);
  });
});

describe('languages', () => {
  it('Marathi words are read by the rules, whatever language Darz is speaking', () => {
    for (const t of ['Sonu cha vajan nau kilo donshe, unchi ainshi', 'सोनू चं वजन नऊ किलो दोनशे, उंची ऐंशी']) {
      const p = parseUtterance(t);
      expect([p.weight, p.height], t).toEqual([9.2, 80]);
    }
    expect(parseUtterance('रवी तेरा किलो तीनशे ग्रॅम उंची चौऱ्याण्णव')).toMatchObject({ weight: 13.3, height: 94 });
    expect(parseUtterance('हो').yes).toBe(true);
    expect(parseUtterance('ho barobar aahe').yes).toBe(true);
    expect(parseUtterance('ho gaya')).toMatchObject({ yes: false, done: true });
    expect(parseUtterance('Aman aaj aala nahi').absent).toBe(true);
  });

  it('a call in Marathi: the same checks, said in Marathi', () => {
    const s = memStore();
    const c = new Call(s, undefined, 'mr');
    expect(c.greeting()).toBe('नमस्कार सुनीता दीदी. बाळाचं नाव, वजन आणि उंची एकत्र सांगा.');
    expect(c.onSpeech('सोनू चं वजन नऊ किलो दोनशे, उंची ऐंशी').say).toBe('सोनू, एक वर्ष सहा महिने. वजन: नऊ किलो दोनशे ग्रॅम. उंची: ऐंशी सेंटीमीटर. बरोबर आहे का?');
    expect(s.recs).toHaveLength(0);
    expect(c.onSpeech('हो').say).toBe('सेव्ह झालं. सोनू ची वाढ ठीक आहे. पुढचं बाळ, की झालं?');
    expect(s.recs).toHaveLength(1);
    // Two kilos cannot be Ravi's (12.6 last month): said back, and asked for again.
    expect(c.onSpeech('रवी दोन किलो उंची चौऱ्याण्णव').say).toContain('असू शकत नाही');
    expect(c.onSpeech('रवी पंधरा किलो उंची चौऱ्याण्णव').say).toContain('मागच्या महिन्यात वजन बारा किलो सहाशे ग्रॅम होतं');
  });

  it('a call in English', () => {
    const s = memStore();
    const c = new Call(s, undefined, 'en');
    expect(c.greeting()).toBe("Hello Sunita. Say the child's name, weight and height together.");
    expect(c.onSpeech('Sonu nine point two kilos height eighty').say).toBe('Sonu, 1 year 6 months. Weight: 9 kilos 200 grams. Height: 80 centimetres. Is that right?');
    expect(c.onSpeech('yes').say).toBe('Saved. Sonu is growing well. Next child, or done?');
    expect(c.onSpeech('done')).toMatchObject({ say: '1 child weighed today. 1 fine. Thank you, Sunita.', end: true });
  });

  it('she can change the language by asking, and the question in hand is asked again', () => {
    const c = new Call(memStore());
    c.greeting();
    c.onSpeech('Pinky das kilo lambai assi');
    expect(c.onSpeech('Marathi madhe bola').say).toBe('ठीक आहे, आता मराठीत. या नावाची दोन बाळं आहेत. कोणती पिंकी? दोन वर्षांची, की एक वर्षाची?');
    expect(c.onSpeech('English please').say).toMatch(/^All right, English now\. There are two children called Pinky\./);
    expect(c.lang).toBe('en');
  });

  it('Hindi is untouched: the default call says exactly what it said before', () => {
    const c = new Call(memStore());
    expect(c.greeting()).toBe('नमस्ते सुनीता दीदी। बच्चे का नाम, वज़न और लंबाई एक साथ बोलिए।');
    expect(c.onSpeech('Ravi tera kilo teen sau gram, lambai chauranve').say).toBe('रवि कुमार, तीन साल। वज़न: तेरह किलो तीन सौ ग्राम। लंबाई: चौरानवे सेंटीमीटर। ठीक है?');
  });
});

describe('one child at a time', () => {
  it("another child's sentence, while one number is still wanted, starts that child's visit", () => {
    const s = memStore();
    const c = new Call(s);
    c.greeting();
    expect(c.onSpeech('Rahul gyarah kilo').say).toBe('लंबाई बोलिए।');
    const r = c.onSpeech('Khushi das kilo paanch sau gram, lambai chhiyasi');
    expect(r.say).toMatch(/^ठीक है, खुशी। खुशी, .*दस किलो पाँच सौ ग्राम.*छियासी सेंटीमीटर.*ठीक है\?$/);
    expect(s.recs).toHaveLength(0);
  });

  it("at the read-back, another child's numbers never land on this child", () => {
    const s = memStore();
    const c = new Call(s);
    c.greeting();
    c.onSpeech('Ravi tera kilo, lambai chauranve');
    expect(c.onSpeech('Sonu nau kilo lambai assi').say).toBe('ठीक है तो हाँ कहिए, नहीं तो बताइए क्या ग़लत है।');
    expect(s.recs).toHaveLength(0);
    c.onSpeech('haan');
    expect(s.recs).toEqual([expect.objectContaining({ childId: 'c03', weight: 13, height: 94 })]);
  });
});
