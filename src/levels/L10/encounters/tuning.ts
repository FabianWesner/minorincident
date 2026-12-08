/** Encounter slot sentinels, paced-wave bounds, assault clocks and roadblock groups. */
import { cure } from '../district';

/** A slot whose member died on a discarded retry timeline: consumed for the run, never re-spawned. Never a valid entity id. */
export const RETIRED_SLOT = -1;
/** Span the driveable district bounds on both sides of the road centre. */
export const roadblockHalfZ = Math.max(...cure.bounds.map(([, z]) => Math.abs(z - 95))) + 1;
/** Once-only farm groups own only their encounter, including an unseen straggler on exit. */
export const farmsteadGroups = [
  'farm-yard-stragglers',
  'broken-paddock-group',
  'orchard-fence-group',
  'service-yard-stragglers',
  'workshop-yard-group',
  'broken-fence-group',
  'field-edge-pair',
  'military-verge-group',
] as const;
function isFarmsteadHunter(playerX: number, slot: string | undefined): boolean {
  return (playerX >= 660 && playerX <= 1860) || farmsteadGroups.some(id => slot?.startsWith(`${id}:`));
}
/** Farm set pieces that admit as assault-style waves rather than one whole-cohort dump.
 * A full dump released 120 m ahead disengages at walk pace: the faster members rush the
 * release-time spot, the rest starve the shared path budget behind the farm buildings and
 * stand in `chase` until the courier passes them. Bounded waves keep every member near
 * her current position as one winnable fight that clears. */
export const pacedSetPieces = [
  'corn-field-horde',
  'farmhouse-defense',
  'shed-field-crossing',
  ...farmsteadGroups,
  'depot-alpha',
  'setpiece-quarantine-gate',
  'setpiece-propaganda-billboard',
  'setpiece-scarecrow-field',
  'setpiece-burning-convoy',
  'setpiece-dark-underpass',
  'setpiece-field-hospital',
] as const;
/** Members per paced wave; the remainder admits as its own final small wave. */
export const pacedWaveSize = 5;
/** A wave also opens once at most this many living members remain anywhere in the cohort. */
export const pacedWaveLiving = 2;
/** PO 2026-11-08 route budget: ordinary infected alive at once outside the finale assault. */
export const cureRouteBudget = 15;
/** Budget left free by cohort admissions for the farm scares and story beats that admit on their own clocks. */
export const cureBeatHeadroom = 2;
/** Replacement pressure tops up only to this many, so authored cohorts keep their headroom in the budget. */
export const curePressureBudget = 6;
/** PO 2026-11-30 ("Walking through an empty space without any fights"): a hunter this far behind the courier, out of frame,
 * has lost her for good (high/complete: 7-10 of the 13 budgeted bodies stood 110-270 m behind her in wander/attracted on the
 * whole farmstead, so the cohorts ahead deferred and 100 s passed without a contact). It wanders off into the fields and frees
 * its route-budget slot for the next authored group ahead; no corpse is touched. */
export const lostStragglerM = 110;
/** How far behind (along the route) and away from the courier a hunter counts as lost; the farmstead lets go much sooner. */
export function stragglerLimits(playerX: number, slot: string | undefined): { behind: number; away: number } {
  return isFarmsteadHunter(playerX, slot) ? { behind: 0, away: 18 } : { behind: 40, away: lostStragglerM };
}
/** The charge gets a fresh escalation beat every four seconds. */
export const assaultWavePeriod = 240;
/** The staged opening cohort gets one full half-minute to meet the courier before charging. */
export const prechargeAssaultDelay = 1800;
/** The set-piece roadblocks: a closed gate holds the lane until the cohort is down. */
export const roadblockGroups: readonly string[] = [
  'setpiece-quarantine-gate',
  'setpiece-burning-convoy',
  'setpiece-dark-underpass',
  'setpiece-field-hospital',
];
