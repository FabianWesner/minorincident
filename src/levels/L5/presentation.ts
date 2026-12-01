/**
 * Level 5 presentation: the cellar grade, the sunset gloom, the Metro entrance (kept whole while the group is on its
 * stairs, revealed objective point, rolling shutter) and Sam's blinking bus light.
 */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';

export const levelFivePresentation: LevelPresentation = {
  view: { fullShaderWarmUp: true, groveInstancing: true, cellarGrade: true, prewarmMedkits: true, pacedLoadHigh: true },
  cellar: world => world.scenario === 'L5' && world.missions?.state.l5?.phase === 'cellar',
  gloom: world => world.missions?.state.l5?.gloom,
  occlusion: (world, at) => {
    if (world.scenario !== 'L5') return undefined;
    const mission = world.missions,
      step = mission?.def.steps.find(item => item.id === 'metro' && mission.state.steps[item.id]?.status === 'active');
    const anchor = step && mission?.def.anchors[step.anchor],
      l5 = mission?.state.l5;
    // The cut clears the Metro kiosk only while the group is on its stairs: on the approach it reads as the entrance,
    // and once the shutter rolls the closing leaf stays drawn through the result.
    const keepWhole = l5 && (step || l5.shutterAt) && !(l5.metroAt && !l5.shutterAt) ? 'bld.metro-entrance' : null;
    const reveal = anchor && !l5?.shutterAt && Math.hypot(anchor.x - at.x, anchor.z - at.z) <= 35 ? anchor : undefined;
    return { keepWhole, reveal };
  },
  metroShutter: world => {
    if (world.scenario !== 'L5') return undefined;
    const shutterAt = world.missions?.state.l5?.shutterAt;
    return Math.min(1, Math.max(0, shutterAt ? (world.tick - shutterAt) / 120 : 0));
  },
  // Sam hides in the bus: its interior light blinks until she is found.
  lights: world => {
    const sam = world.missions?.state.l5?.survivors.find(r => r.key === 'sam');
    const bus = world.missions?.def.anchors['l5-ring-sam'];
    if (sam?.status !== 'hidden' || !bus || world.tick % 90 >= 45) return [];
    return [
      {
        type: 'point',
        color: 'light_led_white',
        intensity: 8,
        range: 5,
        flicker: 'none',
        shadow: 'none',
        position: [bus.x, 1.2, bus.z],
        direction: [0, -1, 0],
      },
    ];
  },
};
