import { useEffect } from 'react';
import { ROSTER, WORKER, childById, type Child } from '../data/roster';
import { usePhoneLine } from '../lib/phone';
import { useStore, todays, todayHi, today as todayKey } from '../lib/store';
import { ZONES } from '../lib/zones';
import { showAge, fmt } from '../lib/numbers';
import { speak, newToken, cancelVoice } from '../lib/speech';
import { t, nm, ageL, dateL } from '../lib/tx';
import { dayOf } from '../lib/progress';
import { ChildFace, WorkerFace, Icon, Orb, useScreenIn } from '../ui/bits';

export function Home({ toast, onSpeak, onChild, onDone, onProfile, onSummary, onResume, onDropPending }: {
  toast?: string; onSpeak(): void; onChild(c: Child): void; onDone(c: Child): void; onProfile(): void; onSummary(): void;
  onResume(): void; onDropPending(): void;
}) {
  const ref = useScreenIn<HTMLDivElement>();
  const s = useStore();
  const recs = todays(s);
  const { done, away, left, next, pending } = dayOf(s);
  const count = (z: string) => recs.filter((r) => r.zone === z).length;
  const { calls } = usePhoneLine();
  const owed = s.records.filter((r) => r.referral === 'tomorrow' && r.date < todayKey()).map((r) => r.childId);
  const queue = left.filter((c) => c !== next);
  const half = pending ? childById(pending.childId) : undefined;

  useEffect(() => {
    if (!toast) return;
    newToken();
    speak(toast);
    return () => cancelVoice();
  }, [toast]);

  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 26, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button className="press" onClick={onProfile} aria-label={t('मेरी प्रोफ़ाइल')} style={{ borderRadius: '50%', boxShadow: '0 0 0 2px #fff, 0 0 0 4px #D8D5F3' }}>
          <WorkerFace />
        </button>
        <div style={{ flex: 1 }}>
          <div className="sub">{t('नमस्ते')}</div>
          <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>{s.lang === 'en' ? `${WORKER.callEn} didi` : WORKER.callHi}</div>
        </div>
        <span className="pill" style={{ background: '#fff', color: 'var(--ink2)', fontSize: 13, fontWeight: 600, boxShadow: 'var(--shadow-s)' }}>
          <Icon name="check" size={14} color="#2E8B57" weight={3} />{t('फ़ोन में सेव')}
        </span>
      </div>

      {toast && <div className="toast" data-in role="status">{toast}</div>}

      <button className="card press pad" data-in onClick={onSummary} disabled={recs.length === 0}
        style={{ margin: '18px 22px 0', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left', cursor: recs.length ? 'pointer' : 'default' }}>
        <span className="label" style={{ fontWeight: 600 }}>{t('आज का वज़न')} · {dateL(todayHi())}</span>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{ fontSize: 52, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.02em' }}>{done.length}</span>
          <span style={{ fontSize: 22, fontWeight: 600, color: 'var(--ink3)' }}>/ {ROSTER.length}</span>
          <span className="muted" style={{ fontSize: 17 }}>{t('बच्चे हो गए')}</span>
          {away.length > 0 && <span className="muted" style={{ fontSize: 15, marginLeft: 'auto' }}>{away.length} {t('नहीं आए')}</span>}
        </span>
        <span className="daystrip" style={{ gridTemplateColumns: `repeat(${ROSTER.length}, 1fr)` }} aria-hidden="true">
          {ROSTER.map((c) => {
            const r = recs.find((x) => x.childId === c.id);
            const cls = r ? undefined : away.includes(c) ? 'away' : pending?.childId === c.id ? 'half' : undefined;
            return <i key={c.id} className={cls} style={r ? { background: ZONES[r.zone].solid } : undefined} />;
          })}
        </span>
        {recs.length > 0 && (
          <span style={{ display: 'flex', gap: 16, fontSize: 14, fontWeight: 600, color: 'var(--ink2)', flexWrap: 'wrap' }}>
            {(['green', 'yellow', 'red'] as const).filter((z) => count(z) > 0).map((z) => (
              <span key={z} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i className="dot" style={{ background: ZONES[z].solid }} />{count(z)} {t(ZONES[z].label)}</span>
            ))}
          </span>
        )}
      </button>

      <div className="scroll pad" style={{ paddingTop: 18, paddingBottom: 'calc(132px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {calls.map((call) => {
          const c = call.childId ? childById(call.childId) : undefined;
          return (
            <div key={call.id} className="card live" data-in role="status" aria-live="polite">
              <span className="livedot" aria-hidden="true" />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon name="call" size={16} weight={2} />{call.channel === 'phone' ? t('फ़ोन पर रिकॉर्ड हो रहा है') : t('टेस्ट कॉल चल रही है')}
                </span>
                <span className="name" style={{ display: 'block' }}>{c ? nm(c) : t('नाम सुन रही हूँ…')}</span>
                {call.heard && <span className="sub" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>“{call.heard}”</span>}
              </span>
            </div>
          );
        })}
        {half && pending && (
          <div className="card resume" data-in role="status">
            <span className="label" style={{ color: 'var(--warn-deep, #8A5A00)' }}>{t('अधूरा छोड़ा')}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <ChildFace id={half.id} sex={half.sex} size={44} />
              <span style={{ flex: 1 }}>
                <span className="name" style={{ display: 'block' }}>{nm(half)}</span>
                <span className="sub" style={{ display: 'block' }}>
                  {pending.weight !== undefined ? `${t('वज़न')} ${fmt(pending.weight)} ${t('किलो')}` : `${t('वज़न')} ${t('बाकी')}`} · {pending.height !== undefined ? `${t('लंबाई')} ${fmt(pending.height)} ${t('सेमी')}` : `${t('लंबाई')} ${t('बाकी')}`}
                </span>
              </span>
            </span>
            <span style={{ display: 'flex', gap: 10 }}>
              <button className="chip press" style={{ flex: 1, minHeight: 48, fontSize: 17, fontWeight: 800, background: 'var(--ink)', color: '#fff' }} onClick={onResume}>{t('यहीं से आगे')}</button>
              <button className="chip press" style={{ minHeight: 48, fontSize: 16 }} onClick={onDropPending}>{t('हटाएँ')}</button>
            </span>
          </div>
        )}
        {next && next.id !== pending?.childId && (
          <button className="card hero press" data-in onClick={() => onChild(next)} aria-label={`${t('अगला बच्चा')}: ${nm(next)}. ${t('छूकर बोलिए')}`}>
            <span className="label">{owed.includes(next.id) ? t('आज रेफ़र करना है') : t('अगला बच्चा')}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span className="face-ring"><ChildFace id={next.id} sex={next.sex} size={64} /></span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 28, fontWeight: 800, lineHeight: 1.2 }}>{nm(next)}</span>
                <span className="sub" style={{ display: 'block' }}>{ageL(next.ageMonths)} · {t('पिछली बार')} {fmt(next.last.weight)} {t('किलो')}, {fmt(next.last.height)} {t('सेमी')}</span>
              </span>
            </span>
            <span className="heroask"><Icon name="mic" size={20} weight={2.2} />{t('तौलकर वज़न और लंबाई बोलिए')}</span>
          </button>
        )}
        {queue.length > 0 && (
          <div data-in style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="label">{t('बाकी')} · {queue.length}</span>
            {queue.map((c) => (
              <button key={c.id} className="rowcard" onClick={() => onChild(c)}>
                <ChildFace id={c.id} sex={c.sex} size={42} />
                <span style={{ flex: 1 }}>
                  <span className="name" style={{ display: 'block' }}>{nm(c)}</span>
                  <span className="sub" style={{ display: 'block' }}>{ageL(c.ageMonths)} · {t('पिछली बार')} {fmt(c.last.weight)} {t('किलो')}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {away.length > 0 && (
          <div data-in style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="label">{t('आज नहीं आए')} · {away.length}</span>
            {away.map((c) => (
              <button key={c.id} className="rowcard" onClick={() => onChild(c)} style={{ opacity: 0.75 }}>
                <ChildFace id={c.id} sex={c.sex} size={42} />
                <span style={{ flex: 1 }}>
                  <span className="name" style={{ display: 'block' }}>{nm(c)}</span>
                  <span className="sub" style={{ display: 'block' }}>{t('आए तो छूकर दर्ज कीजिए')}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {done.length > 0 && (
          <div data-in style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="label">{t('हो गए')} · {done.length}</span>
            {done.map((c) => {
              const r = recs.find((x) => x.childId === c.id)!;
              const z = ZONES[r.zone];
              return (
                <button key={c.id} className="rowcard" onClick={() => onDone(c)}>
                  <ChildFace id={c.id} sex={c.sex} size={42} />
                  <span style={{ flex: 1 }}>
                    <span className="name" style={{ display: 'block' }}>{nm(c)}</span>
                    <span className="sub" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {fmt(r.weight)} {t('किलो')} · {fmt(r.height)} {t('सेमी')}
                      {r.via === 'phone' && <span className="pill" style={{ background: 'var(--brand-tint)', color: 'var(--brand-deep)', padding: '1px 8px', fontSize: 13 }}><Icon name="call" size={13} weight={2.2} />{t('फ़ोन से')}</span>}
                    </span>
                  </span>
                  <span className="pill" style={{ background: z.tint, color: z.deep }}><i className="dot" style={{ background: z.solid }} />{t(z.label)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="fab-wrap" data-in>
        <button onClick={onSpeak} className="fab press" aria-label={`${t('छूकर बोलिए')}: ${t('नाम · वज़न · लंबाई, एक साथ')}`}>
          <Orb size={60} mode="idle" />
          <span style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 21, fontWeight: 800, lineHeight: 1.2 }}>{t('छूकर बोलिए')}</span>
            <span className="muted" style={{ fontSize: 14, lineHeight: 1.3 }}>{t('नाम · वज़न · लंबाई, एक साथ')}</span>
          </span>
        </button>
      </div>
    </div>
  );
}
