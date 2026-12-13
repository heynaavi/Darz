import { useEffect, useRef, useState } from 'react';
import { useStore } from './lib/store';
import { cancelVoice, setSlow, setSpeechLang, setVoiceChoice } from './lib/speech';
import { freshState, type TalkState } from './lib/talk';
import type { Sink } from './types';
import { Talk } from './screens/Talk';
import { Summary, FormView } from './screens/Summary';
import { Profile } from './screens/Profile';
import { AddChildren } from './screens/AddChildren';
import { Panel } from './ui/Panel';

/** The conversation is the app. The other four screens are places she goes to read or set something, and comes back from. */
type Screen = { name: 'talk'; feed?: string } | { name: 'summary' } | { name: 'form' } | { name: 'profile' } | { name: 'children' };

export default function App() {
  const [view, setView] = useState<Screen>({ name: 'talk' });
  const [n, setN] = useState(0);
  const sink = useRef<Sink | null>(null);
  // What the conversation was in the middle of, kept while she looks at another screen.
  const talk = useRef<TalkState>(freshState());
  const s = useStore();
  const q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const force = q.has('demo');
  // The evaluator panel is for people looking under the hood, not for her: only with ?eval (or ?demo) in the address.
  const evaluator = force || q.has('eval');

  useEffect(() => { setSlow(s.slow); }, [s.slow]);
  // Set while rendering, not in an effect: a screen may speak in its own first effect.
  setSpeechLang(s.lang);
  setVoiceChoice(s.voice);

  const go = (v: Screen) => { cancelVoice(); sink.current = null; setView(v); setN((x) => x + 1); };
  const setSink = (f: Sink | null) => { sink.current = f; };
  const home = () => go({ name: 'talk' });

  /** A sample sentence from the evaluator panel always goes to the conversation, whatever screen is showing. */
  const start = (text: string) => (view.name === 'talk' && sink.current ? sink.current(text) : go({ name: 'talk', feed: text }));
  /** Typed text from the evaluator panel goes wherever a spoken sentence would have gone. */
  const feed = (text: string) => {
    if (text === '__home__') { talk.current = freshState(); return home(); }
    if (sink.current) return sink.current(text);
    start(text);
  };

  let screen;
  switch (view.name) {
    case 'talk':
      screen = <Talk memo={talk} feed={view.feed} setSink={setSink} onProfile={() => go({ name: 'profile' })} onSummary={() => go({ name: 'summary' })} />;
      break;
    case 'summary':
      screen = <Summary onBack={home} onForm={() => go({ name: 'form' })} />;
      break;
    case 'form':
      screen = <FormView onBack={() => go({ name: 'summary' })} />;
      break;
    case 'profile':
      screen = <Profile onBack={home} onChildren={() => go({ name: 'children' })} />;
      break;
    case 'children':
      screen = <AddChildren setSink={setSink} onBack={() => go({ name: 'profile' })} />;
      break;
  }

  return (
    <div className="stage">
      <main className="phone" key={n}>{screen}</main>
      {evaluator && <Panel feed={feed} start={start} force={force} />}
    </div>
  );
}
