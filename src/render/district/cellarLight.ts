import { Color } from 'three';
import { palette } from '../../data/palette';
import type { Lighting } from '../Lighting';

const tint = new Color();

/** Diffuse skylight through the joists, with the hanging bulb as the key. */
export function cellarRig(light: Lighting) {
  light.direction.value.setFromSphericalCoords(1, 0.78, 2.48);
  light.field.strength.value = 0.58;
  const shade = light.shadow.value.set(palette.denimBlue).lerp(tint.set(palette.lavender), 0.28);
  light.shadowHue.value.copy(shade).multiplyScalar(1 / shade.b);
  light.color.value.set(palette.lavender);
  light.intensity.value = 0.32;
  light.sun.color.copy(light.color.value);
  light.sun.intensity = light.intensity.value;
}

export function cellarGrade(light: Lighting, lensM: number) {
  const { nodes } = light.look;
  cellarRig(light);
  light.heroFill.value = light.rim.value = 0;
  nodes.gradeAmount.value = 0.7;
  nodes.vignette.value = 0.08;
  nodes.cloudShadow.value = 0;
  nodes.bounce.value.set('#ad9b70');
  const roomDepth = 12;
  light.fogNear.value = lensM + roomDepth;
  light.fogFar.value = lensM + roomDepth * 2;
  light.fogColorA.value.set(palette.navySeam);
  light.fogColor.value.set(palette.navy);
  light.skyAmbient.value.set(palette.denimBlue);
  light.groundAmbient.value.set(palette.leatherEdge);
  light.rimColor.value.set(palette.windowGlow);
  light.heroRim.value = 0.86;
  nodes.hazeAmount.value = 0;
  nodes.gradeShadow.value.set(palette.denim);
  nodes.gradeHighlight.value.set(palette.bandage).lerp(tint.set(palette.windowGlow), 0.28);
  nodes.gradeSaturation.value = 1.34;
  nodes.gradeContrast.value = 1.23;
  light.roadLift.value = 0;
}
