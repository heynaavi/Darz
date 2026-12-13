// Darz's ears: what she said, heard by Deepgram from a short recording the phone sends.
// Deepgram's Hindi model hears Indian number words (chaurasi, tirasi, tiranve) and Hinglish far
// better than the phone's own recogniser, and it is told the children's names so it spells them right.
//
// On when DEEPGRAM_API_KEY is set; DARZ_HEAR=off turns it off. The key stays on the server: the phone
// sends audio here, never to Deepgram itself. If anything fails, the app goes back to the phone's recogniser.
import { ROSTER } from '../src/data/roster';

const env = process.env;
const KEY = env.DEEPGRAM_API_KEY || '';
const configured = env.DARZ_HEAR !== 'off' && !!KEY;

// Which language she speaks is not which language the screen shows: workers mix Hindi and English freely.
// nova-3's Hindi model heard Hindi, English and Hinglish clips word for word; its en-IN and mr models lost the
// Hindi ones, and "multi" wrote some Hindi in Telugu script. So every clip goes to the Hindi model.

/** Words Deepgram should expect: the children's names, and the words of a growth visit. */
function keyterms(extra: string[]): string[] {
  const names = [...ROSTER.map((c) => c.nameHi), ...extra];
  const words = ['किलो', 'लंबाई', 'वज़न', 'सेंटीमीटर', 'weight', 'height'];
  return [...new Set([...names, ...words])];
}

let refused = false;
let lastError = '';

// Every clip is paid for and the site is public: at most 60 a minute per running copy.
const calls: number[] = [];
const allow = () => {
  const now = Date.now();
  while (calls.length && now - calls[0] > 60_000) calls.shift();
  if (calls.length >= 60) return false;
  calls.push(now);
  return true;
};

export const MAX_CLIP = 2_000_000;

export const hear = {
  get on() { return configured && !refused; },
  error: () => lastError,

  /** The words in one clip, or null (off, too many, failed). Never throws. */
  async clip(audio: Uint8Array, type: string, names: string[] = []): Promise<{ text: string; confidence: number } | null> {
    if (!this.on || !audio.length || audio.length > MAX_CLIP || !allow()) return null;
    const q = new URLSearchParams({ model: 'nova-3', language: 'hi', smart_format: 'true', numerals: 'true' });
    for (const k of keyterms(names.map((n) => n.trim().slice(0, 40)).filter(Boolean).slice(0, 40))) q.append('keyterm', k);
    try {
      const r = await fetch(`https://api.deepgram.com/v1/listen?${q}`, {
        method: 'POST',
        headers: { Authorization: `Token ${KEY}`, 'Content-Type': type || 'application/octet-stream' },
        body: new Blob([audio as BlobPart]),
        signal: AbortSignal.timeout(8000),
      });
      if (r.status === 401 || r.status === 403) { refused = true; lastError = `Deepgram refused the key (${r.status})`; return null; }
      if (!r.ok) { lastError = `Deepgram ${r.status}`; return null; }
      const d = await r.json() as { results?: { channels?: { alternatives?: { transcript?: string; confidence?: number }[] }[] } };
      const a = d.results?.channels?.[0]?.alternatives?.[0];
      lastError = '';
      return { text: (a?.transcript || '').trim(), confidence: a?.confidence ?? 0 };
    } catch (e) {
      lastError = (e as Error).name === 'TimeoutError' ? 'Deepgram was slow' : 'Deepgram could not be reached';
      return null;
    }
  },
};
