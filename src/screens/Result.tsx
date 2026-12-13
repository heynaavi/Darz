import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ROSTER, childById } from '../data/roster';
import { matchChild } from '../lib/match';
import { parseUtterance } from '../lib/parse';
import { fmt } from '../lib/numbers';
import { store, useStore, today } from '../lib/store';
import { dayOf } from '../lib/progress';
import { T } from '../lib/lang';
import { ZONES } from '../lib/zones';
import { gainLine, resultLine } from '../lib/say';
import { listen, speak, beep, buzz, canListen, newToken, live, cancelVoice, hush, prefetchVoice } from '../lib/speech';
import { ChildFace, Icon, Orb, reduceMotion, useScreenIn } from '../ui/bits';
import { lyingDown } from '../lib/growth';
import { t, nm, gainL, whoL, fromL, fineFromL } from '../lib/tx';
import type { Sink } from '../types';

/** The answer she weighed the child for: which zone, and what to do now. */
export function Result({ childId, onNext, onDone, onVisit, setSink }: {
  childId: string; onNext(): void; onDone(): void; onVisit(text: string): void; setSink(s: Sink | null): void;
}) {
  const ref = useScreenIn<HTMLDivElement>();
  const wash = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const s = useStore();
  const lang = s.lang;
  const rec = s.records.find((r) => r.childId === childId && r.date === today())!;
  const child = childById(childId);
  const z = ZONES[rec.zone];
  const [mode, setMode] = useState<'speaking' | 'listening' | 'idle'>('speaking');
  const [loud, setLoud] = useState(false);
  const first = child.nameHi.split(' ')[0];
  const gain = child.last.weight === undefined ? undefined : Math.round((rec.weight - child.last.weight) * 1000);

  // The bar is drawn from this child's own WHO lines, not fixed numbers.
  const lo = rec.sd3 - 1.2;
  const hi = rec.sd2 + 1.8;
  const pos = (kg: number) => Math.max(3, Math.min(97, ((kg - lo) / (hi - lo)) * 100));
  const p3 = pos(rec.sd3);
  const p2 = pos(rec.sd2);

  useLayoutEffect(() => {
    if (reduceMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(wash.current, { yPercent: -100 }, { yPercent: 0, duration: 0.55, ease: 'power2.out' });
      gsap.fromTo(marker.current, { left: '3%', autoAlpha: 0 }, { left: `${pos(rec.weight)}%`, autoAlpha: 1, duration: 0.8, delay: 0.35, ease: 'power3.out' });
    });
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = newToken();
    let fed = false;
    const act = (text: string) => {
      const p = parseUtterance(text);
      if (p.done) return onDone();
      if (p.next) return onNext();
      if (rec.zone === 'red' && !rec.referral && p.tomorrow) { store.setReferral(childId, 'tomorrow'); return; }
      if (rec.zone === 'red' && !rec.referral && p.yes) { store.setReferral(childId, 'done'); return; }
      // Anything else only counts if it names a child or gives a number: stray room noise must not start a visit.
      const m = matchChild(text, ROSTER);
      if (m.child || m.candidates.length || p.weight !== undefined || p.height !== undefined) return onVisit(text);
    };
    setSink((x) => { fed = true; hush(); act(x); });
    (async () => {
      beep(rec.zone === 'green' ? 'ok' : 'warn');
      if (rec.zone === 'red') buzz([120, 80, 120, 80, 240]);
      const said = lang === 'hi' ? [z.say(first), gainLine(child, rec.weight)].filter(Boolean).join(' ') : resultLine(rec, lang);
      prefetchVoice([said, T[lang].tailNext]);
      await speak(said);
      if (!live(t) || fed) return;
      await speak(T[lang].tailNext);
      if (!live(t) || fed) return;
      if (!canListen() || !navigator.onLine) { setMode('idle'); return; }
      beep('start');
      setMode('listening');
      const r = await listen(() => {}, setLoud, 8000).done;
      if (!live(t) || fed) return;
      setMode('idle');
      if (r.text.trim()) act(r.text);
    })();
    return () => { setSink(null); cancelVoice(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="screen" ref={ref} style={{ background: 'var(--paper)' }}>
      <div ref={wash} aria-hidden="true" style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, ${z.wash} 0%, rgba(247,245,240,0) 58%)`, pointerEvents: 'none' }} />
      <div className="scroll" style={{ position: 'relative' }}>
        <div className="pad" data-in style={{ paddingTop: 26, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span className="pill" style={{ background: '#fff', color: z.deep, fontSize: 15, padding: '6px 14px 6px 10px', boxShadow: 'var(--shadow-s)' }}>
            <i className="dot" style={{ background: z.solid, width: 12, height: 12 }} />{t(z.zoneName)}
          </span>
          <span className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600 }}>
            <Icon name={rec.via === 'phone' ? 'call' : 'check'} size={15} weight={2.8} />{rec.via === 'phone' ? t('फ़ोन से सेव हुआ') : t('सेव हो गया')} · {t('फ़ॉर्म भर गया')}
          </span>
        </div>

        <div className="pad" style={{ paddingTop: 24 }}>
          <div data-in style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <ChildFace id={child.id} sex={child.sex} size={44} plain />
            <span style={{ fontSize: 21, fontWeight: 700 }}>{nm(child)}</span>
          </div>
          <h1 data-in style={{ marginTop: 10, fontSize: 46, fontWeight: 800, lineHeight: 1.18, letterSpacing: '-0.01em', color: z.deep }}>{t(z.headline)}</h1>
          <div data-in style={{ fontSize: 18, fontWeight: 600, color: '#3A3D44' }}>{fmt(rec.weight)} {t('किलो')} · {fmt(rec.height)} {t('सेमी')}</div>
          {gain !== undefined && (
            <span data-in className="gain" style={gain > 0 ? { background: ZONES.green.tint, color: ZONES.green.deep } : { background: ZONES.yellow.tint, color: ZONES.yellow.deep }}>
              {gainL(gain)}
            </span>
          )}
        </div>

        <div className="pad" data-in style={{ paddingTop: 24 }}>
          <div style={{ position: 'relative', height: 34 }}>
            <div ref={marker} style={{ position: 'absolute', left: `${pos(rec.weight)}%`, top: 0, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <span style={{ padding: '2px 10px', borderRadius: 999, background: 'var(--ink)', color: '#fff', fontSize: 15, fontWeight: 700 }}>{fmt(rec.weight)}</span>
              <i style={{ width: 2, height: 8, background: 'var(--ink)' }} />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `${p3}fr ${p2 - p3}fr ${100 - p2}fr`, gap: 4 }}>
            {(['red', 'yellow', 'green'] as const).map((k) => <i key={k} style={{ height: 12, borderRadius: 6, background: rec.zone === k ? ZONES[k].solid : '#E3DED3' }} />)}
          </div>
          <div className="muted" style={{ display: 'grid', gridTemplateColumns: `${p3}fr ${p2 - p3}fr ${100 - p2}fr`, gap: 4, fontSize: 13, fontWeight: 600, marginTop: 6 }}>
            <span>{t('गंभीर')}</span>
            <span style={{ whiteSpace: 'nowrap' }}>{fromL(rec.sd3.toFixed(1))}</span>
            <span>{fineFromL(rec.sd2.toFixed(1))}</span>
          </div>
          <p className="muted" style={{ marginTop: 10, fontSize: 15, lineHeight: 1.45 }}>
            {whoL(fmt(rec.height), lyingDown(child.ageMonths, rec.height), child.sex === 'F', rec.sd3.toFixed(1), rec.sd2.toFixed(1))}
          </p>
        </div>

        <div className="card" data-in style={{ margin: '20px 22px 16px', padding: '18px 20px 20px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="label">{t('अब क्या करना है')}</span>
          <span style={{ fontSize: 27, fontWeight: 800, lineHeight: 1.3 }}>{t(z.action)}</span>
          <span className="muted" style={{ fontSize: 16, lineHeight: 1.45 }}>{t(z.sub)}</span>
          {rec.zone === 'red' && (rec.referral
            ? <span className="pill" style={{ marginTop: 12, alignSelf: 'flex-start', background: 'var(--soft)', fontSize: 16, padding: '8px 14px' }}>
                <Icon name="check" size={18} weight={2.8} />{rec.referral === 'done' ? t('रेफ़र कर दिया') : t('कल रेफ़र करना है')}
              </span>
            : <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button className="btn ink" style={{ minHeight: 56, fontSize: 18 }} onClick={() => store.setReferral(childId, 'done')}>{t('रेफ़र कर दिया')}</button>
                <button className="btn soft" style={{ minHeight: 56, fontSize: 18 }} onClick={() => store.setReferral(childId, 'tomorrow')}>{t('कल करूँगी')}</button>
              </div>)}
        </div>
      </div>

      {(() => {
        const day = dayOf(s);
        return (
          <div className="pad" data-in style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 4 }}>
            <span className="daystrip" style={{ gridTemplateColumns: `repeat(${ROSTER.length}, 1fr)` }} aria-hidden="true">
              {ROSTER.map((c) => {
                const r = s.records.find((x) => x.childId === c.id && x.date === today());
                return <i key={c.id} className={!r && day.away.includes(c) ? 'away' : undefined} style={r ? { background: ZONES[r.zone].solid } : undefined} />;
              })}
            </span>
            <span className="muted" style={{ fontSize: 14.5, fontWeight: 600 }}>
              {day.done.length}/{ROSTER.length} {t('बच्चे हो गए')}{day.next ? ` · ${t('अगला बच्चा')}: ${nm(day.next)}` : ''}
            </span>
          </div>
        );
      })()}
      <div className="bottom" data-in style={{ position: 'relative', display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, paddingTop: 8 }}>
        <button className="btn brand" style={{ minHeight: 66, fontWeight: 800 }} onClick={onNext}>
          {mode === 'listening' ? <Orb size={30} mode="listening" loud={loud} /> : <Icon name="mic" size={22} color="#fff" weight={2.2} />}{t('अगला बच्चा')}
        </button>
        <button className="btn white" style={{ minHeight: 66, fontSize: 20 }} onClick={onDone}>{t('बस')}</button>
      </div>
    </div>
  );
}
