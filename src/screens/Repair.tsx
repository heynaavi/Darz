import { useEffect, useRef, useState } from 'react';
import { parseUtterance } from '../lib/parse';
import { ageOf } from '../lib/flow';
import { sexOf } from '../lib/children';
import type { Lang } from '../lib/lang';
import { childById } from '../data/roster';
import { checkValue } from '../lib/growth';
import { HI_NUM, fmt, sayHeight, sayWeight, showAge } from '../lib/numbers';
import { listen, speak, beep, canListen, newToken, live, cancelVoice, hush } from '../lib/speech';
import { ChildFace, Icon, Orb, useScreenIn } from '../ui/bits';
import type { Draft, Field, Sink } from '../types';
import { useLang } from '../lib/store';
import { t, nm, firstNm, ageL, sureL, onlyL, otherFineL, sameNameL, sayThisL, tagL } from '../lib/tx';
import { whichLine, checkLine } from '../lib/say';

function SayBar({ onReplay }: { onReplay(): void }) {
  return (
    <div className="saybar">
      <Icon name="speaker" size={22} color="var(--brand)" weight={2} />
      <span style={{ flex: 1 }}>{t('पूछ रही हूँ')}</span>
      <button className="press" onClick={onReplay}>{t('फिर सुनाओ')}</button>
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
  const tag = (months: number | undefined, sex: 'F' | 'M', spoken: boolean) => {
    if (months === undefined) return sex === 'F' ? 'लड़की' : 'लड़का';
    const y = Math.floor(months / 12);
    const n = y ? y : months;
    return `${spoken ? HI_NUM[n] : n} ${y ? 'साल' : 'महीने'} ${sex === 'F' ? 'वाली' : 'वाला'}`;
  };
  const sameName = kids.every((k) => k.nameHi.split(' ')[0] === first);
  const q = !sameName ? 'किस बच्चे का रिकॉर्ड है? ' + kids.map((k) => k.nameHi).join(', या ') + '?' : `इस नाम के ${HI_NUM[kids.length]} बच्चे हैं। ${kids[0].sex === 'F' ? 'कौन सी' : 'कौन सा'} ${first}? ` + kids.map((k) => tag(k.ageMonths, k.sex, true)).join(', या ') + '?';
  const lang = useLang();
  const { mode, loud, heard, again } = useAsk(lang === 'hi' ? q : whichLine(draft, lang), onText, setSink);

  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 24 }}><SayBar onReplay={again} /></div>
      <div className="pad" data-in style={{ paddingTop: 24 }}>
        <h1 style={{ fontSize: 36, fontWeight: 800, lineHeight: 1.25 }}>{sameName ? `${kids[0].sex === 'F' ? t('कौन सी') : t('कौन सा')} ${firstNm(kids[0])}?` : t('कौन सा बच्चा?')}</h1>
        <span className="muted" style={{ fontSize: 18 }}>{sameName ? sameNameL(kids.length) : t('दो नाम सुनाई दिए।')}</span>
      </div>
      <div className="scroll pad" style={{ paddingTop: 20, paddingBottom: 12, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {kids.map((k) => (
          <button key={k.id} data-in className="card press" onClick={() => onPick(k.id)} style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 16, width: '100%' }}>
            <ChildFace id={k.id} sex={k.sex} size={64} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 30, fontWeight: 800, lineHeight: 1.2 }}>{sameName ? tagL(k.ageMonths, k.sex, tag(k.ageMonths, k.sex, false)) : firstNm(k)}</span>
              <span style={{ display: 'block', fontSize: 19, fontWeight: 600, lineHeight: 1.35 }}>{nm(k)}</span>
              <span className="sub" style={{ display: 'block', fontSize: 15 }}>{ageL(k.ageMonths)} · {t('पिछली बार')} {fmt(k.last.weight)} {t('किलो')}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="sheet" data-in style={{ alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 36 }}>
          {mode === 'listening' && <Orb size={34} mode="listening" loud={loud} />}
          <span style={{ fontSize: 20, fontWeight: 700 }}>{heard ? `“${heard}”` : mode === 'speaking' ? t('सुनिए…') : sayThisL(sameName ? tagL(kids[0].ageMonths, kids[0].sex, tag(kids[0].ageMonths, kids[0].sex, true)) : firstNm(kids[0]))}</span>
        </div>
        <span className="muted" style={{ fontSize: 16 }}>{t('या ऊपर सही बच्चे को छू लीजिए')}</span>
        <button className="muted press" style={{ minHeight: 44, fontSize: 16, fontWeight: 600 }} onClick={onCancel}>{t('रद्द करें')}</button>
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
  const word = isW ? t('वज़न') : t('लंबाई');
  const unit = isW ? t('किलो') : t('सेमी');
  const lang = useLang();
  const { mode, loud, heard, again } = useAsk(checkLine(draft, field, lang), onText, setSink);
  const otherField: Field = isW ? 'height' : 'weight';
  const otherRaw = draft[otherField];
  // The other number is called fine only when it is: the same check, or she has already kept it.
  const other = otherRaw !== undefined && (checkValue(child, otherField, otherRaw).ok || draft.accepted[otherField] === otherRaw) ? otherRaw : undefined;

  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 24 }}><SayBar onReplay={again} /></div>
      <div className="scroll">
        <div className="pad" data-in style={{ paddingTop: 24, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="muted" style={{ fontSize: 17, fontWeight: 600 }}>{nm(child)}</span>
          <h1 style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.25 }}>{sureL(word, fmt(heardValue), unit)}</h1>
          <span className="muted" style={{ fontSize: 18, lineHeight: 1.45 }}>{t('पिछले महीने से बहुत अलग है। सही है तो “हाँ” कहिए, नहीं तो सही नंबर बोलिए।')}</span>
        </div>
        <div className="card" data-in style={{ margin: '20px 22px 0', padding: '18px 20px', display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 10 }}>
          <div>
            <div className="label" style={{ fontSize: 15 }}>{t('पिछले महीने')}</div>
            <div style={{ fontSize: 52, fontWeight: 800, lineHeight: 1.1, letterSpacing: '-0.03em' }}>{fmt(last)}</div>
            <div className="muted" style={{ fontSize: 17, fontWeight: 600 }}>{unit}</div>
          </div>
          <Icon name="arrow" size={26} color="var(--ink3)" weight={2} />
          <div style={{ paddingLeft: 8 }}>
            <div className="label" style={{ fontSize: 15 }}>{t('आज सुना')}</div>
            <div style={{ fontSize: 52, fontWeight: 800, lineHeight: 1.1, letterSpacing: '-0.03em', color: 'var(--warn, #B7791F)' }}>{fmt(heardValue)}</div>
            <div className="muted" style={{ fontSize: 17, fontWeight: 600 }}>{unit} ?</div>
          </div>
        </div>
        <div className="rowcard" data-in style={{ margin: '14px 22px 12px', width: 'auto', padding: '12px 16px' }}>
          <Icon name="check" size={22} weight={2.6} />
          <span style={{ fontSize: 17, fontWeight: 600 }}>
            {other !== undefined ? otherFineL(isW ? t('लंबाई') : t('वज़न'), fmt(other), isW ? t('सेमी') : t('किलो')) : ''}{t('अभी कुछ सेव नहीं किया।')}
          </span>
        </div>
      </div>
      <div className="dock" data-in>
        <button className="halo press" onClick={again} aria-label={onlyL(word)}><Orb mode={mode === 'listening' ? 'listening' : mode === 'speaking' ? 'busy' : 'idle'} loud={loud} /></button>
        <span style={{ marginTop: 12, fontSize: 20, fontWeight: 800, lineHeight: 1.3, textAlign: 'center', minHeight: 52 }}>{heard ? `“${heard}”` : onlyL(word)}</span>
        <button className="btn ink press" style={{ marginTop: 10, width: '100%', minHeight: 56, fontSize: 18, fontWeight: 800 }} onClick={() => onText('haan')}>{t('हाँ, यही लिखो')} · {fmt(heardValue)} {unit}</button>
        <button className="muted press" style={{ minHeight: 44, fontSize: 16, fontWeight: 600 }} onClick={onSkip}>{t('अभी छोड़ दें, बाद में भरेंगे')}</button>
      </div>
    </div>
  );
}

const NEW_Q: Record<Lang, { first(name: string): string; sex: string; title: string; sub: string; wrong: string }> = {
  hi: { first: (n) => `${n}, यह नाम सूची में नहीं है। नया बच्चा जोड़ दूँ? लड़की है या लड़का?`, sex: 'लड़की है या लड़का?', title: 'नया बच्चा?', sub: 'यह नाम सूची में नहीं है। जोड़ना हो तो बताइए, लड़की है या लड़का।', wrong: 'नहीं, नाम गलत सुना' },
  mr: { first: (n) => `${n}, हे नाव यादीत नाही. नवीन बाळ जोडू? मुलगी आहे की मुलगा?`, sex: 'मुलगी आहे की मुलगा?', title: 'नवीन बाळ?', sub: 'हे नाव यादीत नाही. जोडायचं असेल तर सांगा, मुलगी की मुलगा.', wrong: 'नाही, नाव चुकीचं ऐकलं' },
  en: { first: (n) => `${n} is not on your list. Add as a new child? Girl or boy?`, sex: 'Girl or boy?', title: 'New child?', sub: 'This name is not on your list. To add the child, say girl or boy.', wrong: 'No, wrong name' },
};

/** She named a child who is on no list: offer to add the child, then carry on with what she already said. */
export function NewChild({ draft, onAdd, onNotNew, onCancel, setSink }: {
  draft: Draft; onAdd(name: string, sex: 'F' | 'M', ageMonths?: number): void; onNotNew(): void; onCancel(): void; setSink(s: Sink | null): void;
}) {
  const ref = useScreenIn<HTMLDivElement>();
  const lang = useLang();
  const L = NEW_Q[lang];
  const [name, setName] = useState(draft.newName || '');
  const [q, setQ] = useState(L.first(draft.newName || ''));
  const nameRef = useRef(name);
  nameRef.current = name;
  const asked = useRef(0);
  const add = (sex: 'F' | 'M', age?: number) => { const n = nameRef.current.trim(); if (n) onAdd(n, sex, age); };
  const onText = (text: string) => {
    const p = parseUtterance(text);
    const sex = sexOf(text);
    if (p.cancel) return onCancel();
    if (sex) {
      const a = ageOf(p);
      return add(sex, a.months ?? (a.yearsOnly !== undefined ? a.yearsOnly * 12 : undefined));
    }
    if (p.neg) return onNotNew();
    // A yes, or something else: ask just girl or boy, twice at most, then wait for a tap.
    if (asked.current++ < 2) { setQ(L.sex); again(); }
  };
  const { mode, loud, heard, again } = useAsk(q, onText, setSink);
  const weighed = [draft.weight !== undefined ? `${fmt(draft.weight)} ${t('किलो')}` : '', draft.height !== undefined ? `${fmt(draft.height)} ${t('सेमी')}` : ''].filter(Boolean).join(' · ');

  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 24 }}><SayBar onReplay={again} /></div>
      <div className="scroll">
        <div className="pad" data-in style={{ paddingTop: 24, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h1 style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.25 }}>{L.title}</h1>
          <span className="muted" style={{ fontSize: 18, lineHeight: 1.45 }}>{L.sub}</span>
        </div>
        <div className="card" data-in style={{ margin: '20px 22px 0', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="label">{t('नाम')}</span>
          <input className="field" style={{ fontSize: 24, fontWeight: 800, minHeight: 56 }} value={name} aria-label={t('नाम')} onChange={(e) => setName(e.target.value)} />
          {weighed && <span className="muted" style={{ fontSize: 16, fontWeight: 600 }}>{t('आज सुना')}: {weighed}</span>}
        </div>
      </div>
      <div className="dock" data-in>
        <button className="halo press" onClick={again} aria-label={L.sex}><Orb mode={mode === 'listening' ? 'listening' : mode === 'speaking' ? 'busy' : 'idle'} loud={loud} /></button>
        <span style={{ marginTop: 12, fontSize: 20, fontWeight: 800, lineHeight: 1.3, textAlign: 'center', minHeight: 26 }}>{heard ? `“${heard}”` : L.sex}</span>
        <div style={{ marginTop: 10, width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <button className="btn ink press" style={{ minHeight: 56, fontSize: 18, fontWeight: 800 }} disabled={!name.trim()} onClick={() => add('F')}>{t('लड़की')}</button>
          <button className="btn ink press" style={{ minHeight: 56, fontSize: 18, fontWeight: 800 }} disabled={!name.trim()} onClick={() => add('M')}>{t('लड़का')}</button>
        </div>
        <span style={{ display: 'flex', gap: 18 }}>
          <button className="muted press" style={{ minHeight: 44, fontSize: 16, fontWeight: 600 }} onClick={onNotNew}>{L.wrong}</button>
          <button className="muted press" style={{ minHeight: 44, fontSize: 16, fontWeight: 600 }} onClick={onCancel}>{t('रद्द करें')}</button>
        </span>
      </div>
    </div>
  );
}
