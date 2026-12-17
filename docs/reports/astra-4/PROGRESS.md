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
