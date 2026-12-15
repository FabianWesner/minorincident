import { Color, MathUtils } from 'three';
import { palette } from '../../../data/palette';
import { timeOfDay } from '../../../data/timeOfDay';
import type { Lighting } from '../../../render/Lighting';
import type { View } from '../../../render/View';

const { smoothstep, degToRad, lerp } = MathUtils;
const blueHour = timeOfDay['city-night'];
const cinders = timeOfDay['smoky-afternoon'];
const bounce = new Color();
const rampStart = 94;
const rampClear = 117;
const coachStop = -77;
const turn = 40;
const moonPolar = degToRad(58);
const moonBearing = degToRad(136);
const streetPolar = degToRad(44);
const descentPolar = degToRad(49);
const gatePolar = degToRad(51);

/** Look down the slope through the burning wrecks, then rise over the
 * yard fences. The crossing and coach retain the same movement axes. */
export function streetCamera(view: View): NonNullable<View['composeFollow']> {
  return (camera, target, radius, zoom) => {
    const slope = smoothstep(target.x, rampStart, rampClear);
    const coach = (1 - smoothstep(target.x, coachStop, coachStop + 18)) * smoothstep(target.z, turn - 8, turn);
    const atGate = smoothstep(target.x, 244, 261);
    const room = smoothstep(camera.aspect, 0.6, 1.35) * smoothstep(zoom, 0.5, 1);
    const angle = lerp(lerp(streetPolar, descentPolar, slope), gatePolar, atGate);
    const broadside = smoothstep(camera.aspect, 0.85, 1.5);
    const bend = smoothstep(target.z, 17, 29) * (1 - smoothstep(target.z, 37, 45));
    const distance = 1 + broadside * 0.085 + room * (0.102 * slope + 0.22 * coach + 0.097 * atGate);
    target.x -= broadside * (1 - bend) * (1 - atGate) * 0.41;
    target.z += broadside * bend * 2.45;
    target.x -= room * (0.59 * slope - 0.7 * atGate + 1.47 * coach);
    target.y += 0.49 + room * (0.47 * slope + 0.33 * coach);
    target.z -= room * (0.66 + 0.68 * atGate + 0.56 * coach);
    camera.position.setFromSphericalCoords(radius * distance, angle, view.azimuth).add(target);
  };
}

/** Cold sky on upward planes, reflected fire under the eaves. Keep
 * distant haze off the foreground when the coach pulls away. */
export function streetLight(light: Lighting, leaving: boolean) {
  const { nodes, values } = light.look;
  light.direction.value.setFromSphericalCoords(1, moonPolar, moonBearing);
  light.color.value.set(blueHour.sun).lerp(bounce.set(palette.bandage), 0.22);
  light.sun.color.copy(light.color.value);
  light.intensity.value = light.sun.intensity = 1.02;
  light.roadLift.value = 0.43;
  light.roadLiftColor.value.set(palette.denimStitch);
  light.heroFill.value = 1.95;
  light.fogColorA.value.set(blueHour.sky);
  light.fogColor.value.set(blueHour.fog).lerp(bounce.set(cinders.sun), 0.13);
  light.rimColor.value.set(palette.windowGlow);
  light.heroRim.value = 0.87;
  light.skyAmbient.value.set(values.skyAmbient).lerp(bounce.set(blueHour.sun), 0.62);
  light.groundAmbient.value.set(values.groundAmbient).lerp(bounce.set(palette.woodWarm), 0.3);
  nodes.gradeHighlight.value.set(values.gradeHighlight).lerp(bounce.set(palette.bandage), 0.39);
  nodes.gradeShadow.value.set(blueHour.shadow).lerp(bounce.set(palette.tealDark), 0.6);
  nodes.gradeContrast.value = 1.23;
  nodes.gradeSaturation.value = 1.08;
  nodes.haze.value.set(cinders.shadow).lerp(bounce.set(palette.windowGlow), 0.24);
  nodes.hazeAmount.value = leaving ? 0.024 : 0.036;
  light.backdropHaze.value = leaving ? 0.135 : 0;
  light.syncSceneFog();
}
