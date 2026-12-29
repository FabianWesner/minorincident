# L1 delivery speech bubble (lane/l1-delivery-bubble, 2026-12-16)

PO: "After I delivered the package, there was a speech bubble, but only visible for a fraction of a second. I couldn't read what it says."

## Cause
- L1 story beats lock input, and **any press** (key, click, move stick, E) during a beat sets `storyLock.skip`. `L1Story.update` then completes the bubble the next tick (`l1.say.until = tick`). The HUD faded it out over 15 ticks. Native repro: a W press 0.4 s into the technician's line `…The sample. They have been waiting for this. Thanks. Don't hang around.` set the sim record to `2824..2849`, so it was on screen for about 0.65 s instead of 6 s.
- Same mechanism: the depot clerk line (`Morning! Cold-chain, handle with care.`) was cut to 1 tick by the bot's own press. It also falls inside the pickup beat, which hides the HUD (`cinematic-ui`), so on the baseline build the browser **never** drew it (two real-input runs, 0 frames).
- Shared: L2 shouts last 1.9 s and three of them overlap within 3 s (each replaced the last). L6 lines last 4.5 s, and the 67-character treatment line needs 5.7 s. Mission subtitles: 76 of 162 radio lines are shorter than their reading time (L1 radio 4 s, for example `L1.bang` needs 9.6 s, and L4/L6/L7 briefings need 11 to 15 s against 5 s).

## Fix (presentation only, no sim change)
- `src/ui/readableLines.ts` `ReadableLines`: each line stays on screen for at least `readingTicks(text)` (the shared kit formula `max(2.5 s, 1 s + 70 ms/char)`, which moved from L1Story unchanged). A line said while another one is still unread waits in a short queue (at most 3). A line first drawn late, for example after a story beat hid the HUD, gets its full reading time from the moment it shows. Once the sim moves on, a line held longer by the sim gets only its reading time.
- Used by the story bubble (Hud, all levels with `story.bubble`) and by mission subtitles (MissionUI).
- The sim records, the skip rule and the beat timing are unchanged, so no fingerprint re-record is needed.

## Evidence
- `PLAYTEST_BUBBLE_TRACE=1 [PLAYTEST_BUBBLE_PRESS=click|KeyW]` logs each bubble's text, ticks and real ms on screen, plus the sim record right after the press.
- Baseline (main), real input, L1 high: handover line 6283 ms (the bot's key presses did not register as skip edges there), clerk line never drawn.
- Fix, real input with a click 0.4 s in: clerk line, sim record cut to 24 ticks (`1457..1481`), drawn for **3918 ms** / 234 ticks. Frame strip: `pickup-strip.jpg`.
- Unit/contract test: `tests/engine/readable-lines.test.ts` (7 tests).

## Browser QA needed
- L1, high then low, zoom 1 and 1.5: deliver at the Annex and click/press during the technician's line. It must stay readable (about 6 s), and the bubble must not hang over the next scene.
- L1 depot pickup: the clerk line must show after the beat.
- L2 doors (crew/glass shouts, about 0.2 to 3 s after the doors): each shout is readable, and the queue does not lag noticeably behind the action.
- L4/L6/L7 briefing subtitles and the L1 `L1.bang` radio line stay up for their reading time, and the next radio line waits.

## Open
- Story beats with `hideHud` hide the story bubble itself (the HUD root). A line said during a beat that lasts longer than the line is lost. A follow-up could keep the bubble visible under `cinematic-ui`.
- The handover press cut was reproduced natively, not in the browser: the playtest driver's own input kept `storyHeld` true, so no fresh edge arrived.
