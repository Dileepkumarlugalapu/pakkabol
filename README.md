# PakkaBol

**A two-party spoken agreement mismatch blocker across languages for home repair.**  
*Google Translate tells you what he said. PakkaBol tells you what you both actually agreed to—and refuses to sign off until you do.*

---

## What Problem Does PakkaBol Solve?

In local home repair (plumbing, electrical, appliance service), customers and technicians rarely write contracts—they agree verbally, often across different languages (e.g. a Telugu-speaking customer and a Kannada-speaking technician in Bengaluru). Misunderstandings happen around **price coverage** (*"₹1,500 all inclusive"* vs *"₹1,500 labour only, ₹800 gas extra"*), **damage boundaries** (*"don't cut the granite"* vs *"granite may need cutting"*), and **extra work** (*"ask me first"* vs *"replace if needed"*).

## How PakkaBol Works

1. **Customer Speaks (Pinned Language, e.g. `te-IN` / `en-IN` / `hi-IN`):** Captures spoken repair request, exclusions, price cap, and extra-work rule.
2. **Technician Speaks / Plays Clip (Pinned Language, e.g. `kn-IN` / `en-IN`):** Captures the technician's independent proposal via live mic, recorded/synthesised clip (`RecordedAudioAdapter`), or editable transcript.
3. **Structured Commitment Extraction & Comparison:** Extracts language-neutral commitments with traceable source quotes and classifies each term as `AGREED`, `CONFLICT`, `UNCONFIRMED`, or `AMBIGUOUS`.
4. **Bilingual Neutral Intervention:** Highlights the highest-priority mismatch in English plus both parties' languages, with per-language TTS readback and a visible on-screen fallback when TTS voices are unavailable.
5. **Deterministic Receipt Gate & Forced-Choice Consent:** The **Agreement Review** stays **LOCKED** (`BLOCKED` / `INCOMPLETE` / `NEEDS CLARIFICATION`) until all critical terms are resolved and explicitly confirmed by both parties through `consentBinder.ts`, unlocking a WhatsApp-ready **Verified Job Card** (`< 1,000` chars, digits + native-script words).

---

## Quick Start (Docker Compose — Zero API Keys Required)

```bash
git clone <repository-url>
cd pakkabol
docker compose up --build
```

Open **http://localhost:3000** in **Google Chrome** (recommended for `te-IN` / `kn-IN`).

- **No `.env` file required.**
- **No OpenAI, Google, or external API keys required.**

### Local Development & Tests (Without Docker)

```bash
npm install
npm test        # Runs Vitest unit, adversarial, Indic, voice & cross-language suites
npm run build   # TypeScript check + Vite production build
npm run dev     # Starts dev server on http://localhost:3000
```

---

## Voice Technology, Stage Backups & Known Limitations

- **Browser Support Matrix:**
  - **Google Chrome (Recommended):** Supports `Web Speech API` (`webkitSpeechRecognition`) for `en-IN`, `te-IN`, `kn-IN`, and `hi-IN`. Use **Voice Diagnostics** to inspect raw utterance confidence (`readback_only` is enabled by default so low-confidence Indic recognitions still pass to forced-choice readback rather than blocking).
  - **Safari (macOS):** Supports `en-IN` and `hi-IN`, but macOS Dictation/Siri denies `te-IN` and `kn-IN` (`service-not-allowed`).
  - **Firefox / Brave:** Firefox lacks Web Speech recognition; Brave may block Google's speech endpoint.
- **3-Layer Zero-Wi-Fi Stage Backup:**
  1. Live Telugu customer mic (`te-IN`)
  2. Recorded / synthesised Kannada technician clip (`public/audio/technician_kn.mp3` via `RecordedAudioAdapter`, falling back to `"Deterministic sample"` if missing or `< 1 KB`)
  3. One-tap **Stage Backup** presets (`₹1,500` conflict, `₹1,600` liveness conflict, `₹2,300` resolution)
- **Privacy & Browser Storage:** Browser Web Speech API streams mic audio to your browser vendor's speech service. Active transcripts, resolutions, and consent state are stored in `sessionStorage` (`pakkabol:session:v1`) for accidental-refresh recovery and clear automatically when the tab closes or when you click **Start Over**. `localStorage` is used solely for boolean **Voice Diagnostics** capability flags (`pakkabol:voiceDiagnostics:qualityPassed`). No backend database or server persistence is used.
- **Native Review & Scope:** Kannada lexicon/numeral phrases are marked `PENDING_NATIVE_REVIEW` until reviewed by a native speaker. PakkaBol runs on a single shared doorstep device with sequential two-step confirmation (`consentBinder.ts`), not cryptographic identity authentication, and the Verified Job Card is a spoken-clarity tool rather than a legal contract.

---

## Architecture

- `src/engine/schema.ts` — Frozen commitment, comparison, and receipt-gate types
- `src/engine/revisionPass.ts` — Deterministic self-correction & price-cue revocation pass
- `src/engine/indicParser.ts` — Compositional Telugu/Kannada numeral (`100–9,900`) & lexicon parser
- `src/engine/extractor.ts` — Deterministic English/Hinglish/Indic commitment & secondary-amount extractor
- `src/engine/comparator.ts` — 5-term semantic comparator (`AGREED`, `CONFLICT`, `UNCONFIRMED`, `AMBIGUOUS`)
- `src/engine/consentBinder.ts` — Forced-choice, session-hash-bound consent binder
- `src/engine/receiptGate.ts` — Deterministic fail-closed Receipt Gate
- `src/voice/` — Pluggable `SpeechInputAdapter`, `SpeechOutputAdapter`, `bilingualIntervention`, `bilingualJobCard`, `sessionRecovery`, `stageBackups`
- `src/components/VoiceDiagnostics.tsx` — Per-language capability preflight & raw utterance confidence readout
- `src/App.tsx` — Two-party voice UI, Projector View, and Stage Backup bar
