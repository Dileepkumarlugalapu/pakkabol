# PakkaBol — Round 3 Live Pitch & Demo Script (Wispr Flow-led, 3:00 max)

**Setup (before judges arrive):** App already running (see `docs/PRACTICE_GUIDE.md` — server start steps). Wispr Flow installed and tested on the presenting machine (know your shortcut, e.g. Fn / right Option). Chrome open at the app, mic allowed, Projector OFF. Open **Voice Diagnostics**, run the 5-second mic test for your demo languages, and tick *Quality Passed* **only** if a clear transcript actually returned (it's a manual self-check label, not an automatic pass). **Fallbacks ready but not shown unless needed:** PakkaBol's own browser mic, bundled clips, and the one-tap Guided Demo.

**Core line to repeat:** *"Wispr Flow captures what India says. PakkaBol makes sure India actually agreed."*

---

## 0:00–0:20 — The hook (don't touch anything yet)

> "Every day in India, a repair job turns into an argument — not because anyone is dishonest, but because *'₹1,500'* meant **total including parts** to the customer and **labour only** to the technician. Google Translate tells you what he said. **PakkaBol tells you what you both actually agreed** — and refuses to unlock the job card until you do. Watch — I'll run this whole agreement by voice, with Wispr Flow."

Click the customer box to show it's focused and waiting for dictation.

## 0:20–0:50 — Customer speaks English via Wispr Flow

Press Flow shortcut, click **Customer** box (`en-IN`), dictate:

> *"Replace the leaking pipe. Don't cut the granite. Total ₹1,500 including parts. Ask me before any extra work."*

Text appears via Flow. The extracted tags under the box (Scope / Price) update from what was said. Say:

> "Flow turned speech into text in one second. But text alone is not agreement — now the other side."

## 0:50–1:20 — Technician speaks Hindi via Wispr Flow

Set PakkaBol's **Technician language selector to `hi-IN`**, switch Flow's language to Hindi, click the **Technician** box, dictate:

> *"मैं पाइप बदलूँगा। ग्रेनाइट काटना पड़ेगा। पंद्रह सौ केवल लेबर है। पुर्ज़े अलग लगेंगे। ज़रूरत पड़े तो बदल दूँगा।"*

Scroll to Comparison. Point at the badges:

> "Same ₹1,500. PakkaBol blocks it on **price, parts, granite and extra-work** — quoting each person's exact words. Scope agrees; everything about money and damage does not. This is the argument, caught *before* it happens."

## 1:20–1:45 — Read + tap-to-speak clarity (illiterate moment)

Tap **🔊 Listen** on the Price term (hear both positions + the question in each language), then toggle **No-Read Mode** for 10 seconds:

> "Most doorstep users cannot read. So: helper reads the screen, user taps Listen and hears the same thing in their own language. In No-Read Mode everything auto-speaks — states, questions, even 'Stop, do not start work yet.' Confirmation is spoken yes/no."

Toggle No-Read back off (resolution stays in "Speak or type freely" mode while No-Read was on — that's intentional, it's the voice-first path).

## 1:45–2:15 — Resolve by voice (Flow) + builder

For the price term: switch resolution to **"Speak or type freely"**, click the resolution box, dictate via Flow:

> *"₹1,800 maximum total including parts."*

Tick both ack cards → **Save Resolved Term**. ("Gate-ready" preview confirms before saving.) Then stay in "Speak or type freely" and dictate each remaining term the same way — or switch back via the **Guided builder** toggle for tap inputs: *"Parts included within ₹1,800 maximum"* · *"No granite cutting without separate customer approval"* · *"Prior customer approval required for any extra work."*

> "Notice: PakkaBol would not even accept vague wording. The gate checks the sentence first — same protection for every term."

## 2:15–2:40 — Voice confirmation (the trust moment)

Tap **1. Hand to Customer → Confirm** → 🎙 **Speak my confirmation** (this uses PakkaBol's pinned-language mic for the customer — Flow has no consent field) → say *"Yes"*. Then tap **2. Hand to Technician → Confirm** → speak *"हाँ"* in `hi-IN` (or tap Yes). Note: each confirmation prompt expires after 60 seconds — if it lapses, just tap the Hand-to-… button again.

> "Confirmation is spoken, forced-choice, and hash-bound. Change one word now and both confirmations die instantly — try me."

(Only do the edit-demo if time; otherwise state it.)

## 2:40–3:00 — Verified card + Wispr close

Tap **Share on WhatsApp** / show the stamped card:

> "Wispr Flow captured what India said. PakkaBol made sure India agreed — same words, same meaning, both languages, locked until it matched. Same number should never mean two different jobs."

---

## Backup ladder (never debug live)

1. Flow shortcut/language fails → PakkaBol **Speak** buttons (browser mic), same words
2. Mic permission fails → **Play customer/technician clip** (real TE/KN audio) or type
3. Everything fails → **▶ Run Guided Demo** (or reload with `?demo=1`) and narrate over it
4. Keep talking through every switch — judges forgive fallbacks, not silence

## Judge Q&A crib sheet

- **"Did you integrate Wispr Flow's API?"** (honest) "Flow is the system dictation layer — it works in every PakkaBol field by design, which you just saw live. PakkaBol is the agreement layer on top: extraction, comparison, and a deterministic gate. Plus our own mic/clip fallbacks so the demo never breaks."
- **"Isn't this translation + an LLM?"** No LLM in the core. Deterministic engine, 189 tests including adversarial false-agreement traps. Same input → same verdict.
- **"Most users can't read?"** No-Read Mode + 🔊 Listen everywhere + spoken yes/no confirmation; helper only sets languages for 30 seconds.
- **"What if transcription is wrong?"** Editable transcript, evidence quotes, and the gate rejects unclear wording — a Flow/browser mis-hearing can never silently become a false agreement.
- **"Legal contract?"** No — a spoken-clarity record, documented honestly. It prevents misunderstandings; it doesn't fake identity.
- **"Offline?"** Core engine local; bundled TE/KN/HI clips + typed paths work offline. Wispr Flow and the browser mic both need internet (their speech services) — PakkaBol never *requires* either.
- **"What if he later says 'I never said that'?"** Ambient Mode records locally on this device only (never uploaded, no LLM hears it): spoken recording-consent first, then per-turn segments sealed with a SHA-256 manifest. Tap any segment to play the actual voice; download audio + manifest, or delete everything. Tampering breaks the hash.
- **"Users forget to tap / speak naturally?"** Ambient Conversation: one tap starts continuous capture at the *job's beginning* (not mid-argument), silence ends turns, app voice-prompts the next party and switches language automatically. Segments assign by speech script with turn-order fallback — a suggestion only; spoken readback + voice consent remain the authority before unlock.
- **"Why does this matter to Wispr?"** Flow owns voice capture; whoever owns *verified* voice agreements owns the trust layer for India's verbal economy — repairs today, khata, rentals and wage work next. *"Flow captures what India says. PakkaBol makes sure India agreed."*
