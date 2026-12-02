/** Owns the level's vehicle preparation, contact classifications, recovery evidence and coverage rules. */
import type { VehicleCaptureFactory } from '../vehicleCapture';
export const create: VehicleCaptureFactory = ordinary => {
  return {
    ...ordinary,
    level: 'L7',
    async prepare(_api, w) {
      return (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services | undefined)?.departure?.state.busId;
    },
  };
};
export const vehicleCapture = { create, requiredContexts: [], requiredCorrections: [] };
