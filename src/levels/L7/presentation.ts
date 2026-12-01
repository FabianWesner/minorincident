/** Level 7 presentation: the departure shot and its backdrop haze, and the Northgate view switches. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';
import { survivorName } from '../../sim/missions/survivorName';
import { l7DepartureOf, l7EncountersOf } from './services';

export const levelSevenPresentation: LevelPresentation = {
  view: {
    concreteBoundaries: true,
    lowBatchShadowsOff: true,
    decayReferences: true,
    smallSnowTracks: true,
    companionFill: 4,
    followersAreEvacuees: true,
    fullShaderWarmUp: true,
    groveInstancing: true,
    departureLighting: true,
    routeLodCap: 16,
    streamingLod2Cap: true,
    departurePreRender: true,
    groundFocus: true,
  },
  cameraPose: world => l7DepartureOf(world)?.cameraPose() ?? null,
  backdropHaze: world => (l7DepartureOf(world)?.cinematic ? 1 : 0),
  cinematic: world => !!l7DepartureOf(world)?.cinematic,
  objectiveText: (mission, fallback) => {
    const s = mission.state,
      w = mission.world;
    if (!l7EncountersOf(w) || s.steps.corridor?.status !== 'active') return undefined;
    const group = l7EncountersOf(w)!.corridorGroup(),
      missing = group.missing[0];
    const name = missing && survivorName(w.entities.get(missing.id)!);
    const target = missing && w.entities.get(missing.id)!;
    const player = w.entities.get(1)!.transform;
    return `${fallback} · Group ${group.near}/${group.total} nearby${target ? ` · Waiting for ${name} (${Math.ceil(Math.hypot(target.transform.x - player.x, target.transform.z - player.z))} m away)` : ''}`;
  },
  alarm: world => l7EncountersOf(world)?.state.alarm,
  survivorPanel: world => {
    const mission = world.missions;
    if (l7EncountersOf(world) && mission?.state.steps.corridor?.status === 'active') {
      const missing = l7EncountersOf(world)!.corridorGroup().missing[0];
      // The shared objective line already includes this person's name and distance.
      return { kind: 'wait', target: missing && world.entities.get(missing.id), keepPin: true };
    }
    const departure = l7DepartureOf(world);
    if (departure && mission?.state.steps.departure?.status === 'active') {
      const status = departure.boardingStatus();
      return {
        kind: 'boarding',
        count: ` · ${status.count}`,
        target: status.target ? { id: status.target.id, x: status.target.x, z: status.target.z, name: status.target.name } : undefined,
        waiting: status.waiting || undefined,
      };
    }
    return undefined;
  },
  // The departure bus: everyone following may board (prewarm), the boarded ones sit.
  coachRoster: (world, coachId, prewarm) => {
    const departure = l7DepartureOf(world)?.state;
    if (departure?.busId !== coachId) return undefined;
    return prewarm
      ? (l7EncountersOf(world)
          ?.state.roster.filter(r => r.status === 'following')
          .map(r => r.id) ?? [])
      : departure.boarded;
  },
};
