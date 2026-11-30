import { useEffect, useState } from 'react';
import { childById } from '../data/roster';
import { HI_NUM, fmt, sayHeight, sayWeight, showAge } from '../lib/numbers';
import { listen, speak, beep, canListen, newToken, live, cancelVoice, hush } from '../lib/speech';
import { ChildFace, Icon, Orb, useScreenIn } from '../ui/bits';
import type { Draft, Field, Sink } from '../types';

function SayBar({ onReplay }: { onReplay(): void }) {
  return (
    <div className="saybar">
      <Icon name="speaker" size={22} color="var(--brand)" weight={2} />
      <span style={{ flex: 1 }}>पूछ रही हूँ</span>
      <button className="press" onClick={onReplay}>फिर सुनाओ</button>
    </div>
  );
}

/** Runs "say the question, then listen once" for the two repair screens. */
function useAsk(question: string, onText: (t: string) => void, setSink: (s: Sink | null) => void) {
  const [mode, setMode] = useState<'speaking' | 'listening' | 'idle'>('speaking');
  const [loud, setLoud] = useState(false);
  const [heard, setHeard] = useState('');
  const [round, setRound] = useState(0);
  useEffect(() => {
    const t = newToken();
    let fed = false;
    setSink((x) => { fed = true; hush(); setHeard(x); window.setTimeout(() => onText(x), 350); });
    (async () => {
      setMode('speaking');
      beep('warn');
      await speak(question);
      if (!live(t) || fed) return;
      if (!canListen() || !navigator.onLine) { setMode('idle'); return; }
      beep('start');
      setMode('listening');
      const r = await listen(setHeard, setLoud, 10000).done;
      if (!live(t) || fed) return;
      setMode('idle');
      if (r.text.trim()) onText(r.text);
    })();
    return () => { setSink(null); cancelVoice(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  return { mode, loud, heard, again: () => { cancelVoice(); setHeard(''); setRound((r) => r + 1); } };
}

/** Two children with nearly the same name: ask by age, never by spelling. */
export function WhichChild({ draft, onPick, onText, onCancel, setSink }: {
  draft: Draft; onPick(id: string): void; onText(t: string): void; onCancel(): void; setSink(s: Sink | null): void;
}) {
  const ref = useScreenIn<HTMLDivElement>();
  const kids = (draft.candidates || []).map(childById);
  const first = kids[0].nameHi.split(' ')[0];
  const tag = (months: number, sex: 'F' | 'M', spoken: boolean) => {
    const y = Math.floor(months / 12);
    const n = y ? y : months;
    return `${spoken ? HI_NUM[n] : n} ${y ? 'साल' : 'महीने'} ${sex === 'F' ? 'वाली' : 'वाला'}`;
  };
  const q = `इस नाम के ${HI_NUM[kids.length]} बच्चे हैं। ${kids[0].sex === 'F' ? 'कौन सी' : 'कौन सा'} ${first}? ` + kids.map((k) => tag(k.ageMonths, k.sex, true)).join(', या ') + '?';
  const { mode, loud, heard, again } = useAsk(q, onText, setSink);

  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 24 }}><SayBar onReplay={again} /></div>
      <div className="pad" data-in style={{ paddingTop: 24 }}>
        <h1 style={{ fontSize: 36, fontWeight: 800, lineHeight: 1.25 }}>{kids[0].sex === 'F' ? 'कौन सी' : 'कौन सा'} {first}?</h1>
        <span className="muted" style={{ fontSize: 18 }}>इस नाम के {kids.length} बच्चे हैं।</span>
      </div>
      <div className="scroll pad" style={{ paddingTop: 20, paddingBottom: 12, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {kids.map((k) => (
          <button key={k.id} data-in className="card press" onClick={() => onPick(k.id)} style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 16, width: '100%' }}>
            <ChildFace id={k.id} sex={k.sex} size={64} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 30, fontWeight: 800, lineHeight: 1.2 }}>{tag(k.ageMonths, k.sex, false)}</span>
              <span style={{ display: 'block', fontSize: 19, fontWeight: 600, lineHeight: 1.35 }}>{k.nameHi}</span>
              <span className="sub" style={{ display: 'block', fontSize: 15 }}>{showAge(k.ageMonths)} · पिछली बार {fmt(k.last.weight)} किलो</span>
            </span>
          </button>
        ))}
      </div>
      <div className="sheet" data-in style={{ alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 36 }}>
          {mode === 'listening' && <Orb size={34} mode="listening" loud={loud} />}
          <span style={{ fontSize: 20, fontWeight: 700 }}>{heard ? `“${heard}”` : mode === 'speaking' ? 'सुनिए…' : `बोलिए: “${tag(kids[0].ageMonths, kids[0].sex, true)}”`}</span>
        </div>
        <span className="muted" style={{ fontSize: 16 }}>या ऊपर सही बच्चे को छू लीजिए</span>
        <button className="muted press" style={{ minHeight: 44, fontSize: 16, fontWeight: 600 }} onClick={onCancel}>रद्द करें</button>
      </div>
    </div>
  );
}

/** A number that cannot be right is never saved. Show last month's, and ask for just that number again. */
export function CheckValue({ draft, field, onText, onSkip, setSink }: {
  draft: Draft; field: Field; onText(t: string): void; onSkip(): void; setSink(s: Sink | null): void;
}) {
  const ref = useScreenIn<HTMLDivElement>();
  const child = childById(draft.childId!);
  const heardValue = draft[field]!;
  const last = child.last[field];
  const isW = field === 'weight';
  const word = isW ? 'वज़न' : 'लंबाई';
  const unit = isW ? 'किलो' : 'सेमी';
  const say = isW ? sayWeight : sayHeight;
  const q = `पिछले महीने ${word} ${say(last)} था। आज ${say(heardValue)} सुन रही हूँ। सही ${word} बोलिए।`;
  const { mode, loud, heard, again } = useAsk(q, onText, setSink);
  const other = isW ? draft.height : draft.weight;

  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 24 }}><SayBar onReplay={again} /></div>
      <div className="scroll">
        <div className="pad" data-in style={{ paddingTop: 24, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="muted" style={{ fontSize: 17, fontWeight: 600 }}>{child.nameHi}</span>
          <h1 style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.25 }}>{word} दोबारा बोलिए</h1>
          <span className="muted" style={{ fontSize: 18, lineHeight: 1.45 }}>एक महीने में इतना फ़र्क़ नहीं होता। शायद मैंने ग़लत सुना।</span>
        </div>
        <div className="card" data-in style={{ margin: '20px 22px 0', padding: '18px 20px', display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 10 }}>
          <div>
            <div className="label" style={{ fontSize: 15 }}>पिछले महीने</div>
            <div style={{ fontSize: 52, fontWeight: 800, lineHeight: 1.1, letterSpacing: '-0.03em' }}>{fmt(last)}</div>
            <div className="muted" style={{ fontSize: 17, fontWeight: 600 }}>{unit}</div>
          </div>
          <Icon name="arrow" size={26} color="var(--ink3)" weight={2} />
          <div style={{ paddingLeft: 8 }}>
            <div className="label" style={{ fontSize: 15 }}>आज सुना</div>
            <div style={{ fontSize: 52, fontWeight: 800, lineHeight: 1.1, letterSpacing: '-0.03em', color: 'var(--ink3)', textDecoration: 'line-through', textDecorationThickness: 3 }}>{fmt(heardValue)}</div>
            <div className="muted" style={{ fontSize: 17, fontWeight: 600 }}>{unit} ?</div>
          </div>
        </div>
        <div className="rowcard" data-in style={{ margin: '14px 22px 12px', width: 'auto', padding: '12px 16px' }}>
          <Icon name="check" size={22} weight={2.6} />
          <span style={{ fontSize: 17, fontWeight: 600 }}>
            {other !== undefined ? `${isW ? 'लंबाई' : 'वज़न'} ठीक है: ${fmt(other)} ${isW ? 'सेमी' : 'किलो'}। ` : ''}अभी कुछ सेव नहीं किया।
          </span>
        </div>
      </div>
      <div className="dock" data-in>
        <button className="halo press" onClick={again} aria-label={`सिर्फ़ ${word} बोलिए`}><Orb mode={mode === 'listening' ? 'listening' : mode === 'speaking' ? 'busy' : 'idle'} loud={loud} /></button>
        <span style={{ marginTop: 12, fontSize: 22, fontWeight: 800, lineHeight: 1.25, textAlign: 'center' }}>{heard ? `“${heard}”` : `सिर्फ़ ${word} बोलिए`}</span>
        <button className="muted press" style={{ minHeight: 44, fontSize: 16, fontWeight: 600 }} onClick={onSkip}>अभी छोड़ दें, बाद में भरेंगे</button>
      </div>
    </div>
  );
}
