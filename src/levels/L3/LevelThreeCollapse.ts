import { ArmyCheckpointBoom } from './ArmyCheckpointBoom';
import { l3, l3PopulationCount, l3Segment, l3WeaponPickup } from './data';
import { l3AlarmCoverId, l3AlarmCoverBox } from './layout';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import type { Mission } from '../../sim/missions/Mission';
import { derivePopulationPolicy } from '../../sim/level/worldFlags';
import { emitBlocker, setWall } from '../../sim/missions/kit/blockers';
import { snapToClear } from '../../core/findClear';
import type { L3State } from './state';
import type { EntitySnapshot } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Point } from '../../sim/npc/types';
import type { CoverWall } from '../../sim/combat/HitQuery';
import { TICKS_PER_SECOND as TICKS, dist, ticks } from '../../core/maths';
import { spawnMedkits } from '../../sim/missions/kit/props';
import { RespawnRelief, takeCalmCheckpoints } from '../../sim/missions/kit/relief';
import { doorUsable, recordEmergence } from '../../sim/missions/kit/emergence';
import { blockerIds } from './ids';
import { dPow, dHypot } from '../../core/deterministicMath';
import { spawnOfficers, spawnSoldiers, spawnWaitingSurvivors, spawnCorpses, spawnFires, takeHandgun } from './collapse/spawn';
import { bitten, turned, squadUpdate, gunshot, livingSquadSpeaker } from './collapse/squad';
import {
  emergenceSources,
  emergenceCap,
  insideYard,
  populate,
  rushPursuer,
  alphas,
  retirePressureFillers,
  pressureUpdate,
  retire,
} from './collapse/horde';
import { barrier, finale, zone } from './collapse/finale';
import { mercyFraction, delayRetryPursuit, mercy } from './collapse/mercy';

export type Dir = 'river' | 'blvd' | 'oak' | 'commerce' | 'station';
const DIRS: readonly Dir[] = ['commerce', 'river', 'blvd', 'oak'];
/** Where each attack direction runs at: outside the river-path gate, the north-east and the south-east gate, the east gate, and
 * (police zombies out of the station door) the line's back. */
const RUSH: Record<Dir, Point> = {
  river: { x: -150, z: -4 },
  blvd: { x: -136, z: -1 },
  oak: { x: -136, z: 1 },
  commerce: { x: -129, z: 0 },
  station: { x: -133, z: 0 },
};
/** PO 2026-10-12: police guns at 50 % in L3 (never the courier's). */
export const weak = <G extends { damage: number }>(gun: G): G => ({ ...gun, damage: gun.damage * l3.allyDamageScale });
/** The yard gates the remaining officers pull shut behind the squad (east = Commerce, the side gates and the river gate). */
export const L3_GATES: Record<string, CoverWall> = {
  'yard-east': { x: -126, y: 0.9, z: 0, halfX: 0.25, halfY: 0.9, halfZ: 5.2 },
  'yard-ne': { x: -132, y: 0.9, z: -22, halfX: 2.2, halfY: 0.9, halfZ: 0.25 },
  'yard-se': { x: -132, y: 0.9, z: 22, halfX: 2.2, halfY: 0.9, halfZ: 0.25 },
  'yard-river': { x: -157, y: 0.9, z: -22, halfX: 2, halfY: 0.9, halfZ: 0.25 },
};
const fresh = (): L3State => ({
  phase: 'yard',
  handgunAt: 0,
  attackAt: 0,
  fallbackAt: 0,
  fallbackCause: '',
  crossedAt: 0,
  doneAt: 0,
  gatesClosedAt: 0,
  officerIds: [],
  squadIds: [],
  soldierIds: [],
  medkitIds: [],
  squad: [],
  lost: [],
  turnedOfficers: [],
  waves: [],
  waveIds: [],
  wavesSpawned: 0,
  populated: [false, false, false],
  pending: [],
  segmentIds: [[], [], []],
  furthest: -Infinity,
  furthestAt: 0,
  pressureAt: 0,
  pressureIds: [],
  segment: -1,
  segmentSquad: [],
  lastShot: {},
  retired: 0,
  spills: {},
  spillIds: [],
});
export type Pending = L3State['pending'][number];

/**
 * L3 "The Police Collapse" controller (specs/epic-21 sections 4 and 5). Scripted only up to the fallback: the calm yard with
 * the armory table, the handgun pickup, the station attack (waves from the river path and both avenues) and the first-of
 * fallback rule (60 s / 3 officers turned / 8 inside the fence). From there everything is systemic: the squad follows the
 * player (allied fighters v2), the corridor population emerges out of view ahead of the player, gunfire is a loud event
 * for non-chasing infected within 20 m, bites turn officers like anyone else, and forward pressure lets infected emerge
 * behind a lingering player. The rendezvous ring inside the army compound ends the level. All state lives in `mission.state.l3` (checkpoints).
 */
/**
 * fix54 (L3-03, orchestrator 2026-11-04): an infected in melee with the courier, or chasing her, is her fight, not a breach of the
 * police line; it does not count toward the fallback's "8 inside". Melee reach is the courier's 2.5 m strike band.
 */
export function l3CourierFight(world: SimWorld, e: EntitySnapshot): boolean {
  const courier = world.entities.get(1);
  if (!courier || courier.health.current <= 0) return false;
  if (dist(e.transform, courier.transform) <= 2.5) return true;
  const b = e.infected;
  if (!b) return false;
  return b.human
    ? (b.human.mode === 'chase' || b.human.mode === 'bite') && b.human.targetId === 1
    : b.targetId === 1 && (b.state === 'chase' || b.state === 'attack');
}
export class LevelThreeCollapse {
  private readonly walls = new Map<string, number>();
  private readonly alarmCoverWalls: CoverWall[] = [];
  private readonly alarmCoverSources: Point[] = [];
  constructor(readonly mission: Mission) {}
  /** Keep the announced cohorts' slots while systemic bites use the remaining headroom. */
  private reserveWaves(): void {
    this.world.systems.infected!.population.reserve('L3.waves', this.s.waves.filter(q => !q.id).length);
  }
  dispose(): void {
    this.world.systems.infected?.population.release('L3.waves');
  }
  /** Static collider + navigation blocker; recreated from state on checkpoint restore. */
  private wall(id: string, blocked: boolean): void {
    setWall(this.world, this.walls, id, blockerIds.gates + Object.keys(L3_GATES).indexOf(id), L3_GATES[id], blocked);
  }
  /**
   * Section 5.5: the station cannot be held, but the officers who stay buy the squad its head start. Once the courier and
   * the recruited squad are through the east gate, the yard gates shut behind them.
   */
  private sealYard(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    if (s.gatesClosedAt || !s.fallbackAt) return;
    const out = (p: Point) => p.x > l3.map.yard.x1 + 1.5,
      player = world.entities.get(1)!;
    const squadOut = s.squad.every(m => {
      const e = world.entities.get(m.id);
      return !e || out(e.transform);
    });
    if (!(out(player.transform) && squadOut)) return;
    // Never shut a gate onto somebody standing in it.
    for (const w of Object.values(L3_GATES))
      for (const e of world.entities.iterate())
        if (
          e.health.current > 0 &&
          (e.infected || e.civilian || e.id === 1) &&
          Math.abs(e.transform.x - w.x) < w.halfX + 0.5 &&
          Math.abs(e.transform.z - w.z) < w.halfZ + 0.5
        )
          return;
    s.gatesClosedAt = tick;
    for (const id of Object.keys(L3_GATES)) {
      this.wall(id, true);
      world.events.emit({ type: 'gate.changed', tick, id: `l3-${id}`, open: false });
    }
  }
  get s(): L3State {
    return this.mission.state.l3!;
  }
  get world() {
    return this.mission.world;
  }
  anchor(name: string) {
    return this.mission.def.anchors[name];
  }
  outbreak(): Outbreak {
    return this.world.systems.npcs!.civilians.outbreak!;
  }
  doors(): { name: string; x: number; z: number }[] {
    return Object.keys(this.mission.def.anchors)
      .filter(n => n.startsWith('refuge-door-'))
      .map(name => ({ name, ...this.anchor(name) }))
      .filter(p => p.x < l3.map.zoneX);
  }

  prepare(): void {
    const { world, state } = this.mission;
    state.l3 = fresh();
    world.systems.infected?.setFarBrainCadence(6);
    if (world.trapRescue) world.trapRescue.carriedActorIds = state.l3.squadIds;
    if (!world.systems.infected || !world.systems.npcs) return;
    this.alarmCoverWalls.length = this.alarmCoverSources.length = 0;
    for (const district of world.systems.districts?.districts ?? []) {
      const cover = district.layout.placements.find(p => p.id === l3AlarmCoverId);
      if (!cover) continue;
      const x = cover.position[0] + district.origin[0],
        z = cover.position[2] + district.origin[1];
      // Conservative opaque cargo volume, inside the existing truck's canvas
      // body. The cab/windows, mirrors and wheels never qualify as spawn cover.
      this.alarmCoverWalls.push({ ...l3AlarmCoverBox, x: x + l3AlarmCoverBox.x, z: z + l3AlarmCoverBox.z });
      for (const [dx, dz] of [
        [-3.5, -2],
        [-4.25, -0.5],
        [-2.8, -2],
        [-1.8, -2],
        [-2.8, -3],
        [-1.8, -3],
      ])
        this.alarmCoverSources.push({ x: x + dx, z: z + dz });
    }
    // Fleeing stragglers run for the map edges (river path, the far ends of the avenues); houses stay locked.
    const edges = Object.keys(this.mission.def.anchors)
      .filter(n => n.startsWith('edge-in-'))
      .map(id => ({ id, exit: true as const, ...this.anchor(id) }));
    const outbreak = world.systems.npcs.civilians.outbreak ?? new Outbreak(world, { refuges: edges });
    world.systems.npcs.civilians.outbreak = outbreak;
    derivePopulationPolicy(world);
    world.systems.npcs.setAmbient(0);
    // L3-default progression (bat + axe from L1/L2) unless a campaign load already applied its racks.
    if (!world.systems.progression || !world.entities.get(1)!.weapons)
      world.systems.combat?.setLoadout(['weapon.fire-axe', 'weapon.bat'], ['weapon.kick']);
    world.systems.combat?.withholdPickups(l3WeaponPickup);
    spawnOfficers(this);
    spawnSoldiers(this);
    spawnWaitingSurvivors(this);
    spawnCorpses(this);
    spawnFires(this);
    spawnMedkits(this.world, l3.medkits, (p, r) => snapToClear(this.world.systems.infected!.nav, p, r), this.s.medkitIds);
    this.mission.radio('L3.briefing');
    // Gunfire is a loud event (section 5.3): the player's handgun and every ally shot.
    world.events.on('combat.attack', e => {
      if (e.type === 'combat.attack' && e.sourceId === 1 && e.actionId === 'weapon.handgun') gunshot(this, 1, e.position);
    });
    world.events.on('ally.attack', e => {
      if (e.type === 'ally.attack' && e.role !== 'firefighter' && e.from) gunshot(this, e.sourceId, e.from);
    });
    // PO 2026-11-07: the courier's handgun no longer staggers its target (the former 0.25 s check per hit, brief l3-polish,
    // froze kited pursuers and cancelled their windups: "I walk and shoot backwards, so no Zombie can attack me").
    world.events.on('player.died', () => {
      this.lastDeathX = world.entities.get(1)!.transform.x;
      this.retry.spentSpills = structuredClone(this.mission.state.l3?.spills ?? {});
    });
    world.events.on('outbreak.bite', e => {
      if (e.type === 'outbreak.bite') bitten(this, e.targetId);
    });
    world.events.on('civilian.turned', e => {
      if (e.type === 'civilian.turned') turned(this, e.id);
    });
    world.events.on('outbreak.infection', e => {
      if (e.type === 'outbreak.infection' && e.phase === 'infected') turned(this, e.entityId);
    });
  }

  // ---------------------------------------------------------------------------------------------------------- beats
  completed(id: string): void {
    if (!this.mission.state.l3) return;
    if (id === 'armory') takeHandgun(this);
    // Cheat/test completion of the defense (E12-AC07 walk): the fallback is what ends it.
    if (id === 'defend' && !this.s.fallbackAt) {
      if (!this.s.attackAt) this.startAttack();
      this.fallback('time');
    }
  }
  private startAttack(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    s.phase = 'attack';
    s.attackAt = tick;
    world.events.emit({ type: 'l3.attack', tick });
    this.mission.radio('L3.attack');
    if (!this.mission.state.states.attack) this.mission.setState('attack', true);
    for (const id of s.officerIds) {
      const a = world.entities.get(id)?.civilian?.ally;
      if (a) {
        a.engaged = true;
      }
    }
    // Spread streams (PO 10-12): every wave trickles in over streamS from all five directions; a rear station cohort complements the four street approaches.
    const a = l3.attack;
    for (const [w, wave] of a.waves.entries()) {
      const n = l3PopulationCount(wave.count),
        police = Math.max(l3PopulationCount(a.stationMinimum[w]), Math.round(n * a.stationShare));
      for (let i = 0; i < n; i++) {
        // Keep the opening alarm burst, then sustain the first wave across its
        // authored stream. Later waves retain their existing cubic schedule.
        const progress = i / n,
          opening = dPow(0.25, a.streamFront);
        const stream = w > 0 || progress <= 0.25 ? dPow(progress, a.streamFront) : opening + ((1 - opening) * (progress - 0.25)) / 0.75;
        s.waves.push({
          id: 0,
          dir: i < police ? 'station' : DIRS[(i - police) % DIRS.length],
          ...(i >= police && i < Math.ceil(n * 0.4) ? { source: 'yard-cover' as const } : {}),
          at: tick + ticks(wave.atS + stream * a.streamS + (i % 3) * 0.15),
          wave: w,
        });
      }
    }
    this.reserveWaves();
    // The S1 wanderers are already out there (out of view, east of the yard).
    populate(this, 0);
  }
  private emergeWaves(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick,
      ai = world.systems.infected!;
    if (!ai.population.admits(1, 'reserved', { cap: emergenceCap(this, true, false, true) })) return;
    for (const q of s.waves)
      if (!q.id && tick >= q.at) {
        const player = world.entities.get(1)!.transform;
        const cover = q.source === 'yard-cover';
        // Once the squad retreats, the remaining announced stream enters from
        // real doors ahead of it. Sending it from the old yard toward the old
        // police line left the third cohort behind a moving courier forever.
        const velocity = world.entities.get(1)!.survivor!.velocity;
        const fallback = s.phase === 'fallback' || s.phase === 'corridor';
        const retreating = fallback && dHypot(velocity.x, velocity.z) > 0.5;
        const doors = retreating
          ? this.doors().filter(p => dist(p, player) <= 30 && (p.x - player.x) * velocity.x + (p.z - player.z) * velocity.z >= 0)
          : [];
        const sources = doors.length ? doors : cover && !retreating ? this.alarmCoverSources : emergenceSources(q.dir);
        const usable = (list: Point[], covered: boolean) =>
          list
            .filter(
              p =>
                (ai.director.offscreen(p) || (!retreating && ai.director.occluded(p, covered ? this.alarmCoverWalls : []))) &&
                !ai.active.some(e => e.health.current > 0 && dist(e.transform, p) < 0.85),
            )
            .sort((a, b) => dist(a, player) - dist(b, player));
        let pts = usable(sources, cover),
          coverEntry = cover;
        // The six cover points sit a few metres from a courier who holds the yard. Once the horde around her
        // stands on all of them, the remaining cover share of the wave never entered (high stationary: 90/100). After the
        // 2 s in-frame window the member uses its own street direction instead, still off screen.
        if (!pts.length && cover && !retreating && !doors.length && tick - q.at >= ticks(2)) {
          pts = usable(emergenceSources(q.dir), false);
          coverEntry = false;
        }
        if (!pts.length) continue;
        // Nearest usable source first, then its neighbours: emerge() re-checks the crowd at the wall-snapped point (L3-02).
        let id = 0;
        for (const pt of pts) if ((id = this.emerge(pt, undefined, true, q.dir === 'station', true, false, coverEntry, true))) break;
        if (!id) {
          if (!ai.population.admits(1, 'reserved')) break;
          continue;
        }
        q.id = id;
        s.waveIds.push(id);
        s.wavesSpawned = Math.max(s.wavesSpawned, q.wave + 1);
        this.reserveWaves();
        // One finite arrival route clears the doorway. After fallback there is
        // no courier preference or compulsory approach; senses may interrupt it.
        ai.rush(
          id,
          fallback ? player : cover ? { x: this.alarmCoverSources[0].x - 4, z: this.alarmCoverSources[1].z + 2.5 } : RUSH[q.dir],
          tick + ticks(60),
          cover && s.phase === 'attack',
        );
        if (s.phase === 'attack' && !cover && (q.dir === 'station' || q.dir === 'commerce')) {
          ai.press(id, 1, tick + ticks(30), l3.density.playerBiasM);
          world.entities.get(id)!.infected!.human!.search.completeApproach = true;
        }
        if (s.waves.filter(w => w.wave === q.wave && w.id).length === 1)
          world.events.emit({ type: 'l3.wave', tick, wave: q.wave, count: s.waves.filter(w => w.wave === q.wave).length });
      }
  }
  /** An infected comes out of a door: a pedestrian turned in place (same pipeline as L1/L2). Returns the id or 0 at the cap. */
  emerge(at: Point, home?: Point, running = false, police = false, s1 = false, pressure = false, cover = false, announced = false): number {
    const { world } = this.mission,
      ai = world.systems.infected!,
      o = this.outbreak();
    if (!ai.population.admits(1, 'reserved', { cap: emergenceCap(this, s1, pressure, announced) })) return 0;
    let out = snapToClear(this.world.systems.infected!.nav, at, 0.45);
    const clear = (point: Point) =>
      (ai.director.offscreen(point, world.systems.districts?.groundHeight(point.x, point.z) ?? 0) ||
        ((police || cover) && ai.director.occluded(point, cover ? this.alarmCoverWalls : []))) &&
      !ai.active.some(e => e.health.current > 0 && dist(e.transform, point) < 0.85);
    if (pressure && !clear(out))
      for (const offset of [-1.2, 1.2, -2.4, 2.4]) {
        const candidate = snapToClear(this.world.systems.infected!.nav, { x: at.x, z: at.z + offset }, 0.45),
          behind = this.s.furthest - candidate.x;
        // A crowded mouth can use its neighbouring clear exit positions, still
        // inside the authored rear source band and outside the actual camera.
        if (
          behind < l3.density.pressure.behindM[0] ||
          behind > l3.density.pressure.behindM[1] ||
          dist(candidate, world.entities.get(1)!.transform) < 15 ||
          !clear(candidate)
        )
          continue;
        out = candidate;
        break;
      }
    if (!clear(out)) return 0;
    // Police zombies: an officer turned in place keeps the police look (the ordinary turned-pedestrian infected variant).
    const id = o.spawnPedestrian(out, police ? { role: 'officer', model: 'npc.police-officer', tint: '#2f4858' } : undefined),
      e = world.entities.get(id)!;
    o.turnNow(e);
    if (!e.infected) return 0;
    // Admission may displace a crowded doorway. Validate the final pose before
    // drawing it and retain the caller's quota if that exposes the actor.
    const behind = this.s.furthest - e.transform.x;
    if (
      !(
        ai.director.offscreen(e.transform, e.transform.y - 0.7) ||
        ((police || cover) && ai.director.occluded(e.transform, cover ? this.alarmCoverWalls : []))
      ) ||
      (pressure && (behind < l3.density.pressure.behindM[0] || behind > l3.density.pressure.behindM[1]))
    ) {
      ai.release(e);
      return 0;
    }
    if (e.combat) e.combat.staggerUntil = world.tick + (running ? 0 : 30);
    const brain = e.infected.human;
    if (brain && home) {
      brain.homeX = home.x;
      brain.homeZ = home.z;
      brain.leashM = l3.density.leashM;
    }
    return id;
  }
  private checkFallback(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    // The line breached from outside; police zombies out of the station are already inside and do not call the fallback.
    const station = new Set(s.waves.filter(q => q.dir === 'station' && q.id).map(q => q.id));
    const inside = world.systems.infected!.active.filter(
      e => e.health.current > 0 && !e.hidden && !station.has(e.id) && insideYard(e.transform) && !l3CourierFight(world, e),
    ).length;
    const cause =
      s.turnedOfficers.length >= l3.attack.fallback.turned
        ? 'turned'
        : inside >= l3.attack.fallback.inside
          ? 'inside'
          : tick - s.attackAt >= ticks(l3.attack.fallback.defenseS)
            ? 'time'
            : '';
    if (cause) this.fallback(cause);
  }
  private fallback(cause: 'time' | 'turned' | 'inside'): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick,
      player = world.entities.get(1)!;
    s.phase = 'fallback';
    s.fallbackAt = tick;
    s.fallbackCause = cause;
    // The station alarm ends here. Keep legitimate sight/hearing chases, but
    // release the director's courier preference and compulsory approach.
    for (const q of s.waves) {
      const brain = world.entities.get(q.id)?.infected?.human;
      if (!brain) continue;
      delete brain.focusId;
      delete brain.focusUntil;
      delete brain.focusBiasM;
      brain.search.completeApproach = false;
      brain.search.until = Math.min(brain.search.until, tick);
    }
    // The designated squad escorts the courier; the six gate officers cover the retreat.
    const human = (id: number) => {
      const e = world.entities.get(id);
      return !!e?.civilian?.ally && e.health.current > 0 && !e.infection && e.civilian.state !== 'finished';
    };
    const squad = s.squadIds.filter(human);
    const others = s.officerIds
      .filter(id => !squad.includes(id) && human(id))
      .sort((a, b) => dist(world.entities.get(a)!.transform, player.transform) - dist(world.entities.get(b)!.transform, player.transform));
    // Replacements fill casualties without turning the whole station into an escort.
    squad.push(...others.slice(0, Math.max(0, l3.officers.squad.size - squad.length)));
    const f = l3.officers.squad;
    // Keep the same squad and slots, assigning the nearest officer first.
    // Fixed ID order crossed their breakout paths around the alarm truck.
    const available = new Set(squad);
    for (const slot of squad.keys()) {
      const goal = { x: player.transform.x - 4 - Math.floor(slot / 2), z: player.transform.z + (slot % 2 ? 1 : -1) * 1.8 };
      const id = [...available].sort(
        (a, b) => dist(world.entities.get(a)!.transform, goal) - dist(world.entities.get(b)!.transform, goal),
      )[0];
      available.delete(id);
      const a = world.entities.get(id)!.civilian!.ally!;
      a.hold = false;
      a.post = null;
      a.engaged = true;
      a.targetId = 0;
      a.runSpeed = f.moveMs;
      a.gun = weak(f.gun);
      // Shared allied follower/navigation keeps the assigned squad with the courier.
      a.follow = {
        targetId: 1,
        slot,
        minM: f.minFollowM,
        maxM: f.maxFollowM,
        engageM: f.engageM,
        leashM: f.leashM,
        breakFree: { ...f.breakFree },
        moveMs: f.moveMs - slot * f.slowerMs,
        breakoutUntil: tick + ticks(f.breakoutS),
      };
      world.entities.get(id)!.civilian!.story = null;
    }
    s.squad = squad.map(id => ({ id, farSince: 0 }));
    world.events.emit({ type: 'l3.fallback', tick, cause, squad: [...squad] });
    this.mission.radio('L3.fallback');
    if (this.mission.state.steps.armory.status === 'active') this.mission.state.steps.armory.status = 'cancelled';
    if (!this.mission.state.states.fallback) this.mission.setState('fallback', true);
    s.furthest = player.transform.x;
    s.furthestAt = tick;
    this.mission.requestCheckpoint('fallback');
  }
  /**
   * Section 4 beat 6: "side streets spill infected". A shot near a cross-link mouth in segments 2-3 brings a group out of the
   * buildings along that link (out of view, never closer than 18 m) that runs at the shot position (an event position).
   */
  spill(at: Point): void {
    const { world } = this.mission,
      s = this.s,
      ai = world.systems.infected!,
      seg = l3Segment(at.x),
      sp = l3.density.spill;
    if (s.phase !== 'corridor' || seg < 1 || seg > 2) return;
    const link = sp.links.find(x => Math.abs(x - at.x) <= sp.nearM);
    if (link === undefined) return;
    const key = String(link),
      last = s.spills[key];
    if (last && (last.n >= sp.maxPerLink || world.tick - last.at < ticks(sp.cooldownS))) return;
    s.spills[key] = { n: (last?.n ?? 0) + 1, at: world.tick };
    const player = world.entities.get(1)!.transform;
    const doors = this.doors()
      .filter(d => Math.abs(d.x - link) <= sp.doorM && ai.director.offscreen(d) && dist(d, player) >= 18)
      .sort((a, b) => dist(a, at) - dist(b, at));
    // Death-loop relief (l3.mercy) also eases spills planned after the respawn, not only what was pending at it.
    const size = Math.round(l3PopulationCount(sp.size[seg - 1]) * (1 - mercyFraction(this)));
    // Brief l3-polish (newbie deaths at the cross-street turn into the Boulevard): the spill runs at the police line, the nearest
    // living squad officer near the shot, not at the courier; she only draws it herself once the squad is gone.
    const officer = s.squad
      .map(q => world.entities.get(q.id))
      .filter(e => !!e && e.health.current > 0 && !e.infection && dist(e.transform, at) < sp.policeM)
      .sort((a, b) => dist(a!.transform, at) - dist(b!.transform, at))[0];
    const home = officer ? { x: officer.transform.x, z: officer.transform.z } : { ...at };
    for (let i = 0; i < size && doors.length; i++) {
      // A shot-triggered spill must not wait behind hundreds of background residents.
      s.pending.unshift({
        id: 0,
        door: doors[i % doors.length].name,
        home: { ...home },
        segment: seg,
        at: world.tick,
        kind: 'spill',
        targetId: officer?.id ?? 1,
      });
    }
  }
  private readonly closedDoors = new Set<string>();
  private emergePending(all = false): void {
    const { world } = this.mission,
      s = this.s,
      ai = world.systems.infected!,
      p = world.entities.get(1)!.transform;
    // The announced station cohorts own the opening slots. S1's six low-tier
    // background residents otherwise consume the last slots of the 50-member wave.
    // They keep their authored queue and enter as soon as the courier leaves the yard.
    const announcedPending = s.waves.some(q => !q.id);
    if (insideYard(p) && announcedPending) return;
    // Stream street residents one at a time instead of creating three rigs/brains in one frame.
    // The yard retains its original cadence; the street rate remains at least as high (20/s vs 18/s).
    const yard = s.phase === 'attack' || p.x < l3.map.corridor[0];
    if (!all && world.tick % (yard ? 10 : 3) !== 0) return;
    // Idle pressure uses global headroom; the S1 resident budget must not swallow its promised arrivals.
    const pressure = s.pending.some(q => q.kind === 'pressure' && !q.id);
    if (pressure) retirePressureFillers(this);
    if (!ai.population.admits(1, 'reserved', { cap: emergenceCap(this, false, pressure) })) return;
    // Preserve the original yard hold/cap headroom. The additional street residents emerge after the fallback.
    const preload = l3PopulationCount(l3.density.s1Preload);
    if (yard && s.segmentIds[0].length >= preload) return;
    const allowance = yard ? Math.min(3, preload - s.segmentIds[0].length) : all ? Infinity : 1;
    let spawned = 0;
    // E18: the 5x queues hold hundreds of entries on a few dozen doors; a door that is in view, too close or blocked stays
    // so for the rest of this call (one frustum test per door, not per queued infected).
    const closed = this.closedDoors;
    closed.clear();
    for (const q of s.pending as Pending[]) {
      if (announcedPending && !q.kind) continue;
      // A blocked pressure doorway retains its freed slot. Letting an unrelated
      // street/horde entry take it immediately can starve the announced batch.
      if (pressure && q.kind !== 'pressure') continue;
      // The horde's authored entrance is the finale start. Waiting another
      // ten metres let a moving courier outrun its admitted pressure curve.
      if (q.id !== 0 || (yard && q.streetExtra) || (q.horde && p.x < l3.finale.startX) || closed.has(q.door)) continue;
      const a = this.anchor(q.door);
      if (!doorUsable(ai.director, a, p, q.kind === 'pressure' ? l3.attack.emergence.pressureExclusionM : l3.attack.emergence.exclusionM)) {
        closed.add(q.door);
        continue;
      }
      const id = this.emerge(a, q.home, !!q.horde, false, q.segment === 0 && !q.kind, q.kind === 'pressure');
      if (!id) {
        if (!ai.population.admits(1, 'reserved')) break;
        closed.add(q.door);
        continue;
      }
      recordEmergence(world, q, id);
      const e = world.entities.get(id)!;
      spawned++;
      if (q.horde) rushPursuer(this, id, q.home);
      else if (q.kind === 'spill') {
        // A living officer still owns the police-line spill. Once that target
        // is gone (or the courier fired alone), search the recorded noise
        // position instead of acquiring the courier's later live position.
        const victim = q.targetId && world.entities.get(q.targetId);
        if (victim && victim.id !== 1 && victim.health.current > 0 && !victim.infection && !victim.infected)
          ai.press(id, victim.id, world.tick + ticks(90));
        else ai.rush(id, q.home, world.tick + ticks(90));
      } else if (q.kind) ai.rush(id, q.home, world.tick + ticks(90));
      if (q.kind === 'spill') s.spillIds.push(id);
      else if (q.kind === 'pressure') s.pressureIds.push(id);
      else s.segmentIds[q.segment].push(id);
      delayRetryPursuit(this, e, q.home.x);
      if (spawned >= allowance) break;
    }
  }

  // ---------------------------------------------------------------------------------------------------------- tick
  update(): void {
    const { world, state } = this.mission,
      s = state.l3;
    if (!s) return;
    if (this.retry.mercyDue) mercy(this);
    const tick = world.tick,
      player = world.entities.get(1)!;
    // The failed encounter can be a long detour from its checkpoint. Start its
    // existing pursuit delay on approach, rather than consuming it on the return walk.
    if (
      (s.phase === 'corridor' || s.phase === 'fallback') &&
      player.transform.x < this.retry.approachX &&
      tick % 30 === 0 &&
      this.retry.ignoreUntil > 0
    ) {
      this.retry.ignoreUntil = tick + ticks(l3.mercy.respawnDelayS);
      for (const e of world.systems.infected!.active) delayRetryPursuit(this, e);
    }
    if (s.phase === 'yard') {
      if (tick === ticks(l3.armory.briefingAtS)) this.mission.radio(livingSquadSpeaker(world) ? 'L3.sergeant' : 'L3.sergeant.alone');
      if ((s.handgunAt && tick - s.handgunAt >= ticks(l3.armory.attackAfterS)) || tick >= ticks(l3.armory.attackLatestS))
        this.startAttack();
    }
    // Pressure routing during the station attack only: the waves press the police line (the corridor keeps E21-AC05 ranges).
    world.systems.infected!.setPlayerHearingBias(s.phase === 'attack' ? l3.density.playerBiasM : 0);
    if (s.phase === 'attack') {
      this.emergeWaves();
      this.checkFallback();
    }
    if (s.phase !== 'yard') this.emergePending();
    if (tick % 120 === 0) {
      // The short high-tier retreat lunge needs an arrival goal that follows
      // the moving column. Keep the original finite expiry; rush() refuses
      // to overwrite a human chase or attack acquired through normal senses.
      if (s.phase === 'fallback' || s.phase === 'corridor') {
        for (const q of s.waves)
          if (q.id && tick < q.at + ticks(60)) {
            // A delayed admission already owns its full spawn-time budget.
            const until = Math.max(q.at + ticks(60), world.entities.get(q.id)?.infected?.human?.search.until ?? 0);
            world.systems.infected!.rush(q.id, player.transform, until);
          }
      }
      for (const q of s.waves)
        if (q.id && s.phase === 'attack') {
          const arriving = world.entities.get(q.id)?.infected?.human;
          if (q.source === 'yard-cover' && arriving?.mode === 'attracted' && arriving.search.completeApproach) continue;
          if (q.dir === 'station' || q.dir === 'commerce') {
            world.systems.infected!.press(q.id, 1, tick + ticks(30), l3.density.playerBiasM);
            const brain = world.entities.get(q.id)?.infected?.human;
            if (brain) brain.search.completeApproach = true;
          } else world.systems.infected!.rush(q.id, RUSH[q.dir], tick + ticks(60));
        }
      for (const q of s.pending) if (q.id && q.horde) rushPursuer(this, q.id, q.home);
      for (const id of s.finaleIds ?? []) rushPursuer(this, id);
    }
    if (s.phase === 'fallback' || s.phase === 'corridor') {
      const nav = world.systems.infected!.nav,
        goal = nav.nearestCell(player.transform.x, player.transform.z);
      if (goal >= 0) nav.flow(nav.x(goal), nav.z(goal), 1500);
      this.emergeWaves();
      squadUpdate(this);
      pressureUpdate(this);
      retire(this);
      this.sealYard();
      finale(this);
      if (s.phase === 'fallback' && player.transform.x > l3.map.corridor[0]) s.phase = 'corridor';
      // Populate a segment while the player is still well short of it (out of view, ahead of the squad).
      alphas(this);
      for (let k = 1; k < 3; k++)
        if (!s.populated[k] && player.transform.x >= l3.map.segments[k][0] - l3.density.populateAheadM) populate(this, k);
      const seg = l3Segment(player.transform.x);
      if (seg > s.segment && seg >= 0) {
        for (let k = Math.max(0, s.segment); k < seg; k++) s.segmentSquad[k] = s.squad.length;
        // Old neighbourhood queues retain their members, but must not starve
        // the final street's residents behind the same concurrent actor cap.
        if (seg === 2) s.pending.sort((a, b) => Number(b.segment === seg) - Number(a.segment === seg));
        s.segment = seg;
        world.events.emit({ type: 'l3.segment', tick, segment: seg, squad: s.squad.length });
        if (seg === 1) this.mission.radio('L3.dispatch');
      }
      // Segment checkpoints (PO 10-09: plus one mid-way in segments 2 and 3, so a death costs a stretch, not the whole segment).
      for (const [id, x] of Object.entries(l3.checkpointAt))
        if (player.transform.x >= x && !s.cpSeen?.includes(id)) {
          (s.cpSeen ??= []).push(id);
          (s.cpWait ??= []).push(id);
        }
      takeCalmCheckpoints(this.world, this.s, player, { calmM: 10, calmHealth: 0.7 }, id => this.mission.requestCheckpoint(id));
      zone(this, tick, player);
      // No corridor steer (PO 10-31: "let the user find the way by themselves. You just show the final checkpoint"):
      // the marker and HUD arrow point at the army checkpoint itself.
    }
  }
  rescueReachable?: Uint8Array;
  boom?: ArmyCheckpointBoom;

  /** Cheat/test path (`completeObjective` in a gap without an active objective): start the attack, or call the fallback. */
  advance(): boolean {
    const s = this.mission.state.l3;
    if (!s) return false;
    if (s.phase === 'yard') {
      this.startAttack();
      return true;
    }
    if (s.phase === 'attack') {
      this.fallback('time');
      return true;
    }
    return false;
  }
  lastDeathX = -Infinity;
  /** Controller state outside the mission snapshot: one fresh record at construction and on every retry. */
  retry = freshRetry(false);
  readonly relief = new RespawnRelief(l3.mercy);
  /** Checkpoint restore: shift the timeline. Entities (officers, squad, infected, pickups) come back from the snapshot. */
  restore(): void {
    const spent = this.retry.spentSpills;
    this.retry = freshRetry(true);
    const s = this.mission.state.l3;
    if (this.world.trapRescue) this.world.trapRescue.carriedActorIds = s?.squadIds ?? [];
    this.world.systems.infected?.setFarBrainCadence(s?.finaleAt ? 1 : 6);
    if (!s) return;
    this.reserveWaves();
    this.relief.count(this.mission.state.checkpoint ?? 'start');
    // Brief l3-polish (real-input death loop on the Boulevard): a side street that already spilled stays spent after a respawn
    // instead of refilling the street for every retry.
    for (const [k, v] of Object.entries(spent)) if (v.n > (s.spills[k]?.n ?? 0)) s.spills[k] = { n: v.n, at: this.world.tick };
    barrier(this, !!s.barrierClosedAt);
    for (const id of Object.keys(L3_GATES)) {
      const handle = this.walls.get(id);
      if (handle !== undefined) {
        this.world.physics.removeBlocker(handle);
        this.walls.delete(id);
      }
      if (s.gatesClosedAt) this.wall(id, true);
      else emitBlocker(this.world, blockerIds.gates + Object.keys(L3_GATES).indexOf(id), false, L3_GATES[id]);
    }
  }
}

/** The L3 controller's retry bookkeeping (not in the mission snapshot): death-loop relief (`l3.mercy`, applied on the
 * first tick after a respawn: `mercyDue`) and its window, the delayed pursuit of the failed encounter, the side-street
 * spills used before the death (`spentSpills`, carried into the restore) and the pull-back resting slots. */
function freshRetry(mercyDue: boolean) {
  return {
    mercyDue,
    mercyFrom: Infinity,
    mercyTo: -Infinity,
    approachX: Infinity,
    endX: -Infinity,
    ignoreUntil: 0,
    spentSpills: {} as L3State['spills'],
    pullbackSlots: new Map<number, Point>(),
  };
}

/** Persistent arrival feedback, shared by both objective HUDs. Time is simulation time. */
export function l3EvacuationText(mission: Mission | null | undefined): string | null {
  const s = mission?.state.l3;
  if (!s?.crossedAt || s.doneAt) return null;
  const seconds = Math.max(0, Math.ceil(l3.finale.evacuationS - (mission!.world.tick - s.crossedAt) / TICKS));
  if (seconds > 0) return `Checkpoint reached · Evacuation in ${seconds} s`;
  const world = mission!.world,
    player = world.entities.get(1)!;
  for (const [index, member] of s.squad.entries()) {
    const officer = world.entities.get(member.id);
    if (officer && officer.health.current > 0 && !officer.infection && officer.transform.x < l3.map.zoneX)
      return `Checkpoint reached · Waiting for your squad · Officer ${index + 1}: ${Math.ceil(dist(officer.transform, player.transform))} m away`;
  }
  return 'Checkpoint reached · Waiting for your squad';
}

/** Test-only seam: the same LevelThreeCollapse typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelThreeCollapse) =>
  target as unknown as {
    startAttack: LevelThreeCollapse['startAttack'];
    emergeWaves: LevelThreeCollapse['emergeWaves'];
    checkFallback: LevelThreeCollapse['checkFallback'];
    emerge: LevelThreeCollapse['emerge'];
    fallback: LevelThreeCollapse['fallback'];
    spill: LevelThreeCollapse['spill'];
    emergePending: LevelThreeCollapse['emergePending'];
  };
