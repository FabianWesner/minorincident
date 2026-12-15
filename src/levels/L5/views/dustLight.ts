import { Color, MathUtils } from 'three/webgpu';
import { palette } from '../../../data/palette';
import { timeOfDay } from '../../../data/timeOfDay';
import type { Lighting } from '../../../render/Lighting';

const afternoon = timeOfDay['clear-afternoon'];
const smoke = timeOfDay['smoky-afternoon'];
const tint = new Color();
const slant = MathUtils.degToRad(67);
const west = MathUtils.degToRad(-68);
const basementFill = 0.41;
const amberKey = 1.56;
const shadowFill = 0.36;

/** The lowering sun shines along the street through the gap between
 * the roofs. Keep the shadow camera on this key as the street darkens. */
export function lastSun(light: Lighting, inside: boolean) {
  light.direction.value.setFromSphericalCoords(1, slant + (1 - light.gloom) * 0.44, west);
  light.field.strength.value = inside ? basementFill : 0.31 + (1 - light.gloom) * 0.39;
}

/** A thin sun under high dust. Retain the story fade on the direct light
 * and keep the warm end of the palette for faces, fires and the exit. */
export function dustLight(light: Lighting, inside: boolean) {
  const { values, nodes } = light.look;
  const dull = 1 - light.gloom;
  light.intensity.value = inside ? 0.49 : amberKey * light.gloom;
  light.sun.intensity = light.intensity.value;
  light.color.value.set(afternoon.sun).lerp(tint.set(palette.windowGlow), 0.59 + 0.24 * dull);
  light.sun.color.copy(light.color.value);
  light.shadow.value.set(palette.lavenderShadow).lerp(tint.set(smoke.shadow), shadowFill - dull * 0.62);
  light.shadowHue.value
    .copy(light.shadow.value)
    .multiplyScalar(1 / Math.max(light.shadow.value.r, light.shadow.value.g, light.shadow.value.b));
  light.skyAmbient.value.set(afternoon.sky).lerp(tint.set(palette.denim), inside ? 0.57 : 0.39 + 0.48 * dull);
  light.groundAmbient.value.set(afternoon.fog).lerp(tint.set(palette.woodWarm), inside ? 0.61 : 0.56);
  // Keep the first two rows of vehicles and the plaza floor clear.
  light.fogNear.value = afternoon.fogNear;
  light.fogFar.value = afternoon.fogFar;
  light.fogColorA.value.set(afternoon.sky).lerp(tint.set(smoke.sky), 0.42);
  light.fogColor.value.set(afternoon.fog).lerp(tint.set(smoke.fog), 0.34 + 0.4 * dull);
  light.rimColor.value.set(palette.bandage);
  light.heroRim.value = inside ? 0.29 : 0.52 + dull * 0.29;
  light.roadLift.value = inside ? 0 : 0.26;
  light.roadLiftColor.value.set(palette.lavenderShadow);
  nodes.gradeHighlight.value.set(palette.windowGlow);
  nodes.gradeShadow.value.set(afternoon.sky).lerp(tint.set(palette.denim), 0.62);
  nodes.gradeSaturation.value = values.gradeSaturation * 1.21;
  nodes.gradeContrast.value = 1.17;
  nodes.haze.value.set(afternoon.fog);
  nodes.hazeAmount.value = inside ? 0 : 0.017 + 0.018 * dull;
}
