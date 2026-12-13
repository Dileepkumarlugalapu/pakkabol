# PakkaBol — Finale Top-to-Bottom Checklist

*Source rules: Scaler × Wispr finale artifact (submissions, PPT structure, Round 1 4-min slots, Round 2 jury) + finale emails (criteria, logistics, FAQ). Checked against the live app on finale morning.*

**Core line:** *"Wispr Flow captures what India says. PakkaBol makes sure India actually agreed."*

---

## 1. Submissions (1:30–2:30 PM — Google Form shared at 1:30)

- [ ] GitHub link: `https://github.com/Dileepkumarlugalapu/pakkabol` (pushed, CI green)
- [ ] PPT: `PakkaBol_Pitch_Deck.pdf` (also `Pitch-Deck.pdf` on Desktop) — upload this file
- [ ] Live app link: **skip** (optional per rules — local live demo instead)
- [ ] Submit **before 2:30 PM**, screenshot the confirmation

## 2. Arrival & setup (Gate 6, check-in 7:45–8:00, code 14392)

- [ ] Ticket (RSVP email) + digital government photo ID + laptop/charger/headphones with mic
- [ ] Server up: `colima start` → `docker compose up --build -d` (or double-click Desktop `Start-PakkaBol.command`)
- [ ] Chrome at http://localhost:3000, mic allowed, volume up, notifications silent
- [ ] Wispr Flow Pro signed in; shortcut tested *inside* the Customer box
- [ ] Voice Diagnostics: open panel, 5s test en-IN + hi-IN, tick only on a real clear transcript
- [ ] Presenting: `Cmd+Ctrl+F` fullscreen when showing

## 3. Build window (mentors visit twice — use them)

- [ ] Visit 1: hand the keyboard to the mentor — off-script test is free reliability rehearsal; ask deck/demo feedback
- [ ] Freeze features; fix only crashes. One clean backup video recorded
- [ ] Visit 2: show fixes, rehearse the timed slot

## 4. Round 1 evaluation (4 min/team: 2–3 min live demo + Q&A, different mentor)

Exact order (`docs/DEMO_SCRIPT.md` has full wording):

1. Hook story (20 sec, hands off)
2. **Wispr Flow:** Customer English dictated → Technician selector `hi-IN`, Flow Hindi dictated → 4 CONFLICTs + BLOCKED shown
3. **🔊 Listen + No-Read Mode** 10 sec (illiterate proof)
4. Resolve by voice (Flow dictate price → acks → Save; builder/dictate rest)
5. **Voice consent:** 🎙 Speak → "Yes" → "हाँ" (60-sec window)
6. Verified card → WhatsApp share → close line
7. Invite the mentor to attack: edit a word (relocks), vague phrase (stays AMBIGUOUS), *"yes maybe"* consent (rejected)
8. Fallback ladder if anything fails: Flow → PakkaBol Speak → clips → ▶ Run Guided Demo. Never debug live, never go silent.

## 5. Rubric map — where each % is proven

**Round 1 (mentors):** Build depth 50% (deterministic engine, gate recomputation, SHA-256 consent, 202 tests CI-green — show the Actions tab) · Live reliability 20% (off-script use, guided/clip fallbacks) · Voice-first 15% (full duplex: Flow/mic in, spoken intervention/Listen/No-Read out, voice consent) · User fit 15% (illiterate doorstep user, multilingual, voice wins because hands are busy)

**Round 2 (Top 15, 6 min on stage incl. Q&A, 7 jury, each 0–10 × 4):** Problem/market 25% (specific user, weekly billing disputes, pilot wedge — honest targets, no fake TAM) · Edge/adoption 25% (recorders/chats/marketplaces verified *meaning* never; moat = trust gate + shop/RWA distribution) · Technical depth 25% (live product does the task by voice end-to-end) · Risks 25% (named risks + fallbacks + explicit unknowns — section 6)

**Special awards:** Best Use of Voice ← full duplex loop (strongest shot) · Best UX ← Lighthouse 1.0/1.0/1.0 + clean tested screens · Moonshot ← illiterate-first trust layer for India's verbal economy

## 6. Cons — what we don't have, what support unlocks, how we evolve

| Gap | Today (honest) | With support | Evolution path |
|---|---|---|---|
| No field user evidence yet | Pilot measurement plan in deck; demo scenarios from real dispute shapes | Shop/RWA pilot access via Scaler/Wispr mentors | Measure dispute frequency + repeat use; tune phrases from real speech |
| Noisy-home speech accuracy unmeasured | Editable text, gate rejects unclear, clips/Flow alternatives | Device fleet + consented field recordings | Benchmark STT per language; stronger readback loops |
| Single-button hands-free speaker separation not built | Two big mics + No-Read auto-speak; turn taps are the only friction | Speaker-embedding evaluation + compute budget | Silence turn-taking → voiceprint suggestion → spoken assignment readback (never silent on uncertainty) |
| Kannada native review pending | Labelled `PENDING_NATIVE_REVIEW` everywhere | Native speakers (campus/pilot shops) | Sign-off, then expand lexicon |
| No legal validation | Clarity record, explicitly not a contract | Legal review only if claims change | Stay scoped until reviewed |
| No hosted backend | Local-first, zero keys, offline-capable clips | Hosting/distribution credits post-pilot | Offline-first sync after pilot proof |

## 7. Ready answers (30 seconds each)

- **What are you building / problem / who / how?** PakkaBol verifies verbal repair agreements by voice. Two people speak in their own languages (Flow/mic); PakkaBol extracts price/parts/damage/permission from both, blocks on any mismatch quoting evidence, speaks the fix question in both languages, and unlocks a verified card only after both confirm by voice. For homeowners + independent technicians — especially illiterate, hands-busy users.
- **Language gap / translation?** We translate *meaning of the deal*, not general chat: EN/HI/TE/KN agreement terms become neutral commitments; questions and card come back in each person's language (amounts in native words). Speech→text is Flow/browser; meaning verification is PakkaBol.
- **Illiterate users?** No-Read Mode: everything auto-spoken, big ✅/⛔/⚠️, 🔊 Listen per term, spoken yes/no consent. Helper sets languages once (30 sec).
- **Users forget to tap / two people speaking naturally?** Ambient Conversation mode: one tap starts continuous capture, silence ends each turn, app prompts the next party by voice and switches language automatically; segments assign by speech script (Telugu/Kannada/Devanagari/Latin) with turn-order fallback, always followed by spoken readback + voice consent before unlock. Honest limit: perfect diarization of similar voices in noise isn't claimed — the readback is the safety net.
- **Village money lenders who cheat?** Same pattern, bigger stakes: verbal loan, spoken interest/tenure, illiterate borrower, lender's word wins with no record. PakkaBol's repair vertical proves the pattern; lending is the first adjacent vertical and needs loan terms (principal/interest/tenure) in the schema — roadmap with pilot measurement, not claimed as built.
- **Wispr Flow API?** Honest: Flow is the system dictation layer in every field (shown live); PakkaBol is the agreement layer on top, plus own mic/clip fallbacks.
- **Not just an LLM/chatbot?** No LLM in the core. Deterministic, 202 tests, tamper-proof gate (recomputes + SHA-256). Same input → same verdict.
- **Offline/API cost?** Core local, zero keys; bundled TE/KN/HI clips + typed paths offline. Flow/browser mic need internet — disclosed, never required.
- **Legal?** Clarity record, not a contract or identity proof — by design.

## 8. Close-out checklist

- [ ] Form submitted + screenshot saved
- [ ] `git push` final state, CI green on GitHub Actions
- [ ] Backup demo video on phone
- [ ] Laptop charged, charger in bag, cable coiled
- [ ] Stay to awards (8 PM close): prizes, Singapore trip (top team), special awards, mystery prize for all

**Win conditions today:** submit on time · complete the core task live inside the slot · name Wispr Flow at the five highlight moments · show No-Read/Listen for illiterate users · invite one attack and survive it · answer risks straight (including unknowns).
