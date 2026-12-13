import { useEffect, useState } from 'react';
import { canListen, canSpeak, type ListenReport, type SpeakReport } from '../lib/speech';
import { store } from '../lib/store';
import { PhoneTest } from './PhoneTest';
import { resetServer } from '../lib/phone';

const SAMPLES: { title: string; note: string; text: string }[] = [
  { title: '1 · A full visit, with a self-correction', note: 'Height is corrected mid-sentence. Result: red zone.',
    text: 'Pinky Devi, do saal teen mahina, aath kilo teen sau gram, lambai chaurasi... nahi, chaurasi point paanch, do din se dast, ORS de diya' },
  { title: '2 · A healthy child', note: 'Grams and centimetres are never said. Result: green zone.',
    text: 'Ravi, baarah kilo aath sau, lambai tiranave' },
  { title: '3 · Two Pinkys and an impossible weight', note: 'Darz asks which child, then refuses 3.8 kg.',
    text: 'Pinky, teen point aath kilo' },
  { title: '4 · What Chrome really hears (Devanagari + digits)', note: 'Only a weight is given, so Darz asks for the height.',
    text: 'सीमा कुमारी 9 किलो 400 ग्राम' },
];
/** Says in plain English why the last listening attempt ended, so nobody has to open the console. */
function explain(r: ListenReport): { ok: boolean; text: string } {
  const secs = (r.ms / 1000).toFixed(1);
  if (r.ok) return { ok: true, text: `Last listening attempt: heard speech (${secs} s).` };
  switch (r.code) {
    case 'network':
      return { ok: false, text: r.online
        ? 'Last listening attempt failed: the browser could not reach its speech service (error "network"). This is expected in Brave, Arc, Opera, Vivaldi and other browsers that do not include Google\'s speech service, and it can also be a VPN, firewall or ad blocker. Use Google Chrome or Microsoft Edge, or drive the app from this panel.'
        : 'Last listening attempt failed: there is no internet connection, and speech recognition runs online.' };
    case 'not-allowed':
    case 'service-not-allowed':
      return { ok: false, text: 'Last listening attempt failed: the microphone is blocked for this site (error "' + r.code + '"). Click the icon at the left of the address bar and allow the microphone, then reload.' };
    case 'audio-capture':
      return { ok: false, text: 'Last listening attempt failed: no microphone was found, or the operating system has not allowed this browser to use it (error "audio-capture"). On macOS: System Settings, Privacy & Security, Microphone.' };
    case 'no-speech':
      return { ok: false, text: `Last listening attempt: the microphone opened but heard nothing for ${secs} s. Check the input device and its level in the system sound settings.` };
    case 'unsupported':
      return { ok: false, text: 'This browser has no speech recognition. Use Google Chrome or Microsoft Edge.' };
    case undefined:
      return { ok: false, text: `Last listening attempt: the browser closed the microphone after ${secs} s with nothing heard and no error. Darz reopens it once by itself; if it keeps happening, check the microphone level, or try Google Chrome.` };
    default:
      return { ok: false, text: `Last listening attempt failed with the browser error "${r.code}" after ${secs} s.` };
  }
}

const REPLIES = ['do saal wali', 'lambai chaurasi point paanch', 'nahi, vajan aath kilo chaar sau', 'Aman aur Neha aaj nahi aaye', 'kitne bacche baaki hain?', 'What did Gudiya weigh last month?', 'refer kar diya', 'bas'];

/** English side panel for people evaluating the prototype on a laptop. Not part of the worker's app. */
export function Panel({ feed, start, force }: { feed(text: string): void; start(text: string): void; force: boolean }) {
  const [text, setText] = useState('');
  const secure = typeof window !== 'undefined' && window.isSecureContext;
  const [last, setLast] = useState<ListenReport | null>(null);
  useEffect(() => {
    const on = (e: Event) => setLast((e as CustomEvent<ListenReport>).detail);
    window.addEventListener('darz:listen', on);
    return () => window.removeEventListener('darz:listen', on);
  }, []);
  const [spoke, setSpoke] = useState<SpeakReport | null>(null);
  useEffect(() => {
    const on = (e: Event) => setSpoke((e as CustomEvent<SpeakReport>).detail);
    window.addEventListener('darz:speak', on);
    return () => window.removeEventListener('darz:speak', on);
  }, []);
  const why = last ? explain(last) : null;
  const WHY: Record<string, string> = { 'server-off': 'the Darz server has no natural voice', language: 'the natural voice has no Marathi', chosen: 'a phone voice is picked in Settings', 'fetch-failed': 'the natural voice did not arrive in time', 'play-blocked': 'the browser blocked playback until a tap', 'play-error': 'the voice clip would not play' };
  return (
    <aside className={'panel' + (force ? ' force' : '')} lang="en">
      <h2>Darz · evaluator panel</h2>
      <p>The app on the left is what an anganwadi worker sees: one conversation and a microphone. She speaks in Hindi, Marathi or English and Darz answers in the same language. This panel lets you drive it without a microphone.</p>

      <h3>Try a sample sentence</h3>
      {SAMPLES.map((s) => (
        <button key={s.title} className="s" onClick={() => start(s.text)}>
          <b>{s.title}</b>
          <span>“{s.text}”</span>
          <span>{s.note}</span>
        </button>
      ))}

      <h3>Answer, correct or ask</h3>
      <div className="quick">{REPLIES.map((r) => <button key={r} onClick={() => feed(r)}>{r}</button>)}</div>

      <h3>Or type anything, in any of the three languages</h3>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { feed(text.trim()); setText(''); } }}>
        <input id="darz-panel-text" name="sentence" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder="Gudiya, terah kilo, lambai pachanve" aria-label="Type a sentence" />
        <button>Send</button>
      </form>

      <h3>Phone line (any phone, no app)</h3>
      <PhoneTest />

      <h3>This browser</h3>
      <div className="st"><i style={{ background: canListen() && secure ? '#2E8B57' : '#C0392B' }} />Speech recognition: {canListen() ? (secure ? 'available (tap the big button and speak Hindi)' : 'needs https or localhost') : 'not available. Use Chrome or Edge.'}</div>
      {why && <div className="st" role="status"><i style={{ background: why.ok ? '#2E8B57' : '#D99A00' }} /><span>{why.text}</span></div>}
      <div className="st"><i style={{ background: canSpeak() ? '#2E8B57' : '#C0392B' }} />Spoken read-back: {canSpeak() ? 'available' : 'not available'}</div>
      {spoke && <div className="st" role="status"><i style={{ background: spoke.how === 'natural' ? '#2E8B57' : spoke.how === 'phone' ? '#D99A00' : '#C0392B' }} /><span>Last line: {spoke.how === 'natural' ? `natural voice (Amazon Polly, played through ${spoke.via === 'element' ? 'an audio element' : 'Web Audio'}), started after ${(spoke.ms / 1000).toFixed(1)} s` : spoke.how === 'phone' ? `the phone's own voice, because ${WHY[spoke.why || ''] || spoke.why}` : `nothing could be heard (${WHY[spoke.why || ''] || spoke.why}, and the phone's own voice stayed silent)`}</span></div>}
      <p style={{ marginTop: 10 }}><small>The app itself uses no API keys. Understanding is rule-based and runs in the browser; growth zones come from the WHO 2006 tables bundled with the app. Chrome's speech recognition needs internet.</small></p>
      <p><button onClick={async () => { await resetServer(); store.reset(); feed('__home__'); }} style={{ textDecoration: 'underline', fontSize: 13 }}>Reset today's records</button></p>
    </aside>
  );
}
