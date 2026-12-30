import { Sculpt } from '../props/Sculpt';

/** Relief over the carrier's flat alloy swatch. Measurements in wheel-local
 * metres from the .615 m tyre and .412 m tread in heavy_transport.fleet. */
export function carrierRim() {
  const rim = new Sculpt(32);
  // Raised tyre bead, rolled lip and the shaded well behind the five spokes.
  rim.profile('#34343b', [0, 0, 0], [
    [0.202, 0.502, 0.502], [0.232, 0.462, 0.462], [0.237, 0.414, 0.414], [0.222, 0.395, 0.395],
  ], 32, undefined, false);
  rim.profile('#837e69', [0, 0, 0], [
    [0.213, 0.4, 0.4], [0.268, 0.39, 0.39], [0.278, 0.365, 0.365], [0.254, 0.336, 0.336],
  ], 32, undefined, false);
  rim.profile('#504f48', [0, 0, 0], [
    [0.254, 0.337, 0.337], [0.249, 0.27, 0.27], [0.249, 0.143, 0.143], [0.283, 0.13, 0.13],
  ], 32, undefined, false);
  rim.profile('#676450', [0, 0, 0], [[0.291, 0.068, 0.068], [0.328, 0.058, 0.058], [0.337, 0.047, 0.047]], 12);
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12;
    rim.box('#292930', [0.557 * Math.cos(a), 0.181, 0.557 * Math.sin(a)], [0.075, 0.048, 0.091], 0, -a);
  }
  return rim.geometry();
}
