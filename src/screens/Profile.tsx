import { useEffect, useState } from 'react';
import { ROSTER, WORKER } from '../data/roster';
import { store, useStore, todays } from '../lib/store';
import { LANGS, T } from '../lib/lang';
import { ZONES } from '../lib/zones';
import { speak, cancelVoice, newToken, canListen, hasHindiVoice, setSlow, setSpeechLang, setVoiceChoice, voicesFor, voiceFor, onVoices } from '../lib/speech';
import { Icon, WorkerFace, useScreenIn } from '../ui/bits';
import { t } from '../lib/tx';
import { useInstall } from '../lib/app';

export function Profile({ onBack }: { onBack(): void }) {
  const ref = useScreenIn<HTMLDivElement>();
  const s = useStore();
  const recs = todays(s);
  const n = (z: string) => recs.filter((r) => r.zone === z).length;
  const [checked, setChecked] = useState(false);
  // The device's voices for the chosen language, best first. The list arrives late in Chrome, so listen for it.
  const [, voicesCame] = useState(0);
  useEffect(() => onVoices(() => voicesCame((n) => n + 1)), []);
  const voiceList = voicesFor(s.lang);
  const say = (t: string) => { cancelVoice(); newToken(); return speak(t); };
  const app = useInstall();

  return (
    <div className="screen" ref={ref} style={{ background: 'linear-gradient(180deg, #ECEBFA 0%, #F7F5F0 34%)' }}>
      <div className="pad" data-in style={{ paddingTop: 24 }}>
        <button className="round press" onClick={() => { cancelVoice(); onBack(); }} aria-label={t('वापस')}><Icon name="back" size={22} weight={2.4} /></button>
      </div>
      <div className="scroll" style={{ paddingBottom: 20 }}>
        <div className="pad" data-in style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
          <span style={{ borderRadius: '50%', boxShadow: '0 0 0 4px #fff, 0 10px 24px rgba(42,42,122,.18)', display: 'block' }}><WorkerFace size={92} /></span>
          <h1 style={{ marginTop: 12, fontSize: 28, fontWeight: 800, lineHeight: 1.25 }}>{WORKER.nameHi}</h1>
          <span className="muted" style={{ fontSize: 16 }}>{t('आंगनवाड़ी कार्यकर्ता')} · {t('केंद्र')} {WORKER.centreHi}</span>
        </div>

        <div className="card" data-in style={{ margin: '18px 22px 0', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="label">{t('आज')}</span>
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 44, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.02em' }}>{recs.length}</span>
            <span style={{ fontSize: 20, fontWeight: 600, color: 'var(--ink3)' }}>/ {ROSTER.length}</span>
            <span className="muted" style={{ fontSize: 16 }}>{t('बच्चे तौले')}</span>
          </span>
          <span style={{ height: 8, borderRadius: 4, background: '#ECE8DF', overflow: 'hidden', display: 'block' }}>
            <span style={{ display: 'block', height: 8, borderRadius: 4, background: 'var(--ink)', width: `${(recs.length / ROSTER.length) * 100}%` }} />
          </span>
          <span style={{ display: 'flex', gap: 16, fontSize: 14, fontWeight: 600, color: 'var(--ink2)' }}>
            {(['green', 'yellow', 'red'] as const).map((z) => <span key={z} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i className="dot" style={{ background: ZONES[z].solid }} />{n(z)} {t(ZONES[z].label)}</span>)}
          </span>
        </div>

        <div className="card" data-in style={{ margin: '16px 22px 0' }}>
          <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 16, fontWeight: 700 }}>{t('मैं किस भाषा में बोलती हूँ')}</span>
            <div className="seg" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
              {LANGS.map((l) => (
                <button key={l.id} lang={l.id} aria-pressed={s.lang === l.id}
                  onClick={() => { store.setLang(l.id); setSpeechLang(l.id); say(T[l.id].voiceCheck(l.id === 'en' ? WORKER.callEn : WORKER.callHi)); }}>{l.label}</button>
              ))}
            </div>
            {voiceList.length > 1 && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, fontWeight: 600 }}>
                <span className="muted">{t('आवाज़')}</span>
                <select value={voiceFor(s.lang)?.name ?? ''} style={{ flex: 1, minHeight: 44, borderRadius: 12, border: '1px solid var(--line, #E3DED3)', background: '#fff', padding: '0 10px', fontSize: 15, fontFamily: 'inherit' }}
                  onChange={(e) => { const voice = { ...s.voice, [s.lang]: e.target.value }; store.setVoice(s.lang, e.target.value); setVoiceChoice(voice); say(T[s.lang].voiceCheck(s.lang === 'en' ? WORKER.callEn : WORKER.callHi)); }}>
                  {voiceList.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
                </select>
              </label>
            )}
          </div>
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
