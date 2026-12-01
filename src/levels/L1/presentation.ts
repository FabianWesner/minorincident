/** Level 1 presentation: story-beat framing, the fire-station bay shutter and facade, and the D-GROVE view switches. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';
import { pedestrianLooks } from '../../data/npcs';
import { l1v2 } from './data';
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
  view: {
    /** Player-facing labels of the retry checkpoints (after "Retry from"). */
    checkpointNames: { start: 'the neighborhood', accident: 'the crash site', bat: 'the baseball bat' },
    runtimeFrontageEdits: 'l1-',
    guidedOnboarding: true,
    meleePrototypes: true,
    adultEscortOnDemand: true,
    closeMeleeVfx: true,
    onboardingLessons: [0, 7],
    showsEmptyWeaponPanel: true,
    showsLastCompletedStep: true,
    fullShaderWarmUp: true,
    groveInstancing: true,
    dof: true,
    courierVariantFromSurvivor: true,
    labAccident: {
      flickerS: l1v2.accident.eventAtS.blast - l1v2.accident.eventAtS.flicker,
      blastShakeS: l1v2.accident.blastShakeS,
      events: { flicker: 'l1.flicker', blast: 'l1.blast', smoke: 'l1.smoke', exit: 'l1.infectedExit' },
    },
    crowd: { castOnly: true, heroTiers: true, stagedModels },
    audio: { extractionStinger: 'l1.outro.sting' },
    decayVariants: true,
  },
  storyBeat: world => world.missions?.state.l1?.beat ?? null,
  courierBehindShutter: world => world.scenario === 'L1' && world.missions?.state.gates['fire-shutter'] === false,
  // The fire station facade and roof stay whole near the bays (entry and shutter beat).
  occlusion: (world, at) => {
    if (world.scenario !== 'L1') return undefined;
    const bay = world.missions?.def.anchors['fire-bay-door'];
    const near = dHypot(at.x - (bay?.x ?? Infinity), at.z - (bay?.z ?? Infinity)) <= 24 ? 'bld.fire-station' : null;
    return { keepWhole: near, keepRoof: near };
  },
  say: world => world.missions?.state.l1?.say,
  storyCaptionsBark: (world, id) => world.missions?.state.l1?.say?.id === id,
  resultCard: mission =>
    mission.def.id === 'L1'
      ? { title: 'Delivery complete. Outbreak: not contained.', detail: 'The fire station shutter holds, for now.', button: 'Continue' }
      : undefined,
  respawnPlace: world => {
    const mission = world.missions;
    if (mission?.def.id !== 'L1') return undefined;
    return mission.state.checkpoint === 'bat' ? 'the garage' : mission.state.checkpoint === 'accident' ? 'the facility' : 'the morning';
  },
  completedLessons: world => {
    const mission = world.missions;
    if (mission?.def.id !== 'L1') return [];
    return [
      ...(mission.state.steps.weapon?.status === 'completed' ? ['pickup', 'interact'] : []),
      ...(mission.state.steps.escape?.status === 'completed' ? ['evade'] : []),
    ];
  },
};
