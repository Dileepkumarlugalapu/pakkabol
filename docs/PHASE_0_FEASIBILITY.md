# Phase 0 — Feasibility & Risk Challenge (`CP0`)

> **Historical record (Nov 2026) — environment facts below are stale.** Current ground truth: Node 22 (`.nvmrc`), capability detection via `getSpeechCapabilities()` in `src/voice/speech.ts`, Docker verified healthy, 175+ tests. See README for current facts.

**Date:** 2026-11-28  
**Status:** PASS (GO to Phase 1 Core Engine Spike)  
**Contract:** [PAKKA_BOL_EXECUTION_CONTRACT.md](../PAKKA_BOL_EXECUTION_CONTRACT.md)

---

## 1. Experimentally Verified Environment Facts

| Check | Result | Verification Method |
| :--- | :--- | :--- |
| Node.js & npm | `v20.17.0` / `10.8.2` | `node -v && npm -v` (verified) |
| Git | `/opt/homebrew/bin/git` | `git init` & commit `675ca58` (verified) |
| Docker CLI | `29.10.1` installed | `docker --version` (verified) |
| Docker Daemon | **NOT RUNNING** (`DOCKER_INFO=NOT_RUNNING`) | `docker info` (verified — runtime `docker compose up` deferred until human starts Docker Desktop) |
| Local Chromium Browser | Brave Browser installed (`/Applications/Brave Browser.app`) | `ls -d` (verified) |
| External API Keys | None required | Architectural constraint enforced by design |

---

## 2. Five-Way Speech Honesty Assessment

Per Section 3, Safeguard 4 of the Execution Contract, we separate five distinct claims:

1. **Zero API Key Required:** **YES** — Browser `Web Speech API` (`SpeechRecognition` / `webkitSpeechRecognition`) and `window.speechSynthesis` require zero developer API keys or `.env` secrets.
2. **Browser API Present:** **PARTIAL (Chromium-only)** — Supported in Google Chrome, Microsoft Edge, and Chromium-based browsers (with Brave requiring Google Speech services enabled). Not reliably supported in Firefox or restricted headless browsers. **Mitigation:** Explicit runtime capability detection (`isSpeechRecognitionSupported()`) + honest UI banner + manual transcript correction + visibly labeled Demo Sample Loader.
3. **Works Without Internet:** **NO (Known Limitation)** — Browser `Web Speech API` in Chrome/Edge typically streams audio to browser-vendor speech servers. If offline or blocked, `onerror` (`network` / `service-not-allowed`) fires. **Mitigation:** Surface the exact error honestly, never fake live transcription, and allow spoken/typed correction or visibly labeled demo samples.
4. **Hinglish / `en-IN` Reliability:** **UNVERIFIED (Requires Human Mic Test in Phase 3)** — `en-IN` and `hi-IN` language tags are supported by Web Speech API, but Indian accent + code-switching accuracy and number/negation formatting (`1500` vs `₹1,500`, `mat kaatna` vs `don't cut`) cannot be assumed. **Mitigation:** Deterministic normalizer + editable transcript + targeted term re-record.
5. **Evaluation Environment Support:** **ASSUMPTION / RISK** — Judges may test in Chrome on desktop (works with mic) or in a mic-less container/headless browser. **Mitigation:** Clearly document Chrome/Edge recommendation in `README.md`, and provide a visibly labeled **"Demo Sample (Scripted — Not Live Mic)"** mode so judges without a mic can still test the full extraction, comparison, intervention, and receipt-gate loop.

---

## 3. Frozen Commitment Schema (v1.0)

```ts
export type Party = 'customer' | 'technician';
export type ComparisonState = 'AGREED' | 'CONFLICT' | 'UNCONFIRMED' | 'AMBIGUOUS';
export type GateStatus = 'VERIFIED' | 'BLOCKED' | 'INCOMPLETE' | 'NEEDS_CLARIFICATION';

export interface ExtractedField<T> {
  value: T;
  confidence: 'explicit' | 'conditional' | 'ambiguous' | 'missing';
  sourcePhrase: string | null;
}

export interface PartyCommitments {
  party: Party;
  rawTranscript: string;
  work: {
    repairItems: ExtractedField<string[]>;
    exclusions: ExtractedField<string[]>;       // e.g. ["granite_cutting"]
    allowedActions: ExtractedField<string[]>;   // e.g. ["granite_cutting"]
  };
  price: {
    amount: ExtractedField<number | null>;      // INR
    basis: ExtractedField<'total' | 'labour_only' | 'estimate' | 'unknown'>;
    partsIncluded: ExtractedField<boolean | null>;
    isCap: ExtractedField<boolean>;
  };
  extraWork: {
    priorApprovalRequired: ExtractedField<boolean | null>;
    unilateralExtraWork: ExtractedField<boolean | null>;
  };
}
```

---

## 4. Proposed Stack & Module Boundaries

- **Frontend / App:** React 18 + TypeScript + Vite (single container, Nginx static hosting on port `3000`).
- **Core Engine (`src/engine/`):** Pure TypeScript, zero DOM/React imports, 100% unit-testable with `Vitest`:
  - `schema.ts` — Frozen types & state enums
  - `extractor.ts` — Deterministic rule + negation + qualifier extractor (English + Hinglish repair phrases) with traceable `sourcePhrase`
  - `comparator.ts` — Deterministic comparison across Work/Exclusions, Price/Coverage, and Extra-Work Authorization
  - `receiptGate.ts` — Deterministic gate (`VERIFIED` / `BLOCKED` / `INCOMPLETE` / `NEEDS_CLARIFICATION`) + confirmation invalidation on transcript edit
  - `intervention.ts` — Neutral mismatch question generator (no blaming)
- **Voice Layer (`src/voice/`):** `Web Speech API` wrapper, capability detector, `speechSynthesis` intervention speaker, error state mapper.

---

## 5. Gate 0 Decision

**GO to Phase 1 (Core Engine Spike).**  
No architectural blockers for the core engine. Docker runtime testing (`docker compose up --build`) is flagged as an environment dependency (`DOCKER_INFO=NOT_RUNNING`) and will be prepared cleanly via `Dockerfile` + `docker-compose.yml` while all code, tests, and local Vite/preview serving are verified directly.
