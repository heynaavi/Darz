import { useEffect, useRef, useState } from 'react';
import { nextView, onVisit, onField, onCheck, onWhich, onCorrect, makeRecord, GIVE_UP_FIELD } from './lib/flow';
import { store, today, useStore } from './lib/store';
import { cancelVoice, setSlow, setSpeechLang, beep, setVoiceChoice } from './lib/speech';
import { T, firstIn, wantsLang } from './lib/lang';
import { childById } from './data/roster';
import { emptyDraft, type Draft, type Field, type Sink, type View } from './types';
import { Home } from './screens/Home';
import { Listen } from './screens/Listen';
import { Confirm } from './screens/Confirm';
import { Result } from './screens/Result';
import { WhichChild, CheckValue } from './screens/Repair';
import { Summary, FormView } from './screens/Summary';
import { Profile } from './screens/Profile';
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
  const go = (v: View) => { cancelVoice(); sink.current = null; gen.current++; setView(v); setN((x) => x + 1); };

  /** The rules go first. A sentence they cannot use is shown to the second reader, when the server has one. */
  const read = (text: string): Promise<string> => (understood(view, text) ? Promise.resolve(text) : secondRead(text, view));
  const withReader = (text: string, then: (t: string) => void) => {
    // "Marathi mein bolo": the language changes and the same screen asks its question again in it.
    const want = wantsLang(text);
    if (want) { store.setLang(want); setSpeechLang(want); return go(view); }
    if (understood(view, text)) return then(text);
    const at = gen.current;
    secondRead(text, view).then((t) => { if (gen.current === at) then(t); });
  };
  const advance = (d: Draft) => go(nextView(d));
  const setSink = (f: Sink | null) => { sink.current = f; };

  const onVisitText = (text: string, draft: Draft) => withReader(text, (t) => go(onVisit(t, draft)));
  const onFieldText = (field: Field, text: string, draft: Draft) => withReader(text, (t) => go(onField(field, t, draft)));
  const onCheckText = (field: Field, text: string, draft: Draft) => withReader(text, (t) => go(onCheck(field, t, draft)));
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
      screen = <Home toast={s.lang === 'hi' || !view.toast ? view.toast : view.absent ? T[s.lang].absent(firstIn(s.lang, childById(view.absent)), childById(view.absent).sex) : T[s.lang].giveUpField} onSpeak={() => go({ name: 'listen', purpose: 'visit', draft: emptyDraft() })}
        onChild={(c) => go({ name: 'listen', purpose: 'visit', draft: emptyDraft(c.id) })}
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
    case 'confirm':
      screen = <Confirm draft={view.draft} setSink={setSink} read={read} onCancel={() => go({ name: 'home' })} onYes={() => save(view.draft)}
        onCorrect={(t) => onCorrectText(t, view.draft)} onFix={(f) => go({ name: 'listen', purpose: f, draft: view.draft })} />;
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
      screen = <Profile onBack={() => go({ name: 'home' })} />;
      break;
  }

  return (
    <div className="stage">
      <main className="phone" key={n}>{screen}</main>
      <Panel feed={feed} start={start} force={force} />
    </div>
  );
}
