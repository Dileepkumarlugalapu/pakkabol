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

## 12. Universal Voice Entry & Job Isolation Architecture

**Requirement:** one simple microphone entry point for the entire app; strict separation between jobs underneath.

### 12.1 One-button states

| State | Trigger | System behaviour |
|---|---|---|
| Idle tap | User taps the single mic button | Listen for intent (bounded window). Route by intent, never by form fields |
| Intent: new job | "Let's record the bathroom repair with Ravi" | Create job (extract domain + counterparty label from the utterance); start capture in that job |
| Intent: continue job | " record for the bathroom repair" / tap within an open job | Resume that job's session; prior agreements/payments remain addressable |
| Intent: question | "How much did I pay the plumber?" | Answer from the scoped job (see §12.3); no recording starts |
| Intent: ambiguous | Two jobs match (two Ravi repairs) | System asks a spoken clarification offering the candidates by name — never guesses |
| Recording | Job identified/created | REC indicator always visible; capture continues independent of AI processing; stop seals the session |

Language/model notes: intent routing needs language detection per utterance (script first, then ASR language confidence). A wrong-route guess is a correctness bug, so ambiguous intent always resolves to a spoken clarification, never a silent default.

### 12.2 Job data model (logical — implementation storage is an open decision)

```
User account (device-local until cloud decision)
└── Job
    ├── id (unique, never reused), title, domain, status (active/completed/archived/disputed)
    ├── participants[] (role labels per job; a person may appear in many jobs — statements never transfer)
    ├── sessions[] (one per visit/day: audio segments, timestamps, gaps disclosed)
    ├── agreementVersions[] (append-only; amendments supersede, history preserved)
    ├── itemPrices + joint-price groups
    ├── ledgerEvents[] (agree / pay / charge / waive / refund — append-only, dual-claim aware)
    ├── openTopics[] (unresolved questions/disputes)
    └── evidenceRefs[] (segment → claim links, session hashes)
```

**Isolation rules (hard):**
1. Statements, amounts, evidence and payments from Job A are never evidence, context or defaults in Job B — even for the same person, same amount, or same day.
2. Ask/Q&A is scoped to the active job by default. A question about another job must say so explicitly ("That was discussed in Bathroom repair, not this job") and only answer after scoping, never merge figures.
3. Switching jobs snapshots and restores complete per-job state (transcripts, resolutions, consent status, proof sessions) — verified by cross-contamination tests (§14).
4. Wrong-job capture recovery: segments/recordings can be reassigned to another job only as an appended audit event (original assignment + reassignment + who/when preserved); originals are never silently moved.
5. Job creation is voice-first: title/domain/counterparty are extracted from the first utterance (deterministic patterns first: domain keywords + "with <name>"), confirmed by spoken readback; two similar jobs always trigger spoken disambiguation.
6. Completion/archive is itself a confirmed state; archived jobs remain searchable and playable but accept new sessions only by explicit reopen.

### 12.3 Cross-job query rules

- Default scope = active job. Cross-job questions ("total across all my jobs?") must be explicit and answer per-job lines first, then any total — never a bare merged number.
- Person-based questions ("What did Ravi say?") answer per job, listing jobs separately; no pooled transcript.

## 13. Conversation-to-Commitment Lifecycle

1. **Conversation captured** — consent-visible recording (REC indicator); original audio preserved locally before any AI processing; interruptions/gaps explicitly marked. Recording outcome is typed, never conflated: `COMPLETE` (stopped normally, all segment audio present) · `INTERRUPTED` (error/timeout/reload — recovered segments only) · `PARTIAL` (normal stop with missing segment audio). A visible REC indicator is transparency, not a substitute for applicable recording-consent requirements. Segment integrity is independent of session status: every segment's audio bytes carry their own SHA-256 hash (included in the sealed manifest), verified before playback — tampered audio is refused, never presented as proof. Manifest authenticity is additionally anchored: the session hash is ECDSA-signed with a non-extractable device key whose public-key fingerprint is stored outside the manifest at first signing, so replacing manifest + signature + public key together still fails verification on this device. Boundary: a matching hash/signature proves byte-consistency against the sealed digest/signature — not speaker identity, completeness, or legal admissibility; a compromised device/browser profile can misuse the signing oracle even without extracting the key.
2. **Speech interpreted** — ASR with language/script per segment; speaker assignment is a labelled suggestion (script match → turn order → embedding later), uncertainty preserved as `unknown speaker`, never guessed silently.
3. **Statements extracted with audio references** — commitments, amounts (incl. per-item/joint prices), promises, corrections, payment claims; each extraction cites segment IDs + source quotes.
4. **Meaning & scope checked** — deterministic comparison per term; joint vs per-item price scope resolved from clause structure; estimate vs firm price distinguished; charged-but-disputed amounts kept as dual claims.
5. **Ambiguities clarified** — spoken neutral question in each party's language, only for material ambiguity; false-alarm budget measured (§14).
6. **Agreement confirmed** — both parties confirm the exact current version (voice/tap, hash-bound); silence/waffle never counts.
7. **Changes & payments tracked separately** — amendments append new versions; ledger events append-only (reversals are new entries, history never erased); reported payments marked *reported* until both-claims agree.
8. **Work completed or dispute remains open** — completion confirmed per item; unresolved topics persist on the job home card until resolved or archived with reason.

## 14. Acceptance Test Catalogue (release-gating)

**Hard-zero criteria (any failure blocks release):** false VERIFIED; cross-job contamination; silent audio loss in a started recording; secret recording (capture without visible REC); history rewrite (amendment/payment edit without append trail).

| # | Test | Required behaviour |
|---|---|---|
| A1 | Two jobs both mention ₹1,500 | No cross-job mixing in transcripts, amounts, answers or cards |
| A2 | Same person in two jobs | Evidence remains job-specific; person-linking never transfers statements |
| A3 | Ask "How much?" inside Job A | Answer scoped to Job A, or explicit job disambiguation — never Job B figures |
| A4 | Price changed later (day 2 session) | Old + new versions preserved; current version is the confirmed amendment |
| A5 | ₹1,500 discussed but not accepted | Never marked agreed |
| A6 | Speaker unidentifiable (noise/overlap) | `unknown speaker`, readback correction offered |
| A7 | Amount inaudible | Unconfirmed amount, clarification asked |
| A8 | AI processing crashes mid-recording | Original audio survives; session recovery offered |
| A9 | Network lost mid-recording | Local capture continues (native/browser limits disclosed per platform) |
| A10 | Participant refuses recording | No secret capture; typed/two-mic mode offered |
| A11 | Payment disputed ("I paid" vs "he didn't") | Both claims preserved; balance shows *reported*, not facts |
| A12 | "Play where we discussed the tiles" | Exact source segment played, or honest "not found" |
| A13 | Transcript corrected by user | Original transcription retained auditable; correction appended |
| A14 | Recording gap (call interruption) | Gap disclosed in manifest; missing span never filled in |
| A15 | Delete a recording | Retention/deletion rules applied; related agreement cites marked orphaned, not silently kept |
| A16 | Joint price then extra charge claimed for included item | Replay original joint statement; ask additional-vs-included; no silent rewrite |
| A17 | Estimate vs confirmed price | Distinct states; estimate never unlocks VERIFIED |
| A18 | Wrong-job capture discovered later | Reassignment via audit event; original assignment preserved |

## 15. Gap review vs the current implementation (independent check)

| Area | Current baseline | Verdict |
|---|---|---|
| Single universal mic entry | ❌ Multiple entry points today (two Speak buttons, Ambient, Ask) | **Missing** — §12 intent-routing button is net-new UI + state machine |
| Job entity & isolation | ❌ None: one flat current agreement + flat proof/history lists | **Missing** — build jobs layer before any AI feature work |
| Per-job sessions/agreement versions | ⚠️ Single session recovery + resolution records per term | **Partial** — resolution versioning exists per term; job/session scoping does not |
| Payments ledger | ❌ Extracted amounts only; no payment events/balance | **Missing** (§5 spec) |
| Per-item/joint pricing | ✅ Extraction (single + joint groups) | Built; comparator uses job-level price — item-level dispute logic is next |
| Ask/Q&A scoping | ⚠️ Scoped to the single current agreement only | **Partial** — must become job-scoped (§12.3) |
| Evidence vault | ✅ Per-turn sealed audio + manifest + IndexedDB + playback/download | Built; needs job tagging + export verifier |
| Speaker assignment | ⚠️ Script/alternation suggestion + readback | Partial by design; embeddings = Phase 2 eval |
| Background/locked-screen capture | ❌ Browser-only limits | Native phase required (§9 Phase 3) |
| Construction/lending/transport packs | ❌ Targets only (flooring/waterproofing in repair) | Specs in §2/§5; build after repair pilot |
| Consent & refusal | ✅ Recording consent segments (ambient), visible REC, decline stops capture | Built; native-phase legal review still open |

**Build order after this review:** (1) jobs layer + isolation tests (A1–A3, A18), (2) universal mic intent routing on top of jobs, (3) ledger events + balance answers, (4) amendment history UI, (5) native capture evaluation. No Rust, no new domains, and no LLM integration until (1)–(3) pass their gates.
