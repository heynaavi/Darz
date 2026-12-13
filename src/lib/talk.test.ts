import { describe, it, expect, beforeEach } from 'vitest';
import { handle, choose, startFor, snapshot, freshState, type IO, type Out, type TalkState } from './talk';
import { store, todays } from './store';
import { heardLang } from './lang';
import type { AgentReply } from './agent';

let asked: string[] = [];
const io = (reply: AgentReply | null = null): IO => ({
  lang: store.get().lang,
  read: async (t) => t,
  agent: async (t) => { asked.push(t); return reply; },
});
const rec = (id: string) => todays(store.get()).find((r) => r.childId === id);
const kinds = (o: Out) => o.items.map((i) => i.k);
/** Says several sentences in a row, as she would. */
async function say(lines: string[], st: TalkState = freshState(), reply: AgentReply | null = null): Promise<Out> {
  let o!: Out;
  for (const l of lines) { o = await handle(l, st, io(reply)); st = o.state; }
  return o;
}

/** A clean day: no records, no thread, and none of the children an earlier test added. */
const clean = () => { for (const c of store.get().added || []) store.removeChild(c.id); store.reset(); store.setLang('hi'); asked = []; };
beforeEach(clean);

describe('short spoken answers are acted on at once, in any of the three languages or a dialect', () => {
  const red = 'Pinky Devi, aath kilo teen sau, lambai chaurasi point paanch';
  for (const [line, want] of [['refer kar diya', 'done'], ['haan ji, bhej diya', 'done'], ['रेफर केलं', 'done'], ['referred', 'done'], ['kal', 'tomorrow'], ['उद्या', 'tomorrow'], ['tomorrow', 'tomorrow']] as const) {
    it(`"${line}" after a red zone notes the referral as ${want}`, async () => {
      await say([red, line]);
      expect(rec('c01')?.referral).toBe(want);
      expect(asked).toEqual([]);
    });
  }
  for (const yes of ['haan', 'hau', 'ho', 'haan ji', 'theek hai', 'हो', 'yes']) {
    it(`"${yes}" keeps a doubtful number`, async () => {
      await say(['Ravi, pandrah kilo, lambai tiranave', yes]);
      expect(rec('c03')?.weight, yes).toBe(15);
      expect(asked).not.toContain(yes);
    });
  }
});

describe('a visit the rules understand is saved at once', () => {
  it('saves Ravi without asking for a yes, and reads it back', async () => {
    const o = await say(['Ravi, baarah kilo aath sau, lambai tiranave']);
    expect(rec('c03')).toMatchObject({ weight: 12.8, height: 93, zone: 'green' });
    expect(kinds(o)).toEqual(['record']);
    expect(o.show).toEqual([]);
    expect(o.state.open).toBeNull();
    expect(o.state.last).toBe('c03');
    expect(o.tone).toBe('ok');
    expect(o.by).toBe('rules');
    expect(asked).toEqual([]);
    expect(o.say[0]).toContain('दर्ज कर लिया');
  });

  it('asks for the number that is missing, then saves', async () => {
    const a = await say(['Seema Kumari, nau kilo chaar sau']);
    expect(rec('c06')).toBeUndefined();
    expect(a.state.open).toMatchObject({ name: 'listen', purpose: 'height' });
    const b = await say(['sattasi'], a.state);
    expect(rec('c06')).toMatchObject({ weight: 9.4, height: 87 });
    expect(b.state.open).toBeNull();
  });

  it('a tapped child is asked for both numbers', async () => {
    const a = startFor('c07', freshState(), 'hi');
    expect(a.state.open).toMatchObject({ name: 'listen', purpose: 'visit' });
    await say(['nau kilo, lambai assi'], a.state);
    expect(rec('c07')).toMatchObject({ weight: 9, height: 80 });
  });
});

describe('a doubtful number is asked about before anything is saved', () => {
  it('15 kg for Ravi: asks, and takes the corrected number', async () => {
    const a = await say(['Ravi, pandrah kilo, lambai tiranave']);
    expect(rec('c03')).toBeUndefined();
    expect(a.state.open).toMatchObject({ name: 'check', field: 'weight' });
    expect(a.tone).toBe('warn');
    const b = await say(['nahi, baarah kilo aath sau'], a.state);
    expect(rec('c03')).toMatchObject({ weight: 12.8, height: 93 });
    expect(b.state.open).toBeNull();
  });

  it('two Pinkys: asks which, and a tap answers it', async () => {
    const a = await say(['Pinky, aath kilo teen sau, lambai chaurasi point paanch']);
    expect(a.state.open?.name).toBe('which');
    const b = choose('c01', a.state, 'hi');
    expect(rec('c01')).toMatchObject({ weight: 8.3, height: 84.5, zone: 'red' });
    expect(b.tone).toBe('warn');
    const c = await say(['refer kar diya'], b.state);
    expect(rec('c01')?.referral).toBe('done');
    expect(c.items[0]).toMatchObject({ k: 'note', tone: 'refer', status: 'done' });
  });
});

describe('she corrects by saying so', () => {
  it('"nahi, vajan terah kilo" changes the record just saved', async () => {
    const a = await say(['Ravi, baarah kilo aath sau, lambai tiranave']);
    const b = await say(['nahi, vajan terah kilo'], a.state);
    expect(rec('c03')).toMatchObject({ weight: 13, height: 93 });
    expect(b.items[0]).toMatchObject({ k: 'record', childId: 'c03', was: { weight: 12.8, height: 93 } });
    expect(b.say[0]).toContain('बदल दिया');
    expect(todays(store.get())).toHaveLength(1);
  });

  it('a bare "nahi" asks what is wrong', async () => {
    const a = await say(['Ravi, baarah kilo aath sau, lambai tiranave']);
    const b = await say(['nahi galat hai'], a.state);
    expect(b.state.open?.name).toBe('confirm');
    const c = await say(['lambai chauranave'], b.state);
    expect(rec('c03')).toMatchObject({ weight: 12.8, height: 94 });
    expect(c.state.open).toBeNull();
  });
});

describe('things that are not a visit', () => {
  it('a child who did not come is noted, not recorded', async () => {
    const o = await say(['Aman aaj nahi aaya']);
    expect(o.items[0]).toMatchObject({ k: 'note', tone: 'away', childId: 'c05' });
    expect(store.get().away.some((a) => a.childId === 'c05')).toBe(true);
    expect(rec('c05')).toBeUndefined();
  });

  it('"kitne baaki hain" is answered and leaves an open question open', async () => {
    const a = await say(['Ravi, pandrah kilo, lambai tiranave']);
    const b = await say(['kitne bacche baaki hain'], a.state);
    expect(b.items[0]).toMatchObject({ k: 'answer', kind: 'progress', done: 0 });
    expect(b.state.open?.name).toBe('check');
  });

  it('"bas, ho gaya" gives the summary and rests the microphone', async () => {
    const a = await say(['Ravi, baarah kilo aath sau, lambai tiranave']);
    const b = await say(['bas ho gaya'], a.state);
    expect(b.stop).toBe(true);
    expect(b.items[0]).toMatchObject({ k: 'answer', kind: 'summary', done: 1, zones: [1, 0, 0] });
  });

  it('changes language when asked', async () => {
    const o = await say(['English mein bolo']);
    expect(o.lang).toBe('en');
    expect(store.get().lang).toBe('en');
  });
});

describe('the agent takes what the rules cannot place', () => {
  it('two children in one sentence: both marked away', async () => {
    const o = await say(['Aman aur Neha aaj nahi aaye'], freshState(), { actions: [{ t: 'absent', child: 'c05' }, { t: 'absent', child: 'c12' }], say: '', steps: 1, ms: 1 });
    expect(asked).toHaveLength(1);
    expect(o.by).toBe('agent');
    expect(o.items.filter((i) => i.k === 'note')).toHaveLength(2);
    expect(store.get().away.map((a) => a.childId).sort()).toEqual(['c05', 'c12']);
  });

  it('a new child with numbers is added and recorded through the same checks', async () => {
    const reply: AgentReply = { actions: [
      { t: 'add', ref: 'new13', nameHi: 'मोहन यादव', nameEn: 'Mohan Yadav', sex: 'M', ageMonths: 24 },
      { t: 'visit', child: 'new13', weight: 9, height: 82 },
    ], say: '', steps: 2, ms: 1 };
    const o = await say(['Mohan Yadav naya baccha hai, do saal ka ladka, nau kilo, lambai bayasi'], freshState(), reply);
    const added = store.get().added || [];
    expect(added.map((c) => c.nameEn)).toEqual(['Mohan Yadav']);
    expect(kinds(o)).toEqual(['note', 'record']);
    expect(rec(added[0].id)).toMatchObject({ weight: 9, height: 82 });
  });

  it('a new child named right after another child was saved is never written over that child', async () => {
    const reply: AgentReply = { actions: [
      { t: 'add', ref: 'new13', nameHi: 'मोहन यादव', nameEn: 'Mohan Yadav', sex: 'M', ageMonths: 24 },
      { t: 'visit', child: 'new13', weight: 9, height: 82 },
    ], say: '', steps: 2, ms: 1 };
    for (const line of ['Mohan Yadav naya baccha hai, do saal ka ladka, nau kilo, lambai bayasi', 'naya baccha Mohan Yadav, nau kilo, lambai bayasi', 'Mohan Yadav, nau kilo, lambai bayasi']) {
      clean();
      const o = await say(['Ravi, baarah kilo aath sau, lambai tiranave', line], freshState(), reply);
      expect(rec('c03'), line).toMatchObject({ weight: 12.8, height: 93 });
      expect(asked, line).toEqual([line]);
      expect((store.get().added || []).map((c) => c.nameEn), line).toEqual(['Mohan Yadav']);
      expect(o.state.last, line).not.toBe('c03');
    }
  });

  it('and with no agent it is asked about, still not written over the last child', async () => {
    const o = await say(['Ravi, baarah kilo aath sau, lambai tiranave', 'Mohan Yadav, nau kilo, lambai bayasi']);
    expect(rec('c03')).toMatchObject({ weight: 12.8, height: 93 });
    expect(o.state.open).toMatchObject({ name: 'newchild' });
  });

  it('a correction with no name still changes the record just saved, in each language', async () => {
    for (const [line, want] of [['nahi, vajan terah kilo', 13], ['vajan galat likha, terah kilo tha', 13], ['नहीं, वज़न तेरह किलो', 13], ['no, weight thirteen kilos', 13], ['नाही, वजन तेरा किलो', 13]] as const) {
      clean();
      await say(['Ravi, baarah kilo aath sau, lambai tiranave', line]);
      expect(rec('c03')?.weight, line).toBe(want);
      expect(asked, line).toEqual([]);
    }
  });

  it("the agent's doubtful number is still asked about", async () => {
    const o = await say(['Ravi ka vajan shayad pandrah kilo aur lambai tiranave thi'], freshState(), { actions: [{ t: 'visit', child: 'c03', weight: 15, height: 93 }], say: '', steps: 1, ms: 1 });
    expect(rec('c03')).toBeUndefined();
    expect(o.state.open).toMatchObject({ name: 'check', field: 'weight' });
  });

  it('two visits, the first doubtful: the second waits its turn', async () => {
    const reply: AgentReply = { actions: [{ t: 'visit', child: 'c03', weight: 15, height: 93 }, { t: 'visit', child: 'c07', weight: 9, height: 80 }], say: '', steps: 1, ms: 1 };
    const a = await say(['Ravi pandrah kilo tiranave, aur Sonu nau kilo assi'], freshState(), reply);
    expect(a.state.open?.name).toBe('check');
    expect(a.state.queue).toHaveLength(1);
    expect(rec('c07')).toBeUndefined();
    const b = await say(['nahi, baarah kilo aath sau'], a.state);
    expect(rec('c03')?.weight).toBe(12.8);
    expect(rec('c07')).toMatchObject({ weight: 9, height: 80 });
    expect(b.state.queue).toHaveLength(0);
  });

  it("a number a child cannot have is dropped, the other is kept, and she is asked again", async () => {
    const a = await say(['सोनू, पंधरा किलो, उंची ऐंशी आहे'], freshState(), { actions: [{ t: 'visit', child: 'c07', weight: 15, height: 80 }], say: '', steps: 1, ms: 1 });
    expect(rec('c07')).toBeUndefined();
    expect(a.state.open).toMatchObject({ name: 'listen', purpose: 'weight' });
    expect(a.state.open && 'draft' in a.state.open && a.state.open.draft.height).toBe(80);
    await say(['नऊ किलो'], a.state);
    expect(rec('c07')).toMatchObject({ weight: 9, height: 80 });
  });

  it('an answer with no action is spoken and shown', async () => {
    const o = await say(['Khushi ka pichhle mahine vajan kitna tha'], freshState(), { actions: [], say: 'पिछले महीने खुशी का वज़न 10.5 किलो था।', steps: 1, ms: 1 });
    expect(kinds(o)).toEqual(['darz']);
    expect(o.say).toEqual(['पिछले महीने खुशी का वज़न 10.5 किलो था।']);
  });

  it('a record can be taken out', async () => {
    const a = await say(['Ravi, baarah kilo aath sau, lambai tiranave']);
    const b = await say(['Ravi ka record galti se likh diya, hata do'], a.state, { actions: [{ t: 'remove', child: 'c03' }], say: '', steps: 1, ms: 1 });
    expect(rec('c03')).toBeUndefined();
    expect(b.items[0]).toMatchObject({ k: 'note', tone: 'removed', childId: 'c03' });
    expect(b.state.last).toBeUndefined();
  });

  it('with no agent, a sentence nobody understands gets an example, and nothing is written', async () => {
    const o = await say(['aaj mausam bahut accha hai']);
    expect(asked).toHaveLength(1);
    expect(kinds(o)).toEqual(['darz']);
    expect(todays(store.get())).toHaveLength(0);
  });
});

describe('what the agent is shown', () => {
  it('has every child, today\'s record, and the last lines of the thread', async () => {
    const o = await say(['Ravi, baarah kilo aath sau, lambai tiranave']);
    store.push([{ k: 'said', text: 'Ravi, baarah kilo aath sau, lambai tiranave' }, ...o.items]);
    const s = snapshot('hi');
    expect(s.children.length).toBeGreaterThanOrEqual(12);
    expect(s.children.find((c) => c.id === 'c03')?.today).toMatchObject({ weight_kg: 12.8, height_cm: 93, zone: 'green' });
    expect(s.recent.map((r) => r.who)).toEqual(['worker', 'done']);
    expect(s.recent[1].text).toContain('Saved Ravi Kumar: 12.8 kg, 93 cm');
  });
});

describe('she never sets a language: Darz follows the one she speaks', () => {
  it('tells the three languages apart, and says nothing when a sentence does not show it', () => {
    expect(heardLang('How many children are left?')).toBe('en');
    expect(heardLang('Aman did not come today')).toBe('en');
    expect(heardLang('what did Gudiya weigh last month')).toBe('en');
    expect(heardLang('कितने बच्चे बाकी हैं?')).toBe('hi');
    expect(heardLang('Aman aaj nahi aaya')).toBe('hi');
    expect(heardLang('Ravi ka weight barah kilo aath sau hai')).toBe('hi');
    expect(heardLang('किती बाळं बाकी आहेत?')).toBe('mr');
    expect(heardLang('अमन आज आला नाही')).toBe('mr');
    expect(heardLang('रवी, बारा किलो आठशे, उंची चौऱ्याण्णव')).toBe('mr');
    // A name and numbers are every language at once.
    expect(heardLang('Ravi, 12.8 kilo, 94')).toBeUndefined();
    expect(heardLang('रवि 12 किलो 800')).toBeUndefined();
    expect(heardLang('haan')).toBeUndefined();
    // One borrowed word does not switch it.
    expect(heardLang('Ravi ka weight 12 kilo')).toBeUndefined();
  });

  it('answers an English question in English, then goes back to Hindi when she does', async () => {
    const a = await say(['How many children are left?']);
    expect(a.lang).toBe('en');
    expect(store.get().lang).toBe('en');
    expect(a.say[0]).toMatch(/left|children|done/i);
    const b = await say(['Ravi, twelve point eight kilos, height ninety-four'], a.state);
    expect(rec('c03')).toMatchObject({ weight: 12.8, height: 94 });
    expect(b.say[0]).toContain('Saved');
    const c = await say(['Aman aaj nahi aaya'], b.state);
    expect(c.lang).toBe('hi');
    expect(store.get().lang).toBe('hi');
    expect(c.say[0]).toMatch(/[\u0900-\u097F]/);
  });

  it('a Marathi visit is saved and read back in Marathi', async () => {
    const o = await say(['रवी, बारा किलो आठशे, उंची चौऱ्याण्णव']);
    expect(store.get().lang).toBe('mr');
    expect(rec('c03')).toMatchObject({ weight: 12.8, height: 94 });
    expect(o.say[0]).toContain('नोंद केली');
  });

  it('a sentence that does not show its language keeps the one she was using', async () => {
    await say(['How many children are left?']);
    const o = await say(['Sonu, 9 kilo, 80']);
    expect(store.get().lang).toBe('en');
    expect(o.lang).toBeUndefined();
    expect(o.say[0]).toContain('Saved');
  });

  it('follows the agent when only the agent could tell', async () => {
    const o = await say(['व्हाट्स गुड़िया लास्ट वेट'], freshState(), { actions: [], say: 'Gudiya weighed 12.2 kg last month.', steps: 1, ms: 1, lang: 'en' });
    expect(o.lang).toBe('en');
    expect(store.get().lang).toBe('en');
  });

  it('a tapped answer does not change it', async () => {
    store.setLang('en');
    const a = await say(['Ravi, 15 kilo, 93']);
    expect(a.state.open?.name).toBe('check');
    const b = await handle('nahi', a.state, { ...io(), auto: false });
    expect(store.get().lang).toBe('en');
    expect(b.lang).toBeUndefined();
  });
});
