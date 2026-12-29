/**
 * QA scenario cameras and lab scenes: the photo spots of the QA fixtures (HUD, NPC, horde, interaction, vehicle, blast,
 * combat and VFX labs) and which fixture scenarios build a lookdev scene. GameView asks these through ViewQa
 * (src/presentation/ViewQa.ts), so the shared view carries no fixture scenario names.
 */
import { combatPhotoSpots } from './scenarios/combat-arena';
import { vfxLitSpots, vfxPhotoSpots } from '../data/vfxPhotoSpots';
import type { TimeOfDay } from '../data/timeOfDay';
import type { SimWorld } from '../sim/root/SimWorld';
import type { CameraPose } from '../render/View';

/** What the scene offers besides the world (the views a fixture spot needs). */
export interface QaSpotScene {
  readonly world: SimWorld;
  readonly crowd: boolean;
  readonly npcs: boolean;
}

/** A fixture's photo spot: the camera pose and, for lit VFX spots, the lighting preset. */
export interface QaSpot {
  readonly pose: CameraPose;
  readonly lit?: TimeOfDay;
}

/** The lab scene a fixture scenario builds: 'full' = the lookdev scene replaces the world, 'overlay' = the lookdev props
 * (no characters) join the survivor lab, 'composite' = the fixture draws through the production composite; null = none. */
export function labScene(scenario: string | null): 'full' | 'overlay' | 'composite' | null {
  return scenario === 'lookdev' ? 'full' : scenario === 'horde-readability' ? 'overlay' : scenario === 'drive-course' ? 'composite' : null;
}

/** The stress fixture measures the fixed worst view even when crowd physics pushes the survivor. */
export function holdsReviewCamera(scenario: string | null): boolean {
  return scenario === 'perf-l1-foliage-200';
}

/** The photo spot of a QA fixture, or undefined (an unknown VFX spot throws). */
export function qaSpot(name: string, { world, crowd, npcs }: QaSpotScene): QaSpot | undefined {
  const scenario = world.scenario;
  if (name === 'hud-golden') {
    const player = world.entities.get(1)!.transform;
    return { pose: { position: [player.x + 15, 18, player.z + 15], target: [player.x, 0.4, player.z] } };
  }
  if (npcs && (name === 'turning-probe' || name === 'corgi'))
    return { pose: { position: name === 'corgi' ? [5, 3, 6] : [8, 5, 8], target: name === 'corgi' ? [0, 0.4, 2] : [5, 0.6, 0] } };
  if (name === 'perf-horde' && crowd) return { pose: { position: [24, 28, 18], target: [0, 0.5, -5] } };
  if (name === 'horde-readability' && crowd) return { pose: { position: [15, 15, 19], target: [0, 0.5, -1] } };
  if (name === 'interact-ui' && world.systems.interactables) {
    const p = world.entities.get(1)!.transform;
    return { pose: { position: [p.x + 15, 18, p.z + 15], target: [p.x, 0.4, p.z] } };
  }
  if (world.systems.vehicles && name === 'vehicle') return { pose: { position: [-9, 6, 21], target: [0, 0.8, 12] } };
  // E27 labs: the game camera geometry (radius 19, default player zoom) centred on the blast origin.
  if ((scenario?.startsWith('blast') || scenario === 'smoke-lab') && (name === 'blast' || name === 'blast-wide' || name === 'blast-car')) {
    const k = name === 'blast-wide' ? 1.45 : 1,
      [x, z] = name === 'blast-car' ? [7, -3] : [0, 0];
    return { pose: { position: [x + 10.9 * k, 11.2 * k, z + 10.9 * k], target: [x, 0, z] } };
  }
  if (world.systems.combat && name === 'aim') return { pose: combatPhotoSpots.aim };
  if (scenario?.startsWith('vfx') || scenario === 'blood-probe' || scenario === 'gore-probe') {
    const lit = vfxLitSpots.find(spot => spot === name);
    if (!lit && !vfxPhotoSpots.includes(name)) throw new Error(`Unknown VFX photo spot: ${name}`);
    return { pose: { position: [15, 18, 15], target: [0, 0, 0] }, lit };
  }
  return undefined;
}
