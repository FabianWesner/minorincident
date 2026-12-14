import { MathUtils } from 'three';
import type { View } from '../../../render/View';
import { l3ArmyOffset } from '../data';

const entranceX = -152;
const deskX = -141;
export const alleyCentres = [-90, -15, 85];
const boardingX = 149 + l3ArmyOffset;
const nearAlleyM = 3;
const featherM = 8;
const endOfYardX = -126;
const shopRowPitch = MathUtils.degToRad(21);
const boulevardZ = -25;
const riseOverWalls = MathUtils.degToRad(18);
const facadeTilt = MathUtils.degToRad(1.5);
const gantryPitch = MathUtils.degToRad(19);
const rampBoards = [155.5, 191.5];
const defencePullReduction = 0.36;
const platformTilt = MathUtils.degToRad(4);
const fade = (d: number, inner: number) => 1 - MathUtils.smoothstep(d, inner, inner + featherM);

/** Show the police sign above the bridge and look between the buildings
 * at cross streets. Preserve screen north and the authored defence pulls. */
export function responseFraming(view: View): NonNullable<View['composeFollow']> {
  return (camera, target, radius, zoom) => {
    const { x, z } = target;
    const opening = fade(Math.hypot(x - entranceX, z), 3);
    const desk = fade(Math.hypot(x - deskX, z + 8), 3);
    const yard = fade(x - endOfYardX, 0);
    const alley = Math.max(...alleyCentres.map(j => fade(Math.abs(x - j), nearAlleyM))) * MathUtils.smoothstep(Math.abs(z), 3, 10);
    const boarding = fade(Math.abs(x - boardingX), 7);
    const boulevard = fade(Math.abs(z - boulevardZ), 3) * MathUtils.smoothstep(x, -118, -92) * fade(x - 118, 0);
    const landscape = MathUtils.smoothstep(camera.aspect, 0.62, 1.26);
    const close = 1 - MathUtils.smoothstep(zoom, 1, 1.6);
    const width = (0.27 * opening + 0.36 * desk + 0.36 * boarding) * (0.36 + 0.64 * close);
    // Look down the ramp past the overhead signs. Ease off the wide
    // defence lens on landscape screens once the squad reaches the gate.
    const overhead = Math.max(...rampBoards.map(at => fade(Math.abs(x - at), 5)));
    const finale = MathUtils.smoothstep(view.encounterScale, 2, 3.3) * landscape;
    const rise =
      view.polar +
      facadeTilt * opening -
      Math.max(riseOverWalls * alley, shopRowPitch * boulevard, gantryPitch * overhead) -
      platformTilt * boarding;
    target.x += (1.42 * opening + 0.62 * desk) * landscape;
    target.z -= (2.43 * opening + 0.74 * desk + 1.75 * boarding + 1.79 * boulevard) * landscape;
    target.y += 0.25 + 0.61 * yard + 0.61 * opening + 0.43 * boarding;
    camera.position.setFromSphericalCoords(radius * (1 + width - defencePullReduction * finale), rise, view.azimuth).add(target);
  };
}
