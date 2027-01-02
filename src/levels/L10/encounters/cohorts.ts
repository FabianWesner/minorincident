import { chargeArrival } from './assault';
/** Authored cohort release and paced or assault slot admission in their original tick order. */
import type { LevelTenEncounters } from '../LevelTenEncounters';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';
import { finale } from '../data/finale';
import { cure } from '../district';
import {
  cureAssaultSlots,
  cureEncounters,
  curePaceEncounters,
  cureEncounterSlots,
  cureRoadsideSpot,
  type CureEncounter,
} from '../encounters';
import { cureAlphaCap } from '../alphaContracts';
import { cureArrivalSpot, firstArrivalSpot } from './arrivalSpot';
import { dHypot, dCos, dSin } from '../../../core/deterministicMath';
import {
  RETIRED_SLOT,
  pacedSetPieces,
  pacedWaveSize,
  standingAheadM,
  pacedWaveLiving,
  cureRouteBudget,
  cureBeatHeadroom,
  assaultWavePeriod,
  prechargeAssaultDelay,
  finaleTrickle,
} from './tuning';
type L10Anchor = NonNullable<SimWorld['systems']['missions']>['def']['anchors'][string];
type L10Group = (typeof cureEncounters)[number] | (typeof curePaceEncounters)[number];
type L10Slot = ReturnType<typeof cureEncounterSlots>[number];
/** The per-tick state the group steps share (`LevelTenEncounters.update`). */
export interface GroupTick {
  assaultActive: boolean;
  waveIndex: number;
  consoleAt: L10Anchor | undefined;
  player: EntitySnapshot;
  released: string[];
  lanes: Record<string, number>;
  pacedWaves: Record<string, number>;
  pendingScares: number;
}
export class EncounterCohorts {
  constructor(
    private readonly world: SimWorld,
    private readonly owner: LevelTenEncounters,
    private readonly ordinaryAlive: () => number,
  ) {}
  /** Protect living station fighters and slots still owed from ambient population trimming.
   * Service arrivals already occupy director slots and must not reserve a second place. */
  assaultReservation(wave: number, chargeComplete: boolean): number {
    const { states } = this.world.systems.missions!.state;
    if (!states['cure-installed'] || states['cure-released']) return 0;
    const { spawned } = this.owner.state;
    const living = Object.entries(spawned).filter(
      ([key, id]) =>
        key.startsWith('dispersal-assault:') &&
        !key.startsWith('dispersal-assault:service:') &&
        (this.world.entities.get(id)?.health.current ?? 0) > 0,
    ).length;
    const group = cureEncounters.find(g => g.assault);
    if (!group || chargeComplete) return living;
    const slots = cureAssaultSlots(group, wave, !!states['mega-dead']);
    return living + slots.filter(slot => spawned[`${slot.key}:${wave}`] === undefined).length;
  }
  /** Light continuous finale action: when fewer than `minAlive` ordinary infected are near the courier, admit the
   * authored trickle roles at safe offscreen spots on their own interval. Shared cap and residency rules apply. */
  finaleTrickle(courier: EntitySnapshot): void {
    const w = this.world,
      ai = w.systems.infected,
      chunks = w.systems.chunks,
      mission = w.systems.missions,
      state = this.owner.state;
    if (!ai || !chunks || mission?.state.phase !== 'playing' || mission.state.states['cure-released']) return;
    if (w.respawnRing && w.tick < w.respawnRing.until) return;
    if (w.tick < (state.trickleNextAt ?? 0)) return;
    const near = ai.active.filter(
      e =>
        e.health.current > 0 &&
        !e.corpse &&
        e.infected &&
        !e.infected.pursuit &&
        dHypot(e.transform.x - courier.transform.x, e.transform.z - courier.transform.z) <= finaleTrickle.nearM,
    ).length;
    if (near >= finaleTrickle.minAlive) return;
    let alive = near,
      seq = state.trickleSeq ?? 0,
      spawned = 0;
    for (const archetype of finaleTrickle.roles) {
      if (alive >= finaleTrickle.minAlive || !ai.population.admits(1, 'ordinary', { cap: ai.population.cap - 1 })) break;
      const ring = Array.from({ length: 12 }, (_, k) => {
        const angle = seq * 1.7 + k * (Math.PI / 6),
          distance = 22 + (k % 3) * 4;
        return { x: courier.transform.x + dCos(angle) * distance, z: courier.transform.z + dSin(angle) * distance };
      });
      const spot = firstArrivalSpot(w, archetype, ring);
      if (!spot) continue;
      const support = w.systems.districts?.groundHeight(spot.x, spot.z) ?? 0;
      const id = ai.spawn(archetype, { x: spot.x, y: support + 0.7, z: spot.z }, { state: 'chase' });
      w.entities.get(id)!.transform.y = support + 0.7;
      chargeArrival(ai, id, 1);
      state.spawned[`dispersal-trickle:${seq++}:${archetype}`] = id;
      alive++;
      spawned++;
    }
    state.trickleSeq = seq;
    state.trickleNextAt = w.tick + (spawned ? finaleTrickle.periodTicks : 60);
  }
  /** Drop encounter slots whose checkpoint body is absent from the restored world (the console retry snapshot filters a
   * living pack), so the authored finale wave is owed and admitted again after the regroup window. */
  pruneRestoredSlots(): void {
    const w = this.world,
      present = new Set(w.entities.values().map(e => e.id));
    for (const e of w.systems.chunks?.inactiveEntities() ?? []) present.add(e.id);
    for (const [key, id] of Object.entries(this.owner.state.spawned))
      if ((key.startsWith('dispersal-assault:') || key.startsWith('dispersal-trickle:')) && id !== RETIRED_SLOT && !present.has(id))
        delete this.owner.state.spawned[key];
  }
  /** One authored or paced group: release, set-piece beats, the assault clock, slots and admission. */
  updateGroup(group: L10Group, c: GroupTick): void {
    const w = this.world;
    const { assaultActive, waveIndex, consoleAt, player, released } = c;
    const assault = !!group.assault;
    if (assaultActive && !assault) return;
    if (group.offRoad && group.at[0] <= 909 && player.transform.x > 909) return;
    // The dispersal assault's opening wave paces itself on her arrival at the arena — the depot
    // ambush's own rule. The wave admits once she reaches the cure installation's apron (within
    // holdRadius - 20 of the console), so the cohort the console announces is already closing on her
    // live position when the assault clock opens: the announcement's ≤20 s first-attack window then
    // measures the fight she actually faces at any pace, instead of an approach race against the
    // mounted platform gun that the s165 ambient gate no longer pads out. The apron release keeps
    // the pre-announcement exposure short enough that the cohort meets her at the press itself —
    // a longer lead time just feeds the roster to her approach fire one member at a time. Only the
    // opening wave pre-stages; later waves keep the charge clock. The arrivals stay fair through
    // the same director.safe spot search as every other admission (≥18 m from her, off-screen or
    // occluded).
    const assaultApproach =
      assault &&
      !assaultActive &&
      waveIndex === 0 &&
      !!consoleAt &&
      dHypot(player.transform.x - consoleAt.x, player.transform.z - consoleAt.z) <= finale.holdRadius - 20;
    if (assault && !assaultActive && !assaultApproach) return;
    const paced = !assault && (pacedSetPieces as readonly string[]).includes(group.id);
    const waits = !assault && !released.includes(group.id);
    if (waits && this.releaseGroup(group, c, paced)) {
      // Who stands there from the start is in place before she can make him out.
      if (group.standing !== undefined && dHypot(player.transform.x - group.at[0], player.transform.z - group.at[1]) <= standingAheadM) {
        c.lanes[group.id] = group.standing - group.at[1];
        this.admitSlots(group, c, cureEncounterSlots(group), false, 0, 0, true);
      }
      return;
    }
    if (group.standing !== undefined && player.transform.x < group.at[0]) this.stir(group, waits);
    // Let the cohort begin its safe offscreen approach first. The visible
    // board falls only when the courier is near the actual sign, which sits
    // offset from the encounter station.
    if (
      group.setPiece === 'propaganda-billboard' &&
      released.includes(group.id) &&
      this.owner.state.billboardFallAt === undefined &&
      dHypot(player.transform.x - 1210, player.transform.z - 92) <= 15
    )
      this.owner.state.billboardFallAt = w.tick;
    if (
      group.setPiece === 'field-hospital' &&
      released.includes(group.id) &&
      this.owner.state.hospitalOpenAt === undefined &&
      dHypot(player.transform.x - 1352, player.transform.z - 95) <= 32
    )
      this.owner.state.hospitalOpenAt = w.tick;
    const clock = this.advanceAssaultClock(group, c, assault);
    if (assault && clock < (this.owner.state.nextAssaultAt ?? prechargeAssaultDelay) - assaultWavePeriod) return;
    const opening = !this.owner.state.assaultWave && !this.world.systems.missions!.state.states['mega-dead'];
    if (assault && !opening && clock - ((this.owner.state.nextAssaultAt ?? prechargeAssaultDelay) - assaultWavePeriod) >= 300) return;
    const wave = assault ? (this.owner.state.assaultWave ?? 0) : 0;
    const slots = this.groupSlots(group, c, assault, paced, wave);
    const admission = paced ? this.pacedAdmission(group, c, slots) : slots;
    this.admitSlots(group, c, admission, assault, wave, clock);
  }
  /** A standing group goes for her: on its release all who are not at her yet, later whoever woke in a far chunk. */
  private stir(group: L10Group, released: boolean): void {
    for (const slot of cureEncounterSlots(group)) {
      const e = this.world.entities.get(this.owner.state.spawned[`${slot.key}:0`]),
        b = e?.infected;
      if (b && e.health.current > 0 && (b.scripted || (released && b.state !== 'attack')))
        this.world.systems.infected!.pursueTarget(e.id, 1);
    }
  }
  /** Releases a group once the courier reaches it (corridor line, complex approach after the forecourt); true while it waits. */
  private releaseGroup(group: L10Group, c: GroupTick, paced: boolean): boolean {
    const { player, released, lanes } = c;
    // The corridor-line cohort sits beyond the quarantine-gate retry
    // point. Admit it when the courier reaches the line, rather than
    // streaming its Alpha into the 120 m approach window on every retry.
    // The last patrol stands around the bend, clear of the field hospital.
    if (group.id === 'corridor-exit' && dHypot(player.transform.x - group.at[0], player.transform.z - group.at[1]) > 50) return true;
    if (group.id === 'corridor-line' && player.transform.x < group.at[0] - 5) return true;
    // `cure-complex` is the retry anchor at the edge of the dispersal
    // arena. Keep its approach patrols dormant until the courier has left
    // that forecourt; otherwise the checkpoint snapshot correctly drops
    // nearby infected, but the encounter controller immediately recreates
    // them on every retry.
    if (
      group.region === 'dispersal-complex' &&
      group.id.startsWith('complex-approach') &&
      dHypot(player.transform.x - cure.anchors['cure-complex'][0], player.transform.z - cure.anchors['cure-complex'][1]) < 15
    )
      return true;
    const releaseRadius = group.setPiece === 'propaganda-billboard' ? 25 : group.setPiece === 'field-hospital' ? 60 : 35;
    if (
      group.setPiece
        ? dHypot(player.transform.x - group.at[0], player.transform.z - group.at[1]) > releaseRadius
        : Math.abs(player.transform.x - group.at[0]) > (group.offRoad ? 40 : paced || group.standing !== undefined ? 45 : 55)
    )
      return true;
    released.push(group.id);
    // A field crossing meets the same once-only hunting group on its own
    // lane. No group relocates after admission; a paced wave restages on
    // the courier's current lane at its own gate below.
    lanes[group.id] = this.lanePull(group, player, paced);
    return false;
  }
  /** The pre-staged opening wave hands off when empty; before charging, a cleared cohort advances the next wave. Returns the clock. */
  private advanceAssaultClock(group: L10Group, c: GroupTick, assault: boolean): number {
    const w = this.world;
    const { assaultActive } = c;
    // The pre-staged opening wave can be spent on the approach. Before the
    // charge clock starts, hand off to the next cohort only when that wave
    // is empty; once charging, timed windows continue independently of it.
    const clock = this.owner.state.assaultTicks ?? 0;
    if (
      assault &&
      !assaultActive &&
      (this.owner.state.assaultWave ?? 0) === 0 &&
      this.owner.state.nextAssaultAt === prechargeAssaultDelay &&
      cureEncounterSlots(group).every(slot => this.owner.state.spawned[`${slot.key}:0`] !== undefined) &&
      !Object.entries(this.owner.state.spawned).some(
        ([key, id]) => key.startsWith('dispersal-assault:') && (w.entities.get(id)?.health.current ?? 0) > 0,
      )
    ) {
      this.owner.state.assaultWave = 1;
      this.owner.state.nextAssaultAt = prechargeAssaultDelay;
    }
    if (assault && !assaultActive && clock >= (this.owner.state.nextAssaultAt ?? 0)) {
      const living = Object.entries(this.owner.state.spawned).filter(
        ([key, id]) => key.startsWith('dispersal-assault:') && (w.entities.get(id)?.health.current ?? 0) > 0,
      );
      if (living.length) this.owner.state.nextAssaultAt = clock + 480;
      else {
        this.owner.state.assaultWave = (this.owner.state.assaultWave ?? -1) + 1;
        this.owner.state.nextAssaultAt = clock + assaultWavePeriod;
      }
    }
    return clock;
  }
  /** The slots of a group: charge waves add dogs and a breach brute and promote faster infected; the depot Alpha leads. */
  private groupSlots(group: L10Group, c: GroupTick, assault: boolean, paced: boolean, wave: number): L10Slot[] {
    const { consoleAt } = c;
    const megaDead = !!this.world.systems.missions!.state.states['mega-dead'];
    let slots = assault ? cureAssaultSlots(group, wave, megaDead) : cureEncounterSlots(group);
    // Three flanks reach the installation first. Release the rest of the
    // same opening roster in two more groups before the service breach.
    // The assault clock pauses on regroup and resumes on the same keys.
    if (assault && wave === 0 && !megaDead) {
      const elapsed = this.owner.state.assaultTicks ?? 0;
      // Only the current group belongs to the window. Replaying all
      // earlier arrivals after a death would refill every flank at once.
      return elapsed < 600 ? slots.slice(0, 3) : elapsed < 1200 ? slots.slice(3, 6) : slots.slice(6);
    }
    if (assault && wave > 0 && megaDead) {
      const dogSlots = Math.min(3, wave);
      const extraDogs = Array.from({ length: dogSlots }, (_, i) => {
        const [dx, dz] = [
          [-20, 0],
          [0, -20],
          [0, 20],
        ][i];
        return { key: `dispersal-assault:charge-dog:${i}`, archetype: 'infected.dog', x: consoleAt!.x + dx, z: consoleAt!.z + dz };
      });
      const breachBrute = this.owner.state.assaultBreach
        ? [{ key: 'dispersal-assault:breach-brute', archetype: 'infected.brute', x: consoleAt!.x - 20, z: consoleAt!.z }]
        : [];
      slots = [
        ...breachBrute,
        ...slots.filter(slot => slot.archetype === 'infected.dog'),
        ...extraDogs,
        ...slots.filter(slot => slot.archetype !== 'infected.dog'),
      ];
      // Cleared charge waves return faster infected in a larger share of
      // the authored cap, and dogs lead the admission for a fast contact beat.
      let ordinary = 0;
      slots = slots.map(slot => {
        if (slot.archetype === 'infected.dog' || slot.archetype === 'infected.alpha') return slot;
        const rank = ordinary++;
        const promoteEvery = wave >= 2 ? 2 : 3;
        if (rank % promoteEvery !== 0) return slot;
        return { ...slot, archetype: wave >= 2 ? 'infected.firefighter' : 'infected.sprinter' };
      });
    }
    if (paced && group.id === 'depot-alpha') {
      // The ambush's Alpha leads the yard: first across the gap while the
      // courier still approaches, instead of trailing the last wave into
      // whatever else the road has reached by then.
      slots = [...slots.filter(slot => slot.archetype === 'infected.alpha'), ...slots.filter(slot => slot.archetype !== 'infected.alpha')];
    }
    return slots;
  }
  /** The paced wave gate: each wave opens as the courier advances through the release band (or the cohort is nearly cleared). */
  private pacedAdmission(group: L10Group, c: GroupTick, slots: L10Slot[]): L10Slot[] {
    const w = this.world;
    const { player, lanes, pacedWaves } = c;
    let admission = slots;
    // The wave gate: the courier's own progress through the release band
    // is the wave clock — each wave opens as she advances another equal
    // share of it (or once the cohort is nearly cleared), so a running
    // courier meets overlapping waves and a walking one meets them one
    // bounded fight at a time. Every open wave restages on her current
    // lane, so it arrives head-on in view rather than roaming back to the
    // release-time spot. A courier who leaves the band dumps the remainder.
    const index = pacedWaves[group.id] ?? 0;
    const slice = slots.slice(index * pacedWaveSize, (index + 1) * pacedWaveSize);
    admission = slice;
    const admitted = (slot: { key: string }) => this.owner.state.spawned[`${slot.key}:0`] !== undefined;
    const living = slots.filter(slot => {
      const id = this.owner.state.spawned[`${slot.key}:0`];
      return id !== undefined && id !== RETIRED_SLOT && (w.entities.get(id)?.health.current ?? 0) > 0;
    }).length;
    // The depot ambush runs on a tighter clock: its yard sits 60–120 m off
    // her road, so the crossing itself paces the arrivals (as the s161
    // full dump proved); holding its second wave for the far end of the
    // band lets it spawn behind her and wander instead of fighting, which
    // on seed 3 left the last fight two members short at the cap.
    const band = group.setPiece ? 35 : 120;
    const share = (group.id === 'depot-alpha' ? 120 : band * 2) / Math.ceil(slots.length / pacedWaveSize);
    const reached = index === 0 || player.transform.x - (group.at[0] - band) >= index * share;
    const outpaced = player.transform.x - group.at[0] > band;
    if (!slice.length || (!outpaced && !(reached || living <= pacedWaveLiving))) admission = [];
    else if (slice.every(admitted)) {
      pacedWaves[group.id] = index + 1;
      admission = [];
    } else lanes[group.id] = this.lanePull(group, player, true);
    return admission;
  }
  /** Admits each slot within the opening allowance, the route budget, the assault bound, the cap and the dog limit. */
  private admitSlots(
    group: L10Group,
    c: GroupTick,
    admission: L10Slot[],
    assault: boolean,
    wave: number,
    clock: number,
    standing = false,
  ): void {
    const w = this.world,
      ai = w.systems.infected!,
      mission = w.systems.missions!;
    const { lanes, pendingScares } = c;
    for (const slot of admission) {
      const key = `${slot.key}:${wave}`;
      // Keep recoverable downs in the first-minute allowance: they can
      // stand back up, and do not free a slot for a second opening actor.
      // Loading a plant checkpoint on a fresh clock is already the finale.
      if (
        !assault &&
        w.tick <= 3600 &&
        (slot.archetype === 'infected.dog' ||
          slot.archetype === 'infected.alpha' ||
          ai.active.filter(e => !e.infected?.pursuit && (e.health.current > 0 || (e.infected?.recoverAt ?? -1) >= 0)).length >= 8)
      )
        continue;
      slot.z += lanes[group.id] ?? 0;
      // Keep one journey slot available before the next warning, otherwise
      // old hunters fill the cap and every later authored ambush is starved.
      const scareReserve = assault ? pendingScares : Math.max(1, pendingScares);
      // L10-04 route budget: an authored cohort member defers (its stable slot waits) while the route already holds
      // the budgeted number of ordinary infected. The assault (its apron-staged opening wave included) is the finale and keeps
      // its own reserved crowd (L10-04: "finale is the only crowd fight"; L10-11 needs that opening fight at the console).
      if (!assault && this.ordinaryAlive() >= cureRouteBudget - cureBeatHeadroom) continue;
      // The apron-staged opening wave tops up to the final assault bound (22 living ordinary infected),
      // counting the route stragglers who followed her in, so the finale never starts above its own crowd bound.
      if (
        assault &&
        !mission.state.states['charge-active'] &&
        ai.active.filter(e => !e.infected?.pursuit && e.health.current > 0).length >= 22
      )
        continue;
      if (
        this.owner.state.spawned[key] ||
        !ai.population.admits(1, 'ordinary', {
          cap: ai.population.cap - scareReserve,
          release: assault ? ai.population.held('L10.assault') : 0,
        })
      )
        continue;
      if (
        slot.archetype === 'infected.dog' &&
        ai.active.filter(e => e.archetype === slot.archetype && (e.health.current > 0 || (e.infected?.recoverAt ?? -1) >= 0)).length >=
          (assault ? 4 : 2)
      )
        continue;
      if (
        assault &&
        slot.archetype === 'infected.brute' &&
        ai.active.filter(e => e.archetype === slot.archetype && e.health.current > 0).length >= 2
      )
        continue;
      if (
        slot.archetype === 'infected.alpha' &&
        ai.active.filter(
          e => e.archetype === slot.archetype && !e.infected?.pursuit && (e.health.current > 0 || (e.infected?.recoverAt ?? -1) >= 0),
        ).length >= cureAlphaCap(group.region)
      )
        continue;
      const roadside = ({ x, z }: { x: number; z: number }) =>
        !group.offRoad ||
        (w.systems.districts?.districts ?? []).every(district =>
          cureRoadsideSpot(district.layout.roads, x - district.origin[0], z - district.origin[1]),
        );
      const at = cureArrivalSpot(w, slot, roadside);
      if (!at) continue;
      const id = ai.spawn(slot.archetype, at, { state: standing ? 'idle' : 'chase', yaw: Math.PI, encounterRegion: group.region });
      this.owner.state.spawned[key] = id;
      if (assault) this.owner.state.lastAssaultAdmission = clock;
      if (assault) chargeArrival(ai, id, 1);
      else if (standing) w.entities.get(id)!.infected!.scripted = { ...at };
      else ai.pursueTarget(id, 1);
      if (assault) break; // Bounded actor setup per director tick.
    }
  }
  /** The lane a group's members stage on: the courier's current lane, pulled whole for paced waves and capped for one-shot pace groups. */
  private lanePull(group: CureEncounter, player: EntitySnapshot, paced: boolean): number {
    if (group.id === 'corridor-exit') return 0;
    if (group.approach === 'side') {
      const pull = player.transform.z - group.at[1];
      return pull - Math.max(-15, Math.min(15, pull));
    }
    const flank = group.id === 'depot-alpha' ? 8 : 0;
    const pull = Math.abs(player.transform.z - group.at[1]) > 15 ? player.transform.z - group.at[1] : 0;
    // Paced waves stage uncapped on the courier's current lane: each wave of
    // five meets her head-on in view rather than as the one-wall arrival the
    // s161 cap held back (the wave gate now bounds the arrivals instead). The
    // depot ambush is the exception: its yard sits 60–90 m off her road, so
    // its cohort crosses that gap as a chase instead of teleporting onto her
    // lane together with its Alpha.
    const capped = paced ? group.id === 'depot-alpha' : group.id === 'farmhouse-defense' || group.id === 'depot-alpha';
    return (capped ? Math.max(-15, Math.min(15, pull)) : pull) + flank;
  }
}
