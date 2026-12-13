import { useEffect, useRef, useState } from 'react';
import { nextView, onVisit, onField, onCheck, onWhich, onCorrect, makeRecord, GIVE_UP_FIELD } from './lib/flow';
import { store, today, todays, useStore } from './lib/store';
import { dayOf, progressLine } from './lib/progress';
import { parseUtterance } from './lib/parse';
import { cancelVoice, setSlow, setSpeechLang, beep, setVoiceChoice, takeGuesses } from './lib/speech';
import { T, firstIn, wantsLang } from './lib/lang';
import { ROSTER, childById } from './data/roster';
import { already, toChild } from './lib/children';
import { emptyDraft, type Draft, type Field, type Sink, type View } from './types';
import { Home } from './screens/Home';
import { Listen } from './screens/Listen';
import { Confirm } from './screens/Confirm';
import { Result } from './screens/Result';
import { WhichChild, CheckValue, NewChild } from './screens/Repair';
import { Summary, FormView } from './screens/Summary';
import { Profile } from './screens/Profile';
import { AddChildren } from './screens/AddChildren';
import { Panel } from './ui/Panel';
import { understood } from './lib/reader';
import { secondRead } from './lib/phone';

export default function App() {
  const [view, setView] = useState<View>({ name: 'home' });
  const [n, setN] = useState(0);
  const sink = useRef<Sink | null>(null);
  const s = useStore();
  const force = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('demo');

  useEffect(() => { setSlow(s.slow); }, [s.slow]);
  // Set while rendering, not in an effect: the screen below speaks in its own first effect.
  setSpeechLang(s.lang);
  setVoiceChoice(s.voice);

  const gen = useRef(0);
  const go = (v: View) => {
    if (v.name === 'home') {
      if (v.absent) store.markAway(v.absent);
      // A visit left before it was saved, with a child and a number taken: keep it so she can finish it later.
      const d = 'draft' in view ? view.draft : undefined;
      if (d?.childId && (d.weight !== undefined || d.height !== undefined) && !todays(store.get()).some((r) => r.childId === d.childId))
        store.setPending({ childId: d.childId, weight: d.weight, height: d.height, notes: d.notes, date: today() });
    }
    cancelVoice(); sink.current = null; gen.current++; setView(v); setN((x) => x + 1);
  };
  /** Picks up a half-done visit where she left it. */
  const resume = () => {
    const p = store.get().pending;
    if (!p) return;
    store.setPending(undefined);
    go(nextView({ ...emptyDraft(p.childId), weight: p.weight, height: p.height, notes: p.notes }));
  };

  /** The rules go first. A sentence they cannot use is shown to the second reader, when the server has one. */
  // What the reader is told besides her words: the recogniser's other guesses, and what is known about this child.
  const notesFor = (v: View): string[] => {
    const id = 'draft' in v ? v.draft.childId : undefined;
    if (!id) return [];
    return [...store.get().records.filter((r) => r.childId === id).flatMap((r) => r.notes || []), ...('draft' in v ? v.draft.notes : [])];
  };
  const ask = (text: string, v: View) => secondRead(text, v, '', takeGuesses(), notesFor(v));
  const read = (text: string): Promise<string> => (understood(view, text) ? Promise.resolve(text) : ask(text, view));
  const withReader = (text: string, then: (t: string) => void) => {
    // "Marathi mein bolo": the language changes and the same screen asks its question again in it.
    const want = wantsLang(text);
    if (want) { store.setLang(want); setSpeechLang(want); return go(view); }
    if (understood(view, text)) return then(text);
    const at = gen.current;
    ask(text, view).then((t) => { if (gen.current === at) { saidAs.current = text; then(t); saidAs.current = null; } });
  };
  const advance = (d: Draft) => go(nextView(d));
  // When the second reader rewrote her sentence, the screen still shows her own words; the numbers show what was understood.
  const saidAs = useRef<string | null>(null);
  const own = (v: View): View => (saidAs.current && 'draft' in v ? { ...v, draft: { ...v.draft, heard: saidAs.current } } as View : v);
  const setSink = (f: Sink | null) => { sink.current = f; };

  const onVisitText = (text: string, draft: Draft) => {
    // "Kitne baaki hain?" before a child is named: say where the day stands.
    if (!draft.childId && parseUtterance(text).progress) return go({ name: 'home', line: progressLine(store.get().lang, dayOf(store.get())) });
    withReader(text, (t) => go(own(onVisit(t, draft, ROSTER, true))));
  };
  const onFieldText = (field: Field, text: string, draft: Draft) => withReader(text, (t) => go(own(onField(field, t, draft))));
  const onCheckText = (field: Field, text: string, draft: Draft) => withReader(text, (t) => go(own(onCheck(field, t, draft))));
  const onWhichText = (text: string, draft: Draft) => withReader(text, (t) => go(onWhich(t, draft)));
  const onCorrectText = (text: string, draft: Draft) => go(onCorrect(text, draft));

  const save = (d: Draft) => {
    const rec = makeRecord(d, today(), Date.now(), 'app');
    if (!rec) return go({ name: 'check', field: 'height', draft: d });
    store.save(rec);
    beep('ok');
    go({ name: 'result', childId: rec.childId });
  };

  /** A sample sentence always begins a fresh visit, whatever screen is showing. */
  const start = (text: string) => go({ name: 'listen', purpose: 'visit', draft: emptyDraft(), feed: text });

  /** Typed or sample text from the evaluator panel goes wherever a spoken sentence would have gone. */
  const feed = (text: string) => {
    if (text === '__home__') return go({ name: 'home' });
    if (sink.current) return sink.current(text);
    start(text);
  };

  let screen;
  switch (view.name) {
    case 'home':
      screen = <Home toast={view.line ? view.line : s.lang === 'hi' || !view.toast ? view.toast : view.absent ? T[s.lang].absent(firstIn(s.lang, childById(view.absent)), childById(view.absent).sex) : T[s.lang].giveUpField} onSpeak={() => go({ name: 'listen', purpose: 'visit', draft: emptyDraft() })}
        onChild={(c) => (s.pending?.childId === c.id ? resume() : go({ name: 'listen', purpose: 'visit', draft: emptyDraft(c.id) }))}
        onResume={resume} onDropPending={() => store.setPending(undefined)}
        onDone={(c) => go({ name: 'result', childId: c.id })}
        onProfile={() => go({ name: 'profile' })} onSummary={() => go({ name: 'summary' })} />;
      break;
    case 'listen': {
      const { purpose, draft } = view;
      screen = <Listen purpose={purpose} draft={draft} feed={view.feed} setSink={setSink} onCancel={() => go({ name: 'home' })}
        onText={(t) => (purpose === 'visit' || purpose === 'name' ? onVisitText(t, draft) : onFieldText(purpose, t, draft))} />;
      break;
    }
    case 'which':
      screen = <WhichChild draft={view.draft} setSink={setSink} onCancel={() => go({ name: 'home' })}
        onPick={(id) => advance({ ...view.draft, childId: id, candidates: undefined })} onText={(t) => onWhichText(t, view.draft)} />;
      break;
    case 'check':
      screen = <CheckValue draft={view.draft} field={view.field} setSink={setSink} onSkip={() => go({ name: 'home', toast: GIVE_UP_FIELD })}
        onText={(t) => onCheckText(view.field, t, view.draft)} />;
      break;
    case 'newchild': {
      const d = view.draft;
      screen = <NewChild draft={d} setSink={setSink} onCancel={() => go({ name: 'home' })}
        onNotNew={() => go({ name: 'listen', purpose: 'name', draft: { ...d, newName: undefined, tries: { ...d.tries, name: d.tries.name + 1 } } })}
        onAdd={(name, sex, ageMonths) => {
          const row = { key: 'new', nameHi: name, nameEn: name, sex, sexGuessed: false, ageMonths };
          const known = already(row);
          const c = known ?? toChild(row);
          if (!known) store.addChildren([c]);
          advance({ ...d, newName: undefined, childId: c.id });
        }} />;
      break;
    }
    case 'confirm':
      screen = <Confirm draft={view.draft} setSink={setSink} read={read} onCancel={() => go({ name: 'home' })} onYes={() => save(view.draft)}
        onCorrect={(t) => onCorrectText(t, view.draft)} onFix={(f) => go({ name: 'listen', purpose: f, draft: view.draft })}
        onNote={(n) => go({ name: 'confirm', draft: { ...view.draft, notes: Array.from(new Set([...view.draft.notes, n])) } })}
        past={store.get().records.filter((r) => r.childId === view.draft.childId && r.date !== today()).flatMap((r) => r.notes || [])} />;
      break;
    case 'result':
      screen = <Result childId={view.childId} setSink={setSink} onNext={() => go({ name: 'listen', purpose: 'visit', draft: emptyDraft() })}
        onDone={() => go({ name: 'summary' })} onVisit={(t) => onVisitText(t, emptyDraft())} />;
      break;
    case 'summary':
      screen = <Summary onBack={() => go({ name: 'home' })} onForm={() => go({ name: 'form' })} />;
      break;
    case 'form':
      screen = <FormView onBack={() => go({ name: 'summary' })} />;
      break;
    case 'profile':
      screen = <Profile onBack={() => go({ name: 'home' })} onChildren={() => go({ name: 'children' })} />;
      break;
    case 'children':
      screen = <AddChildren setSink={setSink} onBack={() => go({ name: 'profile' })} />;
      break;
  }

  return (
    <div className="stage">
      <main className="phone" key={n}>{screen}</main>
      <Panel feed={feed} start={start} force={force} />
    </div>
  );
}
