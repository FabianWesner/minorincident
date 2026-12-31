import { civicAllies } from '../../data/allyRoster';
import type { RouteState } from '../steering/route';
import type { EntitySnapshot } from '../world/types';

export type EnclosureSpecies = 'lion' | 'gorilla' | 'elephant' | 'zebra' | 'flamingo' | 'monkey' | 'lioness';
export interface Point {
  x: number;
  z: number;
}
export type CivilianState =
  | 'calm'
  | 'annoyed'
  | 'alarmed'
  | 'flee'
  | 'hide'
  | 'grabbed'
  | 'bitten'
  | 'down'
  | 'rising'
  | 'infected'
  | 'finished';
export type CivilianProp =
  | 'coffee'
  | 'bag'
  | 'phone'
  | 'cane'
  | 'watering-can'
  | 'parcel'
  /** E22 weapons of soldiers and armed civilians (code art in RoutineProps, dropped when the bearer turns). */
  | 'rifle'
  | 'pistol'
  | 'shotgun'
  | 'hunting-rifle'
  | 'pipe'
  | 'bat'
  | 'crowbar';
/** Resolved layout anchors, in world metres. Durations and cursors use sim ticks and survive checkpoints. */
export interface CivilianActivity {
  activity: 'walk' | 'sit' | 'stand' | 'chat' | 'look' | 'water' | 'door' | 'inside';
  anchor: string;
  target: Point;
  ticks: number;
  facing?: Point;
  prop?: CivilianProp;
  seat?: Point;
  /** Render-only: raises a seated model so its hip joint rests on the seat anchor (see seats.ts). */
  seatLift?: number;
  /** Binding to the physics prop the sitter sits on (PropSystem item id) and the seat's offset from the prop's home pose: set lazily by followSeat. `''` = no movable prop under the seat. */
  seatProp?: string;
  seatRel?: [number, number, number];
  seatRef?: { p: number[]; q: number[] };
}
/** Serializable NPC components; no render objects or physics bodies. */
export interface Civilian extends RouteState {
  /** Fixed support for a stationary guard on an authored raised platform, in world metres. */
  floorY?: number;
  /** Stair entry: support the body on the higher tread under either walking foot. */
  supportFeet?: boolean;
  enclosureAnimal?: EnclosureSpecies;
  state: CivilianState;
  ambient: boolean;
  adult: boolean;
  pet: 'dog' | 'cat' | null;
  owner: number | null;
  model?: string;
  variant: string;
  routine: string;
  waypoints: Point[];
  waypoint: number;
  pauseUntil: number;
  /** Story beat presentation (render-only): a scripted clip from `start` and an optional hand prop. */
  story?: { clip: string; start: number; prop?: CivilianProp } | null;
  /** Diner uses a short, jittered post-bite cycle; other E08 encounters retain their timing. */
  outbreak?: boolean;
  risingInfectedId?: number;
  entered: number;
  until: number;
  downTicks: number;
  eyesGlow: boolean;
  veins: number;
  attacker: number;
  threat: Point;
  path: number[];
  goal: number;
  pathIndex: number;
  /** Harmless swing reaction; resumes the previous routine after a short pause. */
  annoyedFrom?: 'calm' | 'alarmed' | 'flee' | 'hide';
  gore: false;
  knockedUntil: number;
  /** Siren: walk to this kerb point and wait, then resume the existing routine. `speed`: he runs there, m/s. */
  vehicleYield?: { target: Point; until: number; speed?: number };
  /** On the way out of a building through its open door (npc/walkOut.ts). */
  walkOut?: import('./walkOut').WalkOut;
  /** Follows the order of a rescue: no plans of his own about the infected (residentIntent.ts). */
  ordered?: true;
  /** Direct attack/release reaction; persisted through checkpoints. */
  dangerUntil?: number;
  /** Shared threat reaction of a held person (threatReaction.ts): the spot, pose and activity it resumes once calm. */
  startled?: {
    home: Point;
    yaw: number;
    story: { clip: string; start: number; prop?: CivilianProp } | null;
    activity?: CivilianActivity;
    step: number;
    calmAt: number;
    /** Tick since which he takes the last step back onto the spot. */
    settleAt?: number;
    threat: Point;
  };
  panicReaction?: 'flee' | 'freeze';
  schedule?: CivilianActivity[];
  scheduleStep?: number;
  activityUntil?: number;
  activityStarted?: number;
  lastTravelProgress?: number;
  /** E20 §5.2 allied fighter: a live, biteable human who engages visible infected instead of fleeing (no immunity). */
  ally?: AllyState;
  /** E23 survivor (Dale, Rosa, Okafor, Mia, Sam): hidden at a hiding place until found, then follows the player (biteable; may collect one ground firearm). */
  survivor?: SurvivorState;
  /** Panic layer (src/sim/outbreak): seeded speeds, startle length, chosen refuge door or edge. */
  panic?: {
    walkSpeed: number;
    fleeSpeed: number;
    startleTicks: number;
    refuge: string | null;
    target: Point | null;
    repickAt: number;
    noticed: number;
    faces?: (Point | null)[];
    graceUntil?: number;
    progressAt?: number;
    progressFrom?: Point;
    doorAt?: number;
    /** Flight watchdog (outbreak/flight.ts): where and when the flight last gained ground, and the refuges given up as unreachable. */
    flightFrom?: Point;
    flightAt?: number;
    avoid?: string[];
    /** Cornered (no way out found): cowers in place and does not start a new flight before this tick. */
    corneredUntil?: number;
    cornerings?: number;
    /** E20 rescued people: flee along a street route to a safe spot (the bridge checkpoint) instead of a refuge; never removed. */
    haven?: {
      route: Point[];
      leg: number;
      x: number;
      z: number;
      sx?: number;
      sz?: number;
      since?: number;
      cower?: { x: number; z: number };
    };
  };
}
/** Serializable E23 survivor state. `leader` = entity id it follows in single file (the player or the follower ahead); ticks are sim ticks. */
export interface SurvivorState {
  key: string;
  mode: 'hidden' | 'follow';
  slot: number;
  leader: number;
  cover: boolean;
  /** Deliberate wait outside an active animal cage. */ arenaWait?: boolean;
  /** Story injury, independent of the civilian's ambient walking pace. */ injured?: boolean;
  fearUntil?: number;
  waitAt: number;
  foundAt: number;
  /** Calm travel tick: this tick the follower tracks the courier's pace without crowd response lag. */ briskAt?: number;
  /** Swept detour legs round a large corpse, ending with the goal they were planned for (followers/goal.ts). */
  corpseRoute?: Point[];
  /** perf (PO 12-16, L8 escape 30-54 ms ticks): ticks left before a failed corpse detour search is tried again. */
  corpseHold?: number;
  /** Courier travel velocity as this follower perceives it: rises with the courier at once, eases off over ~0.6 s. */
  pace?: { x: number; z: number; tick: number };
  /** Tick this follower came to rest, and the tick a move was first asked of it since (personal reaction delay). */
  restAt?: number;
  stirAt?: number;
}
/** E21 allied fighters v2: a handgun/rifle with a distance-dependent hit chance (one target per shot, no ammunition). */
export interface AllyGun {
  damage: number;
  shotS: number;
  rangeM: number;
  nearM: number;
  hitNear: number;
  hitFar: number;
}
/** Serializable allied-fighter task state (firefighters, police, soldiers at the army checkpoint). Ticks are sim ticks. */
export interface AllyState {
  role: 'firefighter' | 'officer' | 'soldier' | 'civilian';
  /** E22 allied fighters v3: what the shooter carries (audio/tracer look; `hmg` crews a nest), improvised melee of an armed civilian, and the flight timer of one that panics. */
  /** Original pickup identity, retained in campaign survivor snapshots. */
  actionId?: string;
  aimMoveAt?: number;
  aimMoveRestUntil?: number;
  weapon?: 'hmg' | 'rifle' | 'pistol' | 'shotgun' | 'hunting-rifle';
  melee?: { damage: number; reachM: number; swingS: number };
  panicUntil?: number;
  /** v2 firearm (officers and soldiers); without it officers keep the v1 values. */
  gun?: AllyGun;
  /** v2 squad: follow this entity (the player) at 2-6 m, engage within `engageM`, never more than `leashM` away when engaged. */
  follow?: {
    targetId: number;
    slot: number;
    minM: number;
    maxM: number;
    engageM: number;
    leashM: number;
    /** A fighter who breaks a grab farther than `beyondM` from the leader cannot be held again for `graceS` and catches up.
     * Farther than `pressOnM` behind a moving leader he does not stop for contact blows either (absent: he does). */
    breakFree?: { graceS: number; beyondM: number; pressOnM?: number };
    moveMs: number;
    breakoutUntil?: number;
    spacingAt?: number;
  };
  /** v2 cover zone: only infected within `range` of this point are engaged (the soldiers' last 20 m before the zone line). */
  cover?: Point;
  /** Engaged allies fight what they see; disengaged ones follow their routine or `run` order. */
  engaged: boolean;
  /** Scripted move (run to the truck, jog to a door); cleared on arrival. */
  run: Point | null;
  runSpeed: number;
  /** Regroup / hold point; officers never leave it. */
  post: Point | null;
  hold: boolean;
  /** Cage wait ownership, so the survivor group resumes its previous order on clear. */
  arenaWait?: boolean;
  /** Officers: acquisition radius around the post (the line), raised while covering an evacuee. */
  range?: number;
  targetId: number;
  nextAttack: number;
  hits: number;
  /** Show this fighting ally as an ally dot on the radar (L4 squad Bravo). */
  radar?: boolean;
  /** Swing/shot in progress: lands at `strikeAt` on `strikeTarget` if still in reach. */
  strikeAt?: number;
  strikeTarget?: number;
  /** Police tactics (PO 2026-10-09): a short reposition (backstep, sidestep, spread) in progress, the earliest tick for the next one, the shot count of the last routine reposition, and a baton strike in progress. */
  step?: { x: number; z: number; until: number };
  stepAfter?: number;
  repoHits?: number;
  baton?: boolean;
  /** Door forcing beat until this tick (halligan pry clip, or `forceClip`: the crew member directing the people inside). */
  forceUntil: number;
  forceClip?: string;
  /** ally-combat-feel: shots since the last reload and in the current burst, the reload and hit-flinch ends, health last tick,
   * where and since when the fighter stands on one spot, and its last call-out. */
  mag?: number;
  burstN?: number;
  reloadUntil?: number;
  flinchUntil?: number;
  lastHp?: number;
  still?: { x: number; z: number; tick: number };
  calloutAt?: number;
  blockedAt?: number;
}
export interface Companion extends RouteState {
  /** Wait with the survivors outside the active animal cage. */
  arenaWait?: boolean;
  /** Seated in the motorbike sidecar; presentation holds the authored sit clip while passengerOf pins position. */
  riding?: boolean;
  /** Rejected pair steps without meaningful progress, and the bounded yielding leg. */
  contactRejected?: number;
  contactFrom?: Point & { at: number; blocker: number };
  contactYield?: Point & { until: number };
  /** An infected held behind the dog since `at` (marked at x, z), and the walk aside it caused (companionInfectedYield). */
  infectedPress?: Point & { id: number; at: number };
  infectedYield?: Point & { until: number };
  /** Wedged with no clear spot to step aside to: the held follower/courier may pass through the dog's body until `until`. */
  letPass?: { id: number; until: number };
  transitionUntil?: number;
  rejoining?: boolean;
  following?: boolean;
  velocity?: Point;
  state: 'follow' | 'fetch' | 'hide';
  courage: number;
  until: number;
  barkAt: number;
  hurtAt: number;
  pickup: number | null;
  /** PO 12-17 ("what advantage do I have from this?"): the pickup in the dog's mouth, delivered to the courier on arrival. */
  carrying?: { id: number; since: number };
  /** PO 2026-12-21: a medkit fetched while the courier is at full health, stored in the backpack until she drops below half. */
  stored?: { id: number };
  path: number[];
  goal: number;
  pathIndex: number;
  /** Warning state (spec 5.8): highest stage reached for the current threat, and the nervous-idle end tick. */
  warn?: { stage: CorgiWarnStage; threat: number; nervousUntil: number };
  /** PO 12-17 ("if I do nothing at all, Corgi will defeat the dog"): the infected dog it fights, its next bite, and the
   * ticks of its last bite and of the last bite it took (presentation: lunge/shake, yelp recoil). */
  fight?: { target: number; biteAt: number; bitAt: number; hurtAt: number };
}
type CorgiWarnStage = 'none' | 'stiffen' | 'growl' | 'bark' | 'nervous';
export interface Escort extends RouteState {
  /** An adult escort is hurt, 'downed' and may be 'dead'. A child is never hurt: he only gets 'scared'. */
  state: 'follow' | 'wait' | 'cover' | 'downed' | 'dead' | 'scared';
  order: 'follow' | 'wait';
  child: boolean;
  gore: false;
  failed: boolean;
  /** A child only: 0 is calm; at 1 he cowers and calls for her. */
  fright?: number;
  /** Since when he waits for her help (downed or scared). */
  downedAt: number;
  knockedUntil?: number;
  progress: number;
  latched: boolean;
  path: number[];
  goal: number;
  pathIndex: number;
  cover: Point | null;
  attackAt: number;
}
export interface Traffic {
  yieldUntil?: number;
  route: Point[];
  segment: number;
  speed: number;
  desired: number;
  braking: number;
  stopped: boolean;
  panic: boolean;
}
export type NpcEvent =
  | { tick: number; type: 'civilian.bark'; id: number; text: 'Hey!'; position: Point }
  | { tick: number; type: 'civilian.state'; id: number; state: CivilianState; until: number }
  | { tick: number; type: 'civilian.saved' | 'civilian.finished' | 'civilian.eyes'; id: number }
  | { tick: number; type: 'civilian.turned'; id: number; infectedId: number; variant: string; position: Point }
  | { tick: number; type: 'corgi.bark'; id: number; threatId: number; direction: Point }
  /** The corgi bit the infected dog it fights (weak damage; `amount` dealt). */
  | { tick: number; type: 'corgi.bite'; id: number; targetId: number; amount: number; position: Point }
  /** The corgi handed a pickup to the courier and it was applied: `item` is the action id for a weapon, `healed` the HP gained. */
  | {
      tick: number;
      type: 'corgi.fetched';
      id: number;
      pickupId: number;
      kind: import('../interact/Pickups').PickupKind;
      item: string | null;
      healed?: number;
    }
  /** E19 story beat line (speech bubble above the speaker). */
  | { tick: number; type: 'story.say'; id: number; text: string; position: Point }
  | { tick: number; type: 'story.thud'; position: Point }
  /** Warning without UI text: stiffen (20 m), growl (14 m), bark (9 m, 1 per 2 s), then nervous idle (6 s). */
  | {
      tick: number;
      type: 'corgi.warn';
      id: number;
      stage: Exclude<CorgiWarnStage, 'none'>;
      threatId: number;
      direction: Point;
      distance: number;
    }
  | { tick: number; type: 'escort.order'; id: number; order: 'wait' | 'follow' }
  | { tick: number; type: 'escort.downed' | 'escort.revived' | 'escort.scared' | 'escort.calmed'; id: number };

/** A living, uninfected actor: the shared definition of a survivor who reached the next level. */
export function isHealthySurvivor(e: EntitySnapshot | null | undefined): e is EntitySnapshot {
  return !!e && e.health.current > 0 && !e.infected && !e.infection;
}

/** Fresh allied-fighter component (E20 §5.2): no immunity, no survival flag; it is an ordinary live human otherwise. */
export function allyState(role: AllyState['role'], post: { x: number; z: number } | null = null, hold = false): AllyState {
  return {
    role,
    engaged: false,
    run: null,
    runSpeed: civicAllies.firefighter.moveMs,
    post: post ? { ...post } : null,
    hold,
    targetId: 0,
    nextAttack: 0,
    hits: 0,
    forceUntil: 0,
  };
}
