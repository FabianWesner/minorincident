# Figure review, 17 December

## Motion

[Motion sheet](motion.jpg). Each comparison reads left to right with four samples per side. Batch 239 was sampled locally at f272dc2b8. The comparison starts on 42c529991 with the merged Astra 3 changes. Headless WebGL2, HIGH. Recorded 24-frame bot opening sequences at six ticks per frame, then isolated actions with the Scene Lab renderer. L5's opening went black in the paused capture, including retries. The substitute is Mia walking in the L5 Harbor Street scene. L6 and L9 preserve the authored first-person views. These are short samples, not full playthroughs.

Ten priority findings and fixes

1. A pedestrian reversing direction kicked out sideways. Pass actual travel into foot placement, shorten lateral support and limit a predicted airborne landing to leg reach.
2. Running adults held an extended split. Release the rear foot earlier.
3. Children used adult running cadence at speed. Scale the cadence ceiling with leg length as for fleeing.
4. A seated resident glided into the seat and stopped sharply. Ease the seat transfer both ways.
5. The courier backed away even with room at the APC. Limit retreat to the missing door clearance.
6. Routed entry used a fixed eastward velocity and an already elapsed entry clip. Differentiate the route and start the entry clock at the last waypoint.
7. Dismount compressed the whole body below the road. Keep compression in the crouch and apply it in reverse gear too.
8. Falls had an abrupt finish. Play the escort fall once before holding, relax the courier forearms and interpolate civilian reactions and infected collapse between ticks.
9. Zebra pawing jumped on a square wave and the stampede ran on a different clock from the feet. Ease the warning and use the gallop cycle for both.
10. The animal layer spent each frame's distance as a trot before the actual gait was selected. Share one cycle using the rig's contact gait, including biped flamingos and galloping dogs.

Additional observations. The courier and hero keep a stiff bat guard, the elderly walk has little wrist swing and the fleeing hand sometimes reads as a salute. A hard reversal still has a wide passing frame. Crawler, regular, brute, Mega, lion, dog, zebra, flamingo, elephant, gorilla and monkey were sampled in chase or attack and hit sequences. The clinging monkey left the crop and the large animals exceeded the tight framing. No conclusion on the monkey fall. The passenger boarding command failed in the APC fixture, so the complete entrance and exit comparison isolates the driver. The escort collapse fix is from code review. Corgi follow cadence is covered separately. Eleven boarding and resident tests passed.

## Story and infected faces

[Facial movement sheet](faces.jpg). Audited the ten level presentation bindings. L1 and L6 use actor bubbles, L2 combines bubbles and authored speakers, L3–5 and L8–10 resolve in-person lines, L7 exposes a follower alarm. Radio and narration without an actor remain silent on screen. Only the current non-lost alarm caller reacts. Staged sleepers, downed and rising figures skip the living expression code.

Scene Lab HIGH before and after plus LOW after, sampled four ticks apart. Injected the held gesture and speaker cues at the routine input for Mia and Marcus. A held story pose or non-idle bubble previously suppressed speech. The mouth now articulates while the authored gesture plays and cowering uses the frightened face. A bite still takes priority. A turned civilian and brute retained red eyes through the sequence. Infected crowd materials use snarl, and the civilian material selects it on dead skin. No change to those shaders. This covers shared paths and representative performances, not a replay of every line. All 11 resident tests passed.

## Corgi

[Corgi sheet](corgi.jpg). The old idle sniff and bow ended in a permanent sit. The companion now settles, lifts the right hind leg for a two-second scratch, rests and returns to sniffing. The other three paws keep their ground contacts. The sit initially tipped the muzzle too high so I lowered it on the second pass. Warnings interrupt resting. A scripted zero-delay sit stays seated.

A courier run left the dog trotting through 6 m/s on acceleration. Smoothed speed now chooses the gait, with gallop starting at 3.85 m/s and releasing at 3.25. Actual speed and distance drive the paw solver and both clips during a blend. In the follow fixture the first gallop moved from 1.48 s to 1.20 s. Peak cadence during acceleration fell from 3.93 to 3.46 cycles/s.

Sampled at 60 Hz on flat asphalt. In the 4.2–4.8 m/s band after catch-up, 101 moving samples held 3.46 cycles/s. The horizontal paw-to-plant error across 28 support samples and drift across five consecutive same-plant pairs were both below 1 mm. That measures the solver on this straight run, not every terrain or turn.

## Validation

Typecheck and changed-file ESLint passed. All 35 targeted tests passed. All 109 architecture tests passed in serial groups after a combined worker exited. Three heavy files ran separately with one fork and a 6144 MB heap.

The strict comparison CLI printed 0/60 because the baseline stores only the 30 HIGH cases and the runner also emits 30 LOW labels for those same simulations. Direct deep comparison of the saved rows against each baseline case matched all 2,068 ticks, core and full hashes, and all outcomes under both labels. No baseline edits. The existing timeouts are L3 retry and L8 and L10 complete and retry. Raw frames were removed after review.

## APC acceptance fixture and follow-up review

[Boarding and follow-up frames](boarding.jpg). Both Scene Lab passengers were directed to the driver's side door at (0.71, 2.025). The APC now admits passengers at the rear (-3.35, 0). Corrected both fixture approaches without changing the driver, timing, proximity checks or vehicle definition. The existing L8 APC acceptance script passed for the survivor and corgi on HIGH and LOW with zero page errors. HIGH probes sampled enter, seated, exit and removal at frames 132/192/216/270 for the survivor and 66/126/162/222 for the corgi. The closed bay hides passengers while seated.

The follow-up also shows the hero's bat carry, an infected monkey falling intact after a heavy hit before attachment, and the L5 campaign outside checkpoint walking and reversing into a run. The checkpoint bypasses the opening fade. The monkey's attached death remains a separate case. All new captures used the local candidate in headless WebGL2.

## Flee and grab follow-up

[Frame comparison](release.jpg) from headless WebGL2 HIGH. The civilian costume layer raised an already braced left arm a second time. Removing that extra rotation keeps the wrist below eye level on the sampled run while retaining the other arm's counter-swing.

The original monkey near the courier's head was above ground with grabUntil zero. The scripted hit there left health unchanged. To isolate death while attached, I set the Scene Lab actor's grab timer at tick 211, confirmed it was still grabbing at 221 and set its health to zero at 223 in the test session. By 225 the simulation had grounded it at y 0.7. The previous renderer jumped from above the head straight to the ground. Lowering the grab and tipping the body towards the courier brings the hands around the shoulders. The renderer now carries the last visible position into the fall and approaches the resting spot under gravity. The probe stages the transition and does not establish how often it happens in campaign play. The flight ends in the existing animal death clip. A regression test covers descent, landing and checkpoint restore.

Follow-up validation passed changed-file ESLint, typecheck, 58 targeted tests and all 109 architecture tests with one worker. Only render sources changed.
