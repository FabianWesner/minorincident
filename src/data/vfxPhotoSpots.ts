/**
 * Photo spots of the VFX probe scenarios (GameView.photoSpot). The lit spots also switch the lighting to the
 * time-of-day preset of the same name, so blood and gore read under that level's light.
 */
import type { TimeOfDay } from './timeOfDay';

export const vfxPhotoSpots: readonly string[] = [
  'blood-probe',
  'gore-probe',
  'vfx-stress',
  'vfx-showcase',
  'lunge',
  'charge',
  'splash',
  'bloated',
];
export const vfxLitSpots: readonly TimeOfDay[] = ['clear-afternoon', 'city-night'];
