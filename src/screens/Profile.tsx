import { useEffect, useState } from 'react';
import { ROSTER, WORKER } from '../data/roster';
import { store, useStore, todays } from '../lib/store';
import { LANGS, T } from '../lib/lang';
import { ZONES } from '../lib/zones';
import { speak, cancelVoice, newToken, canListen, hasHindiVoice, setSlow, setSpeechLang, setVoiceChoice, voicesFor, voiceFor, onVoices, cloudVoiceFor, onCloudVoice, DARZ_VOICE } from '../lib/speech';
import { dayOf } from '../lib/progress';
import { Icon, WorkerFace, useScreenIn } from '../ui/bits';
import { t } from '../lib/tx';
import { useInstall } from '../lib/app';

export function Profile({ onBack, onChildren }: { onBack(): void; onChildren(): void }) {
  const ref = useScreenIn<HTMLDivElement>();
  const s = useStore();
  const recs = todays(s);
  const n = (z: string) => recs.filter((r) => r.zone === z).length;
  const [checked, setChecked] = useState(false);
  // The device's voices for the chosen language, best first. The list arrives late in Chrome, so listen for it.
  const [, voicesCame] = useState(0);
  useEffect(() => onVoices(() => voicesCame((n) => n + 1)), []);
  useEffect(() => onCloudVoice(() => voicesCame((n) => n + 1)), []);
  const day = dayOf(s);
  // The voices she can choose from: the natural one first (when the server has it), then the phone's own, each once.
  const cloudOk = cloudVoiceFor(s.lang);
  const options = [
    ...(cloudOk ? [{ id: DARZ_VOICE, name: s.lang === 'en' ? 'Kajal' : 'काजल', sub: t('सबसे साफ़ · इंटरनेट से') }] : []),
    ...voicesFor(s.lang).slice(0, 4).map((v) => ({ id: v.name, name: v.name, sub: t('फ़ोन की आवाज़ · बिना इंटरनेट') })),
  ];
  const saved = s.voice[s.lang];
  const current = saved && options.some((o) => o.id === saved) ? saved : cloudOk ? DARZ_VOICE : voiceFor(s.lang)?.name;
  const pick = (id: string) => {
    store.setVoice(s.lang, id);
    setVoiceChoice({ ...s.voice, [s.lang]: id });
    say(T[s.lang].voiceCheck(s.lang === 'en' ? WORKER.callEn : WORKER.callHi));
  };
  const say = (t: string) => { cancelVoice(); newToken(); return speak(t); };
  const app = useInstall();

  return (
    <div className="screen" ref={ref} style={{ background: 'linear-gradient(180deg, #ECEBFA 0%, #F7F5F0 34%)' }}>
      <div className="pad" data-in style={{ paddingTop: 24 }}>
        <button className="round press" onClick={() => { cancelVoice(); onBack(); }} aria-label={t('वापस')}><Icon name="back" size={22} weight={2.4} /></button>
      </div>
      <div className="scroll" style={{ paddingBottom: 20 }}>
        <div className="pad" data-in style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
          <span style={{ borderRadius: '50%', boxShadow: '0 0 0 4px #fff, 0 10px 24px rgba(42,42,122,.18)', display: 'block', marginTop: 14 }}><WorkerFace size={88} /></span>
          <h1 style={{ marginTop: 14, fontSize: 28, fontWeight: 800, lineHeight: 1.25 }}>{WORKER.nameHi}</h1>
          <span className="muted" style={{ fontSize: 15.5, textAlign: 'center' }}>
            {t('आंगनवाड़ी कार्यकर्ता')} · <span style={{ whiteSpace: 'nowrap' }}>{t('केंद्र')} {s.lang === 'en' ? WORKER.centreEn : WORKER.centreHi}</span>
          </span>
        </div>

        <div className="card" data-in style={{ margin: '18px 22px 0', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="label">{t('आज')}</span>
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 44, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.02em' }}>{recs.length}</span>
            <span style={{ fontSize: 20, fontWeight: 600, color: 'var(--ink3)' }}>/ {ROSTER.length}</span>
            <span className="muted" style={{ fontSize: 16 }}>{t('बच्चे तौले')}</span>
          </span>
          <span className="daystrip" style={{ gridTemplateColumns: `repeat(${ROSTER.length}, 1fr)` }} aria-hidden="true">
            {ROSTER.map((c) => {
              const r = recs.find((x) => x.childId === c.id);
              return <i key={c.id} className={!r && day.away.includes(c) ? 'away' : undefined} style={r ? { background: ZONES[r.zone].solid } : undefined} />;
            })}
          </span>
          <span style={{ display: 'flex', flexWrap: 'wrap', columnGap: 16, rowGap: 6, fontSize: 14, fontWeight: 600, color: 'var(--ink2)' }}>
            {(['green', 'yellow', 'red'] as const).map((z) => <span key={z} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i className="dot" style={{ background: ZONES[z].solid }} />{n(z)} {t(ZONES[z].label)}</span>)}
          </span>
        </div>

        <button className="card press" data-in onClick={() => { cancelVoice(); onChildren(); }}
          style={{ margin: '16px 22px 0', width: 'calc(100% - 44px)', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}>
          <span className="iconbub" aria-hidden="true"><Icon name="plus" size={22} color="var(--brand)" weight={2.4} /></span>
          <span style={{ flex: 1 }}>
            <span style={{ display: 'block', fontSize: 16.5, fontWeight: 700 }}>{t('बच्चे जोड़ें')}</span>
            <span className="sub" style={{ display: 'block' }}>
              {(s.added || []).length ? `${(s.added || []).length} ${t('आपके जोड़े हुए')} · ` : ''}{t('एक साथ कई, बोलकर या लिखकर')}
            </span>
          </span>
          <Icon name="arrow" size={20} color="var(--ink3)" weight={2} />
        </button>

        <div className="card" data-in style={{ margin: '16px 22px 0' }}>
          <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{t('दर्ज की भाषा')}</span>
              <span className="sub" style={{ display: 'block' }}>{t('स्क्रीन और दर्ज की आवाज़ इसी भाषा में। आप हिंदी, अंग्रेज़ी या मिलाकर, कैसे भी बोलिए।')}</span>
            </span>
            <div className="seg" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
              {LANGS.map((l) => (
                <button key={l.id} lang={l.id} aria-pressed={s.lang === l.id}
                  onClick={() => { store.setLang(l.id); setSpeechLang(l.id); say(T[l.id].voiceCheck(l.id === 'en' ? WORKER.callEn : WORKER.callHi)); }}>{l.label}</button>
              ))}
            </div>
          </div>
          {options.length > 0 && (
            <>
              <div className="hr" />
              <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span style={{ fontSize: 16, fontWeight: 700 }}>{t('दर्ज की आवाज़')}</span>
                <div className="voices" role="radiogroup">
                  {options.map((o) => (
                    <button key={o.id} role="radio" aria-checked={current === o.id} className="voice press" onClick={() => pick(o.id)}>
                      <span className="tick" aria-hidden="true" />
                      <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                        <span style={{ display: 'block', fontSize: 16.5, fontWeight: 700 }}>{o.name}</span>
                        <span className="sub" style={{ display: 'block' }}>{o.sub}</span>
                      </span>
                      <Icon name="speaker" size={20} color="var(--brand)" weight={2} />
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
          <div className="hr" />
          <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 16, fontWeight: 700 }}>{t('दर्ज कितनी तेज़ बोले')}</span>
            <div className="seg" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <button aria-pressed={s.slow} onClick={() => { store.setSlow(true); setSlow(true); say(T[s.lang].slowNow); }}>{t('धीरे')}</button>
              <button aria-pressed={!s.slow} onClick={() => { store.setSlow(false); setSlow(false); say(T[s.lang].normalNow); }}>{t('सामान्य')}</button>
            </div>
          </div>
        </div>

        <div className="pad" data-in style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <button className="btn white" style={{ fontSize: 17 }} onClick={() => { setChecked(true); say(T[s.lang].voiceCheck(s.lang === 'en' ? WORKER.callEn : WORKER.callHi)); }}>
            <Icon name="speaker" size={22} color="var(--brand)" weight={2} />{t('आवाज़ जाँचें')}
          </button>
          <button className="btn white" style={{ fontSize: 17 }} onClick={() => say(T[s.lang].howTo)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="var(--brand)"><path d="M8 5v14l11-7z" /></svg>{t('चलाना सीखें')}
          </button>
        </div>
        {checked && (
          <div className="note pad" data-in style={{ margin: '12px 22px 0' }}>
            {canListen() ? t('सुनना: चालू है।') : t('सुनना: इस ब्राउज़र में नहीं चलता। Chrome में खोलिए।')}{' '}
            {hasHindiVoice() ? t('हिंदी आवाज़: मिल गई।') : t('हिंदी आवाज़: इस फ़ोन में नहीं मिली, इसलिए आवाज़ अलग लग सकती है।')}
          </div>
        )}

        {app.state !== 'no' && (
          <div className="card" data-in style={{ margin: '16px 22px 0', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
            <Icon name="phone" size={26} color="var(--brand)" weight={1.8} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{app.state === 'done' ? t('दर्ज फ़ोन में लगा है') : t('दर्ज को फ़ोन में लगाइए')}</span>
              <span className="sub" style={{ display: 'block' }}>
                {app.state === 'done' ? t('होम स्क्रीन से सीधे खुलता है।') : app.state === 'ios' ? t('नीचे “शेयर” छूकर “होम स्क्रीन में जोड़ें” चुनिए।') : t('होम स्क्रीन पर ऐप की तरह खुलेगा।')}
              </span>
            </span>
            {app.state === 'can' && <button className="btn ink" style={{ minHeight: 44, fontSize: 16, padding: '0 18px', borderRadius: 14 }} onClick={app.install}>{t('लगाएँ')}</button>}
            {app.state === 'done' && <Icon name="check" size={20} color="#2E8B57" weight={3} />}
          </div>
        )}

        <div className="pad" data-in style={{ marginTop: 20, display: 'flex', justifyContent: 'center' }}>
          <button className="muted press" style={{ minHeight: 44, fontSize: 16, fontWeight: 700 }} onClick={() => { if (window.confirm(t('आज के सभी रिकॉर्ड मिटा दें?'))) store.reset(); }}>
            {t('आज के रिकॉर्ड मिटाएँ')}
          </button>
        </div>
      </div>
    </div>
  );
}
