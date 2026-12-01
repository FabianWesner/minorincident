/**
 * Level 10 lighting: the road dust of the dispersal road (a golden blend into the night key) and the dawn after the cure is
 * released (uniform/light changes only, retaining the warmed shader and shadow graphs). Written by the L10 set-piece view
 * as the frame's final lighting write.
 */
import { Color } from 'three/webgpu';
import type { Lighting } from '../../../render/Lighting';
import { timeOfDay } from '../../../data/timeOfDay';

const tint = new Color();

/** Blend the existing golden preset into the road fog without changing its night key. */
export function cureRoadDust(lighting: Lighting, amount: number): void {
  const t = Math.max(0, Math.min(1, amount)),
    night = timeOfDay['night-run'],
    dust = timeOfDay.golden,
    warm = timeOfDay['smoky-afternoon'];
  const nightLook = night.look!,
    warmLook = warm.look!;
  lighting.look.nodes.dust.value.set(nightLook.dust!).lerp(tint.set(timeOfDay.sunset.look!.dust!), t);
  lighting.color.value.set(night.sun).lerp(tint.set(dust.sun), t * 0.55);
  lighting.sun.color.copy(lighting.color.value);
  lighting.intensity.value = night.intensity + (dust.intensity - night.intensity) * t * 0.35;
  lighting.sun.intensity = lighting.intensity.value;
  lighting.shadow.value.set(night.shadow).lerp(tint.set(dust.shadow), t * 0.55);
  const shadow = lighting.shadow.value;
  lighting.shadowHue.value.copy(shadow).multiplyScalar(1 / Math.max(shadow.r, shadow.g, shadow.b, 1e-3));
  lighting.skyAmbient.value.set(lighting.look.values.skyAmbient).lerp(tint.set(warmLook.skyAmbient!), t);
  lighting.groundAmbient.value.set(lighting.look.values.groundAmbient).lerp(tint.set(warmLook.groundAmbient!), t);
  lighting.look.nodes.gradeShadow.value.set(nightLook.gradeShadow!).lerp(tint.set(warmLook.gradeShadow!), t);
  lighting.look.nodes.gradeHighlight.value.set(nightLook.gradeHighlight!).lerp(tint.set(warmLook.gradeHighlight!), t);
  lighting.look.nodes.gradeSaturation.value = nightLook.gradeSaturation! + (warmLook.gradeSaturation! - nightLook.gradeSaturation!) * t;
  lighting.look.nodes.haze.value.set(nightLook.haze!).lerp(tint.set(warmLook.haze!), t);
  lighting.look.nodes.hazeAmount.value = nightLook.hazeAmount! + (warmLook.hazeAmount! - nightLook.hazeAmount!) * t;
  // The standard haze begins beyond the 19 m follow lens, so the close
  // corridor ground never receives the warm preset's dust colour.
  lighting.hazeNear.value *= 1 - 0.65 * t;
  lighting.fogColor.value.set(night.fog).lerp(tint.set(dust.fog), t);
  lighting.fogColorA.value.set(night.sky).lerp(tint.set(dust.sky), t);
  lighting.fogNear.value = night.fogNear + (dust.fogNear - night.fogNear) * t;
  lighting.fogFar.value = night.fogFar + (dust.fogFar - night.fogFar) * t;
  lighting.syncSceneFog();
}
/** Release-relative dawn: uniform/light changes only, retaining the warmed shader and shadow graphs. */
export function cureDawn(lighting: Lighting, amount: number): void {
  const t = Math.max(0, Math.min(1, amount)),
    p = timeOfDay[lighting.preset],
    dawn = timeOfDay.golden;
  lighting.color.value.set(p.sun).lerp(tint.set(dawn.sun), t);
  lighting.sun.color.copy(lighting.color.value);
  lighting.intensity.value = p.intensity + (dawn.intensity - p.intensity) * t;
  lighting.sun.intensity = lighting.intensity.value;
  lighting.shadow.value.set(p.shadow).lerp(tint.set(dawn.shadow), t);
  const s = lighting.shadow.value;
  lighting.shadowHue.value.copy(s).multiplyScalar(1 / Math.max(s.r, s.g, s.b, 1e-3));
  lighting.skyAmbient.value.set(lighting.look.values.skyAmbient).lerp(tint.set('#c7d9e3'), t);
  lighting.groundAmbient.value.set(lighting.look.values.groundAmbient).lerp(tint.set('#d2bd95'), t);
  lighting.fogColor.value.set(p.fog).lerp(tint.set(dawn.fog), t);
  lighting.fogColorA.value.set(p.sky).lerp(tint.set(dawn.sky), t);
  lighting.field.strength.value = (p.practical ?? 0) * (1 - t);
  lighting.nightThreat.value = 1 - t;
  // The sunrise fills the shadows too (the closing shot read as night).
  lighting.hemisphere.intensity = lighting.look.values.hemisphereIntensity * (1 + 0.7 * t);
  lighting.rim.value = (p.rim ?? 0) * (1 - t);
  lighting.roadLift.value = (p.roadLift ?? 0) * (1 - t);
  const grade = lighting.look.nodes,
    values = lighting.look.values;
  grade.gradeShadow.value.set(values.gradeShadow).lerp(tint.set('#927b69'), t);
  grade.gradeHighlight.value.set(values.gradeHighlight).lerp(tint.set('#ffe2ad'), t);
  grade.gradeAmount.value = values.gradeAmount * (1 - t * 0.55);
  grade.gradeContrast.value = values.gradeContrast + (1.05 - values.gradeContrast) * t;
  grade.gradeSaturation.value = values.gradeSaturation + (0.9 - values.gradeSaturation) * t;
}
