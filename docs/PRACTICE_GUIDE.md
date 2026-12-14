# PakkaBol — Practice Guide (today's rehearsal page)

**Goal for today:** run the full 3-minute Wispr Flow demo twice without stopping, plus survive judge curveballs.
**Winning line (repeat it):** *"Wispr Flow captures what India says. PakkaBol makes sure India actually agreed."*

---

## Part A — Start the server (exact steps)

Type each line **alone**, no extra words after commands.

**Option 1 — Docker (recommended, same as judges):**

```bash
cd "/Users/dileep/.gemini/antigravity/scratch/pakkabol"
docker compose up --build
```

- First build takes ~1 minute. When you see the app prompt, open **http://localhost:3000** in Chrome.
- The command keeps running in foreground (that's normal). Stop it with `Ctrl+C`.
- Background variant: `docker compose up --build -d` … stop with `docker compose down`
- If Docker says *"failed to connect to the docker API"* on this Mac, start the VM first: `colima start` then retry.

**Verify it's alive (optional):** open a second terminal tab:

```bash
curl http://localhost:3000/healthz
```

Expected answer: `ok`

**Option 2 — Dev mode (only if Docker is unavailable):**

```bash
cd "/Users/dileep/.gemini/antigravity/scratch/pakkabol"
npm install
npm run dev
```

Needs **Node 22** (`node -v` should show v22.x). Then open http://localhost:3000.

**Reset between practice runs:** click **Start Over** in the app. (This clears the current agreement; verified history stays until you Clear history — reload a history card only in Drill 8.)

---

## Part B — Room setup checklist (5 minutes, every practice session)

- [ ] Chrome (not Safari/Firefox) at http://localhost:3000, window maximised, notifications on silent
- [ ] Mic permission allowed for localhost (Chrome address-bar mic icon)
- [ ] **Wispr Flow test:** click the Customer box, press your Flow shortcut, say *"testing one two"* — text must appear. Do this *before* judges arrive, not during
- [ ] Open **Voice Diagnostics** (card on the page) → run the 5-second mic test for `en-IN` and `hi-IN` → tick *Quality Passed* **only** if a clear transcript came back
- [ ] Speaker volume UP — the 🔊 Listen / No-Read auto-speech must be audible in the room
- [ ] Projector mode OFF (turn ON only if judges are far away)
- [ ] Phone/laptop charged, backup plan ready (browser Speak buttons + clips + Guided Demo)

---

## Part C — The winning 3-minute route (memorise this order)

Full narration is in `docs/DEMO_SCRIPT.md`. The skeleton:

| Time | Action | Proof judges see |
|---|---|---|
| 0:00 | Hook story, no touching | Problem understood in 20 seconds |
| 0:20 | **Wispr Flow dictates Customer (English)** into the box | Flow = voice capture, live |
| 0:50 | **Wispr Flow dictates Technician (Hindi)** — set selector `hi-IN` first | Cross-language, 4 conflicts show |
| 1:20 | **🔊 Listen** + 10-sec **No-Read Mode** | Illiterate users covered |
| 1:45 | Resolve: dictate price via Flow, tick both acks, save; repeat/builder for rest | Gate-ready preview blocks vague wording |
| 2:15 | **Spoken confirmation**: 🎙 Speak → "Yes", then "हाँ" | Voice consent, hash-bound |
| 2:40 | **Hear status / Share on WhatsApp** the stamped card | Output ready to send |

**Wispr Flow highlight moments — never skip these five sentences:**
1. Hook: *"…which I'll run by voice, with Wispr Flow."*
2. After customer dictation: *"Flow turned speech into text in one second. But text alone is not agreement."*
3. Language switch: *"Same app, second speaker, second language — Flow handles the voice, PakkaBol checks the meaning."*
4. Resolution dictation: *"Watch — I dictate the settlement the same way."*
5. Close: *"Wispr Flow captured what India said. PakkaBol made sure India agreed."*

---

## Part D — Drills with exact inputs (practice until boring)

For each drill: **Input → Expected result → Say this line → Fallback if it misbehaves.**

### Drill 1 — The frozen trap (baseline)
- **Do:** click **Load Demo Sample**
- **Expect:** Scope AGREED; Price / Parts / Granite / Extra-work all `CONFLICT`; gate `BLOCKED`; hero risk chip shows ₹1,500 at stake
- **Say:** *"Same ₹1,500 — opposite meanings. Job card locked."*
- **Fallback:** none needed (scripted data always works)

### Drill 2 — Full Flow route (the main demo)
- **Do:** Start Over → Customer `en-IN`: Flow-dictate *"Replace the leaking pipe. Don't cut the granite. Total ₹1,500 including parts. Ask me before any extra work."* → Technician selector `hi-IN`, switch Flow to Hindi, dictate *"मैं पाइप बदलूँगा। ग्रेनाइट काटना पड़ेगा। पंद्रह सौ केवल लेबर है। पुर्ज़े अलग लगेंगे। ज़रूरत पड़े तो बदल दूँगा।"*
- **Expect:** Scope AGREED, other four `CONFLICT`, gate `BLOCKED`
- **Then resolve:** free mode + Flow dictate *"₹1,800 maximum total including parts"* → tick both acks → Save. Dictate/builder the other three: *"Parts included within ₹1,800 maximum"* · *"No granite cutting without separate customer approval"* · *"Prior customer approval required for any extra work."* (Builder note: toggles seed from the technician's statement — e.g. it may start on "Labour only"; tap **Total incl. parts** + **Maximum ₹ cap** for the price term and always read the gate-ready preview sentence before saving.)
- **Then confirm:** Hand to Customer → 🎙 Speak → *"Yes"* → Hand to Technician → *"हाँ"* (60-second prompt window — if it expires, tap the Hand button again)
- **Expect:** `VERIFIED`, stamped card, share buttons appear
- **Fallback:** any dictation fails → use PakkaBol **Speak** buttons with the same words; consent fails → tap **Yes, confirm these exact terms**

### Drill 3 — Telugu ↔ Kannada clips (no mic needed)
- **Do:** **Cross-Lang Demo (TE ↔ KN)** → **Play customer clip (TE)** → **Play technician clip**
- **Expect:** real audio plays; Telugu customer (₹1,500 all-in) vs Kannada technician (₹1,500 labour + ₹800 gas) → `BLOCKED`, parts `CONFLICT`
- **Say:** *"No live mic at all — real bundled audio, same verification."*
- **Fallback:** if audio is blocked by the browser, transcripts still load instantly — narrate over them

### Drill 4 — Gallery traps (one tap each, group the contrasts)
Load each from **Scenario Gallery**, just show the badges + gate, don't resolve:
- **AC Service** → Price + Parts `CONFLICT` (same ₹2,000, gas disputed)
- **Ceiling Fan** → Extra-work `CONFLICT` ("if needed" wiring vs ask-first)
- **The Vague Job** → Price + Scope `AMBIGUOUS`, gate `NEEDS_CLARIFICATION` — *"vague can never become agreement"*
- **Self-Correction (Fast Path)** → ALL `AGREED` (₹1,500 revoked → ₹1,800) — *"when they truly agree, PakkaBol says so immediately; only spoken/tap confirmation remains"*
- **Say:** *"Six traps, one gate. Try to break it."* (pause — let a judge pick)

### Drill 5 — Illiterate / No-Read drill
- **Do:** Load Demo Sample → toggle **No-Read Mode (voice + pictures)** → tap **🔊 Hear status**, then **🔊 Listen** on the Price term → resolve one term by voice only (Speak Resolution) → confirm by voice
- **Expect:** everything auto-speaks in both languages; big ⛔/✅ visuals; paragraphs hidden; resolution mode is "Speak or type freely"
- **Say:** *"Helper reads. User listens. Same information, both channels — reading is never required."*
- **Fallback:** if no TTS voice on this machine, bundled TE/KN/HI clips play the questions and text shows on screen — keep narrating

### Drill 6 — Judge attacks (showpiece — practice these exact lines)
Type/paste these as the two statements; each must **fail to verify**:

| Attack | Customer input | Technician input | Expected |
|---|---|---|---|
| Cap trick | `Maximum ₹1,500 including labour. Parts are extra.` + pipe/no-granite/ask-first lines | `₹1,500 including labour. Parts are extra.` + same agreed lines | Price `CONFLICT` (cap ≠ fixed) |
| Gas addon | `Total ₹2,000 including parts.` + agreed lines | `₹2,000 total including parts. Gas extra, about ₹1,500.` + agreed lines | Price/Parts **not** AGREED |
| Hindi negation | `कुल मिलाकर ₹1500, पुर्जे शामिल नहीं।` + पाइप/ग्रेनाइट/पूछकर lines | `कुल मिलाकर पंद्रह सौ, पुर्जे शामिल।` + same agreed lines | Parts `CONFLICT` |
| Conditional scope | `May replace the tap if needed.` + agreed lines | same conditional line | Scope `UNCONFIRMED` |
| Consent waffle | (on an all-agreed job) Hand to Customer → 🎙 Speak → say **"yes maybe"** | — | **Rejected** as unclear; then say *"Yes"* → accepted |
| Contradictory settlement | Resolve price ₹1,800, then try parts *"within ₹9,999 maximum total"* | — | Preview turns red / save rejected |

**Say:** *"Attack it any way you like — the gate was built by trying to break it."*

### Drill 7 — Edit-after-verified (trust moment)
- **Do:** reach VERIFIED (Drill 2 or Guided Demo) → change any amount by ₹100 in a transcript
- **Expect:** gate re-locks instantly, share buttons vanish, confirmations invalidated
- **Say:** *"One changed word, both confirmations die. That's the whole product."*

### Drill 8 — History re-run
- **Do:** after any VERIFIED, **Start Over** → scroll to **Verified Job History** → **Re-run this job**
- **Expect:** gate returns to `VERIFIED` (stored hash-bound consents restored)
- **Say:** *"Saved on this device. Reload it any time."*

### Drill 10 — Ambient Conversation + Local Proof (one tap, natural speech)
- **Do:** set Customer `en-IN`, Technician `hi-IN` → scroll to **Ambient Conversation** → **Start conversation — tap once** (red REC pill appears at the bottom of the screen — no consent questions, capture just starts) → customer line *"Replace the leaking pipe. Don't cut the granite. Total ₹1,500 including parts. Ask me before any extra work."* (pause 2 sec → app auto-switches) → technician Hindi line *"मैं पाइप बदलूँगा। ग्रेनाइट काटना पड़ेगा। पंद्रह सौ केवल लेबर है। पुर्ज़े अलग लगेंगे। ज़रूरत पड़े तो बदल दूँगा।"* (pause) → **Stop conversation**
- **Expect:** recognizer switched en→hi→en automatically; segment log shows Customer + Technician segments "by script"; transcripts filled; comparison shows Scope AGREED + 4 CONFLICT; **Local Proof Recording** panel appears: *"Latest sealed session … SHA-256 …"* with 🔊 Play proof + ⬇ audio per segment, Download manifest, Delete; after reload the session persists under *Saved proof sessions*
- **Reload the page** → proof session still listed under *Saved proof sessions on this device* (IndexedDB) → **Load segments** works
- **Say:** *"One tap at the job's start, natural conversation after — and if anyone later says 'I never said that', we play their own voice back. Stored only on this phone, sealed with SHA-256, never uploaded."*
- **Fallback:** mic/ambient fails → two-mic Flow route (Drill 2) — Ambient is an add-on, never your only path. Start Over / loading a scenario stops ambient recording safely (the session seals on stop)

### Drill 11 — Universal Tap & Talk (one button routing)
- **Do:** tap the big 🎙 button at the top → ask *"How much is the price?"* (answers from the active job, **no recording starts** — check: no REC pill) → tap again → say *"Start a new kitchen repair recording"* (job auto-created from your words, REC pill appears, ambient capture begins) → tap Stop in Ambient → proof seals in the new job
- **Ambiguity test:** create two jobs with the same title, then say *"Continue the kitchen repair"* → app asks *"Did you mean X or Y? Say the name."* instead of guessing
- **Say:** *"One button: ask a question, start a recording, or continue a job — PakkaBol routes by intent, verifies the job, and never mixes conversations."*

### Drill 9 — Guided Demo (your safety net)
- **Do:** **▶ Run Guided Demo** (or reload page with `?demo=1`)
- **Expect:** narrated run to VERIFIED in well under a minute; card stamped `[Scripted demo — not a real customer agreement]`
- **Say:** *"Even with zero working microphones, the full story runs in twenty seconds."* — then continue with Drill 6 live if time permits

---

## Part E — Today's practice schedule (~2 hours)

1. **0:00–0:15 Setup:** Part A + B checks. Flow test sentence in an empty box.
2. **0:15–0:45 Drills 1–4** once through, slowly. Fix Flow language switching until it's muscle memory.
3. **0:45–1:15 Drills 5–8.** Especially Drill 6 consent-waffle — say *"yes maybe"* out loud and watch it reject.
4. **1:15–1:45 Two timed full runs** of Part C, screen-recorded on your phone. Time them. Anything over 3:00, cut a resolution term (builder taps are fastest).
5. **1:45–2:00 Q&A aloud:** read `docs/DEMO_SCRIPT.md` crib sheet answers out loud once. The Flow-API answer must be word-perfect: *"Flow is the dictation layer in every field — you saw it live. PakkaBol is the agreement layer on top."*

---

## Part F — Troubleshooting (in the room, in order)

| Symptom | Do this (don't debug) |
|---|---|
| Flow shortcut does nothing | Fallback: PakkaBol **Speak** button, same words. Move on. |
| Wrong language transcribed | Check selector *and* Flow language match the speaker; re-dictate once, else type it |
| Mic permission denied | **Play clip** buttons or type — scripted data is labelled, judges accept it |
| No spoken voice | Bundled clips play for TE/KN/HI exact lines; English fallback is on-screen text — keep narrating |
| Page blank / server died | `Ctrl+C` the terminal, re-run `docker compose up --build`, hard-refresh Chrome (`Cmd+Shift+R`) |
| Consent prompt expired | Tap **Hand to Customer/Technician** again — fresh 60-second prompt |
| Judge edits a word and gate locks | **Celebrate it** — that's Drill 7, your strongest moment. Re-resolve or reload the scenario |

**Golden rule:** never stop talking. Every fallback is already labelled in the app — switching loudly and confidently looks professional; silence looks broken.

---

## Part G — Submission checklist (verify before you sleep)

- [ ] `git push` done, GitHub repo public, latest CI run **green** (check the Actions tab)
- [ ] `PakkaBol_Pitch_Deck.pdf` is the latest version (no "Odisha", 189 tests)
- [ ] Backup demo video recorded (phone screen record of one full Drill 2 run)
- [ ] Demo machine: Chrome + Flow tested, diagnostics done, volume up
- [ ] This guide + `docs/DEMO_SCRIPT.md` open on a second device/screen

**Final line for the room:** *"Wispr Flow captured what India said. PakkaBol made sure India agreed."* — then stop talking and let the stamped card sit on screen.
