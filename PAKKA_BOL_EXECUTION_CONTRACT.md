# PakkaBol — Master Execution Contract & Autonomous Build Plan

**Status:** FROZEN (Round 1–2 scope) — superseded in part for Round 3, see below  
**Deadline:** Superseded — Round 3 schedule (original: 2026-11-30)  
**Submission Metadata:**
- **Project Name:** PakkaBol
- **Build Type:** Extension of Round 1 idea (judged purely on Round 2 prototype quality)
- **Theme:** Livelihoods and small business *(confirm with human before final submit)*
- **State:** Removed — launch is state-agnostic ("start locally")

> **Round 3 Supersession (owner-approved, 2026-12-10):** The frozen scope below is superseded for Round 3 in exactly two respects: (1) a **user-initiated WhatsApp share link** (`wa.me`) for the verified card — no WhatsApp API or messaging integration, sharing only ever occurs on an explicit tap after VERIFIED; and (2) **trades beyond plumbing** (gas refill, AC, electrical, fans, appliances, carpentry, painting, generic repair objects). Every other frozen rule — deterministic Receipt Gate, no fake transcription, zero API keys, no auth/cloud/payments — remains in force.

---

## 1. Frozen Product Identity & Scope

- **One-liner:** A two-party spoken agreement mismatch blocker for home repair (scoped to **plumbing repair**).
- **Parties:** Customer and Technician speaking independently.
- **Core Loop:**
  1. Customer speaks repair request, boundaries/exclusions, price cap, and extra-work rule.
  2. Technician speaks independent proposal.
  3. PakkaBol extracts structured commitments and blocks agreement on mismatches (`CONFLICT`, `UNCONFIRMED`, `AMBIGUOUS`).
  4. PakkaBol intervenes with a neutral spoken clarification question.
  5. Parties resolve/reconfirm via voice/correction; **deterministic Receipt Gate** unlocks `VERIFIED` shared job card only when all critical terms are resolved and explicitly confirmed by both parties.
- **Hard Constraints:**
  - `docker compose up --build` starts the app on its configured port with **zero API keys** and **no `.env` file**.
  - **300+ lines of genuine original code** (app, engine, voice, UI, tests—no filler).
  - **No fake transcription:** scripted inputs must be visibly labeled as demo samples.
  - **Forbidden Scope:** Auth, profiles, cloud DB, WhatsApp *(superseded for Round 3: user-initiated share link only — see Supersession above)*, payments, marketplace, booking, legal contract generation, PDF exports, admin dashboards, multi-city, microservices, Kubernetes, MINI integration.

---

## 2. Frozen Semantic & Receipt Gate Rules

### Bounded Commitment Schema (to be frozen in Phase 0)
- **Dimension A — Work & Exclusions:** `repair_items[]`, `exclusions[]` (e.g. `"don't cut granite"`).
- **Dimension B — Price & Coverage:** `amount`, `currency ("INR")`, `basis ("total" | "labour_only" | "estimate" | "unknown")`, `parts_included (boolean | null)`, `price_cap (boolean)`.
- **Dimension C — Extra-Work Authorization:** `prior_approval_required (boolean | null)`, `extra_work_scope`.

### Four Comparison States
`AGREED` | `CONFLICT` | `UNCONFIRMED` | `AMBIGUOUS`

### Non-Negotiable Semantic & Gate Rules
1. Omission is not contradiction, and missing confirmation is not agreement.
2. Matching numbers do not mean matching prices (`₹1,500 total` ≠ `₹1,500 labour`).
3. `parts_included` conflicts with `parts_extra`.
4. Negation must be preserved (`don't cut granite` conflicts with `granite cutting may be needed`).
5. Conditional statements must not become unconditional commitments.
6. Uncertain extraction cannot produce `AGREED`.
7. Editing/correcting one term must invalidate stale confirmations and re-run affected comparisons without erasing original source statements.
8. **Deterministic Receipt Gate (`VERIFIED` | `BLOCKED` | `INCOMPLETE` | `NEEDS_CLARIFICATION`):** No LLM, button click, or UI state may override it.

---

## 3. Operational Safeguards (Mandatory Corrections)

1. **Core Failure Protection (Hard Gate 1):** If Phase 1 fails its technical gate after max 3 bounded retries, **STOP** all product-dependent UI/app work. Preserve work, do not silently build a UI on a broken core, and prepare the **Pivot Decision** for the 6:00 AM sync. Only non-dependent infra/docs/tooling may continue.
2. **3-Split Test Corpus (No Self-Grading):**
   - **Development cases:** Used for building and tuning.
   - **Held-out cases:** Locked before parser tuning; evaluated once to measure true generalization.
   - **Adversarial cases:** Negations, price qualifiers, conditionality, ambiguity, false-agreement traps.
3. **Independent Review (R1–R3):** Delegate comparison logic, receipt-gate integrity, false-`VERIFIED` attacks, negation handling, and transcript-edit invalidation to a **separate reviewer subagent**. Any check not reviewed by a separate agent must be explicitly labeled `SELF-REVIEW`.
4. **5-Way Speech Honesty:** Never conflate: (a) Zero API key, (b) Browser API present, (c) Works without internet, (d) Hinglish/`en-IN` accuracy, (e) Evaluation-environment support. Test and document each separately.
5. **Genuine 300+ LOC:** Code volume must arise naturally from real engine, voice, UI, and test modules.
6. **Artifact-Based Checkpoints:** Every checkpoint (`CP0`–`CP8`) must prove runnable code, test outputs, and git commits—not just markdown reports.

---

## 4. Autonomous Day/Night Schedule (6 AM – 10 PM Human / 10 PM – 6 AM Autonomous)

- **Night 1 (Nov 28, 22:00 – Nov 29, 06:00):** Phase 0 (`CP0`) → Phase 1 (`CP1` Go/Correct/Pivot) → *if GO:* Phase 2 (`CP2`: runnable React+Vite+TS+Nginx app + `docker compose up --build` + executable tests + git commits).
- **Morning Sync 1 (Nov 29, 06:00 – 06:30):** Review `CP0`–`CP2` (or Pivot if `CP1` halted).
- **Day 1 (Nov 29, 06:30 – 22:00):** Phase 3 (`CP3` real voice), Phase 4 (`CP4` comparison UI), Phase 5 (`CP5` spoken intervention & resolution), Phase 7 demo scenario wiring. Human tests real mic + Hinglish voice.
- **Night 2 (Nov 29, 22:00 – Nov 30, 06:00):** Phase 8 (`CP6` adversarial QA + independent subagent review R1–R3) → Phase 9 draft (`CP7` README, demo shot-list, text-first Pitch Deck PDF).
- **Morning Sync 2 (Nov 30, 06:00 – 09:00):** Review `CP6`–`CP7`, live voice dry-run, deck review.
- **Day 2 (Nov 30, 09:00 – 18:00):** Record ≤ 3 min YouTube demo, push public GitHub repo (with human approval), clean `docker compose up --build` audit (`CP8`, R4–R5).
- **Protected Buffer (Nov 30, 18:00 – 23:59):** Human final verification & single submission.

---

## 5. Autonomous Operating Rules & Checkpoint Format

- **Bounded Retries:** Max 3 distinct correction attempts per blocker; each must change approach or diagnose a new cause. After 3 failures, document blocker + options and fall back or halt per Gate 1.
- **Git Checkpoints:** Commit working state at every checkpoint (`CP0`–`CP8`).
- **Checkpoint Report Format:**
  - `Status:` PASS / HOLD / FAIL
  - `Review Type:` INDEPENDENT_SUBAGENT / SELF_REVIEW
  - `Completed:` Specific artifacts & commits
  - `Evidence:` Exact commands, test counts, observed output
  - `Defects:` Outstanding issues
  - `Decisions:` Bounded technical decisions made
  - `Next Phase:` Exact next step
  - `Deadline Risk:` Green / Yellow / Red
