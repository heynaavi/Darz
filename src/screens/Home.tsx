import { useEffect } from 'react';
import { ROSTER, WORKER, childById, type Child } from '../data/roster';
import { usePhoneLine } from '../lib/phone';
import { useStore, todays, todayHi, today as todayKey } from '../lib/store';
import { ZONES } from '../lib/zones';
import { showAge, fmt } from '../lib/numbers';
import { speak, newToken, cancelVoice } from '../lib/speech';
import { ChildFace, WorkerFace, Icon, Orb, useScreenIn } from '../ui/bits';

export function Home({ toast, onSpeak, onChild, onDone, onProfile, onSummary }: {
  toast?: string; onSpeak(): void; onChild(c: Child): void; onDone(c: Child): void; onProfile(): void; onSummary(): void;
}) {
  const ref = useScreenIn<HTMLDivElement>();
  const s = useStore();
  const recs = todays(s);
  const done = ROSTER.filter((c) => recs.some((r) => r.childId === c.id));
  const left = ROSTER.filter((c) => !recs.some((r) => r.childId === c.id));
  const count = (z: string) => recs.filter((r) => r.zone === z).length;
  const { calls } = usePhoneLine();
  // Red-zone children she said she would refer tomorrow come first; otherwise the list's order.
  const owed = s.records.filter((r) => r.referral === 'tomorrow' && r.date < todayKey()).map((r) => r.childId);
  const next = left.find((c) => owed.includes(c.id)) ?? left[0];
  const queue = left.filter((c) => c !== next);

  useEffect(() => {
    if (!toast) return;
    newToken();
    speak(toast);
    return () => cancelVoice();
  }, [toast]);

  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 26, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button className="press" onClick={onProfile} aria-label="मेरी प्रोफ़ाइल" style={{ borderRadius: '50%', boxShadow: '0 0 0 2px #fff, 0 0 0 4px #D8D5F3' }}>
          <WorkerFace />
        </button>
        <div style={{ flex: 1 }}>
          <div className="sub">नमस्ते</div>
          <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>{WORKER.callHi}</div>
        </div>
        <span className="pill" style={{ background: '#fff', color: 'var(--ink2)', fontSize: 13, fontWeight: 600, boxShadow: 'var(--shadow-s)' }}>
          <Icon name="check" size={14} color="#2E8B57" weight={3} />फ़ोन में सेव
        </span>
      </div>

      {toast && <div className="toast" data-in role="status">{toast}</div>}

      <button className="card press pad" data-in onClick={onSummary} disabled={recs.length === 0}
        style={{ margin: '18px 22px 0', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left', cursor: recs.length ? 'pointer' : 'default' }}>
        <span className="label" style={{ fontWeight: 600 }}>आज का वज़न · {todayHi()}</span>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{ fontSize: 52, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.02em' }}>{done.length}</span>
          <span style={{ fontSize: 22, fontWeight: 600, color: 'var(--ink3)' }}>/ {ROSTER.length}</span>
          <span className="muted" style={{ fontSize: 17 }}>बच्चे हो गए</span>
        </span>
        <span style={{ height: 8, borderRadius: 4, background: '#ECE8DF', overflow: 'hidden', display: 'block' }}>
          <span style={{ display: 'block', height: 8, borderRadius: 4, background: 'var(--ink)', width: `${(done.length / ROSTER.length) * 100}%`, transition: 'width .5s cubic-bezier(.2,.8,.2,1)' }} />
        </span>
        {recs.length > 0 && (
          <span style={{ display: 'flex', gap: 16, fontSize: 14, fontWeight: 600, color: 'var(--ink2)', flexWrap: 'wrap' }}>
            {(['green', 'yellow', 'red'] as const).filter((z) => count(z) > 0).map((z) => (
              <span key={z} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i className="dot" style={{ background: ZONES[z].solid }} />{count(z)} {ZONES[z].label}</span>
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
                  <Icon name="call" size={16} weight={2} />{call.channel === 'phone' ? 'फ़ोन पर रिकॉर्ड हो रहा है' : 'टेस्ट कॉल चल रही है'}
                </span>
                <span className="name" style={{ display: 'block' }}>{c ? c.nameHi : 'नाम सुन रही हूँ…'}</span>
                {call.heard && <span className="sub" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>“{call.heard}”</span>}
              </span>
            </div>
          );
        })}
        {next && (
          <button className="card hero press" data-in onClick={() => onChild(next)} aria-label={`अगला बच्चा: ${next.nameHi}। छूकर बोलिए`}>
            <span className="label">{owed.includes(next.id) ? 'आज रेफ़र करना है' : 'अगला बच्चा'}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <ChildFace id={next.id} sex={next.sex} size={64} />
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 28, fontWeight: 800, lineHeight: 1.2 }}>{next.nameHi}</span>
                <span className="sub" style={{ display: 'block' }}>{showAge(next.ageMonths)} · पिछली बार {fmt(next.last.weight)} किलो, {fmt(next.last.height)} सेमी</span>
              </span>
            </span>
            <span className="heroask"><Icon name="mic" size={20} weight={2.2} />तौलकर वज़न और लंबाई बोलिए</span>
          </button>
        )}
        {queue.length > 0 && (
          <div data-in style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="label">फिर · {queue.length}</span>
            {queue.map((c) => (
              <button key={c.id} className="rowcard" onClick={() => onChild(c)}>
                <ChildFace id={c.id} sex={c.sex} size={42} />
                <span style={{ flex: 1 }}>
                  <span className="name" style={{ display: 'block' }}>{c.nameHi}</span>
                  <span className="sub" style={{ display: 'block' }}>{showAge(c.ageMonths)} · पिछली बार {fmt(c.last.weight)} किलो</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {done.length > 0 && (
          <div data-in style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="label">हो गए · {done.length}</span>
            {done.map((c) => {
              const r = recs.find((x) => x.childId === c.id)!;
              const z = ZONES[r.zone];
              return (
                <button key={c.id} className="rowcard" onClick={() => onDone(c)}>
                  <ChildFace id={c.id} sex={c.sex} size={42} />
                  <span style={{ flex: 1 }}>
                    <span className="name" style={{ display: 'block' }}>{c.nameHi}</span>
                    <span className="sub" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {fmt(r.weight)} किलो · {fmt(r.height)} सेमी
                      {r.via === 'phone' && <span className="pill" style={{ background: 'var(--brand-tint)', color: 'var(--brand-deep)', padding: '1px 8px', fontSize: 13 }}><Icon name="call" size={13} weight={2.2} />फ़ोन से</span>}
                    </span>
                  </span>
                  <span className="pill" style={{ background: z.tint, color: z.deep }}><i className="dot" style={{ background: z.solid }} />{z.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="fab-wrap" data-in>
        <button onClick={onSpeak} className="fab press" aria-label="छूकर बोलिए: नाम, वज़न, लंबाई एक साथ">
          <Orb size={60} mode="idle" />
          <span style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 21, fontWeight: 800, lineHeight: 1.2 }}>छूकर बोलिए</span>
            <span className="muted" style={{ fontSize: 14, lineHeight: 1.3 }}>नाम · वज़न · लंबाई, एक साथ</span>
          </span>
        </button>
      </div>
    </div>
  );
}
