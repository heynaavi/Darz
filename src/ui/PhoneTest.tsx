import { useEffect, useRef, useState } from 'react';
import { store } from '../lib/store';
import { speak, cancelVoice, listen, canListen, setSpeechLang, type ListenHandle } from '../lib/speech';
import { isLang } from '../lib/lang';
import { usePhoneLine } from '../lib/phone';

// A free stand-in for a Twilio call: the same messages ConversationRelay sends, over the same server code.
// Lets anyone try the phone line from a laptop, and lets us build it without spending call credit.

const SCRIPT = ['Pinky, teen point aath kilo', 'do saal wali', 'aath kilo teen sau', 'lambai chaurasi point paanch', 'haan', 'kal',
  'Ravi, baarah kilo aath sau, lambai tiranave', 'haan', 'bas'];
const REPLIES = ['haan', 'nahi', 'vajan', 'dobara bolo', 'ruko', 'agla', 'bas'];

type Line = { who: 'darz' | 'her' | 'claude'; text: string };

// Sentences the rules cannot use, to show the second reader at work: Marathi, a misheard name, a roundabout yes.
// Sentences the rules cannot use: Tamil in Roman letters, Telugu, and a Tamil yes. Shown only when the second reader is on.
const HARD = ['Sonu edai onbadhu kilo irunooru gram, uyaram enbadhu', 'రవి బరువు పదమూడు కిలోలు, ఎత్తు తొంభై నాలుగు', 'aamaam, adhu sari dhaan'];

export function PhoneTest() {
  const { online, reader, still } = usePhoneLine();
  const ws = useRef<WebSocket | null>(null);
  const [on, setOn] = useState(false);
  const [log, setLog] = useState<Line[]>([]);
  const [text, setText] = useState('');
  const [aloud, setAloud] = useState(true);
  const queue = useRef<string[]>([]);
  const aloudRef = useRef(aloud);
  aloudRef.current = aloud;
  // The call by voice: after each of Darz's lines the microphone opens, and what she says is sent as her turn.
  const [mic, setMic] = useState(false);
  const [hearing, setHearing] = useState<string | null>(null);
  const [micNote, setMicNote] = useState('');
  const micRef = useRef(mic);
  micRef.current = mic;
  const ear = useRef<ListenHandle | null>(null);
  const speaking = useRef(false);

  const add = (l: Line) => setLog((x) => [...x.slice(-7), l]);

  const send = (t: string) => {
    if (!ws.current || ws.current.readyState !== WebSocket.OPEN) return;
    add({ who: 'her', text: t });
    if (t.startsWith('#')) for (const d of t.slice(1)) ws.current.send(JSON.stringify({ type: 'dtmf', digit: d }));
    else ws.current.send(JSON.stringify({ type: 'prompt', voicePrompt: t, lang: 'hi-IN', last: true }));
  };

  const deaf = () => { const h = ear.current; ear.current = null; h?.stop(); setHearing(null); };

  const hear = async (sock: WebSocket, quiet = 0): Promise<void> => {
    if (!micRef.current || ws.current !== sock || speaking.current) return;
    if (!canListen()) { setMicNote('This browser cannot listen. Open this page in Chrome.'); setMic(false); return; }
    deaf();
    setMicNote('');
    setHearing('');
    const h = listen((t) => { if (ear.current === h) setHearing(t); }, undefined, 12000);
    ear.current = h;
    const r = await h.done;
    if (ear.current !== h) return; // Darz started speaking, or the call ended
    ear.current = null;
    setHearing(null);
    if (ws.current !== sock) return;
    if (r.text.trim()) return send(r.text.trim());
    if (r.error === 'denied') { setMicNote('Microphone blocked. Click the lock in the address bar, allow the microphone, then tick the box again.'); setMic(false); return; }
    if (r.error === 'no-mic') { setMicNote('No microphone found on this computer.'); setMic(false); return; }
    if (r.error === 'network') { setMicNote('Chrome could not reach its speech service. Check the internet connection.'); setMic(false); return; }
    // Nothing said: keep the line open a little longer. The server speaks up after its own silence wait.
    if (quiet < 2) return hear(sock, quiet + 1);
    setMicNote('Heard nothing. Press "Speak now" to try again.');
  };

  const start = (script?: string[]) => {
    stop();
    queue.current = script ? [...script] : [];
    setLog([]);
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const sock = new WebSocket(`${proto}://${location.host}/test-line?lang=${store.get().lang}`);
    ws.current = sock;
    sock.onopen = () => { setOn(true); sock.send(JSON.stringify({ type: 'setup', callSid: 'test-' + Date.now(), from: 'test-line' })); };
    sock.onmessage = async (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.type === 'info' && m.reader === 'claude') add({ who: 'claude', text: m.read });
      // She changed language on the call: listen and speak in it from here on.
      if (m.type === 'language') { const l = String(m.transcriptionLanguage || '').slice(0, 2); if (isLang(l)) setSpeechLang(l); }
      if (m.type === 'text') {
        deaf(); // never listen while Darz is speaking: the microphone would hear Darz
        add({ who: 'darz', text: m.token });
        speaking.current = true;
        if (aloudRef.current) await speak(m.token);
        speaking.current = false;
        const next = queue.current.shift();
        if (next && ws.current === sock) setTimeout(() => send(next), aloudRef.current ? 400 : 900);
        else if (!next) void hear(sock);
      }
      if (m.type === 'end') { add({ who: 'darz', text: '(call ended)' }); sock.close(); }
    };
    sock.onclose = () => { if (ws.current === sock) { ws.current = null; setOn(false); } };
  };

  const stop = () => { queue.current = []; deaf(); speaking.current = false; cancelVoice(); ws.current?.close(); ws.current = null; setOn(false); setSpeechLang(store.get().lang); };
  useEffect(() => stop, []);

  const readerLine = (
    <div className="st"><i style={{ background: reader?.on ? (reader.error ? '#D99A00' : '#2E8B57') : '#9AA39C' }} />
    <span>Second reader: {reader?.on
      ? <>Claude on {reader.provider === 'bedrock' ? 'Amazon Bedrock' : 'the Claude API'} ({reader.model}){reader.error ? `. Last call failed: ${reader.error}` : '. Asked only when the rules cannot use a sentence; its reading goes back through the same checks and read-back.'}</>
      : 'off (no key set). The rules work alone, and a sentence they cannot use falls back to a repeat, then the keypad.'}</span></div>
  );

  // The hosted site answers the reader but holds no phone line: no call buttons that would only fail.
  if (online && still) {
    return (
      <div className="phonetest">
        <p><small>Calls need the Darz phone server, which this hosted site does not run. Typed and spoken visits still go to the second reader.</small></p>
        {readerLine}
      </div>
    );
  }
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
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><input type="checkbox" checked={mic} onChange={(e) => { micRef.current = e.target.checked; setMic(e.target.checked); if (!e.target.checked) deaf(); else if (ws.current) void hear(ws.current); }} /> Use my microphone</label>
      </div>
      {mic && (
        <div className="st"><i style={{ background: hearing !== null ? '#C0392B' : '#9AA39C' }} />
          <span>{micNote || (!on ? 'Start a call, then answer Darz out loud after each line.' : hearing !== null ? (hearing ? `Listening: “${hearing}”` : 'Listening… speak now.') : 'Darz is speaking, or thinking.')}
            {on && hearing === null && !speaking.current && <> <button onClick={() => ws.current && void hear(ws.current)}>Speak now</button></>}</span></div>
      )}
      {readerLine}
      {on && (
        <>
          {reader?.on && <div className="quick">{HARD.map((r) => <button key={r} onClick={() => send(r)} lang="hi">{r}</button>)}</div>}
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
          {log.map((l, i) => <li key={i} className={l.who}><b>{l.who === 'darz' ? 'Darz' : l.who === 'claude' ? 'Claude read' : 'She'}</b> {l.text}</li>)}
        </ol>
      )}
    </div>
  );
}
