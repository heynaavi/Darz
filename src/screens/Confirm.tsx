import { useEffect, useState } from 'react';
import { childById } from '../data/roster';
import { parseUtterance } from '../lib/parse';
import { fmt, sayAge, sayHeight, sayWeight, showAge } from '../lib/numbers';
import { listen, speak, beep, canListen, newToken, live, cancelVoice, hush } from '../lib/speech';
import { ChildFace, Icon, Orb, useScreenIn } from '../ui/bits';
import type { Draft, Field, Sink } from '../types';

/** Read-back: Darj says what it understood, then waits for "haan" or "nahi". Nothing is saved before that. */
export function Confirm({ draft, onYes, onCorrect, onFix, onCancel, setSink }: {
  draft: Draft; onYes(): void; onCorrect(text: string): void; onFix(f: Field): void; onCancel(): void; setSink(s: Sink | null): void;
}) {
  const ref = useScreenIn<HTMLDivElement>();
  const child = childById(draft.childId!);
  const [hl, setHl] = useState<'name' | Field | 'notes' | null>(null);
  const [mode, setMode] = useState<'speaking' | 'listening' | 'idle'>('speaking');
  const [loud, setLoud] = useState(false);
  const [heard, setHeard] = useState('');
  const [replay, setReplay] = useState(0);
  const [fixing, setFixing] = useState(false);
  const notes = [...draft.notes, ...(draft.followUp ? [`अगली मुलाक़ात: ${draft.followUp}`] : [])];

  useEffect(() => {
    const t = newToken();
    // Set when a typed or sample reply arrives, so the spoken loop steps aside for it.
    let fed = false;
    const stale = () => !live(t) || fed;

    const reply = async (text: string, round: number) => {
      const p = parseUtterance(text);
      if (p.cancel) return onCancel();
      if (p.weight !== undefined || p.height !== undefined) return onCorrect(text);
      if (p.mentioned.length) return onFix(p.mentioned[0]);
      if (p.yes && !p.neg) return onYes();
      if (p.neg) {
        fed = false;
        setMode('speaking');
        await speak('क्या ग़लत है, वज़न या लंबाई?');
        if (stale()) return;
        return ask(0);
      }
      if (round < 1) return ask(round + 1);
      setMode('idle');
    };

    const ask = async (round: number): Promise<void> => {
      if (!canListen() || !navigator.onLine) { setMode('idle'); return; }
      beep('start');
      setMode('listening');
      setHeard('');
      const r = await listen(setHeard, setLoud, 9000).done;
      if (stale()) return;
      if (!r.text.trim()) {
        if (round < 1 && !r.error) return ask(round + 1);
        setMode('idle');
        return;
      }
      return reply(r.text, round);
    };

    setSink((x) => { fed = true; hush(); setHl(null); setHeard(x); reply(x, 1); });

    (async () => {
      setMode('speaking');
      const segs: [typeof hl, string][] = [
        ['name', `${child.nameHi}, ${sayAge(child.ageMonths)}।`],
        ['weight', `वज़न: ${sayWeight(draft.weight!)}।`],
        ['height', `लंबाई: ${sayHeight(draft.height!)}।`],
      ];
      if (draft.notes.length) segs.push(['notes', draft.notes.map((n) => n.replace(' · ', ', ').replace('ORS', 'ओ आर एस')).join('। ') + '।']);
      for (const [h, line] of segs) {
        setHl(h);
        await speak(line);
        if (stale()) return;
      }
      setHl(null);
      await speak('ठीक है?');
      if (stale()) return;
      await ask(0);
    })();
    return () => { setSink(null); cancelVoice(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay]);

  const tile = (f: Field, icon: string, label: string, value: number, unit: string, last: number) => (
    <button className={'tile' + (hl === f ? ' hl' : '')} onClick={() => onFix(f)} aria-label={`${label} ${fmt(value)} ${unit}, बदलने के लिए छुएँ`}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 700, color: 'var(--ink2)' }}>
        <Icon name={icon} size={22} weight={1.8} />{label}
        {draft.low.includes(f) && <span className="pill" style={{ marginLeft: 'auto', background: 'var(--soft)', padding: '2px 8px', fontSize: 12 }}>पक्का?</span>}
      </span>
      <span className="big">{fmt(value)}</span>
      <span className="unit">{unit}</span>
      <span className="prev">पिछले महीने {fmt(last)}</span>
    </button>
  );

  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 24 }}>
        <div className="saybar">
          <Icon name="speaker" size={22} color="var(--brand)" weight={2} />
          <span style={{ flex: 1 }}>{mode === 'speaking' ? 'पढ़कर सुना रही हूँ' : 'जाँच लीजिए'}</span>
          <button className="press" onClick={() => { cancelVoice(); setReplay((r) => r + 1); }}>फिर सुनाओ</button>
        </div>
      </div>

      <div className="scroll">
        <div className="pad" data-in style={{ paddingTop: 20, display: 'flex', alignItems: 'center', gap: 14 }}>
          <ChildFace id={child.id} sex={child.sex} size={56} />
          <div>
            <h1 style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.25, transition: 'color .25s', color: hl === 'name' ? 'var(--brand)' : 'var(--ink)' }}>{child.nameHi}</h1>
            <span className="muted" style={{ fontSize: 16 }}>{showAge(child.ageMonths)} · {child.sex === 'F' ? 'लड़की' : 'लड़का'}</span>
          </div>
        </div>

        <div className="pad" data-in style={{ marginTop: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {tile('weight', 'scale', 'वज़न', draft.weight!, 'किलो', child.last.weight)}
          {tile('height', 'ruler', 'लंबाई', draft.height!, 'सेमी', child.last.height)}
        </div>

        {notes.length > 0 && (
          <div className="pad" data-in style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {notes.map((n) => <span key={n} className="chip" style={hl === 'notes' ? { background: 'var(--brand-tint)' } : undefined}>{n}</span>)}
          </div>
        )}
        {draft.heard && (
          <div className="heard" data-in>
            <span className="label" style={{ display: 'block', marginBottom: 2 }}>आपने कहा</span>
            <q>{draft.heard}</q>
          </div>
        )}
        <p className="pad muted" data-in style={{ margin: '16px 0 12px', fontSize: 16 }}>नंबर ग़लत है? उसे छूकर सिर्फ़ वही दोबारा बोलिए।</p>
      </div>

      <div className="sheet" data-in>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, minHeight: 36 }}>
          {mode === 'listening' && <Orb size={34} mode="listening" loud={loud} />}
          <span style={{ fontSize: 20, fontWeight: 700, textAlign: 'center' }}>
            {heard && mode !== 'speaking' ? `“${heard}”` : mode === 'listening' ? 'बोलिए: “हाँ” या “नहीं”' : mode === 'speaking' ? 'सुनिए…' : 'सही है?'}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
          <button className="btn ink" style={{ fontSize: 22, fontWeight: 800, minHeight: 66 }} onClick={onYes}><Icon name="check" color="#fff" weight={3} />सही है</button>
          <button className="btn soft" style={{ fontSize: 20, minHeight: 66 }} onClick={() => { cancelVoice(); setSink(null); setHl(null); setMode('idle'); setHeard(''); setFixing(true); }}><Icon name="x" size={18} weight={3} />ग़लत</button>
        </div>
        {fixing && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <button className="btn white" style={{ minHeight: 56, fontSize: 18 }} onClick={() => onFix('weight')}><Icon name="scale" size={20} />वज़न बदलें</button>
            <button className="btn white" style={{ minHeight: 56, fontSize: 18 }} onClick={() => onFix('height')}><Icon name="ruler" size={20} />लंबाई बदलें</button>
          </div>
        )}
      </div>
    </div>
  );
}
