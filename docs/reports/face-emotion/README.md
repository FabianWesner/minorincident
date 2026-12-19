# Face emotions per figure (lane/face-emotion, 2026-12-19)

PO (verbatim): "have an Opus agent work on the face impressions, which should also be more flexible, more natural (but we keep our visual style), and less scripted. For all figures, each has it's own emotion at a time."

## What changed

- `src/render/characters/emotion/model.ts`: one `Emotion` per figure. Seven continuous moods (fear, pain, effort, alert, relief, grief, fatigue) with their own rise/fall rates, driven by cues the presenters already have: health and health drops (a drop is a hit), nearest living threat and the count within 4 m, grabbed/bitten, the sim's panic flag, attacking, aiming, running, carrying/escorting, talking, relief (hand-over, objective, rescue), an ally dying within 10 m, blasts. Temperament is seeded by entity id (nervous, stoic, temper, cheer, blink gap, resting lids and brow, asymmetry). Reactive layers: flinch on a hit, gasp on a threat onset, blast or nearby death, grunt when an attack starts, personal blinks (sometimes doubled, faster when alarmed), saccades pulled toward the threat when alert. A scare that passes (fear above 0.5, then no threat) leaves a short relief on its own. Death closes the eyes within 0.25 s and keeps them closed; a checkpoint retry reopens them. `guarded` (danger, pain, grief, grabbed, down, death) forbids any smile.
- `emotion/field.ts`: per-world memory: one Emotion per id (pruned after 10 s unused), a once-per-tick scan of living threats and person deaths, and explosion marks from read-only `explosion`/`combat.exploded` listeners.
- `emotion/faces.ts`: maps a face onto the existing renderers without new art: `courierChannels` (the courier skin's eight face uniforms, inside the authored preset ranges) and `packFace` (the shared portrait code: blink, glance, mouth, brow 0..7). Brow 0, the painted resting face, is the only code that can show the painted smile.
- `emotion/infected.ts` + `facialMotion.snarl`: infected hunger (drifting: slow chew), rage (hunting: wider, steadier snarl), pain (hit: gape), packed into the portrait code above bit 9. Without a mood the old beat is unchanged; the eye-glow flicker phase now reads only the portrait bits.
- Wiring: CourierPresenter (courier; weapon actions keep 45-70 % of their authored face on top), NpcView story/escort figures, CivilianPose crowd faces (now also fallen figures: eyes closed), VehicleOccupant passengers. The old per-clip `expressionCode` is gone.
- Fingerprints: `npx tsx tools/sim-runner/fingerprint.ts --levels L1,L6 --tiers high --jobs 1 --compare tests/fixtures/sim-fingerprint/base.json` → 6/6 identical.

## Coverage

| Figure                                                           | Face path                         | Emotion model                                 | Notes                                                                                                                |
| ---------------------------------------------------------------- | --------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Courier (female/male skin)                                       | `CourierFace` uniforms            | yes, full                                     | weapon action blend kept; living-layer blink kept                                                                    |
| Story NPCs, escorts, companions with a TRELLIS skin              | portrait code, `animateFace`      | yes                                           | down/dead escorts now get pain or closed eyes instead of the painted face                                            |
| Crowd civilians with `panicPanel` skins (most `skin.civilian-*`) | portrait code via instance tint.w | yes, LOD0 within 12 m, speakers and followers | unchanged gating; far figures keep the painted face                                                                  |
| Vehicle passengers                                               | portrait code                     | yes, calm + talking                           | own blink/saccade clocks                                                                                             |
| Crowd infected (instanced)                                       | `snarl` in the crowd material     | hunger/rage/pain                              | subtle: the painted snarl dominates                                                                                  |
| Turned residents (CivilianBatch, infected)                       | `snarl`                           | hunger/rage/pain                              |                                                                                                                      |
| L1 grove residents (`residentFace`, rigid feature bones)         | baked per clip in the pose atlas  | no                                            | features are baked into the pose palette per clip; would need runtime feature rows. Their panic override still runs. |
| Corgi                                                            | `CorgiFace` (alert/scared/growl)  | no change                                     | already reactive; not worth duplicating                                                                              |
| Other animals, Alphas, Mega                                      | no animated face                  | no                                            |                                                                                                                      |

## Budget

Node, this Mac, per frame (scan of 300 entities included): 1 face 4 µs, 20 faces 17 µs, 50 faces 41 µs, 100 faces 79 µs; 200 infected moods 85 µs; 100 faces + 200 infected 154-160 µs (0.9 % of a 16.7 ms frame, worst case). In play the face gate (LOD0, 12 m) keeps faces to roughly 5-20. No new draw calls, materials, attributes or textures; the only shader change is the snarl body (same graph shape, compiled at the same prewarm).

## Captures (WebGPU, high) and what the sheet shows

`sheet.jpg`, scenes `specs/scenes/face-*.json`:

- Courier row: calm (relaxed, profile); alarm at 3 m (slightly wider eye, small open mouth: weak difference from calm in profile); hurt (eyes squeezed, mouth open: clear); effort at swing start (eyes wide, mouth small; the knitted brows sit under the hair, so it reads more as alarm than effort); relief at the depot hand-over (smile: clear); death (eyes shut, no smile: clear).
- L6 D-SUBWAY at the first-person eye height (pose camera 1.32 m, not the live L6 level): woman and man both worried brows with open mouths, differing in mouth size and lids; in daylight the bystander 9 m from the infected smiles while the near ones gasp.
- Game camera zoom 0.5 (closest): faces are ~10 px; only mouth openings and closed eyes read there.
- Infected: hunger/rage difference is subtle at any distance.

## Browser QA needed

- L1-L4 at high and low, zoom 0.5 and 1: crowd faces near the courier during panic (no smile in danger, no frozen faces), bitten residents close their eyes when they go down and glow when they rise.
- L6 live first person (platform group, escort): faces at 1-2 m, talking mouths, fear when the first infected arrive.
- L9 cab: passenger faces while talking.
- Checked here: WebGL2 runs of face-courier-arc, face-crowd-close and face-infected-moods (0 console errors, faces match WebGPU) and low-tier runs of face-crowd-close and face-l6-eye (same faces).

## Open

- Courier effort/anger is hard to see under her fringe; a stronger mouth (teeth) would read better.
- Crowd portrait code has no channel for knitted brows or teeth; effort/anger on crowd faces only shows as a drawn neutral brow and an open mouth.
- `residentFace` grove residents keep clip-baked faces.
- Scripted relief cues (rescue, delivery) only reach the courier; other figures get the automatic relief after a passing scare.

## Follow-up (coordinator, same day)

- Smile gate: no smile while any living threat is within 25 m, while the figure panics or is grabbed, or for 20 s after a blast or a death nearby (`alarmRange`/`alarmHold` in model.ts). The painted resting smile is overridden: a guarded face always packs brow >= 1, which makes `animateFace` draw its own neutral mouth over the painted one. Line of sight is not tested (25 m covers the view at every zoom). Re-capture: the daylight bystander 9 m from the infected now shows worried brows and a closed drawn mouth instead of the smile on the sheet above.
- Courier effort: clenched jaw with teeth and squinted lids (lids -0.35 x effort, jaw 0.08 x effort); alarm keeps wide eyes and an open mouth. Unit tests cover both.
