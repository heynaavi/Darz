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
var SYSTEM$1 = `You read one spoken sentence for Darz, a voice tool an anganwadi worker in India uses to record a child's monthly weight and height.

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
				system: SYSTEM$1,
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
// src/data/who.ts
var WFL = {
	M: [
		[
			45,
			-.3521,
			2.441,
			.09182
		],
		[
			45.5,
			-.3521,
			2.5244,
			.09153
		],
		[
			46,
			-.3521,
			2.6077,
			.09124
		],
		[
			46.5,
			-.3521,
			2.6913,
			.09094
		],
		[
			47,
			-.3521,
			2.7755,
			.09065
		],
		[
			47.5,
			-.3521,
			2.8609,
			.09036
		],
		[
			48,
			-.3521,
			2.948,
			.09007
		],
		[
			48.5,
			-.3521,
			3.0377,
			.08977
		],
		[
			49,
			-.3521,
			3.1308,
			.08948
		],
		[
			49.5,
			-.3521,
			3.2276,
			.08919
		],
		[
			50,
			-.3521,
			3.3278,
			.0889
		],
		[
			50.5,
			-.3521,
			3.4311,
			.08861
		],
		[
			51,
			-.3521,
			3.5376,
			.08831
		],
		[
			51.5,
			-.3521,
			3.6477,
			.08801
		],
		[
			52,
			-.3521,
			3.762,
			.08771
		],
		[
			52.5,
			-.3521,
			3.8814,
			.08741
		],
		[
			53,
			-.3521,
			4.006,
			.08711
		],
		[
			53.5,
			-.3521,
			4.1354,
			.08681
		],
		[
			54,
			-.3521,
			4.2693,
			.08651
		],
		[
			54.5,
			-.3521,
			4.4066,
			.08621
		],
		[
			55,
			-.3521,
			4.5467,
			.08592
		],
		[
			55.5,
			-.3521,
			4.6892,
			.08563
		],
		[
			56,
			-.3521,
			4.8338,
			.08535
		],
		[
			56.5,
			-.3521,
			4.9796,
			.08507
		],
		[
			57,
			-.3521,
			5.1259,
			.08481
		],
		[
			57.5,
			-.3521,
			5.2721,
			.08455
		],
		[
			58,
			-.3521,
			5.418,
			.0843
		],
		[
			58.5,
			-.3521,
			5.5632,
			.08406
		],
		[
			59,
			-.3521,
			5.7074,
			.08383
		],
		[
			59.5,
			-.3521,
			5.8501,
			.08362
		],
		[
			60,
			-.3521,
			5.9907,
			.08342
		],
		[
			60.5,
			-.3521,
			6.1284,
			.08324
		],
		[
			61,
			-.3521,
			6.2632,
			.08308
		],
		[
			61.5,
			-.3521,
			6.3954,
			.08292
		],
		[
			62,
			-.3521,
			6.5251,
			.08279
		],
		[
			62.5,
			-.3521,
			6.6527,
			.08266
		],
		[
			63,
			-.3521,
			6.7786,
			.08255
		],
		[
			63.5,
			-.3521,
			6.9028,
			.08245
		],
		[
			64,
			-.3521,
			7.0255,
			.08236
		],
		[
			64.5,
			-.3521,
			7.1467,
			.08229
		],
		[
			65,
			-.3521,
			7.2666,
			.08223
		],
		[
			65.5,
			-.3521,
			7.3854,
			.08218
		],
		[
			66,
			-.3521,
			7.5034,
			.08215
		],
		[
			66.5,
			-.3521,
			7.6206,
			.08213
		],
		[
			67,
			-.3521,
			7.737,
			.08212
		],
		[
			67.5,
			-.3521,
			7.8526,
			.08212
		],
		[
			68,
			-.3521,
			7.9674,
			.08214
		],
		[
			68.5,
			-.3521,
			8.0816,
			.08216
		],
		[
			69,
			-.3521,
			8.1955,
			.08219
		],
		[
			69.5,
			-.3521,
			8.3092,
			.08224
		],
		[
			70,
			-.3521,
			8.4227,
			.08229
		],
		[
			70.5,
			-.3521,
			8.5358,
			.08235
		],
		[
			71,
			-.3521,
			8.648,
			.08241
		],
		[
			71.5,
			-.3521,
			8.7594,
			.08248
		],
		[
			72,
			-.3521,
			8.8697,
			.08254
		],
		[
			72.5,
			-.3521,
			8.9788,
			.08262
		],
		[
			73,
			-.3521,
			9.0865,
			.08269
		],
		[
			73.5,
			-.3521,
			9.1927,
			.08276
		],
		[
			74,
			-.3521,
			9.2974,
			.08283
		],
		[
			74.5,
			-.3521,
			9.401,
			.08289
		],
		[
			75,
			-.3521,
			9.5032,
			.08295
		],
		[
			75.5,
			-.3521,
			9.6041,
			.08301
		],
		[
			76,
			-.3521,
			9.7033,
			.08307
		],
		[
			76.5,
			-.3521,
			9.8007,
			.08311
		],
		[
			77,
			-.3521,
			9.8963,
			.08314
		],
		[
			77.5,
			-.3521,
			9.9902,
			.08317
		],
		[
			78,
			-.3521,
			10.0827,
			.08318
		],
		[
			78.5,
			-.3521,
			10.1741,
			.08318
		],
		[
			79,
			-.3521,
			10.2649,
			.08316
		],
		[
			79.5,
			-.3521,
			10.3558,
			.08313
		],
		[
			80,
			-.3521,
			10.4475,
			.08308
		],
		[
			80.5,
			-.3521,
			10.5405,
			.08301
		],
		[
			81,
			-.3521,
			10.6352,
			.08293
		],
		[
			81.5,
			-.3521,
			10.7322,
			.08284
		],
		[
			82,
			-.3521,
			10.8321,
			.08273
		],
		[
			82.5,
			-.3521,
			10.935,
			.0826
		],
		[
			83,
			-.3521,
			11.0415,
			.08246
		],
		[
			83.5,
			-.3521,
			11.1516,
			.08231
		],
		[
			84,
			-.3521,
			11.2651,
			.08215
		],
		[
			84.5,
			-.3521,
			11.3817,
			.08198
		],
		[
			85,
			-.3521,
			11.5007,
			.08181
		],
		[
			85.5,
			-.3521,
			11.6218,
			.08163
		],
		[
			86,
			-.3521,
			11.7444,
			.08145
		],
		[
			86.5,
			-.3521,
			11.8678,
			.08128
		],
		[
			87,
			-.3521,
			11.9916,
			.08111
		],
		[
			87.5,
			-.3521,
			12.1152,
			.08096
		],
		[
			88,
			-.3521,
			12.2382,
			.08082
		],
		[
			88.5,
			-.3521,
			12.3603,
			.08069
		],
		[
			89,
			-.3521,
			12.4815,
			.08058
		],
		[
			89.5,
			-.3521,
			12.6017,
			.08048
		],
		[
			90,
			-.3521,
			12.7209,
			.08041
		],
		[
			90.5,
			-.3521,
			12.8392,
			.08034
		],
		[
			91,
			-.3521,
			12.9569,
			.0803
		],
		[
			91.5,
			-.3521,
			13.0742,
			.08026
		],
		[
			92,
			-.3521,
			13.191,
			.08025
		],
		[
			92.5,
			-.3521,
			13.3075,
			.08025
		],
		[
			93,
			-.3521,
			13.4239,
			.08026
		],
		[
			93.5,
			-.3521,
			13.5404,
			.08029
		],
		[
			94,
			-.3521,
			13.6572,
			.08034
		],
		[
			94.5,
			-.3521,
			13.7746,
			.0804
		],
		[
			95,
			-.3521,
			13.8928,
			.08047
		],
		[
			95.5,
			-.3521,
			14.012,
			.08056
		],
		[
			96,
			-.3521,
			14.1325,
			.08067
		],
		[
			96.5,
			-.3521,
			14.2544,
			.08078
		],
		[
			97,
			-.3521,
			14.3782,
			.08092
		],
		[
			97.5,
			-.3521,
			14.5038,
			.08106
		],
		[
			98,
			-.3521,
			14.6316,
			.08122
		],
		[
			98.5,
			-.3521,
			14.7614,
			.08139
		],
		[
			99,
			-.3521,
			14.8934,
			.08157
		],
		[
			99.5,
			-.3521,
			15.0275,
			.08177
		],
		[
			100,
			-.3521,
			15.1637,
			.08198
		],
		[
			100.5,
			-.3521,
			15.3018,
			.0822
		],
		[
			101,
			-.3521,
			15.4419,
			.08243
		],
		[
			101.5,
			-.3521,
			15.5838,
			.08267
		],
		[
			102,
			-.3521,
			15.7276,
			.08292
		],
		[
			102.5,
			-.3521,
			15.8732,
			.08317
		],
		[
			103,
			-.3521,
			16.0206,
			.08343
		],
		[
			103.5,
			-.3521,
			16.1697,
			.0837
		],
		[
			104,
			-.3521,
			16.3204,
			.08397
		],
		[
			104.5,
			-.3521,
			16.4728,
			.08425
		],
		[
			105,
			-.3521,
			16.6268,
			.08453
		],
		[
			105.5,
			-.3521,
			16.7826,
			.08481
		],
		[
			106,
			-.3521,
			16.9401,
			.0851
		],
		[
			106.5,
			-.3521,
			17.0995,
			.08539
		],
		[
			107,
			-.3521,
			17.2607,
			.08568
		],
		[
			107.5,
			-.3521,
			17.4237,
			.08599
		],
		[
			108,
			-.3521,
			17.5885,
			.08629
		],
		[
			108.5,
			-.3521,
			17.7553,
			.0866
		],
		[
			109,
			-.3521,
			17.9242,
			.08691
		],
		[
			109.5,
			-.3521,
			18.0954,
			.08723
		],
		[
			110,
			-.3521,
			18.2689,
			.08755
		]
	],
	F: [
		[
			45,
			-.3833,
			2.4607,
			.09029
		],
		[
			45.5,
			-.3833,
			2.5457,
			.09033
		],
		[
			46,
			-.3833,
			2.6306,
			.09037
		],
		[
			46.5,
			-.3833,
			2.7155,
			.0904
		],
		[
			47,
			-.3833,
			2.8007,
			.09044
		],
		[
			47.5,
			-.3833,
			2.8867,
			.09048
		],
		[
			48,
			-.3833,
			2.9741,
			.09052
		],
		[
			48.5,
			-.3833,
			3.0636,
			.09056
		],
		[
			49,
			-.3833,
			3.156,
			.0906
		],
		[
			49.5,
			-.3833,
			3.252,
			.09064
		],
		[
			50,
			-.3833,
			3.3518,
			.09068
		],
		[
			50.5,
			-.3833,
			3.4557,
			.09072
		],
		[
			51,
			-.3833,
			3.5636,
			.09076
		],
		[
			51.5,
			-.3833,
			3.6754,
			.0908
		],
		[
			52,
			-.3833,
			3.7911,
			.09085
		],
		[
			52.5,
			-.3833,
			3.9105,
			.09089
		],
		[
			53,
			-.3833,
			4.0332,
			.09093
		],
		[
			53.5,
			-.3833,
			4.1591,
			.09098
		],
		[
			54,
			-.3833,
			4.2875,
			.09102
		],
		[
			54.5,
			-.3833,
			4.4179,
			.09106
		],
		[
			55,
			-.3833,
			4.5498,
			.0911
		],
		[
			55.5,
			-.3833,
			4.6827,
			.09114
		],
		[
			56,
			-.3833,
			4.8162,
			.09118
		],
		[
			56.5,
			-.3833,
			4.95,
			.09121
		],
		[
			57,
			-.3833,
			5.0837,
			.09125
		],
		[
			57.5,
			-.3833,
			5.2173,
			.09128
		],
		[
			58,
			-.3833,
			5.3507,
			.0913
		],
		[
			58.5,
			-.3833,
			5.4834,
			.09132
		],
		[
			59,
			-.3833,
			5.6151,
			.09134
		],
		[
			59.5,
			-.3833,
			5.7454,
			.09135
		],
		[
			60,
			-.3833,
			5.8742,
			.09136
		],
		[
			60.5,
			-.3833,
			6.0014,
			.09137
		],
		[
			61,
			-.3833,
			6.127,
			.09137
		],
		[
			61.5,
			-.3833,
			6.2511,
			.09136
		],
		[
			62,
			-.3833,
			6.3738,
			.09135
		],
		[
			62.5,
			-.3833,
			6.4948,
			.09133
		],
		[
			63,
			-.3833,
			6.6144,
			.09131
		],
		[
			63.5,
			-.3833,
			6.7328,
			.09129
		],
		[
			64,
			-.3833,
			6.8501,
			.09126
		],
		[
			64.5,
			-.3833,
			6.9662,
			.09123
		],
		[
			65,
			-.3833,
			7.0812,
			.09119
		],
		[
			65.5,
			-.3833,
			7.195,
			.09115
		],
		[
			66,
			-.3833,
			7.3076,
			.0911
		],
		[
			66.5,
			-.3833,
			7.4189,
			.09106
		],
		[
			67,
			-.3833,
			7.5288,
			.09101
		],
		[
			67.5,
			-.3833,
			7.6375,
			.09096
		],
		[
			68,
			-.3833,
			7.7448,
			.0909
		],
		[
			68.5,
			-.3833,
			7.8509,
			.09085
		],
		[
			69,
			-.3833,
			7.9559,
			.09079
		],
		[
			69.5,
			-.3833,
			8.0599,
			.09074
		],
		[
			70,
			-.3833,
			8.163,
			.09068
		],
		[
			70.5,
			-.3833,
			8.2651,
			.09062
		],
		[
			71,
			-.3833,
			8.3666,
			.09056
		],
		[
			71.5,
			-.3833,
			8.4676,
			.0905
		],
		[
			72,
			-.3833,
			8.5679,
			.09043
		],
		[
			72.5,
			-.3833,
			8.6674,
			.09037
		],
		[
			73,
			-.3833,
			8.7661,
			.09031
		],
		[
			73.5,
			-.3833,
			8.8638,
			.09025
		],
		[
			74,
			-.3833,
			8.9601,
			.09018
		],
		[
			74.5,
			-.3833,
			9.0552,
			.09012
		],
		[
			75,
			-.3833,
			9.149,
			.09005
		],
		[
			75.5,
			-.3833,
			9.2418,
			.08999
		],
		[
			76,
			-.3833,
			9.3337,
			.08992
		],
		[
			76.5,
			-.3833,
			9.4252,
			.08985
		],
		[
			77,
			-.3833,
			9.5166,
			.08979
		],
		[
			77.5,
			-.3833,
			9.6086,
			.08972
		],
		[
			78,
			-.3833,
			9.7015,
			.08965
		],
		[
			78.5,
			-.3833,
			9.7957,
			.08959
		],
		[
			79,
			-.3833,
			9.8915,
			.08952
		],
		[
			79.5,
			-.3833,
			9.9892,
			.08946
		],
		[
			80,
			-.3833,
			10.0891,
			.0894
		],
		[
			80.5,
			-.3833,
			10.1916,
			.08934
		],
		[
			81,
			-.3833,
			10.2965,
			.08928
		],
		[
			81.5,
			-.3833,
			10.4041,
			.08923
		],
		[
			82,
			-.3833,
			10.514,
			.08918
		],
		[
			82.5,
			-.3833,
			10.6263,
			.08914
		],
		[
			83,
			-.3833,
			10.741,
			.0891
		],
		[
			83.5,
			-.3833,
			10.8578,
			.08906
		],
		[
			84,
			-.3833,
			10.9767,
			.08903
		],
		[
			84.5,
			-.3833,
			11.0974,
			.089
		],
		[
			85,
			-.3833,
			11.2198,
			.08898
		],
		[
			85.5,
			-.3833,
			11.3435,
			.08897
		],
		[
			86,
			-.3833,
			11.4684,
			.08895
		],
		[
			86.5,
			-.3833,
			11.594,
			.08895
		],
		[
			87,
			-.3833,
			11.7201,
			.08895
		],
		[
			87.5,
			-.3833,
			11.8461,
			.08895
		],
		[
			88,
			-.3833,
			11.972,
			.08896
		],
		[
			88.5,
			-.3833,
			12.0976,
			.08898
		],
		[
			89,
			-.3833,
			12.2229,
			.089
		],
		[
			89.5,
			-.3833,
			12.3477,
			.08903
		],
		[
			90,
			-.3833,
			12.4723,
			.08906
		],
		[
			90.5,
			-.3833,
			12.5965,
			.08909
		],
		[
			91,
			-.3833,
			12.7205,
			.08913
		],
		[
			91.5,
			-.3833,
			12.8443,
			.08918
		],
		[
			92,
			-.3833,
			12.9681,
			.08923
		],
		[
			92.5,
			-.3833,
			13.092,
			.08928
		],
		[
			93,
			-.3833,
			13.2158,
			.08934
		],
		[
			93.5,
			-.3833,
			13.3399,
			.08941
		],
		[
			94,
			-.3833,
			13.4643,
			.08948
		],
		[
			94.5,
			-.3833,
			13.5892,
			.08955
		],
		[
			95,
			-.3833,
			13.7146,
			.08963
		],
		[
			95.5,
			-.3833,
			13.8408,
			.08972
		],
		[
			96,
			-.3833,
			13.9676,
			.08981
		],
		[
			96.5,
			-.3833,
			14.0953,
			.0899
		],
		[
			97,
			-.3833,
			14.2239,
			.09
		],
		[
			97.5,
			-.3833,
			14.3537,
			.0901
		],
		[
			98,
			-.3833,
			14.4848,
			.09021
		],
		[
			98.5,
			-.3833,
			14.6174,
			.09033
		],
		[
			99,
			-.3833,
			14.7519,
			.09044
		],
		[
			99.5,
			-.3833,
			14.8882,
			.09057
		],
		[
			100,
			-.3833,
			15.0267,
			.09069
		],
		[
			100.5,
			-.3833,
			15.1676,
			.09083
		],
		[
			101,
			-.3833,
			15.3108,
			.09096
		],
		[
			101.5,
			-.3833,
			15.4564,
			.0911
		],
		[
			102,
			-.3833,
			15.6046,
			.09125
		],
		[
			102.5,
			-.3833,
			15.7553,
			.09139
		],
		[
			103,
			-.3833,
			15.9087,
			.09155
		],
		[
			103.5,
			-.3833,
			16.0645,
			.0917
		],
		[
			104,
			-.3833,
			16.2229,
			.09186
		],
		[
			104.5,
			-.3833,
			16.3837,
			.09203
		],
		[
			105,
			-.3833,
			16.547,
			.09219
		],
		[
			105.5,
			-.3833,
			16.7129,
			.09236
		],
		[
			106,
			-.3833,
			16.8814,
			.09254
		],
		[
			106.5,
			-.3833,
			17.0527,
			.09271
		],
		[
			107,
			-.3833,
			17.2269,
			.09289
		],
		[
			107.5,
			-.3833,
			17.4039,
			.09307
		],
		[
			108,
			-.3833,
			17.5839,
			.09326
		],
		[
			108.5,
			-.3833,
			17.7668,
			.09344
		],
		[
			109,
			-.3833,
			17.9526,
			.09363
		],
		[
			109.5,
			-.3833,
			18.1412,
			.09382
		],
		[
			110,
			-.3833,
			18.3324,
			.09401
		]
	]
};
var WFH = {
	M: [
		[
			65,
			-.3521,
			7.4327,
			.08217
		],
		[
			65.5,
			-.3521,
			7.5504,
			.08214
		],
		[
			66,
			-.3521,
			7.6673,
			.08212
		],
		[
			66.5,
			-.3521,
			7.7834,
			.08212
		],
		[
			67,
			-.3521,
			7.8986,
			.08213
		],
		[
			67.5,
			-.3521,
			8.0132,
			.08214
		],
		[
			68,
			-.3521,
			8.1272,
			.08217
		],
		[
			68.5,
			-.3521,
			8.241,
			.08221
		],
		[
			69,
			-.3521,
			8.3547,
			.08226
		],
		[
			69.5,
			-.3521,
			8.468,
			.08231
		],
		[
			70,
			-.3521,
			8.5808,
			.08237
		],
		[
			70.5,
			-.3521,
			8.6927,
			.08243
		],
		[
			71,
			-.3521,
			8.8036,
			.0825
		],
		[
			71.5,
			-.3521,
			8.9135,
			.08257
		],
		[
			72,
			-.3521,
			9.0221,
			.08264
		],
		[
			72.5,
			-.3521,
			9.1292,
			.08272
		],
		[
			73,
			-.3521,
			9.2347,
			.08278
		],
		[
			73.5,
			-.3521,
			9.339,
			.08285
		],
		[
			74,
			-.3521,
			9.442,
			.08292
		],
		[
			74.5,
			-.3521,
			9.5438,
			.08298
		],
		[
			75,
			-.3521,
			9.644,
			.08303
		],
		[
			75.5,
			-.3521,
			9.7425,
			.08308
		],
		[
			76,
			-.3521,
			9.8392,
			.08312
		],
		[
			76.5,
			-.3521,
			9.9341,
			.08315
		],
		[
			77,
			-.3521,
			10.0274,
			.08317
		],
		[
			77.5,
			-.3521,
			10.1194,
			.08318
		],
		[
			78,
			-.3521,
			10.2105,
			.08317
		],
		[
			78.5,
			-.3521,
			10.3012,
			.08315
		],
		[
			79,
			-.3521,
			10.3923,
			.08311
		],
		[
			79.5,
			-.3521,
			10.4845,
			.08305
		],
		[
			80,
			-.3521,
			10.5781,
			.08298
		],
		[
			80.5,
			-.3521,
			10.6737,
			.0829
		],
		[
			81,
			-.3521,
			10.7718,
			.08279
		],
		[
			81.5,
			-.3521,
			10.8728,
			.08268
		],
		[
			82,
			-.3521,
			10.9772,
			.08255
		],
		[
			82.5,
			-.3521,
			11.0851,
			.08241
		],
		[
			83,
			-.3521,
			11.1966,
			.08225
		],
		[
			83.5,
			-.3521,
			11.3114,
			.08209
		],
		[
			84,
			-.3521,
			11.429,
			.08191
		],
		[
			84.5,
			-.3521,
			11.549,
			.08174
		],
		[
			85,
			-.3521,
			11.6707,
			.08156
		],
		[
			85.5,
			-.3521,
			11.7937,
			.08138
		],
		[
			86,
			-.3521,
			11.9173,
			.08121
		],
		[
			86.5,
			-.3521,
			12.0411,
			.08105
		],
		[
			87,
			-.3521,
			12.1645,
			.0809
		],
		[
			87.5,
			-.3521,
			12.2871,
			.08076
		],
		[
			88,
			-.3521,
			12.4089,
			.08064
		],
		[
			88.5,
			-.3521,
			12.5298,
			.08054
		],
		[
			89,
			-.3521,
			12.6495,
			.08045
		],
		[
			89.5,
			-.3521,
			12.7683,
			.08038
		],
		[
			90,
			-.3521,
			12.8864,
			.08032
		],
		[
			90.5,
			-.3521,
			13.0038,
			.08028
		],
		[
			91,
			-.3521,
			13.1209,
			.08025
		],
		[
			91.5,
			-.3521,
			13.2376,
			.08024
		],
		[
			92,
			-.3521,
			13.3541,
			.08025
		],
		[
			92.5,
			-.3521,
			13.4705,
			.08027
		],
		[
			93,
			-.3521,
			13.587,
			.08031
		],
		[
			93.5,
			-.3521,
			13.7041,
			.08036
		],
		[
			94,
			-.3521,
			13.8217,
			.08043
		],
		[
			94.5,
			-.3521,
			13.9403,
			.08051
		],
		[
			95,
			-.3521,
			14.06,
			.0806
		],
		[
			95.5,
			-.3521,
			14.1811,
			.08071
		],
		[
			96,
			-.3521,
			14.3037,
			.08083
		],
		[
			96.5,
			-.3521,
			14.4282,
			.08097
		],
		[
			97,
			-.3521,
			14.5547,
			.08112
		],
		[
			97.5,
			-.3521,
			14.6832,
			.08129
		],
		[
			98,
			-.3521,
			14.814,
			.08146
		],
		[
			98.5,
			-.3521,
			14.9468,
			.08165
		],
		[
			99,
			-.3521,
			15.0818,
			.08185
		],
		[
			99.5,
			-.3521,
			15.2187,
			.08206
		],
		[
			100,
			-.3521,
			15.3576,
			.08229
		],
		[
			100.5,
			-.3521,
			15.4985,
			.08252
		],
		[
			101,
			-.3521,
			15.6412,
			.08277
		],
		[
			101.5,
			-.3521,
			15.7857,
			.08302
		],
		[
			102,
			-.3521,
			15.932,
			.08328
		],
		[
			102.5,
			-.3521,
			16.0801,
			.08354
		],
		[
			103,
			-.3521,
			16.2298,
			.08381
		],
		[
			103.5,
			-.3521,
			16.3812,
			.08408
		],
		[
			104,
			-.3521,
			16.5342,
			.08436
		],
		[
			104.5,
			-.3521,
			16.6889,
			.08464
		],
		[
			105,
			-.3521,
			16.8454,
			.08493
		],
		[
			105.5,
			-.3521,
			17.0036,
			.08521
		],
		[
			106,
			-.3521,
			17.1637,
			.08551
		],
		[
			106.5,
			-.3521,
			17.3256,
			.0858
		],
		[
			107,
			-.3521,
			17.4894,
			.08611
		],
		[
			107.5,
			-.3521,
			17.655,
			.08641
		],
		[
			108,
			-.3521,
			17.8226,
			.08673
		],
		[
			108.5,
			-.3521,
			17.9924,
			.08704
		],
		[
			109,
			-.3521,
			18.1645,
			.08736
		],
		[
			109.5,
			-.3521,
			18.339,
			.08768
		],
		[
			110,
			-.3521,
			18.5158,
			.088
		],
		[
			110.5,
			-.3521,
			18.6948,
			.08832
		],
		[
			111,
			-.3521,
			18.8759,
			.08864
		],
		[
			111.5,
			-.3521,
			19.059,
			.08896
		],
		[
			112,
			-.3521,
			19.2439,
			.08928
		],
		[
			112.5,
			-.3521,
			19.4304,
			.0896
		],
		[
			113,
			-.3521,
			19.6185,
			.08991
		],
		[
			113.5,
			-.3521,
			19.8081,
			.09022
		],
		[
			114,
			-.3521,
			19.999,
			.09054
		],
		[
			114.5,
			-.3521,
			20.1912,
			.09085
		],
		[
			115,
			-.3521,
			20.3846,
			.09116
		],
		[
			115.5,
			-.3521,
			20.5789,
			.09147
		],
		[
			116,
			-.3521,
			20.7741,
			.09177
		],
		[
			116.5,
			-.3521,
			20.97,
			.09208
		],
		[
			117,
			-.3521,
			21.1666,
			.09239
		],
		[
			117.5,
			-.3521,
			21.3636,
			.0927
		],
		[
			118,
			-.3521,
			21.5611,
			.093
		],
		[
			118.5,
			-.3521,
			21.7588,
			.09331
		],
		[
			119,
			-.3521,
			21.9568,
			.09362
		],
		[
			119.5,
			-.3521,
			22.1549,
			.09393
		],
		[
			120,
			-.3521,
			22.353,
			.09424
		]
	],
	F: [
		[
			65,
			-.3833,
			7.2402,
			.09113
		],
		[
			65.5,
			-.3833,
			7.3523,
			.09109
		],
		[
			66,
			-.3833,
			7.463,
			.09104
		],
		[
			66.5,
			-.3833,
			7.5724,
			.09099
		],
		[
			67,
			-.3833,
			7.6806,
			.09094
		],
		[
			67.5,
			-.3833,
			7.7874,
			.09088
		],
		[
			68,
			-.3833,
			7.893,
			.09083
		],
		[
			68.5,
			-.3833,
			7.9976,
			.09077
		],
		[
			69,
			-.3833,
			8.1012,
			.09071
		],
		[
			69.5,
			-.3833,
			8.2039,
			.09065
		],
		[
			70,
			-.3833,
			8.3058,
			.09059
		],
		[
			70.5,
			-.3833,
			8.4071,
			.09053
		],
		[
			71,
			-.3833,
			8.5078,
			.09047
		],
		[
			71.5,
			-.3833,
			8.6078,
			.09041
		],
		[
			72,
			-.3833,
			8.707,
			.09035
		],
		[
			72.5,
			-.3833,
			8.8053,
			.09028
		],
		[
			73,
			-.3833,
			8.9025,
			.09022
		],
		[
			73.5,
			-.3833,
			8.9983,
			.09016
		],
		[
			74,
			-.3833,
			9.0928,
			.09009
		],
		[
			74.5,
			-.3833,
			9.1862,
			.09003
		],
		[
			75,
			-.3833,
			9.2786,
			.08996
		],
		[
			75.5,
			-.3833,
			9.3703,
			.08989
		],
		[
			76,
			-.3833,
			9.4617,
			.08983
		],
		[
			76.5,
			-.3833,
			9.5533,
			.08976
		],
		[
			77,
			-.3833,
			9.6456,
			.08969
		],
		[
			77.5,
			-.3833,
			9.739,
			.08963
		],
		[
			78,
			-.3833,
			9.8338,
			.08956
		],
		[
			78.5,
			-.3833,
			9.9303,
			.0895
		],
		[
			79,
			-.3833,
			10.0289,
			.08943
		],
		[
			79.5,
			-.3833,
			10.1298,
			.08937
		],
		[
			80,
			-.3833,
			10.2332,
			.08932
		],
		[
			80.5,
			-.3833,
			10.3393,
			.08926
		],
		[
			81,
			-.3833,
			10.4477,
			.08921
		],
		[
			81.5,
			-.3833,
			10.5586,
			.08916
		],
		[
			82,
			-.3833,
			10.6719,
			.08912
		],
		[
			82.5,
			-.3833,
			10.7874,
			.08908
		],
		[
			83,
			-.3833,
			10.9051,
			.08905
		],
		[
			83.5,
			-.3833,
			11.0248,
			.08902
		],
		[
			84,
			-.3833,
			11.1462,
			.08899
		],
		[
			84.5,
			-.3833,
			11.2691,
			.08897
		],
		[
			85,
			-.3833,
			11.3934,
			.08896
		],
		[
			85.5,
			-.3833,
			11.5186,
			.08895
		],
		[
			86,
			-.3833,
			11.6444,
			.08895
		],
		[
			86.5,
			-.3833,
			11.7705,
			.08895
		],
		[
			87,
			-.3833,
			11.8965,
			.08896
		],
		[
			87.5,
			-.3833,
			12.0223,
			.08897
		],
		[
			88,
			-.3833,
			12.1478,
			.08899
		],
		[
			88.5,
			-.3833,
			12.2729,
			.08901
		],
		[
			89,
			-.3833,
			12.3976,
			.08904
		],
		[
			89.5,
			-.3833,
			12.522,
			.08907
		],
		[
			90,
			-.3833,
			12.6461,
			.08911
		],
		[
			90.5,
			-.3833,
			12.77,
			.08915
		],
		[
			91,
			-.3833,
			12.8939,
			.0892
		],
		[
			91.5,
			-.3833,
			13.0177,
			.08925
		],
		[
			92,
			-.3833,
			13.1415,
			.08931
		],
		[
			92.5,
			-.3833,
			13.2654,
			.08937
		],
		[
			93,
			-.3833,
			13.3896,
			.08944
		],
		[
			93.5,
			-.3833,
			13.5142,
			.08951
		],
		[
			94,
			-.3833,
			13.6393,
			.08959
		],
		[
			94.5,
			-.3833,
			13.765,
			.08967
		],
		[
			95,
			-.3833,
			13.8914,
			.08975
		],
		[
			95.5,
			-.3833,
			14.0186,
			.08984
		],
		[
			96,
			-.3833,
			14.1466,
			.08994
		],
		[
			96.5,
			-.3833,
			14.2757,
			.09004
		],
		[
			97,
			-.3833,
			14.4059,
			.09015
		],
		[
			97.5,
			-.3833,
			14.5376,
			.09026
		],
		[
			98,
			-.3833,
			14.671,
			.09037
		],
		[
			98.5,
			-.3833,
			14.8062,
			.09049
		],
		[
			99,
			-.3833,
			14.9434,
			.09062
		],
		[
			99.5,
			-.3833,
			15.0828,
			.09075
		],
		[
			100,
			-.3833,
			15.2246,
			.09088
		],
		[
			100.5,
			-.3833,
			15.3687,
			.09102
		],
		[
			101,
			-.3833,
			15.5154,
			.09116
		],
		[
			101.5,
			-.3833,
			15.6646,
			.09131
		],
		[
			102,
			-.3833,
			15.8164,
			.09146
		],
		[
			102.5,
			-.3833,
			15.9707,
			.09161
		],
		[
			103,
			-.3833,
			16.1276,
			.09177
		],
		[
			103.5,
			-.3833,
			16.287,
			.09193
		],
		[
			104,
			-.3833,
			16.4488,
			.09209
		],
		[
			104.5,
			-.3833,
			16.6131,
			.09226
		],
		[
			105,
			-.3833,
			16.78,
			.09243
		],
		[
			105.5,
			-.3833,
			16.9496,
			.09261
		],
		[
			106,
			-.3833,
			17.122,
			.09278
		],
		[
			106.5,
			-.3833,
			17.2973,
			.09296
		],
		[
			107,
			-.3833,
			17.4755,
			.09315
		],
		[
			107.5,
			-.3833,
			17.6567,
			.09333
		],
		[
			108,
			-.3833,
			17.8407,
			.09352
		],
		[
			108.5,
			-.3833,
			18.0277,
			.09371
		],
		[
			109,
			-.3833,
			18.2174,
			.0939
		],
		[
			109.5,
			-.3833,
			18.4096,
			.09409
		],
		[
			110,
			-.3833,
			18.6043,
			.09428
		],
		[
			110.5,
			-.3833,
			18.8015,
			.09448
		],
		[
			111,
			-.3833,
			19.0009,
			.09467
		],
		[
			111.5,
			-.3833,
			19.2024,
			.09487
		],
		[
			112,
			-.3833,
			19.406,
			.09507
		],
		[
			112.5,
			-.3833,
			19.6116,
			.09527
		],
		[
			113,
			-.3833,
			19.819,
			.09546
		],
		[
			113.5,
			-.3833,
			20.028,
			.09566
		],
		[
			114,
			-.3833,
			20.2385,
			.09586
		],
		[
			114.5,
			-.3833,
			20.4502,
			.09606
		],
		[
			115,
			-.3833,
			20.6629,
			.09626
		],
		[
			115.5,
			-.3833,
			20.8766,
			.09646
		],
		[
			116,
			-.3833,
			21.0909,
			.09666
		],
		[
			116.5,
			-.3833,
			21.3059,
			.09686
		],
		[
			117,
			-.3833,
			21.5213,
			.09707
		],
		[
			117.5,
			-.3833,
			21.737,
			.09727
		],
		[
			118,
			-.3833,
			21.9529,
			.09747
		],
		[
			118.5,
			-.3833,
			22.169,
			.09767
		],
		[
			119,
			-.3833,
			22.3851,
			.09788
		],
		[
			119.5,
			-.3833,
			22.6012,
			.09808
		],
		[
			120,
			-.3833,
			22.8173,
			.09828
		]
	]
};
// src/lib/growth.ts
function lmsAt(table, cm) {
	const lo = table[0][0];
	const hi = table[table.length - 1][0];
	if (cm < lo || cm > hi) return null;
	const pos = (cm - lo) / .5;
	const i = Math.min(Math.floor(pos), table.length - 2);
	const f = pos - i;
	const a = table[i];
	const b = table[i + 1];
	return {
		l: a[1] + (b[1] - a[1]) * f,
		m: a[2] + (b[2] - a[2]) * f,
		s: a[3] + (b[3] - a[3]) * f
	};
}
var weightAt = (x, z) => x.m * Math.pow(1 + x.l * x.s * z, 1 / x.l);
/** Under 24 months WHO measures lying length; from 24 months, standing height. */
/** Lying length under two years; when the age is not known, WHO's field rule: lying under 87 cm. */
var lyingDown = (ageMonths, cm) => ageMonths === void 0 ? cm < 87 : ageMonths < 24;
function assess(sex, ageMonths, kg, cm) {
	const x = lmsAt((lyingDown(ageMonths, cm) ? WFL : WFH)[sex], cm);
	if (!x) return null;
	const z = (Math.pow(kg / x.m, x.l) - 1) / (x.l * x.s);
	const sd3 = weightAt(x, -3);
	const sd2 = weightAt(x, -2);
	return {
		zone: kg < sd3 ? "red" : kg < sd2 ? "yellow" : "green",
		z,
		sd3,
		sd2,
		median: x.m
	};
}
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
			"चुकीचं",
			"कोनी",
			"कोन्या"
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
			"chukla",
			"koni",
			"kona",
			"naa",
			"nahin ji"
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
			"बरोबर",
			"हौ",
			"हव",
			"अच्छा",
			"हांजी"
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
			"barabar",
			"haanji",
			"hau",
			"hav",
			"haao",
			"achha",
			"accha",
			"thik hai",
			"hanji"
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
// src/lib/agent.ts
/** The tools as the model sees them. Descriptions say what each does and when to use it. */
var TOOLS = [
	{
		name: "record_visit",
		description: "Write a child's weight and/or height for today. Use it for a new visit and for a correction to a visit already recorded today: give only the number that changes and the other is kept. Darz checks every number against last month. If a number is missing or looks doubtful, Darz itself asks her on screen and by voice, and the result says so. Set confirmed to true only when she has already been asked about that exact number and said it is right.",
		input_schema: {
			type: "object",
			properties: {
				child_id: {
					type: "string",
					description: "An id from the children list. For a child you are adding in this same turn, the name_english you gave to add_child."
				},
				weight_kg: {
					type: "number",
					description: "Only if she said it. Kilograms, e.g. 9.2 for \"nau kilo do sau\"."
				},
				height_cm: {
					type: "number",
					description: "Only if she said it. Centimetres."
				},
				said: {
					type: "string",
					description: "Her exact words for this child's numbers, copied from worker_said without changing them (for example \"saat kilo aath sau, unhattar\"). Darz reads them a second time to check your numbers."
				},
				note: {
					type: "string",
					description: "Something she said about the child (ill, not eating), in her words. Optional."
				},
				confirmed: {
					type: "boolean",
					description: "True only after she confirmed a number Darz doubted."
				}
			},
			required: ["child_id"]
		}
	},
	{
		name: "mark_absent",
		description: "Note that one or more children did not come today. They are not weighed and no longer count as left to do.",
		input_schema: {
			type: "object",
			properties: { child_ids: {
				type: "array",
				items: { type: "string" }
			} },
			required: ["child_ids"]
		}
	},
	{
		name: "add_child",
		description: "Add a child who is not on the list. Use it only when she has said the child is new, or has answered yes when asked, and the sex is known (she said it, or it is certain from words like beti, ladka). To record numbers for the new child in the same turn, call record_visit after it with child_id set to the same name_english.",
		input_schema: {
			type: "object",
			properties: {
				name_hindi: {
					type: "string",
					description: "The name in Devanagari."
				},
				name_english: {
					type: "string",
					description: "The same name in Roman letters."
				},
				sex: {
					type: "string",
					enum: ["F", "M"]
				},
				age_months: {
					type: "number",
					description: "Only if she said the age."
				}
			},
			required: [
				"name_hindi",
				"name_english",
				"sex"
			]
		}
	},
	{
		name: "set_referral",
		description: "For a child in the red zone today: note that she has referred the child to the NRC (\"done\"), or will do it tomorrow (\"tomorrow\").",
		input_schema: {
			type: "object",
			properties: {
				child_id: { type: "string" },
				status: {
					type: "string",
					enum: ["done", "tomorrow"]
				}
			},
			required: ["child_id", "status"]
		}
	},
	{
		name: "note_feedback",
		description: "Keep something she says about the Darz app itself for the team that builds it: a complaint, a wish, praise, something that did not work (\"aawaz nahi aati\", \"yeh button chhota hai\", \"accha app hai\"). Not for anything about a child. After it, thank her in one short sentence.",
		input_schema: {
			type: "object",
			properties: { text: {
				type: "string",
				description: "What she said, in her words."
			} },
			required: ["text"]
		}
	},
	{
		name: "show_tour",
		description: "Show her the short visual tour of how Darz works (how to say a visit, what the colours mean, how to correct, where her records are, what she can ask). Use it when she asks how to use the app, what it can do, or to be taught or shown (\"kaise chalate hain\", \"sikhao\", \"kya kya kar sakti ho\", \"help\"). After it, end your turn with no text: the tour speaks for itself.",
		input_schema: {
			type: "object",
			properties: {}
		}
	},
	{
		name: "remove_record",
		description: "Take out today's record for a child, when she says it was recorded by mistake or for the wrong child. To change a number, use record_visit instead.",
		input_schema: {
			type: "object",
			properties: { child_id: { type: "string" } },
			required: ["child_id"]
		}
	}
];
var num = (x) => typeof x === "number" && Number.isFinite(x) ? x : void 0;
var str = (x, n = 80) => typeof x === "string" ? x.slice(0, n).trim() : "";
var round = (v, f) => f === "weight" ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10;
/** A snapshot from the browser, cut down to what is expected. The endpoint is public, so nothing is taken on trust. */
function cleanSnapshot(x) {
	if (!x || typeof x !== "object") return null;
	const s = x;
	if (!Array.isArray(s.children)) return null;
	const zone = (z) => z === "red" || z === "yellow" ? z : "green";
	const children = [];
	for (const raw of s.children.slice(0, 90)) {
		if (!raw || typeof raw !== "object") continue;
		const c = raw;
		const id = str(c.id, 40);
		if (!id || c.sex !== "F" && c.sex !== "M") continue;
		const lm = c.last_month || {};
		const td = c.today;
		children.push({
			id,
			name: str(c.name),
			name_hindi: str(c.name_hindi),
			sex: c.sex,
			...num(c.age_months) !== void 0 ? { age_months: num(c.age_months) } : {},
			last_month: {
				weight_kg: num(lm.weight_kg),
				height_cm: num(lm.height_cm)
			},
			...td && num(td.weight_kg) !== void 0 && num(td.height_cm) !== void 0 ? { today: {
				weight_kg: num(td.weight_kg),
				height_cm: num(td.height_cm),
				zone: zone(td.zone),
				...td.referral === "done" || td.referral === "tomorrow" ? { referral: td.referral } : {}
			} } : {},
			...c.absent_today ? { absent_today: true } : {},
			...c.referral_owed ? { referral_owed: true } : {},
			...Array.isArray(c.notes) ? { notes: c.notes.map((n) => str(n, 120)).filter(Boolean).slice(-4) } : {}
		});
	}
	const recent = (Array.isArray(s.recent) ? s.recent : []).slice(-12).flatMap((r) => {
		const o = r;
		const who = o?.who === "worker" || o?.who === "darz" || o?.who === "done" ? o.who : null;
		const text = str(o?.text, 300);
		return who && text ? [{
			who,
			text
		}] : [];
	});
	return {
		date: str(s.date, 10),
		language: s.language === "mr" || s.language === "en" ? s.language : "hi",
		...s.language_certain === true ? { language_certain: true } : {},
		children,
		recent
	};
}
var asChild = (c) => ({
	id: c.id,
	nameHi: c.name_hindi,
	nameEn: c.name,
	sex: c.sex,
	ageMonths: c.age_months,
	last: {
		weight: c.last_month?.weight_kg,
		height: c.last_month?.height_cm
	}
});
var WORD = {
	weight: "weight",
	height: "height"
};
var UNIT = {
	weight: "kg",
	height: "cm"
};
/**
* Carries out one tool call against the snapshot. Nothing is saved here: a call that can go ahead adds an
* action for the app, and the snapshot is updated so a later call in the same turn sees it.
*/
function runTool(snap, name, input, actions) {
	const a = input && typeof input === "object" ? input : {};
	const kid = (id) => snap.children.find((c) => c.id === str(id, 40)) ?? snap.children.find((c) => c.id.startsWith("new") && c.name.toLowerCase() === str(id, 40).toLowerCase());
	const unknown = (id) => ({
		settled: false,
		result: {
			ok: false,
			problem: `There is no child with id "${str(id, 40)}". Use an id from the children list, or ask her which child she means.`
		}
	});
	switch (name) {
		case "record_visit": {
			const c = kid(a.child_id);
			if (!c) return unknown(a.child_id);
			const child = asChild(c);
			const said = {};
			const own = str(a.said, 200) ? parseUtterance(str(a.said, 200)) : void 0;
			for (const f of ["weight", "height"]) {
				const model = num(f === "weight" ? a.weight_kg : a.height_cm);
				const rules = model !== void 0 ? own?.[f] : void 0;
				const last = child.last[f];
				const v = model === void 0 ? void 0 : rules === void 0 || last === void 0 || !possible(child, f, rules) ? model : Math.abs(rules - last) < Math.abs(model - last) ? rules : model;
				if (v !== void 0) said[f] = round(v, f);
			}
			if (said.weight === void 0 && said.height === void 0 && !c.today) {
				actions.push({
					t: "visit",
					child: c.id,
					...str(a.note, 200) ? { note: str(a.note, 200) } : {}
				});
				return {
					settled: true,
					result: {
						ok: true,
						saved: false,
						darz_is_asking: "the weight and height",
						say_nothing_more: true
					}
				};
			}
			const off = ["weight", "height"].find((f) => said[f] !== void 0 && !possible(child, f, said[f]));
			if (off) {
				actions.push({
					t: "visit",
					child: c.id,
					...said.weight !== void 0 ? { weight: said.weight } : {},
					...said.height !== void 0 ? { height: said.height } : {},
					...str(a.note, 200) ? { note: str(a.note, 200) } : {}
				});
				return {
					settled: true,
					result: {
						ok: true,
						saved: false,
						darz_is_asking: `for the ${WORD[off]} again, because ${said[off]} ${UNIT[off]} cannot be right (last month ${child.last[off] ?? "unknown"})`,
						say_nothing_more: true
					}
				};
			}
			const confirmed = a.confirmed === true;
			const weight = said.weight ?? c.today?.weight_kg;
			const height = said.height ?? c.today?.height_cm;
			const action = {
				t: "visit",
				child: c.id,
				...said.weight !== void 0 ? { weight: said.weight } : {},
				...said.height !== void 0 ? { height: said.height } : {},
				...str(a.note, 200) ? { note: str(a.note, 200) } : {},
				...confirmed ? { confirmed } : {}
			};
			const doubt = ["weight", "height"].find((f) => said[f] !== void 0 && !confirmed && !checkValue(child, f, said[f]).ok);
			if (doubt) {
				actions.push(action);
				return {
					settled: true,
					result: {
						ok: true,
						saved: false,
						darz_is_asking: `whether ${said[doubt]} ${UNIT[doubt]} is right (last month ${child.last[doubt] ?? "unknown"})`,
						say_nothing_more: true
					}
				};
			}
			if (weight === void 0 || height === void 0) {
				actions.push(action);
				return {
					settled: true,
					result: {
						ok: true,
						saved: false,
						darz_is_asking: `the ${weight === void 0 ? "weight" : "height"}`,
						say_nothing_more: true
					}
				};
			}
			const z = assess(child.sex, child.ageMonths, weight, height);
			if (!z) return {
				settled: false,
				result: {
					ok: false,
					problem: `A height of ${height} cm is outside the growth table for this child. Nothing was written. Ask her for the height again.`
				}
			};
			actions.push(action);
			const before = c.today;
			c.today = {
				weight_kg: weight,
				height_cm: height,
				zone: z.zone,
				...before?.referral ? { referral: before.referral } : {}
			};
			c.absent_today = false;
			return {
				settled: true,
				result: {
					ok: true,
					saved: true,
					zone: z.zone,
					...before ? { replaced: `${before.weight_kg} kg, ${before.height_cm} cm` } : {},
					darz_reads_it_back: true,
					say_nothing_more: true
				}
			};
		}
		case "mark_absent": {
			const ids = Array.isArray(a.child_ids) ? a.child_ids : [];
			const found = ids.map(kid).filter((c) => !!c);
			if (!found.length) return unknown(ids[0]);
			for (const c of found) {
				c.absent_today = true;
				actions.push({
					t: "absent",
					child: c.id
				});
			}
			const missing = ids.length - found.length;
			return {
				settled: missing === 0,
				result: {
					ok: true,
					marked: found.map((c) => c.name),
					...missing ? { problem: `${missing} of the ids were not on the list.` } : { say_nothing_more: true }
				}
			};
		}
		case "add_child": {
			const nameHi = str(a.name_hindi, 40), nameEn = str(a.name_english, 40);
			if (!(nameHi || nameEn) || a.sex !== "F" && a.sex !== "M") return {
				settled: false,
				result: {
					ok: false,
					problem: "A name and the sex (F or M) are needed. Ask her."
				}
			};
			const same = snap.children.find((c) => c.name.toLowerCase() === nameEn.toLowerCase() || nameHi && c.name_hindi === nameHi);
			if (same) return {
				settled: false,
				result: {
					ok: false,
					problem: `${same.name} is already on the list with id ${same.id}. Use that id.`
				}
			};
			const ref = `new${snap.children.length + 1}`;
			const age = num(a.age_months);
			snap.children.push({
				id: ref,
				name: nameEn || nameHi,
				name_hindi: nameHi || nameEn,
				sex: a.sex,
				...age !== void 0 && age >= 0 && age <= 72 ? { age_months: Math.round(age) } : {},
				last_month: {}
			});
			actions.push({
				t: "add",
				ref,
				nameHi: nameHi || nameEn,
				nameEn: nameEn || nameHi,
				sex: a.sex,
				...age !== void 0 && age >= 0 && age <= 72 ? { ageMonths: Math.round(age) } : {}
			});
			return {
				settled: true,
				result: {
					ok: true,
					added: true,
					child_id: ref,
					next: "If she gave a weight or a height for this child (in this sentence or earlier in recent), call record_visit now with this child_id. Otherwise end your turn with no text: Darz tells her the child was added and asks for the numbers."
				}
			};
		}
		case "set_referral": {
			const c = kid(a.child_id);
			if (!c) return unknown(a.child_id);
			if (c.today?.zone !== "red") return {
				settled: false,
				result: {
					ok: false,
					problem: `${c.name} is not in the red zone today, so there is no referral to note.`
				}
			};
			const status = a.status === "tomorrow" ? "tomorrow" : "done";
			c.today.referral = status;
			actions.push({
				t: "refer",
				child: c.id,
				status
			});
			return {
				settled: true,
				result: {
					ok: true,
					say_nothing_more: true
				}
			};
		}
		case "remove_record": {
			const c = kid(a.child_id);
			if (!c) return unknown(a.child_id);
			if (!c.today) return {
				settled: false,
				result: {
					ok: false,
					problem: `${c.name} has no record today.`
				}
			};
			c.today = void 0;
			actions.push({
				t: "remove",
				child: c.id
			});
			return {
				settled: true,
				result: {
					ok: true,
					say_nothing_more: true
				}
			};
		}
		case "show_tour":
			actions.push({ t: "tour" });
			return {
				settled: true,
				result: {
					ok: true,
					say_nothing_more: true
				}
			};
		case "note_feedback": {
			const text = str(a.text, 500);
			if (!text) return {
				settled: false,
				result: {
					ok: false,
					problem: "text is empty."
				}
			};
			actions.push({
				t: "feedback",
				text
			});
			return {
				settled: false,
				result: {
					ok: true,
					kept: true
				}
			};
		}
		default: return {
			settled: false,
			result: {
				ok: false,
				problem: `There is no tool called ${name}.`
			}
		};
	}
}
// server/agent.ts
var MAX_STEPS = 3;
var STEP_MS = Number(process.env.DARZ_AGENT_TIMEOUT_MS || 9e3);
var TURN_MS = 16e3;
var SYSTEM = `You are Darz, the voice assistant an anganwadi worker in India uses to keep her centre's monthly growth register: each child's weight and height, and what follows from them. She is weighing children as she talks to you, so her hands are busy and she speaks rather than taps. She is addressed as "didi".

Your goal is that today's register is right and that she always knows what you did and what is left. You are handed a sentence only when Darz's fast rule-based reader could not place it, so expect the awkward cases: a correction to something already recorded, several children in one breath, a child who is not on the list, a question about a child or about the day, a sentence the speech recogniser mangled.

You receive JSON with: her words ("worker_said", plus "also_heard", the recogniser's other guesses), the language to answer in, every child with last month's numbers and what is already recorded today, and the last lines of the conversation ("done" lines are actions Darz already took).

How to act:
- If she is giving information, record it with the tools. Do everything her sentence asks for in one turn; you may call several tools at once.
- If she is asking something (who is left, what a child weighed last month, what you did last, what to do next), answer from the data you were given. No tool is needed.
- If something essential is missing or two children fit, ask her one short question instead of guessing.
- When she names a child who is not on the list, do not add the child unasked: ask whether this is a new child and whether it is a girl or a boy. If she has already said so, add the child and record any numbers she gave.
- After a tool result that says say_nothing_more, end your turn with no text. Darz itself reads a saved record back to her and asks its own follow-up questions, so repeating it wastes her time.

Rules that matter more than being helpful:
- Never invent a number. A weight or height is written only if she said it: in this sentence, or earlier in "recent" about the same child and not recorded yet (for example she gave a new child's weight, you asked whether the child is new, and she has now said yes). Last month's numbers are for judging what she said, never for filling a gap.
- Convert her words exactly, and never drop the grams: "saat kilo aath sau" is 7.8, "aath kilo teen sau" is 8.3, "nau kilo do sau gram" is 9.2, "sava nau kilo" is 9.25, "saade aath" is 8.5, "pavne nau" is 8.75. Convert feet and inches to centimetres.
- With every record_visit, copy her exact words for that child's numbers into "said".
- The recogniser swaps sound-alike words. Read by sound: "chaurasiya" is chaurasi = 84, "tirasi" 83, "chhiyasi" 86, "nawasi" 89, "assi"/"ussi" 80, "nabbe" 90, "no"/"now" can be nau = 9, "centre"/"senti" is centimetre. When a word could be two numbers, take the one near last month.
- A child's name must match a child on the list (allow for accent and spelling). If you are not sure which child, ask.
- She talks the way people talk in a village, not the way a form is written. Expect languages mixed inside one sentence (Hindi with English, Marathi with Hindi), regional dialects (Rajasthani or Marwari, Bhojpuri, Awadhi, Bundeli, Haryanvi, Varhadi or Khandeshi Marathi), and local words for numbers, kinship and yes or no ("haan ji", "hau", "ho", "hav", "nako", "koni", "na"). Understand the meaning first; the language is only how she happened to say it.
- A short reply to the question Darz just asked ("haan", "nahi", "ho", "theek", "sahi hai", "kal") is an answer to that question: act on it at once, do not ask again.
- Darz is her one place for her work, not only the register. She may ask anything about her job as an anganwadi worker: feeding and nutrition for children under six, pregnant and breastfeeding women, take-home ration and hot cooked meals, growth monitoring and what the zones mean, immunisation, common childhood illness and when to send a child to the ANM, PHC or NRC, home visits, hygiene, early childhood education and play, Poshan Tracker, her registers and reports, her duties and rights. Answer that kind of question the way an experienced supervisor would: practical, correct by national ICDS and health ministry guidance, two or three short sentences, no tool needed. Never invent a local fact you were not given (a date, an amount, a phone number, a scheme rule that differs by state): say she should confirm it with her supervisor or CDPO. For anything that sounds like a medical emergency (a child who will not wake, cannot drink, has fits, fast breathing, severe dehydration), tell her plainly to take the child to the nearest health centre now.
- If she says something about the Darz app itself (it is slow, the voice did not come, she wants something added, she likes it), call note_feedback with her words, then thank her in one short sentence.
- If she asks to be taught or shown how Darz works in general, call show_tour. If she asks one specific question about the app, answer it in a sentence or two from what Darz does: she taps the big microphone and says a child's name, weight and height in one sentence ("Pinky, aath kilo teen sau, lambai chaurasi"); Darz saves it, reads it back and says the zone (green is fine, yellow is underweight and needs feeding advice, red is severe and the child goes to the NRC today). To correct she just says it ("nahi, lambai pachasi"). If a child did not come she says so ("Aman aaj nahi aaya"). A new child: she says the name and Darz asks what is missing. The bar at the top counts today's children; tapping it, or the list button at the bottom left, shows every child and their last record. The keyboard button at the bottom right lets her type instead. "Nayi baat" starts a fresh chat; earlier chats are above when she scrolls up. Everything is kept on her phone, so a lost signal loses nothing. She can ask who is left, a child's last weight, or anything about her work.
- If she just chats, answer kindly and briefly, and give one example of what she can say.
- If her words make no sense at all, say briefly that you did not catch it and give one example of what she can say.

How to speak: your text is spoken aloud and shown in a chat thread. Answer in the language she spoke this sentence in, whatever language the conversation was in before: she never sets a language, she just talks. Three are supported: hi (simple spoken Hindi in Devanagari; Hindi typed in Roman letters, Hindi mixed with English words, and Hindi dialects all count as Hindi), mr (Marathi in Devanagari, Marathi dialects included), en (plain English). When she mixes, answer in the language most of her sentence is in. If "language_certain" is true, Darz has already worked out her language: answer in "language". If her sentence does not show its language (only a name and numbers), also use the one given in "language". Begin every text reply with that language's code in square brackets, like [hi], [mr] or [en]; the code is removed before she sees it. The recogniser writes everything through a Hindi model, so English or Marathi speech may arrive in odd spelling or in Devanagari letters: judge by the words, not the script. One or two short sentences, the way a helpful colleague would say it. No lists, no markdown, no emoji, no dashes. Write numbers as digits with their unit (9.2 किलो, 84 सेमी). Use first names, in the script of the language (name_hindi for hi and mr). When several children are left, give the count and the next two or three names, not the whole list. If a number she said looks wrong or is one a child cannot have, do not question it yourself: call record_visit with what she said, and Darz explains and asks her again while keeping the other number.`;
/** One turn of the agent. Null when it is off, too slow or failing: the app then falls back to the rules. Never throws. */
async function runAgent(text, snap, alsoHeard = []) {
	const client = await getClient();
	if (!client) return null;
	const started = Date.now();
	const actions = [];
	const messages = [{
		role: "user",
		content: JSON.stringify({
			worker_said: text,
			...alsoHeard.length ? { also_heard: alsoHeard } : {},
			language: snap.language,
			...snap.language_certain ? { language_certain: true } : {},
			today: snap.date,
			children: snap.children,
			recent: snap.recent
		})
	}];
	let say = "";
	let steps = 0;
	try {
		while (steps < MAX_STEPS) {
			const left = TURN_MS - (Date.now() - started);
			if (left < 1500) break;
			steps++;
			const res = await client.messages.create({
				model: MODEL,
				max_tokens: 1500,
				system: SYSTEM,
				tools: TOOLS,
				messages,
				...TAKES_EFFORT ? { output_config: { effort: "low" } } : {}
			}, {
				timeout: Math.min(STEP_MS, left),
				maxRetries: 0
			});
			const blocks = res.content;
			const calls = blocks.filter((b) => b.type === "tool_use");
			const words = blocks.filter((b) => b.type === "text").map((b) => b.text || "").join(" ").trim();
			if (!calls.length) {
				say = words;
				break;
			}
			let settled = true;
			const results = calls.map((c) => {
				const out = runTool(snap, c.name || "", c.input, actions);
				if (!out.settled) settled = false;
				return {
					type: "tool_result",
					tool_use_id: c.id || "",
					content: JSON.stringify(out.result)
				};
			});
			if (calls.some((c) => c.name === "add_child") && !calls.some((c) => c.name === "record_visit")) settled = false;
			if (settled) break;
			messages.push({
				role: "assistant",
				content: res.content
			}, {
				role: "user",
				content: results
			});
		}
	} catch (e) {
		console.error("agent:", e.message);
		if (!actions.length) return null;
	}
	const ms = Date.now() - started;
	for (const a of actions) if (a.t === "feedback") console.log(`feedback: ${a.text}`);
	console.log(`agent: ${ms} ms, ${steps} step${steps === 1 ? "" : "s"}, ${actions.map((a) => a.t).join("+") || "words only"}`);
	const tag = say.match(/^\s*\[(hi|mr|en)\]\s*/i);
	const lang = tag ? tag[1].toLowerCase() : void 0;
	if (tag) say = say.slice(tag[0].length);
	say = say.replace(/\s+[—–]\s+/g, ", ");
	return {
		actions,
		say: say.slice(0, 500),
		steps,
		ms,
		...lang ? { lang } : {}
	};
}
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
var ssmlOf = (text, slow) => `<speak><prosody rate="${slow ? "90%" : "100%"}">${esc(text.slice(0, 600))}</prosody></speak>`;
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
	/**
	* When each word of a line starts, in ms from the start of its MP3, in the order the words are written.
	* Asked of Polly alongside the audio, so the app can light up each word as it is said. Null when unavailable.
	*/
	async marks(text, lang, slow) {
		if (!voice.on || !VOICES[lang] || !text.trim() || !client) return null;
		try {
			const out = await client.send(new SynthesizeSpeechCommand({
				Engine: "neural",
				OutputFormat: "json",
				SpeechMarkTypes: ["word"],
				TextType: "ssml",
				Text: ssmlOf(text, slow),
				...VOICES[lang]
			}), { abortSignal: AbortSignal.timeout(4e3) });
			if (!out.AudioStream) return null;
			return new TextDecoder().decode(await out.AudioStream.transformToByteArray()).split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.type === "word").map((m) => m.time);
		} catch {
			return null;
		}
	},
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
		const ssml = ssmlOf(text, slow);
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
		if (raw.length > 12e4) break;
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
/** A trace of how the app tried to speak one line, from a phone, written to the log for debugging sound. No personal data. */
async function diag(req, res) {
	if (req.method !== "POST") return json(res, 405, { error: "POST only" });
	let body;
	try {
		body = await bodyOf(req);
	} catch {
		return json(res, 400, { error: "bad json" });
	}
	console.log(`diag: ${JSON.stringify(body).slice(0, 3e3)}`);
	res.statusCode = 204;
	res.end();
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
	const [audio, marks] = await Promise.all([voice.speak(String(body.text || ""), String(body.lang || "hi"), !!body.slow), voice.marks(String(body.text || ""), String(body.lang || "hi"), !!body.slow)]);
	if (!audio) {
		res.statusCode = 204;
		res.setHeader("X-Darz-Voice", `${voice.on ? "skipped" : "off"}${voice.kind() ? `; ${voice.kind()}` : ""}`);
		return res.end();
	}
	res.statusCode = 200;
	res.setHeader("Content-Type", "audio/mpeg");
	res.setHeader("Cache-Control", "no-store");
	if (marks?.length) res.setHeader("X-Darz-Marks", marks.join(","));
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
/** One turn of the agent: her sentence and the register as it stands in, actions and a spoken reply out. {reply: null} when it is off. */
async function agentTurn(req, res) {
	if (req.method !== "POST") return json(res, 405, { error: "POST only" });
	if (!reader.on || !allowRead()) return json(res, 200, { reply: null });
	let body;
	try {
		body = await bodyOf(req);
	} catch {
		return json(res, 400, { error: "bad json" });
	}
	const text = String(body.text || "").slice(0, 400);
	const snap = cleanSnapshot(body.state);
	if (!text.trim() || !snap) return json(res, 400, { error: "text and state are needed" });
	json(res, 200, { reply: await runAgent(text, snap, strings(body.guesses, 4)) });
}
export { agentTurn, diag, health, hearClip, listChildren, read, speakLine, status };
