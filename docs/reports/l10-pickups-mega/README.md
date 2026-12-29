# l10-pickups-mega (Opus lane, 2026-11-29)

Verify: `QA_ACCEPT_ROOT=test-results/accept-l10 npm run qa:accept -- --level L10 --skip-browser` (both tiers), `tools/qa/threat-audit.ts --levels L10` (only PARTIAL_LEVEL_SELECTION).

| Row / clause | low before → after | high before → after |
|---|---|---|
| G-10 L10 story finds, worst collection distance (complete) | 4.48 m FAIL → 1.48 m PASS | 4.50 m FAIL → 1.48 m PASS |
| G-10 (stationary) | 4.48 m FAIL → 1.48 m PASS | 4.48 m FAIL → 1.48 m PASS |
| L10-05 crash-site machete fixture | FAIL → PASS (5.02 m, collected tick 51 at 1.44 m) | FAIL → PASS |
| L10-02 walk Mega immunity incl. direct rockets | 1780/3000 FAIL → unchanged (see below) | same |

## Causes / fixes
- **G-10:** `LevelTenEncounters` spawned the four non-machete story finds with `reachM: 4.5` (bot waypoint tolerance workaround). Now `reachM: 1.5` for all five. `LevelTenBot` now passes a weapon waypoint only when the find is in the rack (or within 0.8 m of the live pickup) and walks to the live pickup position. No shared pickup code changed; other levels' G-10 receipts had no violation (checked all L1–L9 complete/stationary receipts).
- **L10-05:** checker misread. All game values passed; only `beforePickup` failed because it required every rack id to be `weapon.fists`, while the unarmed loadout is LEFT fists / RIGHT kick (Combat empty-side fallback; tests/engine/save-progression.test.ts expectedBase; L9-08 already reads it this way since 726e0c61). Fixture now accepts fists or kick.
- **L10-02 immunity: not changed, clause mis-measured.** The fixture expects zero HP loss before the cure, but the game implements PO 2026-11-12 "Make it so I can hurt it, but it recovers very fast, so I cannot kill it" and the PO 2026-11-20 headroom² falloff (src/data/megaAlpha.ts, Damage.damageAmount). Probe: 20 direct rockets 3000 → 1780, +200 × 99999 bullets → 1500 (= 0.5 floor, never lower, alive), 15 s without hits → 3000. Row text says "cannot be killed", which holds. Needs a PO/orchestrator decision on the clause (e.g. "never below floor, alive, full regen"), not a game change.

## Side effects (bot route divergence, deterministic seed 1)
- L10-03 route duration: low 1219 → 1144 s (now PASS), high 1242 → 1544 s (still FAIL; the extra time is all in destroyed-corridor 240 → 524 s, which has no pickups — chaotic divergence).
- L10-02 close Mega sections: complete 4/4 unchanged PASS; high/stationary (not the required policy) 3 → 2.
- L10-04 concurrent bound 43/68 → 41/67 (still FAIL, unrelated).
