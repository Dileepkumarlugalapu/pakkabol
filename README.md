# PakkaBol

**A two-party spoken agreement mismatch blocker for home repair.**  
*Understand it before the repair starts. Catch disagreements before they become disputes.*

---

## What Problem Does PakkaBol Solve?

In local home repair (plumbing, electrical, appliance service), customers and technicians rarely write contracts—they agree verbally. Misunderstandings happen around **price coverage** (*"₹1,500 total"* vs *"₹1,500 labour only, parts extra"*), **damage boundaries** (*"don't cut the granite"* vs *"granite may need cutting"*), and **extra work** (*"ask me first"* vs *"replace other fittings if needed"*). By the time the work is done, both sides feel cheated.

## How PakkaBol Works

1. **Customer Speaks:** Captures spoken repair request, exclusions, price cap, and extra-work rule.
2. **Technician Speaks:** Captures the technician's independent proposal.
3. **Structured Commitment Extraction & Comparison:** Extracts commitments with traceable source phrases and classifies each term as `AGREED`, `CONFLICT`, `UNCONFIRMED`, or `AMBIGUOUS`.
4. **Spoken Intervention:** Neutral voice prompt highlights the highest-priority mismatch and asks both parties to clarify.
5. **Deterministic Receipt Gate:** A **Shared Job Card** stays **LOCKED** (`BLOCKED` / `INCOMPLETE` / `NEEDS CLARIFICATION`) until all critical terms are resolved and explicitly confirmed by both parties. Editing any transcript automatically invalidates prior confirmations.

---

## Quick Start (Docker Compose — Zero API Keys Required)

```bash
git clone <repository-url>
cd pakkabol
docker compose up --build
```

Open **http://localhost:3000** in **Google Chrome** or **Microsoft Edge**.

- **No `.env` file required.**
- **No OpenAI, Google, or external API keys required.** (See `.env.example` for optional placeholder variables.)

### Local Development & Tests (Without Docker)

```bash
npm install
npm test        # Runs 36 Vitest unit, adversarial & workflow tests
npm run build   # TypeScript check + Vite production build
npm run dev     # Starts dev server on http://localhost:3000
```

---

## Voice Technology & Known Limitations

- **Supported Browsers:** Google Chrome, Microsoft Edge, and Safari (macOS with Dictation/Siri enabled) support `Web Speech API` (`SpeechRecognition` / `webkitSpeechRecognition`) and `speechSynthesis` with zero developer API keys. Firefox does not support Web Speech API recognition, and Brave may block Google's speech endpoint by default.
- **Internet & Privacy:** While no API key is needed, browser Web Speech API streams mic audio to the browser vendor's speech service. Transcripts stay in React in-memory state only (no `localStorage`, no database, no server storage) and clear on page refresh or **Start Over**. Clicking **Copy Job Card** copies the verified summary to your OS clipboard. If offline or mic permission is denied, PakkaBol surfaces an explicit error and lets you re-record, edit the transcript, or load the **visibly labeled Demo Sample (Scripted — Not Live Mic)**.
- **Scope:** Currently scoped to home plumbing repair commitments (work scope, exclusions, price/coverage, parts inclusion, extra-work authorization). The Shared Job Card is a clarity tool, not a legally binding contract.
- **Confirmation Model:** Because PakkaBol runs on a single shared doorstep device with no login/accounts, mutual confirmation is enforced as a **sequential two-step handoff** (Customer confirms first, then Technician confirms with a distinct timestamp), not cryptographic party identity authentication.

---

## Architecture

- `src/engine/schema.ts` — Frozen commitment, comparison, and receipt-gate types
- `src/engine/extractor.ts` — Deterministic English/Hinglish commitment & negation extractor
- `src/engine/comparator.ts` — 5-term semantic comparator (`AGREED`, `CONFLICT`, `UNCONFIRMED`, `AMBIGUOUS`)
- `src/engine/receiptGate.ts` — Deterministic gate + session-hash confirmation invalidation
- `src/engine/intervention.ts` — Neutral mismatch question selector
- `src/voice/speech.ts` — Browser `Web Speech API` & `speechSynthesis` wrapper with capability detection
- `src/App.tsx` — Mobile-first & desktop-responsive two-party voice UI
- `tests/` — 3-split corpus (`corpus.dev.test.ts`, `corpus.heldout.test.ts`, `corpus.adversarial.test.ts`)
