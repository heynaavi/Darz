// Speech in and speech out. Listening: Deepgram through the Darz server when it is on (a short recording,
// ended when she stops talking), else the phone's own speech recognition (both need internet).
// Speaking: a natural voice from the Darz server when it has one (Amazon Polly), else the phone's own voice.

import { localeOf, type Lang } from './lang';
import { ROSTER } from '../data/roster';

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
  stopClip();
}

/** Stop any sound and listening right now, but keep the current screen's work alive. */
export function hush() {
  try { currentRec?.abort(); } catch { /* already stopped */ }
  try { window.speechSynthesis?.cancel(); } catch { /* no synth */ }
  stopClip();
}

const SR = (): any => (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
const canRecord = () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof (window as any).MediaRecorder !== 'undefined';
export const canListen = () => typeof window !== 'undefined' && (!!SR() || (ears && canRecord()));

// Deepgram's ears, on when the server says it has them. A failed clip turns them off for the rest of the visit.
let ears = false;
export const setCloudEars = (on: boolean) => { ears = on; };
export const cloudEars = () => ears && canRecord();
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

let lastGuesses: string[] = [];
/** The recogniser's other guesses for the last thing heard, for the second reader. Read once. */
export const takeGuesses = (): string[] => { const g = lastGuesses; lastGuesses = []; return g; };

/**
 * Listen once. `onWait` is called when she has finished and the words are being worked out
 * (only with Deepgram, where that takes about a second).
 */
export function listen(onInterim: (t: string) => void, onSound?: (on: boolean) => void, maxMs = 20000, choose?: Chooser, onWait?: () => void, quietMs = 1300, onLevel?: (v: number) => void): ListenHandle {
  if (cloudEars()) return listenCloud(onInterim, onSound, maxMs, onWait, quietMs, onLevel);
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
      // Hindi recognition also writes the English words she mixes in, whatever language the screen shows.
      rec.lang = 'hi-IN';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 5;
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
        lastGuesses = [];
        if (parts.length) {
          // Build whole-sentence guesses: the nth guess of every stretch, joined.
          const depth = Math.max(...parts.map((g) => g.length));
          const whole: string[] = [];
          for (let k = 0; k < depth; k++) whole.push((parts.map((g) => g[Math.min(k, g.length - 1)]).join(' ') + ' ' + interim).trim());
          const unique = Array.from(new Set(whole));
          const picked = choose ? choose(unique) : '';
          if (picked && picked !== text) { text = picked; onInterim(text); }
          // Kept for the second reader: what else the recogniser thought she might have said.
          lastGuesses = unique.filter((g) => g && g !== text);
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

/** The audio context shared by the tones and the listener, so it is already unlocked by her first tap. */
function audio(): AudioContext | null {
  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  ctx = ctx || new AC();
  if (ctx!.state === 'suspended') ctx!.resume().catch(() => undefined);
  return ctx;
}

/**
 * Playback has its own audio context, apart from the one that meters the microphone: on iPhones a context that
 * carried the microphone can stay stalled, or play through the earpiece, after the microphone stops.
 */
let outCtx: AudioContext | null = null;
function out(): AudioContext | null {
  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  if (outCtx && outCtx.state === 'closed') outCtx = null;
  outCtx = outCtx || new AC();
  if (outCtx!.state !== 'running') outCtx!.resume().catch(() => undefined);
  return outCtx;
}

/**
 * iPhones (iOS 17+) let a page say what its sound is for. "playback" plays through the loudspeaker even when the
 * side switch is on silent; "play-and-record" is needed while the microphone is open. Elsewhere this does nothing.
 */
function session(type: 'playback' | 'play-and-record') {
  try { const s = (navigator as any).audioSession; if (s && s.type !== type) s.type = type; } catch { /* not this browser */ }
}

const RECORD_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

/**
 * Record one reply and have Deepgram hear it. The recording ends on its own when she stops
 * talking (quietMs of quiet after speech, 1.3 s by default), when nothing is said for 7 s, or at maxMs.
 */
function listenCloud(onInterim: (t: string) => void, onSound?: (on: boolean) => void, maxMs = 20000, onWait?: () => void, quietMs = 1300, onLevel?: (v: number) => void): ListenHandle {
  const began = Date.now();
  let end: (upload: boolean) => void = () => undefined;
  let quit = false;
  const handle = { abort: () => { quit = true; end(false); }, stop: () => end(true) };
  currentRec = handle;

  const done = new Promise<ListenResult>((resolve) => {
    let settled = false;
    let stream: MediaStream | null = null;
    let src: MediaStreamAudioSourceNode | null = null;
    let tick = 0;
    let cap = 0;
    const cleanup = () => {
      window.clearInterval(tick);
      window.clearTimeout(cap);
      onLevel?.(0);
      try { src?.disconnect(); } catch { /* gone */ }
      stream?.getTracks().forEach((t) => t.stop());
      // Back to the loudspeaker for Darz's answer.
      session('playback');
      lastMic = `mic closed ${Date.now()}`;
      onSound?.(false);
      if (currentRec === handle) currentRec = null;
    };
    const finish = (r: ListenResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      report({ ok: !!r.text, code: r.code, ms: Date.now() - began, online: navigator.onLine });
      resolve(r);
    };

    (async () => {
      try {
        session('play-and-record');
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      } catch (e) {
        const n = (e as Error).name;
        return finish({ text: '', error: n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : 'no-mic', code: n });
      }
      if (quit) return finish({ text: '', code: 'aborted' });

      const MR = (window as any).MediaRecorder;
      const type = RECORD_TYPES.find((t) => MR.isTypeSupported?.(t));
      let rec: MediaRecorder;
      try { rec = new MR(stream, type ? { mimeType: type } : undefined); } catch { return finish({ text: '', error: 'no-mic', code: 'recorder' }); }
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

      // Is she talking? Loudness against a noise floor that follows the room.
      const c = audio();
      const an = c?.createAnalyser();
      const buf = new Float32Array(1024);
      if (c && an) { an.fftSize = 1024; src = c.createMediaStreamSource(stream); src.connect(an); }
      let noise = 0.008;
      let voiced = 0;
      let spoke = false;
      let lastVoice = 0;
      let loud = false;

      let uploading = false;
      end = (upload: boolean) => {
        if (uploading || settled) return;
        uploading = true;
        window.clearInterval(tick);
        rec.onstop = async () => {
          if (!upload || quit) return finish({ text: '', code: 'aborted' });
          if (!spoke) return finish({ text: '', error: 'no-speech', code: 'no-speech' });
          onSound?.(false);
          onWait?.();
          const blob = new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' });
          try {
            const r = await fetch(`/api/hear?names=${encodeURIComponent(ROSTER.filter((c) => c.added).slice(0, 40).map((c) => c.nameHi).join('|'))}`, { method: 'POST', body: blob, headers: { 'Content-Type': blob.type.split(';')[0] }, signal: AbortSignal.timeout(12000) });
            if (quit) return finish({ text: '', code: 'aborted' });
            if (r.status !== 200) { ears = false; return finish({ text: '', error: 'no-speech', code: `hear-${r.status}` }); }
            const { text } = (await r.json()) as { text: string };
            lastGuesses = [];
            if (text) onInterim(text);
            finish(text ? { text, code: 'deepgram' } : { text: '', error: 'no-speech', code: 'deepgram-empty' });
          } catch {
            ears = false;
            finish({ text: '', error: navigator.onLine ? 'no-speech' : 'network', code: 'hear-failed' });
          }
        };
        try { rec.state !== 'inactive' ? rec.stop() : rec.onstop?.(new Event('stop')); } catch { finish({ text: '', code: 'recorder' }); }
      };

      try { rec.start(250); } catch { return finish({ text: '', error: 'no-mic', code: 'recorder' }); }
      const t0 = Date.now();
      cap = window.setTimeout(() => end(true), maxMs);
      tick = window.setInterval(() => {
        const now = Date.now();
        if (!an) { if (now - t0 > 6000) { spoke = true; end(true); } return; }
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        if (now - t0 < 250) return; // the start tone's tail
        // How loud she is, 0 to 1, above the room's own noise: drives the bars on the microphone.
        onLevel?.(Math.min(1, Math.pow(Math.max(0, rms - noise * 1.5) / 0.09, 0.6)));
        const talking = rms > Math.max(0.02, noise * 3);
        if (talking) {
          voiced++;
          lastVoice = now;
          if (voiced >= 3) spoke = true;
          if (!loud) { loud = true; onSound?.(true); }
        } else {
          voiced = 0;
          if (rms < noise * 3) noise = noise * 0.9 + rms * 0.1;
          if (loud && now - lastVoice > 300) { loud = false; onSound?.(false); }
        }
        if (spoke && now - lastVoice > quietMs) end(true);
        else if (!spoke && now - t0 > 7000) end(true);
      }, 50);
    })();
  });
  return { done, stop: () => handle.stop() };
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
// iPhones list one voice several times (compact, enhanced, premium) under the same name; the variant is in voiceURI.
const quality = (v: SpeechSynthesisVoice) => QUALITY.find(([re]) => re.test(`${v.name} ${v.voiceURI}`))?.[1] ?? (v.localService ? 0 : 1);
const HOME: Record<Lang, RegExp[]> = { hi: [/^hi([-_]|$)/i], mr: [/^mr([-_]|$)/i, /^hi([-_]|$)/i], en: [/^en[-_]IN$/i, /^en([-_]|$)/i] };
/** The voices this device has for a language, best first. Marathi falls back to Hindi voices (same script), English to any English. */
export function voicesFor(l: Lang): SpeechSynthesisVoice[] {
  for (const re of HOME[l]) {
    const found = voices.filter((v) => re.test(v.lang));
    if (found.length) {
      const best = found.map((v, i) => ({ v, i })).sort((a, b) => quality(b.v) - quality(a.v) || a.i - b.i).map((x) => x.v);
      // One entry per name: the best variant of each.
      return best.filter((v, i) => best.findIndex((w) => w.name === v.name) === i);
    }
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
/** The language Darz speaks in. Listening is always for Hindi with English mixed in, whatever this is. */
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

// ---------- the natural voice ----------
// The server says whether it has one (see phone.ts). Lines are fetched as MP3 and kept, so a line said
// twice ("ठीक है?", "अगला बच्चा, या बस?") plays at once the second time. Any failure: the phone's voice.
let cloud = false;
const cloudSubs = new Set<() => void>();
export const setCloudVoice = (on: boolean) => { if (on !== cloud) { cloud = on; cloudSubs.forEach((f) => f()); } };
const CLOUD_LANGS: Lang[] = ['hi', 'en'];
/** The name a saved choice uses for the natural voice. */
export const DARZ_VOICE = 'darz';
/** Whether the natural voice can speak this language right now. */
export const cloudVoiceFor = (l: Lang) => cloud && CLOUD_LANGS.includes(l);
/** Calls back when the natural voice comes or goes. */
export const onCloudVoice = (fn: () => void) => { cloudSubs.add(fn); return () => { cloudSubs.delete(fn); }; };
// The natural voice speaks unless she picked one of the phone's voices for this language.
const useCloud = () => cloudVoiceFor(speechLang) && (!chosen[speechLang] || chosen[speechLang] === DARZ_VOICE);
/** A fetched line: its decoded sound (played through the same audio context as the tones), the raw MP3 as a fallback, and when each word starts. */
interface Clip { buf: AudioBuffer | null; bytes: ArrayBuffer; marks: number[] }
const clips = new Map<string, Promise<Clip | null>>();
let player: HTMLAudioElement | null = null;
/** Which way the last line actually played, for the evaluator panel. */
let playedVia: 'context' | 'element' = 'context';
let stopPlaying: (() => void) | null = null;
function stopClip() { try { player?.pause(); } catch { /* nothing playing */ } stopPlaying?.(); stopPlaying = null; }

const clipKey = (text: string) => `${speechLang}|${slow ? 1 : 0}|${text}`;
function clip(text: string): Promise<Clip | null> {
  const key = clipKey(text);
  let p = clips.get(key);
  if (!p) {
    const ctl = new AbortController();
    const t = window.setTimeout(() => ctl.abort(), 7000);
    p = fetch('/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang: speechLang, slow }), signal: ctl.signal })
      .then(async (r) => {
        window.clearTimeout(t);
        if (r.status === 204 && (r.headers.get('X-Darz-Voice') || '').startsWith('off')) cloud = false;
        if (r.status !== 200) return null;
        const marks = (r.headers.get('X-Darz-Marks') || '').split(',').map(Number).filter((n) => Number.isFinite(n));
        const bytes = await r.arrayBuffer();
        let buf: AudioBuffer | null = null;
        const c = out();
        // decodeAudioData takes the buffer away from us, so it decodes a copy and the MP3 stays for the fallback.
        // Some phones never answer it; after 2 s the audio element plays the MP3 instead.
        if (c) buf = await new Promise<AudioBuffer | null>((ok) => {
          const t2 = window.setTimeout(() => ok(null), 2000);
          const done = (b: AudioBuffer | null) => { window.clearTimeout(t2); ok(b); };
          try { const r = c.decodeAudioData(bytes.slice(0), (b) => done(b), () => done(null)); (r as any)?.catch?.(() => done(null)); } catch { done(null); }
        });
        return { buf, bytes, marks };
      })
      .catch(() => null);
    p.then((c) => { if (!c) clips.delete(key); });
    clips.set(key, p);
  }
  return p;
}
/** Fetches lines that are about to be said, together, so a read-back plays without gaps. */
export function prefetchVoice(lines: string[]) {
  if (!useCloud()) return;
  for (const l of lines) if (l) clip(speechLang === 'en' ? l : forVoice(l));
}

/** The words of a line as the screen shows them. Darz lights them up one by one as it says them. */
export const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);
/** Called with the index of the word being said, and with -1 when the line is over. */
export type OnWord = (i: number) => void;

/** When each written word starts, in ms: Polly's marks when they match the words, else an estimate from word length. */
function timings(words: string[], marks: number[], ms: number): number[] {
  if (marks.length === words.length) return marks;
  if (marks.length > 1) return words.map((_, i) => marks[Math.min(marks.length - 1, Math.round((i * marks.length) / words.length))]);
  const weight = words.map((w) => Array.from(w).length + 2);
  const total = weight.reduce((a, b) => a + b, 0);
  let at = 0;
  return weight.map((w) => { const t = (at / total) * ms; at += w; return t; });
}

/** Lights the words up against a clock that says how far into the line we are. Returns a stop. */
function follow(words: string[], times: number[], now: () => number, onWord?: OnWord): () => void {
  if (!onWord || !words.length) return () => undefined;
  let last = -2;
  let raf = 0;
  const step = () => {
    const t = now();
    let i = -1;
    while (i + 1 < times.length && times[i + 1] <= t) i++;
    const at = Math.max(0, i);
    if (at !== last) { last = at; onWord(at); }
    raf = window.requestAnimationFrame(step);
  };
  step();
  return () => window.cancelAnimationFrame(raf);
}

/**
 * Plays a fetched line, and never hangs. Through the playback audio context first; if it does not start, or its
 * clock stops, the audio element plays the MP3; each is watched. Resolves 'ok' when it played to the end,
 * 'stopped' when we cut it, otherwise why neither would play ('stalled', 'blocked', 'error').
 */
async function play(c: Clip, words: string[], onWord?: OnWord): Promise<string> {
  session('playback');
  const ac = out();
  if (ac && c.buf) {
    if (ac.state !== 'running') { tr(`resume from ${ac.state}`); try { await Promise.race([ac.resume(), pause(500)]); } catch { /* try the element */ } }
    tr(`context ${ac.state} t=${ac.currentTime.toFixed(2)} ${sound()}`);
    if (ac.state === 'running') {
      const r = await viaContext(ac, c.buf, c.marks, words, onWord);
      tr(`context -> ${r}`);
      if (r !== 'stalled') return r;
    }
  }
  const r = await viaElement(c, words, onWord);
  tr(`element -> ${r}`);
  return r;
}

function viaContext(ac: AudioContext, buf: AudioBuffer, marks: number[], words: string[], onWord?: OnWord): Promise<string> {
  return new Promise((resolve) => {
    const src = ac.createBufferSource();
    src.buffer = buf;
    const gain = ac.createGain();
    gain.gain.value = 1.25;
    const comp = ac.createDynamicsCompressor();
    src.connect(gain).connect(comp).connect(ac.destination);
    const t0 = ac.currentTime + 0.02;
    const times = timings(words, marks, buf.duration * 1000);
    let unfollow = () => undefined as void;
    let done = false;
    const timers: number[] = [];
    const end = (r: string) => {
      if (done) return;
      done = true;
      timers.forEach((t) => window.clearTimeout(t));
      unfollow();
      if (r !== 'stalled') onWord?.(-1);
      stopPlaying = null;
      if (r !== 'ok') { try { src.onended = null; src.stop(); } catch { /* not started */ } }
      resolve(r);
    };
    stopPlaying = () => end('stopped');
    src.onended = () => end('ok');
    playedVia = 'context';
    try { src.start(t0); } catch { end('stalled'); return; }
    unfollow = follow(words, times, () => (ac.currentTime - t0) * 1000, onWord);
    // If the context's clock has not moved after 0.8 s, it is not really playing.
    const at = ac.currentTime;
    timers.push(window.setTimeout(() => { tr(`context check t+${(ac.currentTime - at).toFixed(2)} ${ac.state}`); if (ac.currentTime - at < 0.2 || ac.state !== 'running') end('stalled'); }, 800));
    // And it never runs past the line's length.
    timers.push(window.setTimeout(() => end('ok'), buf.duration * 1000 + 2000));
  });
}

function viaElement(c: Clip, words: string[], onWord?: OnWord): Promise<string> {
  player ??= new Audio();
  const a = player;
  const url = URL.createObjectURL(new Blob([c.bytes], { type: 'audio/mpeg' }));
  return new Promise((resolve) => {
    let done = false;
    let unfollow = () => undefined as void;
    const timers: number[] = [];
    const end = (r: string) => {
      if (done) return;
      done = true;
      timers.forEach((t) => window.clearTimeout(t));
      unfollow();
      onWord?.(-1);
      a.onended = a.onerror = a.onplaying = null;
      if (r !== 'ok') { try { a.pause(); } catch { /* idle */ } }
      stopPlaying = null;
      URL.revokeObjectURL(url);
      resolve(r);
    };
    stopPlaying = () => end('stopped');
    a.onended = () => end('ok');
    a.onerror = () => end('error');
    a.onplaying = () => {
      tr(`element playing vol=${a.volume} muted=${a.muted}`);
      playedVia = 'element';
      unfollow();
      const ms = (a.duration && Number.isFinite(a.duration) ? a.duration : 4) * 1000;
      unfollow = follow(words, timings(words, c.marks, ms), () => a.currentTime * 1000, onWord);
      timers.push(window.setTimeout(() => end('ok'), ms + 2000));
    };
    // Not started within 2.5 s: it is not going to.
    timers.push(window.setTimeout(() => { if (a.paused || a.currentTime === 0) end('stalled'); }, 2500));
    a.src = url;
    a.play().then(() => tr('element play() ok')).catch((e) => { tr(`element play() ${(e as Error)?.name}`); end((e as Error)?.name === 'NotAllowedError' ? 'blocked' : 'error'); });
  });
}
// Phones only let a page play sound after a tap, and an iPhone keeps its own voice silent unless it first spoke
// inside a tap. Every tap (while nothing is playing) keeps all three awake: the audio context, the element, the phone's voice.
let warmed = false;
export function unlockSound() {
  lastTap = Date.now();
  try {
    session('playback');
    audio();
    const c = out();
    if (c) {
      // A single silent sample, played inside the tap, is what fully wakes an iPhone's audio.
      const b = c.createBuffer(1, 1, 22050);
      const s0 = c.createBufferSource();
      s0.buffer = b;
      s0.connect(c.destination);
      s0.start(0);
    }
    player ??= new Audio();
    if (player.paused && !stopPlaying) {
      player.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
      player.play().catch(() => undefined);
    }
    if (!warmed && canSpeak()) {
      warmed = true;
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
  } catch { /* sound is set up on the next tap */ }
}
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlockSound, { capture: true });
  window.addEventListener('keydown', unlockSound, { capture: true });
}

/**
 * A trace of how one line was spoken, step by step, sent to the server's log when the line is over. It holds no
 * words she said, only what the phone's sound did, so a silent iPhone can be understood from the log.
 */
let trace: string[] | null = null;
let lastMic = '';
let lastTap = 0;
let traceT0 = 0;
const tr = (s: string) => { if (trace && trace.length < 60) trace.push(`${Date.now() - traceT0} ${s}`); };
const sound = () => {
  const sess = (navigator as any).audioSession?.type ?? '-';
  return `session=${sess} out=${outCtx?.state ?? 'none'} mic=${ctx?.state ?? 'none'} vis=${document.visibilityState}`;
};
function sendTrace(end: string) {
  if (!trace) return;
  const body = JSON.stringify({ ua: navigator.userAgent.slice(0, 160), lang: speechLang, cloud, end, steps: trace });
  trace = null;
  try { if (!navigator.sendBeacon?.('/api/diag', new Blob([body], { type: 'application/json' }))) void fetch('/api/diag', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }); } catch { /* never in her way */ }
}

/** Which voice said the last line, and why not the natural one, for the evaluator panel and the screen. */
export interface SpeakReport { how: 'natural' | 'phone' | 'none'; why?: string; ms: number; via?: 'context' | 'element' }
const told = (r: SpeakReport) => { try { window.dispatchEvent(new CustomEvent('darz:speak', { detail: r })); } catch { /* no window */ } };

/** Says one line and resolves when it has finished (or when it clearly never will). `onWord` follows the words as they are said. */
export async function speak(text: string, onWord?: OnWord): Promise<void> {
  if (!text) return;
  const t0 = Date.now();
  trace = [];
  traceT0 = t0;
  tr(`start useCloud=${useCloud()} ${sound()} ${lastMic ? `${lastMic.replace(/\d+$/, (m) => String(Date.now() - Number(m)))}ms ago` : 'no mic yet'} tap=${lastTap ? Date.now() - lastTap : -1}ms`);
  const words = wordsOf(text);
  let why = cloud ? (CLOUD_LANGS.includes(speechLang) ? 'chosen' : 'language') : 'server-off';
  if (useCloud()) {
    const at = token;
    const c = await clip(speechLang === 'en' ? text : forVoice(text));
    if (at !== token) { sendTrace('cut-while-fetching'); return; }
    tr(c ? `clip bytes=${c.bytes.byteLength} decoded=${!!c.buf} marks=${c.marks.length} ${sound()}` : 'clip failed');
    if (c) {
      const waited = Date.now() - t0;
      const r = await play(c, words, onWord);
      if (r === 'ok') { told({ how: 'natural', ms: waited, via: playedVia }); sendTrace(`natural-${playedVia}`); return; }
      if (r === 'stopped') { sendTrace('stopped'); return; }
      why = 'play-' + r;
    } else why = 'fetch-failed';
  }
  const before = Date.now() - t0;
  tr(`device voice, because ${why}; voices=${canSpeak() ? window.speechSynthesis.getVoices().length : 0}`);
  const ok = await speakOnDevice(text, words, onWord);
  tr(`device ${ok}`);
  sendTrace(`device-${ok}`);
  if (ok !== 'stopped') told({ how: ok === 'ok' ? 'phone' : 'none', why, ms: before });
}

/** The phone's own voice: 'ok' once it was heard to start, 'silent' when it never started, 'stopped' when cut off. */
function speakOnDevice(text: string, words: string[] = wordsOf(text), onWord?: OnWord): Promise<'ok' | 'silent' | 'stopped'> {
  if (!canSpeak() || !text) return Promise.resolve('silent');
  const at = token;
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(speechLang === 'en' ? text : forVoice(text));
    u.lang = localeOf(speechLang);
    // The most natural voice the device has for that language, or the one she picked.
    const v = voiceFor(speechLang);
    if (v) { u.voice = v; if (speechLang === 'mr' && /^hi/i.test(v.lang)) u.lang = 'hi-IN'; }
    // A touch under normal speed by default; "slow" is for a noisy room, not a crawl.
    u.rate = slow ? 0.88 : 1;
    let finished = false;
    let started = false;
    let unfollow = () => undefined as void;
    // Word starts as character offsets, to match the voice's own word events when it sends them.
    const starts: number[] = [];
    { let pos = 0; for (const w of words) { const i = text.indexOf(w, pos); starts.push(i < 0 ? pos : i); pos = (i < 0 ? pos : i) + w.length; } }
    let heard = false;
    const end = () => { if (!finished) { finished = true; unfollow(); onWord?.(-1); window.clearTimeout(guard); resolve(at !== token ? 'stopped' : started ? 'ok' : 'silent'); } };
    // Some browsers never fire "end"; do not let a missing event freeze the flow.
    const guard = window.setTimeout(end, 2500 + text.length * 140);
    u.onstart = () => {
      started = true;
      // Until the voice says where it is, the words follow an estimate of its pace.
      const t = Date.now();
      unfollow = follow(words, timings(words, [], text.length * (slow ? 85 : 72)), () => (heard ? -1 : Date.now() - t), (i) => { if (!heard) onWord?.(i); });
    };
    u.onboundary = (e: SpeechSynthesisEvent) => {
      if (e.name && e.name !== 'word') return;
      heard = true;
      let i = 0;
      while (i + 1 < starts.length && starts[i + 1] <= e.charIndex) i++;
      onWord?.(i);
    };
    u.onend = end;
    u.onerror = end;
    try { window.speechSynthesis.speak(u); } catch { end(); }
  });
}

let ctx: AudioContext | null = null;
/** Short tones so she knows the state without looking: listening started, stopped, saved, problem. */
export function beep(kind: 'start' | 'stop' | 'ok' | 'warn') {
  try {
    if (kind !== 'start') session('playback');
    const c = out();
    if (!c) return;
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
