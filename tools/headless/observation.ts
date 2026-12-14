/**
 * The compact per-step observation of the headless game: what the HUD, the objective tracker, the prompts and the screen
 * would tell a player, as plain JSON (plus world coordinates, since there is no screen). Read-only over the sim world;
 * the objective line comes from the same presentation function the HUD uses (src/presentation/objectiveView.ts).
 */
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../../src/sim/world/types';
import { objectiveView } from '../../src/presentation/objectiveView';
import { storyShot } from '../../src/sim/missions/story';
import { presentationOf } from '../../src/presentation/levelPresentation';
import { weaponKey } from '../../src/data/weaponKeys';
import { action } from '../../src/data/actions/catalog';
import { bearingOf, compassOf, type Compass } from './controls';
import { openDistances, seen, type VisibilityFilter } from './surroundings';

export interface ActorView {
  id: number;
  /** enemy | civilian | ally | companion | pet | vehicle | bicycle | pickup | device | hazard | other kinds as the sim names them. */
  role: string;
  type: string;
  x: number;
  z: number;
  /** Metres from the courier; `dir`/`bearing` point from the courier to the actor (bearing clockwise from north = -z). */
  d: number;
  dir: Compass | null;
  bearing: number;
  hp?: number;
  max?: number;
  state?: string;
  /** Pickups/devices: what it is or what the prompt says. */
  label?: string;
}
export interface WeaponView {
  id: string;
  /** Number key that selects it (Controls.weapon), when it has a fixed shortcut. */
  key?: number;
  side: 'LEFT' | 'RIGHT';
  category: string;
  /** Rounds in the magazine (ranged), charges (abilities); absent for melee. */
  ammo?: number;
  /** Blast radius (m) of an explosive weapon: it hurts the courier too inside it. */
  splash?: number;
  selected: boolean;
}
export interface Observation {
  tick: number;
  /** Mission time in seconds (60 ticks = 1 s). */
  time: number;
  level: string | null;
  /** briefing | playing | cinematic | retry (failed, send `retry`) | result | progression (level done). */
  phase: string | null;
  objective: {
    step: string;
    text: string;
    /** The objective marker (null when the level shows none). */
    target: { x: number; z: number } | null;
    distance: number | null;
    dir: Compass | null;
    bearing: number | null;
    /** Standing in this objective's ring: hold still or press/hold E; percent done. */
    ring?: { progress: number };
  } | null;
  optional: string[];
  checkpoint: string | null;
  failure: string | null;
  /** A scripted story beat on screen: `lockInput` = controls are held by the script (a press asks to skip); its caption. */
  story: { id: string; lockInput: boolean; caption?: string } | null;
  /** HUD survivor/alarm cues: the found count, a heard sign of life (♪ ping) or the person to find, an alarm callout. */
  cues: {
    count?: string;
    waiting?: string;
    heard?: PointCue;
    find?: PointCue & { name: string };
    alarm?: PointCue & { text: string };
  } | null;
  /** The interaction prompt the HUD shows (nearest usable device). */
  prompt: { id: number; label: string; progress: number } | null;
  player: {
    x: number;
    z: number;
    y: number;
    yaw: number;
    hp: number;
    max: number;
    dead: boolean;
    /** In a car: its id, type, speed (m/s) and damage state; on the courier bike: `bicycle`. */
    vehicle: { id: number; type: string; speed: number; damage?: string } | null;
    weapon: WeaponView | null;
    weapons: WeaponView[];
    character?: string;
    gearTier?: number;
  } | null;
  /** Nearest live actors within the observation radius, nearest first. */
  actors: ActorView[];
  /** Counts within the radius (all of them, not only the listed ones). */
  counts: { enemies: number; allies: number };
  /** Metres the courier can run in each compass direction before a wall, fence, obstacle or the level edge (max 20). */
  open: Record<Compass, number> | null;
  stats: { kills: number; deaths: number; damage: number };
  /** What happened since the previous observation. */
  events: CompactEvent[];
  /** 'complete' once the level is done (result/progression), else null. */
  done: 'complete' | null;
}
export interface PointCue {
  x: number;
  z: number;
  d: number;
  dir: Compass | null;
}
export type CompactEvent = { t: number; e: string } & Record<string, unknown>;

/** Kinds that are scenery, not actors a player would track. */
const scenery = new Set(['light', 'physics-prop', 'player', 'prop', 'decal', 'debris']);
const round = (v: number, digits = 1) => Math.round(v * 10 ** digits) / 10 ** digits;

function roleOf(e: EntitySnapshot): string | null {
  if (e.corpse || e.hidden || e.infected?.hidden) return null;
  if (e.faction === 'infected') return e.health.current > 0 ? 'enemy' : null;
  if (e.pickup) {
    const collected = 'collected' in e.pickup ? e.pickup.collected : false;
    return collected ? null : 'pickup';
  }
  if (e.interactable) return e.interactable.enabled && !e.interactable.completed ? 'device' : null;
  if (e.hazard) return 'hazard';
  if (e.vehicle) return 'vehicle';
  if (e.bicycle) return 'bicycle';
  if (e.companion) return 'companion';
  if (e.escort) return 'ally';
  if (scenery.has(e.kind)) return null;
  if (e.health.current <= 0 && e.faction !== 'environment') return null;
  return e.kind;
}
function stateOf(e: EntitySnapshot): string | undefined {
  return e.infected?.state ?? e.escort?.state ?? e.companion?.state ?? e.civilian?.state ?? e.vehicle?.damage ?? undefined;
}
function labelOf(e: EntitySnapshot): string | undefined {
  if (e.pickup) return 'actionId' in e.pickup ? e.pickup.actionId : (e.pickup.item ?? e.pickup.kind);
  if (e.interactable) return e.interactable.hint || e.interactable.label;
  return undefined;
}

export function weaponsOf(world: SimWorld): WeaponView[] {
  const loadout = world.entities.get(1)?.weapons;
  if (!loadout) return [];
  return (['LEFT', 'RIGHT'] as const).flatMap(side =>
    loadout[side].rack.map((slot, index) => {
      const def = action(slot.id);
      const ammo = def.magazine ? slot.magazine : def.charges ? slot.charges : undefined;
      return {
        id: slot.id,
        ...(weaponKey(slot.id) !== undefined ? { key: weaponKey(slot.id) } : {}),
        side,
        category: def.category,
        ...(ammo !== undefined ? { ammo } : {}),
        ...(def.splash ? { splash: def.splash.radius } : {}),
        selected: loadout.selectedSide === side && loadout[side].index === index,
      };
    }),
  );
}

/** Observation options: radius (m) and the most actors listed. */
export interface ObserveOptions {
  radius?: number;
  maxActors?: number;
  /** Which actors are listed: `screen` (default, inside the camera view), `sight` (on screen and no wall between) or `all`. */
  filter?: VisibilityFilter;
  /** Camera zoom for the `screen`/`sight` filters (1 = default, 1.5 = close). */
  zoom?: number;
}

type Mission = NonNullable<SimWorld['systems']['missions']>;

/** The HUD objective tracker line, marker and ring progress (Hud.updateTracker). */
function objectiveOf(mission: Mission | null, p: { x: number; z: number } | undefined): Pick<Observation, 'objective' | 'optional'> {
  const view = objectiveView(mission, p);
  if (!mission || !view.active) return { objective: null, optional: [] };
  const ringStep = mission.interactStepInRange();
  const ringProgress =
    ringStep?.complete.kind === 'interact' && ringStep.complete.seconds
      ? Math.min(100, Math.round((mission.state.steps[ringStep.id].interaction / (ringStep.complete.seconds * 60)) * 100))
      : 0;
  const anchor = view.anchor;
  return {
    objective: {
      step: view.active.id,
      text: view.text,
      target: anchor ? { x: round(anchor.x), z: round(anchor.z) } : null,
      distance: view.distance === null ? null : round(view.distance),
      dir: anchor && p ? compassOf(anchor.x - p.x, anchor.z - p.z) : null,
      bearing: anchor && p ? bearingOf(anchor.x - p.x, anchor.z - p.z) : null,
      ...(ringStep ? { ring: { progress: ringProgress } } : {}),
    },
    optional: mission.def.steps
      .filter(s => s.optional && s !== view.active && mission.state.steps[s.id].status === 'active')
      .map(s => s.text),
  };
}

/** Live actors within `radius` of the courier that pass the visibility filter, nearest first, plus enemy/ally counts. */
function actorsNear(
  world: SimWorld,
  p: { x: number; y: number; z: number },
  radius: number,
  maxActors: number,
  filter: VisibilityFilter,
  zoom: number,
): Pick<Observation, 'actors' | 'counts'> {
  const actors: ActorView[] = [];
  let enemies = 0,
    allies = 0;
  for (const e of world.entities.iterate()) {
    const role = e.id === 1 ? null : roleOf(e);
    if (!role) continue;
    const dx = e.transform.x - p.x,
      dz = e.transform.z - p.z,
      d = Math.hypot(dx, dz);
    if (d > radius || !seen(world, p, e, filter, zoom)) continue;
    if (role === 'enemy') enemies++;
    else if (role === 'ally' || role === 'companion' || role === 'civilian') allies++;
    const state = stateOf(e),
      label = labelOf(e),
      living = e.faction !== 'environment' || !!e.vehicle;
    actors.push({
      id: e.id,
      role,
      type: e.archetype,
      x: round(e.transform.x),
      z: round(e.transform.z),
      d: round(d),
      dir: compassOf(dx, dz),
      bearing: bearingOf(dx, dz),
      ...(living ? { hp: Math.round(e.health.current), max: Math.round(e.health.max) } : {}),
      ...(state ? { state } : {}),
      ...(label ? { label } : {}),
    });
  }
  actors.sort((a, b) => a.d - b.d || a.id - b.id);
  actors.length = Math.min(actors.length, maxActors);
  return { actors, counts: { enemies, allies } };
}

/** The courier: position, health, the car or bike she is in, and the weapon rack (HUD weapon panel). */
function playerOf(world: SimWorld): Observation['player'] {
  const player = world.entities.get(1);
  if (!player) return null;
  const p = player.transform,
    weapons = weaponsOf(world);
  const car = world.systems.vehicles?.active != null && player.hidden ? world.entities.get(world.systems.vehicles.active) : null;
  const vehicle = car ?? (player.riding != null ? world.entities.get(player.riding) : null);
  return {
    x: round(p.x, 2),
    z: round(p.z, 2),
    y: round(p.y, 2),
    yaw: round(p.yaw, 2),
    hp: Math.round(player.health.current),
    max: Math.round(player.health.max),
    dead: player.survivor?.diedAt != null || player.health.current <= 0,
    vehicle: vehicle
      ? {
          id: vehicle.id,
          type: vehicle.archetype,
          speed: round(vehicle.vehicle?.speed ?? 0),
          ...(vehicle.vehicle ? { damage: vehicle.vehicle.damage } : {}),
        }
      : null,
    weapon: weapons.find(w => w.selected) ?? null,
    weapons,
    ...(player.survivor ? { character: player.survivor.variant, gearTier: player.survivor.gearTier } : {}),
  };
}

/** What Hud.updateSurvivors / updateSurvivorCue show: the level's survivor panel and alarm, as world points. */
function cuesOf(world: SimWorld, p: { x: number; z: number }): Observation['cues'] {
  const hud = presentationOf(world).hud;
  if (!hud) return null;
  const at = (x: number, z: number): PointCue => ({
    x: round(x),
    z: round(z),
    d: round(Math.hypot(x - p.x, z - p.z)),
    dir: compassOf(x - p.x, z - p.z),
  });
  const out: NonNullable<Observation['cues']> = {};
  const panel = hud.survivorPanel?.(world, p);
  if (panel?.kind === 'boarding') {
    out.count = panel.count;
    if (panel.waiting) out.waiting = panel.waiting;
    if (panel.target) out.find = { ...at(panel.target.x, panel.target.z), name: panel.target.name };
  } else if (panel?.kind === 'wait' && panel.target)
    out.find = { ...at(panel.target.transform.x, panel.target.transform.z), name: panel.target.archetype };
  else if (panel?.kind === 'search') {
    if (!panel.countHidden) out.count = panel.count;
    if (panel.cue && panel.cue.until > world.tick) out.heard = at(panel.cue.x, panel.cue.z);
  }
  const alarm = hud.alarm?.(world);
  if (alarm && alarm.until > world.tick) out.alarm = { ...at(alarm.x, alarm.z), text: alarm.text };
  return Object.keys(out).length ? out : null;
}

function storyOf(world: SimWorld): Observation['story'] {
  const shot = storyShot(world);
  return shot ? { id: shot.id, lockInput: shot.lockInput, ...(shot.caption ? { caption: shot.caption } : {}) } : null;
}

export function observe(world: SimWorld, events: CompactEvent[] = [], options: ObserveOptions = {}): Observation {
  const mission = world.systems.missions ?? null,
    p = world.entities.get(1)?.transform;
  const activeId = world.systems.interactables?.activeId,
    device = activeId != null ? world.entities.get(activeId)?.interactable : null;
  const phase = mission?.state.phase ?? null;
  return {
    tick: world.tick,
    time: mission ? round(mission.state.stats.time) : round(world.tick / 60),
    level: world.level?.id ?? world.scenario,
    phase,
    ...objectiveOf(mission, p),
    checkpoint: mission?.state.checkpoint ?? null,
    failure: mission?.state.failure ?? null,
    story: storyOf(world),
    cues: p ? cuesOf(world, p) : null,
    prompt: device && activeId != null ? { id: activeId, label: device.hint || device.label, progress: round(device.progress, 2) } : null,
    player: playerOf(world),
    ...(p
      ? actorsNear(world, p, options.radius ?? 40, options.maxActors ?? 24, options.filter ?? 'screen', options.zoom ?? 1)
      : { actors: [], counts: { enemies: 0, allies: 0 } }),
    open: p ? openDistances(world, p) : null,
    stats: mission
      ? { kills: mission.state.stats.kills, deaths: mission.state.stats.deaths, damage: Math.round(mission.state.stats.damage) }
      : { kills: 0, deaths: 0, damage: 0 },
    events,
    done: phase === 'result' || phase === 'progression' ? 'complete' : null,
  };
}

/** Event types an observation reports, and how each is compacted. Player-centric: hits by and on the courier. */
const compactors: Partial<Record<GameEvent['type'], (e: GameEvent) => Record<string, unknown> | null>> = {
  'player.damaged': e => (e.type === 'player.damaged' ? { amount: round(e.amount) } : null),
  'player.died': () => ({}),
  'player.respawned': () => ({}),
  'combat.hit': e =>
    e.type === 'combat.hit' && e.sourceId === 1 ? { target: e.targetId, amount: round(e.amount), weapon: e.actionId } : null,
  'combat.kill': e =>
    e.type === 'combat.kill' && e.sourceId === 1
      ? { target: e.targetId, weapon: e.actionId, ...(e.downed !== undefined ? { downed: true } : {}) }
      : null,
  'combat.empty': () => ({}),
  'objective.started': e => (e.type === 'objective.started' ? { id: e.id } : null),
  'objective.completed': e => (e.type === 'objective.completed' ? { id: e.id } : null),
  'checkpoint.set': e => (e.type === 'checkpoint.set' ? { id: e.id } : null),
  'checkpoint.restored': e => (e.type === 'checkpoint.restored' ? { id: e.id } : null),
  'mission.failed': e => (e.type === 'mission.failed' ? { reason: e.reason } : null),
  'mission.briefing': e => (e.type === 'mission.briefing' ? { text: e.text } : null),
  'level.completed': e => (e.type === 'level.completed' ? { id: e.id } : null),
  'cinematic.started': e => (e.type === 'cinematic.started' ? { id: e.id } : null),
  'cinematic.completed': e => (e.type === 'cinematic.completed' ? { id: e.id } : null),
  'dialogue.line': e => (e.type === 'dialogue.line' ? { id: e.id, text: e.text } : null),
  'vehicle.entered': e => (e.type === 'vehicle.entered' ? { vehicle: e.targetId, by: e.sourceId } : null),
  'vehicle.exited': e => (e.type === 'vehicle.exited' ? { vehicle: e.targetId, by: e.sourceId } : null),
  'pickup.collected': e =>
    e.type === 'pickup.collected' ? ('actionId' in e ? { weapon: e.actionId } : { kind: e.kind, item: e.item }) : null,
  'interact.completed': e => (e.type === 'interact.completed' ? { id: e.id, kind: e.kind } : null),
};
export const observedEventTypes = Object.keys(compactors) as GameEvent['type'][];

/** Collects compact events from the world bus between observations. Re-attach after every level load (the bus resets). */
export class EventLog {
  private buffer: CompactEvent[] = [];
  private stops: (() => void)[] = [];
  /** Cap per observation so a long scripted step cannot flood the output; `dropped` counts the rest. */
  dropped = 0;
  constructor(private readonly cap = 200) {}
  attach(world: SimWorld): void {
    this.detach();
    for (const type of observedEventTypes)
      this.stops.push(
        world.events.on(type, event => {
          const body = compactors[type]!(event);
          if (!body) return;
          if (this.buffer.length >= this.cap) {
            this.dropped++;
            return;
          }
          this.buffer.push({ t: event.tick, e: type, ...body });
        }),
      );
  }
  detach(): void {
    this.stops.forEach(stop => stop());
    this.stops = [];
  }
  /** Returns and clears the buffered events. */
  drain(): CompactEvent[] {
    const out = this.buffer;
    if (this.dropped) out.push({ t: -1, e: 'events.dropped', count: this.dropped });
    this.buffer = [];
    this.dropped = 0;
    return out;
  }
}
