# PakkaBol — Final Product Blueprint (Phase 0)

**Status:** Draft for independent challenge — not yet frozen. Supersedes hackathon scope where stated.
**Baseline preserved:** the verified web MVP (204 tests, deterministic gate, proof recording) remains untouched until each phase gate passes. Nothing in this blueprint authorizes deleting working code.

**One-liner:** Understand conversations. Remember promises. Prevent misunderstandings.
**Wispr line:** *Wispr Flow captures what India says. PakkaBol makes sure India actually agreed.*

---

## 1. Product definition

PakkaBol is a voice-first agreement, conversation-understanding and evidence platform for ordinary people in India. People talk naturally with their permission; PakkaBol preserves the original audio, identifies what was agreed/unclear/changed, asks a neutral clarification only when it matters, and seals the result into checkable evidence.

**Five capabilities** (all required for v1-product):
1. **Voice-first interaction** — one large voice button, natural conversation, no forms/typing/language screens for end users (one-time helper setup only).
2. **Conversation intelligence** — mixed languages/code-switching, speakers, intentions, amounts, promises, corrections, disagreements.
3. **Agreement intelligence** — agreed vs unclear vs changed vs disputed, per item and per term, never silent on uncertainty.
4. **Evidence vault** — original audio preserved locally, SHA-256 sealed, every interpretation traceable to a playable segment or explicitly marked unsupported.
5. **Conversational assistant** — spoken answers ("How much have I paid?", "What is still pending?") over structured state, deterministic first, LLM only as a replaceable assist behind verification.

**Explicit non-goals:** not a general translator, not a legal-contract generator, not a court-admissibility promise, not identity proof, not a marketplace/payment rail (v1).

## 2. Users and domains — argued sequencing

**Primary users:** homeowner + independent technician/contractor; borrower + village lender (adjacent); driver + passenger (later). Low-literacy, hands-busy, multilingual, shared low-cost Android device.

**Domain order (argued — differs from the ChatGPT draft's construction-first):**
1. **Repair & services — FIRST (already built/tested).** Same-day jobs, fast pilot cycles, existing engine evidence. *Why first:* evidence speed beats difficulty-first.
2. **House construction — second pack.** Milestones, materials/quantities, stage payments, change orders. Needs a payments ledger + per-item/material pricing (see §5) — build after repair pilot data.
3. **Loans & repayments — third pack.** Principal/interest/tenure/repayments + coercion safeguards; highest sensitivity, needs legal review before any pilot.
4. **Auto-rickshaw fares — fourth.** Small, fast-cycle; good demo vertical, low value as a standalone product.

*Challenge note:* construction-first would force the hardest schema (quantities, milestones, multi-visit amendments) before any user evidence. Repair-first proves the core loop this month; construction reuses it.

## 3. Architecture — argued

**Keep the verified TypeScript core. Do not rewrite in Rust now.** Rust is justified only where profiling proves a bottleneck (diarization/inference orchestration, long-session audio processing), behind the same interfaces, after pilot evidence. Rewriting the gate/extractor in Rust before product evidence would discard 204 tests of adversarial hardening for zero user benefit.

| Layer | Now (pilot) | Later (evidence-driven) |
|---|---|---|
| Client | Responsive web app (PWA) — installable, works on cheap Android Chrome | Native Android/Kotlin shell for reliable background capture (foreground-service rules, battery) |
| ASR | Browser Web Speech / Wispr Flow dictation (user device) | Benchmarked multilingual ASR (incl. on-device options); per-language pinned or detected |
| Diarization | Silence turn-taking + script-family assignment + alternation + spoken readback correction | Speaker embeddings evaluated blind; assignment stays *suggestion* until confidence proven |
| Understanding | Deterministic extractor/comparator/gate (EN/HI/TE/KN + roman variants) | LLM *proposes* extractions behind deterministic verification; gate never trusts LLM agreement |
| Core engine | TypeScript modules (extractor, comparator, consent, gate, proof store) | Extract hot paths to Rust/WASM only on measured need |
| Storage | Local: sessionStorage + IndexedDB proof blobs + localStorage cards | Encrypted at rest, exportable sealed bundles, opt-in encrypted backup |
| Cloud | None required | Evaluated per-feature (ASR/LLM) with cost ceilings and offline degrade |

**Pipeline A (evidence):** original audio → per-turn segments → timestamps → SHA-256 manifest seal → IndexedDB/files → playback/download/delete. Every AI claim references segment IDs or is marked unsupported.
**Pipeline B (intelligence):** ASR → diarization suggestion → extraction (amounts incl. lakh/tens/Indian grouping, per-item prices, promises, corrections) → agreement state machine → conflict/uncertainty detection → spoken clarification (only on material ambiguity).
**Agreement state machine:** `AGREED / UNCONFIRMED / AMBIGUOUS / CONFLICT` per term (current) extended with `CHANGED` (amendment supersedes prior value, history preserved), `PAID/PENDING` (ledger pack), never rewrites history silently.

## 4. Behaviour rules (non-negotiable)

- Consent-first capture: visible REC indicator always; recording refusal respected (typed/clip mode remains).
- Silence is never agreement; omission ≠ contradiction; matching numbers ≠ matching prices.
- Conditional ("may/if needed") never becomes unconditional commitment.
- Corrections revoke values (revision pass) and are appended, never overwritten.
- The assistant intervenes only on material ambiguity/contradiction; it never accuses either party of dishonesty — it replays + asks.
- Every amount in answers carries its source quote/segment; unsupported = explicitly "not in the recording".
- Gate unlock requires: all critical terms agreed/resolved **and** both parties' spoken/tap confirmation bound to the current SHA-256 session hash.

## 5. Financial model (missing from the draft — added)

**Ledger events** (append-only): `agree(amount, scope-items, basis)`, `pay(amount, method?, note)`, `charge(amount, reason)`, `waive(amount)`. **Balance = Σ agreed+charges − Σ payments**, computed deterministically; disputed charges are flagged, never auto-accepted. Per-item pricing: an amount binds to the item(s) in its clause (single item → item price; multi-item clause → joint price). Milestones in construction = ledger events tied to stage + amount + completion confirmation by both sides.

## 6. Failure catalogue & acceptance tests (extract)

| # | Scenario | Required behaviour |
|---|---|---|
| F1 | "Tiles and basin ₹1,500 together; tap extra" then later "pay extra for basin" | Replay original joint-price statement; ask: additional work or already included? No silent rewrite |
| F2 | Speaker swap mid-turn / same voice two turns | Script/alternation assignment labelled suggestion; readback correction by voice before unlock |
| F3 | Amount correction ("actually ₹1,800") across turns | Revision pass revokes prior amount; history preserved |
| F4 | Vague ("we'll see", "about that much") mixed with firm price | AMBIGUOUS, never AGREED |
| F5 | Cap vs fixed at same amount, basis unknown | CONFLICT |
| F6 | Parts estimate stated by one side only | UNCONFIRMED, not agreement |
| F7 | Consent waffle ("yes maybe", "haan ruko") | Rejected as unclear |
| F8 | Recording interrupted / network loss mid-session | Explicit missing-portion disclosure; local audio survives (records before network) |
| F9 | Overlapping speech / shout-over | Segment marked uncertain; re-speak prompt; no invented transcript |
| F10 | Roman Telugu/Hinglish code-switch mid-sentence | Script detection per segment + roman lexicon; uncertain → UNCONFIRMED |
| F11 | Lakh amounts ("one lakh fifty thousand", ₹1,00,000) | Exact numeric extraction (fixed this round) |
| F12 | Borrower disputes interest amount | Replay loan segment; ledger shows principal/interest separately; coercion-safe neutral wording |

**Proposed initial gates** (freeze numbers *before* blind eval; proposals to ratify in Phase 0 review): amount extraction ≥98% exact on clean read speech, ≥92% in noise; false-VERIFIED = **0** on the adversarial catalogue (hard gate, any occurrence blocks release); speaker assignment ≥95% on two-speaker turn-taking sets (same-language family voices reported separately); clarification false-alarm ≤10%; evidence retrieval: 100% of claims traceable or marked unsupported.

## 7. Model evaluation plan (Phase 2, before selection)

Frozen blind sets per language (en-IN, hi-IN + Hinglish-roman, te-IN + roman Telugu, kn-IN + roman Kannada): read + spontaneous + code-switched + noisy (home/street SNR levels) + overlapping + far-mic. Candidates per task (ASR, diarization, LLM extraction) scored independently: WER, diarization error, amount exact-match, agreement-state accuracy, latency, cost/hour, offline feasibility. **No model is chosen by demo or marketing.** Vendor-streaming privacy is a scored criterion, not a footnote.

## 8. Risks (consolidated)

Recording forgotten → one-tap session at job start + visible REC + recovery. · Refusal → respected, typed mode. · Wrong speaker → suggestion + readback. · Wrong amount → source replay + clarification. · False agreement → deterministic gate (hard zero). · Hallucination → LLM proposes, gate disposes; claims need segment refs. · Network failure → local recording first, delayed processing. · Interruption → disclosed gaps. · Language misread → AMBIGUOUS state. · Tampering → SHA-256 seal + append-only amendments. · Privacy → on-device default, encryption, retention/deletion, no upload by default. · Legal → clarity/evidence tool, never automatic admissibility; India-specific legal review before lending/coercion-sensitive pilots. · Power asymmetry (lender/contractor over borrower/worker) → neutral replay-only language, no accusations, both-voices consent. · ASR cost → per-session ceiling + offline degrade path.

## 9. Phased roadmap (exit gates, not dates)

0. **Blueprint freeze** (this doc + challenge review) → no critical requirement vague.
1. **Capture reliability** — long/noisy/low-mic/background/interruption tests; recording survives AI failure. *(Web pilot first; native shell when background rules bite.)*
2. **Model benchmarks** — measured selections per task (§7).
3. **Core hardening** — per-item pricing, ledger, amendment history (`CHANGED`), construction pack schema; deterministic adversarial suite green.
4. **Live clarification** — low false-alarm measured on blind conversations.
5. **Evidence vault completion** — export bundle + standalone hash verifier, retention/deletion, correction history.
6. **UX completion** — one-button home, records, spoken navigation; task success without reading measured with low-literacy participants.
7. **Real pilot** — repair shops/RWAs first (consented, real conversations, predefined gates from §6).
8. **Domain expansion** — construction pack → lending pack (legal review gate) → transport.

## 10. Open decisions (explicitly not frozen)

Rust scope/timing · native vs PWA timing · ASR/LLM vendors · cloud posture · construction-first vs repair-first (this blueprint argues repair-first) · consent/legal design per domain · pricing/per-session cost ceiling · language launch set beyond EN/HI/TE/KN.

## 11. Existing baseline mapping (what already exists today)

| Blueprint need | Baseline status |
|---|---|
| Voice-first capture | ✅ Two-mic + Ambient one-tap, Flow dictation, clips |
| Multilingual understanding | ✅ EN/HI/TE/KN scripts + roman; lakh/tens/Indian amounts |
| Agreement gate | ✅ Deterministic, recomputes, SHA-256-bound consent |
| Evidence vault | ✅ Per-turn local recordings, sealed manifest, playback/download (IndexedDB) |
| Conversational answers | ✅→ deterministic Ask (amount/pending/item/proof) — LLM later, behind gate |
| Home/records | ✅ Records dashboard (counts + recent proof/agreement sessions) |
| Diarization | ⚠️ Script+alternation suggestion MVP; embeddings = Phase 2 evaluation |
| Payments ledger / construction / lending packs | ❌ Spec'd here; build after repair pilot evidence |
