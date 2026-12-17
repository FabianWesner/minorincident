import { Color, MathUtils } from 'three/webgpu';
import type { Lighting } from '../../../render/Lighting';
import { palette as ink } from '../../../data/palette';
import { timeOfDay } from '../../../data/timeOfDay';
import { cure } from '../district';

const tint = new Color();
const ruins = cure.regions[5].envelope;
const dustBankM = 120;
const afternoon = timeOfDay.golden;
const night = timeOfDay['night-run'];
const startX = cure.start[0];
const endX = cure.regions[6].route.at(-1)![0];
const sunsetPolar = MathUtils.degToRad(76);
const westBearing = MathUtils.degToRad(-137);

/** Position, including a restored checkpoint, determines the whole grade.
 * The ending montage takes place off the road and stays at dusk. */
export function eveningProgress(x: number, released: boolean) {
  return released ? 1 : MathUtils.clamp((x - startX) / (endX - startX), 0, 1);
}

/** Set these before shadow fitting, lamp power upload and light-field selection. */
export function eveningSun(lighting: Lighting, progress: number) {
  const lamps = MathUtils.smoothstep(progress, 0.21, 0.49);
  lighting.setStaticLampBrightness(lamps);
  lighting.field.strength.value = MathUtils.lerp(Math.max(0.36, afternoon.practical ?? 0), night.practical ?? 1, lamps);
  lighting.direction.value.setFromSphericalCoords(1, MathUtils.lerp(afternoon.polar, sunsetPolar, progress), westBearing);
}

/** Keep the playable distance clear and the cast outlined as skylight fades. */
export function eveningGrade(lighting: Lighting, progress: number, x: number) {
  const { smoothstep, lerp } = MathUtils;
  const dusk = smoothstep(progress, 0.32, 1);
  const sunset = Math.sin(progress * Math.PI);
  const dust = smoothstep(Math.min(x - ruins[0][0], ruins[1][0] - x), 0, dustBankM);
  const grade = lighting.look.nodes;
  lighting.rimColor.value.set(ink.windowGlow);
  lighting.heroRim.value = lerp(0.64, 0.82, progress);
  lighting.color.value.set(afternoon.sun).lerp(tint.set(ink.orange), sunset * 0.66).lerp(tint.set(ink.lavenderLight), dusk);
  lighting.sun.color.copy(lighting.color.value);
  lighting.sun.intensity = lighting.intensity.value = lerp(1.72, 1.06, progress);
  const shade = lighting.shadow.value.set(afternoon.shadow).lerp(tint.set(ink.denimLight), progress);
  lighting.shadowHue.value.copy(shade).multiplyScalar(1 / Math.max(shade.r, shade.g, shade.b));
  lighting.skyAmbient.value.set(ink.lavenderLight).lerp(tint.set(ink.denimLight), progress);
  lighting.groundAmbient.value.set(ink.apronSage).lerp(tint.set(ink.trouserViolet), progress);
  lighting.hemisphere.intensity = lighting.look.values.hemisphereIntensity * lerp(1.32, 1.12, progress);
  lighting.fogColor.value.set(afternoon.fog).lerp(tint.set(ink.infectedSkin), sunset).lerp(tint.set(ink.denimLight), dusk);
  lighting.fogColorA.value.set(afternoon.sky).lerp(tint.set(ink.skinShadow), sunset).lerp(tint.set(ink.sockBlue), dusk);
  if (!lighting.panorama) {
    lighting.fogNear.value = afternoon.fogNear;
    lighting.fogFar.value = afternoon.fogFar;
  }
  lighting.nightThreat.value = progress;
  lighting.rim.value = (night.rim ?? 0) * progress;
  lighting.roadLift.value = (night.roadLift ?? 0) * dusk;
  grade.dust.value.set(ink.windowGlow).lerp(tint.set(ink.lavender), dusk);
  grade.haze.value.copy(lighting.fogColor.value);
  grade.hazeAmount.value = 0.055 + dust * 0.09;
  grade.gradeShadow.value.set(ink.lavenderShadow).lerp(tint.set(ink.denim), progress);
  grade.gradeHighlight.value.set(ink.mustardLight).lerp(tint.set(ink.bandage), dusk);
  grade.gradeAmount.value = lerp(0.38, 0.44, progress);
  grade.gradeContrast.value = 1.11;
  grade.gradeSaturation.value = 1.16;
  lighting.syncSceneFog();
}
