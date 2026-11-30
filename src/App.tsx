import { useEffect, useRef, useState } from 'react';
import { ROSTER, childById } from './data/roster';
import { parseUtterance } from './lib/parse';
import { matchChild, pickCandidate } from './lib/match';
import { assess, checkValue } from './lib/growth';
import { store, today, useStore } from './lib/store';
import { cancelVoice, setSlow, beep } from './lib/speech';
import { emptyDraft, type Draft, type Field, type Sink, type View } from './types';
import { Home } from './screens/Home';
import { Listen } from './screens/Listen';
import { Confirm } from './screens/Confirm';
import { Result } from './screens/Result';
import { WhichChild, CheckValue } from './screens/Repair';
import { Summary, FormView } from './screens/Summary';
import { Profile } from './screens/Profile';
import { Panel } from './ui/Panel';

const FIELDS: Field[] = ['weight', 'height'];
const GIVE_UP_NAME = 'बच्चे का नाम समझ नहीं आया। सूची में से बच्चे को छू लीजिए।';
const GIVE_UP_FIELD = 'यह रिकॉर्ड अधूरा रहा, इसलिए सेव नहीं किया। बाद में फिर कोशिश कीजिए।';

/** Decides the next screen from what is known. This is the whole repair loop in one place. */
export function nextView(d: Draft): View {
  if (!d.childId) {
    if (d.candidates && d.candidates.length > 1) return { name: 'which', draft: d };
    if (d.tries.name >= 2) return { name: 'home', toast: GIVE_UP_NAME };
    return { name: 'listen', purpose: 'name', draft: d };
  }
  const child = childById(d.childId);
  // First question what was heard, then ask for what is missing.
  for (const f of FIELDS) {
    const v = d[f];
    if (v === undefined || d.accepted[f] === v) continue;
    if (!checkValue(child, f, v).ok) {
      if (d.tries.check >= 3) return { name: 'home', toast: GIVE_UP_FIELD };
      return { name: 'check', field: f, draft: d };
    }
  }
  for (const f of FIELDS) {
    if (d[f] !== undefined) continue;
    if (d.tries[f] >= 2) return { name: 'home', toast: GIVE_UP_FIELD };
    return { name: 'listen', purpose: f, draft: d };
  }
  return { name: 'confirm', draft: d };
}

const ageOf = (p: ReturnType<typeof parseUtterance>) => ({ months: p.ageYearsOnly === undefined ? p.ageMonths : undefined, yearsOnly: p.ageYearsOnly });

export default function App() {
  const [view, setView] = useState<View>({ name: 'home' });
  const [n, setN] = useState(0);
  const sink = useRef<Sink | null>(null);
  const s = useStore();
  const force = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('demo');

  useEffect(() => { setSlow(s.slow); }, [s.slow]);

  const go = (v: View) => { cancelVoice(); sink.current = null; setView(v); setN((x) => x + 1); };
  const advance = (d: Draft) => go(nextView(d));
  const setSink = (f: Sink | null) => { sink.current = f; };

  const onVisitText = (text: string, draft: Draft) => {
    const p = parseUtterance(text);
    if (p.cancel) return go({ name: 'home' });
    const d: Draft = { ...draft, notes: Array.from(new Set([...draft.notes, ...p.notes])), followUp: p.followUp ?? draft.followUp, low: p.low, tries: { ...draft.tries }, accepted: { ...draft.accepted } };
    if (!d.childId) {
      const m = matchChild(text, ROSTER, ageOf(p));
      if (m.child) d.childId = m.child.id;
      else if (m.candidates.length > 1) d.candidates = m.candidates.map((c) => c.id);
      else d.tries.name++;
    }
    if (p.weight !== undefined) d.weight = p.weight;
    if (p.height !== undefined) d.height = p.height;
    advance(d);
  };

  const onFieldText = (field: Field, text: string, draft: Draft) => {
    const p = parseUtterance(text, field);
    if (p.cancel) return go({ name: 'home' });
    const d: Draft = { ...draft, tries: { ...draft.tries }, accepted: { ...draft.accepted }, low: draft.low.filter((f) => f !== field) };
    const other: Field = field === 'weight' ? 'height' : 'weight';
    if (p[field] !== undefined) { d[field] = p[field]; delete d.accepted[field]; }
    else if (draft[field] === undefined) d.tries[field]++;
    if (p[other] !== undefined && p[field] !== undefined) d[other] = p[other];
    advance(d);
  };

  const onCheckText = (field: Field, text: string, draft: Draft) => {
    const p = parseUtterance(text, field);
    if (p.cancel) return go({ name: 'home' });
    const d: Draft = { ...draft, tries: { ...draft.tries, check: draft.tries.check + 1 }, accepted: { ...draft.accepted } };
    const v = p[field];
    if (v !== undefined) {
      // Said the same unusual number twice: she means it. Accept it rather than argue.
      if (Math.abs(v - draft[field]!) < 0.051) d.accepted[field] = v;
      d[field] = v;
    }
    advance(d);
  };

  const onWhichText = (text: string, draft: Draft) => {
    const p = parseUtterance(text);
    if (p.cancel) return go({ name: 'home' });
    const picked = pickCandidate(text, (draft.candidates || []).map(childById), ageOf(p));
    if (picked) return advance({ ...draft, childId: picked.id, candidates: undefined });
    const tries = { ...draft.tries, name: draft.tries.name + 1 };
    if (tries.name >= 3) return go({ name: 'home', toast: GIVE_UP_NAME });
    go({ name: 'which', draft: { ...draft, tries } });
  };

  const save = (d: Draft) => {
    const c = childById(d.childId!);
    const a = assess(c.sex, c.ageMonths, d.weight!, d.height!);
    if (!a) return go({ name: 'check', field: 'height', draft: d });
    store.save({ childId: c.id, date: today(), weight: d.weight!, height: d.height!, notes: d.notes, followUp: d.followUp, zone: a.zone, z: a.z, sd3: a.sd3, sd2: a.sd2, at: Date.now() });
    beep('ok');
    go({ name: 'result', childId: c.id });
  };

  const onCorrect = (text: string, draft: Draft) => {
    const p = parseUtterance(text);
    const d: Draft = { ...draft, accepted: { ...draft.accepted }, tries: { ...draft.tries }, low: draft.low };
    for (const f of FIELDS) if (p[f] !== undefined) { d[f] = p[f]; delete d.accepted[f]; d.low = d.low.filter((x) => x !== f); }
    advance(d);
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
      screen = <Home toast={view.toast} onSpeak={() => go({ name: 'listen', purpose: 'visit', draft: emptyDraft() })}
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
      screen = <Confirm draft={view.draft} setSink={setSink} onCancel={() => go({ name: 'home' })} onYes={() => save(view.draft)}
        onCorrect={(t) => onCorrect(t, view.draft)} onFix={(f) => go({ name: 'listen', purpose: f, draft: view.draft })} />;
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
