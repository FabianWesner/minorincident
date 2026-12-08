import type { MeanRow } from '../../../accept/tenRunRows';
import { retreatTarget } from './targets';
export const meanRows: readonly MeanRow[] = [
  { id: retreatTarget.id, clause: 'mean actual HP lost during retreat over seeds 1–10', target: retreatTarget.damageHp,
    replaces: ['mean actual HP lost during retreat over seeds 1–10'],
    read: run => ({ value: run.observation?.l6RetreatDamage ?? null }) },
  { id: retreatTarget.id, clause: 'mean attacks on followers per minute during retreat over seeds 1–10', target: retreatTarget.followerPerMinute,
    replaces: ['mean attacks on followers per minute during retreat over seeds 1–10'],
    read: run => ({ value: run.threat?.phases.find(row => row.key === retreatTarget.window)?.groupAttacksPerMinute ?? null }) },
];
