import { Color, MathUtils } from 'three';
import type { Lighting } from '../../../render/Lighting';
import { timeOfDay } from '../../../data/timeOfDay';
import { lightPalette } from '../../../data/lights';
import { palette } from '../../../data/palette';

const sunPolar = MathUtils.degToRad(62);
const sunBearing = MathUtils.degToRad(137);
const tint = new Color();
const easternCut = { warehouses: 114, raisedRoad: 155, assembly: 207 };
const smoky = timeOfDay['smoky-afternoon'],
  clear = timeOfDay['clear-afternoon'];

/** Haze lifts on the viaduct. Amber bounced light on the street gives
 * way to cool fill from open sky at the outdoor assembly point. */
export function afternoon(lighting: Lighting, x: number, lensM: number) {
  const { warehouses, raisedRoad, assembly } = easternCut;
  const opening = MathUtils.smoothstep(x, warehouses, raisedRoad);
  const reach = MathUtils.smoothstep(x, raisedRoad, assembly);
  const sky = 0.64 * opening + 0.36 * reach;
  const { values, nodes } = lighting.look;
  // The desk reveal and the overhead shot move beyond the follow radius.
  // Leave the smoke behind the people, including the back row of officers.
  lighting.hazeNear.value = Math.max(lighting.hazeNear.value, lensM * values.hazeStart);
  lighting.hazeFar.value = Math.max(lighting.hazeFar.value, lensM * values.hazeEnd);
  lighting.direction.value.setFromSphericalCoords(1, sunPolar, sunBearing);
  lighting.color.value.set(lightPalette.light_sun_golden).lerp(tint.set(clear.sun), 0.25 + sky * 0.67);
  lighting.sun.intensity = lighting.intensity.value = 1.45 - sky * 0.1;
  lighting.sun.color.copy(lighting.color.value);
  lighting.hemisphere.intensity = values.hemisphereIntensity * 0.68;
  // Ash blends radial fog into the road below the viaduct. Keep it in shadow.
  lighting.fogColorA.value.set(smoky.sky).lerp(tint.set(palette.capNavy), sky);
  lighting.fogColor.value.set(smoky.fog).lerp(tint.set(palette.denim), sky);
  lighting.skyAmbient.value.set(values.skyAmbient).lerp(tint.set(lightPalette.light_moon), 0.88);
  lighting.groundAmbient.value.set(palette.capNavy).lerp(tint.set(palette.denim), sky * 0.48);
  lighting.rimColor.value.set('#ffbf75').lerp(tint.set('#ffe4b2'), sky);
  lighting.heroRim.value = 0.71 - 0.06 * sky;
  nodes.hazeAmount.value = values.hazeAmount * (0.2 - 0.13 * sky);
  nodes.haze.value.set(values.haze).lerp(tint.set('#a9a9c7'), sky * 0.63);
  nodes.gradeHighlight.value.set(values.gradeHighlight).lerp(tint.set('#ffdcb3'), 0.45 + sky * 0.46);
  nodes.gradeShadow.value.set(values.gradeShadow).lerp(tint.set(lightPalette.light_siren_blue), 0.57);
  nodes.gradeSaturation.value = 1.11;
  nodes.gradeContrast.value = 1.23;
  lighting.syncSceneFog();
}
