# tools/diag: headless level diagnostics

One place for native (no browser) probes. Look here before writing a new probe; extend `cli.ts` instead of
copying a script per level.

## CLI (`npm run diag -- <command> --level LN ...`)

| Command                                                               | What it prints                                                                                                                                                          | Replaces                                                                           |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `probe [--seed 1] [--seconds 90] [--tier low\|high] [--every 10]`     | idle run: level/objective/checkpoint events, phase, player, infected and civilian counts, sim cost                                                                      | `tools/l3/probe.ts`, `tools/l4/probe.ts`, `tools/l4/where.ts`, `tools/l5/probe.ts` |
| `map [--step 2] [--bounds x0,x1,z0,z1] [--png out.png] [--scale 4]`   | ASCII (or PNG) walkability flood from the player start, every anchor reachable or not; PNG adds the level overlay from `overlays.ts` (L8: authored route, gates, walls) | `tools/l4/map.ts`, `tools/l5/map.ts`, `tools/qa/diag/l8-route-map.ts`              |
| `at --x X --z Z [--margin 0.9]`                                       | static colliders near a point (world coordinates)                                                                                                                       | `tools/l5/at.ts`                                                                   |
| `bot [--policy complete] [--seed 1] [--seconds N] [--tier low\|high]` | one shared-runner bot run (`runLevel`), the full `LevelReport`                                                                                                          | `tools/l2/probe.ts`, `tools/l5/trace.ts`                                           |
| `actor --id N --from T --to T [--policy complete] [--tier]`           | per-tick state, path and A\* calls of one infected actor                                                                                                                | `tools/qa/diag/l10-actor-trace.ts`                                                 |

Examples: `npm run diag -- map --level L8 --png /tmp/l8.png`, `npm run diag -- probe --level L4 --seconds 120 --tier low`.

## Level-specific probes

L4–L10 probes live under `tools/qa/acceptance/levels/LN/`; run the named TypeScript file from the repository root with
`node --import tsx/esm <path>`. Shared diagnostics stay here.

Older one-off probes were deleted on 2026-11-30 (cleanup wave 1); they remain in git history before that date.
