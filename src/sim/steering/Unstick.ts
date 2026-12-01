/**
 * Unstick service (wave 3 lane B, P1 scaffold): the one place that knows how an actor gets out of a spot it cannot
 * route from. P1 is behaviour-neutral, so today's routines stay where they run and keep their own order and
 * conditions; this module names them as strategies per stuck reason, in the order each actor kind tries them, and holds
 * the policy/reason types the steering flip (F4, `tryEscape`/`relocateClear`) wires every caller to.
 * Level packages keep only *when* to recover (L8 unjamBoarding/unjamEscort, L7 Departure recover, L8 boss-arena
 * recover, L5 teleport, VehicleBody.clearStuck/recoverFlip); they become callers of this service in F4.
 */
import type { EntitySnapshot } from '../world/types';

type Point = { x: number; z: number };

export type StuckReason = 'no-cell' | 'no-route' | 'no-progress' | 'wide-pocket' | 'contact-held' | 'corpse';

/** What Unstick may do for one actor (F4). */
export interface UnstickPolicy {
  /** escapeCell walk (never teleports). */
  walkOut?: boolean;
  sweptStep?: boolean;
  /** Swept local path round a large corpse (`steering/corpseDetour.ts`). */
  corpseDetour?: boolean;
  /** Companion: courier trail. */
  trail?: (e: EntitySnapshot) => Point | null;
  /** Last resort, SolidRegistry.relocate. */
  relocate?: { maxM: number; offscreenOnly: boolean; writer: string };
}

export type ActorKind = 'human-infected' | 'archetype-infected' | 'follower' | 'companion' | 'player';

export interface UnstickStrategy {
  /** Today's routine (file:function). */
  readonly routine: string;
  readonly reason: StuckReason;
  readonly actors: readonly ActorKind[];
  /** Trigger condition as implemented today. */
  readonly when: string;
  /** Moves the body without walking (relocation). */
  readonly relocates: boolean;
}

/** Today's 14 routines, in the order each actor kind tries them within a tick. */
export const unstickStrategies: readonly UnstickStrategy[] = [
  {
    routine: 'steering/route.ts:walkOutOfPocket',
    reason: 'no-cell',
    actors: ['human-infected'],
    when: 'brain.escapeUntil > tick (set by noRoute)',
    relocates: false,
  },
  {
    routine: 'steering/route.ts:watchStuck',
    reason: 'no-progress',
    actors: ['human-infected'],
    when: '45/90-tick windows, < 0.35 m progress, 2 strikes',
    relocates: false,
  },
  {
    routine: 'steering/route.ts:noRoute',
    reason: 'no-route',
    actors: ['human-infected'],
    when: 'route search failed: back-off 30 + id%15 ticks, escapeCell (radius*0.6, range 6/8)',
    relocates: false,
  },
  {
    routine: 'steering/route.ts:giveUp',
    reason: 'no-progress',
    actors: ['human-infected'],
    when: 'chase without progress: switch to search (brain part stays in humanBrain in F4)',
    relocates: false,
  },
  {
    routine: 'steering/route.ts:watchWideStuck',
    reason: 'wide-pocket',
    actors: ['archetype-infected'],
    when: 'wide body within 10 m of the courier not closing in 4 s: admission grid for 10 s',
    relocates: false,
  },
  {
    routine: 'steering/route.ts:seekWaypoint (rules.pocketEscape)',
    reason: 'no-cell',
    actors: ['archetype-infected'],
    when: 'no start cell on the grid and rules.pocketEscape',
    relocates: false,
  },
  {
    routine: 'ai/NavGrid.ts:escapeCell',
    reason: 'no-cell',
    actors: ['human-infected', 'archetype-infected', 'follower', 'companion'],
    when: 'primitive: nearest visible walkable cell (stays the primitive)',
    relocates: false,
  },
  {
    routine: 'npc/Npcs.ts:move (escape cache + swept step)',
    reason: 'no-cell',
    actors: ['follower', 'companion'],
    when: 'route follower with no cell; cache refreshed after 30 ticks or 0.1 m; swept step if followers.sweptEscapeStep',
    relocates: false,
  },
  {
    routine: 'npc/Npcs.ts:move (trail walk)',
    reason: 'no-route',
    actors: ['companion'],
    when: 'every route search failing for 120 ticks (routeless): walk the courier trail',
    relocates: false,
  },
  {
    routine: 'npc/Npcs.ts:planYield / letPass',
    reason: 'contact-held',
    actors: ['companion'],
    when: 'contactRejected >= companionYieldTicks: side step 1.5/1/2 m, else let the held body pass',
    relocates: false,
  },
  {
    routine: 'npc/Companion.ts:rejoin',
    reason: 'no-progress',
    actors: ['companion'],
    when: 'far from the courier without closing (rejoinProgress)',
    relocates: true,
  },
  {
    routine: 'npc/Companion.ts:respawnNear / clearRestingSpot',
    reason: 'no-cell',
    actors: ['companion'],
    when: 'courier unhidden after a respawn, or resting spot inside a solid (rules.clearRestingSpot)',
    relocates: true,
  },
  {
    routine: 'world/TrapRescue.ts:relocate',
    reason: 'no-route',
    actors: ['player'],
    when: 'player outside the objective reach set for the stuck window',
    relocates: true,
  },
  {
    routine: 'missions/missionHelpers.ts:relocatePlayer / snapToClear',
    reason: 'no-cell',
    actors: ['player', 'follower'],
    when: 'scripted placement (checkpoint, cutscene) onto the nearest clear point',
    relocates: true,
  },
];
