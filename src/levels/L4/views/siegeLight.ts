import { Color, MathUtils } from 'three';
import { palette } from '../../../data/palette';
import { timeOfDay } from '../../../data/timeOfDay';
import type { Lighting } from '../../../render/Lighting';

const { smoothstep, lerp } = MathUtils;
const daylight = timeOfDay['clear-afternoon'];
const smoke = timeOfDay['smoky-afternoon'];
const cellarStrength = 0.22;
const tint = new Color();
const alarmTicks = 288;
const evacuationTicks = 218;

interface SiegePhase {
  ash: number;
  fire: number;
}

// Sun down the avenue, clear of the western roofline. Set before the
// shadow camera and practical field update so both see the same sky.
const sunPolar = 0.95;
const sunAzimuth = 1.13;
const afternoonPower = 1.36;
const smokePower = 0.66;
const retreatPower = 0.48;

export function siegeRig(light: Lighting, phase: SiegePhase, tick: number, alarm?: number, retreat?: number, indoors = false) {
  phase.ash = alarm ? smoothstep(tick - alarm, 0, alarmTicks) : 0;
  phase.fire = retreat ? smoothstep(tick - retreat, 0, evacuationTicks) : 0;
  const { ash, fire } = phase;
  light.direction.value.setFromSphericalCoords(1, sunPolar, sunAzimuth);
  light.color.value.set(daylight.sun).lerp(tint.set(palette.windowGlow), 0.42).lerp(tint.set(daylight.sky), ash);
  light.intensity.value = lerp(lerp(afternoonPower, smokePower, ash), retreatPower, fire) * light.gloom;
  light.sun.color.copy(light.color.value);
  light.sun.intensity = light.intensity.value;
  const shade = light.shadow.value.set(palette.denimBlue).lerp(tint.set(palette.denimLight), 0.48 - ash * 0.34);
  light.shadowHue.value.copy(shade).multiplyScalar(1 / shade.b);
  light.field.strength.value = indoors ? cellarStrength : 0.22 + 0.08 * ash + 0.13 * fire;
}

export function siegeLight(light: Lighting, lensM: number, { ash, fire }: SiegePhase) {
  const { values, nodes } = light.look;
  // Keep the edge of the smoke behind the registration counter.
  light.hazeNear.value = Math.max(light.hazeNear.value, lensM * values.hazeStart);
  light.hazeFar.value = Math.max(light.hazeFar.value, lensM * values.hazeEnd);
  light.fogColorA.value.set(daylight.sky).lerp(tint.set(smoke.sky), ash * 0.68);
  light.fogColor.value.set(daylight.fog).lerp(tint.set(smoke.fog), ash);
  light.skyAmbient.value.set(values.skyAmbient).lerp(tint.set(palette.denim), 0.06 + 0.47 * ash);
  light.groundAmbient.value.set(values.groundAmbient).lerp(tint.set(palette.woodWarm), 0.35 + 0.4 * ash);
  light.rimColor.value.set(palette.bandage).lerp(tint.set(palette.windowGlow), 0.31 + 0.69 * ash);
  light.heroRim.value = 0.19 + ash * 0.16;
  nodes.hazeAmount.value = values.hazeAmount * lerp(0.26, 0.45, ash);
  nodes.haze.value.set(values.haze).lerp(tint.set(palette.khakiLight), ash * 0.57);
  nodes.gradeHighlight.value.set(values.gradeHighlight).lerp(tint.set(palette.windowGlow), 0.16 + 0.08 * ash + 0.05 * fire);
  nodes.gradeShadow.value.set(values.gradeShadow).lerp(tint.set(palette.denim), 0.315 + ash * 0.197);
  nodes.gradeSaturation.value = values.gradeSaturation + 0.025 + 0.04 * ash;
}
