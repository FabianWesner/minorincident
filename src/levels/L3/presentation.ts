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
      lowMergedShadowBudget: 0,
      decayReferences: true,
      townInstancing: true,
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
  },
  objective: {
    text: mission => l3EvacuationText(mission) ?? undefined,
  },
};
