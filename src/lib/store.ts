// Records live on the phone, so a visit is never lost to a dead signal.
import { useSyncExternalStore } from 'react';
import type { Zone } from './growth';
import { isLang, type Lang } from './lang';
import { setAdded, type Child } from '../data/roster';

export interface Rec {
  childId: string;
  date: string;
  weight: number;
  height: number;
  notes: string[];
  followUp?: string;
  zone: Zone;
  z: number;
  sd3: number;
  sd2: number;
  referral?: 'done' | 'tomorrow';
  at: number;
  /** How the visit was recorded. Records made on a phone call come from the Darz server. */
  via?: 'app' | 'phone';
}

/** One line of the conversation: what she said, what Darz did about it, what Darz said back. The thread is the day's log. */
export type Item = { id: string; at: number; date: string } & ItemBody;
export type ItemBody =
  | { k: 'said'; text: string }
  | { k: 'darz'; text: string }
  /** A saved visit. Drawn from the record itself, so a later correction shows on the card. */
  | { k: 'record'; childId: string; was?: { weight: number; height: number } }
  /** Something done that is not a record: a child who did not come, a child added, a referral, a record taken out. */
  | { k: 'note'; tone: 'away' | 'added' | 'refer' | 'removed'; childId: string; status?: 'done' | 'tomorrow' }
  /** Where the day stood when she asked, or when she said she was done. */
  | { k: 'answer'; kind: 'progress' | 'summary'; done: number; left: string[]; away: string[]; zones: [number, number, number] };

/** A visit she started and left before it was saved: a child chosen, a number or two taken. */
export interface Pending { childId: string; weight?: number; height?: number; notes: string[]; date: string }

interface State {
  records: Rec[]; slow: boolean; lang: Lang; voice: Partial<Record<Lang, string>>;
  /** 2 from the natural voice on: choices saved before it was offered are dropped once, so it becomes the default. */
  voiceV?: number;
  /** Children she said did not come, by day. */
  away: { childId: string; date: string }[];
  pending?: Pending;
  /** Children she added herself, by voice or by typing, from Settings. */
  added?: Child[];
  /** The conversation so far, oldest first, every chat together. */
  thread?: Item[];
  /** When she started each new chat. A new day also starts one. */
  chats?: number[];
  /** What she told Darz about the app itself, kept so the team can read it. */
  feedback?: { at: number; text: string }[];
  /** She has been through the short tour of how Darz works: its card stops being offered. */
  toured?: boolean;
}

const KEY = 'darz.v1';
const empty: State = { records: [], slow: true, lang: 'hi', voice: {}, voiceV: 2, away: [] };

function read(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const saved = JSON.parse(raw); const s = { ...empty, ...saved }; if (!Array.isArray(s.away)) s.away = []; if (saved.voiceV !== 2) s.voice = {}; return isLang(s.lang) ? s : { ...s, lang: 'hi' }; }
  } catch { /* private mode or bad data: start clean */ }
  return empty;
}

let state: State = read();
setAdded(state.added || []);
const subs = new Set<() => void>();
const emit = () => {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
  subs.forEach((f) => f());
};

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const store = {
  get: () => state,
  /** Children she added. A name already on the list (same Hindi or English name) is not added twice. */
  addChildren(list: Child[]): number {
    const have = new Set([...(state.added || [])].flatMap((c) => [c.nameHi, c.nameEn.toLowerCase()]));
    const fresh = list.filter((c) => !have.has(c.nameHi) && !have.has(c.nameEn.toLowerCase()));
    state = { ...state, added: [...(state.added || []), ...fresh.map((c) => ({ ...c, added: true }))] };
    setAdded(state.added!);
    emit();
    return fresh.length;
  },
  removeChild(id: string) {
    state = { ...state, added: (state.added || []).filter((c) => c.id !== id) };
    setAdded(state.added!);
    emit();
  },
  /** A fresh chat: what came before stays, above it, when she scrolls up. */
  /** The tour was seen to the end, or skipped. */
  tourDone() { if (!state.toured) { state = { ...state, toured: true }; emit(); } },
  newChat() { state = { ...state, chats: [...(state.chats || []), Date.now()].slice(-200) }; emit(); },
  feedback(text: string) { state = { ...state, feedback: [...(state.feedback || []), { at: Date.now(), text: text.slice(0, 500) }].slice(-50) }; emit(); },
  /** Adds to the conversation. Only the last 800 lines are kept on the phone. */
  push(items: ItemBody[]) {
    if (!items.length) return;
    const at = Date.now();
    const date = today();
    state = { ...state, thread: [...(state.thread || []), ...items.map((b, i) => ({ ...b, id: `${at.toString(36)}${i}${Math.random().toString(36).slice(2, 5)}`, at: at + i, date }))].slice(-800) };
    emit();
  },
  /** "Galti se likh diya, hata do": today's record for one child is taken out. */
  removeRecord(childId: string) {
    const d = today();
    if (!state.records.some((r) => r.childId === childId && r.date === d)) return false;
    state = { ...state, records: state.records.filter((r) => !(r.childId === childId && r.date === d)) };
    emit();
    return true;
  },
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  save(rec: Rec) {
    state = {
      ...state,
      records: [...state.records.filter((r) => !(r.childId === rec.childId && r.date === rec.date)), rec],
      away: state.away.filter((a) => !(a.childId === rec.childId && a.date === rec.date)),
      pending: state.pending?.childId === rec.childId ? undefined : state.pending,
    };
    emit();
  },
  setReferral(childId: string, referral: 'done' | 'tomorrow') {
    state = { ...state, records: state.records.map((r) => (r.childId === childId && r.date === today() ? { ...r, referral } : r)) };
    emit();
  },
  /** Records made on a phone call, fetched from the Darz server. A newer record for the same child and day wins. */
  merge(recs: Rec[]) {
    const byKey = new Map(state.records.map((r) => [`${r.childId}|${r.date}`, r]));
    let changed = false;
    for (const r of recs) {
      const k = `${r.childId}|${r.date}`;
      const mine = byKey.get(k);
      if (!mine || mine.at < r.at) { byKey.set(k, mine?.referral && !r.referral ? { ...r, referral: mine.referral } : r); changed = true; }
    }
    if (!changed) return;
    state = { ...state, records: Array.from(byKey.values()) };
    emit();
  },
  setSlow(slow: boolean) { state = { ...state, slow }; emit(); },
  /** The language Darz speaks and listens in. */
  setLang(lang: Lang) { if (lang !== state.lang) { state = { ...state, lang }; emit(); } },
  /** The voice she picked for a language, by the name the device gives it. */
  setVoice(lang: Lang, name: string) { state = { ...state, voice: { ...state.voice, [lang]: name } }; emit(); },
  /** "Aman aaj nahi aaya": not weighed today, and not counted as still to do. */
  markAway(childId: string) {
    const d = today();
    if (state.away.some((a) => a.childId === childId && a.date === d)) return;
    state = { ...state, away: [...state.away, { childId, date: d }], pending: state.pending?.childId === childId ? undefined : state.pending };
    emit();
  },
  /** Keeps a visit she left half done, so the home screen can offer to finish it. */
  setPending(p: Pending | undefined) { state = { ...state, pending: p }; emit(); },
  reset() { state = { ...empty, slow: state.slow, lang: state.lang, voice: state.voice, added: state.added, toured: state.toured }; emit(); },
};

export const useStore = () => useSyncExternalStore(store.subscribe, store.get);
export const useLang = () => useStore().lang;
export const todays = (s: State) => s.records.filter((r) => r.date === today());

const DAYS = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const MONTHS = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
export const todayHi = () => {
  const d = new Date();
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const inDaysHi = (n: number) => {
  const d = new Date(Date.now() + n * 86400000);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

/** When the chat in hand began: the last "new chat", or the start of today, whichever is later. */
export const chatStart = (s: State) => {
  const d = new Date();
  const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.max(dayStart, ...(s.chats || []));
};
