# l10-radar (orchestrator decision 12-16, option a)

The radar covers the same share of the visible ground on every level. `src/ui/radarScale.ts` stays the single source: 30 m to the
44 % edge ring at the standard follow framing (zoom 1), multiplied by one input, the camera factor `View.groundWidthScale`
(follow radius x drive widening x tan(framing FOV / 2), relative to this viewport's default radius at the standard FOV).
Player zoom, the L10 road framing (1.3x → 39 m), the launcher's long zoom and the driving widening all scale it; portrait phones
keep 30 m at zoom 1 (their default radius is the reference). The factor is quantised to 0.01 per frame (no restyle jitter).
All layers use it: threats (and the weather-reveal range, 4/3 of the radar range), discoveries, objective/home/cue pins, followers,
voice signs, the street sheet (re-sized on factor change) and the L8 arena outline. The map's aria-label reports the live range.

Tests: `tests/shared/radar-scale.test.ts` (range : visible ground width identical for standard zoom 0.6/1/1.5, L10 road zoom 1/1.5,
L10 finale; L10 road = 39 m; no private 30/44 copies), plus L5 voice-signs, l10-camera-framing, follow-composition, weapon-story,
save-deferred, playtest-marker-ring: 24 tests pass. tsc and eslint clean. Render/UI only: no sim change, no fingerprints.

Note: `tools/playtest/eyes.ts` decodes the HUD route pin with a fixed 30/44; that pin is always hidden (Hud.updateMinimap), so it
does not matter.

## Browser QA needed
- L10 road (x 640–2800) HIGH, zoom 1: a red dot at the radar edge corresponds to a zombie about at the edge of the wide view; the
  street-free radar shows the same relative spacing as L1/L4 at zoom 1. Zoom out with the launcher: dots move towards the centre.
- L1 or L4 at zoom 1: the street sheet scrolls in step with the pins; zoom 0.6 and 1.5: the sheet scales with the dots.
- L8 arena fight: the yellow pen outline still frames the pen dots at zoom 1 and 1.5.
- L5 search: voice marks clamp to the edge beyond range at every zoom.
