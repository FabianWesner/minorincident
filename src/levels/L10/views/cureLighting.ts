import { Color, MathUtils } from 'three/webgpu';
import type { Lighting } from '../../../render/Lighting';
import { palette as ink } from '../../../data/palette';
import { timeOfDay } from '../../../data/timeOfDay';
import { cure } from '../district';

const tint = new Color();
const approach = cure.regions[4].envelope;
const ruins = cure.regions[5].envelope;
const releaseTicks = 8 * 60;
const dustBankM = 120;
const moonPolar = MathUtils.degToRad(64);
const sunrisePolar = MathUtils.degToRad(69);
const eastBearing = MathUtils.degToRad(118);

/** The moon still casts the shadows. Skylight turns mauve on the approach and
 * the first direct sunlight arrives with the release, even on a seek. */
export function sunrise(lighting: Lighting, x: number, elapsed?: number) {
  const { smoothstep, lerp } = MathUtils;
  const dawn = elapsed === undefined ? 0 : smoothstep(elapsed, 0, releaseTicks);
  const approachLight = elapsed === undefined ? smoothstep(x, approach[0][0], ruins[1][0]) : 1;
  const dust = (1 - dawn) * smoothstep(Math.min(x - ruins[0][0], ruins[1][0] - x), 0, dustBankM);
  // A cool blue hour with peach highlights well before the direct sun breaks.
  const light = lerp(0.4, 0.59, approachLight) + 0.41 * dawn;
  const moon = timeOfDay['night-run'],
    day = timeOfDay.golden;
  const grade = lighting.look.nodes;
  lighting.direction.value.setFromSphericalCoords(1, lerp(moonPolar, sunrisePolar, dawn), eastBearing);
  lighting.rimColor.value.set(ink.windowGlow);
  lighting.heroRim.value = lerp(0.61, 0.43, dawn);
  lighting.color.value
    .set(moon.sun)
    .lerp(tint.set(day.sun), light)
    .lerp(tint.set(ink.windowGlow), dust * 0.3);
  lighting.sun.color.copy(lighting.color.value);
  lighting.sun.intensity = lighting.intensity.value = lerp(1.53, 1.67, light);
  const shade = lighting.shadow.value.set(ink.denimLight).lerp(tint.set(ink.lavender), light);
  lighting.shadowHue.value.copy(shade).multiplyScalar(1 / Math.max(shade.r, shade.g, shade.b));
  lighting.skyAmbient.value.set(moon.sun).lerp(tint.set(ink.picketWhite), light);
  lighting.groundAmbient.value.set(ink.woodWarm).lerp(tint.set(ink.brass), light);
  lighting.hemisphere.intensity = lighting.look.values.hemisphereIntensity * lerp(1.05, 1.18, light);
  lighting.fogColor.value.set(ink.denimLight).lerp(tint.set(ink.bandage), light);
  lighting.fogColorA.value.set(ink.capNavy).lerp(tint.set(day.sky), light);
  // Lighting.fit has already widened both planes for the aerial lens.
  if (!lighting.panorama) {
    lighting.fogNear.value = lerp(moon.fogNear, day.fogNear, light);
    lighting.fogFar.value = lerp(moon.fogFar, day.fogFar, light);
  }
  lighting.field.strength.value = (moon.practical ?? 1) * (1 - dawn);
  lighting.nightThreat.value = 1 - dawn;
  lighting.rim.value = (moon.rim ?? 0) * (1 - dawn);
  lighting.roadLift.value = (moon.roadLift ?? 0) * (1 - dawn);
  grade.dust.value.set(moon.sun).lerp(tint.set(ink.windowGlow), Math.max(light, dust));
  grade.haze.value.set(ink.lavenderShadow).lerp(tint.set(ink.bandage), Math.max(light, dust));
  grade.hazeAmount.value = 0.055 + dust * 0.11;
  grade.gradeShadow.value.set(ink.lavenderShadow).lerp(tint.set(ink.denim), light);
  grade.gradeHighlight.value.set(ink.bandage).lerp(tint.set(ink.mustardLight), light);
  grade.gradeAmount.value = lerp(0.26, 0.2, light);
  grade.gradeContrast.value = lerp(1.11, 1.13, light);
  grade.gradeSaturation.value = lerp(1.12, 1.06, light);
  lighting.syncSceneFog();
}
