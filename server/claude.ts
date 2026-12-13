// The call to Claude for the second reader (see src/lib/reader.ts for when it is asked and what is done with the answer).
//
// Off unless credentials are present, so the server still starts with no keys at all:
//   Amazon Bedrock  AWS_BEARER_TOKEN_BEDROCK (a Bedrock API key), or the usual AWS credentials, plus AWS_REGION
//   Claude API      ANTHROPIC_API_KEY
// DARZ_CLAUDE=off turns it off even when a key is set. DARZ_CLAUDE_MODEL picks the model.
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import type { Reading, ReadContext } from '../src/lib/reader';

const env = process.env;
const TIMEOUT_MS = Number(env.DARZ_CLAUDE_TIMEOUT_MS || 6000);

type Provider = 'bedrock' | 'anthropic';
const provider: Provider | null = env.DARZ_CLAUDE === 'off' ? null
  : env.AWS_BEARER_TOKEN_BEDROCK || env.AWS_ACCESS_KEY_ID || env.AWS_PROFILE ? 'bedrock'
  : env.ANTHROPIC_API_KEY ? 'anthropic'
  : null;
const REGION = env.AWS_REGION || env.AWS_DEFAULT_REGION || 'us-east-1';
export const MODEL = env.DARZ_CLAUDE_MODEL || (provider === 'bedrock' ? 'anthropic.claude-opus-5-5' : 'claude-opus-5-5');

const RUNTIME = provider === 'bedrock' && (/^(us|eu|apac|jp|au|global)\./.test(MODEL) || /:\d+$/.test(MODEL));
// Claude 4.5 and older do not take an effort setting; newer models think by default, so keep it low for a live call.
export const TAKES_EFFORT = !/(haiku-4-5|sonnet-4-5|opus-4-1|opus-4-5)/.test(MODEL);

const Schema = z.object({
  // Written first, so the model spells out each number word before it commits to a value.
  working: z.string(),
  intent: z.enum(['visit', 'yes', 'no', 'cancel', 'done', 'next', 'repeat', 'wait', 'absent', 'unclear']),
  child: z.string().nullable(),
  weight_kg: z.number().nullable(),
  height_cm: z.number().nullable(),
  wrong_field: z.enum(['weight', 'height']).nullable(),
  new_name: z.string().nullable(),
});

const SYSTEM = `You read one spoken sentence for Darz, a voice tool an anganwadi worker in India uses to record a child's monthly weight and height.

The sentence comes from a speech recogniser, so words may be misheard, misspelt or run together. She may speak Hindi, Marathi, Bhojpuri, Bengali, Tamil, Telugu, Kannada, English or a mix, in any script. A simpler rule-based reader has already failed on this sentence, which is why you are seeing it.

You are given what Darz just asked her, what Darz is waiting for, the child the visit is about (if one is chosen), and her list of children. Work out what she meant and fill the fields:

- intent "visit": she gave a child, a weight, a height, or any of these. Fill what she actually said and leave the rest null.
- intent "yes": a clear yes to what Darz asked. "no": a clear no. If she says which value is wrong, set wrong_field.
- intent "cancel": she wants to drop this child's record. "done": she has finished for today. "next": move to the next child.
- intent "repeat": she wants the last line said again. "wait": she needs a moment.
- intent "absent": the named child did not come today.
- intent "unclear": anything else, including small talk, questions, noise, or a sentence you cannot pin down. When in doubt, choose this.

Rules that matter more than being helpful:
- Never guess a number. A weight or height is filled only when she said it. Convert her words exactly: "sava nau kilo" is 9.25, "saade aath" is 8.5, "8 kilo 300" is 8.3, "pavne" is a quarter less. Weight is in kilograms, height in centimetres; convert feet and inches to centimetres.
- child must be an id from the list, chosen because the name she said matches that child (allow for accent and spelling). If two children fit and she did not say which, leave child null. If the name is not on the list, leave child null.
- new_name: when she names a child who is clearly not on the list (a new child), write that name as she said it, in the script she used ("Mohan Yadav", "मोहन यादव"), without words like "ka" or "naya bachcha". Otherwise null.
- Do not carry over anything from what Darz asked. Only what she said counts.
- At a check, Darz heard a number far from last month and asked whether to keep it. If she says the number Darz heard is right, is new, should be written, or should not be changed ("sahi hai", "naya hai", "yahi likho", "update mat karo", "it is new"), the intent is "yes". If she gives a number, the intent is "visit" with that number. If she only says it is wrong, the intent is "no".
- The recogniser often turns a Hindi number word into a similar-sounding word or name. Read by sound, not by spelling: "chaurasiya"/"चौरसिया"/"chaurasia" is chaurasi = 84, "tirasi"/"तरासी" is 83, "chhiyasi" 86, "pachasi" 85, "satasi" 87, "athasi" 88, "nawasi" 89, "assi"/"अस्सी"/"ussi" 80, "nabbe" 90, "barah"/"bara" 12, "terah" 13, "no"/"now"/"नो" can be nau = 9, "centre"/"सेंटर"/"senti" is centimetre, "kilo"/"kg"/"केजी" is kilogram, "gram"/"ग्राम" is grams. When Darz is waiting for one value and her words hold one word that sounds like a number, that word is the number.
- "also_heard" lists the recogniser's other guesses for the same speech; one of them may carry the number more clearly. "child_notes" are what she said about this child on earlier visits; use them only to understand her, never as a reading.
- A child under six weighs between about 2 and 30 kg and measures between about 45 and 125 cm, and changes little in a month. A reading far outside that is a mishearing: never return it. If no plausible number fits her words, leave the field null so Darz asks again.
- Each child comes with last month's weight and height, and "so_far" holds numbers already taken in this visit. Use them for one thing only: choosing between readings her words allow. A recogniser swaps numbers that sound alike (teen/tees, chhiyasi/chhiyasath, aath/saath), and a child gains a few hundred grams or a centimetre or two in a month, so when a word could be two numbers, take the one near last month. When her words are clear, keep them even if they are far from last month: Darz will ask her about it. Never copy last month's number or a so_far number into a field she did not speak.

Fill "working" first, briefly: the language you think it is, then each number word she used with its value, one by one (for example: Tamil; onbadhu = 9; irunooru = 200 (grams); enbadhu = 80). Compound words count as one number: work out tens and units separately. If you do not know a number word for certain, write "unknown" for it and leave that field null. A missing number is fine, because Darz will ask her for it. A wrong number is not.`;

// A list of children, said or typed at once, for the "add children" screen in Settings.
const ListSchema = z.object({
  children: z.array(z.object({
    name_hindi: z.string(),
    name_english: z.string(),
    sex: z.enum(['F', 'M']).nullable(),
    sex_guessed: z.boolean(),
    age_months: z.number().nullable(),
    weight_kg: z.number().nullable(),
    height_cm: z.number().nullable(),
  })),
});
export type ListedChild = z.infer<typeof ListSchema>['children'][number];

const LIST_SYSTEM = `An anganwadi worker in India is adding the children of her centre to Darz, a voice tool for monthly weight and height. She has said or typed a list in one go. It may hold only names, or names with each child's age, sex, weight and height. The text may come from a speech recogniser, so words may be misheard or run together; she may use Hindi, Marathi, English or a mix, in any script.

Return every child she listed, in her order, once each:
- name_hindi: the name in Devanagari; name_english: the same name in plain Roman letters (Pinky Devi, Ravi Kumar). Keep a surname with its first name; never merge two children or split one. Leave out words that are not names: "aur", "and", "agla", "next", counting words ("pehla", "doosra"), "naam", fillers.
- sex: from her words ("ladka", "ladki", "beta", "beti", "boy", "girl", "-wali", "-wala"), with sex_guessed false. If she did not say, judge from the name when it is clearly a boy's or a girl's name in India, with sex_guessed true. If you cannot tell, null.
- age_months: only if she said an age. "dhai saal" 30, "dedh saal" 18, "do saal teen mahine" 27, "aath mahine" 8, "saal bhar" 12.
- weight_kg and height_cm: only if she said them, converted exactly ("saade nau kilo" 9.5, "nau kilo do sau gram" 9.2, "chaurasi" 84). Read sound-alike number words by sound ("chaurasiya" is chaurasi = 84, "centre" is centimetre).
Never guess a number. A child under six weighs about 2 to 30 kg and measures about 45 to 125 cm; a number outside that is a mishearing, so leave it null.`;

export type Client = Pick<Anthropic, 'messages'>;
let client: Client | null | undefined;
let lastError = '';

export async function getClient(): Promise<Client | null> {
  if (client !== undefined) return client;
  try {
    if (provider === 'bedrock') {
      // Bedrock has two doors. An inference-profile id ("us.anthropic…", "global.anthropic…") or a
      // versioned id ("…-v1:0") is served by the Bedrock runtime; a bare "anthropic.claude-…" id by the
      // newer Claude-in-Bedrock endpoint. Which models an account may use differs between the two.
      const { AnthropicBedrock, AnthropicBedrockMantle } = await import('@anthropic-ai/bedrock-sdk');
      client = (RUNTIME ? new AnthropicBedrock({ awsRegion: REGION }) : new AnthropicBedrockMantle({ awsRegion: REGION })) as unknown as Client;
    } else if (provider === 'anthropic') {
      client = new Anthropic();
    } else client = null;
  } catch (e) {
    lastError = `could not start the ${provider} client: ${(e as Error).message}`;
    console.error('second reader:', lastError);
    client = null;
  }
  return client;
}

/** Opens the connection before the first sentence, so the first reading on a call is not the slow one. */
async function warm() {
  const c = await getClient();
  if (!c) return;
  try { await c.messages.create({ model: MODEL, max_tokens: 1, messages: [{ role: 'user', content: 'ok' }] }, { timeout: 15000, maxRetries: 0 }); }
  catch { /* the first real call will report the reason */ }
}

export const reader = {
  warm,
  on: provider !== null,
  provider,
  model: provider ? MODEL : null,
  /** Why the last call failed, for the status line in the evaluator panel. Empty when the last call worked. */
  error: () => lastError,

  /** The children in a list she said or typed, or null when it is off or failing. Never throws. */
  async children(text: string): Promise<ListedChild[] | null> {
    const c = await getClient();
    if (!c) return null;
    try {
      const res = await c.messages.parse({
        model: MODEL,
        max_tokens: 6000,
        system: LIST_SYSTEM,
        messages: [{ role: 'user', content: text }],
        output_config: { ...(TAKES_EFFORT ? { effort: 'low' as const } : {}), format: zodOutputFormat(ListSchema) },
      }, { timeout: 25000, maxRetries: 0 });
      if (res.stop_reason !== 'end_turn' || !res.parsed_output) return null;
      return res.parsed_output.children.slice(0, 60);
    } catch (e) {
      lastError = (e as Error).message;
      console.error('children list:', lastError);
      return null;
    }
  },

  /** Claude's reading of one sentence, or null when it is off, slow, unsure or failing. Never throws. */
  async read(ctx: ReadContext): Promise<Reading | null> {
    const c = await getClient();
    if (!c) return null;
    const started = Date.now();
    try {
      const res = await c.messages.parse({
        model: MODEL,
        max_tokens: 2000,
        system: SYSTEM,
        messages: [{ role: 'user', content: JSON.stringify(ctx) }],
        output_config: { ...(TAKES_EFFORT ? { effort: 'low' as const } : {}), format: zodOutputFormat(Schema) },
      }, { timeout: TIMEOUT_MS, maxRetries: 0 });
      // A refusal or a cut-off answer is treated like no answer: the rules carry on alone.
      if (res.stop_reason !== 'end_turn' || !res.parsed_output) return null;
      lastError = '';
      console.log(`second reader: ${Date.now() - started} ms, ${res.parsed_output.intent}`);
      return res.parsed_output;
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) lastError = 'the key was rejected';
      else if (e instanceof Anthropic.PermissionDeniedError) lastError = `this account has no access to ${MODEL}`;
      else if (e instanceof Anthropic.NotFoundError) lastError = `model ${MODEL} was not found in ${provider === 'bedrock' ? REGION : 'this account'}`;
      else if (e instanceof Anthropic.RateLimitError) lastError = 'rate limited';
      else if (e instanceof Anthropic.APIConnectionTimeoutError) lastError = `no answer within ${TIMEOUT_MS} ms`;
      else if (e instanceof Anthropic.APIConnectionError) lastError = 'could not reach the service';
      else if (e instanceof Anthropic.APIError) lastError = `error ${e.status}: ${e.message}`;
      else lastError = (e as Error).message;
      console.error('second reader:', lastError);
      return null;
    }
  },
};
