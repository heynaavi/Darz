// Darz's spoken lines in a natural voice: Amazon Polly's neural "Kajal" (Hindi and Indian English).
// The phone's own voice stays the fallback, and is still used for Marathi, which Polly does not speak.
//
// On when AWS credentials are present (the same ones the second reader uses) and the account may call
// polly:SynthesizeSpeech. DARZ_VOICE=off turns it off. If AWS refuses, it turns itself off and says why.
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';

const env = process.env;
const REGION = env.AWS_REGION || env.AWS_DEFAULT_REGION || 'us-east-1';
const configured = env.DARZ_VOICE !== 'off' && !!(env.AWS_ACCESS_KEY_ID || env.AWS_PROFILE);
const VOICES: Record<string, { VoiceId: 'Kajal'; LanguageCode: 'hi-IN' | 'en-IN' }> = {
  hi: { VoiceId: 'Kajal', LanguageCode: 'hi-IN' },
  en: { VoiceId: 'Kajal', LanguageCode: 'en-IN' },
};

let client: PollyClient | null = null;
let refused = false;
let lastError = '';
let lastKind = '';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ssmlOf = (text: string, slow: boolean) => `<speak><prosody rate="${slow ? '90%' : '100%'}">${esc(text.slice(0, 600))}</prosody></speak>`;

// Every clip is paid for and the site is public: at most 120 a minute per running copy.
const calls: number[] = [];
const allow = () => {
  const now = Date.now();
  while (calls.length && now - calls[0] > 60_000) calls.shift();
  if (calls.length >= 120) return false;
  calls.push(now);
  return true;
};

export const voice = {
  get on() { return configured && !refused; },
  error: () => lastError,
  /** Only the kind of the last failure ("AccessDeniedException"), safe to show anyone. */
  kind: () => lastKind,
  speaks: (lang: string) => lang in VOICES,

  /**
   * When each word of a line starts, in ms from the start of its MP3, in the order the words are written.
   * Asked of Polly alongside the audio, so the app can light up each word as it is said. Null when unavailable.
   */
  async marks(text: string, lang: string, slow: boolean): Promise<number[] | null> {
    if (!voice.on || !VOICES[lang] || !text.trim() || !client) return null;
    try {
      const out = await client.send(new SynthesizeSpeechCommand({
        Engine: 'neural', OutputFormat: 'json', SpeechMarkTypes: ['word'], TextType: 'ssml', Text: ssmlOf(text, slow), ...VOICES[lang],
      }), { abortSignal: AbortSignal.timeout(4000) });
      if (!out.AudioStream) return null;
      const lines = new TextDecoder().decode(await out.AudioStream.transformToByteArray()).split('\n').filter(Boolean);
      return lines.map((l) => JSON.parse(l) as { time: number; type: string }).filter((m) => m.type === 'word').map((m) => m.time);
    } catch { return null; }
  },

  /** One line as MP3, or null (off, refused, too many, slow). Never throws. */
  async speak(text: string, lang: string, slow: boolean): Promise<Uint8Array | null> {
    if (!voice.on || !VOICES[lang] || !text.trim() || !allow()) return null;
    // Keys given directly when they are set: on Vercel the SDK's own credential lookup is not bundled and fails.
    // With a profile only (this Mac), the SDK finds it as usual.
    client ??= new PollyClient({
      region: REGION,
      ...(env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
        ? { credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, ...(env.AWS_SESSION_TOKEN ? { sessionToken: env.AWS_SESSION_TOKEN } : {}) } }
        : {}),
    });
    const ssml = ssmlOf(text, slow);
    try {
      const out = await client.send(new SynthesizeSpeechCommand({
        Engine: 'neural', OutputFormat: 'mp3', SampleRate: '24000', TextType: 'ssml', Text: ssml, ...VOICES[lang],
      }), { abortSignal: AbortSignal.timeout(4000) });
      lastError = '';
      return out.AudioStream ? await out.AudioStream.transformToByteArray() : null;
    } catch (e) {
      const err = e as { name?: string; message?: string };
      lastKind = err.name || 'error';
      lastError = `${lastKind}: ${(err.message || '').slice(0, 160)}`;
      if (err.name === 'AccessDeniedException' || err.name === 'UnrecognizedClientException') refused = true;
      console.error('voice:', lastError);
      return null;
    }
  },
};
