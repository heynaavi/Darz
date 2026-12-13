import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { PollyClient, SynthesizeSpeechCommand } from "@aws-sdk/client-polly";
// server/claude.ts
var env$2 = process.env;
var TIMEOUT_MS = Number(env$2.DARZ_CLAUDE_TIMEOUT_MS || 6e3);
var provider = env$2.DARZ_CLAUDE === "off" ? null : env$2.AWS_BEARER_TOKEN_BEDROCK || env$2.AWS_ACCESS_KEY_ID || env$2.AWS_PROFILE ? "bedrock" : env$2.ANTHROPIC_API_KEY ? "anthropic" : null;
var REGION$1 = env$2.AWS_REGION || env$2.AWS_DEFAULT_REGION || "us-east-1";
var MODEL = env$2.DARZ_CLAUDE_MODEL || (provider === "bedrock" ? "anthropic.claude-opus-5-5" : "claude-opus-5-5");
var RUNTIME = provider === "bedrock" && (/^(us|eu|apac|jp|au|global)\./.test(MODEL) || /:\d+$/.test(MODEL));
var TAKES_EFFORT = !/(haiku-4-5|sonnet-4-5|opus-4-1|opus-4-5)/.test(MODEL);
var Schema = z.object({
	working: z.string(),
	intent: z.enum([
		"visit",
		"yes",
		"no",
		"cancel",
		"done",
		"next",
		"repeat",
		"wait",
		"absent",
		"unclear"
	]),
	child: z.string().nullable(),
	weight_kg: z.number().nullable(),
	height_cm: z.number().nullable(),
	wrong_field: z.enum(["weight", "height"]).nullable(),
	new_name: z.string().nullable()
});
var SYSTEM = `You read one spoken sentence for Darz, a voice tool an anganwadi worker in India uses to record a child's monthly weight and height.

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
var ListSchema = z.object({ children: z.array(z.object({
	name_hindi: z.string(),
	name_english: z.string(),
	sex: z.enum(["F", "M"]).nullable(),
	sex_guessed: z.boolean(),
	age_months: z.number().nullable(),
	weight_kg: z.number().nullable(),
	height_cm: z.number().nullable()
})) });
var LIST_SYSTEM = `An anganwadi worker in India is adding the children of her centre to Darz, a voice tool for monthly weight and height. She has said or typed a list in one go. It may hold only names, or names with each child's age, sex, weight and height. The text may come from a speech recogniser, so words may be misheard or run together; she may use Hindi, Marathi, English or a mix, in any script.

Return every child she listed, in her order, once each:
- name_hindi: the name in Devanagari; name_english: the same name in plain Roman letters (Pinky Devi, Ravi Kumar). Keep a surname with its first name; never merge two children or split one. Leave out words that are not names: "aur", "and", "agla", "next", counting words ("pehla", "doosra"), "naam", fillers.
- sex: from her words ("ladka", "ladki", "beta", "beti", "boy", "girl", "-wali", "-wala"), with sex_guessed false. If she did not say, judge from the name when it is clearly a boy's or a girl's name in India, with sex_guessed true. If you cannot tell, null.
- age_months: only if she said an age. "dhai saal" 30, "dedh saal" 18, "do saal teen mahine" 27, "aath mahine" 8, "saal bhar" 12.
- weight_kg and height_cm: only if she said them, converted exactly ("saade nau kilo" 9.5, "nau kilo do sau gram" 9.2, "chaurasi" 84). Read sound-alike number words by sound ("chaurasiya" is chaurasi = 84, "centre" is centimetre).
Never guess a number. A child under six weighs about 2 to 30 kg and measures about 45 to 125 cm; a number outside that is a mishearing, so leave it null.`;
var client$1;
var lastError$2 = "";
async function getClient() {
	if (client$1 !== void 0) return client$1;
	try {
		if (provider === "bedrock") {
			const { AnthropicBedrock, AnthropicBedrockMantle } = await import("@anthropic-ai/bedrock-sdk");
			client$1 = RUNTIME ? new AnthropicBedrock({ awsRegion: REGION$1 }) : new AnthropicBedrockMantle({ awsRegion: REGION$1 });
		} else if (provider === "anthropic") client$1 = new Anthropic();
		else client$1 = null;
	} catch (e) {
		lastError$2 = `could not start the ${provider} client: ${e.message}`;
		console.error("second reader:", lastError$2);
		client$1 = null;
	}
	return client$1;
}
/** Opens the connection before the first sentence, so the first reading on a call is not the slow one. */
async function warm() {
	const c = await getClient();
	if (!c) return;
	try {
		await c.messages.create({
			model: MODEL,
			max_tokens: 1,
			messages: [{
				role: "user",
				content: "ok"
			}]
		}, {
			timeout: 15e3,
			maxRetries: 0
		});
	} catch {}
}
var reader = {
	warm,
	on: provider !== null,
	provider,
	model: provider ? MODEL : null,
	/** Why the last call failed, for the status line in the evaluator panel. Empty when the last call worked. */
	error: () => lastError$2,
	/** The children in a list she said or typed, or null when it is off or failing. Never throws. */
	async children(text) {
		const c = await getClient();
		if (!c) return null;
		try {
			const res = await c.messages.parse({
				model: MODEL,
				max_tokens: 6e3,
				system: LIST_SYSTEM,
				messages: [{
					role: "user",
					content: text
				}],
				output_config: {
					...TAKES_EFFORT ? { effort: "low" } : {},
					format: zodOutputFormat(ListSchema)
				}
			}, {
				timeout: 25e3,
				maxRetries: 0
			});
			if (res.stop_reason !== "end_turn" || !res.parsed_output) return null;
			return res.parsed_output.children.slice(0, 60);
		} catch (e) {
			lastError$2 = e.message;
			console.error("children list:", lastError$2);
			return null;
		}
	},
	/** Claude's reading of one sentence, or null when it is off, slow, unsure or failing. Never throws. */
	async read(ctx) {
		const c = await getClient();
		if (!c) return null;
		const started = Date.now();
		try {
			const res = await c.messages.parse({
				model: MODEL,
				max_tokens: 2e3,
				system: SYSTEM,
				messages: [{
					role: "user",
					content: JSON.stringify(ctx)
				}],
				output_config: {
					...TAKES_EFFORT ? { effort: "low" } : {},
					format: zodOutputFormat(Schema)
				}
			}, {
				timeout: TIMEOUT_MS,
				maxRetries: 0
			});
			if (res.stop_reason !== "end_turn" || !res.parsed_output) return null;
			lastError$2 = "";
			console.log(`second reader: ${Date.now() - started} ms, ${res.parsed_output.intent}`);
			return res.parsed_output;
		} catch (e) {
			if (e instanceof Anthropic.AuthenticationError) lastError$2 = "the key was rejected";
			else if (e instanceof Anthropic.PermissionDeniedError) lastError$2 = `this account has no access to ${MODEL}`;
			else if (e instanceof Anthropic.NotFoundError) lastError$2 = `model ${MODEL} was not found in ${provider === "bedrock" ? REGION$1 : "this account"}`;
			else if (e instanceof Anthropic.RateLimitError) lastError$2 = "rate limited";
			else if (e instanceof Anthropic.APIConnectionTimeoutError) lastError$2 = `no answer within ${TIMEOUT_MS} ms`;
			else if (e instanceof Anthropic.APIConnectionError) lastError$2 = "could not reach the service";
			else if (e instanceof Anthropic.APIError) lastError$2 = `error ${e.status}: ${e.message}`;
			else lastError$2 = e.message;
			console.error("second reader:", lastError$2);
			return null;
		}
	}
};
// server/voice.ts
var env$1 = process.env;
var REGION = env$1.AWS_REGION || env$1.AWS_DEFAULT_REGION || "us-east-1";
var configured$1 = env$1.DARZ_VOICE !== "off" && !!(env$1.AWS_ACCESS_KEY_ID || env$1.AWS_PROFILE);
var VOICES = {
	hi: {
		VoiceId: "Kajal",
		LanguageCode: "hi-IN"
	},
	en: {
		VoiceId: "Kajal",
		LanguageCode: "en-IN"
	}
};
var client = null;
var refused$1 = false;
var lastError$1 = "";
var lastKind = "";
var esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
var calls$1 = [];
var allow$1 = () => {
	const now = Date.now();
	while (calls$1.length && now - calls$1[0] > 6e4) calls$1.shift();
	if (calls$1.length >= 120) return false;
	calls$1.push(now);
	return true;
};
var voice = {
	get on() {
		return configured$1 && !refused$1;
	},
	error: () => lastError$1,
	/** Only the kind of the last failure ("AccessDeniedException"), safe to show anyone. */
	kind: () => lastKind,
	speaks: (lang) => lang in VOICES,
	/** One line as MP3, or null (off, refused, too many, slow). Never throws. */
	async speak(text, lang, slow) {
		if (!voice.on || !VOICES[lang] || !text.trim() || !allow$1()) return null;
		client ??= new PollyClient({
			region: REGION,
			...env$1.AWS_ACCESS_KEY_ID && env$1.AWS_SECRET_ACCESS_KEY ? { credentials: {
				accessKeyId: env$1.AWS_ACCESS_KEY_ID,
				secretAccessKey: env$1.AWS_SECRET_ACCESS_KEY,
				...env$1.AWS_SESSION_TOKEN ? { sessionToken: env$1.AWS_SESSION_TOKEN } : {}
			} } : {}
		});
		const ssml = `<speak><prosody rate="${slow ? "90%" : "100%"}">${esc(text.slice(0, 600))}</prosody></speak>`;
		try {
			const out = await client.send(new SynthesizeSpeechCommand({
				Engine: "neural",
				OutputFormat: "mp3",
				SampleRate: "24000",
				TextType: "ssml",
				Text: ssml,
				...VOICES[lang]
			}), { abortSignal: AbortSignal.timeout(4e3) });
			lastError$1 = "";
			return out.AudioStream ? await out.AudioStream.transformToByteArray() : null;
		} catch (e) {
			const err = e;
			lastKind = err.name || "error";
			lastError$1 = `${lastKind}: ${(err.message || "").slice(0, 160)}`;
			if (err.name === "AccessDeniedException" || err.name === "UnrecognizedClientException") refused$1 = true;
			console.error("voice:", lastError$1);
			return null;
		}
	}
};
// src/data/roster.ts
var ROSTER = [
	{
		id: "c01",
		nameHi: "पिंकी देवी",
		nameEn: "Pinky Devi",
		alias: ["पिंकि", "pinki"],
		sex: "F",
		ageMonths: 27,
		last: {
			weight: 8.9,
			height: 84
		}
	},
	{
		id: "c02",
		nameHi: "पिंकी कुमारी",
		nameEn: "Pinki Kumari",
		alias: ["पिंकि", "pinky"],
		sex: "F",
		ageMonths: 14,
		last: {
			weight: 8.1,
			height: 74
		}
	},
	{
		id: "c03",
		nameHi: "रवि कुमार",
		nameEn: "Ravi Kumar",
		alias: [
			"रवी",
			"रबि",
			"rabi"
		],
		sex: "M",
		ageMonths: 36,
		last: {
			weight: 12.6,
			height: 93
		}
	},
	{
		id: "c04",
		nameHi: "गुड़िया",
		nameEn: "Gudiya",
		alias: [
			"गुडिया",
			"guriya",
			"gudia"
		],
		sex: "F",
		ageMonths: 34,
		last: {
			weight: 12.2,
			height: 92.5
		}
	},
	{
		id: "c05",
		nameHi: "अमन यादव",
		nameEn: "Aman Yadav",
		sex: "M",
		ageMonths: 22,
		last: {
			weight: 9.4,
			height: 80
		}
	},
	{
		id: "c06",
		nameHi: "सीमा कुमारी",
		nameEn: "Seema Kumari",
		alias: ["सिमा", "sima"],
		sex: "F",
		ageMonths: 30,
		last: {
			weight: 10.2,
			height: 87.5
		}
	},
	{
		id: "c07",
		nameHi: "सोनू",
		nameEn: "Sonu",
		alias: ["सोनु"],
		sex: "M",
		ageMonths: 18,
		last: {
			weight: 8.7,
			height: 79.5
		}
	},
	{
		id: "c08",
		nameHi: "आरती",
		nameEn: "Aarti",
		alias: ["आरति", "arti"],
		sex: "F",
		ageMonths: 9,
		last: {
			weight: 7.6,
			height: 69
		}
	},
	{
		id: "c09",
		nameHi: "राहुल पासवान",
		nameEn: "Rahul Paswan",
		sex: "M",
		ageMonths: 31,
		last: {
			weight: 11,
			height: 85.5
		}
	},
	{
		id: "c10",
		nameHi: "खुशी",
		nameEn: "Khushi",
		alias: [
			"खुशि",
			"khusi",
			"kushi"
		],
		sex: "F",
		ageMonths: 33,
		last: {
			weight: 10.5,
			height: 85.5
		}
	},
	{
		id: "c11",
		nameHi: "अंकित",
		nameEn: "Ankit",
		sex: "M",
		ageMonths: 12,
		last: {
			weight: 8.9,
			height: 74.5
		}
	},
	{
		id: "c12",
		nameHi: "नेहा",
		nameEn: "Neha",
		sex: "F",
		ageMonths: 20,
		last: {
			weight: 9,
			height: 76.5
		}
	}
];
/** A child as the server accepts it from the phone: only known fields, cut to size. Null if unusable. */
function cleanChild(x) {
	if (!x || typeof x !== "object") return null;
	const o = x;
	const str = (v, n) => typeof v === "string" ? v.trim().slice(0, n) : "";
	const num = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi ? v : void 0;
	const id = str(o.id, 40), nameHi = str(o.nameHi, 60), nameEn = str(o.nameEn, 60);
	if (!id || !(nameHi || nameEn) || o.sex !== "F" && o.sex !== "M") return null;
	const last = o.last && typeof o.last === "object" ? o.last : {};
	return {
		id,
		nameHi: nameHi || nameEn,
		nameEn: nameEn || nameHi,
		sex: o.sex,
		added: true,
		ageMonths: num(o.ageMonths, 0, 72),
		last: {
			weight: num(last.weight, 1.5, 30),
			height: num(last.height, 40, 130)
		}
	};
}
// server/hear.ts
var env = process.env;
var KEY = env.DEEPGRAM_API_KEY || "";
var configured = env.DARZ_HEAR !== "off" && !!KEY;
/** Words Deepgram should expect: the children's names, and the words of a growth visit. */
function keyterms(extra) {
	const names = [...ROSTER.map((c) => c.nameHi), ...extra];
	const words = [
		"किलो",
		"लंबाई",
		"वज़न",
		"सेंटीमीटर",
		"weight",
		"height"
	];
	return [.../* @__PURE__ */ new Set([...names, ...words])];
}
var refused = false;
var lastError = "";
var calls = [];
var allow = () => {
	const now = Date.now();
	while (calls.length && now - calls[0] > 6e4) calls.shift();
	if (calls.length >= 60) return false;
	calls.push(now);
	return true;
};
var hear = {
	get on() {
		return configured && !refused;
	},
	error: () => lastError,
	/** The words in one clip, or null (off, too many, failed). Never throws. */
	async clip(audio, type, names = []) {
		if (!this.on || !audio.length || audio.length > 2e6 || !allow()) return null;
		const q = new URLSearchParams({
			model: "nova-3",
			language: "hi",
			smart_format: "true",
			numerals: "true"
		});
		for (const k of keyterms(names.map((n) => n.trim().slice(0, 40)).filter(Boolean).slice(0, 40))) q.append("keyterm", k);
		try {
			const r = await fetch(`https://api.deepgram.com/v1/listen?${q}`, {
				method: "POST",
				headers: {
					Authorization: `Token ${KEY}`,
					"Content-Type": type || "application/octet-stream"
				},
				body: new Blob([audio]),
				signal: AbortSignal.timeout(8e3)
			});
			if (r.status === 401 || r.status === 403) {
				refused = true;
				lastError = `Deepgram refused the key (${r.status})`;
				return null;
			}
			if (!r.ok) {
				lastError = `Deepgram ${r.status}`;
				return null;
			}
			const a = (await r.json()).results?.channels?.[0]?.alternatives?.[0];
			lastError = "";
			return {
				text: (a?.transcript || "").trim(),
				confidence: a?.confidence ?? 0
			};
		} catch (e) {
			lastError = e.name === "TimeoutError" ? "Deepgram was slow" : "Deepgram could not be reached";
			return null;
		}
	}
};
// src/lib/numbers.ts
var HI_NUM = [
	"शून्य",
	"एक",
	"दो",
	"तीन",
	"चार",
	"पाँच",
	"छह",
	"सात",
	"आठ",
	"नौ",
	"दस",
	"ग्यारह",
	"बारह",
	"तेरह",
	"चौदह",
	"पंद्रह",
	"सोलह",
	"सत्रह",
	"अठारह",
	"उन्नीस",
	"बीस",
	"इक्कीस",
	"बाईस",
	"तेईस",
	"चौबीस",
	"पच्चीस",
	"छब्बीस",
	"सत्ताईस",
	"अट्ठाईस",
	"उनतीस",
	"तीस",
	"इकतीस",
	"बत्तीस",
	"तैंतीस",
	"चौंतीस",
	"पैंतीस",
	"छत्तीस",
	"सैंतीस",
	"अड़तीस",
	"उनतालीस",
	"चालीस",
	"इकतालीस",
	"बयालीस",
	"तैंतालीस",
	"चवालीस",
	"पैंतालीस",
	"छियालीस",
	"सैंतालीस",
	"अड़तालीस",
	"उनचास",
	"पचास",
	"इक्यावन",
	"बावन",
	"तिरपन",
	"चौवन",
	"पचपन",
	"छप्पन",
	"सत्तावन",
	"अट्ठावन",
	"उनसठ",
	"साठ",
	"इकसठ",
	"बासठ",
	"तिरसठ",
	"चौंसठ",
	"पैंसठ",
	"छियासठ",
	"सड़सठ",
	"अड़सठ",
	"उनहत्तर",
	"सत्तर",
	"इकहत्तर",
	"बहत्तर",
	"तिहत्तर",
	"चौहत्तर",
	"पचहत्तर",
	"छिहत्तर",
	"सतहत्तर",
	"अठहत्तर",
	"उनासी",
	"अस्सी",
	"इक्यासी",
	"बयासी",
	"तिरासी",
	"चौरासी",
	"पचासी",
	"छियासी",
	"सत्तासी",
	"अट्ठासी",
	"नवासी",
	"नब्बे",
	"इक्यानवे",
	"बानवे",
	"तिरानवे",
	"चौरानवे",
	"पंचानवे",
	"छियानवे",
	"सत्तानवे",
	"अट्ठानवे",
	"निन्यानवे"
];
var ROMAN_NUM = [
	"shunya",
	"ek",
	"do",
	"teen",
	"char",
	"paanch",
	"chhah",
	"saat",
	"aath",
	"nau",
	"das",
	"gyarah",
	"barah",
	"terah",
	"chaudah",
	"pandrah",
	"solah",
	"satrah",
	"atharah",
	"unnis",
	"bees",
	"ikkis",
	"bais",
	"teis",
	"chaubis",
	"pachchis",
	"chhabbis",
	"sattais",
	"atthais",
	"untis",
	"tees",
	"ikatis",
	"battis",
	"taintis",
	"chauntis",
	"paintis",
	"chhattis",
	"saintis",
	"adtis",
	"untalis",
	"chalis",
	"iktalis",
	"bayalis",
	"taintalis",
	"chavalis",
	"paintalis",
	"chhiyalis",
	"saintalis",
	"adtalis",
	"unchas",
	"pachas",
	"ikyavan",
	"bavan",
	"tirpan",
	"chauvan",
	"pachpan",
	"chhappan",
	"sattavan",
	"atthavan",
	"unsath",
	"saath",
	"iksath",
	"basath",
	"tirsath",
	"chaunsath",
	"painsath",
	"chhiyasath",
	"sadsath",
	"adsath",
	"unhattar",
	"sattar",
	"ikhattar",
	"bahattar",
	"tihattar",
	"chauhattar",
	"pachhattar",
	"chhihattar",
	"sathattar",
	"athhattar",
	"unasi",
	"assi",
	"ikyasi",
	"bayasi",
	"tirasi",
	"chaurasi",
	"pachasi",
	"chhiyasi",
	"sattasi",
	"atthasi",
	"navasi",
	"nabbe",
	"ikyanve",
	"banve",
	"tiranve",
	"chauranve",
	"panchanve",
	"chhiyanve",
	"sattanve",
	"atthanve",
	"ninyanve"
];
var DEV_NUM_ALIASES = {
	"छः": 6,
	"छे": 6,
	"छै": 6,
	"छ": 6,
	"सहा": 6,
	"दुइ": 2,
	"दुई": 2,
	"दोन": 2,
	"तिन": 3,
	"चारि": 4,
	"पाच": 5,
	"ग्यारा": 11,
	"बारा": 12,
	"तेरा": 13,
	"चौदा": 14,
	"पंद्रा": 15,
	"पंदरह": 15,
	"सोला": 16,
	"सतरह": 17,
	"अठरह": 18,
	"उन्नीस": 19,
	"इक्किस": 21,
	"पचीस": 25,
	"छब्बिस": 26,
	"इकत्तीस": 31,
	"इकसठ": 61,
	"चौसठ": 64,
	"पैसठ": 65,
	"नब्बै": 90,
	"इक्यानबे": 91,
	"बानबे": 92,
	"तिरानबे": 93,
	"चौरानबे": 94,
	"पचानवे": 95,
	"पंचानबे": 95,
	"छियानबे": 96,
	"सत्तानबे": 97,
	"अट्ठानबे": 98,
	"निन्यानबे": 99,
	"अट्ठासी": 88,
	"अठासी": 88,
	"इक्यासी": 81
};
var ROMAN_NUM_ALIASES = {
	zero: 0,
	dui: 2,
	don: 2,
	tini: 3,
	chari: 4,
	pach: 5,
	che: 6,
	chhe: 6,
	cheh: 6,
	chha: 6,
	chah: 6,
	aat: 8,
	dus: 10,
	pachis: 25,
	pachees: 25,
	pachchees: 25,
	chabbis: 26,
	ikattis: 31,
	ikatees: 31,
	chausath: 64,
	paisath: 65,
	pachattar: 75,
	ikyanave: 91,
	banave: 92,
	tiranave: 93,
	tiranbe: 93,
	chauranave: 94,
	panchanave: 95,
	pachanve: 95,
	chhiyanave: 96,
	sattanave: 97,
	atthanave: 98,
	ninyanave: 99,
	navve: 90,
	nabbey: 90,
	athasi: 88,
	pachaasi: 85
};
var MR_NUM = [
	"शून्य",
	"एक",
	"दोन",
	"तीन",
	"चार",
	"पाच",
	"सहा",
	"सात",
	"आठ",
	"नऊ",
	"दहा",
	"अकरा",
	"बारा",
	"तेरा",
	"चौदा",
	"पंधरा",
	"सोळा",
	"सतरा",
	"अठरा",
	"एकोणीस",
	"वीस",
	"एकवीस",
	"बावीस",
	"तेवीस",
	"चोवीस",
	"पंचवीस",
	"सव्वीस",
	"सत्तावीस",
	"अठ्ठावीस",
	"एकोणतीस",
	"तीस",
	"एकतीस",
	"बत्तीस",
	"तेहतीस",
	"चौतीस",
	"पस्तीस",
	"छत्तीस",
	"सदतीस",
	"अडतीस",
	"एकोणचाळीस",
	"चाळीस",
	"एकेचाळीस",
	"बेचाळीस",
	"त्रेचाळीस",
	"चव्वेचाळीस",
	"पंचेचाळीस",
	"सेहेचाळीस",
	"सत्तेचाळीस",
	"अठ्ठेचाळीस",
	"एकोणपन्नास",
	"पन्नास",
	"एक्कावन्न",
	"बावन्न",
	"त्रेपन्न",
	"चोपन्न",
	"पंचावन्न",
	"छप्पन्न",
	"सत्तावन्न",
	"अठ्ठावन्न",
	"एकोणसाठ",
	"साठ",
	"एकसष्ट",
	"बासष्ट",
	"त्रेसष्ट",
	"चौसष्ट",
	"पासष्ट",
	"सहासष्ट",
	"सदुसष्ट",
	"अडुसष्ट",
	"एकोणसत्तर",
	"सत्तर",
	"एकाहत्तर",
	"बाहत्तर",
	"त्र्याहत्तर",
	"चौऱ्याहत्तर",
	"पंच्याहत्तर",
	"शहात्तर",
	"सत्त्याहत्तर",
	"अठ्ठ्याहत्तर",
	"एकोणऐंशी",
	"ऐंशी",
	"एक्याऐंशी",
	"ब्याऐंशी",
	"त्र्याऐंशी",
	"चौऱ्याऐंशी",
	"पंच्याऐंशी",
	"शहाऐंशी",
	"सत्त्याऐंशी",
	"अठ्ठ्याऐंशी",
	"एकोणनव्वद",
	"नव्वद",
	"एक्याण्णव",
	"ब्याण्णव",
	"त्र्याण्णव",
	"चौऱ्याण्णव",
	"पंच्याण्णव",
	"शहाण्णव",
	"सत्त्याण्णव",
	"अठ्ठ्याण्णव",
	"नव्व्याण्णव"
];
var MR_HUNDREDS = [
	"",
	"शंभर",
	"दोनशे",
	"तीनशे",
	"चारशे",
	"पाचशे",
	"सहाशे",
	"सातशे",
	"आठशे",
	"नऊशे"
];
var MR_ROMAN = {
	saha: 6,
	daha: 10,
	akra: 11,
	pandhra: 15,
	sola: 16,
	satra: 17,
	athra: 18,
	ekonis: 19,
	vis: 20,
	vees: 20,
	ekvis: 21,
	pannas: 50,
	ainshi: 80,
	aishi: 80,
	navvad: 90,
	shambhar: 100,
	donshe: 200,
	tinshe: 300,
	teenshe: 300,
	charshe: 400,
	pachshe: 500,
	sahashe: 600,
	satshe: 700,
	athshe: 800,
	naushe: 900
};
// src/lib/text.ts
/** Devanagari key: drop nukta and joiners, fold nasal marks, so spelling variants compare equal. */
function dk(s) {
	return s.normalize("NFC").replace(/[़‌‍]/g, "").replace(/ँ/g, "ं").replace(/[नमङञण]्(?=[क-ह])/g, "ं").replace(/ॉ/g, "ा");
}
/** Roman key: fold the usual spelling variation (aa/a, ee/i, chh/ch, doubled letters). */
function rk(s) {
	return s.toLowerCase().replace(/[^a-z]/g, "").replace(/a{2,}/g, "a").replace(/e{2,}/g, "i").replace(/o{2,}/g, "u").replace(/chh/g, "ch").replace(/w/g, "v").replace(/([bcdfgjklmnpqrstvz])\1+/g, "$1").replace(/y$/, "i").replace(/ah$/, "a");
}
var WORDS = {
	KILO: {
		hi: [
			"किलो",
			"किलोग्राम",
			"केजी"
		],
		en: [
			"kilo",
			"kg",
			"kilogram",
			"kilos",
			"kgs"
		]
	},
	GRAM: {
		hi: ["ग्राम", "ग्रॅम"],
		en: [
			"gram",
			"grams",
			"gm",
			"gms"
		]
	},
	CM: {
		hi: [
			"सेमी",
			"सेंटीमीटर",
			"सेंटी",
			"सेन्टीमीटर",
			"सेंमी"
		],
		en: [
			"cm",
			"cms",
			"centimeter",
			"centimetre",
			"centimeters",
			"senti",
			"centimetres"
		]
	},
	FEET: {
		hi: [
			"फुट",
			"फ़ुट",
			"फीट",
			"फ़ीट"
		],
		en: [
			"feet",
			"foot",
			"ft",
			"fut",
			"phut"
		]
	},
	INCH: {
		hi: ["इंच", "इन्च"],
		en: [
			"inch",
			"inches",
			"inchi"
		]
	},
	YEAR: {
		hi: [
			"साल",
			"वर्ष",
			"बरस",
			"वर्षं",
			"वर्षे",
			"वर्षांची",
			"वर्षांचा",
			"वर्षाची",
			"वर्षाचा"
		],
		en: [
			"saal",
			"year",
			"years",
			"varsh",
			"varsha"
		]
	},
	MONTH: {
		hi: [
			"महीना",
			"महीने",
			"माह",
			"महिना",
			"महिने"
		],
		en: [
			"mahina",
			"mahine",
			"month",
			"months"
		]
	},
	DAY: {
		hi: [
			"दिन",
			"दिनों",
			"दिवस",
			"दिवसांपासून"
		],
		en: [
			"din",
			"day",
			"days",
			"divas"
		]
	},
	WT: {
		hi: [
			"वजन",
			"वेट",
			"भार"
		],
		en: [
			"vajan",
			"vazan",
			"wajan",
			"weight",
			"vajn"
		]
	},
	HT: {
		hi: [
			"लंबाई",
			"लम्बाई",
			"हाइट",
			"ऊंचाई",
			"उंचाई",
			"लंबाइ",
			"उंची"
		],
		en: [
			"lambai",
			"height",
			"lambayi",
			"unchai",
			"uchai",
			"hight",
			"unchi",
			"uchi",
			"oonchi"
		]
	},
	POINT: {
		hi: [
			"पॉइंट",
			"पाइंट",
			"प्वाइंट",
			"पॉइन्ट",
			"दशमलव",
			"पोइंट",
			"पूर्णांक"
		],
		en: [
			"point",
			"dashamlav",
			"decimal",
			"dot",
			"purnank"
		]
	},
	HUNDRED: {
		hi: ["सौ"],
		en: [
			"sau",
			"sao",
			"hundred"
		]
	},
	THOUSAND: {
		hi: ["हज़ार", "हजार"],
		en: [
			"hazaar",
			"hazar",
			"hajar",
			"thousand"
		]
	},
	REPEAT: {
		hi: [
			"दोबारा",
			"दुबारा",
			"फिर",
			"रिपीट",
			"पुन्हा",
			"परत"
		],
		en: [
			"dobara",
			"dubara",
			"phir",
			"fir",
			"repeat",
			"again",
			"punha",
			"parat"
		]
	},
	WAIT: {
		hi: [
			"रुको",
			"रुकिए",
			"रुकिये",
			"ठहरो",
			"मिनट",
			"रुक",
			"थांबा",
			"थांब"
		],
		en: [
			"ruko",
			"rukiye",
			"ruk",
			"wait",
			"minute",
			"thehro",
			"thamba",
			"thamb"
		]
	},
	HALF_PLUS: {
		hi: [
			"साढ़े",
			"साढे",
			"साडे"
		],
		en: [
			"saade",
			"sadhe",
			"sade",
			"saadhe"
		]
	},
	QUARTER_PLUS: {
		hi: ["सवा", "सव्वा"],
		en: ["sawa", "sava"]
	},
	QUARTER_MINUS: {
		hi: ["पौने", "पावणे"],
		en: [
			"paune",
			"pone",
			"pauney",
			"pavne",
			"paavne"
		]
	},
	ONE_HALF: {
		hi: [
			"डेढ़",
			"डेढ",
			"दीड"
		],
		en: [
			"dedh",
			"derh",
			"ded",
			"deed"
		]
	},
	TWO_HALF: {
		hi: [
			"ढाई",
			"अढ़ाई",
			"अडीच"
		],
		en: [
			"dhai",
			"adhai",
			"dhaai",
			"adich",
			"adeech"
		]
	},
	NEG: {
		hi: [
			"नहीं",
			"नही",
			"ना",
			"गलत",
			"मतलब",
			"नाही",
			"मत",
			"नको",
			"चूक",
			"चुकलं",
			"चुकीचं"
		],
		en: [
			"nahi",
			"nahin",
			"nai",
			"galat",
			"no",
			"matlab",
			"sorry",
			"nope",
			"mat",
			"wrong",
			"nako",
			"chuk",
			"chukla"
		]
	},
	YES: {
		hi: [
			"हाँ",
			"हां",
			"हा",
			"जी",
			"ठीक",
			"सही",
			"हाँजी",
			"बिल्कुल",
			"सेव",
			"दर्ज",
			"लिख",
			"लिखो",
			"होय",
			"बरोबर"
		],
		en: [
			"haan",
			"han",
			"ha",
			"ji",
			"theek",
			"thik",
			"sahi",
			"yes",
			"ok",
			"okay",
			"correct",
			"bilkul",
			"save",
			"darj",
			"likh",
			"likho",
			"yeah",
			"yep",
			"right",
			"hoy",
			"barobar",
			"barabar"
		]
	},
	CANCEL: {
		hi: [
			"रद्द",
			"कैंसिल",
			"हटाओ",
			"छोड़ो",
			"छोड़िए",
			"छोड़",
			"रहने"
		],
		en: [
			"radd",
			"cancel",
			"hatao",
			"chhodo",
			"chhodiye",
			"chhod",
			"rehne",
			"rahne"
		]
	},
	NEXT: {
		hi: [
			"अगला",
			"अगली",
			"नेक्स्ट",
			"पुढचं",
			"पुढचा",
			"पुढची",
			"पुढे"
		],
		en: [
			"agla",
			"agli",
			"next",
			"pudhcha",
			"pudhche",
			"pudhe"
		]
	},
	DONE: {
		hi: [
			"बस",
			"खत्म",
			"समाप्त",
			"झालं",
			"संपलं"
		],
		en: [
			"bas",
			"khatam",
			"done",
			"finish",
			"zala",
			"zhala",
			"jhala",
			"sampla"
		]
	},
	TOMORROW: {
		hi: ["कल", "उद्या"],
		en: [
			"kal",
			"tomorrow",
			"udya"
		]
	},
	ILL_DAST: {
		hi: [
			"दस्त",
			"पेचिश",
			"जुलाब"
		],
		en: [
			"dast",
			"diarrhea",
			"diarrhoea",
			"loose",
			"julab"
		]
	},
	ILL_BUKHAR: {
		hi: ["बुखार", "ताप"],
		en: [
			"bukhar",
			"bukhaar",
			"fever",
			"taap"
		]
	},
	ILL_KHANSI: {
		hi: [
			"खांसी",
			"खाँसी",
			"खोकला"
		],
		en: [
			"khansi",
			"khasi",
			"cough",
			"khaansi"
		]
	},
	ILL_ULTI: {
		hi: ["उल्टी", "उलटी"],
		en: [
			"ulti",
			"vomiting",
			"vomit"
		]
	},
	ILL_SARDI: {
		hi: ["सर्दी", "जुकाम"],
		en: [
			"sardi",
			"jukam",
			"cold"
		]
	},
	ORS: {
		hi: ["ओआरएस", "ओरएस"],
		en: ["ors"]
	}
};
var HI_TAGS = /* @__PURE__ */ new Map();
var EN_TAGS = /* @__PURE__ */ new Map();
for (const tag of Object.keys(WORDS)) {
	for (const w of WORDS[tag].hi) HI_TAGS.set(dk(w), tag);
	for (const w of WORDS[tag].en) EN_TAGS.set(rk(w), tag);
}
var HI_NUMS = /* @__PURE__ */ new Map();
var EN_NUMS = /* @__PURE__ */ new Map();
HI_NUM.forEach((w, i) => HI_NUMS.set(dk(w), i));
ROMAN_NUM.forEach((w, i) => EN_NUMS.set(rk(w), i));
for (const [w, n] of Object.entries(DEV_NUM_ALIASES)) HI_NUMS.set(dk(w), n);
for (const [w, n] of Object.entries(ROMAN_NUM_ALIASES)) EN_NUMS.set(rk(w), n);
MR_NUM.forEach((w, i) => {
	if (!HI_NUMS.has(dk(w))) HI_NUMS.set(dk(w), i);
});
MR_HUNDREDS.forEach((w, i) => {
	if (w) HI_NUMS.set(dk(w), i * 100);
});
HI_NUMS.set(dk("एकशे"), 100);
for (const [w, n] of Object.entries(MR_ROMAN)) if (!EN_NUMS.has(rk(w))) EN_NUMS.set(rk(w), n);
var EN_WORDS = [
	"zero",
	"one",
	"two",
	"three",
	"four",
	"five",
	"six",
	"seven",
	"eight",
	"nine",
	"ten",
	"eleven",
	"twelve",
	"thirteen",
	"fourteen",
	"fifteen",
	"sixteen",
	"seventeen",
	"eighteen",
	"nineteen"
];
var EN_TENS = [
	"",
	"",
	"twenty",
	"thirty",
	"forty",
	"fifty",
	"sixty",
	"seventy",
	"eighty",
	"ninety"
];
var ENGLISH = /* @__PURE__ */ new Map();
EN_WORDS.forEach((w, i) => ENGLISH.set(rk(w), i));
EN_TENS.forEach((w, i) => {
	if (w) ENGLISH.set(rk(w), i * 10);
});
ENGLISH.set(rk("fourty"), 40);
var GIVE_VERBS_EN = new Set([
	"kar",
	"likh",
	"chhod",
	"bata",
	"rehne",
	"rahne",
	"hata",
	"bhej",
	"jaane",
	"rakh",
	"suna",
	"dikha",
	"daal",
	"badal",
	"de",
	"bol",
	"karke",
	"ruk",
	"hone",
	"jane"
].map(rk));
var GIVE_VERBS_HI = new Set([
	"कर",
	"लिख",
	"छोड़",
	"बता",
	"रहने",
	"हटा",
	"भेज",
	"जाने",
	"रख",
	"सुना",
	"दिखा",
	"डाल",
	"बदल",
	"दे",
	"बोल",
	"करके",
	"रुक",
	"होने"
].map(dk));
var COUNTS_AFTER_DO = [
	"KILO",
	"GRAM",
	"CM",
	"FEET",
	"INCH",
	"YEAR",
	"MONTH",
	"DAY",
	"HUNDRED",
	"THOUSAND",
	"POINT"
];
var isRoman = (p) => /^[A-Za-z]+$/.test(p);
var tagOf = (p) => p === void 0 || /^\d/.test(p) ? void 0 : isRoman(p) ? EN_TAGS.get(rk(p)) : HI_TAGS.get(dk(p));
var DO_HI = dk("दो");
var DEV_DIGITS = "०१२३४५६७८९";
function tokenize(text) {
	const parts = text.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d))).match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) || [];
	const out = [];
	for (let pi = 0; pi < parts.length; pi++) {
		const p = parts[pi];
		if (/^\d/.test(p)) {
			out.push({
				k: "num",
				v: parseFloat(p),
				digits: true
			});
			continue;
		}
		const roman = /^[A-Za-z]+$/.test(p);
		const key = roman ? rk(p) : dk(p);
		const num = roman ? EN_NUMS.get(key) : HI_NUMS.get(key);
		const tag = roman ? EN_TAGS.get(key) : HI_TAGS.get(key);
		const eng = roman && num === void 0 ? ENGLISH.get(key) : void 0;
		if ((roman ? key === "do" : key === DO_HI) && pi > 0 && !/^\d/.test(parts[pi - 1])) {
			const before = parts[pi - 1];
			const verb = isRoman(before) ? GIVE_VERBS_EN.has(rk(before)) : GIVE_VERBS_HI.has(dk(before));
			const unitNext = COUNTS_AFTER_DO.includes(tagOf(parts[pi + 1]));
			if (verb && !unitNext) {
				out.push({
					k: "w",
					key,
					roman,
					raw: p
				});
				continue;
			}
		}
		if (num !== void 0) {
			const prev = out[out.length - 1];
			if (prev && prev.k === "num" && prev.hundreds && num < 100) {
				prev.v += num;
				prev.hundreds = false;
			} else out.push({
				k: "num",
				v: num,
				digits: false,
				...num >= 100 ? { hundreds: true } : {}
			});
		} else if (eng !== void 0) {
			const prev = out[out.length - 1];
			if (prev && prev.k === "num" && prev.en && prev.v >= 20 && prev.v % 10 === 0 && eng < 10) prev.v += eng;
			else out.push({
				k: "num",
				v: eng,
				digits: false,
				en: true
			});
		} else if (tag) out.push({
			k: "tag",
			t: tag
		});
		else out.push({
			k: "w",
			key,
			roman,
			raw: p
		});
	}
	return out;
}
/** Edit distance, small strings only. */
function lev(a, b) {
	const A = Array.from(a);
	const B = Array.from(b);
	let prev = B.map((_, j) => j + 1);
	prev.unshift(0);
	for (let i = 1; i <= A.length; i++) {
		const cur = [i];
		for (let j = 1; j <= B.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
		prev = cur;
	}
	return prev[B.length];
}
// src/lib/parse.ts
var KEEP = new RegExp([
	String.raw`\b(sa?hi+|sahee|theek|thik)\s*(hai|he|h|tha|hain)?\b`,
	"सही",
	"ठीक",
	String.raw`\b(yahi|wahi|vahi|yehi)\b`,
	"यही",
	"वही",
	String.raw`\b(hech|tech)\b`,
	"हेच",
	"तेच",
	String.raw`\b(naya|nayi|naye|naveen|navin)\b`,
	"नया",
	"नई",
	"नयी",
	"नवीन",
	String.raw`\bnew\b`,
	String.raw`\b(likh|likho|likhiye|likh\s*do|lihaa?|liha)\b`,
	"लिख",
	"लिहा",
	String.raw`\b(rakho|rakh\s*do)\b`,
	"रखो",
	String.raw`(update|badal|badlo|badli|change)\w*\s*(mat|nahi|na|nako|mut)\b`,
	String.raw`\bmat\s+(update|badal|badlo|change)`,
	String.raw`मत\s*बदल`,
	String.raw`बदल\S*\s*(मत|नहीं|ना)`,
	String.raw`बदलू\s*नको`,
	String.raw`\bbadlu\s*nako\b`,
	String.raw`don'?t\s*(change|update)`,
	String.raw`\bno\s*change\b`,
	String.raw`\bkeep\b`,
	String.raw`\b(correct|right)\b`,
	String.raw`\bbilkul\b`,
	"बिल्कुल",
	String.raw`\b(barobar|barabar)\b`,
	"बरोबर"
].join("|"), "i");
var WRONG = new RegExp([
	String.raw`\b(sa?hi+|theek|thik|barobar)\s*(nahi|nahin|nai|nahee)\b`,
	String.raw`सही\s*नहीं`,
	String.raw`ठीक\s*नहीं`,
	String.raw`बरोबर\s*नाही`,
	String.raw`\b(galat|galt|chuk|chukiche)\b`,
	"गलत",
	"ग़लत",
	"चूक",
	String.raw`\bwrong\b`,
	String.raw`not\s*(right|correct)`
].join("|"), "i");
var PROGRESS = new RegExp([
	String.raw`\b(kitne|kitni|kitna|kiti|how\s*many)\b.*\b(baa?ki|bache?|bachey|reh|rah[ei]?|hue|ho\s*gaye|left|done|remaining|rahile|zale|jhale)\b`,
	String.raw`\b(baa?ki|bache?)\b.*\b(kitne|kitni|kiti|kaun|kon)\b`,
	String.raw`\b(kaun|kon)\s*(baa?ki|bacha|bachi|bache|reh)`,
	String.raw`(कितने|कितनी|किती).*(बाकी|बचे|रह|हुए|हो\s*गए|राहिले|झाले)`,
	String.raw`(बाकी|बचे).*(कितने|कितनी|किती|कौन)`,
	String.raw`कौन\s*(बाकी|बचा|बची|बचे)`
].join("|"), "i");
var UNIT_TAGS = [
	"KILO",
	"GRAM",
	"CM",
	"FEET",
	"INCH",
	"YEAR",
	"MONTH",
	"DAY",
	"HUNDRED",
	"THOUSAND",
	"WAIT"
];
var OWNS_NUMBER = [
	"KILO",
	"FEET",
	"INCH",
	"YEAR",
	"MONTH",
	"DAY",
	"HUNDRED",
	"THOUSAND",
	"WAIT"
];
var ILL = {
	ILL_DAST: "दस्त",
	ILL_BUKHAR: "बुखार",
	ILL_KHANSI: "खांसी",
	ILL_ULTI: "उल्टी",
	ILL_SARDI: "सर्दी"
};
var tagAt = (toks, i) => {
	const t = toks[i];
	return t && t.k === "tag" ? t.t : void 0;
};
/** Reads one spoken number starting at i: "saade aath", "teen sau", "chaurasi point paanch", "84.5". */
function readNumber(toks, i, tail = true) {
	let add = 0;
	const first = tagAt(toks, i);
	if (first === "ONE_HALF") return {
		v: 1.5,
		next: i + 1
	};
	if (first === "TWO_HALF") return {
		v: 2.5,
		next: i + 1
	};
	if (first === "HALF_PLUS") {
		add = .5;
		i++;
	} else if (first === "QUARTER_PLUS") {
		add = .25;
		i++;
	} else if (first === "QUARTER_MINUS") {
		add = -.25;
		i++;
	} else if (first === "HUNDRED") return {
		v: 100,
		next: i + 1
	};
	const t = toks[i];
	if (!t || t.k !== "num") return null;
	let v = t.v;
	i++;
	if (tagAt(toks, i) === "THOUSAND") {
		v *= 1e3;
		i++;
		const rest = readNumber(toks, i);
		if (rest && rest.v < 1e3 && !OWNS_NUMBER.includes(tagAt(toks, rest.next))) {
			v += rest.v;
			i = rest.next;
		}
		return {
			v: v + add,
			next: i
		};
	}
	if (tagAt(toks, i) === "HUNDRED") {
		v *= 100;
		i++;
		const more = toks[i];
		if (tail && more && more.k === "num" && more.v < 100 && !OWNS_NUMBER.includes(tagAt(toks, i + 1))) {
			v += more.v;
			i++;
		}
	}
	if (tagAt(toks, i) === "POINT") {
		let digits = "";
		let j = i + 1;
		while (j < toks.length && digits.length < 2) {
			const d = toks[j];
			if (!d || d.k !== "num" || !Number.isInteger(d.v) || d.v > 99) break;
			if (digits.length > 0 && UNIT_TAGS.includes(tagAt(toks, j + 1))) break;
			digits += String(d.v);
			j++;
		}
		if (digits) {
			v += parseFloat("0." + digits);
			i = j;
		}
	}
	return {
		v: v + add,
		next: i
	};
}
var round2 = (n) => Math.round(n * 100) / 100;
function parseUtterance(text, hint) {
	text = text.replace(/\b(don'?t|do\s+not)\b/gi, "mat");
	const toks = tokenize(text);
	const out = {
		notes: [],
		low: [],
		mentioned: [],
		yes: false,
		neg: false,
		cancel: false,
		next: false,
		done: false,
		tomorrow: false,
		repeat: false,
		wait: false
	};
	let pending;
	let last;
	let correcting = false;
	let years;
	let months;
	let days;
	const set = (f, v, sure) => {
		out[f] = round2(v);
		out.low = out.low.filter((x) => x !== f);
		if (!sure) out.low.push(f);
		last = f;
		pending = void 0;
		correcting = false;
	};
	let i = 0;
	while (i < toks.length) {
		const tag = tagAt(toks, i);
		if (tag) {
			if (tag === "WT") {
				pending = "weight";
				if (!out.mentioned.includes("weight")) out.mentioned.push("weight");
			} else if (tag === "HT") {
				pending = "height";
				if (!out.mentioned.includes("height")) out.mentioned.push("height");
			} else if (tag === "NEG") {
				out.neg = true;
				correcting = true;
			} else if (tag === "YES") out.yes = true;
			else if (tag === "CANCEL") out.cancel = true;
			else if (tag === "NEXT") out.next = true;
			else if (tag === "DONE") out.done = true;
			else if (tag === "TOMORROW") out.tomorrow = true;
			else if (tag === "REPEAT") out.repeat = true;
			else if (tag === "WAIT") out.wait = true;
			else if (tag === "ORS") {
				if (!out.notes.includes("ORS दिया")) out.notes.push("ORS दिया");
			} else if (ILL[tag]) {
				if (!out.notes.includes(ILL[tag])) out.notes.push(ILL[tag]);
			}
		}
		const num = readNumber(toks, i);
		if (!num) {
			i++;
			continue;
		}
		i = num.next;
		const unit = tagAt(toks, i);
		if (unit === "KILO") {
			i++;
			let kg = num.v;
			const g = readNumber(toks, i, false);
			if (g) {
				let grams = g.v;
				let end = g.next;
				const t = toks[end];
				if (tagAt(toks, end - 1) === "HUNDRED" && t && t.k === "num" && t.v < 100 && Number.isInteger(t.v)) {
					const afterTail = tagAt(toks, end + 1);
					const ownsUnit = afterTail !== void 0 && afterTail !== "GRAM" && UNIT_TAGS.includes(afterTail);
					const looksLikeHeight = afterTail !== "GRAM" && t.v >= 55 && out.height === void 0;
					if (!ownsUnit && !looksLikeHeight) {
						grams += t.v;
						end++;
					}
				}
				const after = tagAt(toks, end);
				if (after === "GRAM") {
					kg += grams / 1e3;
					i = end + 1;
				} else if (grams >= 100 && grams < 1e3 && !UNIT_TAGS.includes(after)) {
					kg += grams / 1e3;
					i = end;
				}
			}
			set("weight", kg, true);
		} else if (unit === "GRAM") {
			i++;
			if (num.v >= 1e3) set("weight", num.v / 1e3, true);
		} else if (unit === "CM") {
			i++;
			set("height", num.v, true);
		} else if (unit === "FEET") {
			i++;
			let cm = num.v * 30.48;
			const inch = readNumber(toks, i);
			if (inch && tagAt(toks, inch.next) === "INCH") {
				cm += inch.v * 2.54;
				i = inch.next + 1;
			}
			set("height", Math.round(cm * 2) / 2, false);
			out.feet = true;
		} else if (unit === "INCH") {
			i++;
			set("height", Math.round(num.v * 2.54 * 2) / 2, false);
			out.feet = true;
		} else if (unit === "YEAR") {
			i++;
			years = num.v;
		} else if (unit === "MONTH") {
			i++;
			months = num.v;
		} else if (unit === "DAY") {
			i++;
			days = num.v;
		} else if (unit === "WAIT") {
			i++;
			out.wait = true;
		} else if (pending) set(pending, num.v, true);
		else if (correcting && last) set(last, num.v, true);
		else if (hint) set(hint, num.v, true);
		else if (num.v >= 30 && num.v <= 130 && out.height === void 0) set("height", num.v, false);
		else if (num.v >= 1.5 && num.v < 30 && out.weight === void 0) set("weight", num.v, false);
	}
	if (years !== void 0 || months !== void 0) {
		out.ageMonths = Math.round((years || 0) * 12 + (months || 0));
		if (months === void 0 && years !== void 0) out.ageYearsOnly = years;
	}
	if (days !== void 0) {
		const idx = out.notes.findIndex((n) => Object.values(ILL).includes(n));
		if (idx >= 0) out.notes[idx] = `${out.notes[idx]} · ${days} दिन से`;
	}
	if (/^\s*(ho|हो)[\s,.!]*((barobar|barabar|बरोबर|aahe|ahe|आहे)[\s,.!]*)*$/i.test(text.normalize("NFC"))) out.yes = true;
	if (/(aal[ai]\s+nahi|आल[ाी]\s+नाही|did\s*n[o']?t\s+come|not\s+come|nahi[n]?\s+aa?y[aie]\b|नहीं\s+आ(या|ई|यी|ए)|\babsent\b|gair\s*haa?zir|गैर\s*हाज़?िर|अनुपस्थित|chhutti\s+par|छुट्टी\s+पर)/i.test(text.normalize("NFC"))) out.absent = true;
	if (/(ho\s*ga?ya|हो\s*गया|that'?s\s*all)/i.test(text.normalize("NFC"))) out.done = true;
	if (PROGRESS.test(text.normalize("NFC"))) out.progress = true;
	if (WRONG.test(text.normalize("NFC"))) {
		out.yes = false;
		out.neg = true;
	} else if (KEEP.test(text.normalize("NFC"))) out.keep = true;
	if (/(next\s*week|agle\s*haft[ae]|अगले\s*हफ़?्ते|अगले\s*सप्ताह|नेक्स्ट\s*वीक)/i.test(text.normalize("NFC"))) out.followUp = "अगले हफ़्ते";
	return out;
}
// src/lib/match.ts
function keysOf(c) {
	const hi = c.nameHi.split(/\s+/);
	const en = c.nameEn.split(/\s+/);
	const firstHi = [dk(hi[0])];
	const firstEn = [rk(en[0])];
	for (const a of c.alias || []) (/^[A-Za-z]+$/.test(a) ? firstEn : firstHi).push(/^[A-Za-z]+$/.test(a) ? rk(a) : dk(a));
	return {
		firstHi,
		firstEn,
		restHi: hi.slice(1).map(dk),
		restEn: en.slice(1).map(rk)
	};
}
var NOT_NAMES = new Set([
	"rahi",
	"raha",
	"rahe",
	"khush",
	"sona",
	"sone",
	"suno",
	"kahi",
	"gudi"
].map(rk));
var close = (a, b) => {
	if (a === b) return true;
	if (NOT_NAMES.has(a)) return false;
	return Math.min(Array.from(a).length, Array.from(b).length) >= 4 && lev(a, b) <= 1;
};
function matchChild(text, roster, age) {
	const toks = tokenize(text);
	const placed = toks.map((t, i) => ({
		t,
		i
	})).filter((x) => x.t.k === "w");
	const words = placed.map((x) => x.t);
	let hits = [];
	for (const c of roster) {
		const k = keysOf(c);
		let at = -1;
		for (const w of placed) if ((w.t.roman ? k.firstEn : k.firstHi).some((x) => close(w.t.key, x))) at = w.i;
		if (at < 0) continue;
		hits.push({
			c,
			surname: w2(words, k),
			at
		});
	}
	if (hits.length === 0) return { candidates: [] };
	toks.forEach((t, n) => {
		if (t.k !== "tag" || t.t !== "NEG") return;
		if (hits.some((h) => h.at < n) && hits.some((h) => h.at > n && h.at <= n + 3)) hits = hits.filter((h) => h.at > n);
	});
	if (hits.length === 1) return {
		child: hits[0].c,
		candidates: [hits[0].c]
	};
	const withSurname = hits.filter((h) => h.surname);
	if (withSurname.length === 1) return {
		child: withSurname[0].c,
		candidates: hits.map((h) => h.c)
	};
	const pool = (withSurname.length ? withSurname : hits).map((h) => h.c);
	if (age?.yearsOnly !== void 0) {
		const y = pool.filter((c) => c.ageMonths !== void 0 && Math.floor(c.ageMonths / 12) === age.yearsOnly);
		if (y.length === 1) return {
			child: y[0],
			candidates: pool
		};
	} else if (age?.months !== void 0) {
		const near = pool.filter((c) => c.ageMonths !== void 0 && Math.abs(c.ageMonths - age.months) <= 3);
		if (near.length === 1) return {
			child: near[0],
			candidates: pool
		};
	}
	return { candidates: pool };
}
function w2(words, k) {
	if (k.restHi.length === 0 && k.restEn.length === 0) return false;
	return words.some((w) => (w.roman ? k.restEn : k.restHi).some((x) => close(w.key, x)));
}
/** Answer to "which Pinky?": by age ("do saal wali"), by surname, or "pehli / doosri". */
function pickCandidate(text, candidates, age) {
	const m = matchChild(text, candidates, age);
	if (m.child) return m.child;
	const words = tokenize(text).filter((t) => t.k === "w");
	for (const c of candidates) if (w2(words, keysOf(c))) return c;
	if (age?.yearsOnly !== void 0) {
		const y = candidates.filter((c) => c.ageMonths !== void 0 && Math.floor(c.ageMonths / 12) === age.yearsOnly);
		if (y.length === 1) return y[0];
	}
	if (age?.months !== void 0) {
		const near = candidates.filter((c) => c.ageMonths !== void 0 && Math.abs(c.ageMonths - age.months) <= 3);
		if (near.length === 1) return near[0];
	}
	const t = text.normalize("NFC");
	const byAge = candidates.filter((c) => c.ageMonths !== void 0).sort((a, b) => a.ageMonths - b.ageMonths);
	if (byAge.length > 1 && byAge[0].ageMonths !== byAge[byAge.length - 1].ageMonths) {
		if (/(छोट[ीाे]|\bchh?ot[iae]\b|\b(younger|youngest|small|smaller|little)\b)/i.test(t)) return byAge[0];
		if (/(बड़[ीाे]|बड[ीाे]|\bba[dr][iae]\b|\b(older|oldest|elder|big|bigger)\b)/i.test(t)) return byAge[byAge.length - 1];
	}
	if (/(पहल[ीा]|pehl[ia]|pahl[ia]|first)/i.test(t)) return candidates[0];
	if (/(दूसर[ीा]|dusr[ia]|doosr[ia]|second)/i.test(t)) return candidates[1];
}
// src/lib/growth.ts
/**
* Whether a number could be this child's at all, as opposed to unusual. A misheard number ("160 kilo",
* "1 cm", "909") is never shown or offered for keeping: it is dropped, read again, and asked for again.
* Unusual but possible numbers still go to the last-month check.
*/
function possible(child, field, v) {
	if (field === "weight") {
		if (!(v >= 1.5 && v <= 30)) return false;
		const w = child?.last.weight;
		return w === void 0 || v >= w * .6 && v <= w * 1.6;
	}
	if (!(v >= 40 && v <= 130)) return false;
	const h = child?.last.height;
	return h === void 0 || v >= h - 15 && v <= h + 20;
}
function checkValue(child, field, v) {
	if (field === "weight") {
		if (v < 2 || v > 25) return {
			ok: false,
			reason: "range",
			last: child.last.weight
		};
		const w = child.last.weight;
		if (w === void 0) return { ok: true };
		const d = Math.abs(v - w);
		if (d > 1 || d / w > .1) return {
			ok: false,
			reason: "jump",
			last: child.last.weight
		};
		return { ok: true };
	}
	if (v < 45 || v > 120) return {
		ok: false,
		reason: "range",
		last: child.last.height
	};
	const h = child.last.height;
	if (h === void 0) return { ok: true };
	if (v < h - 1 || v > h + 4) return {
		ok: false,
		reason: "jump",
		last: child.last.height
	};
	return { ok: true };
}
// src/lib/flow.ts
var ageOf = (p) => ({
	months: p.ageYearsOnly === void 0 ? p.ageMonths : void 0,
	yearsOnly: p.ageYearsOnly
});
/** "nahi, Sonu": partway through one child's visit she names a different child. */
function namesAnother(text, draft, roster = ROSTER) {
	if (!draft.childId) return false;
	const m = matchChild(text, roster);
	return m.candidates.length > 0 && !m.candidates.some((c) => c.id === draft.childId);
}
// src/lib/reader.ts
/** A greeting, or "what do I say?". Answered with an example, never counted as a wrong name. */
var SMALL_TALK = /(hello|hallo|\bhi\b|namaste|namaskar|kaise|kya\s+kar|kya\s+bol|madad|\bhelp\b|samajh|हेलो|हैलो|नमस्ते|नमस्कार|कैसे|क्या\s+कर|क्या\s+बोल|मदद|समझ)/i;
var words = (t) => (t.match(/[\p{L}\p{M}\d.]+/gu) || []).length;
var FILLER_EN = new Set([
	"ka",
	"ki",
	"ke",
	"ko",
	"se",
	"hai",
	"hain",
	"h",
	"aur",
	"or",
	"mein",
	"me",
	"aaj",
	"abhi",
	"uska",
	"uski",
	"iska",
	"iski",
	"yeh",
	"ye",
	"woh",
	"vo",
	"to",
	"bhi",
	"tha",
	"thi",
	"the",
	"is",
	"and",
	"his",
	"her",
	"of",
	"a",
	"baccha",
	"bachcha",
	"bachche",
	"bachchi",
	"wali",
	"wala",
	"likho",
	"likhiye",
	"bolo",
	"naam",
	"name",
	"child",
	"has",
	"weighs"
].map(rk));
var FILLER_HI = new Set([
	"का",
	"की",
	"के",
	"को",
	"से",
	"है",
	"हैं",
	"और",
	"में",
	"आज",
	"अभी",
	"उसका",
	"उसकी",
	"इसका",
	"इसकी",
	"यह",
	"ये",
	"वह",
	"वो",
	"तो",
	"भी",
	"था",
	"थी",
	"बच्चा",
	"बच्चे",
	"बच्ची",
	"वाली",
	"वाला",
	"लिखो",
	"लिखिए",
	"बोलो",
	"नाम"
].map(dk));
function strangers(t, roster) {
	const surnames = new Set(roster.flatMap((c) => [...c.nameEn.split(/\s+/).slice(1).map(rk), ...c.nameHi.split(/\s+/).slice(1).map(dk)]));
	return tokenize(t).filter((x) => x.k === "w" && !(x.roman ? FILLER_EN : FILLER_HI).has(x.key) && !surnames.has(x.key) && matchChild(x.raw, roster).candidates.length === 0).length;
}
var UNITS = /* @__PURE__ */ new Set([
	"HUNDRED",
	"THOUSAND",
	"KILO",
	"GRAM",
	"CM",
	"FEET",
	"INCH"
]);
/** "panj sau gram": an unknown word sitting right where a number should be. The rules read past it and get the value wrong. */
function unreadNumber(t, roster) {
	const toks = tokenize(t);
	return toks.some((x, i) => {
		const next = toks[i + 1];
		return x.k === "w" && !!next && next.k === "tag" && UNITS.has(next.t) && !(x.roman ? FILLER_EN : FILLER_HI).has(x.key) && matchChild(x.raw, roster).candidates.length === 0;
	});
}
/**
* Would the rules get anywhere with this sentence at this point in the visit? A number the rules found that
* this child could not have, or that is far from last month, counts as not understood: recognisers swap
* sound-alike numbers ("chaurasi"/"chauhattar"), so Claude reads it too, and the reading nearer last month wins.
*/
function understood(view, text, roster = ROSTER) {
	if (!rulesGetIt(view, text, roster)) return false;
	const draft = "draft" in view ? view.draft : void 0;
	const hint = view.name === "listen" && (view.purpose === "weight" || view.purpose === "height") ? view.purpose : view.name === "check" ? view.field : void 0;
	const p = parseUtterance(text.trim(), hint);
	const named = draft?.childId ? void 0 : matchChild(text, roster).child;
	const kid = draft?.childId && !namesAnother(text, draft, roster) ? roster.find((c) => c.id === draft.childId) : named;
	for (const f of ["weight", "height"]) {
		const v = p[f];
		if (v === void 0) continue;
		if (!possible(kid, f, v)) return false;
		if (kid && !checkValue(kid, f, v).ok && !(view.name === "check" && view.field === f && draft && Math.abs((draft[f] ?? -1) - v) < .051)) return false;
	}
	return true;
}
function rulesGetIt(view, text, roster) {
	const t = text.trim();
	if (!t) return true;
	const p = parseUtterance(t);
	if (p.repeat || p.wait || p.cancel) return true;
	const named = matchChild(t, roster).candidates.length > 0;
	const numbers = p.weight !== void 0 || p.height !== void 0;
	/** A sentence that opens a visit: no child chosen yet. */
	const fresh = () => {
		if (!named) return p.done || !!p.progress || SMALL_TALK.test(t) || p.yes && !p.neg && words(t) <= 3;
		if (p.weight !== void 0 && p.height !== void 0 || p.absent) return !unreadNumber(t, roster);
		return strangers(t, roster) === 0;
	};
	if ("draft" in view && view.name !== "confirm" && namesAnother(t, view.draft, roster)) return fresh();
	switch (view.name) {
		case "listen":
			if (view.purpose === "visit" || view.purpose === "name") {
				if (view.draft.childId) return numbers || named || p.done;
				return fresh();
			}
			return parseUtterance(t, view.purpose)[view.purpose] !== void 0 || p.neg && named;
		case "which": return !!pickCandidate(t, (view.draft.candidates || []).map((id) => roster.find((c) => c.id === id)).filter((c) => !!c), ageOf(p));
		case "check": return parseUtterance(t, view.field)[view.field] !== void 0 || p.neg && named || !!p.keep || p.yes && !p.neg;
		case "confirm": return numbers || p.yes || p.neg || p.mentioned.length > 0;
		case "result": return p.tomorrow || p.next || fresh();
		default: return fresh();
	}
}
var WAITING = {
	visit: "a child's name, weight and height",
	name: "the child's name",
	weight: "the weight only",
	height: "the height only",
	which: "which of the listed children she means",
	check: "whether to keep the number Darz heard (it is far from last month) or the correct number",
	confirm: "yes or no to the read-back, or a correction",
	result: "the next child, or that she is done"
};
function contextFor(view, heard, lastLine, roster = ROSTER, alsoHeard = [], notes = []) {
	const draft = "draft" in view ? view.draft : void 0;
	const stage = view.name === "listen" ? view.purpose : view.name === "check" ? `check` : view.name;
	const pool = view.name === "which" && draft?.candidates?.length ? draft.candidates.map((id) => roster.find((c) => c.id === id)).filter((c) => !!c) : roster;
	return {
		heard,
		...alsoHeard.length ? { also_heard: alsoHeard.slice(0, 4) } : {},
		darz_asked: lastLine,
		waiting_for: (WAITING[stage] || WAITING.visit) + (view.name === "check" ? ` (${view.field})` : ""),
		current_child: draft?.childId ?? null,
		...notes.length ? { child_notes: notes.slice(-6) } : {},
		so_far: draft && (draft.weight !== void 0 || draft.height !== void 0) ? {
			weight_kg: draft.weight,
			height_cm: draft.height
		} : null,
		children: pool.map((c) => ({
			id: c.id,
			name: c.nameEn,
			name_hindi: c.nameHi,
			age_months: c.ageMonths,
			last_weight_kg: c.last.weight,
			last_height_cm: c.last.height
		}))
	};
}
/**
* Claude's reading, as a sentence the rules understand. Returns null when there is nothing usable,
* and the original words then go to the rules as before.
*/
function canonical(r, view, roster = ROSTER, heard = "") {
	const draft = "draft" in view ? view.draft : void 0;
	const child = r.child ? roster.find((c) => c.id === r.child) : void 0;
	let w = r.weight_kg !== null && r.weight_kg > .5 && r.weight_kg < 40 ? Math.round(r.weight_kg * 100) / 100 : void 0;
	let h = r.height_cm !== null && r.height_cm > 20 && r.height_cm < 140 ? Math.round(r.height_cm * 10) / 10 : void 0;
	const kid = child ?? (draft?.childId ? roster.find((c) => c.id === draft.childId) : void 0);
	const own = heard ? parseUtterance(heard) : void 0;
	const nearer = (claude, rules, last) => claude === void 0 ? rules : rules === void 0 || last === void 0 ? claude : Math.abs(rules - last) < Math.abs(claude - last) ? rules : claude;
	if (r.intent === "visit" && own) {
		w = nearer(w, own.weight, kid?.last.weight);
		h = nearer(h, own.height, kid?.last.height);
	}
	if (view.name === "result" && ![
		"visit",
		"done",
		"next"
	].includes(r.intent)) return null;
	switch (r.intent) {
		case "yes": return view.name === "confirm" || view.name === "check" ? "haan" : null;
		case "no": return r.wrong_field ? `nahi, ${r.wrong_field === "weight" ? "vajan" : "lambai"}` : "nahi";
		case "cancel": return "cancel";
		case "done": return "bas";
		case "next": return "agla";
		case "repeat": return "dobara";
		case "wait": return "ruko";
		case "absent": return child && !draft?.childId ? `${child.nameEn} nahi aaya` : null;
		case "visit": {
			const parts = [];
			if (child && !draft?.childId) {
				if (view.name === "which" && !(draft?.candidates || []).includes(child.id)) return null;
				parts.push(child.nameEn);
			} else if (!child && !draft?.childId && r.new_name && /^[\p{L}\p{M} ]{2,40}$/u.test(r.new_name.trim())) parts.push(r.new_name.trim());
			else if (child && draft?.childId && child.id !== draft.childId) parts.push(child.nameEn);
			if (w !== void 0) parts.push(`vajan ${w} kilo`);
			if (h !== void 0) parts.push(`lambai ${h} cm`);
			return parts.length ? parts.join(", ") : null;
		}
		default: return null;
	}
}
// server/vercel.ts
var json = (res, code, body) => {
	res.statusCode = code;
	res.setHeader("Content-Type", "application/json");
	res.setHeader("Cache-Control", "no-store");
	res.end(JSON.stringify(body));
};
var state = () => ({
	on: reader.on,
	provider: reader.provider,
	model: reader.model,
	error: reader.error()
});
var voiceState = () => ({
	on: voice.on,
	error: voice.error()
});
var hearState = () => ({
	on: hear.on,
	error: hear.error()
});
var reads = [];
var allowRead = () => {
	const now = Date.now();
	while (reads.length && now - reads[0] > 6e4) reads.shift();
	if (reads.length >= 40) return false;
	reads.push(now);
	return true;
};
async function bodyOf(req) {
	if (req.body && typeof req.body === "object") return req.body;
	if (typeof req.body === "string") return JSON.parse(req.body);
	let raw = "";
	for await (const chunk of req) {
		raw += chunk;
		if (raw.length > 4e4) break;
	}
	return raw ? JSON.parse(raw) : {};
}
function health(_req, res) {
	json(res, 200, {
		ok: true,
		phone: false,
		token: false,
		host: "vercel",
		reader: state(),
		voice: voiceState(),
		hear: hearState()
	});
}
/** What the app polls. There is no phone line on Vercel, so no shared records and no live calls: only the reader's state. */
function status(_req, res) {
	json(res, 200, {
		records: [],
		calls: [],
		still: true,
		reader: state(),
		voice: voiceState(),
		hear: hearState()
	});
}
/** The centre's list plus the children the worker added on her phone, as she sent them. */
var withAdded = (x) => [...ROSTER, ...Array.isArray(x) ? x.slice(0, 60).map(cleanChild).filter((c) => !!c) : []];
/** A short list of short strings from the request, whatever was sent. */
var strings = (x, n) => Array.isArray(x) ? x.filter((s) => typeof s === "string").map((s) => s.slice(0, 200)).slice(0, n) : [];
async function read(req, res) {
	if (req.method !== "POST") return json(res, 405, { error: "POST only" });
	if (!reader.on || !allowRead()) return json(res, 200, { text: null });
	let body;
	try {
		body = await bodyOf(req);
	} catch {
		return json(res, 400, { error: "bad json" });
	}
	const text = String(body.text || "").slice(0, 300);
	const view = body.view;
	if (!text.trim() || !view || typeof view.name !== "string") return json(res, 400, { error: "text and view are needed" });
	const roster = withAdded(body.added);
	if (understood(view, text, roster)) return json(res, 200, { text: null });
	const reading = await reader.read(contextFor(view, text, String(body.last || "").slice(0, 300), roster, strings(body.guesses, 4), strings(body.notes, 6)));
	json(res, 200, { text: reading ? canonical(reading, view, roster, text) : null });
}
/** One spoken line as MP3 in the natural voice. 204 when it is off, so the app uses the phone's voice. */
async function speakLine(req, res) {
	if (req.method !== "POST") return json(res, 405, { error: "POST only" });
	let body;
	try {
		body = await bodyOf(req);
	} catch {
		return json(res, 400, { error: "bad json" });
	}
	const audio = await voice.speak(String(body.text || ""), String(body.lang || "hi"), !!body.slow);
	if (!audio) {
		res.statusCode = 204;
		res.setHeader("X-Darz-Voice", `${voice.on ? "skipped" : "off"}${voice.kind() ? `; ${voice.kind()}` : ""}`);
		return res.end();
	}
	res.statusCode = 200;
	res.setHeader("Content-Type", "audio/mpeg");
	res.setHeader("Cache-Control", "no-store");
	res.end(Buffer.from(audio));
}
/** What she said, from a short recording (?lang=hi). 204 when Deepgram is off or failed: the app then uses the phone's recogniser. */
async function hearClip(req, res) {
	if (req.method !== "POST") return json(res, 405, { error: "POST a recording" });
	const chunks = [];
	let size = 0;
	for await (const c of req) {
		size += c.length;
		if (size > 2e6) return json(res, 413, { error: "too long" });
		chunks.push(c);
	}
	const names = (new URL(req.url || "/", "http://x").searchParams.get("names") || "").split("|").filter(Boolean);
	const out = await hear.clip(Buffer.concat(chunks), String(req.headers["content-type"] || ""), names);
	if (!out) {
		res.statusCode = 204;
		res.setHeader("X-Darz-Hear", hear.on ? "failed" : "off");
		return res.end();
	}
	json(res, 200, out);
}
/** The children in a list she said or typed at once. {children: null} when the reader is off: the app then splits names itself. */
async function listChildren(req, res) {
	if (req.method !== "POST") return json(res, 405, { error: "POST only" });
	if (!reader.on || !allowRead()) return json(res, 200, { children: null });
	let body;
	try {
		body = await bodyOf(req);
	} catch {
		return json(res, 400, { error: "bad json" });
	}
	const text = String(body.text || "").slice(0, 4e3);
	if (!text.trim()) return json(res, 400, { error: "text is needed" });
	json(res, 200, { children: await reader.children(text) });
}
export { health, hearClip, listChildren, read, speakLine, status };
