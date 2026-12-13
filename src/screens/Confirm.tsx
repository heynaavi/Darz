import { useEffect, useState } from 'react';
import { childById } from '../data/roster';
import { parseUtterance } from '../lib/parse';
import { namesAnother } from '../lib/flow';
import { fmt, sayAge, sayHeight, sayWeight, showAge } from '../lib/numbers';
import { listen, speak, beep, canListen, newToken, live, cancelVoice, hush, prefetchVoice } from '../lib/speech';
import { ChildFace, Icon, Orb, useScreenIn } from '../ui/bits';
import type { Draft, Field, Sink } from '../types';
import { useLang } from '../lib/store';
import { T, noteIn } from '../lib/lang';
import { t, nm, ageL } from '../lib/tx';
import { readBackParts } from '../lib/say';

/** Read-back: Darj says what it understood, then waits for "haan" or "nahi". Nothing is saved before that. */
/** "Note: khana kam kha raha hai", "likho ki bukhar tha": a note about the child, kept with the record. */
const NOTE_SAID = /^\s*(?:note|notes|नोट|likh(?:o|iye|ie)?\s+(?:ki|ke)|लिख(?:ो|िए|ें)\s+(?:कि|के))\s*[:,-]?\s*(.{3,})$/i;

export function Confirm({ draft, onYes, onCorrect, onFix, onNote, onCancel, setSink, read, past = [] }: {
  draft: Draft; read?(text: string): Promise<string>; onYes(): void; onCorrect(text: string): void; onFix(f: Field): void; onNote(text: string): void; onCancel(): void; setSink(s: Sink | null): void;
  /** Notes from her earlier visits with this child. */
  past?: string[];
}) {
  const ref = useScreenIn<HTMLDivElement>();
  const lang = useLang();
  const child = childById(draft.childId!);
  const [hl, setHl] = useState<'name' | Field | 'notes' | null>(null);
  const [mode, setMode] = useState<'speaking' | 'listening' | 'idle'>('speaking');
  const [loud, setLoud] = useState(false);
  const [heard, setHeard] = useState('');
  const [replay, setReplay] = useState(0);
  const [fixing, setFixing] = useState(false);
  const [noting, setNoting] = useState(false);
  /** Tap "add something": stop the read-back, listen once, and keep what she says as a note. */
  const takeNote = async () => {
    cancelVoice(); setSink(null); setHl(null); newToken();
    if (!canListen() || !navigator.onLine) return;
    setNoting(true); setMode('listening'); setHeard('');
    beep('start');
    const r = await listen(setHeard, setLoud, 15000).done;
    setNoting(false); setMode('idle');
    if (r.text.trim()) onNote(r.text.trim());
  };
  // Hindi shows the notes as she said them; Marathi and English show the same wording the read-back speaks.
  const notes = lang === 'hi' ? [...draft.notes, ...(draft.followUp ? [`अगली मुलाक़ात: ${draft.followUp}`] : [])] : draft.notes.map((n) => noteIn(lang, n));

  useEffect(() => {
    const t = newToken();
    // Set when a typed or sample reply arrives, so the spoken loop steps aside for it.
    let fed = false;
    const stale = () => !live(t) || fed;

    const reply = async (heardText: string, round: number) => {
      const said = NOTE_SAID.exec(heardText);
      if (said) return onNote(said[1].trim());
      // A reply the rules cannot use goes to the second reader first, when there is one.
      const text = read ? await read(heardText) : heardText;
      if (!live(t)) return;
      const p = parseUtterance(text);
      if (p.cancel) return onCancel();
      const other = namesAnother(text, draft);
      if (other && p.neg) return onCorrect(text);
      // Another child's sentence with no "no": this record is not confirmed yet, so ask for the yes again.
      if (other) { if (round < 1) return ask(round + 1); setMode('idle'); return; }
      if (p.weight !== undefined || p.height !== undefined) return onCorrect(text);
      if (p.mentioned.length) return onFix(p.mentioned[0]);
      if (p.yes && !p.neg) return onYes();
      if (p.neg) {
        fed = false;
        setMode('speaking');
        await speak(T[lang].whatWrong);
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
      const rb = readBackParts(draft, lang);
      const segs: [typeof hl, string][] = [['name', rb.name], ['weight', rb.weight], ['height', rb.height]];
      if (rb.notes) segs.push(['notes', rb.notes]);
      prefetchVoice([...segs.map((x) => x[1]), rb.ask]);
      for (const [h, line] of segs) {
        setHl(h);
        await speak(line);
        if (stale()) return;
      }
      setHl(null);
      await speak(rb.ask);
      if (stale()) return;
      await ask(0);
    })();
    return () => { setSink(null); cancelVoice(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay]);

  const tile = (f: Field, icon: string, label: string, value: number, unit: string, last: number | undefined) => (
    <button className={'tile' + (hl === f ? ' hl' : '')} onClick={() => onFix(f)} aria-label={`${label} ${fmt(value)} ${unit}, बदलने के लिए छुएँ`}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 700, color: 'var(--ink2)' }}>
        <Icon name={icon} size={22} weight={1.8} />{label}
        {draft.low.includes(f) && <span className="pill" style={{ marginLeft: 'auto', background: 'var(--soft)', padding: '2px 8px', fontSize: 12 }}>{t('पक्का?')}</span>}
      </span>
      <span className="big">{fmt(value)}</span>
      <span className="unit">{unit}</span>
      <span className="prev" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {last === undefined ? t('नया बच्चा') : <>{t('पिछले महीने')} {fmt(last)}</>}
        {last !== undefined && Math.abs(value - last) >= 0.05 && (
          <span className="pill" style={{ padding: '1px 7px', fontSize: 12.5, fontWeight: 700, background: value > last ? '#E4F3EA' : '#FBEFD9', color: value > last ? '#1E6B43' : '#8A5A00' }}>
            {value > last ? '+' : '−'}{fmt(Math.round(Math.abs(value - last) * 10) / 10)}
          </span>
        )}
      </span>
    </button>
  );

  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 24 }}>
        <div className="saybar">
          <Icon name="speaker" size={22} color="var(--brand)" weight={2} />
          <span style={{ flex: 1 }}>{mode === 'speaking' ? t('पढ़कर सुना रही हूँ') : t('जाँच लीजिए')}</span>
          <button className="press" onClick={() => { cancelVoice(); setReplay((r) => r + 1); }}>{t('फिर सुनाओ')}</button>
        </div>
      </div>

      <div className="scroll">
        <div className="pad" data-in style={{ paddingTop: 20, display: 'flex', alignItems: 'center', gap: 14 }}>
          <ChildFace id={child.id} sex={child.sex} size={56} />
          <div>
            <h1 style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.25, transition: 'color .25s', color: hl === 'name' ? 'var(--brand)' : 'var(--ink)' }}>{nm(child)}</h1>
            <span className="muted" style={{ fontSize: 16 }}>{ageL(child.ageMonths)} · {child.sex === 'F' ? t('लड़की') : t('लड़का')}</span>
          </div>
        </div>

        <div className="pad" data-in style={{ marginTop: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {tile('weight', 'scale', t('वज़न'), draft.weight!, t('किलो'), child.last.weight)}
          {tile('height', 'ruler', t('लंबाई'), draft.height!, t('सेमी'), child.last.height)}
        </div>

        {notes.length > 0 && (
          <div className="pad" data-in style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {notes.map((n) => <span key={n} className="chip" style={hl === 'notes' ? { background: 'var(--brand-tint)' } : undefined}>{n}</span>)}
          </div>
        )}
        {draft.heard && (
          <div className="heard" data-in>
            <span className="label" style={{ display: 'block', marginBottom: 2 }}>{t('आपने कहा')}</span>
            <q>{draft.heard}</q>
          </div>
        )}
        {past.length > 0 && (
          <div className="pad" data-in style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="label">{t('पिछली बार की बातें')}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{past.slice(-3).map((n) => <span key={n} className="chip" style={{ background: 'var(--soft)', color: 'var(--ink2)' }}>{n}</span>)}</div>
          </div>
        )}
        <div className="pad" data-in style={{ margin: '16px 0 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button className="notebtn press" onClick={takeNote} disabled={noting}>
            <Icon name="mic" size={20} color="var(--brand)" weight={2} />
            <span style={{ flex: 1, textAlign: 'left' }}>
              <span style={{ display: 'block', fontSize: 16.5, fontWeight: 700 }}>{noting ? t('सुन रही हूँ…') : t('बच्चे के बारे में कुछ जोड़ें')}</span>
              <span className="sub" style={{ display: 'block' }}>{noting && heard ? `“${heard}”` : t('जैसे: “खाना कम खा रहा है”')}</span>
            </span>
          </button>
          <span className="muted" style={{ fontSize: 15 }}>{t('नंबर ग़लत है? उसे छूकर सिर्फ़ वही दोबारा बोलिए।')}</span>
        </div>
      </div>

      <div className="sheet" data-in>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, minHeight: 36 }}>
          {mode === 'listening' && <Orb size={34} mode="listening" loud={loud} />}
          <span style={{ fontSize: 20, fontWeight: 700, textAlign: 'center' }}>
            {heard && mode !== 'speaking' ? `“${heard}”` : mode === 'listening' ? t('बोलिए: “हाँ” या “नहीं”') : mode === 'speaking' ? t('सुनिए…') : t('सही है?')}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
          <button className="btn ink" style={{ fontSize: 22, fontWeight: 800, minHeight: 66 }} onClick={onYes}><Icon name="check" color="#fff" weight={3} />{t('सही है')}</button>
          <button className="btn soft" style={{ fontSize: 20, minHeight: 66 }} onClick={() => { cancelVoice(); setSink(null); setHl(null); setMode('idle'); setHeard(''); setFixing(true); }}><Icon name="x" size={18} weight={3} />{t('ग़लत')}</button>
        </div>
        {fixing && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <button className="btn white" style={{ minHeight: 56, fontSize: 18 }} onClick={() => onFix('weight')}><Icon name="scale" size={20} />{t('वज़न बदलें')}</button>
            <button className="btn white" style={{ minHeight: 56, fontSize: 18 }} onClick={() => onFix('height')}><Icon name="ruler" size={20} />{t('लंबाई बदलें')}</button>
          </div>
        )}
      </div>
    </div>
  );
}
