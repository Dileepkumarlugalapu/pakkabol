# PakkaBol — Round 3 Live Pitch & Demo Script (3:00 max)

**Setup (before judges arrive):** Chrome open at the app, mic allowed, Projector OFF. Run Voice Diagnostics once (bottom card) so mic/TTS readiness is visible. Keep Wispr Flow ready as the dictation layer.

## 0:00–0:20 — The hook (don't touch anything yet)

> "Every day in India, a repair job turns into an argument — not because anyone is dishonest, but because *'₹1,500'* meant **total including parts** to the customer and **labour only** to the technician. Google Translate tells you what he said. **PakkaBol tells you what you both actually agreed** — and refuses to unlock the job card until you do."

Point at the hero: gate pill LOCKED, score 0/5.

## 0:20–1:05 — Guided demo (one tap)

Tap **▶ Run 90-second Guided Demo**. Narrate over it briefly:

- Step 1–2: both statements load; *"Same ₹1,500, opposite meaning — and notice the evidence quotes under every term. Nothing is guessed."*
- Step 3: each term resolves live (price → parts → granite → extra work) with the gate-ready sentence shown.
- Step 4: *"The card is still locked. It unlocks only when both people confirm the exact words."*

End your line on: **"That ₹1,800 maximum, granite rule and ask-first rule — that's now a card you can WhatsApp the technician before a single screw is opened."** Show the share row.

## 1:05–1:50 — The curveball judges can't break

Load the **Gas Refill TE ↔ KN** gallery card. Press **Play customer clip (TE)** then **Play technician clip** — real audio plays, transcripts appear.

> "Telugu customer, Kannada technician. ₹1,500 all-in versus ₹1,500 labour plus ₹800 gas. PakkaBol blocks it in both languages."

Then type one curveball of your own (or invite a judge's): e.g. technician *"Actually ₹1,600 total including parts, I won't cut the granite, I'll ask before extra work."* Watch terms flip in real time. **Type a vague line** (*"we'll see"*) → watch it stay AMBIGUOUS, never AGREED.

## 1:50–2:25 — Voice-first proof

Hand the device over: press **Alt+1**, dictate a simple agreement in English (or Hindi), **Alt+2** for the reply with matching terms. Walk straight to section 5, tap **Hand to Customer → Confirm**, then **🎙 Speak my confirmation** and say *"yes"*. Do the same for the technician in their language if possible.

> "Confirmation is spoken, forced-choice, and hash-bound. If you change one word afterwards, both confirmations die instantly — try it."

(Edit the amount by ₹100 → gate re-locks. This is the moment judges remember.)

## 2:25–2:50 — Why this wins

> "Three things nobody else can click past: one, a **deterministic gate** — no LLM, no button can force VERIFIED. Two, **evidence for every term**, in both languages. Three, it runs **keyless, offline-safe, on one shared phone** at the doorstep — clips, Wispr Flow, or live mic."

## 2:50–3:00 — Close

> "PakkaBol: understand it before the repair starts. Same number should never mean two different jobs."

---

## Judge Q&A crib sheet

- **"Isn't this just translation + an LLM?"** No LLM anywhere in the core. Extraction/comparison/gate are deterministic TypeScript, unit-tested (171 tests, incl. adversarial false-agreement traps). Same input → same verdict, every run.
- **"What if both accept but one is lying?"** PakkaBol prevents *accidental* mismatch, it doesn't prove identity/intent — sequential spoken confirmation on one device, documented honestly. It's a clarity record, not a legal contract.
- **"Offline?"** Core engine is fully local; live mic needs the browser's speech service (disclosed). Stage backups: real bundled TE/KN/HI clips + typed/Flow dictation work with zero Wi-Fi.
- **"Most users can't read — how does this work for them?"** Turn on **No-Read Mode**: everything is auto-spoken in each person's language (states, question, gate, confirmation prompt), states become big ✅/⛔/⚠️ visuals, each term has a 🔊 Listen replay, and confirmation is spoken yes/no. A literate helper only sets the two languages (30 seconds); after that the user only listens, speaks, and taps giant buttons. Bundled TE/KN/HI clips keep it working offline.
- **"Languages?"** en-IN, te-IN, kn-IN, hi-IN with script numerals and lexicon; trades from plumbing to AC/electrical with a generic repair-object parser.
- **"Market?"** 100M+ Indian home repairs a year, mostly verbal, increasingly cross-language in metros — zero-key doorstep UX, WhatsApp-native output.
- **"What breaks?"** Try us: type *"fix everything, we'll see"* — it stays AMBIGUOUS forever. Type *"₹1,500 total"* vs *"₹1,500 labour only"* — CONFLICT. Edit after VERIFIED — re-locks.
