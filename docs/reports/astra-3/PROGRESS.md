# Astra 3

Based on local main e5c84e91a. Render work only.

## BIKE DONE

[Express courier cycle](express.jpg) in L1 on HIGH WebGL2 and LOW WebGPU. The flared bin has a narrow keel, a swept orange nose and a teal lid. A winged envelope on the lid repeats on both sides. The frame carries a tubular brace, a tapered chain guard, side rails, orange guards, larger lamp and high-contrast stand. Retained the existing pivot hierarchy, collision source, rider and parcel contacts. Both catalogue IDs passed validation at 12,556 / 4,624 / 1,720 triangles against 30,000 / 6,000 / 2,000. All four rider contract checks passed. The second parked capture moved the courier clear of the drive side for inspection. The lower rows use the normal follow camera.

## Civilian expressions

[Face strips](faces.jpg) show the same pedestrian with a nearby player on HIGH WebGL2 and LOW WebGPU. Scene Lab inspection close-up at zoom 1.5 with speech and fear flags staged separately. The former shader kept the idle jaw during dialogue and painted a disconnected second brow in panic. The revised shader follows the original arches and closes the lid across the full iris. Speaking civilians and human escorts use their dialogue cues. Syllables and brow accents have independent rhythms. Attack reactions override speech. The three remaining exact integer bits in the existing float carry brow state. No new streams, texture loads or draws. LOW still has softer painted eyes in close-up.

## Lagoon depth and drying

[Waterline and bank strip](shallows.jpg) from the L8 HIGH WebGPU inspection camera. Staged short advances across the lagoon at z = −32, then moved to the bank at x = 13. The lower row samples roughly 0.5, 1.7 and 4.4 seconds after exit. Checked HIGH WebGL2 separately at a lower angle. The old surface showed clear shoes through a constant half-transparent layer. Raised the lagoon from 29 to 39 cm and channels from 22 to 30 cm. The tracked wetness texture now also controls opacity around the legs, preserving the bed elsewhere. Darkened soaked lower garments with a three-second fade. Same pooled rings, splashes and audio outline. LOW retains rings only. No extra draw or simulation change.

## PO replay review

[Market and zoo crops](replays.jpg) from the two December 16 completion recordings, seed 1. Served the recorded 6cfd8e02 source and its matching changed assets in a temporary archive, then removed it. Used headless WebGL2 and the game's replay driver. Sampled at 600-input intervals and captured the market and selected zoo samples, including nearby entity snapshots. The samples cannot exclude a transient between captures.

- L2 4b0d8e5f at tick 4051. The physical east entrance is at x = −52.05. The recorded build drew its glass at −51.35, so two responders overlapped the old display while standing outside the shop. The [merged storefront correction](../astra-next/PROGRESS.md) aligns the glass to the entrance. Responders 19–21 were outside at x = −51.35, −50.37 and −51.39. Shoppers 48, 49 and 51 at x ≈ −53.30 carried woman-b, man-b and man-a. At tick 4651 all six crew members stood on the pavement. No evidence of swapped helmets.
- L8 f0b07187 through tick 50774. At tick 9974 the six dead runners 140–145 near the lawn reported suburban mom, bathrobe, jogger, worker, delivery and cashier variants. These are simulation labels. Outbreak dressing can change the drawn model. Checked the lion trail, monkey gate, gorilla exit and elephant yard. At tick 42974 the bodies by the fence still had distinct garments. The reported pile of green, untextured bodies did not reproduce. No roster or gameplay edits.

## Validation

Typecheck and changed-file ESLint passed. All 249 tests in 25 selected files passed, including architecture, rider contacts, resident expressions and the 40-actor wading pool. An older archive predating the navigation merge matched 44/60. Repeated the strict comparison against an isolated archive of the exact branch point e5c84e91a. All 60 cases matched and the two JSON outputs were byte-identical. Both revisions hit 14,400 ticks on L3 retry and L8/L10 complete and retry. Those runs establish parity only. Logs and JSON are in the external astra-3/validation archive.

The [L8 sedan](../astra-motion/parking.jpg) remains visually relocated outside the playable boundary. Its original solid is enclosed in the tunnel collider. Moving the collider would require gameplay ownership.

## Seated expression follow-up

[Seated civilian](passenger.jpg) on HIGH WebGL2 and LOW WebGPU. The Scene Lab harness loads a real VehicleOccupant at a fixed seat and stages a blink and a line of speech. At close range the LOW texture lost both eyes and the resting mouth. The directly skinned face also placed the brow above the crowd fit. The passenger shader now uses the original calm brow height and draws the fitted eyes and smile with the existing bind-space coordinates. No extra texture, vertex stream or draw.

Previously boarding froze the portrait code even when a passenger gestured through a line. Cars and coaches now update it independently of the seated pose, including when a coach reuses the same seat. At the L3 checkpoint the paired bench conversations alternate speakers every two seconds. This timing is visual only. The test samples a line twice at the same time and checks that the original portrait survives speaking and listening.

Rechecked typecheck, changed-file ESLint (zero errors, five existing function-length warnings in render-contracts) and 249 tests across 25 files including architecture. The strict run above predates this follow-up. Checked the full TypeScript simulation file list against the follow-up diff. None of the 1,333 files changed.
