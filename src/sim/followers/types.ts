import type { NavGrid } from '../nav/NavGrid';
import type { Point } from '../npc/types';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';

/**
 * Follower controller contract (docs/process/core-systems-design.md §5.2). A level describes each of its followers for
 * this tick as a `FollowPlan` (mode, slot or formation, pace rule, navigation and the reactions it allows); the
 * controller (src/sim/followers/controller.ts) computes the slot, the pace and the walk target from that data.
 * `FollowerKind`/`FollowerStrategy` are the shared survivor and ally ticks and the level companion takeover.
 */

/** The registered follower implementations: shared survivor and ally follow and the level-owned companion takeover. */
export type FollowerKind = 'survivor' | 'ally' | 'level-companion';
/** Line-of-sight test an ally uses to acquire targets. */
export type Sees = (a: Point, b: Point, id: number) => boolean;
export interface FollowContext {
  sees?: Sees;
  /** The ally fights from a vehicle hatch (it is a passenger). */
  hatch?: boolean;
}
/** One tick of one follower; true = the strategy owns the tick. */
export type FollowerStrategy = (world: SimWorld, e: EntitySnapshot, ctx: FollowContext) => boolean;

/** formation = moving slot computed by the controller (a level formation or the shared survivor band); column/hold = an
 * authored slot; companion = the dog's follow band, lead and shoulder (or its fetch, an authored slot); squad = an armed
 * ally keeping its own band slot round its leader; escort = a hero escort walking to the courier;
 * boarding/scripted without a slot = the level moved the follower itself this tick (vehicle boarding, a shelter post). */
export type FollowMode = 'formation' | 'column' | 'hold' | 'companion' | 'squad' | 'escort' | 'boarding' | 'scripted';

/** A target the follower walks to: `reachM` is the stop distance, `startM` the distance beyond which it sets off. */
export interface Slot {
  x: number;
  z: number;
  reachM: number;
  startM?: number;
}

/** Slots on the courier's walked trail (`Followers.trail`, recorded per `LevelRules.followers.trail`): row back
 * `firstM + row·rowM`, side `(column - 1)·sideM` (three columns). */
export interface TrailFormation {
  firstM: number;
  rowM: number;
  sideM: number;
  /** Loosen the slots per index (groupNature.looseSlotOffset). */
  natural: boolean;
  /** Rows beyond this index sit `compressM` closer per row. */
  compressAfterRows?: number;
  compressM?: number;
  /** A side slot whose line to the trail centre is blocked falls back to the centre line. */
  centreFallback?: boolean;
  /** The trail slot is used this tick (else the rows formation). */
  active: boolean;
}

/** The moving formation behind the courier: the trail when active, else three-column rows on the leader heading. */
export interface FormationPlan {
  trail?: TrailFormation;
  /** Rows: loosened per slot; compressed rear rows; heading from the walked trail when the courier is slow. */
  natural: boolean;
  compressAfterRows?: number;
  compressM?: number;
  walkedHeading?: boolean;
  /** Shift the whole formation this far along the heading. */
  forwardM?: number;
  /** A follower farther than `beyondM` from the courier regroups on a short slot `backM` behind, `sideM` to its side. */
  regroup?: { beyondM: number; backM: number; sideM: number };
  /** A formation slot off the nav grid: snap to clear ground near it, or walk to the courier. */
  blocked: 'snap' | 'courier';
  /** Stop and set-off distances of the formation slot (Slot.reachM / Slot.startM). */
  reachM: number;
  startM: number;
}

/** One pace rule: `baseMs`, plus `ramp.perM` per metre the slot (or, `rampFrom: 'courier'`, the courier) is beyond
 * `ramp.fromM`, capped at `capMs`; with `courierK` the pace rides on the courier: max(baseMs, courierK·her speed + ramp).
 * Near a moving courier the cap is her pace times `nearK` (`farK` beyond `splitM`, within `withinM` of her). */
export interface PaceRule {
  baseMs: number;
  ramp?: { fromM: number; perM: number };
  rampFrom?: 'slot' | 'courier';
  courierK?: number;
  capMs?: number;
  courier?: { nearK: number; farK: number; splitM: number; withinM: number; movingMs: number };
}

/** The grid a planned follower routes on: a level grid, the courier grid with large corpses closed, or the 0.4 m body grid. */
export type FollowNav = NavGrid | 'corpses' | 'body';

/** The shared survivor band (levels without a plan): the survivorFollow numbers, plus a scripted entry point. */
export interface BandPlan {
  walkMs: number;
  runMs: number;
  maxM: number;
  waitCallM: number;
  waitEveryS: number;
  coverM: number;
  reactS: number;
  /** The level's scripted entry goal (into a shelter): walked first, no cover reaction. */
  ingress?: Point;
}

/** The companion's follow: band, beside/threshold/shoulder/rider spots, lead and pace (FollowMode 'companion'). */
export interface CompanionFollow {
  /** It sets off beyond `startM` from the courier (or out of her sight) and rests within `stopM` once she stands. */
  band: { startM: number; stopM: number };
  /** Parks this far to the side of the courier (an escort walks behind her); undefined = follows her centre. */
  besideM?: number;
  /** A point it must clear first (a hangar threshold); null = none. */
  threshold: Point | null;
  /** The escort shoulder spot beside the moving courier (trotted in bursts with sniff pauses while calm); null = none. */
  shoulder: Point | null;
  /** Her bicycle's heading while she rides (the dog runs alongside); null = she walks. */
  rider: number | null;
  riderCapMs: number;
  /** Lead (s) ahead of the courier: under threat at a sprint, while she moves, otherwise `baseS`; a scripted phase
   * overrides lead and pace near her. */
  lead: { underThreatS: number | null; movingS: number | null; baseS: number };
  phase?: { leadS: number; paceMs: number; paceWithinM: number };
  minPaceMs: number;
  /** Route budget beyond 6 m; null = the ordinary budget. */
  farBudget: number | null;
  /** Picks a clear resting spot away from loot when the courier stands. */
  rest: boolean;
  /** The warning ladder holds it (it stands and faces the threat near a standing courier). */
  warning: boolean;
}

/** An armed ally's follow of its leader (`AllyState.follow`, followers/squad.ts): its own slot 3-8 m from `leader`,
 * clearing her band when she stops or turns, resting-deck spots; `unthreatened` lets a calm ally track her swept step. */
export interface SquadFollow {
  leader: Point;
  unthreatened: boolean;
}

/** What a plan's tick did: held its slot, walked, found no route, or the level moved it (no slot); companion only:
 * rest (resting spot), frozen (warning hold), idle (inside the band). */
export type FollowResult = 'held' | 'walked' | 'no-route' | 'level' | 'rest' | 'frozen' | 'idle';

export interface FollowPlan {
  mode: FollowMode;
  /** The shared survivor band (mode formation, levels without a plan). */
  band?: BandPlan;
  companion?: CompanionFollow;
  squad?: SquadFollow;
  /** Authored target (column, hold, scripted); a formation plan's slot comes from `formation`. */
  slot?: Slot;
  formation?: FormationPlan;
  pace?: PaceRule;
  nav?: FollowNav;
  /** Route search budget (cells). */
  budget?: number;
  /** Walked when the slot has no route (a side room beyond the steering budget). */
  fallback?: Slot;
  /** Reset to calm travel (no cower, no story clip); `brisk` = the shared follower tracking response. */
  calm?: boolean;
  brisk?: boolean;
  /** Step sideways out of the courier's input direction when her body is held by this follower. */
  yieldsToCourier?: boolean;
  /** Run to the far side of the courier from a living infected closer than this (m). */
  fleesBiterM?: number;
  /** Step round the stationary courier standing on the line to the slot (she is opening a gate). */
  aroundCourier?: boolean;
  /** Beyond this distance from the courier the follower walks her connected flow route (probe, pocket walk-out). */
  farRouteM?: number;
  /** A separated follower that stalls is nudged along its route (Unstick). */
  unjam?: boolean;
  /** An armed follower holds its slot and fights from it after walking (engaged = scans and fires at will). */
  ally?: { engaged: boolean };
  /** The follower leaves the spatial index (it is out of play). */
  offGrid?: boolean;
}
