import { useEffect } from 'react';
import { ROSTER, WORKER, childById } from '../data/roster';
import { HI_NUM, fmt, showAge } from '../lib/numbers';
import { useStore, todays, todayHi, inDaysHi } from '../lib/store';
import { ZONES } from '../lib/zones';
import { speak, newToken, cancelVoice } from '../lib/speech';
import { ChildFace, Icon, useScreenIn } from '../ui/bits';

export function Summary({ onBack, onForm }: { onBack(): void; onForm(): void }) {
  const ref = useScreenIn<HTMLDivElement>();
  const recs = todays(useStore());
  const n = (z: string) => recs.filter((r) => r.zone === z).length;
  const watch = recs.filter((r) => r.zone !== 'green').sort((a, b) => (a.zone === 'red' ? -1 : 1) - (b.zone === 'red' ? -1 : 1));
  const line = `आज ${HI_NUM[recs.length] ?? recs.length} बच्चे तौले गए। ${HI_NUM[n('green')]} ठीक, ${HI_NUM[n('yellow')]} का वज़न कम, ${HI_NUM[n('red')]} गंभीर।`;
  const say = () => { cancelVoice(); newToken(); speak(line); };
  useEffect(() => { newToken(); speak(line); return () => cancelVoice(); /* eslint-disable-next-line */ }, []);

  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 28 }}>
        <span className="label" style={{ fontWeight: 600 }}>{todayHi()} · {WORKER.centreHi}</span>
        <h1 style={{ marginTop: 4, fontSize: 32, fontWeight: 800, lineHeight: 1.25 }}>{recs.length === ROSTER.length ? 'आज का काम पूरा' : 'आज अब तक'}</h1>
        <span className="muted" style={{ fontSize: 17 }}>{recs.length} बच्चे तौले गए · {ROSTER.length - recs.length} बाकी</span>
      </div>

      <div className="scroll">
        <div className="card" data-in style={{ margin: '18px 22px 0', padding: '16px 8px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr' }}>
          {(['green', 'yellow', 'red'] as const).map((z, i) => (
            <div key={z} style={{ padding: '0 12px', borderLeft: i ? '1px solid var(--line)' : 0 }}>
              <div style={{ fontSize: 44, fontWeight: 800, lineHeight: 1.05, letterSpacing: '-0.02em' }}>{n(z)}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 700, color: ZONES[z].deep }}><i className="dot" style={{ background: ZONES[z].solid, width: 10, height: 10 }} />{ZONES[z].label}</div>
            </div>
          ))}
        </div>

        {watch.length > 0 && (
          <div className="pad" data-in style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="label">इन पर ध्यान देना है</span>
            <div className="card" style={{ borderRadius: 22, boxShadow: 'var(--shadow-s)' }}>
              {watch.map((r, i) => {
                const c = childById(r.childId);
                const todo = r.zone === 'red'
                  ? (r.referral === 'done' ? 'NRC रेफ़र कर दिया' : r.referral === 'tomorrow' ? 'कल NRC रेफ़र करना है' : 'NRC रेफ़र करना बाकी है')
                  : `${inDaysHi(15)} को दोबारा तौलना है`;
                return (
                  <div key={r.childId}>
                    {i > 0 && <div className="hr" style={{ margin: '0 14px' }} />}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px' }}>
                      <ChildFace id={c.id} sex={c.sex} size={42} />
                      <div style={{ flex: 1 }}>
                        <div className="name" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{c.nameHi}<i className="dot" style={{ background: ZONES[r.zone].solid, width: 10, height: 10 }} /></div>
                        <div className="sub" style={{ fontSize: 15 }}>{todo}</div>
                      </div>
                      {r.referral === 'done' && <Icon name="check" size={22} weight={2.8} />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="card" data-in style={{ margin: '18px 22px 16px', borderRadius: 22, boxShadow: 'var(--shadow-s)' }}>
          <button className="press" onClick={onForm} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px', width: '100%' }}>
            <Icon name="form" weight={1.8} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 18, fontWeight: 700, lineHeight: 1.3 }}>फ़ॉर्म भर गया</span>
              <span className="sub" style={{ display: 'block', fontSize: 15 }}>{recs.length} बच्चों का रिकॉर्ड</span>
            </span>
            <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--brand)' }}>देखें</span>
          </button>
          <div className="hr" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px' }}>
            <Icon name="phone" weight={1.8} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 18, fontWeight: 700, lineHeight: 1.3 }}>फ़ोन में सेव है</span>
              <span className="sub" style={{ display: 'block', fontSize: 15 }}>नेटवर्क न हो तब भी रिकॉर्ड नहीं खोता</span>
            </span>
          </div>
        </div>
      </div>

      <div className="bottom" data-in style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, paddingTop: 8 }}>
        <button className="btn white" onClick={say}><Icon name="speaker" size={22} weight={2} />सुनाओ</button>
        <button className="btn ink" style={{ fontWeight: 800 }} onClick={onBack}>ठीक है</button>
      </div>
    </div>
  );
}

/** A stand-in for the government app's growth-monitoring form, showing what Darj filled in. */
export function FormView({ onBack }: { onBack(): void }) {
  const ref = useScreenIn<HTMLDivElement>();
  const recs = todays(useStore());
  return (
    <div className="screen" ref={ref}>
      <div className="pad" data-in style={{ paddingTop: 24, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button className="round press" onClick={onBack} aria-label="वापस"><Icon name="back" size={22} weight={2.4} /></button>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.25 }}>वृद्धि निगरानी फ़ॉर्म</h1>
          <span className="sub">Growth Monitoring · {todayHi()}</span>
        </div>
      </div>
      <div className="scroll pad" style={{ paddingTop: 16, paddingBottom: 20 }}>
        <div className="note" data-in>यह सरकारी ऐप के फ़ॉर्म की नक़ल है। दर्ज ने इसे आपकी आवाज़ से भरा है, आपने कुछ टाइप नहीं किया।</div>
        <div className="card" data-in style={{ marginTop: 14, padding: '6px 10px 10px', borderRadius: 20 }}>
          <table className="form">
            <thead><tr><th>बच्चा</th><th>उम्र</th><th>वज़न</th><th>लंबाई</th><th>स्थिति</th></tr></thead>
            <tbody>
              {recs.length === 0 && <tr><td colSpan={5} className="muted" style={{ fontWeight: 500 }}>आज अभी कोई रिकॉर्ड नहीं।</td></tr>}
              {recs.map((r) => {
                const c = childById(r.childId);
                return (
                  <tr key={r.childId}>
                    <td>{c.nameHi}</td>
                    <td className="muted" style={{ fontSize: 13 }}>{showAge(c.ageMonths)}</td>
                    <td>{fmt(r.weight)}</td>
                    <td>{fmt(r.height)}</td>
                    <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><i className="dot" style={{ background: ZONES[r.zone].solid }} />{r.zone === 'red' ? 'SAM' : r.zone === 'yellow' ? 'MAM' : 'सामान्य'}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
