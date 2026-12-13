// "Call Darz" inside the app: the same phone server and the same messages a real phone call uses (Twilio
// ConversationRelay), carried here over a WebSocket. Darz greets, listens and replies; records made on the
// call land in the chat. With a Twilio number pointed at this server, a real phone reaches the same code.
import { useEffect, useRef, useState } from 'react';
import { store } from '../lib/store';
import { speak, cancelVoice, listen, canListen, setSpeechLang, beep, type ListenHandle } from '../lib/speech';
import { isLang } from '../lib/lang';
import { t } from '../lib/tx';
import { Icon, WorkerFace } from './bits';

type Line = { who: 'darz' | 'her'; text: string };
type Phase = 'ringing' | 'speaking' | 'listening' | 'thinking' | 'ended';

export function CallDarz({ onClose }: { onClose(): void }) {
  const [phase, setPhase] = useState<Phase>('ringing');
  const [log, setLog] = useState<Line[]>([]);
  const [hearing, setHearing] = useState('');
  const [secs, setSecs] = useState(0);
  const ws = useRef<WebSocket | null>(null);
  const ear = useRef<ListenHandle | null>(null);
  const add = (l: Line) => setLog((x) => [...x.slice(-5), l]);

  const deaf = () => { const h = ear.current; ear.current = null; h?.stop(); setHearing(''); };
  const hear = async (sock: WebSocket, tries = 0): Promise<void> => {
    if (ws.current !== sock || !canListen()) return;
    deaf();
    setPhase('listening');
    const h = listen(setHearing, undefined, 12000);
    ear.current = h;
    const r = await h.done;
    if (ear.current !== h) return;
    ear.current = null;
    setHearing('');
    const said = r.text.trim();
    if (said) {
      add({ who: 'her', text: said });
      setPhase('thinking');
      sock.send(JSON.stringify({ type: 'prompt', voicePrompt: said, lang: 'hi-IN', last: true }));
      return;
    }
    // Nothing heard: keep the line open; the server speaks up after its own silence wait.
    if (tries < 2 && !r.error) return hear(sock, tries + 1);
  };

  const hangUp = () => { deaf(); cancelVoice(); ws.current?.close(); ws.current = null; setPhase('ended'); setSpeechLang(store.get().lang); };

  useEffect(() => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const sock = new WebSocket(`${proto}://${location.host}/test-line?lang=${store.get().lang}`);
    ws.current = sock;
    beep('start');
    sock.onopen = () => sock.send(JSON.stringify({ type: 'setup', callSid: 'app-' + Date.now(), from: 'app' }));
    sock.onmessage = async (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.type === 'language') { const l = String(m.transcriptionLanguage || '').slice(0, 2); if (isLang(l)) setSpeechLang(l); }
      if (m.type === 'text' && m.token) {
        deaf();
        add({ who: 'darz', text: m.token });
        setPhase('speaking');
        await speak(m.token);
        if (ws.current === sock) void hear(sock);
      }
      if (m.type === 'end') { sock.close(); }
    };
    sock.onclose = () => { if (ws.current === sock) { ws.current = null; deaf(); setPhase('ended'); } };
    sock.onerror = () => setPhase('ended');
    const tick = setInterval(() => setSecs((x) => x + 1), 1000);
    return () => { clearInterval(tick); deaf(); cancelVoice(); sock.close(); setSpeechLang(store.get().lang); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const status = phase === 'ringing' ? t('जुड़ रहा है…') : phase === 'speaking' ? t('दर्ज बोल रही है') : phase === 'listening' ? t('सुन रही हूँ…') : phase === 'thinking' ? t('समझ रही हूँ…') : t('कॉल खत्म');

  return (
    <div className="call" role="dialog" aria-label={t('दर्ज को कॉल')}>
      <div className="call-top">
        <span className={'call-dot ' + phase} />
        <span>{t('दर्ज को कॉल')} · {mm}</span>
      </div>
      <div className={'call-face ' + phase}><WorkerFace size={112} /></div>
      <div className="call-status">{status}</div>
      <div className="call-log">
        {log.map((l, i) => <p key={i} className={l.who}>{l.who === 'her' ? `“${l.text}”` : l.text}</p>)}
        {hearing && <p className="her live">“{hearing}…”</p>}
      </div>
      <p className="call-note">{t('बटन वाले फ़ोन से भी यही बात होती है। जो दर्ज होगा, चैट में दिखेगा।')}</p>
      {phase === 'ended'
        ? <button className="call-end done press" onClick={onClose}>{t('वापस चैट पर')}</button>
        : <button className="call-end press" onClick={hangUp} aria-label={t('कॉल काटें')}><Icon name="call" size={28} color="#fff" weight={2.2} /></button>}
    </div>
  );
}
