import type { MeanRow } from '../../../accept/tenRunRows';
import { retreatTarget } from './targets';
export const meanRows: readonly MeanRow[] = [
  { id: retreatTarget.id, clause: 'mean actual HP lost during retreat over seeds 1–10', target: retreatTarget.damageHp,
    replaces: [],
    read: run => ({ value: run.observation?.l6RetreatDamage ?? null }) },
  { id: retreatTarget.id, clause: 'mean attacks on followers per minute during retreat over seeds 1–10', target: retreatTarget.followerPerMinute,
    replaces: [],
    read: run => ({ value: run.threat?.phases.find(row => row.key === retreatTarget.window)?.groupAttacksPerMinute ?? null }) },
  // Orchestrator 2026-12-17: the 1.5/min player floor is a mean over seeds 1–10, like the follower rows; one quiet seed-1
  // route (first attack 60 s) is not a lost threat (main has the same tail on seeds 4 and 9).
  { id: retreatTarget.id, clause: 'mean attacks on the player per minute during retreat over seeds 1–10', target: retreatTarget.playerPerMinute,
    replaces: [],
    read: run => ({ value: run.threat?.phases.find(row => row.key === retreatTarget.window)?.attacksPerMinute ?? null }) },
];
