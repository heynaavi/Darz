// The whole app on one screen: a thread and a microphone. She speaks, Darz acts, and the thread is the day's log.
// What a sentence means is decided in src/lib/talk.ts; this file listens, speaks and draws.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ROSTER, WORKER, type Child } from '../data/roster';
import { parseUtterance } from '../lib/parse';
import { matchChild } from '../lib/match';
import { chooseBest } from '../lib/choose';
import { checkValue, assess } from '../lib/growth';
import { fmt } from '../lib/numbers';
import { store, useStore, today, todays, todayHi, chatStart, type Item, type Rec } from '../lib/store';
import { suggest, type Suggestion } from '../lib/suggest';
import { dayOf } from '../lib/progress';
import { T, type Lang } from '../lib/lang';
import { ZONES } from '../lib/zones';
import { listen, speak, beep, buzz, pause, canListen, newToken, live, cancelVoice, hush, prefetchVoice, setSpeechLang, takeGuesses, wordsOf, type ListenHandle, type SpeakReport } from '../lib/speech';
import { secondRead, askAgent, usePhoneLine } from '../lib/phone';
import { CallDarz } from '../ui/CallDarz';
import { handle, startFor, choose, snapshot, type IO, type Out, type TalkState } from '../lib/talk';
import { ChildFace, Icon, WorkerFace } from '../ui/bits';
import { t, nm, firstNm, ageL, aboutL, dateL } from '../lib/tx';
import type { Field, Sink, View } from '../types';

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';
type Problem = 'retry' | 'denied' | 'nomic' | 'offline' | 'service' | 'hardware' | 'mute';

const HELP: Record<Problem, string> = {
  retry: 'आवाज़ साफ़ नहीं आई। माइक छूकर फिर बोलिए।',
  service: 'यह ब्राउज़र अभी सुन नहीं पा रहा। Chrome में खोलिए, या लिखकर बताइए।',
  hardware: 'माइक नहीं मिला। इस ब्राउज़र को माइक की इजाज़त दीजिए, या लिखकर बताइए।',
  denied: 'माइक की इजाज़त नहीं मिली। ब्राउज़र में माइक चालू कीजिए, या लिखकर बताइए।',
  nomic: 'इस ब्राउज़र में सुनना नहीं चलता। Chrome में खोलिए, या लिखकर बताइए।',
  offline: 'नेटवर्क नहीं है, इसलिए अभी सुन नहीं सकती। लिखकर बताइए।',
  mute: 'मेरी आवाज़ नहीं निकल पाई। फ़ोन की आवाज़ बढ़ाकर मेरी बात को छुइए।',
};

// What she can say, in the language the screen is in. A tap says it for her.
/** "Nayi baat shuru karo": a fresh chat, by voice. */
/** "Darz kaise chalate hain?", "sikhao", "tutorial", "help": the short tour, at once and offline. */
const TOUR_ASK = /(kaise|kese|kaisa)\s+(chala|chalate|chalaye|chalayein|use|istemal|istemaal|karte|kare)|sikha(o|iye|do|na)|tutorial|^help$|how\s+(do|to|does)\s+(i\s+)?(use|work)|show\s+me\s+how|कैसे\s+(चला|चलाते|इस्तेमाल|काम)|सिखा(ओ|इए|दो)|कसं\s+वापर|शिकवा/i;
/** While the tour is open: a yes or "next" moves it on. */
const TOUR_NEXT = /^(aage|aagey|age|agla|next|haan|han|ha|ok|okay|theek|chalo|hau|ho|आगे|अगला|हाँ|हां|ठीक|चलो|पुढे|हो)\b/i;

const NEW_CHAT = /^(chalo\s+)?(nayi|nai|naya|new|navin)\s+(baat|baatcheet|batchit|chat|conversation|sanvad|samvad)|^(चलो\s+)?(नई|नया|नवीन)\s+(बात|बातचीत|चैट|संवाद)/i;

const EXAMPLES: Record<Lang, { text: string; tag: string }[]> = {
  hi: [
    { text: 'रवि, बारह किलो आठ सौ, लंबाई चौरानवे', tag: 'दर्ज' },
    { text: 'अमन आज नहीं आया', tag: 'नोट' },
    { text: 'कितने बच्चे बाकी हैं?', tag: 'जवाब' },
  ],
  mr: [
    { text: 'रवी, बारा किलो आठशे, उंची चौऱ्याण्णव', tag: 'दर्ज' },
    { text: 'अमन आज आला नाही', tag: 'नोट' },
    { text: 'किती बाळं बाकी आहेत?', tag: 'जवाब' },
  ],
  en: [
    { text: 'Ravi, twelve point eight kilos, height ninety-four', tag: 'दर्ज' },
    { text: 'Aman did not come today', tag: 'नोट' },
    { text: 'How many children are left?', tag: 'जवाब' },
  ],
};

const kid = (id: string): Child | undefined => ROSTER.find((c) => c.id === id);
const pick = (l: Lang, hi: string, mr: string, en: string) => (l === 'hi' ? hi : l === 'mr' ? mr : en);
const unitOf = (f: Field) => (f === 'weight' ? t('किलो') : t('सेमी'));
const wordOf = (f: Field) => (f === 'weight' ? t('वज़न') : t('लंबाई'));

/** "▲ 200 ग्राम", "▼ 1.1 किलो": the change since last month, as the card shows it. */
function delta(f: Field, now: number, last: number | undefined): string {
  if (last === undefined) return t('पहली बार');
  const d = Math.round((now - last) * (f === 'weight' ? 1000 : 10)) / (f === 'weight' ? 1000 : 10);
  if (d === 0) return t('पिछले महीने जितना');
  const arrow = d > 0 ? '▲' : '▼';
  const a = Math.abs(d);
  if (f === 'height') return `${arrow} ${fmt(a)} ${t('सेमी')}`;
  return a < 1 ? `${arrow} ${Math.round(a * 1000)} ${t('ग्राम')}` : `${arrow} ${fmt(a)} ${t('किलो')}`;
}

/** The bars on the microphone while she speaks: their resting shape, tallest in the middle. */
const SHAPE = [0.35, 0.6, 0.85, 1, 0.75, 0.95, 0.65, 0.8, 0.5, 0.3];

export function Talk({ memo, feed, setSink, onProfile, onSummary }: {
  /** Where the conversation stood, kept by the app while another screen is open. */
  memo: { current: TalkState }; feed?: string; setSink(s: Sink | null): void; onProfile(): void; onSummary(): void;
}) {
  const s = useStore();
  const lang = s.lang;
  const [st, setSt] = useState<TalkState>(() => memo.current);
  const stRef = useRef(st);
  const keep = (n: TalkState) => { stRef.current = n; memo.current = n; setSt(n); };
  const [phase, setPhase] = useState<Phase>('idle');
  const [heard, setHeard] = useState('');
  const [loud, setLoud] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [sheet, setSheet] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  /** The step of the tour on screen, or null when no tour is open. */
  const [tour, setTour] = useState<number | null>(null);
  /** The call screen is open. Only where the Darz phone server runs (this Mac, or a tunnel to it), not the hosted site. */
  const [calling, setCalling] = useState(false);
  const line = usePhoneLine();
  const canCall = line.online && !line.still;
  const tourRef = useRef<number | null>(null);
  /** The line Darz is saying right now, shown under the thread while it is spoken and then gone. */
  const [caption, setCaption] = useState('');
  /** The line being said and the word it has reached: the words light up from grey to ink as Darz says them. */
  const [spoken, setSpoken] = useState<Spoken | null>(null);
  /** She is using her voice: after Darz answers, the microphone opens again by itself. */
  const voice = useRef(false);
  const handleRef = useRef<ListenHandle | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const scroller = useRef<HTMLDivElement>(null);
  const fed = useRef(false);
  const bars = useRef<HTMLSpanElement>(null);
  const smooth = useRef(0);
  /** Her loudness, 0 to 1, twenty times a second: the bars rise and fall with her voice. Drawn straight onto the bars, not through React. */
  const level = (v: number) => {
    const el = bars.current;
    if (!el) return;
    const s0 = smooth.current;
    const sm = (smooth.current = v > s0 ? s0 * 0.35 + v * 0.65 : s0 * 0.8 + v * 0.2);
    el.classList.add('metered');
    const now = Date.now() / 140;
    SHAPE.forEach((h, n) => {
      const bar = el.children[n] as HTMLElement | undefined;
      if (bar) bar.style.transform = `scaleY(${(0.14 + 0.86 * Math.min(1, sm * h * (0.8 + 0.2 * Math.sin(now + n * 1.7))) ).toFixed(3)})`;
    });
  };

  const thread = s.thread || [];
  /** The child just saved is in the red zone and no referral is noted yet: Darz is waiting for "refer kar diya" or "kal". */
  const referWait = (() => { const r = todays(s).find((x) => x.childId === st.last); return !!r && r.zone === 'red' && !r.referral; })();
  const day = dayOf(s);
  const recs = todays(s);
  const total = ROSTER.length;

  const apply = (o: Out) => { keep(o.state); store.push(o.items); if (o.lang) setSpeechLang(o.lang); };

  const lastLine = () => { const d = [...(store.get().thread || [])].reverse().find((i) => i.k === 'darz'); return d && d.k === 'darz' ? d.text : ''; };
  const io = (): IO => ({
    lang: store.get().lang,
    read: (text, view) => {
      const id = 'draft' in view ? view.draft.childId : undefined;
      const notes = id ? store.get().records.filter((r) => r.childId === id).flatMap((r) => r.notes || []) : [];
      return secondRead(text, view, lastLine(), takeGuesses(), notes);
    },
    agent: (text, sure) => askAgent(text, snapshot(store.get().lang, sure), takeGuesses()),
  });

  /** Says Darz's lines, then opens the microphone again if she is speaking rather than typing. */
  const sayThen = async (o: Out, tk: number) => {
    if (o.tone !== 'none') beep(o.tone);
    if (o.tone === 'warn' && o.items.some((i) => i.k === 'record')) buzz([120, 80, 120]);
    if (o.say.length) {
      setPhase('speaking');
      prefetchVoice(o.say);
      // A line the thread already shows is not captioned as well.
      for (const line of o.say) {
        setCaption(o.show.includes(line) ? '' : line);
        setSpoken({ line, word: -1 });
        await speak(line, (i) => { if (i >= 0) setSpoken({ line, word: i }); });
        if (!live(tk)) { setSpoken(null); return; }
      }
      setCaption('');
      setSpoken(null);
    }
    if (o.stop || !voice.current) { setPhase('idle'); return; }
    listenOnce(true);
  };

  /** A card on the empty chat: start that visit, note the referral, or say its sentence. */
  const idea = (e: Suggestion) => {
    if (e.kind === 'visit') { voice.current = true; local(startFor(e.child.id, stRef.current, lang)); return; }
    if (e.kind === 'refer') { store.push([{ k: 'said', text: e.text }]); refer(e.child.id, 'done'); return; }
    if (e.kind === 'tour') { store.push([{ k: 'said', text: e.text }]); showTour(0); return; }
    send(e.text);
  };

  /** Darz says its line again when she taps it: inside a tap, phones always let sound play. */
  const again = async (line: string) => {
    const tk = newToken();
    hush();
    setPhase('speaking');
    setSpoken({ line, word: -1 });
    await speak(line, (i) => { if (i >= 0) setSpoken({ line, word: i }); });
    if (!live(tk)) { setSpoken(null); return; }
    setSpoken(null);
    if (voice.current) listenOnce(true); else setPhase('idle');
  };

  /** One sentence from her, spoken, typed or tapped. `shown` is what the thread shows when it differs (a button's label). */
  /** A fresh chat. What came before stays above it, for when she scrolls up. */
  const freshChat = () => {
    newToken();
    hush();
    keep({ ...stRef.current, open: null, queue: [] });
    store.newChat();
    setOpenId(null);
    setProblem(null);
    setPhase('idle');
    beep('ok');
  };

  /** Opens the tour at a step and says that step. Darz waits for "aage" or a tap: she looks at each step as long as she likes. */
  const showTour = (n: number) => {
    const tk = newToken();
    hush();
    keep({ ...stRef.current, open: null, queue: [] });
    tourRef.current = n;
    setTour(n);
    setProblem(null);
    const line = t(TOUR[n].say);
    void sayThen({ items: [], say: [line], show: [line], state: stRef.current, tone: 'none', by: 'rules', stop: !voice.current }, tk);
  };
  /** The tour ends: seen to the end, skipped, or left for something she said. It is not offered again. */
  const endTour = (said?: string) => {
    tourRef.current = null;
    setTour(null);
    store.tourDone();
    if (said !== undefined) return;
    const tk = newToken();
    hush();
    const line = t('बस इतना ही। अब माइक छूकर पहला बच्चा बोलिए।');
    store.push([{ k: 'darz', text: line }]);
    void sayThen({ items: [], say: [line], show: [line], state: stRef.current, tone: 'ok', by: 'rules', stop: true }, tk);
  };
  const tourNext = () => { const n = tourRef.current; if (n === null) return; if (n + 1 < TOUR.length) showTour(n + 1); else endTour(); };

  const respond = (text: string, shown?: string, auto = true) => {
    if (NEW_CHAT.test(text.trim())) { if (tourRef.current !== null) endTour(''); freshChat(); return; }
    if (tourRef.current !== null && TOUR_NEXT.test(text.trim()) && text.trim().split(/\s+/).length <= 3) { setHeard(''); tourNext(); return; }
    if (tourRef.current !== null) endTour(text);
    if (TOUR_ASK.test(text.trim())) { store.push([{ k: 'said', text: shown ?? text }]); setHeard(''); showTour(0); return; }
    const tk = newToken();
    hush();
    setProblem(null);
    setHeard('');
    store.push([{ k: 'said', text: shown ?? text }]);
    setPhase('thinking');
    queue.current = queue.current.then(async () => {
      let o: Out;
      try { o = await handle(text, stRef.current, { ...io(), auto }); }
      catch { o = { items: [{ k: 'darz', text: T[store.get().lang].notClear }], say: [T[store.get().lang].notClear], show: [], state: stRef.current, tone: 'none', by: 'rules' }; }
      apply(o);
      if (o.tour) { if (live(tk)) showTour(0); return; }
      if (live(tk)) void sayThen(o, tk);
    });
  };

  const listenOnce = async (quiet: boolean) => {
    const tk = newToken();
    hush();
    if (!canListen()) { setProblem('nomic'); setTyping(true); setPhase('idle'); return; }
    if (!navigator.onLine) { setProblem('offline'); setTyping(true); setPhase('idle'); return; }
    setProblem(null);
    setHeard('');
    beep('start');
    // Let the start tone finish first: on a laptop the microphone hears the speakers.
    await pause(240);
    if (!live(tk)) return;
    setPhase('listening');
    const open = stRef.current.open;
    const child = open && 'draft' in open && open.draft.childId ? kid(open.draft.childId) : undefined;
    const hint: Field | undefined = open?.name === 'check' ? open.field : open?.name === 'listen' && (open.purpose === 'weight' || open.purpose === 'height') ? open.purpose : undefined;
    // After an answer the microphone waits a short while for the next child; a question waits longer.
    // A yes or no, a girl or a boy, "kal": a short answer is expected, so a shorter pause ends it.
    const short = open?.name === 'check' || open?.name === 'newchild' || open?.name === 'confirm' || (!open && referWaiting());
    smooth.current = 0;
    const h = listen(setHeard, setLoud, quiet && !open ? 9000 : 20000, (g) => chooseBest(g, { roster: ROSTER, child, hint }), () => setPhase('thinking'), short ? 850 : 1300, level);
    handleRef.current = h;
    const r = await h.done;
    if (!live(tk)) return;
    handleRef.current = null;
    if (r.text.trim()) { beep('stop'); respond(r.text.trim()); return; }
    setPhase('idle');
    setHeard('');
    if (r.error === 'denied') setProblem('denied');
    else if (r.error === 'no-mic') setProblem('hardware');
    else if (r.error === 'network') setProblem(navigator.onLine ? 'service' : 'offline');
    else if (!quiet) setProblem('retry');
  };

  const referWaiting = () => { const r = todays(store.get()).find((x) => x.childId === stRef.current.last); return !!r && r.zone === 'red' && !r.referral; };

  const onMic = () => {
    if (phase === 'listening') { handleRef.current?.stop(); return; }
    voice.current = true;
    listenOnce(false);
  };
  const send = (text: string) => { voice.current = false; respond(text); };
  /** A tap on a question card answers it; it does not change whether she is speaking or typing. */
  const tap = (text: string, shown: string) => respond(text, shown, false);
  const local = (o: Out) => { const tk = newToken(); hush(); apply(o); void sayThen(o, tk); };
  const dismiss = () => { newToken(); hush(); keep({ ...stRef.current, open: null, queue: [] }); setPhase('idle'); };
  const refer = (childId: string, status: 'done' | 'tomorrow') => {
    const tk = newToken();
    hush();
    store.setReferral(childId, status);
    const line = status === 'done' ? T[lang].referDone : T[lang].referTomorrow;
    store.push([{ k: 'note', tone: 'refer', childId, status }]);
    void sayThen({ items: [], say: [line], show: [], state: stRef.current, tone: 'ok', by: 'rules' }, tk);
  };

  useEffect(() => {
    setSink((x) => send(x));
    if (feed && !fed.current) { fed.current = true; send(feed); }
    return () => { setSink(null); cancelVoice(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A line nobody could hear (no natural voice, and the phone's own voice stayed silent): say so on screen.
  useEffect(() => {
    const on = (e: Event) => { const r = (e as CustomEvent<SpeakReport>).detail; if (r.how === 'none') setProblem('mute'); else setProblem((p) => (p === 'mute' ? null : p)); };
    window.addEventListener('darz:speak', on);
    return () => window.removeEventListener('darz:speak', on);
  }, []);

  // A record made on a phone call arrives from the server: it joins the thread like any other.
  useEffect(() => {
    const have = new Set(thread.filter((i) => i.k === 'record' && i.date === today()).map((i) => (i.k === 'record' ? i.childId : '')));
    const fresh = recs.filter((r) => r.via === 'phone' && !have.has(r.childId));
    if (fresh.length) store.push(fresh.map((r) => ({ k: 'record' as const, childId: r.childId })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recs.length]);


  // The thread is read as turns: what she said, and what came of it. Every turn but the last is one line in the
  // log; only the turn in hand is shown in full. A record that was later corrected shows once, where it was corrected.
  const start = chatStart(s);
  const turns = useMemo(() => {
    const newest = new Map<string, string>();
    for (const i of thread) if (i.k === 'record') newest.set(`${i.childId}|${i.date}`, i.id);
    const list: Turn[] = [];
    const chatOf = (at: number) => Math.max(0, ...(s.chats || []).filter((c) => c <= at));
    for (const i of thread) {
      const prev = list[list.length - 1];
      if (i.k === 'said' || !prev || prev.date !== i.date || prev.chat !== chatOf(i.at)) list.push({ id: i.id, at: i.at, chat: chatOf(i.at), date: i.date, out: [] });
      const turn = list[list.length - 1];
      if (i.k === 'said') turn.said = i.text;
      else if (i.k === 'darz') turn.darz = turn.darz ? `${turn.darz} ${i.text}` : i.text;
      else if (i.k !== 'record' || newest.get(`${i.childId}|${i.date}`) === i.id) turn.out.push(i);
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread, s.chats]);
  // The chat in hand, and every chat before it (shown above, when she scrolls up).
  const current = turns.filter((x) => x.at >= start);
  const before = turns.filter((x) => x.at < start && (x.out.length || x.darz));
  const now = current[current.length - 1];
  const log = current.slice(0, -1).filter((x) => x.out.length || x.darz);
  const quietDay = !current.length;
  const ideas = useMemo(() => (quietDay ? suggest(s, lang) : []), [quietDay, s, lang]);

  // An empty chat fills the screen, so earlier chats are there only when she scrolls up.
  const [tall, setTall] = useState(0);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setTall(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The newest line is always in view.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: current.length ? 'smooth' : 'auto' });
  }, [thread.length, phase, st.open, heard, typing, start, tall]);

  // What has been understood so far, shown while she is still speaking.
  const seen = useMemo(() => {
    const open = st.open;
    const hint: Field | undefined = open?.name === 'check' ? open.field : open?.name === 'listen' && (open.purpose === 'weight' || open.purpose === 'height') ? open.purpose : undefined;
    const p = parseUtterance(heard, hint);
    const held = open && 'draft' in open && open.draft.childId ? kid(open.draft.childId) : undefined;
    const m = held ? { child: held } : matchChild(heard, ROSTER);
    return { child: m.child, weight: p.weight, height: p.height };
  }, [heard, st.open]);

  const status = problem ? t(HELP[problem])
    : phase === 'listening' ? t('सुन रही हूँ… रुकेंगी तो समझ लूँगी')
    : phase === 'thinking' ? t('समझ रही हूँ…')
    : phase === 'speaking' ? (caption ? <Said text={caption} spoken={spoken} /> : t('बता रही हूँ…'))
    : st.open ? t('जवाब बोलिए, या ऊपर छुएँ')
    : referWait ? t('बोलिए: “रेफ़र कर दिया” या “कल”')
    : quietDay ? t('छूकर बोलिए') : t('छूकर अगला बच्चा बोलिए');

  return (
    <div className="screen tk">
      <header className="tk-top">
        <span className="tk-date">{dateL(todayHi())} · {lang === 'en' ? WORKER.centreEn : WORKER.centreHi}</span>
        <span className="tk-topr">
          {canCall && <button className="tk-new press" onClick={() => { newToken(); hush(); setCalling(true); }} aria-label={t('दर्ज को कॉल')}><Icon name="call" size={17} weight={2.4} />{t('कॉल')}</button>}
          {!quietDay && <button className="tk-new press" onClick={freshChat} aria-label={t('नई बातचीत')}><Icon name="plus" size={18} weight={2.6} />{t('नई')}</button>}
          <button className="press" onClick={onProfile} aria-label={t('सेटिंग')}><WorkerFace size={38} /></button>
        </span>
      </header>
      <button className={'tk-day press' + (tour === 3 ? ' tk-spot' : '')} onClick={() => setSheet(true)} aria-label={t('बच्चों की सूची')}>
        <span className="tk-n"><b key={day.done.length}>{day.done.length}</b><small> / {total} {t('बच्चे')}</small></span>
        <span className="tk-pills" style={{ gridTemplateColumns: `repeat(${total}, 1fr)` }}>
          {ROSTER.map((c) => {
            const r = recs.find((x) => x.childId === c.id);
            return <i key={c.id + (r?.zone ?? '')} className={r ? 'on' : day.away.some((a) => a.id === c.id) ? 'away' : ''} style={r ? { background: ZONES[r.zone].solid } : undefined} />;
          })}
        </span>
        <Icon name="list" size={20} color="var(--ink2)" weight={2} />
      </button>

      <div className="tk-thread scroll" ref={scroller}>
        <div className="tk-items">
          {before.length > 0 && <Log turns={before} records={s.records} lang={lang} openId={openId} onToggle={(id) => setOpenId(openId === id ? null : id)} history />}
          {before.length > 0 && !quietDay && <div className="tk-chathead">{t('अभी की बातचीत')}</div>}
          {log.length > 0 && <Log turns={log} records={s.records} lang={lang} openId={openId} onToggle={(id) => setOpenId(openId === id ? null : id)} />}

          {now?.said && <div key={now.id} className="tk-said">“{now.said}”</div>}
          {now?.out.map((i) => <Card key={i.id} i={i} rec={i.k === 'record' ? s.records.find((r) => r.childId === i.childId && r.date === i.date) : undefined} lang={lang} onRefer={refer} onSummary={onSummary} />)}
          {now?.darz && phase !== 'thinking' && <div key={now.id + 'd'} className={'tk-voice' + (spoken && now.darz.includes(spoken.line) ? ' live' : '')}><i className="tk-me" aria-hidden>द</i><span role="button" tabIndex={0} title={t('फिर से सुनिए')} onClick={() => void again(now.darz!)} onKeyDown={(e) => { if (e.key === 'Enter') void again(now.darz!); }}><Said text={now.darz} spoken={spoken} /></span></div>}

          {tour !== null && <Tour step={tour} spoken={spoken} onNext={tourNext} onSkip={() => endTour('')} onAsk={(q) => { endTour(q); send(q); }} />}

          {quietDay && tour === null && !st.open && phase === 'idle' && (
            <div className="tk-hello" style={tall ? { minHeight: tall - 8 } : undefined}>
              {before.length > 0 && <span className="tk-up"><Icon name="up" size={14} weight={2.4} />{t('पिछली बातचीत ऊपर है')}</span>}
              <WorkerFace size={before.length ? 96 : 132} wave />
              <h1>{t('नमस्ते')} {lang === 'en' ? WORKER.callEn : 'दीदी'}{lang === 'en' ? '.' : '।'}<br /><span>{t('बोलिए, दर्ज हो जाएगा।')}</span></h1>
              <div className="tk-eg">
                <span className="tk-label">{t('आज के लिए: बोलिए, या छुइए')}</span>
                {(ideas.length ? ideas : EXAMPLES[lang].map((e): Suggestion => ({ kind: 'say', text: e.text, tag: e.tag }))).map((e) => (
                  <button key={e.text} className={'press' + (e.kind === 'tour' ? ' tour' : '')} onClick={() => idea(e)}>
                    <span>“{e.text}”{e.kind === 'tour' && <em>{t('एक मिनट में: क्या बोलें, सब कहाँ है')}</em>}{e.kind === 'visit' && <em>{whyL(e)}</em>}{e.kind === 'refer' && <em>{t('आज गंभीर, अभी रेफ़र नहीं')}</em>}</span>
                    <small>{t(e.tag)}</small>
                  </button>
                ))}
              </div>
            </div>
          )}

          {st.open && phase !== 'listening' && <Ask v={st.open} tap={tap} onPick={(id) => local(choose(id, stRef.current, lang))} onDismiss={dismiss} />}

          {phase === 'thinking' && <div className="tk-dots" aria-label={t('समझ रही हूँ…')}><b /><b /><b /></div>}

          {phase === 'listening' && (
            <div className="tk-live" aria-live="polite">
              <span className="tk-label">{st.open ? t('जवाब सुन रही हूँ') : t('सुन रही हूँ')}</span>
              <div className="tk-words">{heard ? <>“{heard}<em>…</em>”</> : <em>{st.open?.name === 'check' ? `${t('“हाँ”, या सही')} ${wordOf(st.open.field)}` : st.open ? t('बोलिए…') : t('बच्चे का नाम, वज़न, लंबाई…')}</em>}</div>
              {(seen.child || seen.weight !== undefined || seen.height !== undefined) && (
                <div className="tk-got">
                  {seen.child && <span><Icon name="check" size={14} weight={3.2} />{nm(seen.child)}</span>}
                  {(['weight', 'height'] as const).map((f) => {
                    const v = seen[f];
                    if (v === undefined) return heard && !st.open ? <span key={f} className="wait">{wordOf(f)} …</span> : null;
                    const doubt = seen.child && !checkValue(seen.child, f, v).ok;
                    return <span key={f} className={doubt ? 'doubt' : ''}><Icon name="check" size={14} weight={3.2} />{fmt(v)} {unitOf(f)}{doubt ? ' ?' : ''}</span>;
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="tk-dock">
        {typing && (
          <form onSubmit={(e) => { e.preventDefault(); const x = typed.trim(); if (x) { send(x); setTyped(''); } }}>
            <input className="field" id="darz-typed" name="visit" autoComplete="off" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('यहाँ लिखिए…')} aria-label={t('लिखकर बताइए')} />
            <button className="tk-send press" aria-label={t('भेजें')}><Icon name="up" size={22} color="#fff" weight={2.6} /></button>
          </form>
        )}
        <span key={phase === 'speaking' ? caption : phase} className={'tk-state' + (problem ? ' warn' : '') + (phase === 'speaking' && !problem && caption ? ' cap live' : '')} role="status">{status}</span>
        <div className="tk-ctl">
          <button className={'tk-side press' + (tour === 3 ? ' tk-spot' : '')} onClick={() => setSheet(true)} aria-label={t('बच्चों की सूची')}><Icon name="list" size={22} weight={2} /></button>
          <button className={`tk-mic ${phase}${loud ? ' loud' : ''}${tour === 0 ? ' tk-spot' : ''}`} onClick={onMic} aria-label={phase === 'listening' ? t('बोलना पूरा') : t('छूकर बोलिए')}>
            {phase === 'listening' ? <span className="tk-bars" ref={bars}>{SHAPE.map((h, n) => <i key={n} style={{ height: `${Math.round(18 + h * 26)}px`, animationDelay: `${n * 0.09}s` }} />)}</span>
              : phase === 'thinking' ? <span className="tk-wait"><b /><b /><b /></span>
              : <Icon name="mic" size={32} color="#fff" weight={2} />}
          </button>
          <button className={'tk-side press' + (typing ? ' on' : '')} onClick={() => setTyping(!typing)} aria-label={t('लिखकर बताइए')} aria-pressed={typing}><Icon name="keyboard" size={22} weight={2} /></button>
        </div>
      </div>

      {calling && <CallDarz onClose={() => setCalling(false)} />}

      {sheet && <Register onClose={() => setSheet(false)} onProfile={onProfile} onSummary={onSummary}
        onPick={(id) => { setSheet(false); local(startFor(id, stRef.current, lang)); }} />}
    </div>
  );
}

/** The tour, one step at a time: what Darz says, and an example of it to look at. Nothing in it is saved. */
const TOUR: { title: string; say: string }[] = [
  { title: 'एक बार बोलिए', say: 'माइक छूकर बच्चे का नाम, वज़न और लंबाई एक साथ बोलिए। मैं रिकॉर्ड भरकर पढ़ दूँगी और ज़ोन बता दूँगी।' },
  { title: 'रंग बताता है सेहत', say: 'हरा मतलब ठीक। पीला मतलब वज़न कम, खाने की सलाह दीजिए। लाल मतलब गंभीर, आज ही एन आर सी भेजिए।' },
  { title: 'गलती हो तो बोल दीजिए', say: 'कुछ गलत सुना हो तो बस बोलिए, जैसे नहीं, लंबाई पचासी। मैं ठीक कर दूँगी।' },
  { title: 'सब कहाँ रहता है', say: 'ऊपर की पट्टी में आज की गिनती है। उसे या नीचे सूची का बटन छुएँ, तो हर बच्चा और उसका पिछला रिकॉर्ड दिखेगा। सब आपके फ़ोन में रहता है।' },
  { title: 'कुछ भी पूछिए', say: 'जो आप बोलती हैं, मुझे याद रहता है। पूछिए कितने बाकी हैं, किसी बच्चे का पिछला वज़न, या काम का कोई भी सवाल।' },
];
const TOUR_QS = ['कितने बच्चे बाकी हैं?', 'गुड़िया का पिछला वज़न कितना था?', 'बच्चे का वज़न कम है तो क्या खिलाएँ?'];

function Tour({ step, spoken, onNext, onSkip, onAsk }: { step: number; spoken: Spoken | null; onNext(): void; onSkip(): void; onAsk(q: string): void }) {
  const s = TOUR[step];
  const last = step === TOUR.length - 1;
  const pinky = ROSTER[0];
  const sample = assess(pinky.sex, pinky.ageMonths, 8.3, 84);
  return (
    <div className="tk-tour" key={step}>
      <div className="tk-tour-top">
        <span className="tk-label">{t('सीखिए')} · {step + 1}/{TOUR.length}</span>
        <span className="tk-tour-dots">{TOUR.map((_, n) => <i key={n} className={n <= step ? 'on' : ''} />)}</span>
      </div>
      <h3>{t(s.title)}</h3>
      <div className="tk-tour-show">
        {(step === 0 || step === 2) && <span className="tk-tour-eg">{t('उदाहरण')}</span>}
        {step === 0 && sample && <>
          <div className="tk-said">“{t('पिंकी, आठ किलो तीन सौ, लंबाई चौरासी')}”</div>
          <RecordCard c={pinky} rec={{ childId: pinky.id, date: today(), weight: 8.3, height: 84, notes: [], zone: sample.zone, z: sample.z, sd3: sample.sd3, sd2: sample.sd2, at: 0 }} lang={store.get().lang} live={false} onRefer={() => {}} />
        </>}
        {step === 1 && <div className="tk-tour-zones">
          {(['green', 'yellow', 'red'] as const).map((z) => (
            <div key={z} style={{ background: ZONES[z].tint, color: ZONES[z].deep }}>
              <i className="dot" style={{ background: ZONES[z].solid }} /><b>{t(z === 'green' ? 'ठीक' : ZONES[z].label)}</b><span>{t(z === 'green' ? 'अगले महीने फिर तौलिए' : z === 'yellow' ? 'पोषण की सलाह दीजिए' : 'आज ही NRC भेजिए')}</span>
            </div>
          ))}
        </div>}
        {step === 2 && <>
          <div className="tk-said">“{t('नहीं, लंबाई पचासी')}”</div>
          <div className="tk-tour-fix"><span>{t('लंबाई')}</span><s>84</s><Icon name="check" size={15} weight={3} /><b>85 {t('सेमी')}</b></div>
        </>}
        {step === 3 && <ul className="tk-tour-where">
          <li><Icon name="up" size={16} weight={2.6} /><span><b>{t('ऊपर की पट्टी')}</b>{t('आज कितने बच्चे हो गए, कौन बाकी')}</span></li>
          <li><Icon name="list" size={16} weight={2.4} /><span><b>{t('सूची का बटन')}</b>{t('हर बच्चा, उसका पिछला रिकॉर्ड, नया बच्चा जोड़ें')}</span></li>
          <li><Icon name="keyboard" size={16} weight={2.4} /><span><b>{t('कीबोर्ड')}</b>{t('बोल न सकें तो लिखिए')}</span></li>
          <li><Icon name="check" size={16} weight={3} /><span><b>{t('आपके फ़ोन में')}</b>{t('नेटवर्क न हो, तब भी कुछ नहीं खोता')}</span></li>
        </ul>}
        {step === 4 && <div className="tk-tour-qs">{TOUR_QS.map((q) => <button key={q} className="press" onClick={() => onAsk(t(q))}>“{t(q)}”</button>)}</div>}
      </div>
      <p className="tk-tour-say"><Said text={t(s.say)} spoken={spoken} /></p>
      <div className={'tk-btns' + (last ? ' one' : '')}>
        <button className="tk-b ink press" onClick={onNext}>{last ? t('शुरू करें') : t('आगे')}</button>
        {!last && <button className="tk-b line press" onClick={onSkip}>{t('छोड़ें')}</button>}
      </div>
    </div>
  );
}

/** The line Darz is saying, and the word it has reached (-1 before the first). */
interface Spoken { line: string; word: number }

/**
 * Darz's words as it says them: what is already said in ink, the word being said and those before it in ink,
 * the rest of the line and what follows in grey. Outside the line being said, plain text.
 */
function Said({ text, spoken }: { text: string; spoken: Spoken | null }) {
  const at = spoken ? text.indexOf(spoken.line) : -1;
  if (!spoken || at < 0) return <>{text}</>;
  const words = wordsOf(spoken.line);
  const after = text.slice(at + spoken.line.length);
  return (
    <>
      {text.slice(0, at)}
      {words.map((w, i) => <span key={i} className={'w' + (i <= spoken.word ? ' on' : '')}>{w}{i < words.length - 1 ? ' ' : ''}</span>)}
      {after && <span className="w">{after}</span>}
    </>
  );
}

/** One exchange: what she said, what was done about it, and anything Darz said that no card shows. */
interface Turn { id: string; at: number; chat: number; date: string; said?: string; darz?: string; out: Item[] }

const LOCALE = (lang: Lang) => (lang === 'en' ? 'en-IN' : lang === 'mr' ? 'mr-IN' : 'hi-IN');
const timeL = (at: number, lang: Lang) => new Date(at).toLocaleTimeString(LOCALE(lang), { hour: 'numeric', minute: '2-digit' });
/** Earlier chats are grouped by day for this week, then by week. */
function groupLabel(date: string, lang: Lang): string {
  const d = new Date(date + 'T12:00:00');
  const n = new Date(today() + 'T12:00:00');
  const days = Math.round((n.getTime() - d.getTime()) / 86400000);
  if (days <= 0) return { hi: 'आज, पहले', mr: 'आज, आधी', en: 'Earlier today' }[lang];
  if (days === 1) return { hi: 'बीता कल', mr: 'काल', en: 'Yesterday' }[lang];
  if (days < 7) return d.toLocaleDateString(LOCALE(lang), { weekday: 'long', day: 'numeric', month: 'long' });
  const mon = new Date(d.getTime() - ((d.getDay() + 6) % 7) * 86400000);
  const sun = new Date(mon.getTime() + 6 * 86400000);
  const f = (x: Date, m: boolean) => x.toLocaleDateString(LOCALE(lang), m ? { day: 'numeric', month: 'short' } : { day: 'numeric' });
  return `${f(mon, mon.getMonth() !== sun.getMonth())} – ${f(sun, true)}`;
}

/** Why a child is on the empty chat's list. */
function whyL(e: Extract<Suggestion, { kind: 'visit' }>): string {
  if (e.why === 'pending') return t('अधूरा छोड़ा था');
  const w = e.last?.weight !== undefined ? `${t('पिछले महीने')} ${fmt(e.last.weight)} ${t('किलो')}` : t('आज बाकी');
  return e.why === 'red' ? `${w} · ${t('गंभीर')}` : e.why === 'yellow' ? `${w} · ${t('वज़न कम')}` : e.why === 'away' ? `${w} · ${t('पिछली बार नहीं आया')}` : w;
}

const dayLabel = (date: string, lang: Lang) => new Date(date + 'T12:00:00').toLocaleDateString(LOCALE(lang), { day: 'numeric', month: 'long' });

/** What a log line says about one thing that was done. */
function lineOf(i: Item, rec: Rec | undefined, lang: Lang): { c?: Child; dot?: string; title: string; right: string } | null {
  if (i.k === 'record') {
    const c = kid(i.childId);
    if (!c || !rec) return null;
    return { c, dot: ZONES[rec.zone].solid, title: nm(c), right: `${fmt(rec.weight)} ${t('किलो')} · ${fmt(rec.height)} ${t('सेमी')}` };
  }
  if (i.k === 'note') {
    const c = kid(i.childId);
    if (!c) return null;
    const right = i.tone === 'away' ? t('नहीं आया') : i.tone === 'added' ? t('नया बच्चा जोड़ा') : i.tone === 'refer' ? (i.status === 'done' ? t('रेफ़र कर दिया') : t('कल रेफ़र')) : t('हटाया');
    return { c, title: nm(c), right };
  }
  if (i.k === 'answer') return { title: i.kind === 'summary' ? t('आज का सार') : t('कितने बाकी'), right: `${i.done} ${t('हो गए')} · ${i.left.length} ${t('बाकी')}` };
  return null;
}

/** Everything done before the turn in hand, one line each. A tap opens a line to show what she said. */
function Log({ turns, records, lang, openId, onToggle, history }: { turns: Turn[]; records: Rec[]; lang: Lang; openId: string | null; onToggle(id: string): void; history?: boolean }) {
  const rows: React.ReactNode[] = [];
  let head = '';
  let chat = -1;
  for (const turn of turns) {
    const h = history ? groupLabel(turn.date, lang) : turn.date === today() ? t('आज अब तक') : dayLabel(turn.date, lang);
    if (h !== head) { head = h; chat = turn.chat; rows.push(<div key={'d' + turn.id} className="tk-loghead">{h}</div>); }
    else if (history && turn.chat !== chat) { chat = turn.chat; rows.push(<div key={'c' + turn.id} className="tk-logsep">{timeL(turn.at, lang)}</div>); }
    // A child added and weighed in one breath is one line, the record: it already says who.
    const weighed = new Set(turn.out.flatMap((i) => (i.k === 'record' ? [i.childId] : [])));
    const lines = turn.out.filter((i) => !(i.k === 'note' && i.tone === 'added' && weighed.has(i.childId))).map((i) => ({ i, l: lineOf(i, i.k === 'record' ? records.find((r) => r.childId === i.childId && r.date === i.date) : undefined, lang) })).filter((x) => x.l);
    const open = openId === turn.id;
    // A question and its answer, with nothing written: the line is her question.
    if (!lines.length) {
      if (!turn.darz) continue;
      rows.push(
        <button key={turn.id} className={'tk-line press' + (open ? ' open' : '')} onClick={() => onToggle(turn.id)} aria-expanded={open}>
          <span className="ico"><Icon name="speaker" size={15} weight={2} /></span>
          <b className="q">{turn.said ? `“${turn.said}”` : turn.darz}</b>
          {open && <span className="more">{turn.darz && <span className="dz">{turn.darz}</span>}</span>}
        </button>,
      );
      continue;
    }
    lines.forEach(({ i, l }, n) => rows.push(
      <button key={i.id} className={'tk-line press' + (open ? ' open' : '')} onClick={() => onToggle(turn.id)} aria-expanded={open}>
        {l!.dot ? <i className="dot" style={{ background: l!.dot }} /> : <i className="dot none" />}
        <b>{l!.title}</b>
        {l!.right.split(' · ').map((x) => <span key={x}>{x}</span>)}
        {open && n === lines.length - 1 && (turn.said || turn.darz) && <span className="more">{turn.said && <q>{turn.said}</q>}{turn.darz && <span className="dz">{turn.darz}</span>}</span>}
      </button>,
    ));
  }
  return <div className="tk-log">{rows}</div>;
}

/** One thing done in the turn in hand, in full. */
function Card({ i, rec, lang, onRefer, onSummary }: { i: Item; rec?: Rec; lang: Lang; onRefer(id: string, s: 'done' | 'tomorrow'): void; onSummary(): void }) {
  if (i.k === 'record') {
    const c = kid(i.childId);
    return c && rec ? <RecordCard c={c} rec={rec} was={i.was} lang={lang} onRefer={onRefer} live={i.date === today()} /> : null;
  }
  if (i.k === 'note') {
    const l = lineOf(i, undefined, lang);
    return l?.c ? <div className="tk-note"><ChildFace id={l.c.id} sex={l.c.sex} size={36} /><b>{l.title}</b><small>{l.right}</small></div> : null;
  }
  if (i.k === 'answer') {
    const [g, y, r] = i.zones;
    const left = i.left.map(kid).filter((c): c is Child => !!c);
    const gone = i.away.map(kid).filter((c): c is Child => !!c);
    return (
      <div className="tk-ans">
        <div className="big">{i.done} {t('हो गए')} <small>· {i.left.length} {t('बाकी')}</small></div>
        {(left.length > 0 || gone.length > 0) && <div className="tk-chips">{left.map((c) => <span key={c.id}>{firstNm(c)}</span>)}{gone.map((c) => <span key={c.id} className="off">{firstNm(c)}</span>)}</div>}
        {i.done > 0 && <div className="tk-tally"><span><i className="dot" style={{ background: ZONES.green.solid }} />{g} {t('ठीक')}</span><span><i className="dot" style={{ background: ZONES.yellow.solid }} />{y} {t('वज़न कम')}</span><span><i className="dot" style={{ background: ZONES.red.solid }} />{r} {t('गंभीर')}</span></div>}
        {i.kind === 'summary' && i.done > 0 && <button className="tk-b line press" onClick={onSummary}>{t('आज का सार और फ़ॉर्म देखें')}</button>}
      </div>
    );
  }
  return null;
}

/** A saved record: the child, the two numbers, the zone, and for a red zone the one thing to do. Nothing else. */
function RecordCard({ c, rec, was, live: today_, onRefer }: { c: Child; rec: Rec; was?: { weight: number; height: number }; lang: Lang; live: boolean; onRefer(id: string, s: 'done' | 'tomorrow'): void }) {
  const z = ZONES[rec.zone];
  const next = rec.zone === 'green' ? '' : rec.zone === 'yellow' ? t(z.sub)
    : rec.referral === 'done' ? t('NRC रेफ़र कर दिया') : rec.referral === 'tomorrow' ? t('कल NRC रेफ़र करना है') : t(z.action);
  return (
    <div className="tk-rec">
      <div className="head">
        <ChildFace id={c.id} sex={c.sex} size={40} />
        <div className="name">{nm(c)}</div>
        <span className="saved"><Icon name="check" size={15} weight={3} />{was ? t('बदला') : rec.via === 'phone' ? t('फ़ोन से') : t('दर्ज')}</span>
      </div>
      <div className="nums">
        {(['weight', 'height'] as const).map((f) => (
          <div key={f}>
            <div className="v">{fmt(rec[f])}<small>{unitOf(f)}</small></div>
            <div className="d">{was && was[f] !== rec[f] ? `${t('पहले')} ${fmt(was[f])}` : delta(f, rec[f], c.last[f])}</div>
          </div>
        ))}
      </div>
      {rec.notes.length > 0 && <div className="was">{rec.notes.join(' · ')}</div>}
      <div className="zone" style={{ background: z.tint, color: z.deep }}><i className="dot" style={{ background: z.solid }} />{t(z.label)}{next && <span>{next}</span>}</div>
      {rec.zone === 'red' && today_ && !rec.referral && (
        <div className="tk-btns"><button className="tk-b ink press" onClick={() => onRefer(c.id, 'done')}>{t('रेफ़र कर दिया')}</button><button className="tk-b line press" onClick={() => onRefer(c.id, 'tomorrow')}>{t('कल')}</button></div>
      )}
    </div>
  );
}

/** The question Darz is waiting on, in the thread, with the answers as buttons for when speaking is not possible. */
function Ask({ v, tap, onPick, onDismiss }: { v: View; tap(text: string, shown: string): void; onPick(id: string): void; onDismiss(): void }) {
  if (!('draft' in v)) return null;
  const d = v.draft;
  const c = d.childId ? kid(d.childId) : undefined;
  const close = <button className="tk-x press" onClick={onDismiss} aria-label={t('रद्द करें')}><Icon name="x" size={16} weight={2.6} /></button>;
  const slots = c && (
    <div className="tk-slots">
      {(['weight', 'height'] as const).map((f) => (
        <span key={f} className={d[f] === undefined ? 'need' : ''}>{wordOf(f)} <b>{d[f] === undefined ? '?' : `${fmt(d[f])} ${unitOf(f)}`}</b></span>
      ))}
    </div>
  );
  switch (v.name) {
    case 'check': {
      if (!c) return null;
      const f = v.field;
      const last = c.last[f];
      const other: Field = f === 'weight' ? 'height' : 'weight';
      const value = `${fmt(d[f])} ${unitOf(f)}`;
      return (
        <div className="tk-ask">
          <div className="l"><span>{nm(c)} · {t('पक्का कर लूँ?')}</span>{close}</div>
          <div className="q">{value}?</div>
          <div className="s">{last !== undefined ? `${t('पिछले महीने')} ${fmt(last)} ${unitOf(f)}। ` : ''}{t('अभी दर्ज नहीं किया।')}</div>
          <div className="tk-btns"><button className="tk-b ink press" onClick={() => tap('haan', `${t('हाँ')}, ${value}`)}>{t('हाँ')}, {fmt(d[f])} {t('लिखो')}</button><button className="tk-b line press" onClick={() => tap('nahi', t('नहीं'))}>{t('नहीं')}</button></div>
          {d[other] !== undefined && <div className="ok"><Icon name="check" size={15} weight={3} />{wordOf(other)} {fmt(d[other])} {unitOf(other)}</div>}
        </div>
      );
    }
    case 'which':
      return (
        <div className="tk-ask">
          <div className="l"><span>{t('कौन सा बच्चा?')}</span>{close}</div>
          <div className="tk-who">
            {(d.candidates || []).map(kid).filter((k): k is Child => !!k).map((k) => (
              <button key={k.id} className="press" onClick={() => onPick(k.id)}><ChildFace id={k.id} sex={k.sex} size={40} /><span><b>{nm(k)}</b><small>{aboutL(k, false)}</small></span></button>
            ))}
          </div>
        </div>
      );
    case 'newchild':
      return (
        <div className="tk-ask">
          <div className="l"><span>{t('नया बच्चा?')}</span>{close}</div>
          <div className="q sm">{d.newName}</div>
          <div className="s">{t('यह नाम सूची में नहीं है। जोड़ना हो तो बताइए, लड़की है या लड़का।')}</div>
          <div className="tk-btns two"><button className="tk-b ink press" onClick={() => tap('ladki', t('लड़की'))}>{t('लड़की')}</button><button className="tk-b ink press" onClick={() => tap('ladka', t('लड़का'))}>{t('लड़का')}</button></div>
          <button className="tk-link press" onClick={() => tap('nahi', t('नहीं, नाम गलत सुना'))}>{t('नहीं, नाम गलत सुना')}</button>
        </div>
      );
    case 'confirm':
      if (!c) return null;
      return (
        <div className="tk-ask">
          <div className="l"><span>{nm(c)} · {t('क्या बदलना है?')}</span>{close}</div>
          <div className="tk-btns two"><button className="tk-b line press" onClick={() => tap('vajan', t('वज़न'))}>{t('वज़न')} · {fmt(d.weight)}</button><button className="tk-b line press" onClick={() => tap('lambai', t('लंबाई'))}>{t('लंबाई')} · {fmt(d.height)}</button></div>
        </div>
      );
    case 'listen':
      if (!c) return <div className="tk-ask"><div className="l"><span>{t('नाम बोलिए')}</span>{close}</div><div className="s">{t('बच्चे का नाम दोबारा बोलिए, या सूची में से चुनिए।')}</div></div>;
      return (
        <div className="tk-ask">
          <div className="l"><span>{t('बोलिए')}</span>{close}</div>
          <div className="tk-head"><ChildFace id={c.id} sex={c.sex} size={44} /><div><b>{nm(c)}</b><small>{aboutL(c)}</small></div></div>
          {slots}
          {d.dropped && <div className="s">{fmt(d.dropped.value)} {unitOf(d.dropped.field)}: {t('यह हो नहीं सकता, फिर बोलिए')}</div>}
        </div>
      );
    default:
      return null;
  }
}

/** The register: every child and where they stand today. A tap starts that child's visit. */
function Register({ onClose, onPick, onProfile, onSummary }: { onClose(): void; onPick(id: string): void; onProfile(): void; onSummary(): void }) {
  const s = useStore();
  const day = dayOf(s);
  const recs = todays(s);
  const order = [...day.left, ...day.away, ...day.done];
  return (
    <div className="tk-sheet" role="dialog" aria-label={t('बच्चों की सूची')}>
      <button className="tk-scrim" onClick={onClose} aria-label={t('बंद करें')} />
      <div className="tk-panel">
        <div className="tk-grab" />
        <div className="tk-sheethead">
          <div><h2>{t('बच्चों की सूची')}</h2><span>{day.done.length} {t('हो गए')} · {day.left.length} {t('बाकी')}{day.away.length ? ` · ${day.away.length} ${t('नहीं आए')}` : ''}</span></div>
          <button className="tk-side press" onClick={onClose} aria-label={t('बंद करें')}><Icon name="x" size={20} weight={2.4} /></button>
        </div>
        <div className="tk-list scroll">
          {order.map((c) => {
            const r = recs.find((x) => x.childId === c.id);
            const gone = day.away.some((a) => a.id === c.id);
            return (
              <button key={c.id} className="press" onClick={() => onPick(c.id)}>
                <ChildFace id={c.id} sex={c.sex} size={42} />
                <span><b>{nm(c)}</b><small>{r ? `${fmt(r.weight)} ${t('किलो')} · ${fmt(r.height)} ${t('सेमी')}` : gone ? t('आज नहीं आया') : aboutL(c)}</small></span>
                {r ? <em style={{ background: ZONES[r.zone].tint, color: ZONES[r.zone].deep }}><i className="dot" style={{ background: ZONES[r.zone].solid }} />{t(ZONES[r.zone].label)}</em> : <em>{gone ? t('नहीं आया') : t('बाकी')}</em>}
              </button>
            );
          })}
        </div>
        <div className="tk-btns two">
          <button className="tk-b line press" onClick={onSummary}><Icon name="form" size={20} weight={2} />{t('आज का सार')}</button>
          <button className="tk-b line press" onClick={onProfile}><Icon name="gear" size={20} weight={2} />{t('सेटिंग')}</button>
        </div>
      </div>
    </div>
  );
}
