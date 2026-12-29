import { Color, MathUtils } from 'three';
import { palette } from '../../../data/palette';
import { timeOfDay } from '../../../data/timeOfDay';
import type { Lighting } from '../../../render/Lighting';

const { degToRad } = MathUtils;
const blueHour = timeOfDay['city-night'];
const cinders = timeOfDay['smoky-afternoon'];
const bounce = new Color();
const moonPolar = degToRad(58);
const moonBearing = degToRad(103);
/** Cold sky on upward planes, reflected fire under the eaves. Keep
 * distant haze off the foreground when the coach pulls away. */
export function streetLight(light: Lighting, leaving: boolean) {
  const { nodes, values } = light.look;
  light.direction.value.setFromSphericalCoords(1, moonPolar, moonBearing);
  light.color.value.set(blueHour.sun).lerp(bounce.set(palette.denimLight), 0.34);
  light.sun.color.copy(light.color.value);
  light.intensity.value = light.sun.intensity = 0.88;
  light.roadLift.value = 0.33;
  light.roadLiftColor.value.set(palette.denimBlue);
  light.heroFill.value = 1.65;
  light.fogColorA.value.set(blueHour.sky);
  light.fogColor.value.set(blueHour.fog).lerp(bounce.set(cinders.sun), 0.13);
  light.rimColor.value.set(palette.windowGlow);
  light.heroRim.value = 1.03;
  light.skyAmbient.value.set(values.skyAmbient).lerp(bounce.set(blueHour.sun), 0.62);
  light.groundAmbient.value.set(values.groundAmbient).lerp(bounce.set(palette.woodWarm), 0.3);
  nodes.gradeHighlight.value.set(values.gradeHighlight).lerp(bounce.set(palette.bandage), 0.39);
  nodes.gradeShadow.value.set(blueHour.shadow).lerp(bounce.set(palette.denim), 0.27);
  nodes.gradeContrast.value = 1.19;
  nodes.gradeSaturation.value = 1.14;
  nodes.haze.value.set(cinders.shadow).lerp(bounce.set(palette.windowGlow), 0.24);
  nodes.hazeAmount.value = leaving ? 0.016 : 0.012;
  light.backdropHaze.value = leaving ? 0.135 : 0;
  light.syncSceneFog();
}
