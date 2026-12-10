import { useEffect, useRef, useState } from 'react';
import { speak, cancelVoice } from '../lib/speech';
import { usePhoneLine } from '../lib/phone';

// A free stand-in for a Twilio call: the same messages ConversationRelay sends, over the same server code.
// Lets anyone try the phone line from a laptop, and lets us build it without spending call credit.

const SCRIPT = ['Pinky, teen point aath kilo', 'do saal wali', 'aath kilo teen sau', 'lambai chaurasi point paanch', 'haan', 'kal',
  'Ravi, baarah kilo aath sau, lambai tiranave', 'haan', 'bas'];
const REPLIES = ['haan', 'nahi', 'vajan', 'dobara bolo', 'ruko', 'agla', 'bas'];

type Line = { who: 'darz' | 'her'; text: string };

export function PhoneTest() {
  const { online } = usePhoneLine();
  const ws = useRef<WebSocket | null>(null);
  const [on, setOn] = useState(false);
  const [log, setLog] = useState<Line[]>([]);
  const [text, setText] = useState('');
  const [aloud, setAloud] = useState(true);
  const queue = useRef<string[]>([]);
  const aloudRef = useRef(aloud);
  aloudRef.current = aloud;

  const add = (l: Line) => setLog((x) => [...x.slice(-7), l]);

  const send = (t: string) => {
    if (!ws.current || ws.current.readyState !== WebSocket.OPEN) return;
    add({ who: 'her', text: t });
    if (t.startsWith('#')) for (const d of t.slice(1)) ws.current.send(JSON.stringify({ type: 'dtmf', digit: d }));
    else ws.current.send(JSON.stringify({ type: 'prompt', voicePrompt: t, lang: 'hi-IN', last: true }));
  };

  const start = (script?: string[]) => {
    stop();
    queue.current = script ? [...script] : [];
    setLog([]);
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const sock = new WebSocket(`${proto}://${location.host}/test-line`);
    ws.current = sock;
    sock.onopen = () => { setOn(true); sock.send(JSON.stringify({ type: 'setup', callSid: 'test-' + Date.now(), from: 'test-line' })); };
    sock.onmessage = async (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.type === 'text') {
        add({ who: 'darz', text: m.token });
        if (aloudRef.current) await speak(m.token);
        const next = queue.current.shift();
        if (next && ws.current === sock) setTimeout(() => send(next), aloudRef.current ? 400 : 900);
      }
      if (m.type === 'end') { add({ who: 'darz', text: '(call ended)' }); sock.close(); }
    };
    sock.onclose = () => { if (ws.current === sock) { ws.current = null; setOn(false); } };
  };

  const stop = () => { queue.current = []; cancelVoice(); ws.current?.close(); ws.current = null; setOn(false); };
  useEffect(() => stop, []);

  if (!online) {
    return <p><small>The phone line needs the Darz phone server. It runs with <code>docker compose up</code>, or <code>npm run server</code> beside <code>npm run dev</code>. The hosted demo has no server, so this part is off there.</small></p>;
  }
  return (
    <div className="phonetest">
      <p>The same server answers real Twilio calls. This free test line sends it the same messages, so you can hear the whole call here. Records made on the call show up in the app, with a live card while the call runs.</p>
      <div className="quick">
        <button onClick={() => start(SCRIPT)}>Play a whole call</button>
        {on ? <button onClick={stop}>Hang up</button> : <button onClick={() => start()}>Start a call</button>}
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><input type="checkbox" checked={aloud} onChange={(e) => setAloud(e.target.checked)} /> Speak Darz's lines</label>
      </div>
      {on && (
        <>
          <div className="quick">{REPLIES.map((r) => <button key={r} onClick={() => send(r)}>{r}</button>)}</div>
          <div className="quick">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((d) => <button key={d} onClick={() => send('#' + d)} aria-label={`Press ${d}`}>{d}</button>)}</div>
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send(text.trim()); setText(''); } }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Say something on the call" aria-label="Say something on the call" />
            <button>Say</button>
          </form>
        </>
      )}
      {log.length > 0 && (
        <ol className="calllog" lang="hi">
          {log.map((l, i) => <li key={i} className={l.who}><b>{l.who === 'darz' ? 'Darz' : 'She'}</b> {l.text}</li>)}
        </ol>
      )}
    </div>
  );
}
