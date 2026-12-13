<p align="center">
  <img src="public/og.jpg" alt="Darz: say it once, it's recorded. A phone screen reading back a child's weight and height in Hindi." width="100%">
</p>

# Darz (दर्ज)

**Say it once. It's recorded.** A voice-first growth record for India's anganwadi workers.

An anganwadi worker weighs a child, says the visit once in her own Hindi, hears it read back, and says "haan".
The growth record is filled in, and Darz tells her out loud which zone the child is in and what to do next.
No typing, no English, hands free.

**[Open the live app →](https://darz.qwee.ai)** &nbsp;·&nbsp; [Run it](#run-it) &nbsp;·&nbsp; [Try it in two minutes](#try-it-in-two-minutes) &nbsp;·&nbsp; [How it works](#how-it-works)

[![docker compose up, checked on every push](https://github.com/heynaavi/Darz/actions/workflows/docker-check.yml/badge.svg)](https://github.com/heynaavi/Darz/actions/workflows/docker-check.yml)

Built for *India Runs on Voice* (Scaler × Wispr Flow, 2026). Theme: Healthcare access.

## Why

Every month an anganwadi worker weighs and measures each child aged six months to three years,
then types the numbers into a phone app, one field at a time. India has about 14 lakh anganwadi
centres (13,99,890 working in December 2024, the Poshan Tracker figure given to the Rajya Sabha in March 2025).
The typing is slow. Speaking is what she already does.

We put this build in the hands of an anganwadi worker in Rajasthan on 30 November 2026.

## What it does

<p align="center">
  <img src="docs/screens.jpg" alt="Three phone screens: the list of children with a speak button, the read-back of weight and height, and the saved result with a red zone and a referral step." width="100%">
</p>

## Run it

```bash
docker compose up
```

Then open **http://localhost:3000** in **Chrome or Edge**.

| | |
|---|---|
| **One command** | `docker compose up` builds and starts everything |
| **Port** | `3000:3000`, and it serves the app itself |
| **Keys** | None. No `.env` file is needed. Twilio settings in `.env.example` only turn on the phone line |
| **Server** | The app runs in the browser. A small phone server (port 8080) answers calls and shares phone records with the app |
| **Checked** | A [GitHub Action](.github/workflows/docker-check.yml) runs the same command on a clean Linux machine on every push |

Without Docker: `npm install`, then `npm run dev` (Node 22 or newer).

## Try it in two minutes

On a laptop the app sits in a phone-sized frame with an English **evaluator panel** beside it.
The panel runs the whole flow with no microphone and no Hindi.

1. Click sample **1**. Darz hears a full visit with a mid-sentence correction and reads it back.
2. Click **haan**. The record is saved and the child shows in the red zone, with a referral step.
3. Click sample **3**. Two children are called Pinky, so Darz asks which one. Click **do saal wali**.
   It then refuses a weight of 3.8 kg, because the child weighed 8.9 kg last month.
4. Click **aath kilo teen sau**, then **lambai chaurasi point paanch**, then **haan**.
5. Click **bas** for the day's summary, then **देखें** to see the filled form.

**To use your voice:** tap the big button and speak Hindi, for example
*"Ravi, baarah kilo aath sau, lambai tiranave"*. Chrome asks for the microphone once.
After that first tap the rest is hands-free: Darz reads back, then listens for "haan" or "nahi".

On a phone the panel is hidden and the app fills the screen. Add `?demo` to the address to show the panel.

<details>
<summary><b>If listening stops straight away</b></summary>

<br>

The evaluator panel says why, in English, under "This browser". The usual causes:

- **A Chromium browser that is not Chrome or Edge** (Brave, Arc, Opera, Vivaldi). They have no speech
  service, so the browser reports `network`. Use Google Chrome or Microsoft Edge.
- **Microphone blocked** for the site, or for the browser in the operating system's privacy settings.
- **VPN, firewall or ad blocker** stopping the browser's speech service.

In every case the app says so and offers a text box, and the panel's samples still run the whole flow.

</details>

## Round 3: Darz on any phone

She doesn't need a smartphone. She calls a number, says the visit in Hindi, hears it read back, says "haan", and hears the zone.
The record appears in the app within seconds, with a live card on the home screen while the call runs.

The call runs on the same repair loop as the app ([`src/lib/flow.ts`](src/lib/flow.ts), [`src/lib/call.ts`](src/lib/call.ts)).
Twilio's ConversationRelay turns her speech into text and our replies into speech (Hindi: Deepgram in, ElevenLabs out).

| On the phone | What Darz does |
|---|---|
| Silence | Asks once more, then offers the keypad |
| Keypad | A digit picks the child by number (0 reads the list). For a number: digits, `*` for the point, `#` to finish (8 * 3 # = 8.3) |
| "dobara bolo" | Says the last line again |
| "ruko", "ek minute" | Waits while she weighs the child, until she says "haan" |
| "nahi" over the read-back | Asks which is wrong, then takes only that number |
| Hangs up mid-visit | Saves nothing, and the next call mentions it |
| Same child twice in a day | The read-back says it will replace today's record |
| Unknown number | Refused politely, when `DARZ_WORKERS` is set |
| Weight not gained since last month | Said out loud, even in the green zone |

**Try it without a phone or any keys:** `docker compose up`, open the app, and use **Phone line → Play a whole call** in the evaluator panel.
It talks to the same server over the same messages Twilio sends. From a terminal: `npm run test-call`.

**Turn on the real line:** copy `.env.example` to `.env`, set `PUBLIC_URL` (a public https address for port 8080, e.g. a
Cloudflare Tunnel) and `TWILIO_AUTH_TOKEN`, then point your Twilio number's Voice webhook at `PUBLIC_URL/voice`.

## When it mishears

Voice goes wrong. Most of the work here is in what happens next.

| What goes wrong | What Darz does |
|---|---|
| Two children share a name | Asks by age ("do saal wali?"), never by spelling |
| A number that cannot be right | Shows last month's value and asks for only that number again. If she says the same number twice, it accepts it: she knows the child, Darz does not |
| Two numbers that sound alike (पैंतीस / पैंतालीस) | Asks the recogniser for its other guesses and keeps the one that fits this child's last weight and height |
| A number is missing | Asks for only that one |
| No microphone, permission or internet | Says so plainly and offers a text box |
| Still unsure after two tries | Saves nothing. Darz never guesses a number |

A correction she speaks is always taken exactly as heard.

## How it works

Everything runs in the browser. There is no server and there are no third-party keys.

```mermaid
flowchart LR
  A["She speaks"] --> B["Hindi parser"]
  B --> C["Match the child"]
  C --> D["Check against last month"]
  D --> E["Read back"]
  E -->|haan| F["Save and speak the WHO zone"]
  E -->|nahi| G["Fix only that number"]
  D -->|cannot be right| G
  G --> E
```

| Part | How | Where |
|---|---|---|
| Speech in | Browser speech recognition (`hi-IN`) | [`src/lib/speech.ts`](src/lib/speech.ts) |
| Speech out | The device's own Hindi voice | [`src/lib/speech.ts`](src/lib/speech.ts) |
| Understanding | Rule-based parser for Hindi number words, units, corrections and yes/no, in Devanagari and Roman | [`src/lib/parse.ts`](src/lib/parse.ts), `text.ts`, `numbers.ts` |
| Which child | Fuzzy match against the worker's own short list, never an open dictionary | [`src/lib/match.ts`](src/lib/match.ts) |
| Close-sounding numbers | Picks between the recogniser's guesses using the child's last visit | [`src/lib/choose.ts`](src/lib/choose.ts) |
| Growth zone | WHO 2006 weight-for-length and weight-for-height tables, bundled | [`src/lib/growth.ts`](src/lib/growth.ts), `src/data/who.ts` |
| Repair loop | One function decides the next screen from what is known | `nextView` in [`src/App.tsx`](src/App.tsx) |
| Storage | On the device (`localStorage`) | [`src/lib/store.ts`](src/lib/store.ts) |
| App on the phone | Installable: home-screen icon, no browser bar, opens offline, screen stays awake | `public/manifest.webmanifest`, `public/sw.js` |

**The parser is deliberately not an LLM.** The same sentence always gives the same record, it can be
tested, it works with no key, and it cannot invent a number.

**A second reader, only when the rules cannot use a sentence (optional).** With a Bedrock or Claude key
in `.env`, a sentence the rules cannot use (another language, a nickname, a roundabout yes) is shown to
Claude. Claude only says what it thinks was meant; that goes back through the same rules as a plain
sentence, so it is matched against her list, checked against last month and read back like any other.
It never writes a record. With no key it is off and Darz runs on its rules alone.
[`src/lib/reader.ts`](src/lib/reader.ts), [`server/claude.ts`](server/claude.ts). Run live on the
finale morning against Claude Sonnet 4.6 on Bedrock, about 1.5 seconds a reading: Tamil, Telugu, Gujarati and
Bengali sentences were read and saved after the read-back. The smaller Haiku 4.5 misread a number (86 as 66), which is why
where the rules and Claude both found a number the one nearer last month is taken, and why the last-month
check and the read-back still follow.

**Stack:** Vite, React, TypeScript, GSAP. About 2,600 lines of our own code in `src/`.

## What is real and what is not

| | |
|---|---|
| **Real** | Listening, understanding, read-back, corrections, checks against last month, WHO zones, saving on the device |
| **Sample data** | The worker and the twelve children are made up. Each child's weight and height was checked against the WHO standards for age and sex, all are between six months and three years, and the group is shaped like NFHS-5: 4 of 12 short for their age, 2 of 12 thin for their height |
| **A replica** | The form screen imitates a government growth-monitoring form. Writing into the real Poshan Tracker app is the product plan, not this prototype |
| **Needs internet** | Chrome's speech recognition. The app opens and records save offline; listening does not yet |
| **Weakest part** | The browser's free recogniser. It is replaceable: all listening goes through one function in `src/lib/speech.ts`. The planned upgrade is the Wispr Flow voice API (Hindi, with the child list passed as dictionary context), which needs approved access and a key, so it is not in this keyless build |
| **Language** | Darz speaks and listens in Hindi (default), Marathi or English: Profile → language, or say "Marathi mein bolo". The rules read Hindi, Marathi and English number words whichever is chosen. The Marathi lines have not been checked by a native speaker, and the screen text follows the chosen language (Hindi screens are unchanged). |
| **Browsers** | Speech recognition works in Chrome and Edge. Elsewhere the app falls back to typing |

## Tests

```bash
npm test
```

70 tests cover the parser, name matching, WHO zones, read-back, the sample children, choosing
between the recogniser's guesses, whole phone calls (keypad, silence, corrections, hang-ups),
off-script phrases, calls in Marathi and English, and what is done with the second reader's answer,
including the three must-pass sentences from our Round 1 prompt.

<details>
<summary><b>Project layout</b></summary>

```
src/
  App.tsx            flow and repair loop
  screens/           Home, Listen, Confirm, Result, Repair, Summary, Profile
  lib/               speech, parse, match, choose, growth, store
  data/              sample roster, WHO tables
  ui/                shared pieces and the evaluator panel
public/              icons, manifest, service worker, share image
Dockerfile           build with Node, serve with nginx on port 3000
docker-compose.yml   one service, 3000:3000
```

</details>

## Sources

- WHO Child Growth Standards (2006), LMS values from the WHO `anthro` package
  (`data-raw/growthstandards/wflanthro.txt`, `wfhanthro.txt`).
- NFHS-5 (2019–21) for the shape of the sample group.
- Font: Anek Devanagari (SIL Open Font License), bundled through Fontsource.
