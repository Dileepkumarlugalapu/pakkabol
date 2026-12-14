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

**Same pattern, bigger stakes — village money lending.** A borrower takes ₹50,000 verbally from a village money lender: the amount is agreed, but interest per month, tenure and repayment are spoken once — often across dialects, almost never written. The borrower (frequently illiterate) cannot re-read the terms; when repayment is demanded, the lender's memory of amount and interest wins and cheating becomes undetectable. Home repair is PakkaBol's first vertical; verbal lending is the first adjacent vertical — it needs loan terms (principal / interest / tenure) added to the schema, so it is roadmap, honestly not claimed as built.

## Built for users who cannot read

Most doorstep users can't use a text app — so PakkaBol must not require reading. **No-Read Mode** (hero toggle) makes the whole flow hearable:

- **Listen + read together (best clarity):** every term always has a **🔊 Listen** button — the literate helper reads the evidence on screen while the other person taps and hears the *same* positions (amounts spoken in native words), state and question in their own language. No-Read Mode additionally auto-speaks results/questions/gate changes and hides text clutter, but tap-to-speak is never removed from normal read mode.
- **Colour + shape, not paragraphs:** huge ✅ / ⛔ / ⚠️ gate visual, oversized state badges and buttons; explanations, quotes and fine print are hidden.
- **Speak, don't type:** mic or Wispr Flow dictation for statements and resolutions; final confirmation is spoken yes/no in the pinned language (`consentBinder` rejects anything unclear).
- **One literate helper, 30 seconds:** a family member or shopkeeper only sets the two languages. After that, the illiterate user only listens, speaks, and taps giant buttons.
- **Offline-safe:** bundled TE/KN/HI intervention clips play the questions even with zero Wi-Fi or no TTS voice installed; on-screen text remains as fallback for the helper.

Localized no-read lines live in `src/voice/noReadPrompts.ts` (en-IN · hi-IN · te-IN · kn-IN; Kannada marked `PENDING_NATIVE_REVIEW`).

## 60-second judge path

1. Open the app → tap **▶ Run Guided Demo** (or load `?demo=1`). It plays the ₹1,500 trap, resolves all four mismatches, confirms by both parties (simulated in guided mode, labelled as such), and unlocks the Verified Job Card.
2. Pick any other card in the **Scenario Gallery** (AC service, ceiling fan, vague job, self-correction…), then edit a word and watch the gate re-lock.
3. Use **Projector** mode for the room, or press `Alt+1 / Alt+2 / Alt+3` and speak hands-free. Works with **Wispr Flow** dictation into any box.

## What Round 3 added

| Area | Upgrade |
| --- | --- |
| Guided demo | One-tap narrated run to VERIFIED (`?demo=1` autostarts); demo-origin cards are watermarked "Scripted demo" |
| Scenario gallery | 6 labelled traps across plumbing, gas refill, AC, electrical, vague and self-correction jobs |
| Trades | AC, fans, electrical, appliances, pumps, carpentry, painting, purifiers… plus a generic repair-object parser ("fix the terrace swing chain", "motor kharab hai", "washing machine is not working") |
| Hindi | Full Devanagari support: numerals (पंद्रह सौ = ₹1,500), parts/labour/approval lexicon, TTS number words |
| Resolution | Structured **Resolution Builder** (amount + basis + cap + parts toggles) that always produces gate-valid wording, with a live "gate-ready" preview — free dictation still available |
| Voice consent | Final confirmation can be **spoken** ("yes / haan / అవును / ಹೌದು / हाँ") in each party's pinned language; unclear answers are rejected, never guessed |
| Real audio | Genuine bundled clips (Kannada technician, Telugu customer, 15 localized intervention lines in TE/KN/HI) — the old 417-byte placeholder MP3 is gone |
| No-Read Mode | Illiterate-first: auto-spoken results/questions/gate in both languages, per-term Listen, big ✅⛔⚠️ signals, voice-only confirmation path |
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
npm test                      # 225 tests: semantic, Indic, voice, adversarial, UI, workflow
npm run build                 # typecheck + production build
```

Recommended browser: **Google Chrome / Edge** for live `te-IN` / `kn-IN` recognition. Safari supports `en-IN`/`hi-IN` only; Firefox has no Web Speech recognition (typed/clip/demo paths still work everywhere).

## Honest limitations (by design)

- Browser Web Speech streams mic audio to the browser vendor's speech service — disclosed in-app; typed/clip paths never leave the device.
- Kannada doorstep phrases are marked `PENDING_NATIVE_REVIEW` in code until a native reviewer signs off.
- Confirmation is sequential on one shared device — a spoken-clarity record, **not** a legal contract and not identity proof.
- Bundled clips are clearly labelled synthesised system voices.
- Ambient proof recording shows a persistent REC indicator and stays on-device; that visibility is **not** a substitute for applicable recording-consent requirements — consent/legal design per domain remains an open, reviewed decision (see blueprint §8/§13). Sealed sessions distinguish `complete` (stopped normally, all segment audio present), `interrupted` (error/timeout/reload — recovered segments only), and `partial` (normal stop with missing segment audio); sealing captured segments never claims the conversation was complete. Manifests are ECDSA-signed with a non-extractable device key whose fingerprint is anchored outside the manifest — forged manifests fail closed even if audio and hashes are replaced together; a hash proves byte-consistency, not speaker identity or legal admissibility.

### What we don't have yet — and what support unlocks

| Gap today | Mitigation already in the product | With Wispr/Scaler/pilot support | How it evolves |
| --- | --- | --- | --- |
| No field user evidence yet (no interviewed households/technicians) | Dispute patterns modelled from real billing-argument shapes; pilot measurement plan in the deck | Pilot access via hardware shops/RWAs + mentor intros; consented field recordings | Measure dispute frequency, trust, repeat use; tune phrases from real speech |
| Live speech accuracy in noisy homes unmeasured | Editable transcripts, evidence quotes, gate rejects unclear wording, clip/Flow fallbacks | Device fleet + noisy-home benchmarks across STT options | Pick/earn the best STT per language; stronger readback prompts |
| Single-button hands-free turn-taking not built | Two big mic buttons + No-Read auto-speak + voice consent (no tapping while speaking beyond turn switches) | Speaker-embedding evaluation + on-device compute budget | Silence-based turn-taking → voiceprint suggestion → spoken readback correction (designed, honestly not promised perfect) |
| Kannada not native-reviewed | Every KN line marked `PENDING_NATIVE_REVIEW`; EN/HI/TE tested | Native speakers from campus/pilot shops | Sign-off pass, then expand KN lexicon |
| No legal validation (by design) | Clarity record, explicitly not a contract/identity proof | Legal review *only if* claims ever change | Stay scoped; partners review before any binding claim |
| No hosted backend | Local-first Docker, zero keys, works offline with clips | Hosting/distribution credits if pilots demand scale | Offline-first sync only after pilot proof |

## Architecture

- `src/engine/` — pure deterministic core: `schema`, `extractor` (EN/Hinglish/TE/KN/HI + generic trades), `indicParser` (compositional numerals), `revisionPass` (spoken self-correction), `comparator`, `claimNormalizer`, `consentBinder`, `receiptGate` (fail-closed), `resolutionBuilder`, `intervention`, `demoScenarios` (gallery)
- `src/voice/` — pluggable speech input/output adapters, bilingual interventions & job card, session recovery, stage backups, real bundled clips in `public/audio/`
- `src/components/` — `ScenarioGallery`, `JobHistory`, `VoiceDiagnostics` (capability preflight)
- `src/App.tsx` — voice-first doorstep UI, guided demo, projector view, sharing

## Tests

225 passing (156 pre-Round-3 suites preserved + Round-3, No-Read/Ambient UI, audit-regression and ambient-turn suites added since). CI runs `npm test && npm run build` on every push (Node 22).
