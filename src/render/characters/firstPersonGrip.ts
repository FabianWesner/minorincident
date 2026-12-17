import { Mesh, Quaternion, Vector3, type Material } from 'three/webgpu';
import { Sculpt, type Point } from '../props/Sculpt';

/** Closed sections in the weapon socket frame (+X down the barrel). Continue
 * behind the near plane so even a steep downward aim cannot reveal an elbow seam. */
export function firstPersonGrip(material: Material, support: boolean, male: boolean) {
  const shape = new Sculpt(16);
  const skin = male ? '#ae7356' : '#c78767';
  const shadow = male ? '#a26347' : '#ba7354';
  const wrist: Point = support ? [-0.025, -0.054, -0.043] : [-0.042, -0.015, 0.034];
  const axis = new Vector3(-1, support ? -0.58 : -0.43, support ? -1.05 : 0.39).normalize();
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis);
  const gauge = male ? 1.08 : 1;
  function section(color: string, rings: [number, number][]) {
    shape.profile(
      color,
      wrist,
      rings.map(([x, r]) => [x, r * gauge, r * gauge * 0.93]),
      24,
      turn,
    );
  }
  section(skin, [
    [-0.024, 0.033],
    [0, 0.034],
    [0.023, 0.032],
    [0.052, 0.036],
    [0.094, 0.045],
    [0.136, 0.05],
  ]);
  section('#105359', [
    [0.088, 0.046],
    [0.096, 0.055],
    [0.134, 0.057],
    [0.145, 0.052],
    [0.168, 0.064],
    [0.21, 0.06],
    [0.32, 0.074],
    [0.54, 0.088],
  ]);
  section('#18353d', [
    [0.084, 0.046],
    [0.087, 0.052],
    [0.105, 0.056],
    [0.108, 0.054],
  ]);
  section('#c68342', [
    [0.11, 0.057],
    [0.116, 0.057],
  ]);
  section('#287376', [
    [0.128, 0.058],
    [0.137, 0.061],
    [0.143, 0.058],
  ]);
  if (support) {
    shape.egg(skin, [0, -0.041, -0.015], [0.061, 0.026, 0.047]);
    shape.egg(skin, [-0.021, -0.013, -0.046], [0.045, 0.042, 0.022]);
    shape.egg(skin, [0.003, 0.009, -0.046], [0.046, 0.016, 0.017]);
    for (let i = 0; i < 4; i++) shape.egg(i === 3 ? shadow : skin, [0.036 - i * 0.023, -0.017, 0.026], [0.013, 0.037 - i * 0.002, 0.016]);
  } else {
    shape.egg(skin, [-0.014, -0.011, 0.032], [0.048, 0.052, 0.025]);
    shape.egg(skin, [-0.034, -0.006, 0.002], [0.024, 0.048, 0.045]);
    shape.egg(skin, [-0.002, 0.016, -0.036], [0.049, 0.019, 0.016]);
    for (let i = 0; i < 4; i++) {
      const y = 0.023 - i * 0.023;
      shape.egg(i === 3 ? shadow : skin, [0.025, y, 0.022], [0.024, 0.013, 0.022]);
      shape.egg(skin, [i === 0 ? 0.049 : 0.034, y, -0.008], [0.014, 0.012, 0.034]);
    }
  }
  const geometry = shape.geometry();
  const { color, position } = geometry.attributes;
  for (let i = 0; i < color.count; i++) {
    const grain = 0.9 + 0.07 * Math.sin(480 * position.getX(i) + 128 * position.getY(i)) + 0.06 * Math.cos(190 * position.getZ(i));
    color.setXYZ(i, color.getX(i) * grain, color.getY(i) * grain, color.getZ(i) * grain);
  }
  const mesh = new Mesh(geometry, material);
  mesh.visible = false;
  return mesh;
}
