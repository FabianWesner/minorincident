/**
 * Observer slots for QA tooling on the render and HUD views. `src/debug/viewProbes.ts` fills them in QA builds;
 * production leaves them off, so views only test a flag or call an optional observer and never read URL parameters
 * or the QA build flag themselves.
 */
export const viewProbes: {
  /** HealthBars records every drawn bar for `snapshot().bars`. */
  healthBars: boolean;
  /** RoutineProps records hand contacts of held props for probes. */
  routineHands: boolean;
  /** Called after a minimap pin is placed, with the world position it marks. */
  mapPin: ((pin: HTMLElement, x: number, z: number) => void) | null;
  /** CPU slowdown the crowd bake worker simulates (?workerCpu; page CPU throttling does not reach workers). */
  workerCpuRate: number;
} = { healthBars: false, routineHands: false, mapPin: null, workerCpuRate: 1 };
