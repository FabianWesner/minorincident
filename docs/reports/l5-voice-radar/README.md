# L5 voice signs on the radar (lane/l5-voice-radar, 2026-12-16)

PO (verbatim): "Make sure to show these voice signs on the radar for survivors. I think the third one is impossible to find right now if you do not know where it is."

## What changed
- Radar voice marks (`src/levels/L5/voiceSigns.ts` -> `SurvivorPanel.signs` -> `src/ui/VoiceSignRadar.ts`): a hidden survivor whose sign of life was heard keeps an amber ♪ mark at the rescue spot until found (or lost). It pulses (sound rings) while the call sounds; beyond the 30 m radar range it sits at the edge in its direction, slightly smaller. Derived from the checkpointed `cueAt`, so it survives checkpoint restores; no sim state added.
- Edge hint: after the first-rescue route (Mia, Okafor) is done, when no hidden survivor has been heard and nothing was heard or found for 40 s, the nearest unheard rescue spot shows a faint dashed ♪ at the radar edge (direction only).
- The old transient ♪ note is not drawn for L5 any more (the persistent mark pulses instead). Other levels unchanged.
- Cue line on screen appends the compass direction for L5 only: "Knocking from inside the pharmacy. (to the south)".
- Dale's cue names a landmark: "Someone is banging on metal inside the army truck on the plaza." (was "..., close by."). This is mission state text, so L5 fingerprints change from Dale's first cue on.

## Reachability (after the building-collision bake)
`tests/levels/L5/ring-reach.test.ts`: all five rescue rings are clear (0.35 m) and connected on the nav grid to Mia's ring; trapRescue reachable. The hiding places (`hideAt`) are inside solids by design (cover inside/behind: Rosa in the pharmacy back room etc.); rescue happens at the ring outside. Nothing is sealed.

Ring positions (x, z): Mia (-30.4, -44.4), Okafor (-33.5, -2.7), Dale (-4.4, 2.6), Sam (-45, 50), Rosa (58, 41.3).
Rosa is the isolated one: 73 m from the nearest other ring (Dale), far from the Metro (37.8, -78) leg and the first-rescue route; with the 25 m hearing radius a player who does not walk the south-east corner never hears her.

## Browser QA needed
- L5, `l5Aftermath.found: [mia, okafor]`, courier near (58, 24), HIGH then LOW, zoom 1 and 0.5: ♪ mark south on the radar, pulsing while the cue line shows; mark stays after the call ends; disappears when Rosa is found.
- Same, `heard: [rosa, sam]`, courier on the plaza (-4, -14): two edge marks (SE, SW) and Dale pulsing in range. Scenes: tests/scenes/catalog/l5-voice-radar-{near,far}.json.
- Real play: after Mia and Okafor, stand still 40 s away from everyone: faint dashed edge hint appears towards the nearest unheard survivor; touch UI sizes; colorblind UI (diamond shape).
- Scene Lab note: the dark dotted disc over the radar's NE quadrant in Scene Lab shots is MissionUI's `.mission-minimap` (hidden by `body.full-ui` in the game); not part of this change.
