import { engineMix } from './vehicleEngine';

/** Smoothed drivetrain parameters consumed by the emergency vehicle's two diesel note loops. */
export interface EmergencyEngineState {
  rate: number;
  idle: number;
  drive: number;
  load: number;
  gear: number;
  dip: number;
}

const clampStep = (delta: number, max: number): number => Math.max(-max, Math.min(max, delta));

/** Initial rig state at rest (idle, gear 0). */
export function emergencyEngineStart(speed = 0): EmergencyEngineState {
  const mix = engineMix(speed, 0, 0);
  return { rate: mix.rate, idle: mix.idle, drive: mix.drive, load: 0, gear: mix.gear, dip: 0 };
}

/**
 * Advance the smoothed engine rig. Pitch follows geared RPM, level follows throttle and the upshift dip, and every
 * parameter is slew-limited per second (maxDelta = bound * dt) so neither a gear change nor a throttle step can click
 * or zipper the loop.
 */
export function stepEmergencyEngine(state: EmergencyEngineState, speed: number, throttle: number, dt: number): void {
  const targetLoad = Math.max(0, Math.min(1, throttle));
  state.load += (targetLoad - state.load) * (1 - Math.exp(-dt / 0.16));
  const raw = engineMix(speed, state.load, 0);
  if (raw.gear > state.gear) state.dip = 1;
  else state.dip = Math.max(0, state.dip - dt / 0.22);
  state.gear = raw.gear;
  const target = engineMix(speed, state.load, state.dip);
  state.rate += clampStep(target.rate - state.rate, 2.2 * dt);
  state.idle += clampStep(target.idle - state.idle, 1.2 * dt);
  state.drive += clampStep(target.drive - state.drive, 1.4 * dt);
}

/** Per-second slew bounds for the parameter-curve continuity contract. */
export const emergencyEngineSlew = { rate: 2.2, idle: 1.2, drive: 1.4 } as const;
