// Speech in and speech out, using what the browser already has. No keys, no server.
// Listening: Chrome's speech recognition (needs internet). Speaking: the phone's own Hindi voice.

import { localeOf, type Lang } from './lang';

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

export type ListenError = 'denied' | 'no-mic' | 'no-speech' | 'network' | 'other';
export interface ListenResult { text: string; error?: ListenError; /** The browser's own error word, for the evaluator panel. */ code?: string }
/** Given the recogniser's guesses, best first, returns the one to keep. */
export type Chooser = (guesses: string[]) => string;
export interface ListenHandle { done: Promise<ListenResult>; stop(): void }

/** What happened the last time we listened, so the evaluator panel can say it in plain English. */
export interface ListenReport { ok: boolean; code?: string; ms: number; online: boolean }
const report = (r: ListenReport) => { try { window.dispatchEvent(new CustomEvent('darz:listen', { detail: r })); } catch { /* no window */ } };

const HARD = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported']);

export function listen(onInterim: (t: string) => void, onSound?: (on: boolean) => void, maxMs = 20000, choose?: Chooser): ListenHandle {
  const Ctor = SR();
  if (!Ctor) return { done: Promise.resolve({ text: '', error: 'other', code: 'unsupported' }), stop() {} };
  let rec: any = null;
  let stopped = false;
  let restarts = 0;
  const began = Date.now();

  const done = new Promise<ListenResult>((resolve) => {
    const timer = window.setTimeout(() => { stopped = true; try { rec?.stop(); } catch { /* ended */ } }, maxMs);
    const finish = (r: ListenResult) => {
      window.clearTimeout(timer);
      onSound?.(false);
      report({ ok: !!r.text, code: r.code, ms: Date.now() - began, online: navigator.onLine });
      resolve(r);
    };

    const run = () => {
      const startedAt = Date.now();
      rec = new Ctor();
      currentRec = rec;
      rec.lang = localeOf(speechLang);
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = choose ? 5 : 1;
      let finalText = '';
      let interim = '';
      let code: string | undefined;
      // Each finished stretch of speech, with every guess the recogniser offered for it.
      const parts: string[][] = [];
      const mine = rec;

      rec.onresult = (e: any) => {
        interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) {
            finalText += r[0].transcript + ' ';
            const guesses: string[] = [];
            for (let k = 0; k < r.length; k++) guesses.push(r[k].transcript);
            parts.push(guesses);
          } else interim += r[0].transcript;
        }
        onInterim((finalText + interim).trim());
      };
      rec.onspeechstart = () => onSound?.(true);
      rec.onspeechend = () => onSound?.(false);
      rec.onerror = (e: any) => { if (e.error !== 'aborted' || !code) code = e.error; };
      rec.onend = () => {
        if (currentRec === mine) currentRec = null;
        let text = (finalText + interim).trim();
        const aborted = code === 'aborted';
        // Laptop browsers sometimes close the microphone a second after opening it, with nothing heard
        // and no real fault. Open it again, once, without bothering her.
        const quick = Date.now() - startedAt < 2500;
        if (!text && !stopped && !aborted && !HARD.has(code || '') && quick && restarts < 1) {
          restarts++;
          window.setTimeout(() => { if (!stopped) run(); else finish({ text: '', code }); }, 150);
          return;
        }
        if (choose && parts.length) {
          // Build whole-sentence guesses: the nth guess of every stretch, joined.
          const depth = Math.max(...parts.map((g) => g.length));
          const whole: string[] = [];
          for (let k = 0; k < depth; k++) whole.push((parts.map((g) => g[Math.min(k, g.length - 1)]).join(' ') + ' ' + interim).trim());
          const picked = choose(Array.from(new Set(whole)));
          if (picked && picked !== text) { text = picked; onInterim(text); }
        }
        let error: ListenError | undefined;
        if (code === 'not-allowed' || code === 'service-not-allowed') error = 'denied';
        else if (code === 'audio-capture') error = 'no-mic';
        else if (code === 'network') error = 'network';
        else if (code === 'no-speech') error = 'no-speech';
        else if (code && code !== 'aborted') error = 'other';
        finish({ text, error, code });
      };
      try { rec.start(); } catch { finish({ text: '', error: 'other', code: 'start-failed' }); }
    };
    run();
  });
  return { done, stop: () => { stopped = true; try { rec?.stop(); } catch { /* ended */ } } };
}

/** A short pause, used so the microphone does not open on top of our own start tone. */
export const pause = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

let voices: SpeechSynthesisVoice[] = [];
if (canSpeak()) {
  const load = () => { voices = window.speechSynthesis.getVoices(); };
  load();
  window.speechSynthesis.addEventListener?.('voiceschanged', load);
}
export const hasHindiVoice = () => voices.some((v) => /^hi([-_]|$)/i.test(v.lang));

// A device often has several voices for one language, and the first one listed is usually the flattest
// (on a Mac, the small system voice comes before Google's). Rank them so the most natural one speaks.
const QUALITY: [RegExp, number][] = [[/natural|neural|online/i, 5], [/google/i, 4], [/siri|premium/i, 3], [/enhanced/i, 2]];
const quality = (v: SpeechSynthesisVoice) => QUALITY.find(([re]) => re.test(v.name))?.[1] ?? (v.localService ? 0 : 1);
const HOME: Record<Lang, RegExp[]> = { hi: [/^hi([-_]|$)/i], mr: [/^mr([-_]|$)/i, /^hi([-_]|$)/i], en: [/^en[-_]IN$/i, /^en([-_]|$)/i] };
/** The voices this device has for a language, best first. Marathi falls back to Hindi voices (same script), English to any English. */
export function voicesFor(l: Lang): SpeechSynthesisVoice[] {
  for (const re of HOME[l]) {
    const found = voices.filter((v) => re.test(v.lang));
    if (found.length) return found.map((v, i) => ({ v, i })).sort((a, b) => quality(b.v) - quality(a.v) || a.i - b.i).map((x) => x.v);
  }
  return [];
}
let chosen: Partial<Record<Lang, string>> = {};
/** The voice she picked by name for each language, if any. */
export const setVoiceChoice = (c: Partial<Record<Lang, string>> | undefined) => { chosen = c || {}; };
export function voiceFor(l: Lang): SpeechSynthesisVoice | undefined {
  const all = voicesFor(l);
  return all.find((v) => v.name === chosen[l]) ?? all[0];
}
/** Calls back when the device's list of voices arrives or changes (it loads late in Chrome). */
export function onVoices(fn: () => void): () => void {
  if (!canSpeak() || !window.speechSynthesis.addEventListener) return () => {};
  window.speechSynthesis.addEventListener('voiceschanged', fn);
  return () => window.speechSynthesis.removeEventListener('voiceschanged', fn);
}

let speechLang: Lang = 'hi';
/** The language to listen for and to speak in. */
export const setSpeechLang = (l: Lang) => { speechLang = l; };

let slow = false;
export const setSlow = (s: boolean) => { slow = s; };

// Words some Hindi voices read wrongly, with a spelling that makes them say what we mean.
// Apple's Hindi voice (Mac, iPhone, iPad) reads the name "रवि" as the weekday short form and says
// "रविवार" (Sunday). Spelled "रवी" it says the name. The screen still shows "रवि".
const SAY_AS: [RegExp, string][] = [
  [/रवि(?![\u0900-\u097F])/g, 'रवी'],
];
/** The same line, respelled only where a voice would otherwise mispronounce it. */
export function forVoice(text: string): string {
  return SAY_AS.reduce((t, [from, to]) => t.replace(from, to), text);
}

/** Says one line of Hindi and resolves when it has finished (or when it clearly never will). */
export function speak(text: string): Promise<void> {
  if (!canSpeak() || !text) return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(speechLang === 'en' ? text : forVoice(text));
    u.lang = localeOf(speechLang);
    // The most natural voice the device has for that language, or the one she picked.
    const v = voiceFor(speechLang);
    if (v) { u.voice = v; if (speechLang === 'mr' && /^hi/i.test(v.lang)) u.lang = 'hi-IN'; }
    // A touch under normal speed by default; "slow" is for a noisy room, not a crawl.
    u.rate = slow ? 0.88 : 1;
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
