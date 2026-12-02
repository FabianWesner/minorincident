/** Level 3 presentation: the army barrier boom and the corridor view switches. */
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { l3EvacuationText } from './LevelThreeCollapse';
import { pedestrianLooks } from '../../data/npcs';
import { l3SmokePlumes } from './data';

/** The complete cast: all corridor pedestrians, officers and checkpoint soldiers (laboratory, depot and firefighter
 * batches are discovered if a future authored entity needs them). */
const castModels = [...pedestrianLooks.models, 'npc.police-officer', 'npc.national-guard'];

export const levelThreePresentation: LevelPresentation = {
  config: {
    loading: {
      fullShaderWarmUp: true,
      pacedLoadHigh: true,
      soloPreRender: true,
    },
    district: {
      lowBatchShadowsOff: true,
      mergedSlabShadows: true,
      decayReferences: true,
      townInstancing: true,
    },
    camera: {
      // The pulled-back framing of the station attack and the army rescue is gameplay: the marker stays and grows with it.
      markerInStoryShots: true,
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the police station',
        armory: 'the armory',
        fallback: 'the police station',
        'segment-2': 'the shopping street',
        'segment-2b': 'the shopping street',
        'segment-3': 'the main road',
        'segment-3b': 'the army checkpoint',
      },
      onboardingLessons: [7, 8],
    },
    effects: {
      livingMissileTrails: true,
      // Wreck smoke columns stand along the streets east of the station.
      smokePlumes: { fromX: -126, plumes: l3SmokePlumes },
    },
    crowd: {
      castOnly: true,
      heroTiers: true,
      // Every cast member freezes in the far corpse tier: stage the whole authored cast before the loading draw.
      civilianCorpseLod: { low: 'lod2', high: 'lod2' },
      civilianModels: castModels,
      corpseTierModels: castModels,
    },
  },
  district: {
    barrierBoom: world => {
      const at = world.systems.missions?.state.l3?.barrierClosedAt;
      if (!world.systems.missions?.state.l3) return undefined;
      return at ? Math.max(0, 1 - (world.tick - at) / 42) : 1;
    },
  },
  story: {
    /** In-person and radio speakers the authored lines omit. */
    caption: (_world, id, text) =>
      id === 'L3.sergeant' || id === 'L3.handgun'
        ? `Sergeant: ${text}`
        : id === 'L3.dispatch' || id === 'L3.alone'
          ? `Radio: ${text}`
          : undefined,
    // The sergeant is the first squad officer, spawned at the armory briefing post.
    speaking: (world, id) => {
      const state = world.systems.missions?.state;
      return (
        world.scenario === 'L3' &&
        (state?.subtitle?.id === 'L3.sergeant' || state?.subtitle?.id === 'L3.handgun') &&
        state.l3?.squadIds[0] === id
      );
    },
    // The station sergeant can approach during the narrated opening before his line.
    approachingBriefing: (world, id) => {
      const state = world.systems.missions?.state;
      return world.scenario === 'L3' && state?.l3?.phase === 'yard' && state.subtitle?.id === 'L3.briefing' && state.l3.squadIds[0] === id;
    },
  },
  objective: {
    text: mission => l3EvacuationText(mission) ?? undefined,
    // The HUD distance stays measured to the active step's own anchor while the route marker follows the corridor.
    distanceAnchor: (mission, active) => (mission.def.id === 'L3' ? (mission.def.anchors[active.anchor] ?? null) : undefined),
    // The world ring stays at the army checkpoint (the corridor steer 'l3-route' only guides the HUD arrow) and turns
    // green once the group crossed.
    ring: mission => {
      const reached = !!mission.state.l3?.crossedAt;
      return reached || mission.state.marker === 'l3-route' ? { anchor: mission.def.anchors['l3-zone'], reached } : undefined;
    },
  },
  hud: {
    // The squad uses the follower bars ("show a health bar for 'my' police officers").
    allyBarIds: world => world.systems.missions?.state.l3?.squadIds,
  },
};
