# ds-corgi-lure — Corgi Lure (`G`) pull, feedback and `?try=corgi-lure`

Base `2838ca188`. No push or deploy.

## Cause

Pressing `G` created a lure effect at the **courier's** feet with no companion target. Ordinary human infected did not
follow it: the old effect only emitted generic noise/hearing and the `noiseTarget` follow rule lived in the archetype
brain, so the human brain kept chasing/searching. There was also no check for an absent, hidden or riding corgi, so `G`
could take its cooldown while doing nothing.

## Fix

- **Lure ownership:** `Combat` delegates `G` to `src/sim/combat/corgiLure.ts`; `src/sim/npc/corgiLure.ts` resolves the
  available corgi (present, visible, on foot, not hiding). Without one, `G` is a no-op with no cooldown and the HUD tile
  is marked unavailable (`HudWeapons`).
- **Effect zone:** `ActionEffects` creates the lure zone at the corgi with `targetId` = corgi id, follows the corgi each
  tick and marks every live ordinary infected inside the 15 m radius with `noiseTarget` (and hearing lure for other
  listeners). Companion lure no longer emits generic noise; the corgi's bark is the cue.
- **Human brain:** new `lured` `HumanMode` in `src/sim/ai/infected/lure.ts` runs before chase/search/herd logic:
  - ordinary infected inside 15 m switch to `lured` immediately and run to the corgi at run speed, stopping in a crowd
    ring (~1.05 m centre gap) instead of attacking;
  - committed attacks (`state === 'attack'`) finish before the lure takes over; downed/rising, pinned, stunned, burning,
    scripted/authored, special-attack, emerging and hit-reaction bodies are not yanked into `lured`;
  - the previous intent (`lureMode`), target id and search memory are kept and restored on release, with the yaw snapped
    back toward the known target so chasing resumes immediately;
  - a courier hit or the courier standing within `1.2 m` releases that body to chase her; ally fire and go-to
    distractions do not overwrite a lure;
  - non-alpha archetypes (e.g. crawlers) keep their existing `followLure` rule; Alphas keep their existing follow-lure
    rule; Mega keeps its global pursuit/noise clearing and is never lured.
- **Corgi:** while its lure is live the corgi holds its spot, drops fights/fetch/contact work, is immune to damage and
  dog bites (`Companion.holdForLure`), barks on press and every 90 ticks (`corgi.sound` warning → bark sound + «Woof!»
  bubble), then follows again after expiry. Checkpoint restore discards the zone and clears any retained lure
  (`InfectedSystem.clearLures`, called from `Mission.restore`).
- **Visible feedback:** `Vfx` spawns a ground pulse ring at the authored 15 m radius (1.2 s wave pool shape 8) on the
  lure `combat.effect`; `LureMarkers` draws instanced amber downward pins over every active lured body (camera-scaled,
  visible in HIGH and LOW, kept visible even when optional VFX are off); `NpcView` plays the bark clip while luring.
- **Debug route:** `?try=corgi-lure` is resolved by the lazy registry `src/game/try/registry.ts` (future `?try=<id>`
  entries are dynamic imports). It loads an open-street scenario directly without menus, campaign read, preload or
  telemetry, with an invulnerable courier, a pinned corgi 4.5 m east of her and 12 mixed infected (3 near, 3 at 10 m,
  3 at 14 m, 3 at 18 m; 6 of the in-range bodies start chasing). `G` has no cooldown, `R` respawns the group, `T`
  toggles a persistent 15 m radius ring + disc, and a HUD line shows `Lured: n / 12`. Unknown ids boot the normal game.

## Validation

- **Engine** (`tests/engine/corgi-lure.test.ts`, 4 tests; fails on base): all ordinary infected within 15 m turn to
  `lured` within 30 ticks (0.5 s), bodies beyond 4 m close by > 0.5 m in that window, all in-range bodies crowd the
  corgi by 4 s with no hit on the 8 m-away courier, 18 m bodies stay out, each body resumes its pre-lure intent and
  target after 5 s (bodies that were chasing keep courier target 1); protected
  states (burning, pinned, downed, stunned, scripted) stay put and not lured; a courier hit or proximity clears the
  lure on that body while another stays lured; no/hidden/riding corgi costs no cooldown and the helper agrees.
  `tests/engine/combat.test.ts` `checkCorgiLure` updated for the no-corgi case.
- **Real levels** (`tests/levels/corgi-lure.test.ts`, L3/L5/L7, placed group around a corgi 8 m from the courier,
  seed 1, 240 ticks after `G`):

| Level | Reached corgi (≤ 3 m) | Lured now | Far 18 m bodies min distance | Courier hits | Corgi health / courage / state |
| --- | ---: | ---: | ---: | ---: | --- |
| L3 | 9 / 9 | 9 | 18.0 m | 0 | full / 100 / not hidden |
| L5 | 9 / 9 | 9 | 18.0 m | 0 | full / 100 / not hidden |
| L7 | 9 / 9 | 9 | 18.0 m | 0 | full / 100 / not hidden |

  L5 additionally restores its `outside` checkpoint mid-lure: the zone is gone, no body remains `lured`/`noiseTarget`
  to the companion, and a fresh placed pair is lured again within 1 s after `G`.
- **Browser E2E** (`tests/e2e/corgi-lure.spec.ts`, headless Chromium via `sh tools/e2e-lock.sh`, 1 worker): direct
  `?try=corgi-lure` boot with `.menus` hidden, HUD `0 / 12` → `9 / 12` at 1 s and 4 s → `0 / 12` after 5 s, `R` resets
  to `0 / 12`, `T` toggles the radius label, a second `G` right after `R` lures immediately (no cooldown), the
  `minor-incident.campaign` sentinel stays byte-identical, `mi.pid` is not written, and an unknown `?try=not-a-route`
  boots the normal `start-game` menu without the debug HUD.
- **Sheet:** `corgi-lure-sheet.jpg` (1601×976 + labels, 164 KB) is a 2×2 contact sheet of the four 1280×720 route
  captures: (top-left) before `G`, 12 mixed infected and the 15 m amber debug ring, `Lured: 0 / 12`; (top-right) 1 s
  after `G`, `Lured: 9 / 12`, amber pins over the lured bodies, «Woof!» bubble and the 18 m trio outside; (bottom-left)
  4 s after `G`, the in-range group (including the slow crawler pin) clustered at the corgi while the courier stays at
  100 HP; (bottom-right) after 5 s, `Lured: 0 / 12`, every pin gone, released bodies returned to normal targeting.
- **Checks:** `npm run typecheck`; `npm run lint:ratchet` (ok, 118 warnings = baseline; one pre-existing over-limit const
  in `tests/engine/combat.test.ts` was collapsed because base was already one warning over its 117 baseline); full
  `tests/engine` (111 files, 496 tests passed); `tests/levels/corgi-lure.test.ts`; `tests/shared` non-architecture files
  passed and all 13 `tests/shared/architecture` files passed when run one at a time (running them together timed out
  compiling the shared TS program, no assertion failure); `npm run build:qa`; E2E above (Playwright temp output
  removed). WebGL2 path was exercised headless; WebGPU was not checked manually.

## Open points

- The pulse ring is spawned once on press (1.2 s) and is visually overlapped by the debug route's persistent 15 m ring;
  in normal play only the pulse ring appears.
- Crawlers and other non-human ordinary archetypes use the existing follow-lure path (no `lured` brain mode); this is
  intentional to preserve their authored state machines.
- Real-level verification covers L3/L5/L7 as representative worlds; no per-level code was added, all ten levels share
  the same effect/companion/brain paths.
