import { deliveryConfirmationId } from '../../data/dialogue';
import { l10PursuitOf } from './services';
import { cureRadius } from './cureDust';
import { campaignTuning } from '../../data/campaignTuning';
import { cureReached } from './CureFront';
import { curedPerson } from './CuredPeople';
import { cureAlphaCap, cureAlphaPopulation, cureRegularAlphaCount } from './alphaContracts';
import type { CureFrontState } from './state';
import type { Mission } from '../../sim/missions/Mission';
import type { EntitySnapshot } from '../../sim/world/types';
import { l10Of } from './access';
import { deriveStoryLock } from '../../sim/level/worldFlags';
import { isHealthySurvivor } from '../../sim/npc/types';
import { finaleRoster } from '../../sim/progression/Campaign';
import { dHypot, dCos, dSin, dAtan2 } from '../../core/deterministicMath';

export const epilogueTicks = 65 * 60;
const pulloutTicks = 15 * 60;
const titleTicks = 5 * 60;
export const creditsTicks = campaignTuning.endingCredits.rollS * 60;
// Give residents individual walking routes and room to pause at each end,
// rather than keeping the small epilogue cast in a tight formation.
const survivorSpread = [
  [-5, -2],
  [-2.5, 3],
  [0, -4],
  [2.5, 1.5],
  [5, -2.5],
  [5, 3.5],
] as const;
/** Smooth release-relative pull, independent of frame rate and restored clocks. */
export function epiloguePull(ticks: number): number {
  const t = Math.max(0, Math.min(1, (ticks - (epilogueTicks - pulloutTicks)) / pulloutTicks));
  return t * t * (3 - 2 * t);
}

/** Small authored cast on the existing civilian/director/nav systems; no recurring post-release spawner. */
export class LevelTenEpilogue {
  constructor(private readonly mission: Mission) {}
  update(): void {
    const { state } = this.mission;
    const front = state.cureFront;
    if (!front) return;
    const ending = (state.epilogue ??= { phase: 'playable', phaseTicks: 0, survivors: [], approaching: [], groupsAuthored: false });
    state.counters['epilogue-ticks'] = Math.min(epilogueTicks, front.elapsed);
    deriveStoryLock(this.mission.world, false);
    this.twist(front);
    if (ending.phase === 'playable') {
      this.cast();
      const elapsed = front.elapsed;
      if (elapsed >= 8 * 60) {
        if (this.mission.world.storyLock?.skip && this.canSkip) {
          front.elapsed = epilogueTicks;
          front.radius = cureRadius(front.elapsed);
        }
      }
      if (elapsed >= 30 * 60 && !state.states['epilogue-rosa']) {
        state.states['epilogue-rosa'] = true;
        const save = this.mission.world.systems.progression?.campaign;
        const roster = save ? (finaleRoster(save, 'L10') ?? []) : [];
        if (roster.some(e => e.civilian?.survivor?.key === 'rosa' && isHealthySurvivor(e)))
          this.mission.radio('L10.epilogue-rosa');
      }
      if (elapsed >= 37 * 60 && !state.states['epilogue-sam']) {
        state.states['epilogue-sam'] = true;
        this.mission.radio(state.states['sam-alive'] ? 'L10.epilogue-sam' : 'L10.epilogue-sam.reyes');
      }
      if (front.elapsed >= 50 * 60 && !state.states['delivery-notified']) {
        state.states['delivery-notified'] = true;
        this.mission.radio(deliveryConfirmationId);
        const corgi = this.mission.world.entities.values().find(e => !!e.companion);
        if (corgi)
          this.mission.world.events.emit({
            type: 'corgi.bark',
            tick: this.mission.world.tick,
            id: corgi.id,
            threatId: 0,
            direction: { x: 1, z: 0 },
          });
      }
      if (front.elapsed >= epilogueTicks) {
        state.states['epilogue-finished'] = true;
        this.phase('title');
      }
    } else if (ending.phase === 'title' && ++ending.phaseTicks >= titleTicks) this.phase('credits');
    else if (ending.phase === 'credits' && ++ending.phaseTicks >= creditsTicks) this.phase('thanks');
    else if (ending.phase === 'thanks' && ++ending.phaseTicks >= 6 * 60) this.finish();
  }
  /** The twist: a dead, still-headed Mega caught by the cure wave wakes as Bravo Two; a beheaded kill leaves the normal ending. */
  private twist(front: CureFrontState): void {
    const { world, state } = this.mission;
    if (state.states['legacy-finale']) return;
    if (state.states['twist-bravo']) {
      if (!state.states['twist-reaction']) {
        const ticks = ++state.counters['twist-stage'];
        if (ticks === 120) this.mission.radio('L10.twist-ruiz');
        if (ticks === 240) this.mission.radio(state.states['sam-alive'] ? 'L10.twist-sam' : 'L10.twist-sam.reyes');
        if (ticks >= 360) {
          state.states['twist-reaction'] = true;
          this.mission.radio('L10.twist-voss');
          world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'l10-twist-reaction' });
        }
      }
      return;
    }
    const mega = l10PursuitOf(world)?.entity();
    if (!mega || mega.health.current > 0 || !state.states['mega-dead'] || mega.body?.missing.includes('head')) return;
    if (!cureReached(front, mega.transform)) return;
    const id = mega.id,
      cured = curedPerson(mega, world.tick);
    cured.civilian!.model = 'npc.national-guard';
    cured.civilian!.variant = 'npc.national-guard';
    cured.civilian!.story = { clip: 'npc-cower', start: world.tick };
    cured.civilian!.pauseUntil = world.tick + 120;
    world.systems.infected?.release(mega);
    world.entities.replace(cured);
    world.spatial.set(cured.id, cured.transform.x, cured.transform.z);
    if (!front.affectedIds.includes(id)) front.affectedIds.push(id);
    state.states['twist-bravo'] = true;
    state.counters['twist-stage'] = 0;
    world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'l10-twist-bravo' });
    this.mission.radio('L10.twist-bravo');
  }
  /** The release beat always has people to see. When the fight ended away from the
   * infected, a small authored cured crowd kneels around her (cower) and then follows the normal
   * cured routine (sit, look around, walk to her). Bodies are never moved; spawns keep clear of them. */
  gatherCured(): void {
    const { world: w, state } = this.mission,
      front = state.cureFront,
      npcs = w.systems.npcs,
      nav = w.systems.infected?.nav;
    if (!front || !npcs || !nav) return;
    const p = w.entities.get(1)!.transform,
      desired = 7;
    const near = (e: EntitySnapshot | undefined, r: number) => !!e && dHypot(e.transform.x - p.x, e.transform.z - p.z) < r;
    let present = front.affectedIds.filter(id => {
      const e = w.entities.get(id);
      return !!e?.civilian && e.health.current > 0 && near(e, 14);
    }).length;
    if (present >= desired) return;
    const megaId = l10PursuitOf(w)?.state.id ?? 0;
    const bodies = [...w.entities.iterate()].filter(e => e.corpse || (e.health.current <= 0 && e.id !== 1)).filter(e => near(e, 20));
    const placed: { x: number; z: number }[] = [];
    const models = [
      'npc.civilian-man-a',
      'npc.national-guard',
      'npc.civilian-woman-a',
      'npc.paramedic',
      'npc.civilian-man-b',
      'npc.civilian-woman-b',
      'npc.national-guard',
    ];
    for (let i = 0; i < 24 && present < desired; i++) {
      const angle = 2.2 + i * 2.39996,
        radius = 4.5 + (i % 4) * 1.4;
      const cell = nav.nearestCell(p.x + dCos(angle) * radius, p.z + dSin(angle) * radius, 0.35);
      if (cell < 0) continue;
      const at = { x: nav.x(cell), z: nav.z(cell) };
      if (!nav.clear(at.x, at.z, 0.4) || dHypot(at.x - p.x, at.z - p.z) < 2.5) continue;
      if (bodies.some(b => dHypot(b.transform.x - at.x, b.transform.z - at.z) < (b.id === megaId ? 5 : 1.8))) continue;
      if (placed.some(q => dHypot(q.x - at.x, q.z - at.z) < 1.6)) continue;
      const id = npcs.civilians.spawn('resident', at, { waypoints: [at], model: models[placed.length % models.length] });
      const c = w.entities.get(id)!.civilian!;
      // Same presentation as a cured infected: kneel, then stand into the cured routine.
      c.story = { clip: 'npc-cower', start: w.tick };
      c.pauseUntil = w.tick + 90 + placed.length * 25;
      w.entities.get(id)!.transform.yaw = -dAtan2(p.z - at.z, p.x - at.x);
      front.affectedIds.push(id);
      placed.push(at);
      present++;
    }
  }
  get canSkip(): boolean {
    return !!this.mission.world.systems.progression?.campaign?.world?.infectionCleared?.epilogueSeen;
  }
  private phase(phase: 'title' | 'credits' | 'thanks' | 'done'): void {
    const { state, world } = this.mission;
    if (phase === 'title') {
      const cleared = world.systems.progression?.campaign?.world?.infectionCleared;
      if (cleared) cleared.epilogueSeen = true;
    }
    state.epilogue!.phase = phase;
    state.epilogue!.phaseTicks = 0;
    world.events.emit({ type: 'mission.signal', tick: world.tick, name: `epilogue-${phase}` });
  }
  /** Existing credits skip/return controls complete the same once-only mission transaction. */
  finish(): void {
    if (!['credits', 'thanks'].includes(this.mission.state.epilogue?.phase ?? '')) return;
    const cleared = this.mission.world.systems.progression?.campaign?.world?.infectionCleared;
    if (cleared) cleared.epilogueSeen = true;
    this.mission.state.states['credits-finished'] = true;
    this.phase('done');
    deriveStoryLock(this.mission.world);
  }
  skip(): void {
    if (this.mission.state.epilogue?.phase === 'credits') this.mission.state.epilogue.phaseTicks = creditsTicks;
    else if (this.canSkip && this.mission.state.epilogue?.phase === 'playable') {
      this.mission.state.cureFront!.elapsed = epilogueTicks;
      this.mission.state.cureFront!.radius = cureRadius(epilogueTicks);
    }
  }
  private cast(): void {
    const { world: w, state, def } = this.mission;
    const ending = state.epilogue!,
      ai = w.systems.infected,
      npcs = w.systems.npcs;
    if (!ai || !npcs) return;
    const refuge = def.anchors['epilogue-survivors'],
      walk = def.anchors['epilogue-walk'];
    // These anchors already belong to D4. Custom arenas may omit them entirely.
    if (
      refuge &&
      walk &&
      ending.survivors.length < 6 &&
      dHypot(refuge.x - walk.x, refuge.z - walk.z) > 4 &&
      cureReached(state.cureFront!, refuge) &&
      state.cureFront!.elapsed >= 12 * 60
    ) {
      const desired = Math.min(6, 1 + Math.floor((state.cureFront!.elapsed - 12 * 60) / (6 * 60)));
      const healthy = [...w.entities.iterate()].filter(e => e.civilian && !e.corpse && !e.hidden).length;
      if (ending.survivors.length < desired && healthy < 24 && (!w.systems.chunks || w.systems.chunks.resident(refuge.x, refuge.z))) {
        const i = ending.survivors.length,
          [dx, dz] = survivorSpread[i];
        const cell = ai.nav.nearestCell(refuge.x + dx, refuge.z + dz, 0.35);
        const goalCell = ai.nav.nearestCell(walk.x + dx, walk.z + dz, 0.35);
        if (cell >= 0 && goalCell >= 0 && cell !== goalCell) {
          const at = { x: ai.nav.x(cell), z: ai.nav.z(cell) };
          const goal = { x: ai.nav.x(goalCell), z: ai.nav.z(goalCell) };
          if (ai.nav.clear(goal.x, goal.z, 0.35)) ending.survivors.push(npcs.civilians.spawn('resident', at, { waypoints: [goal, at] }));
        }
      }
    }
    const approach = def.anchors['epilogue-approach'];
    if (
      !ending.groupsAuthored &&
      approach &&
      state.cureFront!.elapsed >= 120 &&
      ai.population.admits() &&
      dHypot(approach.x - state.cureFront!.fronts[0].x, approach.z - state.cureFront!.fronts[0].z) > 25
    ) {
      if (w.systems.chunks && !w.systems.chunks.resident(approach.x, approach.z)) return;
      ending.groupsAuthored = true;
      const kinds = ['infected.runner', 'infected.runner', 'infected.dog', 'infected.alpha', 'infected.runner', 'infected.dog'];
      for (const [i, kind] of kinds.entries()) {
        if (!ai.population.admits()) break;
        if (
          kind === 'infected.alpha' &&
          cureRegularAlphaCount(cureAlphaPopulation(w), 'dispersal-complex') >= cureAlphaCap('dispersal-complex')
        )
          continue;
        const cell = ai.nav.nearestCell(approach.x + (i % 3) * 2, approach.z + Math.floor(i / 3) * 2, 1);
        if (cell < 0) continue;
        const at = { x: ai.nav.x(cell), z: ai.nav.z(cell) };
        if (ai.director.safe(kind, at))
          ending.approaching.push(
            ai.spawn(kind, at, {
              state: 'chase',
              ...(kind === 'infected.alpha' ? { encounterRegion: 'dispersal-complex' } : {}),
            }),
          );
      }
      // A restored late fixture must never show a living actor behind the front.
      l10Of(this.mission)!.cure.apply();
    }
  }
}
