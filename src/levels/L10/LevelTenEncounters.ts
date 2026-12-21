import { applyPopulationPolicy, type LevelWorldFlags } from '../../sim/level/worldFlags';
import { chargeArrival, chargeAt } from './encounters/assault';
import { EncounterCohorts, type GroupTick } from './encounters/cohorts';
import {
  RETIRED_SLOT,
  roadblockHalfZ,
  pacedSetPieces,
  assaultWavePeriod,
  curePressureBudget,
  lostStragglerM,
  stragglerLimits,
} from './encounters/tuning';
import { layoutHouseDoors, type HouseEmergence } from '../../sim/outbreak/HouseEmergence';
import { finale } from './data/finale';
import { infectedDef } from '../../data/infected';
import { updateFarmScares, type FarmScareState } from './FarmScares';
import { cure } from './district';
import {
  cureEncounters,
  curePaceEncounters,
  cureEncounterSlots,
  cureAssaultSlots,
  cureEncounterSpot,
  cureMedkits,
  cureWeaponPickups,
  cureConvoyBarrels,
  cureConvoyCrates,
  type CureEncounter,
} from './encounters';
import { cureAlphaCap, cureAlphaPopulation, cureRegularAlphaCount, type CureRegion } from './alphaContracts';
import { cureCorgiToy, insideCureHangar } from './data/story';
import type { SimWorld } from '../../sim/root/SimWorld';
import { respawnHold, respawnRule } from '../../sim/missions/Respawn';
import type { EntitySnapshot } from '../../sim/world/types';
import { tickFields } from '../../core/ticks';
import { dHypot, dSin, dCos } from '../../core/deterministicMath';

/** `engaged`: stood within the respawn pursuit ring of the courier when she died (one of her killers). */
interface CarriedMember {
  archetype: string;
  x: number;
  z: number;
  group: string;
  region: CureRegion;
  engaged: boolean;
}
interface CureEncounterState {
  finaleEntry?: HouseEmergence;
  finaleEntryNext?: number;
  finaleEntrySlot?: boolean;
  farmScares?: FarmScareState;
  toy?: number;
  convoyBarrels?: number[];
  convoyCrates?: number[];
  convoySupplies?: Record<string, number>;
  pressureAttackAt?: number;
  spawned: Record<string, number>;
  medkits: Record<string, number>;
  weapons?: Record<string, number>;
  /** Legacy ride/fight gates. Restored gates still respond to the cohort ledger. */
  roadblockGates?: Record<string, number>;
  /** Each barrier admits its fight only after a nearby dismount and opens only after an on-foot hit. */
  roadblockMountedApproach?: Record<string, boolean>;
  roadblockDismounted?: Record<string, boolean>;
  roadblockFootFight?: Record<string, boolean>;
  roadblockFootFightAt?: Record<string, number>;
  roadblockFootHits?: Record<string, Record<string, boolean>>;
  released?: string[];
  laneOffsets?: Record<string, number>;
  assaultTicks?: number;
  assaultWave?: number;
  nextAssaultAt?: number;
  lastAssaultAdmission?: number;
  /** Paced set pieces: the wave currently admitting, and the next re-target pass. */
  pacedWave?: Record<string, number>;
  pacedPress?: number;
  /** Tick at which the billboard fell; checkpointed with the encounter ledger. */
  billboardFallAt?: number;
  /** The hospital flaps open when the courier reaches the triage tents. */
  hospitalOpenAt?: number;
  hospitalStageReleaseAt?: number;
  /** Once-only halfway breach cue, retained with the encounter snapshot. */
  assaultBreach?: boolean;
  assaultAnnouncedWave?: number;
}
/** Tick fields of the encounter ledger (rebased by the checkpoint seam). `nextAssaultAt`/`lastAssaultAdmission` count on
 * the assault clock (`assaultTicks`), not the sim clock. */
const cureEncounterTicks = tickFields<CureEncounterState>({
  pressureAttackAt: 'tick',
  billboardFallAt: 'tick',
  hospitalOpenAt: 'tick',
  hospitalStageReleaseAt: 'tick',
  finaleEntryNext: 'tick',
  finaleEntry: { obj: { walking: { each: { obj: { until: 'tick', startAt: 'tick', branchAt: 'tick' } } }, next: 'tick' } },
  farmScares: { values: { obj: { due: 'tick' } } },
  pacedPress: 'tick',
  roadblockFootFightAt: { values: 'tick' },
  nextAssaultAt: 'notTick',
  lastAssaultAdmission: 'notTick',
});
function freshDeath(): { died: boolean; ledger: Set<string> } {
  return { died: false, ledger: new Set() };
}

/** Once-only moving hunters; bounded finale waves leave time to clear stairs and cool the gun. */
export class LevelTenEncounters {
  /** Last region policy applied by the ten-tick encounter update; retained across retries like the budget. */
  private populationCap?: number;
  worldFlags(): LevelWorldFlags {
    return { population: { levelCap: this.populationCap } };
  }
  /** Living members of released cohorts at the courier's death; re-admitted after the checkpoint restore, never re-spawned. */
  private readonly carried = new Map<string, CarriedMember>();
  /** The courier's death, handed to the following restore (outside the seam): fresh at construction and after every
   * restore. `ledger`: slot keys as they stood at the death; only these are consumed by that restore. */
  private death = freshDeath();
  /** Consecutive roadblock presses that left a member more than 25 m from the courier (runtime only). */
  private readonly roadblockPresses = new Map<number, number>();
  /** The respawn's cleared ring: carried members are not re-admitted inside it until its pursuit delay ends. */
  state: CureEncounterState = { spawned: {}, medkits: {}, weapons: {}, assaultTicks: 0 };
  private readonly cohorts: EncounterCohorts;
  constructor(private readonly world: SimWorld) {
    this.cohorts = new EncounterCohorts(world, this, () => this.ordinaryAlive());
    world.events.on('telegraph', event => {
      if (
        event.type === 'telegraph' &&
        event.sourceId &&
        event.target?.id === 1 &&
        !['alpha.roar', 'scream', 'revive'].includes(event.special)
      )
        this.state.pressureAttackAt = event.tick;
    });
    world.events.on('civilian.grabbed', event => {
      if (event.type === 'civilian.grabbed' && event.targetId === 1) this.state.pressureAttackAt = event.tick;
    });
    world.events.on('infected.attack', event => {
      if (event.type === 'infected.attack' && event.special === 'escort-hit' && event.targetId === 1)
        this.state.pressureAttackAt = event.tick;
    });
    world.events.on('combat.hit', event => {
      if (event.type !== 'combat.hit' || event.sourceId !== 1 || this.world.systems.vehicles?.bicycle.riding) return;
      const key = Object.entries(this.state.spawned).find(([, id]) => id === event.targetId)?.[0];
      if (!key) return;
      const group = this.encounterFor(key);
      if (
        !group ||
        !['setpiece-quarantine-gate', 'setpiece-burning-convoy', 'setpiece-dark-underpass', 'setpiece-field-hospital'].includes(group.id)
      )
        return;
      const gateId = this.state.roadblockGates?.[group.id],
        gate = gateId === undefined ? undefined : this.world.entities.get(gateId);
      const player = this.world.entities.get(1);
      if (gate && player && dHypot(player.transform.x - gate.transform.x, player.transform.z - gate.transform.z) <= 40) {
        if (!this.state.roadblockFootFight?.[group.id]) {
          (this.state.roadblockFootFight ??= {})[group.id] = true;
          (this.state.roadblockFootFightAt ??= {})[group.id] = event.tick;
        }
        const slotKey = key.replace(/:\d+$/, '');
        ((this.state.roadblockFootHits ??= {})[group.id] ??= {})[slotKey] = true;
      }
    });
    // Hazard damage runs after the normal encounter update. Resolve a final
    // cohort death synchronously so a cleared gate does not wait a tick.
    world.events.on('combat.kill', event => {
      if (
        event.type === 'combat.kill' &&
        !event.downed &&
        Object.values(this.state.spawned).includes(event.targetId) &&
        this.world.systems.missions?.state.phase === 'playing'
      )
        this.updateRoadblockClearance();
    });
    world.events.on('player.died', event => {
      if (event.type !== 'player.died' || !this.world.systems.infected) return;
      // A death freezes every released cohort: members killed on this attempt
      // stay dead across the restore, living ones are carried back into play.
      // The ledger is captured here, before any death-window admission adds
      // keys the checkpoint never held; only these slots are consumed.
      // Survivors still waiting for admission must survive another retry.
      this.death = { died: true, ledger: new Set() };
      const sleeping = new Map([...(this.world.systems.chunks?.inactiveEntities() ?? [])].map(actor => [actor.id, actor]));
      const courier = this.world.entities.get(1)!.transform;
      for (const [key, id] of Object.entries(this.state.spawned)) {
        if (key.startsWith('dispersal-assault:')) continue;
        this.death.ledger.add(key);
        const actor = this.world.entities.get(id) ?? sleeping.get(id);
        if (!actor || actor.corpse || (actor.health.current <= 0 && (actor.infected?.recoverAt ?? -1) < 0)) continue;
        const group = this.encounterFor(key);
        const engaged = dHypot(actor.transform.x - courier.x, actor.transform.z - courier.z) < respawnRule.pursueM;
        if (group)
          this.carried.set(key, {
            archetype: actor.archetype,
            x: actor.transform.x,
            z: actor.transform.z,
            group: group.id,
            region: group.region,
            engaged,
          });
      }
    });
    world.events.on('prop.broken', event => {
      if (event.type !== 'prop.broken' || !this.state.convoyCrates?.includes(event.id)) return;
      const supplies = (this.state.convoySupplies ??= {}),
        key = String(event.id),
        crate = world.entities.get(event.id);
      if (supplies[key] || !crate || !world.systems.pickups) return;
      supplies[key] = world.systems.pickups.spawn('throwable', crate.transform, 'weapon.molotov');
    });
    world.events.on('sim.tick', event => {
      if (event.type === 'sim.tick') this.pressure(event.tick);
    });
  }
  /** Living (or recoverable) ordinary infected, excluding the Mega: the L10-04 route budget's measure. Includes the
   * bodies asleep in the chunks around the courier; they wake as soon as the count allows, so leaving them out let
   * cohorts and pressure refill the budget first (low: six slept 150 m behind her, woke at once at 2699,65: 10 -> 16). */
  private ordinaryAlive(): number {
    const at = this.world.entities.get(1)!.transform;
    let n = this.world.systems.chunks?.sleepingInfectedNear(at) ?? 0;
    // A recovering body left far behind her stands up as a lost straggler (released below); it holds no slot meanwhile.
    const recoversNear = (e: EntitySnapshot) =>
      (e.infected?.recoverAt ?? -1) >= 0 && dHypot(e.transform.x - at.x, e.transform.z - at.z) <= lostStragglerM;
    for (const e of this.world.systems.infected!.active)
      if (!e.corpse && !e.infected?.pursuit && (e.health.current > 0 || recoversNear(e))) n++;
    return n;
  }
  /** Release living route hunters that fell far behind the courier out of her frame (see `stragglerLimits`). Their authored slot
   * stays consumed, so a cohort never re-spawns a member (a lost roadblock member counts as cleared: high/complete held the
   * quarantine gate shut with one runner searching 190 m back at the hangar while the Mega killed her 27 times at the barrier).
   * The Mega, emerging figures and the finale stay. */
  private releaseLostStragglers(): void {
    const w = this.world,
      ai = w.systems.infected!,
      player = w.entities.get(1)!.transform;
    const slotOf = new Map(Object.entries(this.state.spawned).map(([key, id]) => [id, key]));
    for (const e of [...ai.active]) {
      if (e.corpse || e.health.current <= 0 || e.infected?.pursuit || e.emerging) continue;
      const key = slotOf.get(e.id);
      const { behind, away } = stragglerLimits(player.x, key);
      if (e.transform.x > player.x - behind || dHypot(e.transform.x - player.x, e.transform.z - player.z) <= away) continue;
      if (ai.director.inFrame(e.transform, 1.1, true)) continue;
      if (key?.startsWith('dispersal-assault:')) continue;
      if (key) this.state.spawned[key] = RETIRED_SLOT;
      ai.release(e);
    }
  }
  snapshot(): CureEncounterState {
    return structuredClone(this.state);
  }
  /** Tick fields of the snapshot (the checkpoint seam rebases them before `restore`). */
  readonly ticks = cureEncounterTicks;
  /** Upgrade a pre-F7 checkpoint seam: `pressureTick` was the encounter clock, always the checkpoint tick it is rebased to. */
  migrate(value: unknown): unknown {
    if (!value || typeof value !== 'object') return value;
    const state = structuredClone(value) as Record<string, unknown>;
    delete state.pressureTick;
    return state;
  }
  restore(value: unknown): void {
    const { died, ledger } = this.death;
    this.death = freshDeath();
    const retainedAssault =
      died && this.world.systems.missions?.state.states['cure-installed']
        ? {
            assaultTicks: this.state.assaultTicks,
            assaultWave: this.state.assaultWave,
            nextAssaultAt: this.state.nextAssaultAt,
            assaultBreach: this.state.assaultBreach,
            assaultAnnouncedWave: this.state.assaultAnnouncedWave,
          }
        : undefined;
    const retainedRoadblock = died
      ? {
          mountedApproach: structuredClone(this.state.roadblockMountedApproach ?? {}),
          dismounted: structuredClone(this.state.roadblockDismounted ?? {}),
          footFight: structuredClone(this.state.roadblockFootFight ?? {}),
          footFightAt: structuredClone(this.state.roadblockFootFightAt ?? {}),
          footHits: structuredClone(this.state.roadblockFootHits ?? {}),
        }
      : undefined;
    const incoming = structuredClone(value as CureEncounterState);
    // A death retry resumes released encounters rather than replaying them:
    // every slot the checkpoint predates stays consumed (kills made on the
    // failed attempt are kept), so the release loop can never hand the
    // courier a fresh full cohort on every retry. Survivors wait for
    // re-admission where they stood, so nothing stacks either.
    const discarded = died ? [...ledger] : [];
    this.state = incoming;
    this.state.weapons ??= {};
    if (retainedRoadblock) {
      this.state.roadblockMountedApproach = { ...retainedRoadblock.mountedApproach, ...this.state.roadblockMountedApproach };
      this.state.roadblockDismounted = { ...retainedRoadblock.dismounted, ...this.state.roadblockDismounted };
      this.state.roadblockFootFight = { ...retainedRoadblock.footFight, ...this.state.roadblockFootFight };
      this.state.roadblockFootFightAt = { ...retainedRoadblock.footFightAt, ...this.state.roadblockFootFightAt };
      this.state.roadblockFootHits = structuredClone(retainedRoadblock.footHits);
      for (const [group, slots] of Object.entries(incoming.roadblockFootHits ?? {}))
        this.state.roadblockFootHits[group] = { ...this.state.roadblockFootHits[group], ...slots };
    }
    // Runtime roadblock walls are owned by Interactables rather than the
    // entity snapshot. A fresh save resume must rebuild their geometry too.
    for (const [group, id] of Object.entries(this.state.roadblockGates ?? {})) {
      const gate = this.world.entities.get(id);
      if (gate?.archetype !== 'device.l10-roadblock' || !gate.interactable) {
        delete this.state.roadblockGates![group];
        continue;
      }
      const { x, z } = gate.transform;
      const halfZ = roadblockHalfZ;
      this.world.systems.interactables!.block(id, { x, y: 0.7, z, halfX: 0.2, halfY: 1.2, halfZ }, { faceReach: true });
      if (gate.interactable.open) this.world.systems.interactables!.unblock(id);
    }
    if (retainedAssault) {
      this.state.assaultTicks = Math.max(this.state.assaultTicks ?? 0, retainedAssault.assaultTicks ?? 0);
      this.state.assaultWave = Math.max(this.state.assaultWave ?? 0, retainedAssault.assaultWave ?? 0);
      this.state.nextAssaultAt = Math.max(this.state.nextAssaultAt ?? 0, retainedAssault.nextAssaultAt ?? 0);
      this.state.assaultBreach ||= retainedAssault.assaultBreach;
      this.state.assaultAnnouncedWave = Math.max(this.state.assaultAnnouncedWave ?? 0, retainedAssault.assaultAnnouncedWave ?? 0);
    }
    const slots = (this.state.spawned ??= {});
    for (const key of discarded) {
      // The checkpoint may contain an older version of this same cohort.
      // Remove its live copy before re-admitting the survivor from the failed
      // attempt; a killed member stays retired instead of returning at full HP.
      const restored = this.world.entities.get(slots[key]);
      if (restored?.infected && !restored.corpse && restored.health.current > 0) this.world.systems.infected?.release(restored);
      slots[key] = RETIRED_SLOT;
    }
    this.world.systems.infected?.population.reserve('L10.finale-entry', this.state.finaleEntrySlot ? 1 : 0);
    for (const [id, scare] of Object.entries(this.state.farmScares ?? {})) if (scare.actor === undefined) delete this.state.farmScares![id];
  }
  /** Ordinary off-camera arrivals replace pressure lost to outpaced hunters; installed-cure retries belong to the finale. */
  private pressure(tick: number): void {
    const w = this.world,
      ai = w.systems.infected,
      chunks = w.systems.chunks,
      mission = w.systems.missions;
    // The crash opening has its own authored encounters; replacement rows
    // begin after its first minute, when the normal population pacing resumes.
    if (
      tick <= 3600 ||
      tick % 120 !== 0 ||
      tick - (this.state.pressureAttackAt ?? 0) < 600 ||
      !ai ||
      !chunks ||
      mission?.state.phase !== 'playing' ||
      mission.state.states['cure-installed'] ||
      w.storyLock
    )
      return;
    const player = w.entities.get(1)!;
    if (player.health.current <= 0) return;
    const at = { x: player.transform.x + 40, z: player.transform.z };
    // Assault-style admission pacing: hold the next off-camera row while the
    // previous one still hunts her. Stacked rows (a fresh 8–12 sprinters every
    // 15 s while the last row is still closing) grind a walking courier down
    // where a running one simply outpaces them; admitting replacement
    // pressure keeps the lane alive without machine-gunning it.
    let hunting = 0;
    for (const e of ai.active)
      if (
        e.health.current > 0 &&
        e.infected &&
        !e.infected.encounterRegion &&
        !e.infected.pursuit &&
        dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 60
      )
        hunting++;
    if (hunting >= 3) return;
    // Never stage a replacement row beyond a shut roadblock: it bunches at the barrier out of her reach (high: four sprinters
    // stood 8 m past the closed quarantine gate for minutes once the route budget had room).
    for (const id of Object.values(this.state.roadblockGates ?? {})) {
      const gate = w.entities.get(id);
      if (gate?.interactable && !gate.interactable.open && gate.transform.x > player.transform.x - 5 && gate.transform.x < at.x + 40)
        return;
    }
    let ordinary = this.ordinaryAlive();
    // One slot stays spare for the next authored arrival.
    const room = () => ai.population.admits(1, 'ordinary', { cap: ai.population.cap - 1 }) && ordinary < curePressureBudget;
    if (!room() || !chunks.resident(at.x, at.z)) return;
    for (const offset of [-11, -9, -7, -5, -3, -1, 1, 3, 5, 7, 9, 11]) {
      if (!room()) break;
      const point = cureEncounterSpot(
        ai.nav,
        { x: at.x, z: at.z + offset, archetype: 'infected.sprinter' },
        (x, z) => !insideCureHangar({ x, z }) && chunks.resident(x, z) && ai.director.safe('infected.sprinter', { x, z }),
        33,
      );
      if (!point) continue;
      const id = ai.spawn('infected.sprinter', point, { state: 'chase' });
      ai.pursueTarget(id, 1);
      ordinary++;
    }
  }
  update(): void {
    const w = this.world,
      ai = w.systems.infected,
      chunks = w.systems.chunks,
      mission = w.systems.missions;
    if (!ai || !chunks || mission?.state.phase !== 'playing') return;
    this.hospitalTents();
    // The console's authored cohort owns its slots: ambient pressure — the resident director and the
    // chunk stream's farthest-first excess trim — must not eat the wave the console announced. The s165
    // pressure gate left the hold's ambient count at cap when the assault opened, so wave 0 admitted 5
    // of its 7 slots and the late arrivals were trimmed before they could fight. Reserve every living
    // assault member plus the slots the current wave still owes; the count cap then trims only ambient
    // hunters around them, and the assault's own admission gate keeps cancelling its own reservation.
    const chargeComplete = (mission.state.counters['charge-ticks'] ?? 0) >= 3600;
    const assaultGroup = cureEncounters.find(group => group.assault);
    const waveIndex = this.state.assaultWave ?? 0;
    const livingAssault = Object.entries(this.state.spawned).filter(
      ([key, id]) =>
        key.startsWith('dispersal-assault:') &&
        !key.startsWith('dispersal-assault:service:') &&
        (w.entities.get(id)?.health.current ?? 0) > 0,
    ).length;
    // Service arrivals consume their director occupant slot, but do not reserve
    // a second slot as though they were members of the authored station cohort.
    const owedAssault =
      assaultGroup && !chargeComplete
        ? cureAssaultSlots(assaultGroup, waveIndex, !!mission.state.states['mega-dead']).filter(
            slot => this.state.spawned[`${slot.key}:${waveIndex}`] === undefined,
          ).length
        : 0;
    const wantedReservation =
      mission.state.states['cure-installed'] && !mission.state.states['cure-released'] ? livingAssault + owedAssault : 0;
    ai.population.reserve('L10.assault', wantedReservation);
    // When the release prompt appears the courier still has to get past
    // survivors of the fight, but the service door stops feeding new ones.
    if (mission.state.states['cure-released'] || (chargeComplete && mission.state.states['mega-dead'])) {
      if (this.state.finaleEntrySlot) {
        ai.population.release('L10.finale-entry');
        this.state.finaleEntrySlot = false;
      }
      return;
    }
    // Keep the finale assault clock alive from cure installation. The courier
    // can kill the Mega or fight at the gun before she activates the console;
    // that early route must not create a quiet pre-charge seam.
    const assaultActive = !!mission.state.states['cure-installed'];
    // g-l10-console: the respawn's mercy window holds the assault (admissions, clock) and the charge (LevelTenFinale).
    const regroup = assaultActive && !!respawnHold(w);
    if (assaultActive && !chargeComplete && !regroup) this.state.assaultTicks = (this.state.assaultTicks ?? 0) + 1;
    const consoleAt = mission.def.anchors['cure-console'];
    const courier = w.entities.get(1)!;
    const assaultApproach =
      !!mission.state.states['cure-installed'] &&
      !!consoleAt &&
      dHypot(courier.transform.x - consoleAt.x, courier.transform.z - consoleAt.z) <= finale.holdRadius - 20;
    if ((assaultActive || assaultApproach) && !regroup) this.runAssault(courier);
    this.updateRoadblockClearance();
    if (w.tick % 10 !== 0) return;
    if (w.tick % 60 === 0 && !assaultActive) this.releaseLostStragglers();
    const player = w.entities.get(1)!;
    this.regionPickups(player, assaultActive);
    updateFarmScares(w, (this.state.farmScares ??= {}));
    const pendingScares = Object.values(this.state.farmScares).filter(s => s.actor === undefined).length;
    this.admitCarried(Math.max(1, pendingScares));
    this.roadsideUpkeep(player);
    const released = (this.state.released ??= []),
      lanes = (this.state.laneOffsets ??= {});
    const pacedWaves = (this.state.pacedWave ??= {});
    const c: GroupTick = { assaultActive, waveIndex, consoleAt, player, released, lanes, pacedWaves, pendingScares };
    // At full charge the assault clock freezes. Hand reinforcements to the
    // service entrance instead of reissuing the frozen wave on each retry.
    for (const group of [...cureEncounters, ...curePaceEncounters]) {
      if (group.assault && (regroup || chargeComplete)) continue;
      this.cohorts.updateGroup(group, c);
    }
    // Paced waves keep tracking the courier's current position instead of the release-time spot they were pressed at: while she
    // is still at the set piece's ground, every living member is re-sent at her live position, so a walking courier meets them as
    // a fight and they never roam off to their search origins. Once she has moved on, the ordinary disengage rule owns the
    // survivors again (the finale assault keeps its own authored pressure, and a member far behind her is left to that rule
    // rather than re-sent). Hiding in the corn breaks the re-send (PO 12-17): they search where they last sensed her.
    if (!assaultActive && w.tick >= (this.state.pacedPress ?? 0) && !w.systems.infected!.hearing.concealed(player.transform)) {
      this.state.pacedPress = w.tick + 300;
      for (const group of [...cureEncounters, ...curePaceEncounters]) {
        if (
          !(pacedSetPieces as readonly string[]).includes(group.id) ||
          !released.includes(group.id) ||
          player.transform.x - group.at[0] > 60
        )
          continue;
        for (const slot of cureEncounterSlots(group)) {
          const id = this.state.spawned[`${slot.key}:0`];
          const e = id === undefined || id === RETIRED_SLOT ? undefined : w.entities.get(id);
          if (!e || e.health.current <= 0 || e.infected!.pursuit) continue;
          const gateId = this.state.roadblockGates?.[group.id];
          const closedGate = gateId !== undefined && !w.entities.get(gateId)?.interactable?.open;
          if (!closedGate && e.transform.x < player.transform.x - 24) continue;
          if (closedGate || dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= 140)
            ai.press(e.id, 1, w.tick + 600);
        }
      }
    }
  }
  /** Hospital tent figures are admitted off camera and held at the entrance until the hospital beat. */
  private hospitalTents(): void {
    const w = this.world,
      ai = w.systems.infected!,
      chunks = w.systems.chunks!,
      mission = w.systems.missions!;
    // Admit the tent figures off camera through the director. The brief
    // emergence hold keeps their silhouettes at the entrance until the
    // hospital beat, then returns them to ordinary pursuit and combat.
    const hospitalApproach = w.entities.get(1);
    if (
      mission.state.states['l10-finale-beat-8'] &&
      this.state.hospitalOpenAt !== undefined &&
      this.state.hospitalStageReleaseAt === undefined &&
      hospitalApproach &&
      hospitalApproach.transform.x > 1649
    )
      this.state.hospitalStageReleaseAt = w.tick + 30;
    for (const [i, z] of [82, 88].entries()) {
      const key = `setpiece-field-hospital:stage:${i}:0`,
        at = { x: 1652.5, z };
      let id = this.state.spawned[key];
      if (
        id === undefined &&
        hospitalApproach &&
        hospitalApproach.transform.x > 1620 &&
        hospitalApproach.transform.x < 1646 &&
        ai.population.admits() &&
        chunks.resident(at.x, at.z) &&
        ai.nav.clear(at.x, at.z, 0.35) &&
        ai.director.safe('infected.runner', at)
      ) {
        id = ai.spawn('infected.runner', at, { state: 'idle', yaw: Math.PI, encounterRegion: 'destroyed-corridor' });
        this.state.spawned[key] = id;
        w.entities.get(id)!.emerging = true;
      }
      const actor = id === undefined ? undefined : w.entities.get(id);
      if (!actor?.emerging) continue;
      if (actor.health.current <= 0) {
        actor.emerging = undefined;
        continue;
      }
      if (this.state.hospitalStageReleaseAt !== undefined && w.tick >= this.state.hospitalStageReleaseAt) {
        actor.emerging = undefined;
        ai.pursueTarget(actor.id, 1);
      } else {
        actor.transform.yaw = Math.PI + dSin((w.tick + i * 45) / 30) * 0.18;
        if (actor.combat) actor.combat.staggerUntil = w.tick + 2;
      }
    }
  }
  /** The finale assault clock: waves escalate with the charge, are announced, and the finale entry is staged. */
  private runAssault(courier: EntitySnapshot): void {
    const w = this.world,
      mission = w.systems.missions!;
    // Keep the four-second escalation clock (and saved wave keys). While the
    // Mega is hunting, open one five-second admission window every fourth
    // beat. An early kill leaves the full defence to the ordinary waves.
    const stride = mission.state.states['mega-dead'] ? 1 : 4;
    const beat = Math.floor((this.state.assaultTicks ?? 0) / assaultWavePeriod);
    const wave = beat - (beat % stride);
    this.state.assaultWave = Math.max(this.state.assaultWave ?? 0, wave);
    this.state.nextAssaultAt = ((this.state.assaultWave ?? 0) + 1) * assaultWavePeriod;
    const activeWave = this.state.assaultWave ?? 0;
    if (this.state.assaultAnnouncedWave !== activeWave) {
      this.state.assaultAnnouncedWave = activeWave;
      w.events.emit({ type: 'mission.signal', tick: w.tick, name: `cure-assault-wave-${activeWave}` });
    }
    if (!this.state.finaleEntry) {
      const district = w.systems.districts!.districts.find(d => d.id === 'D-CURE')!;
      const door = layoutHouseDoors(district.layout, district.origin).find(d => d.house === 'kit.zoo-tunnel-mouth:l10-service');
      const c = mission.def.anchors['cure-console'];
      const route = ['dispersal-stair-foot', 'dispersal-stair-top', 'dispersal-gun'].map(name => cure.anchors[name] as [number, number]);
      if (door)
        this.state.finaleEntry = {
          ...door,
          sx: c.x + finale.serviceEntry.spawn[0],
          sz: c.z + finale.serviceEntry.spawn[1],
          route,
          ox: route[2][0],
          oz: route[2][1],
          next: 0,
          ids: [],
          finishRoute: true,
          speedMs: 1.7,
        };
    }
    this.finaleEntry(courier, stride);
  }
  /** The staged finale entry: the cohort breaching through the entry while the courier holds the console. */
  private finaleEntry(courier: EntitySnapshot, stride: number): void {
    const w = this.world,
      ai = w.systems.infected!,
      chunks = w.systems.chunks!,
      mission = w.systems.missions!;
    const entry = this.state.finaleEntry;
    if (!entry) return;
    if (!this.state.assaultBreach && (mission.state.counters['charge-ticks'] ?? 0) >= 1800) {
      this.state.assaultBreach = true;
      w.events.emit({ type: 'mission.signal', tick: w.tick, name: 'cure-assault-breach' });
      w.events.emit({ type: 'vfx.effect', tick: w.tick, kind: 'smoke', position: { x: entry.x, y: 0, z: entry.z }, radius: 5 });
    }
    // A single reinforcement every six seconds keeps the stairs contested
    // during the boss duel. Without the Mega the breach returns to 1.5 s.
    if (w.tick >= (this.state.finaleEntryNext ?? 0)) {
      if (!this.state.finaleEntrySlot) {
        ai.population.reserve('L10.finale-entry', 1);
        this.state.finaleEntrySlot = true;
      } else if (ai.population.admits(1, 'ordinary', { release: 1 })) {
        const livingButchers = ai.active.filter(e => e.archetype === 'infected.butcher' && e.health.current > 0).length;
        const heavyBreach = this.state.assaultBreach && livingButchers === 0;
        const archetype = heavyBreach
          ? 'infected.butcher'
          : entry.ids.length % 2 === 1
            ? 'infected.sprinter'
            : entry.ids.length % 3 === 2
              ? 'infected.firefighter'
              : 'infected.runner';
        // PO 2026-11-20 ("Zombies popping out of nowhere and directly attack me ... Aweful"): s189 admitted these
        // 3 m from the courier in plain view. Arrivals now enter out of sight (director.safe: >= 18 m, offscreen or
        // occluded, nav-clear) — the service tunnel mouth first, else a ring 22–30 m around her — and run in.
        const ring = [0, 1, 2, 3, 4, 5, 6, 7].map(k => {
          const angle = (((entry.ids.length * 3 + k) % 8) * Math.PI) / 4,
            distance = 22 + (k % 3) * 4;
          return { x: courier.transform.x + dCos(angle) * distance, z: courier.transform.z + dSin(angle) * distance };
        });
        // Spawn at the service threshold first, then its staged spawn point
        // and nearby offscreen/occluded ring spots. The threshold is close
        // enough to join the mounted-platform fight without appearing in
        // the courier's sight.
        const candidates = [{ x: entry.x, z: entry.z }, { x: entry.sx, z: entry.sz }, ...ring];
        const district = w.systems.districts!.districts.find(d => d.id === 'D-CURE')!;
        const radius = infectedDef(archetype).radius;
        const tanks = district.layout.colliders.filter(c => c.id.startsWith('kit.dispersal-tank'));
        // The tank's supports leave nav-clear islands under its body. A
        // service arrival admitted there cannot leave the enclosed pocket.
        const clearTank = (x: number, z: number) =>
          !tanks.some(
            c =>
              x + radius > c.aabb.min[0] + district.origin[0] &&
              x - radius < c.aabb.max[0] + district.origin[0] &&
              z + radius > c.aabb.min[2] + district.origin[1] &&
              z - radius < c.aabb.max[2] + district.origin[1],
          );
        const spot = candidates
          .map(c =>
            cureEncounterSpot(
              ai.nav,
              { ...c, archetype },
              (x, z) => clearTank(x, z) && !insideCureHangar({ x, z }) && chunks.resident(x, z) && ai.director.safe(archetype, { x, z }),
              9,
            ),
          )
          .find(Boolean);
        if (!spot) {
          this.state.finaleEntryNext = w.tick + 30;
        } else {
          const { x, z } = spot;
          const support = w.systems.districts?.groundHeight(x, z) ?? 0;
          const id = ai.spawn(archetype, { x, y: support + 0.7, z }, { state: 'chase' });
          const actor = w.entities.get(id)!;
          actor.transform.y = support + 0.7;
          chargeArrival(ai, id, 1);
          entry.ids.push(id);
          this.state.finaleEntryNext = w.tick + 90 * stride;
          this.state.spawned[`dispersal-assault:service:${entry.ids.length}:${this.state.assaultWave ?? 0}`] = id;
        }
      }
    }
  }
  /** The region crowd cap, the corgi toy, the story weapon finds and the convoy barrels and crates once their chunks load. */
  private regionPickups(player: EntitySnapshot, assaultActive: boolean): void {
    const w = this.world,
      chunks = w.systems.chunks!,
      mission = w.systems.missions!;
    const current =
      cure.regions.find(r => player.transform.x >= r.envelope[0][0] && player.transform.x <= r.envelope[1][0]) ?? cure.regions.at(-1)!;
    const depth = cure.threatDepth.find(r => r.region === current.id)!,
      deep = current.id === 'destroyed-corridor' || current.id === 'dispersal-complex';
    this.populationCap = assaultActive ? 22 : Math.min(deep ? 70 : 60, depth.resident.high[1] * (deep ? 5 : 4));
    applyPopulationPolicy(w.systems.infected!.population, this.worldFlags().population!);
    if (!this.state.toy && !mission.state.items.includes('corgi-toy') && chunks.resident(cureCorgiToy.x, cureCorgiToy.z))
      this.state.toy = w.systems.pickups!.spawn('item', cureCorgiToy, 'corgi-toy');
    const weapons = (this.state.weapons ??= {});
    for (const pickup of cureWeaponPickups) {
      const at = cure.anchors[pickup.anchor];
      if (weapons[pickup.id] || !at || !chunks.resident(...at) || player.weapons?.RIGHT.rack.some(s => s.id === pickup.action)) continue;
      // Story finds are taken on approach at the G-10 ground reach (1.5 m, PO 10-31 "just take it when I come close"; 4.5 m took
      // them from outside the row, 0.6 m was too tight). A find she carries (kept across a death retry by keptPickups.ts while
      // the restored ledger predates its spawn) is never placed twice; retained finds always go to the RIGHT rack.
      weapons[pickup.id] = w.systems.combat!.pickups.spawn(pickup.action, { x: at[0], z: at[1] }, false, { retain: true, reachM: 1.5 });
    }
    if (!this.state.convoyBarrels && cureConvoyBarrels.every(([x, z]) => chunks.resident(x, z)))
      this.state.convoyBarrels = cureConvoyBarrels.map(([x, z]) => w.systems.hazards!.spawn('barrel', { x, z }));
    if (!this.state.convoyCrates && cureConvoyCrates.every(([x, z]) => chunks.resident(x, z)))
      this.state.convoyCrates = cureConvoyCrates.map(([x, z]) => w.systems.hazards!.spawn('crate', { x, z }));
  }
  /** Medkits, the roadblock cohorts re-sent at the courier and authored groups kept from idling ahead of her. */
  private roadsideUpkeep(player: EntitySnapshot): void {
    const w = this.world,
      ai = w.systems.infected!,
      chunks = w.systems.chunks!;
    for (const kit of cureMedkits) {
      if (this.state.medkits[kit.id] || !chunks.resident(...kit.at)) continue;
      this.state.medkits[kit.id] = w.systems.pickups!.spawn('medkit', { x: kit.at[0], z: kit.at[1] });
    }
    // A closed roadblock opens only once its whole cohort is down. While the courier fights on foot at the
    // barrier, members hanging back (the quarantine hazmat 50–70 m behind her in 'alerted', the hospital nurse)
    // are re-sent at her live position every 5 s, so the gate fight ends as a fight instead of a 2–3 minute
    // wait at a shut gate (low/complete trace: 180 s at the field hospital; one hazmat holding the quarantine gate).
    if (w.tick % 300 === 0)
      for (const group of curePaceEncounters) {
        const gateId = this.state.roadblockGates?.[group.id],
          gate = gateId === undefined ? undefined : w.entities.get(gateId);
        if (!gate?.interactable || gate.interactable.open || !this.state.roadblockDismounted?.[group.id]) continue;
        if (dHypot(gate.transform.x - player.transform.x, gate.transform.z - player.transform.z) > 40) continue;
        for (const slot of cureEncounterSlots(group)) {
          const id = this.state.spawned[`${slot.key}:0`],
            e = id === undefined || id === RETIRED_SLOT ? undefined : w.entities.get(id);
          if (
            e &&
            e.health.current > 0 &&
            !e.corpse &&
            !e.emerging &&
            dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 25
          ) {
            // A member that six presses (30 s) in a row could not bring within 25 m is wedged out of her sight (seed 2 low: a
            // quarantine runner stood at 2979,55 in 'attracted' for the whole run and held the gate shut). It is lost: the slot
            // retires, which counts as cleared, and the fight at the barrier ends with the members who did arrive.
            const presses = (this.roadblockPresses.get(e.id) ?? 0) + 1;
            this.roadblockPresses.set(e.id, presses);
            if (presses >= 6 && !ai.director.inFrame(e.transform, 1.1, true)) {
              this.state.spawned[`${slot.key}:0`] = RETIRED_SLOT;
              ai.release(e);
              continue;
            }
            chargeAt(ai, e.id, 1, w.tick + 600);
          } else if (e) this.roadblockPresses.delete(e.id);
        }
      }
    // Authored groups retain ordinary attacks, but never lapse into an idle line ahead of an approaching courier (in the corn they lose her).
    for (const e of ai.active)
      if (
        e.health.current > 0 &&
        !ai.hearing.concealed(player.transform) &&
        e.infected?.encounterRegion &&
        !e.infected.pursuit &&
        ['idle', 'wander'].includes(e.infected.state) &&
        (e.infected.pressureTarget?.until ?? 0) <= w.tick &&
        dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 160
      )
        ai.pursueTarget(e.id, 1);
  }
  /** A rage roar requests the next escort wave through the same cap/breather gate. */
  callWave(): void {
    const clock = this.state.assaultTicks ?? 0;
    const earliest = Math.max(clock, (this.state.lastAssaultAdmission ?? -1500) + 1500);
    this.state.nextAssaultAt = Math.min(this.state.nextAssaultAt ?? earliest, earliest);
    this.world.events.emit({ type: 'mission.signal', tick: this.world.tick, name: 'mega-escort-called' });
  }
  /** Open once the admitted cohort is down; recovering bodies remain in play. */
  private updateRoadblockClearance(): void {
    const w = this.world;
    for (const group of curePaceEncounters) {
      const id = this.state.roadblockGates?.[group.id];
      const gate = id === undefined ? undefined : w.entities.get(id);
      if (!gate?.interactable || gate.interactable.open || !this.state.roadblockDismounted?.[group.id]) continue;
      const slots = cureEncounterSlots(group);
      let cleared = true;
      for (const slot of slots) {
        const key = `${slot.key}:0`,
          actorId = this.state.spawned[key];
        if (this.carried.has(key)) {
          cleared = false;
          continue;
        }
        if (actorId === undefined) continue;
        if (actorId === RETIRED_SLOT) continue;
        const actor = w.entities.get(actorId);
        if (actor && actor.health.current <= 0) {
          if ((actor.infected?.recoverAt ?? -1) < 0) this.state.spawned[key] = RETIRED_SLOT;
        } else cleared = false;
      }
      if (cleared) {
        gate.interactable.open = true;
        gate.interactable.completed = true;
        gate.interactable.enabled = false;
        w.systems.interactables!.unblock(gate.id);
      }
    }
  }
  private encounterFor(key: string): CureEncounter | undefined {
    return [...cureEncounters, ...curePaceEncounters].find(
      group => !group.assault && cureEncounterSlots(group).some(slot => `${slot.key}:0` === key),
    );
  }
  /**
   * Re-admit death-retry survivors where they stood, or on their authored slot when that spot is no longer a fair admission.
   * Members that stood at the courier's death (her killers) always return to their authored slot: re-admitted where she fell,
   * they camped that spot at full health on every retry (2026-11-29: 31 high-tier deaths in a row at x 3065, z 68). Nothing is
   * admitted inside the respawn's cleared ring before its pursuit delay ends (low: dog/armored/sprinter re-admitted 24-40 m from
   * the l10-quarantine-gate anchor 0.1 s after the 150 m mercy clear).
   */
  private admitCarried(scareReserve: number): void {
    if (!this.carried.size) return;
    const w = this.world,
      ai = w.systems.infected!,
      chunks = w.systems.chunks!;
    // Never admit while the courier lies dying: the checkpoint restore rebuilds
    // the world anyway, and a death-window admission would silently consume the
    // carried member it placed.
    if (w.entities.get(1)!.health.current <= 0) return;
    for (const [key, member] of this.carried) {
      const room = ai.population.admits(1, 'ordinary', { cap: ai.population.cap - scareReserve });
      const dogs =
        member.archetype === 'infected.dog' &&
        ai.active.filter(e => e.archetype === member.archetype && (e.health.current > 0 || (e.infected?.recoverAt ?? -1) >= 0)).length >= 2;
      const alphas =
        member.archetype === 'infected.alpha' &&
        cureRegularAlphaCount(cureAlphaPopulation(w), member.region) >= cureAlphaCap(member.region);
      if (!room || dogs || alphas) continue;
      const hold = respawnHold(w);
      const fair = (x: number, z: number) =>
        !insideCureHangar({ x, z }) &&
        chunks.resident(x, z) &&
        ai.director.safe(member.archetype, { x, z }) &&
        (!hold || dHypot(x - hold.x, z - hold.z) >= hold.radius);
      const group = [...cureEncounters, ...curePaceEncounters].find(g => g.id === member.group);
      const slot = group ? cureEncounterSlots(group).find(s => `${s.key}:0` === key) : undefined;
      const lane = (this.state.laneOffsets ?? {})[member.group] ?? 0;
      const at =
        !member.engaged && fair(member.x, member.z)
          ? { x: member.x, z: member.z }
          : slot
            ? cureEncounterSpot(ai.nav, { ...slot, z: slot.z + lane }, fair, 33)
            : null;
      if (!at) continue;
      const id = ai.spawn(member.archetype, at, { state: 'chase', encounterRegion: member.region });
      this.state.spawned[key] = id;
      this.carried.delete(key);
      if (member.group.startsWith('dispersal-assault')) chargeArrival(ai, id, 1);
      else ai.pursueTarget(id, 1);
    }
  }
}

/** Test-only seam: the same LevelTenEncounters typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelTenEncounters) =>
  target as unknown as {
    releaseLostStragglers: LevelTenEncounters['releaseLostStragglers'];
    admitCarried: LevelTenEncounters['admitCarried'];
  };
