import { useEffect, useMemo, useRef, useState } from 'react';
import { ROSTER, childById } from '../data/roster';
import { parseUtterance } from '../lib/parse';
import { matchChild } from '../lib/match';
import { chooseBest } from '../lib/choose';
import { fmt } from '../lib/numbers';
import { checkValue } from '../lib/growth';
import { listen, speak, beep, pause, canListen, newToken, live, cancelVoice, type ListenHandle } from '../lib/speech';
import { Icon, Orb, Pop, useScreenIn } from '../ui/bits';
import type { Draft, Field, Sink } from '../types';
import { useLang } from '../lib/store';
import { t, nm } from '../lib/tx';
import { T, firstIn } from '../lib/lang';
import { askFor } from '../lib/say';

type Phase = 'prompt' | 'listening' | 'thinking' | 'retry' | 'denied' | 'nomic' | 'offline' | 'service' | 'hardware';

const TITLE: Record<string, string> = { visit: 'सुन रही हूँ…', name: 'नाम बोलिए', weight: 'सिर्फ़ वज़न बोलिए', height: 'सिर्फ़ लंबाई बोलिए' };

export function Listen({ purpose, draft, feed, onText, onCancel, setSink }: {
  purpose: 'visit' | 'name' | Field; draft: Draft; feed?: string; onText(t: string): void; onCancel(): void; setSink(s: Sink | null): void;
}) {
  const ref = useScreenIn<HTMLDivElement>();
  const lang = useLang();
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('prompt');
  const [loud, setLoud] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [typed, setTyped] = useState('');
  const handle = useRef<ListenHandle | null>(null);
  const child = draft.childId ? childById(draft.childId) : undefined;

  const finish = (t: string) => {
    setText(t);
    setPhase('thinking');
    window.setTimeout(() => onText(t), 420);
  };

  useEffect(() => {
    const t = newToken();
    setSink((x) => { cancelVoice(); finish(x); });
    (async () => {
      if (feed && attempt === 0) { finish(feed); return; }
      if (purpose !== 'visit') {
        const tries = purpose === 'name' ? draft.tries.name : draft.tries[purpose];
        await speak(askFor(purpose, tries > 0 || attempt > 0, lang, attempt === 0 ? draft : undefined));
        if (!live(t)) return;
      } else if (child && attempt === 0) {
        await speak(T[lang].bothFor(firstIn(lang, child)));
        if (!live(t)) return;
      }
      if (!canListen()) { setPhase('nomic'); return; }
      if (!navigator.onLine) { setPhase('offline'); return; }
      beep('start');
      // Let the start tone finish first: on a laptop the microphone hears the speakers.
      await pause(260);
      if (!live(t)) return;
      setPhase('listening');
      const hint = purpose === 'weight' || purpose === 'height' ? purpose : undefined;
      // When she is re-saying a number she has just corrected, take her words exactly as heard.
      const literal = hint !== undefined && draft[hint] !== undefined;
      const h = listen(setText, setLoud, 20000, literal ? undefined : (g) => chooseBest(g, { roster: ROSTER, child, hint }), () => setPhase('thinking'));
      handle.current = h;
      const r = await h.done;
      if (!live(t)) return;
      beep('stop');
      if (r.text.trim()) finish(r.text);
      else if (r.error === 'denied') setPhase('denied');
      else if (r.error === 'no-mic') setPhase('hardware');
      else if (r.error === 'network') setPhase(navigator.onLine ? 'service' : 'offline');
      else { setPhase('retry'); speak(T[lang].tapAgain); }
    })();
    return () => { setSink(null); cancelVoice(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // What has been understood so far, shown while she is still speaking.
  const seen = useMemo(() => {
    const hint = purpose === 'weight' || purpose === 'height' ? purpose : undefined;
    const p = parseUtterance(text, hint);
    const m = child ? { child } : matchChild(text, ROSTER, { months: p.ageYearsOnly === undefined ? p.ageMonths : undefined, yearsOnly: p.ageYearsOnly });
    return {
      kid: m.child,
      name: (m.child ? nm(m.child) : undefined) ?? (('candidates' in m && m.candidates.length > 1) ? m.candidates[0].nameHi.split(' ')[0] + '?' : undefined),
      weight: p.weight ?? (purpose === 'weight' ? undefined : draft.weight),
      height: p.height ?? (purpose === 'height' ? undefined : draft.height),
    };
  }, [text, child, draft, purpose]);

  // Each number beside last month's, as she speaks: a change a month cannot explain shows in amber at once.
  const versus = (f: Field, v?: number) => {
    if (v === undefined || !seen.kid || seen.kid.last[f] === undefined) return undefined;
    const d = Math.round((v - seen.kid.last[f]!) * (f === 'weight' ? 1000 : 10)) / (f === 'weight' ? 1000 : 10);
    const ok = checkValue(seen.kid, f, v).ok;
    const unit = f === 'weight' ? t('किलो') : t('सेमी');
    return { ok, text: `${t('पिछली बार')} ${fmt(seen.kid.last[f])} ${unit}${d === 0 ? '' : ` · ${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}`}` };
  };
  const rows: { key: 'name' | Field; icon: string; label: string; value?: string; vs?: { ok: boolean; text: string } }[] = [
    { key: 'name', icon: 'user', label: t('नाम'), value: seen.name },
    { key: 'weight', icon: 'scale', label: t('वज़न'), value: seen.weight !== undefined ? `${fmt(seen.weight)} ${t('किलो')}` : undefined, vs: versus('weight', seen.weight) },
    { key: 'height', icon: 'ruler', label: t('लंबाई'), value: seen.height !== undefined ? `${fmt(seen.height)} ${t('सेमी')}` : undefined, vs: versus('height', seen.height) },
  ];
  const waiting = phase === 'listening' || phase === 'prompt';
  const stuck = phase === 'retry' || phase === 'denied' || phase === 'nomic' || phase === 'offline' || phase === 'service' || phase === 'hardware';
  const HELP: Partial<Record<Phase, string>> = {
    retry: t('आवाज़ साफ़ नहीं आई। बटन छूकर फिर बोलिए, या नीचे लिखकर बताइए।'),
    service: t('यह ब्राउज़र अभी सुन नहीं पा रहा। Chrome में खोलिए, या नीचे लिखकर बताइए।'),
    hardware: t('माइक नहीं मिला। फ़ोन या कंप्यूटर की सेटिंग में इस ब्राउज़र को माइक की इजाज़त दीजिए, या नीचे लिखकर बताइए।'),
    denied: t('माइक की इजाज़त नहीं मिली। ब्राउज़र में माइक चालू कीजिए, या नीचे लिखकर बताइए।'),
    nomic: t('इस ब्राउज़र में सुनना नहीं चलता। Chrome में खोलिए, या नीचे लिखकर बताइए।'),
    offline: t('नेटवर्क नहीं है, इसलिए अभी सुन नहीं सकती। नीचे लिखकर बताइए।'),
  };

  return (
    <div className="screen" ref={ref} style={{ background: 'linear-gradient(180deg, #ECEBFA 0%, #F7F5F0 46%)' }}>
      <div className="pad" data-in style={{ paddingTop: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button className="chipbtn press" onClick={onCancel}><Icon name="x" size={18} weight={2.2} />{t('रद्द करें')}</button>
        {child && <span className="muted" style={{ fontSize: 15, fontWeight: 600 }}>{nm(child)}</span>}
      </div>

      <div className="pad" data-in style={{ paddingTop: 26, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <Orb size={112} mode={phase === 'listening' ? 'listening' : phase === 'thinking' || phase === 'prompt' ? 'busy' : 'idle'} loud={loud} />
        <h1 style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.3, textAlign: 'center' }}>
          {phase === 'thinking' ? t('समझ रही हूँ…') : phase === 'prompt' ? t('बता रही हूँ…') : stuck ? t('फिर कोशिश करें') : t(TITLE[purpose])}
        </h1>
      </div>

      <p className="pad" aria-live="polite" style={{ marginTop: 8, minHeight: 96, fontSize: 23, lineHeight: 1.45, fontWeight: 600, textAlign: 'center' }}>
        {text ? `“${text}${waiting ? '…' : '”'}` : <span className="muted" style={{ fontSize: 17 }}>{stuck ? HELP[phase] : draft.dropped && draft.dropped.field === purpose ? <span style={{ color: 'var(--warn, #B7791F)', fontWeight: 700 }}><s>{fmt(draft.dropped.value)} {purpose === 'weight' ? t('किलो') : t('सेमी')}</s> · {t('यह हो नहीं सकता, फिर बोलिए')}</span> : purpose === 'visit' && !child ? t('जैसे: “पिंकी देवी, आठ किलो तीन सौ ग्राम, लंबाई चौरासी”') : ''}</span>}
      </p>

      <div className="card" data-in style={{ margin: '8px 22px 0' }}>
        {rows.map((r, i) => {
          const active = purpose === r.key || (purpose === 'visit' && r.value === undefined);
          const tone = r.value === undefined && active && waiting ? 'var(--brand)' : 'var(--ink2)';
          return (
            <div key={r.key}>
              {i > 0 && <div className="hr" />}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px' }}>
                <Icon name={r.icon} color={tone} weight={1.8} />
                <span style={{ fontSize: 16, fontWeight: 600, color: tone, width: 56 }}>{r.label}</span>
                <span style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <span style={{ fontSize: r.value ? 21 : 17, fontWeight: r.value ? 700 : 500, color: r.value ? (r.vs && !r.vs.ok ? 'var(--warn, #B7791F)' : 'var(--ink)') : tone }}>
                    {r.value ?? (active && waiting ? t('सुन रही हूँ…') : '—')}
                  </span>
                  {r.vs && <span style={{ fontSize: 13.5, fontWeight: 600, color: r.vs.ok ? 'var(--ink3)' : 'var(--warn, #B7791F)' }}>{r.vs.text}{r.vs.ok ? '' : ` · ${t('पक्का करेंगे')}`}</span>}
                </span>
                {r.value
                  ? <Pop show><span style={{ width: 26, height: 26, borderRadius: '50%', background: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={14} color="#fff" weight={3.2} /></span></Pop>
                  : <span style={{ width: 26, height: 26, borderRadius: '50%', border: '2px dashed #B9B6E6' }} />}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grow" />

      <div className="bottom" data-in style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {stuck && (
          <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) finish(typed.trim()); }} style={{ display: 'flex', gap: 8 }}>
            <input className="field" id="darz-typed" name="visit" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('यहाँ लिखिए…')} aria-label={t('लिखकर बताइए')} />
            <button className="btn ink" style={{ minHeight: 52, fontSize: 17 }}>{t('भेजें')}</button>
          </form>
        )}
        {phase === 'listening' && <span className="muted" style={{ fontSize: 16, textAlign: 'center' }}>{t('चुप होते ही अपने आप रुक जाएगा')}</span>}
        {phase === 'listening'
          ? <button className="btn ink" onClick={() => handle.current?.stop()}><span style={{ width: 16, height: 16, borderRadius: 4, background: '#fff' }} />{t('बोलना पूरा')}</button>
          : stuck && phase !== 'nomic'
            ? <button className="btn brand" onClick={() => { setText(''); setAttempt((a) => a + 1); }}><Icon name="mic" color="#fff" weight={2.2} />{t('फिर बोलिए')}</button>
            : <div style={{ minHeight: 64 }} />}
      </div>
    </div>
  );
}
