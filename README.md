# Darz (दर्ज)

**Say it once. It's recorded.** A voice-first growth record for India's anganwadi workers.

An anganwadi worker weighs a child, says the visit once in her own words, hears it read back,
says "haan", and the growth-monitoring record is filled in. Darz then tells her, out loud,
which zone the child is in and what to do next. No typing, no English, hands free.

Built for *India Runs on Voice* (Scaler × Wispr Flow, 2026). Theme: Healthcare access.

## Run it

```bash
docker compose up
```

Open **http://localhost:3000** in **Chrome or Edge**. No `.env` file and no API keys are needed.

Without Docker: `npm install`, then `npm run dev` (Node 22 or newer).

## Try it in two minutes

On a laptop the app sits in a phone-sized frame, with an English **evaluator panel** beside it.
The panel lets you run the whole flow without a microphone and without speaking Hindi.

1. Click sample **1**. Darz hears a full visit with a mid-sentence correction and reads it back.
2. Click **haan**. The record is saved and the child shows in the red zone, with a referral step.
3. Click sample **3**. Two children are called Pinky, so Darz asks which one. Click **do saal wali**.
   It then refuses a weight of 3.8 kg, because the child weighed 8.9 kg last month.
4. Click **aath kilo teen sau**, then **lambai chaurasi point paanch**, then **haan**.
5. Click **bas** for the day's summary, then **देखें** to see the filled form.

To use your voice: tap the big button and speak Hindi, for example
*"Ravi, baarah kilo aath sau, lambai tiranave"*. Chrome will ask for the microphone once.
After that first tap the rest is hands-free: Darz reads back, then listens for "haan" or "nahi".

On a phone, the panel is hidden and the app fills the screen. Add `?demo` to the address to show the panel.

## The core flow

| Step | What she does | What Darz does |
|---|---|---|
| 1 | Taps once and says the visit in one go | Shows name, weight and height ticking off as they are heard |
| 2 | Listens | Reads the numbers back, lighting up each one as it is spoken |
| 3 | Says "haan", or "nahi" plus the right number | Saves, or fixes only that number and reads back again |
| 4 | Hears the result | Shows and speaks the zone (red, yellow, green) and the next step |
| 5 | Says "agla" or "bas" | Starts the next child, or shows the day's summary and the filled form |

When it mishears:

- **Two children with the same name:** it asks by age ("do saal wali?"), never by spelling.
- **A number that cannot be right:** it shows last month's value and asks for only that number again.
  If she says the same number twice, it accepts it: she knows the child, Darz does not.
- **A missing number:** it asks for only that one.
- **No microphone, no permission, or no internet:** it says so plainly and offers a text box.
- **Still unsure after two tries:** nothing is saved. Darz never guesses a number.

## How it works

Everything runs in the browser. There is no server and there are no third-party keys.

| Part | How | Where |
|---|---|---|
| Speech in | Browser speech recognition (`hi-IN`) | `src/lib/speech.ts` |
| Speech out | The device's own Hindi voice | `src/lib/speech.ts` |
| Understanding | Rule-based parser for Hindi number words, units, corrections and yes/no, in Devanagari and Roman | `src/lib/parse.ts`, `text.ts`, `numbers.ts` |
| Which child | Fuzzy match against the worker's own short list, never an open dictionary | `src/lib/match.ts` |
| Growth zone | WHO 2006 weight-for-length / weight-for-height tables, bundled | `src/lib/growth.ts`, `src/data/who.ts` |
| Repair loop | One function decides the next screen from what is known | `nextView` in `src/App.tsx` |
| Storage | On the device (`localStorage`) | `src/lib/store.ts` |
| Motion | GSAP | `src/ui/bits.tsx`, screens |

The parser is deliberately not an LLM: the same sentence always gives the same record, it can be
tested, it works with no key, and it cannot invent a number.

### Tests

```bash
npm test
```

16 tests cover the parser, name matching, WHO zones and read-back, including the three
must-pass sentences from our Round 1 prototype prompt.

## What is real and what is not

- **Real:** listening, understanding, read-back, corrections, checks against last month, WHO zones, saving on the device.
- **Sample data:** the worker and the twelve children are made up. Their "last month" values are seeded.
- **A replica:** the form screen imitates a government growth-monitoring form. Writing into the real
  Poshan Tracker app is the product plan, not this prototype.
- **Needs internet:** Chrome's speech recognition. Records save offline; listening does not yet.
- **Hindi only for now:** Bhojpuri and Marathi number forms are partly understood, but not tuned.
- **Browser support:** speech recognition works in Chrome and Edge. Elsewhere the app falls back to typing.

## Sources

- WHO Child Growth Standards (2006), LMS values from the WHO `anthro` package
  (`data-raw/growthstandards/wflanthro.txt`, `wfhanthro.txt`).
- Font: Anek Devanagari (SIL Open Font License), bundled through Fontsource.

## Project layout

```
src/
  App.tsx            flow and repair loop
  screens/           Home, Listen, Confirm, Result, Repair, Summary, Profile
  lib/               speech, parse, match, growth, store
  data/              sample roster, WHO tables
  ui/                shared pieces and the evaluator panel
```
