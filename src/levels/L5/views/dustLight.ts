import { Color, MathUtils } from 'three/webgpu';
import { palette } from '../../../data/palette';
import { timeOfDay } from '../../../data/timeOfDay';
import type { Lighting } from '../../../render/Lighting';
import type { LevelViewHost } from '../../../render/levelView';
import type { View } from '../../../render/View';

const afternoon = timeOfDay['clear-afternoon'];
const smoke = timeOfDay['smoky-afternoon'];
const tint = new Color();
const cellarPolar = MathUtils.degToRad(32);
const courtyardPolar = MathUtils.degToRad(51);
const slant = MathUtils.degToRad(61);
const west = MathUtils.degToRad(-108);
const basementFill = 0.41;
const amberKey = 1.56;
const shadowFill = 0.61;

/** The lowering sun shines along the street through the gap between
 * the roofs. Keep the shadow camera on this key as the street darkens. */
export function lastSun(light: Lighting, inside: boolean) {
  light.direction.value.setFromSphericalCoords(1, slant + (1 - light.gloom) * 0.44, west);
  light.field.strength.value = inside ? basementFill : 0.31 + (1 - light.gloom) * 0.39;
}

// The same axes on the stair, in the alley and on the way to the station.
// See over the broken roof, then bring the horizon down among the shops.
export function searchCamera({ view, world }: LevelViewHost): NonNullable<View['composeFollow']> {
  return (camera, target, radius, zoom) => {
    const inside = world.systems.missions?.state.l5?.phase === 'cellar';
    const wide = 1 - MathUtils.smoothstep(zoom, 1, 1.5);
    const distance = inside ? 1.06 : 1.01 + 0.083 * wide;
    target.z -= inside ? 1.65 : 0.98;
    target.y += inside ? 0.81 : 0.64;
    camera.position.setFromSphericalCoords(radius * distance, inside ? cellarPolar : courtyardPolar, view.azimuth).add(target);
  };
}

/** A thin sun under high dust. Retain the story fade on the direct light
 * and keep the warm end of the palette for faces, fires and the exit. */
export function dustLight(light: Lighting, inside: boolean) {
  const { values, nodes } = light.look;
  const dull = 1 - light.gloom;
  light.intensity.value = inside ? 0.49 : amberKey * light.gloom;
  light.sun.intensity = light.intensity.value;
  light.color.value.set(afternoon.sun).lerp(tint.set(palette.windowGlow), 0.44 + 0.49 * dull);
  light.sun.color.copy(light.color.value);
  light.shadow.value.set(palette.denimBlue).lerp(tint.set(smoke.shadow), shadowFill - dull * 0.62);
  light.shadowHue.value
    .copy(light.shadow.value)
    .multiplyScalar(1 / Math.max(light.shadow.value.r, light.shadow.value.g, light.shadow.value.b));
  light.skyAmbient.value.set(afternoon.sky).lerp(tint.set(palette.denim), inside ? 0.57 : 0.28 + 0.53 * dull);
  light.groundAmbient.value.set(afternoon.fog).lerp(tint.set(palette.leather), inside ? 0.61 : 0.31);
  // Keep the first two rows of vehicles and the plaza floor clear.
  light.fogNear.value = afternoon.fogNear;
  light.fogFar.value = afternoon.fogFar;
  light.fogColorA.value.set(afternoon.sky).lerp(tint.set(smoke.sky), 0.42);
  light.fogColor.value.set(afternoon.fog).lerp(tint.set(smoke.fog), 0.34 + 0.4 * dull);
  light.rimColor.value.set(palette.bandage);
  light.heroRim.value = inside ? 0.29 : 0.52 + dull * 0.29;
  nodes.gradeHighlight.value.set(afternoon.sun);
  nodes.gradeShadow.value.set(afternoon.sky).lerp(tint.set(palette.denim), 0.62);
  nodes.gradeSaturation.value = values.gradeSaturation * 1.11;
  nodes.gradeContrast.value = 1.17;
  nodes.haze.value.set(afternoon.fog);
  nodes.hazeAmount.value = inside ? 0 : 0.026 + 0.034 * dull;
}
