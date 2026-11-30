import { useState } from 'react';
import { canListen, canSpeak } from '../lib/speech';
import { store } from '../lib/store';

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
const REPLIES = ['haan', 'nahi', 'nahi, vajan aath kilo chaar sau', 'do saal wali', 'aath kilo teen sau', 'lambai chaurasi point paanch', 'lambai athasi', 'agla', 'bas'];

/** English side panel for people evaluating the prototype on a laptop. Not part of the worker's app. */
export function Panel({ feed, start, force }: { feed(text: string): void; start(text: string): void; force: boolean }) {
  const [text, setText] = useState('');
  const secure = typeof window !== 'undefined' && window.isSecureContext;
  return (
    <aside className={'panel' + (force ? ' force' : '')} lang="en">
      <h2>Darz · evaluator panel</h2>
      <p>The app on the left is what an anganwadi worker sees: Hindi, voice first, no keyboard. This panel lets you drive the same flow without speaking Hindi or using a microphone.</p>

      <h3>Try a sample sentence (starts a new child)</h3>
      {SAMPLES.map((s) => (
        <button key={s.title} className="s" onClick={() => start(s.text)}>
          <b>{s.title}</b>
          <span>“{s.text}”</span>
          <span>{s.note}</span>
        </button>
      ))}

      <h3>Then answer Darz</h3>
      <div className="quick">{REPLIES.map((r) => <button key={r} onClick={() => feed(r)}>{r}</button>)}</div>

      <h3>Or type anything (Hindi or Roman)</h3>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { feed(text.trim()); setText(''); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Gudiya, terah kilo, lambai pachanve" aria-label="Type a sentence" />
        <button>Send</button>
      </form>

      <h3>This browser</h3>
      <div className="st"><i style={{ background: canListen() && secure ? '#2E8B57' : '#C0392B' }} />Speech recognition: {canListen() ? (secure ? 'available (tap the big button and speak Hindi)' : 'needs https or localhost') : 'not available. Use Chrome or Edge.'}</div>
      <div className="st"><i style={{ background: canSpeak() ? '#2E8B57' : '#C0392B' }} />Spoken read-back: {canSpeak() ? 'available' : 'not available'}</div>
      <p style={{ marginTop: 10 }}><small>No API keys are used. Understanding is rule-based and runs in the browser; growth zones come from the WHO 2006 tables bundled with the app. Chrome's speech recognition needs internet.</small></p>
      <p><button onClick={() => { store.reset(); feed('__home__'); }} style={{ textDecoration: 'underline', fontSize: 13 }}>Reset today's records</button></p>
    </aside>
  );
}
