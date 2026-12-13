# PakkaBol — Round 3 Live Pitch & Demo Script (Wispr Flow-led, 3:00 max)

**Setup (before judges arrive):** App already running (see `docs/PRACTICE_GUIDE.md`). Wispr Flow installed/tested — know your shortcut. Chrome open, mic allowed, Projector OFF, volume up. Open **Voice Diagnostics**, run the 5-second test for `en-IN` + `hi-IN`, tick *Quality Passed* only on a real clear transcript. **Fallbacks ready, not shown unless needed:** PakkaBol Speak buttons, bundled clips, ▶ Run Guided Demo.

**Core line (opening + closing):** *"Wispr Flow captures what India says. PakkaBol makes sure India actually agreed."*

---

## 0:00–0:25 — Hook: the ₹10 lakh contractor story (your words, polished)

> "Let me give you a real-life example. I'm building a house, and I give a contractor ₹10 lakhs for the whole work. Later, during construction, he asks for 2–3 lakhs extra — for this material, for that material. The work is already done, so I have no choice: pay extra, or fight.
>
> This is the problem PakkaBol solves. In India most deals are verbal, nothing is written — and the same pattern runs village money lending: a spoken loan, spoken interest, and the lender's word wins because the borrower has no record. PakkaBol records the two-way agreement *before* work starts — by voice, in both people's languages."

## 0:25–0:50 — Customer speaks English via Wispr Flow

Click Customer box (`en-IN`), press Flow shortcut, dictate:

> *"Replace the leaking pipe. Don't cut the granite. Total ₹1,500 including parts. Ask me before any extra work."*

> "Flow turned speech into text in one second. But text alone is not agreement — now the other side."

## 0:50–1:15 — Technician speaks Hindi via Wispr Flow

Set Technician selector `hi-IN`, switch Flow to Hindi, click Technician box, dictate:

> *"मैं पाइप बदलूँगा। ग्रेनाइट काटना पड़ेगा। पंद्रह सौ केवल लेबर है। पुर्ज़े अलग लगेंगे। ज़रूरत पड़े तो बदल दूँगा।"*

Scroll to Comparison:

> "Same ₹1,500. PakkaBol blocks it on **price, parts, granite and extra-work** — quoting each person's exact words. This is the argument, caught *before* it happens."

## 1:15–1:35 — Read + tap-to-speak + No-Read (illiterate moment)

Tap **🔊 Listen** on Price → toggle **No-Read Mode** for 10 seconds:

> "Most doorstep users cannot read. Helper reads the screen, the user taps Listen and hears the same thing in his own language. In No-Read Mode everything auto-speaks — even 'Stop, do not start work yet.' Confirmation is spoken yes/no."

Toggle No-Read off.

## 1:35–1:55 — Ambient + proof (the natural-argument answer) — showpiece

Point at **Ambient Conversation** panel (run live only if you practiced it in the room; otherwise show the sealed panel and narrate):

> "Mentors ask: arguments happen naturally — nobody presses a button mid-fight. Correct. So capture starts at the *job's beginning*: one tap, passive recording, turns auto-detected by silence, language switched automatically. And if he later says 'I never said that' — we play his own voice back: every segment is sealed with SHA-256, stored only on this phone, never uploaded. No cloud AI hears this conversation."

## 1:55–2:20 — Resolve by voice (Flow) + builder

Free mode → Flow-dictate price *"₹1,800 maximum total including parts"* → tick both acks → **Save Resolved Term**. Dictate/builder the rest: *"Parts included within ₹1,800 maximum"* · *"No granite cutting without separate customer approval"* · *"Prior customer approval required for any extra work."*

> "Notice: PakkaBol won't even accept vague wording — the gate checks the sentence first. Try saying 'we'll see' — it stays AMBIGUOUS forever."

## 2:20–2:45 — Voice confirmation (the trust moment)

**1. Hand to Customer → Confirm** → 🎙 Speak → *"Yes"* (PakkaBol pinned mic — Flow has no consent field) → **2. Hand to Technician → Confirm** → *"हाँ"*. Prompt expires in 60 seconds; re-tap Hand button if it lapses.

> "Spoken, forced-choice, hash-bound. Change one word now and both confirmations die instantly — try me."

## 2:45–3:00 — Verified card + Wispr close

Show stamped card → **Share on WhatsApp**:

> "Wispr Flow captured what India said. PakkaBol made sure India agreed — same words, same meaning, both languages, locked until it matched. Same number should never mean two different jobs."

---

## Backup ladder (never debug live)

1. Flow fails → PakkaBol **Speak** buttons, same words
2. Mic fails → **Play customer/technician clip** or type/paste
3. Ambient fails → two-mic route above (it's the primary path anyway)
4. Everything fails → **▶ Run Guided Demo** (`?demo=1`) narrated over it
5. Keep talking through every switch — judges forgive fallbacks, not silence

## Judge Q&A crib sheet

- **"What are you building / problem / who / how?"** PakkaBol: voice-first agreement checker for home repairs (then lending). Problem: verbal deals, same number different meaning, billing-time fights, illiterate + hands-busy users can't use written contracts. Who: homeowner + independent technician. How: both speak in own languages (Flow/mic) → five commitments extracted with evidence → bilingual spoken clarification → voice resolution → spoken consent → deterministic gate unlocks the WhatsApp card.
- **"Does it solve the language gap / translate?"** For the *agreement*, yes: EN/HI/TE/KN meaning becomes neutral commitments; questions/card return in each person's language (amounts in native words). Not general word-for-word chat translation — small talk simply yields no commitments.
- **"Did you integrate Wispr Flow's API?"** Honest: Flow is the system dictation layer in every field — shown live. PakkaBol is the agreement layer on top, plus own mic/clip fallbacks.
- **"Two people speaking naturally / forgetting to tap?"** Ambient Mode: one tap at job start, silence-segmented turns, auto language switching, script-based assignment + spoken readback correction. Perfect diarization of similar voices in noise is *not* claimed — readback + consent are the authority.
- **"I never said that" / proof / safety?** Local proof recording: one tap at job start with a visible REC indicator pinned at the bottom of the screen (real doorstep users won't stop for a consent ceremony — transparency instead), per-turn audio segments sealed with SHA-256 manifest in on-device IndexedDB, tap-to-play any segment, download or delete-all. Audio never uploaded; no LLM touches it. (Live transcription itself uses the browser vendor service — disclosed in-app.)
- **"Village money lenders?"** Same pattern, bigger stakes: verbal loan, spoken interest forgotten, lender's word wins. Repair is the proven vertical; lending needs principal/interest/tenure terms in the schema — roadmap with pilot measurement, not claimed as built.
- **"Isn't this translation + an LLM?"** No LLM in the core. Deterministic engine, 198 tests including adversarial false-VERIFIED traps. Same input → same verdict.
- **"Most users can't read?"** No-Read Mode + 🔊 Listen everywhere + spoken yes/no consent + Ambient one-tap capture; helper only sets languages (30 sec).
- **"What if transcription is wrong?"** Editable transcript, evidence quotes, gate rejects unclear wording — a mis-hearing can never silently become a false agreement.
- **"Legal contract?"** No — spoken-clarity record, documented honestly. Prevents misunderstandings; doesn't fake identity.
- **"Offline / API cost?"** Core local, zero keys; clips + typed paths offline. Flow/browser mic need internet — never required, never an API bill for the user.
- **"Why does this matter to Wispr?"** Flow owns voice capture; whoever owns *verified* voice agreements owns the trust layer for India's verbal economy — repairs today, khata and village lending next. *"Flow captures what India said. PakkaBol makes sure India agreed."*
