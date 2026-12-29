# l10-checkpoints (PO 2026-12-16, L10 build 6cfd8e02)

## Changes
1. **Pickups survive a death retry, every level** (`src/sim/missions/keptPickups.ts`, called from `Mission.event`). A ground weapon
   (`pickup.collected` with a real pickup id, no swap) patches the last reached checkpoint snapshot: the weapon joins the saved rack and
   the arsenal record, the collected ground entity leaves the snapshot. So "the pickup itself counts as a checkpoint" for the loadout,
   in every level; the live save (`levelResume.checkpoint`) carries the patched snapshot, so Continue keeps it too. Swaps (old weapon
   dropped) and scripted grants (`pickupId` 0: L2 axe, L3 handgun, L4 MG, hangar armory) keep the plain checkpoint rule; their level
   state is restored with the checkpoint. L10 never re-places a find the courier carries (the encounter ledger may predate its spawn).
   Items (`kind: 'item'`, e.g. the corgi toy) keep the old rule: they reappear at their spot.
   - Cause found: the restore itself worked (the shed molotov reappeared at the shed), but the fringe checkpoint (x 990) sits 175 m
     before the shed (x 1165, 1.5 m reach, off the road), so after a retry she ran on without it.
2. **Mega keeps hunting after a death** (`src/levels/L10/index.ts`, `megaIntroduction.ts`, `mega/constants.ts`).
   - A checkpoint captured before the Mega's introduction restored it as dormant with its 45 s introduction delay (it came back
     after 53 s). A Mega that was hunting at the death now re-enters after `retryIntroduceS` (2 s), off screen behind her.
   - A checkpoint captured while it hunts restored it ≥ 500 m back (s244 fairness); the road chase now uses `retryGapM` 75 m (the
     same off-screen distance as its entry), placed back along the authored trail (the nearest sparse node had put it 240 m back).
   - Finale (cure installed) keeps its 300 m console gap; a killed Mega stays dead (unchanged).
3. **Nail gun pin 5 s** (`catalog.ts` `pinS` 2 → 5; `data/infected.ts`). Measured cause of "like 1 second": half of the L10 route
   hunters are firefighter/armored with `nailPinS: 1`. Decision: every ordinary body (runner, sprinter, crawler, dog, firefighter,
   armored, hazmat, bloated) 5 s; brute and riot 2.5 s; Alpha 0.5 s (unchanged); the Mega ignores pins (unchanged, L10 lifecycle).
   Same values in every level. The pinned pose (stagger loop + nail at the feet) is keyed to the status expiry, so it lasts 5 s.
4. **Radar** (`src/ui/radarScale.ts`). Audit: the radar was already 30 m to the 44 % edge ring on every level and every zoom (Hud,
   follower, voice-sign, street sheet, L8 arena outline each had a private copy of 30/44). Now one module, guarded by
   `tests/shared/radar-scale.test.ts`. No behaviour change. What differs in L10 is the camera, not the radar: the road regions
   R1–R5 use a 1.3× wider base framing (PO 10-30 "Wider L10 camera"), the hangar rocket launcher allows the 2× long zoom, and L10
   has no street sheet under the pins (multi-district). PO decision needed if it still feels different: (a) the radar follows the
   level framing (39 m on the L10 road), or (b) L10 drops the wider road framing.

## Numbers (native, seed 1)
- Molotov: taken after `cure-fringe-mid` → death → restore: rack `fists, kick, molotov`; 0 molotov pickups on the ground, also after
  the shed chunk is resident again.
- Mega, checkpoint before its introduction: before 53 s until within 30 m (45 s dormant); after 10.25 s.
- Mega, checkpoint while it hunts: restored 75 m back (was ≥ 500 m), within 30 m after 11 s.
- Nail pin (one real nail, held in place): runner/sprinter/crawler/dog/firefighter/armored/hazmat/bloated 5.00 s (before 2.00 s,
  firefighter/armored/hazmat/bloated 1.00 s), brute/riot 2.50 s (1.00), Alpha 0.50 s.

## Tests
- New: `tests/levels/L10/retry-keeps.test.ts`, `tests/engine/kept-pickups.test.ts`, `tests/engine/nail-pin.test.ts`,
  `tests/shared/radar-scale.test.ts`.
- Focused run: tests/levels/L10, missions, save-progression, weapon-story, checkpoint-seam-owners, l10-actor-state, l10-lab-pursuit,
  combat + the new files: 18 files / 69 tests pass. `tsc` clean, eslint clean on changed files.
- `tests/shared/architecture/sim-seams.test.ts` fails with `+ "infected.director.request"`: the same failure on main a00fbf18d (not this lane).
- Fingerprints pending (nail pin and catalog are shared sim: L1–L10 hashes will change where a nail lands; L10 also for the retry).

## Browser QA needed
- L10 HIGH then LOW, zoom 1 and 1.5: take the shed molotov (1165, -12) after the fringe checkpoint, die → after the retry the
  molotov is in the rack (key/HUD slot), nothing lies at the shed. Same for the workshop nail gun (1397, 16).
- L10 road chase: let the Mega catch up (x ~1000), die → within ~15 s the Mega marker/ring returns from behind, it is never in frame
  when it reappears (no pop-in), and the boss keeps chasing.
- Any level with a nail gun (L10 workshop): nail a runner and a firefighter → it stands nailed (nail at the feet, stagger-sway pose)
  for 5 s, then chases; a brute about 2.5 s.
- L10 radar vs L1/L4 at zoom 1 and with the launcher's long zoom: confirm the PO's impression comes from the camera (see 4.).

## For the TEST phase (from `npm run test:changed -- --plan`)
- Vitest deferred: view-seams, mission-interactions (nightly), sim-seams, missions, invariants contract, actor-skins, asset-contract,
  world-systems, combat, save-progression, tick-fields (batch), l4-contact (batch), residency-owners, campaign (nightly),
  playtest-mount, l10-camera-framing, save-deferred, playtest-marker-ring.
- Full suite needed: yes. Architecture guards: yes. Fingerprint levels: L1–L10. Acceptance: levels whose fingerprints change.
