/** Pedestrian creation and population appearance selection; owns the ordered per-agent look and schedule draws. */
import type { SimWorld } from '../root/SimWorld';
import type { Point, CivilianActivity, CivilianProp } from '../npc/types';
import type { SpeedTier } from './types';
import type { PedestrianOptions } from './Outbreak';
import { leastCrowdedModel, crowdAppearance, shirtTones } from '../../data/crowdAppearance';
import { lookOfNature } from '../character/character';
import { infectedTraits } from '../../data/infected';
import { civilianRoles, pedestrianLooks, frailLook } from '../../data/npcs';
import { campaignTuning } from '../../data/campaignTuning';
import { draw, seedOf } from '../../core/Rng';
import { agentOf, lookOf } from '../world/AgentKeys';
import { ticks, type Vec2 } from '../../core/maths';
import { dHypot } from '../../core/deterministicMath';
import { worldRoutineLabel } from '../district/populationRoutines';
import { keepsLook, type Appearance } from './appearance';
const civ = campaignTuning.civilians;
export class PedestrianPopulation {
  constructor(private readonly world: SimWorld) {}
  private range(own: { rng: number }, [min, max]: readonly [number, number]): number {
    return min + draw(own) * (max - min);
  }
  /** Shirt tone of a look ordinal (`lookOf`): stable through a turn and independent of unrelated spawns. */
  private shirtOf(look: number): string {
    return shirtTones[crowdAppearance(look).shirt];
  }
  private crowdModel(at: Point, own: { rng: number }, infected = false): string {
    const extra = this.world.rules.civilians.infectedCrowdModels;
    const models = infected && extra.length ? [...pedestrianLooks.models, ...extra] : pedestrianLooks.models;
    const counts = new Map<string, number>(models.map(model => [model, 0]));
    for (const e of this.world.entities.iterate())
      if (
        !e.hidden &&
        e.health.current > 0 &&
        Boolean(e.infected) === infected &&
        keepsLook(e) &&
        dHypot(e.transform.x - at.x, e.transform.z - at.z) < 30 &&
        counts.has(e.appearance!.asset)
      )
        counts.set(e.appearance!.asset, counts.get(e.appearance!.asset)! + 1);
    return leastCrowdedModel(models, counts, Math.floor(draw(own) * 0x100000000));
  }

  /** One pedestrian with a seeded look, speeds and a calm routine. Returns the entity id.
   * `admit = false` hands placement to the alarm caller in this same synchronous transaction. */
  spawnPedestrian(position: Point, options: PedestrianOptions = {}, admit = true): number {
    const civilians = this.world.systems.npcs!.civilians;
    // The pedestrian's own stream from its first draw: role, look and schedule draws come from the same per-agent
    // stream its identity continues after `Civilians.spawn` (same seed key as AgentKeys.assign).
    let own: { rng: number } = { rng: seedOf(this.world.seed, `civilian:${this.world.entities.agentKeys.peek('civilian')}`) };
    const role = options.role ?? civilianRoles[Math.floor(draw(own) * civilianRoles.length)].role;
    const model = options.child ? 'npc.civilian-kid' : (options.model ?? this.crowdModel(position, own));
    const waypoints = options.waypoints ?? [position];
    // Plain loops become civlife walks; a point with something to face becomes a short look (window, flowers, partner).
    const schedule: CivilianActivity[] =
      options.schedule ??
      waypoints.map((target, i) =>
        options.faces?.[i]
          ? {
              activity: 'look',
              anchor: worldRoutineLabel(this.world, 'look'),
              target,
              facing: options.faces[i]!,
              ticks: ticks(2 + draw(own) * 6),
              prop: (options.handProp as CivilianProp) ?? undefined,
            }
          : {
              activity: 'walk',
              anchor: worldRoutineLabel(this.world, 'walk'),
              target,
              ticks: 1,
              prop: (options.handProp as CivilianProp) ?? undefined,
            },
      );
    const id = civilians.spawn(role, position, { waypoints: schedule.map(s => s.target), model, schedule, child: options.child }, admit);
    const e = this.world.entities.get(id)!,
      c = e.civilian!;
    e.agent!.rng = own.rng;
    if (options.nature) e.agent = { ...e.agent!, look: lookOfNature(e.agent!.look, options.nature) };
    own = e.agent!;
    e.transform.yaw = options.yaw ?? draw(own) * Math.PI * 2;
    const tier: SpeedTier =
      options.tier ??
      (frailLook(model) || role === 'bathrobe-neighbor'
        ? 'frail'
        : role === 'jogger' || draw(own) < pedestrianLooks.athleticShare
          ? 'athletic'
          : 'average');
    e.appearance = {
      entityId: id,
      asset: model,
      tint: this.freeTint(position, model, options.tint ?? this.shirtOf(lookOf(e)), id),
      accessories: [...(options.accessories ?? [])],
      handProp: options.handProp ?? schedule.find(s => s.prop)?.prop ?? null,
      tier,
    } satisfies Appearance;
    c.panic = {
      walkSpeed: options.walkSpeed ?? this.range(own, civ.walkSpeed) * (frailLook(model) ? pedestrianLooks.frail.walkFactor : 1),
      fleeSpeed: this.range(own, civ.fleeSpeed) * (tier === 'frail' ? 0.9 : 1),
      startleTicks: ticks(this.range(own, civ.startleS)),
      refuge: null,
      target: null,
      repickAt: 0,
      noticed: -1,
    };
    c.pauseUntil = this.world.tick + Math.floor(draw(own) * 90);
    return id;
  }

  /**
   * QA1-07: never two people with the same silhouette and shirt within 25 m (pedestrians and infected alike, e.g. lab
   * staff spawned with one requested tint). Keeps the requested tint when it is free, else the next free palette tint.
   */
  private freeTint(at: Vec2, asset: string, tint: string, self: number): string {
    const taken = new Set<string>();
    for (const o of this.world.entities.iterate())
      if (o.id !== self && o.appearance?.asset === asset && keepsLook(o) && dHypot(o.transform.x - at.x, o.transform.z - at.z) < 25)
        taken.add(o.appearance.tint.toLowerCase());
    if (!taken.has(tint.toLowerCase())) return tint;
    const shirts = pedestrianLooks.shirts,
      start = Math.max(0, shirts.indexOf(tint as (typeof shirts)[number]));
    for (let k = 1; k <= shirts.length; k++) {
      const t = shirts[(start + k) % shirts.length];
      if (!taken.has(t)) return t;
    }
    return tint;
  }
  /**
   * Every infected is somebody: lab exits, house residents (and a pooled record reused under a new id) get a
   * pedestrian look (random civilian model, free tint) so they render with the turned treatment, never the old runner.
   * Runs in the AI phase and again at cleanup, so spawns from later phases are dressed before the frame renders.
   */
  dressInfected(): void {
    for (const e of this.world.systems.infected!.active) {
      if (e.appearance?.entityId === e.id || e.health.current <= 0 || !infectedTraits(e.archetype)?.civilianLook) continue;
      // An arriving horde may share the seven existing infected model batches.
      // Original people already own an appearance and keep it through a turn.
      const variant = e.infected?.variant;
      if (variant !== undefined && this.world.rules.civilians.nativeInfectedModels.includes(variant)) {
        // The native infected renderer owns these seven batches. Giving them
        // an appearance would route them to the NPC renderer, which loads only
        // npc.* models, and make the arriving horde invisible.
        delete e.appearance;
        continue;
      }
      const asset = this.crowdModel(e.transform, agentOf(e), true);
      const tier: SpeedTier = e.infected?.human?.tier ?? (frailLook(asset) ? 'frail' : 'average');
      e.appearance = {
        entityId: e.id,
        asset,
        tint: this.freeTint(e.transform, asset, this.shirtOf(lookOf(e)), e.id),
        accessories: [],
        handProp: null,
        tier,
        bornInfected: true,
      };
    }
  }
}
