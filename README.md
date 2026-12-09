# PakkaBol

**Google Translate tells you what he said. PakkaBol tells you what you both actually agreed — and refuses to unlock the job card until you do.**

A voice-first, two-party spoken-agreement mismatch blocker for home repair across languages (English · Telugu · Kannada · Hindi). Zero API keys. Zero sign-up. One shared phone at the doorstep.

![PakkaBol home screen](docs/screenshots/hero.jpeg)

![Verified PakkaBol job card](docs/screenshots/verified-card.jpeg)

---

## The problem it kills

In Indian home repair, nobody signs anything. The customer and the technician agree verbally, often in different languages, and the argument starts mid-job:

- *"₹1,500 all inclusive"* (customer) vs *"₹1,500 labour only, gas ₹800 extra"* (technician)
- *"Don't cut the granite"* vs *"Granite may need cutting"*
- *"Ask me before any extra work"* vs *"If needed, I'll replace the wiring too"*

Same number. Opposite meaning. PakkaBol extracts both people's commitments, compares five critical terms with evidence quotes, speaks a neutral clarification in both languages, and keeps the **Verified Job Card locked** until every term genuinely agrees *and* both parties confirm the exact words.

## 60-second judge path

1. Open the app → tap **▶ Run 90-second Guided Demo** (or load `?demo=1`). It plays the ₹1,500 trap, resolves all four mismatches, confirms by both parties, and unlocks the Verified Job Card.
2. Pick any other card in the **Scenario Gallery** (AC service, ceiling fan, vague job, self-correction…), then edit a word and watch the gate re-lock.
3. Use **Projector** mode for the room, or press `Alt+1 / Alt+2 / Alt+3` and speak hands-free. Works with **Wispr Flow** dictation into any box.

## What Round 3 added

| Area | Upgrade |
| --- | --- |
| Guided demo | One-tap narrated 90-second run to VERIFIED (`?demo=1` autostarts) |
| Scenario gallery | 6 labelled traps across plumbing, gas refill, AC, electrical, vague and self-correction jobs |
| Trades | AC, fans, electrical, appliances, pumps, carpentry, painting, purifiers… plus a generic repair-object parser ("fix the terrace swing chain", "motor kharab hai", "washing machine is not working") |
| Hindi | Full Devanagari support: numerals (पंद्रह सौ = ₹1,500), parts/labour/approval lexicon, TTS number words |
| Resolution | Structured **Resolution Builder** (amount + basis + cap + parts toggles) that always produces gate-valid wording, with a live "gate-ready" preview — free dictation still available |
| Voice consent | Final confirmation can be **spoken** ("yes / haan / అవును / ಹೌದು / हाँ") in each party's pinned language; unclear answers are rejected, never guessed |
| Real audio | Genuine bundled clips (Kannada technician, Telugu customer, 15 localized intervention lines in TE/KN/HI) — the old 417-byte placeholder MP3 is gone |
| Sharing | WhatsApp share, native share sheet, copy, `.txt` download, print — only after VERIFIED |
| History | Verified cards saved on-device and re-runnable |
| Bug fixes | Stuck-intervention trap (invalid resolutions resurface), live-mic transcript duplication, danda (।) clause splitting, "explicit basis never downgraded by a parts-addon estimate", "not working" fault complaints |

## How it works

1. **Customer speaks** (pinned `en-IN / te-IN / kn-IN / hi-IN`): request, exclusions, price cap, extra-work rule.
2. **Technician speaks independently**: live mic, Wispr Flow dictation, a bundled clip, or typed text.
3. **Deterministic extraction & comparison**: language-neutral commitments with source quotes; each of the 5 terms is `AGREED`, `CONFLICT`, `UNCONFIRMED` or `AMBIGUOUS`. Matching numbers with different coverage = CONFLICT. Vague language can never become AGREED.
4. **Bilingual neutral intervention**: the highest-priority clash is asked aloud in English + both parties' languages (browser TTS, bundled clips offline, or on-screen fallback).
5. **Resolution + forced-choice consent**: terms are settled one by one; both parties then confirm the exact boundary (voice or tap), hash-bound and sequential.
6. **Deterministic Receipt Gate**: `VERIFIED` only when all critical terms agree and both confirmations match the current session hash. No button, LLM or UI state can override it. Editing any word instantly re-locks.

```mermaid
flowchart LR
  A[Customer speaks<br/>pinned language] --> C[Extractor<br/>quotes + confidence]
  B[Technician speaks<br/>pinned language] --> C
  C --> D[Comparator<br/>5 terms · 4 states]
  D -->|mismatch| E[Bilingual intervention<br/>speak · listen · resolve]
  E --> F[Resolution builder<br/>gate-valid wording]
  F --> G{Both confirm<br/>exact words?}
  D -->|all agreed| G
  G -->|no / stale| D
  G -->|yes| H[Receipt Gate<br/>VERIFIED job card]
  H --> I[WhatsApp · Share · Print]
```

## Run it

```bash
docker compose up --build     # http://localhost:3000 — no .env, no keys
```

```bash
npm install
npm run dev                   # http://localhost:3000
npm test                      # 171 tests: semantic, Indic, voice, adversarial, UI, workflow
npm run build                 # typecheck + production build
```

Recommended browser: **Google Chrome / Edge** for live `te-IN` / `kn-IN` recognition. Safari supports `en-IN`/`hi-IN` only; Firefox has no Web Speech recognition (typed/clip/demo paths still work everywhere).

## Honest limitations (by design)

- Browser Web Speech streams mic audio to the browser vendor's speech service — disclosed in-app; typed/clip paths never leave the device.
- Kannada doorstep phrases are marked `PENDING_NATIVE_REVIEW` in code until a native reviewer signs off.
- Confirmation is sequential on one shared device — a spoken-clarity record, **not** a legal contract and not identity proof.
- Bundled clips are clearly labelled synthesised system voices.

## Architecture

- `src/engine/` — pure deterministic core: `schema`, `extractor` (EN/Hinglish/TE/KN/HI + generic trades), `indicParser` (compositional numerals), `revisionPass` (spoken self-correction), `comparator`, `claimNormalizer`, `consentBinder`, `receiptGate` (fail-closed), `resolutionBuilder`, `intervention`, `demoScenarios` (gallery)
- `src/voice/` — pluggable speech input/output adapters, bilingual interventions & job card, session recovery, stage backups, real bundled clips in `public/audio/`
- `src/components/` — `ScenarioGallery`, `JobHistory`, `VoiceDiagnostics` (capability preflight)
- `src/App.tsx` — voice-first doorstep UI, guided demo, projector view, sharing

## Tests

171 passing (156 pre-Round-3 suites preserved + 15 Round-3 upgrade tests covering Hindi, new trades, gallery fixtures, builder round-trips, intervention resurfacing, scripted voice consent and real clip files). CI runs `npm test && npm run build` on every push.
