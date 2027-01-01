/** Level 7 presentation: the departure shot and its backdrop haze, and the Northgate view switches. */
import { alphaLooks } from '../../data/alphaLooks';
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { survivorName } from '../../sim/missions/survivorName';
import { l7DepartureOf, l7EncountersOf } from './services';
import { lineRules } from './lineRules';
import { dHypot } from '../../core/deterministicMath';

export const levelSevenPresentation: LevelPresentation = {
  story: { line: (_world, id) => lineRules[id] },
  cast: {
    // The column starts together. Both alternates need their turned twins too.
    looks: () => [
      { look: 'npc.civilian-man-a.aftermath', first: true },
      { look: 'npc.civilian-woman-a', first: true },
    ],
  },
  config: {
    effects: { ashOpacity: 0.14 },
    loading: {
      fullShaderWarmUp: true,
      routeLodCap: 16,
      streamingPrepareRadiusM: 24,
      soloCorpsePagesPerLayout: 1,
    },
    district: {
      boundaryRails: [
        { token: 'sidewalk', heightScale: 0.23, heightOffset: 0, centerScale: 0.115, centerOffset: 0, widthExtra: 0.08, depthExtra: 0.08 },
        { token: 'navySeam', heightScale: 0, heightOffset: 0.098, centerScale: 0.23, centerOffset: 0, widthExtra: 0.13, depthExtra: 0.13 },
        { token: 'hairSilver', heightScale: 0.23, heightOffset: 0, centerScale: 0.57, centerOffset: 0, widthExtra: 0, depthExtra: 0 },
        {
          token: 'schoolBusYellow',
          heightScale: 0,
          heightOffset: 0.111,
          centerScale: 0.61,
          centerOffset: 0,
          widthExtra: 0.036,
          depthExtra: 0.036,
        },
        { token: 'navy', heightScale: 0, heightOffset: 0.167, centerScale: 1, centerOffset: -0.07, widthExtra: 0.09, depthExtra: 0.09 },
      ],
      lowBatchShadowsOff: true,
      decayReferences: true,
      lowTrackResolution: 256,
      townInstancing: true,
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the night exit',
        'night-exit': 'the night exit',
        rocket: 'the rocket launcher',
        'town-edge': 'the edge of Fairhaven',
        corridor: 'the evacuation corridor',
      },
    },
    actors: {
      companionFill: 4,
    },
    crowd: {
      civilianAlarm: () => true,
      castOnly: true,
      regularInfectedCast: true,
      infectedOnlyCast: true,
      futureAlphas: true,
      // The waves can arrive after streaming has stopped. Prepare each typed Alpha
      // with the initial crowd so its first appearance has no network dependency.
      openingModels: alphaLooks['inf.alpha'],
      fullLoadingTiers: true,
      backgroundBatchBudget: 0,
      // A strict infected pool plus at most 35 incoming survivors.
      castRefreshFrames: Infinity,
      fullRateCastLimit: 48,
      civilianCapacity: { low: 135, high: 235 },
      civilianCorpseLod: { low: 'lod2', high: 'lod1' },
      civilianModels: 'resident',
      initialNearbyModelBudget: 256,
      // The large escort uses the visible hero slots; warming every follower's LOD0 kept rigs that never came close.
      survivorHeroModelBudget: 0,
      waitingIdles: true,
    },
    // The first objective collects the rocket: its fanfare and launch banks load (and prefetch) with the level.
    audio: { levelBanks: ['pickups', 'weapons'], prefetchTaskBudget: 3 },
  },
  objective: {
    // The level's own rescue: the group that boarded the departure alive (always shown, also 0).
    resultStats: mission => ({
      saved: mission.state.result?.rescued ?? 0,
      lost: l7EncountersOf(mission.world)?.state.roster.filter(r => r.status === 'dead' || r.status === 'turned').length,
    }),
    // Inside the corridor the ring stands at the bus (the step's west entrance) instead of the east mouth behind her.
    marker: mission => {
      if (mission.state.steps.corridor?.status === 'active' && l7EncountersOf(mission.world)?.corridorMarkerAtBus())
        return mission.anchor('l7-bus-boarding');
      const departure = l7DepartureOf(mission.world);
      return departure && mission.state.steps.departure?.status === 'active' ? departure.ringTarget() : undefined;
    },
    text: (mission, fallback) => {
      const s = mission.state,
        w = mission.world;
      const departure = l7DepartureOf(w);
      if (departure && s.steps.departure?.status === 'active') return departure.objectiveLine();
      const encounters = l7EncountersOf(w);
      if (!encounters || s.steps.corridor?.status !== 'active') return undefined;
      const group = encounters.corridorGroup(),
        missing = group.missing[0];
      const name = missing && survivorName(w.entities.get(missing.id)!);
      const target = missing && w.entities.get(missing.id)!;
      const player = w.entities.get(1)!.transform;
      const waiting = target
        ? ` · Waiting for ${name} (${Math.ceil(dHypot(target.transform.x - player.x, target.transform.z - player.z))} m away)`
        : '';
      // Arrived ahead of the group: say plainly that the step waits for them, never a silent pause.
      if (encounters.corridorArrived() && missing) return `Wait for the group: ${group.near}/${group.total} here${waiting}`;
      return `${fallback} · Group ${group.near}/${group.total} nearby${waiting}`;
    },
  },
  hud: {
    alarm: world => l7EncountersOf(world)?.state.alarm,
    survivorPanel: world => {
      const mission = world.systems.missions;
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
          // The objective line carries the state and the one distance; the panel keeps only the pin at the survivor still on the way.
          count: '',
          target: status.target ? { id: status.target.id, x: status.target.x, z: status.target.z, name: status.target.name } : undefined,
        };
      }
      return undefined;
    },
  },
  vehicle: {
    // The departure bus: everyone following may board (prewarm), the boarded ones sit.
    coachRoster: (world, coachId, prewarm) => {
      const departure = l7DepartureOf(world)?.state;
      if (departure?.busId !== coachId) return undefined;
      return prewarm
        ? (l7EncountersOf(world)
            ?.state.roster.filter(r => r.status === 'following')
            .map(r => r.id) ?? [])
        : [...(l7DepartureOf(world)?.boarded ?? [])];
    },
  },
};
