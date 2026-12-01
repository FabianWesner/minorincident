/** Level 7 presentation: the departure shot and its backdrop haze, and the Northgate view switches. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';
import { survivorName } from '../../sim/missions/survivorName';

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
  cameraPose: world => world.l7Departure?.cameraPose() ?? null,
  backdropHaze: world => (world.l7Departure?.cinematic ? 1 : 0),
  cinematic: world => !!world.l7Departure?.cinematic,
  objectiveText: (mission, fallback) => {
    const s = mission.state,
      w = mission.world;
    if (!w.l7Encounters || s.steps.corridor?.status !== 'active') return undefined;
    const group = w.l7Encounters.corridorGroup(),
      missing = group.missing[0];
    const name = missing && survivorName(w.entities.get(missing.id)!);
    const target = missing && w.entities.get(missing.id)!;
    const player = w.entities.get(1)!.transform;
    return `${fallback} · Group ${group.near}/${group.total} nearby${target ? ` · Waiting for ${name} (${Math.ceil(Math.hypot(target.transform.x - player.x, target.transform.z - player.z))} m away)` : ''}`;
  },
  alarm: world => world.l7Encounters?.state.alarm,
  survivorPanel: world => {
    const mission = world.missions;
    if (world.l7Encounters && mission?.state.steps.corridor?.status === 'active') {
      const missing = world.l7Encounters.corridorGroup().missing[0];
      // The shared objective line already includes this person's name and distance.
      return { kind: 'wait', target: missing && world.entities.get(missing.id), keepPin: true };
    }
    const departure = world.l7Departure;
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
    const departure = world.l7Departure?.state;
    if (departure?.busId !== coachId) return undefined;
    return prewarm ? (world.l7Encounters?.state.roster.filter(r => r.status === 'following').map(r => r.id) ?? []) : departure.boarded;
  },
};
