/** Level 1 presentation: story-beat framing, the fire-station bay shutter and facade, and the D-GROVE view switches. */
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { lookViewpoints } from './lookViewpoints';
import { pedestrianLooks } from '../../data/npcs';

import { dHypot } from '../../core/deterministicMath';

/** The crowd models of the delivery route, lab outbreak and fire-station rescue; no police or soldiers. */
const stagedModels = [
  ...pedestrianLooks.models,
  'npc.depot-clerk',
  'npc.lab-tech-a',
  'npc.lab-tech-b',
  'npc.lab-guard',
  'npc.firefighter-alive',
];

export const levelOnePresentation: LevelPresentation = {
  reviewSpots: { spots: () => lookViewpoints },
  config: {
    loading: {
      fullShaderWarmUp: true,
    },
    district: {
      runtimeFrontageEdits: 'l1-',
      townInstancing: true,
    },
    courier: {
      characterVariantBudget: { foreground: 1, background: 0 },
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: { start: 'the neighborhood', accident: 'the crash site', bat: 'the baseball bat' },
      onboardingLessons: [0, 7],
    },
    actors: {
      initialEscortModels: [],
    },
    effects: {
      meleeTellMinRadius: 1,
    },
    crowd: { castOnly: true, heroTiers: true, stagedModels },
    audio: { extractionStinger: 'l1.outro.sting' },
  },
  camera: {
    // The fire station facade and roof stay whole near the bays (entry and shutter beat).
    occlusion: (world, at) => {
      const bay = world.systems.missions?.def.anchors['fire-bay-door'];
      const near = dHypot(at.x - (bay?.x ?? Infinity), at.z - (bay?.z ?? Infinity)) <= 24 ? 'bld.fire-station' : null;
      return { keepWhole: near, keepRoof: near };
    },
  },
  story: {
    bubble: world => world.systems.missions?.state.l1?.say,
  },
  objective: {
    resultRows: mission => {
      const result = mission.state.result;
      return result ? [
        { label: 'Delivery', value: result.delivered ? '✓' : '✗' },
        { label: 'Infected now', value: result.infected ?? 0 },
        { label: 'Pedestrians turned', value: result.turned ?? 0 },
        { label: 'Pedestrians escaped', value: result.escaped ?? 0 },
      ] : [];
    },
    resultCard: mission =>
      mission.state.l1
        ? { title: 'Delivery complete. Outbreak: not contained.', detail: 'The fire station shutter holds, for now.', button: 'Continue' }
        : undefined,
  },
};
