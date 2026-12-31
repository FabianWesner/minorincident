/** Level 1 presentation: story-beat framing, the fire-station bay shutter and facade, and the D-GROVE view switches. */
import { storyCast } from '../../presentation/storyCast';
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { lookViewpoints } from './lookViewpoints';
import { pedestrianBodies } from '../../data/npcs';

import { dHypot } from '../../core/deterministicMath';

/** The crowd models of the delivery route, lab outbreak and fire-station rescue; no police or soldiers. */
const stagedModels = [...pedestrianBodies, 'npc.depot-clerk', 'npc.lab-tech-a', 'npc.lab-tech-b', 'npc.lab-guard', 'npc.firefighter-alive'];

const entrancePadM = { halfWidth: 1.94, depth: 2.26, overhang: 0.53 };
const bayRevealDistanceM = 24;

export const levelOnePresentation: LevelPresentation = {
  // The technician who takes the parcel, while she is on her way to him.
  // His voice is recorded, so the man at the open bay is always the same one.
  cast: storyCast([{ look: 'person.darnell', matches: (world, e) => world.systems.missions?.state.l1?.firefighterId === e.id }], world =>
    world.systems.missions?.state.l1?.carrying ? ['npc.lab-tech-a'] : [],
  ),
  reviewSpots: { spots: () => lookViewpoints },
  config: {
    loading: {
      fullShaderWarmUp: true,
    },
    district: {
      courierLettering: 'S U N S E T   G R O V E',
      runtimeFrontageEdits: 'l1-',
      townInstancing: true,
      // The handover uses the reception glass, paired door hinges and breakable window of the staffed Annex.
      modelAssets: { 'bld.clinic-annex': 'bld.reception-annex' },
      // Cross-section of the Annex entrance. The walkable pad extends to the paving.
      steps: [
        {
          x: 66.13,
          halfWidth: 1.24,
          height: 0.32,
          landingZ: -13.65,
          lipZ: -13.12,
          edgeZ: -12.91,
          pavingZ: -12.63,
          apronEndZ: -12.5,
        },
      ],
    },
    lighting: { contactSamples: { high: 12, low: 6 } },
    courier: {
      outfit: 'courier',
      characterVariantBudget: { foreground: 1, background: 0 },
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: { start: 'the neighborhood', accident: 'the crash site', bat: 'the baseball bat' },
      onboardingLessons: [0, 7],
    },
    actors: {
      companionModel: 'corgi',
      twoHandedProp: 'parcel',
      companionFill: 0,
      initialEscortModels: [],
    },
    effects: {
      meleeTellMinRadius: 1,
    },
    crowd: {
      civilianAlarm: mission => mission.l1?.phase === 'accident' || mission.l1?.phase === 'spread',
      castOnly: true,
      heroTiers: true,
      stagedModels,
      filmModels: ['npc.depot-clerk'],
    },
    audio: { extractionStinger: 'l1.outro.sting' },
  },
  camera: {
    // The fire station facade and roof stay whole near the bays (entry and shutter beat).
    occlusion: (world, at) => {
      // The approach pad overlaps the bounds used to lift the roof.
      // The camera is still outside while it pulls back from the landing.
      const mission = world.systems.missions;
      const door = mission?.def.anchors['lab-door'];
      const outside =
        door &&
        Math.abs(at.x - door.x) < entrancePadM.halfWidth &&
        at.z >= door.z - entrancePadM.depth &&
        at.z <= door.z + entrancePadM.overhang;
      if (outside || (world.storyLock && mission?.state.l1?.beat?.id === 'handover'))
        return { keepWhole: 'bld.clinic-annex', keepRoof: 'bld.clinic-annex' };
      const bay = world.systems.missions?.def.anchors['fire-bay-door'];
      const near = dHypot(at.x - (bay?.x ?? Infinity), at.z - (bay?.z ?? Infinity)) <= bayRevealDistanceM ? 'bld.fire-station' : null;
      return { keepWhole: near, keepRoof: near };
    },
  },
  story: {
    bubble: world => world.systems.missions?.state.l1?.say,
  },
  objective: {
    resultCard: mission =>
      mission.state.l1
        ? { title: 'Delivery complete. Outbreak: not contained.', detail: 'The fire station shutter holds, for now.', button: 'Continue' }
        : undefined,
  },
};
