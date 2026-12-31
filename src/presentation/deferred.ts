import type { EntitySnapshot } from '../sim/world/types';

/**
 * Somebody with a part in a scene whom the simulation takes out of the solids for a moment, because a dog, a door leaf or the
 * courier is in his way (`SolidRegistry.admit`). It marks him hidden, but he walks on: whoever was in the picture stays in it.
 */
export const deferred = (e: EntitySnapshot): boolean =>
  !!e.hidden && !!e.civilian?.story && !!e.pendingAdmission && !e.pendingAdmission.hidden;
