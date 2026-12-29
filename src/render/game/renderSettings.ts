/** Render-only accessibility, quality and diagnostic switches applied to the active scene. */
import type { TimeOfDay } from '../../data/timeOfDay';
import type { VfxSettings } from '../vfx/effects/shared';
export type RenderSettings = {
  cameraShake?: boolean;
  bloom?: boolean;
  cheapDof?: boolean;
  timeOfDay?: TimeOfDay;
  occludersVisible?: boolean;
  idPass?: boolean | 'skyline';
  windowMask?: boolean;
  foliageMask?: boolean | 'crowns';
  foliageReveal?: boolean;
  interiorCullOff?: boolean;
  seeThroughReference?: boolean;
  seeThroughOff?: boolean;
  foliageVisible?: boolean;
} & VfxSettings;
