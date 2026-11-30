// Speech in and speech out, using what the browser already has. No keys, no server.
// Listening: Chrome's speech recognition (needs internet). Speaking: the phone's own Hindi voice.

let token = 0;
let currentRec: any = null;

/** Each screen takes a token; when the screen changes, old voice work sees it is stale and stops. */
export const newToken = () => ++token;
export const live = (t: number) => t === token;

export function cancelVoice() {
  token++;
  try { currentRec?.abort(); } catch { /* already stopped */ }
  currentRec = null;
  try { window.speechSynthesis?.cancel(); } catch { /* no synth */ }
}

/** Stop any sound and listening right now, but keep the current screen's work alive. */
export function hush() {
  try { currentRec?.abort(); } catch { /* already stopped */ }
  try { window.speechSynthesis?.cancel(); } catch { /* no synth */ }
}

const SR = (): any => (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
export const canListen = () => typeof window !== 'undefined' && !!SR();
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export interface ListenResult { text: string; error?: 'denied' | 'no-speech' | 'network' | 'other' }
/** Given the recogniser's guesses, best first, returns the one to keep. */
export type Chooser = (guesses: string[]) => string;
export interface ListenHandle { done: Promise<ListenResult>; stop(): void }

export function listen(onInterim: (t: string) => void, onSound?: (on: boolean) => void, maxMs = 20000, choose?: Chooser): ListenHandle {
  const Ctor = SR();
  if (!Ctor) return { done: Promise.resolve({ text: '', error: 'other' }), stop() {} };
  const rec = new Ctor();
  currentRec = rec;
  rec.lang = 'hi-IN';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = choose ? 5 : 1;
  let finalText = '';
  // Each finished stretch of speech, with every guess the recogniser offered for it.
  const parts: string[][] = [];
  let interim = '';
  let error: ListenResult['error'];
  const done = new Promise<ListenResult>((resolve) => {
    const timer = window.setTimeout(() => { try { rec.stop(); } catch { /* ended */ } }, maxMs);
    rec.onresult = (e: any) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          finalText += r[0].transcript + ' ';
          const guesses: string[] = [];
          for (let k = 0; k < r.length; k++) guesses.push(r[k].transcript);
          parts.push(guesses);
        }
        else interim += r[0].transcript;
      }
      onInterim((finalText + interim).trim());
    };
    rec.onspeechstart = () => onSound?.(true);
    rec.onspeechend = () => onSound?.(false);
    rec.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') error = 'denied';
      else if (e.error === 'no-speech') error = 'no-speech';
      else if (e.error === 'network') error = 'network';
      else if (e.error !== 'aborted') error = 'other';
    };
    rec.onend = () => {
      window.clearTimeout(timer);
      if (currentRec === rec) currentRec = null;
      onSound?.(false);
      let text = (finalText + interim).trim();
      if (choose && parts.length) {
        // Build whole-sentence guesses: the nth guess of every stretch, joined.
        const depth = Math.max(...parts.map((g) => g.length));
        const whole: string[] = [];
        for (let k = 0; k < depth; k++) whole.push((parts.map((g) => g[Math.min(k, g.length - 1)]).join(' ') + ' ' + interim).trim());
        const picked = choose(Array.from(new Set(whole)));
        if (picked && picked !== text) { text = picked; onInterim(text); }
      }
      resolve({ text, error });
    };
    try { rec.start(); } catch { resolve({ text: '', error: 'other' }); }
  });
  return { done, stop: () => { try { rec.stop(); } catch { /* ended */ } } };
}

let voices: SpeechSynthesisVoice[] = [];
if (canSpeak()) {
  const load = () => { voices = window.speechSynthesis.getVoices(); };
  load();
  window.speechSynthesis.addEventListener?.('voiceschanged', load);
}
export const hasHindiVoice = () => voices.some((v) => /^hi([-_]|$)/i.test(v.lang));

let slow = false;
export const setSlow = (s: boolean) => { slow = s; };

/** Says one line of Hindi and resolves when it has finished (or when it clearly never will). */
export function speak(text: string): Promise<void> {
  if (!canSpeak() || !text) return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'hi-IN';
    const v = voices.find((x) => /^hi([-_]|$)/i.test(x.lang));
    if (v) u.voice = v;
    u.rate = slow ? 0.8 : 0.95;
    let finished = false;
    const end = () => { if (!finished) { finished = true; window.clearTimeout(guard); resolve(); } };
    // Some browsers never fire "end"; do not let a missing event freeze the flow.
    const guard = window.setTimeout(end, 2500 + text.length * 140);
    u.onend = end;
    u.onerror = end;
    try { window.speechSynthesis.speak(u); } catch { end(); }
  });
}

let ctx: AudioContext | null = null;
/** Short tones so she knows the state without looking: listening started, stopped, saved, problem. */
export function beep(kind: 'start' | 'stop' | 'ok' | 'warn') {
  try {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = ctx || new AC();
    const c = ctx!;
    const notes = { start: [660, 880], stop: [660, 520], ok: [660, 990], warn: [330, 280] }[kind];
    notes.forEach((f, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t0 = c.currentTime + i * 0.09;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      o.connect(g).connect(c.destination);
      o.start(t0);
      o.stop(t0 + 0.14);
    });
  } catch { /* sound is a nicety */ }
}

export const buzz = (pattern: number | number[]) => {
  // Browsers only allow vibration after a touch; asking earlier just logs an error.
  if (!(navigator as any).userActivation?.hasBeenActive) return;
  try { navigator.vibrate?.(pattern); } catch { /* not on this device */ }
};
