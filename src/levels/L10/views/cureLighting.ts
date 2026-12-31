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
/** PO 2026-12-17 (L10 opened in golden afternoon right after L9's night crash): the crash site keeps L9's last light, the moonlit
 * crossing, and day breaks over the crash outskirts (R1) into the cure route's afternoon -> sunset -> dusk. Order: night (L9 end,
 * crash site) -> dawn (R1) -> afternoon -> sunset -> dusk (finale). */
const moon = timeOfDay['moonlit-crossing'];
const nightHoldX = startX + 13;
const dawnEndX = cure.regions[0].envelope[1][0];
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** 1 at the crash site (L9's light), 0 once day has broken at the end of R1; always 0 on the released ending. */
export function crashNight(x: number, released: boolean) {
  return released ? 0 : 1 - MathUtils.smoothstep(x, nightHoldX, dawnEndX);
}

/** Position, including a restored checkpoint, determines the whole grade.
 * The ending montage takes place off the road and stays at dusk. */
export function eveningProgress(x: number, released: boolean) {
  return released ? 1 : MathUtils.clamp((x - startX) / (endX - startX), 0, 1);
}

/** Set these before shadow fitting, lamp power upload and light-field selection. */
export function eveningSun(lighting: Lighting, progress: number, dark = 0) {
  const { lerp } = MathUtils;
  const lamps = MathUtils.smoothstep(progress, 0.21, 0.49);
  lighting.setStaticLampBrightness(lerp(lamps, 1, dark));
  lighting.field.strength.value = lerp(
    lerp(Math.max(0.36, afternoon.practical ?? 0), night.practical ?? 1, lamps),
    moon.practical ?? 1,
    dark,
  );
  const polar = lerp(afternoon.polar, sunsetPolar, progress);
  lighting.direction.value.setFromSphericalCoords(1, lerp(polar, moon.polar, dark), westBearing + wrap(moon.azimuth - westBearing) * dark);
}

/** Keep the playable distance clear and the cast outlined as skylight fades. */
export function eveningGrade(lighting: Lighting, progress: number, x: number, dark = 0) {
  const { smoothstep, lerp } = MathUtils;
  const dusk = smoothstep(progress, 0.32, 1);
  const sunset = Math.sin(progress * Math.PI);
  const dust = smoothstep(Math.min(x - ruins[0][0], ruins[1][0] - x), 0, dustBankM);
  const grade = lighting.look.nodes;
  lighting.rimColor.value.set(ink.windowGlow);
  lighting.heroRim.value = lerp(0.64, 0.82, progress);
  lighting.color.value
    .set(afternoon.sun)
    .lerp(tint.set(ink.orange), sunset * 0.66)
    .lerp(tint.set(ink.lavenderLight), dusk);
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
  if (dark > 0) crashSiteNight(lighting, dark);
  lighting.syncSceneFog();
}

/** The pictures of the wave: dusk before the dust has come (0), warm light on every face after it (1). */
export function healingGrade(lighting: Lighting, light: number) {
  const { lerp } = MathUtils;
  lighting.color.value.lerp(tint.set(ink.mustardLight), 0.25 + 0.6 * light);
  lighting.sun.color.copy(lighting.color.value);
  lighting.sun.intensity = lighting.intensity.value = lerp(1.25, 1.75, light);
  lighting.skyAmbient.value.lerp(tint.set(ink.windowGlow), 0.45 * light);
  lighting.groundAmbient.value.lerp(tint.set(ink.apronSage), 0.3 + 0.4 * light);
  lighting.hemisphere.intensity *= lerp(1.15, 1.5, light);
  lighting.fogColor.value.lerp(tint.set(ink.orange), 0.15 + 0.35 * light);
  lighting.fogColorA.value.lerp(tint.set(ink.mustardLight), 0.1 + 0.4 * light);
  lighting.look.nodes.haze.value.copy(lighting.fogColor.value);
  lighting.look.nodes.gradeHighlight.value.lerp(tint.set(ink.mustardLight), 0.55 * light);
  lighting.syncSceneFog();
}

/** Blend the afternoon grade back toward L9's moonlit crossing (the uniforms `Lighting.set` writes for that preset). */
function crashSiteNight(lighting: Lighting, k: number) {
  const { lerp } = MathUtils,
    look = moon.look!,
    grade = lighting.look.nodes;
  lighting.color.value.lerp(tint.set(moon.sun), k);
  lighting.sun.color.copy(lighting.color.value);
  lighting.sun.intensity = lighting.intensity.value = lerp(lighting.intensity.value, moon.intensity, k);
  const shade = lighting.shadow.value.lerp(tint.set(moon.shadow), k);
  lighting.shadowHue.value.copy(shade).multiplyScalar(1 / Math.max(shade.r, shade.g, shade.b, 1e-4));
  lighting.skyAmbient.value.lerp(tint.set(look.skyAmbient!), k);
  lighting.groundAmbient.value.lerp(tint.set(look.groundAmbient!), k);
  lighting.hemisphere.intensity = lerp(lighting.hemisphere.intensity, lighting.look.values.hemisphereIntensity, k);
  lighting.fogColor.value.lerp(tint.set(moon.fog), k);
  lighting.fogColorA.value.lerp(tint.set(moon.sky), k);
  if (!lighting.panorama) {
    lighting.fogNear.value = lerp(lighting.fogNear.value, moon.fogNear, k);
    lighting.fogFar.value = lerp(lighting.fogFar.value, moon.fogFar, k);
  }
  lighting.nightThreat.value = lerp(lighting.nightThreat.value, 1, k);
  lighting.rim.value = lerp(lighting.rim.value, moon.rim ?? 0, k);
  lighting.roadLift.value = lerp(lighting.roadLift.value, moon.roadLift ?? 0, k);
  grade.dust.value.lerp(tint.set(look.dust!), k);
  grade.haze.value.lerp(tint.set(look.haze!), k);
  grade.hazeAmount.value = lerp(grade.hazeAmount.value, look.hazeAmount ?? 0, k);
  grade.gradeShadow.value.lerp(tint.set(look.gradeShadow!), k);
  grade.gradeHighlight.value.lerp(tint.set(look.gradeHighlight!), k);
  grade.gradeAmount.value = lerp(grade.gradeAmount.value, look.gradeAmount!, k);
  grade.gradeContrast.value = lerp(grade.gradeContrast.value, look.gradeContrast!, k);
  grade.gradeSaturation.value = lerp(grade.gradeSaturation.value, look.gradeSaturation!, k);
}
