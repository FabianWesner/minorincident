import { type Material, Mesh, type Object3D, Quaternion, Vector3 } from 'three';
import { MeshBasicNodeMaterial, OctahedronGeometry } from 'three/webgpu';
import { normalWorld, vec3, mix } from 'three/tsl';
import { Sculpt } from '../props/Sculpt';

const teal = '#168d88',
  sea = '#104351',
  cream = '#fff5d5',
  honey = '#ffb440',
  metal = '#b3dbd1',
  leather = '#a54a27',
  orange = '#f36b33';

export function bikeGlint() {
  const glint = new Mesh(
    new OctahedronGeometry(0.22),
    new MeshBasicNodeMaterial({ color: '#58ffe0', depthTest: false, transparent: true, opacity: 0.9 }),
  );
  const light = normalWorld
    .dot(vec3(0.65, 0.63, -0.43))
    .mul(0.5)
    .add(0.5);
  glint.material.colorNode = mix(vec3(0.008, 0.21, 0.24), vec3(0.67, 1.68, 1.08), light.pow(1.7));
  glint.scale.y = 1.31;
  glint.renderOrder = 80;
  return glint;
}

// Both racks are rigid in cargo_box space. Keep the lid clear for the
// parcel and the rear plate below the saddle. Only the wheels spin.
function tub() {
  const s = new Sculpt(8);
  s.box(sea, [0, 0.009, 0], [1.029, 0.089, 0.701], 0.029);
  s.box(teal, [0, 0.228, 0], [1.042, 0.413, 0.72], 0.041);
  s.box(sea, [0, 0.419, 0], [1.075, 0.064, 0.748], 0.018);
  s.box('#35b4a3', [0, 0.48, 0], [1.081, 0.08, 0.754], 0.037);
  for (const x of [-0.371, 0.371]) {
    s.box(leather, [x, 0.255, 0], [0.103, 0.502, 0.748], 0.019);
    s.box(orange, [x, 0.517, 0], [0.107, 0.046, 0.764], 0.017);
    for (const k of [-1, 1]) {
      s.box(orange, [x, 0.213, k * 0.374], [0.095, 0.406, 0.025]);
      s.box(honey, [x, 0.321, k * 0.394], [0.134, 0.129, 0.027], 0.014);
      s.box(sea, [x, 0.323, k * 0.411], [0.092, 0.083, 0.012]);
      s.box(leather, [x, 0.323, k * 0.422], [0.055, 0.128, 0.018]);
      s.egg(honey, [x, 0.295, k * 0.436], [0.018, 0.018, 0.012]);
    }
  }
  for (const k of [-1, 1]) {
    s.box(honey, [0, 0.437, k * 0.373], [0.62, 0.023, 0.014]);
    s.box(cream, [0, 0.223, k * 0.367], [0.347, 0.209, 0.019], 0.01);
    for (const i of [-1, 1]) {
      s.rod(sea, [i * 0.163, 0.319, k * 0.382], [0, 0.205, k * 0.382], 0.012);
      s.rod(sea, [i * 0.158, 0.127, k * 0.381], [i * 0.047, 0.226, k * 0.381], 0.008);
      for (let j = 0; j < 3; j++) s.box(cream, [i * (0.25 - 0.008 * j), 0.264 - j * 0.045, k * 0.362], [0.102 - 0.016 * j, 0.019, 0.018]);
    }
    s.box(sea, [k * 0.528, 0.217, 0], [0.026, 0.255, 0.442], 0.012);
    for (const i of [-1, 1]) {
      s.box(cream, [k * 0.549, 0.224, i * 0.138], [0.018, 0.163, 0.059]);
      s.box(honey, [k * 0.552, 0.223, i * 0.051], [0.018, 0.163, 0.068]);
    }
  }
  rack(s);
  return s;
}

/** Enamel plate with crossed cords and a rolled rain cover clipped
 * under its trailing edge. Local rear axle is (-1.47, 0.035, 0). */
function rack(s: Sculpt) {
  s.box(sea, [-1.52, 0.507, 0], [0.478, 0.053, 0.394], 0.014);
  s.box(teal, [-1.52, 0.532, 0], [0.448, 0.012, 0.361]);
  s.rod(orange, [-1.787, 0.427, -0.212], [-1.787, 0.427, 0.212], 0.084, 0.084, 12);
  for (const k of [-1, 1]) {
    s.rod(cream, [-1.731, 0.538, k * 0.158], [-1.312, 0.538, -k * 0.158], 0.011);
    s.rod(leather, [-1.787, 0.427, k * 0.11], [-1.787, 0.427, k * 0.157], 0.091, 0.091, 12);
    s.rod(honey, [-1.787, 0.427, k * 0.212], [-1.787, 0.427, k * 0.22], 0.051);
    s.box(honey, [-1.52, 0.518, k * 0.199], [0.33, 0.017, 0.01]);
    s.rod(teal, [-1.653, 0.504, k * 0.161], [-1.471, 0.059, k * 0.113], 0.022);
  }
  s.box(sea, [-1.863, 0.425, 0], [0.047, 0.116, 0.2], 0.018);
  s.box('#ff423b', [-1.888, 0.429, 0], [0.036, 0.074, 0.161], 0.014);
  s.box('#ffd4ac', [-1.907, 0.443, 0], [0.006, 0.015, 0.118]);
}

function wheel(r: number) {
  const s = new Sculpt(8);
  for (const k of [-1, 1]) {
    // Roll the two reflectors with the spokes, underneath the light rim.
    const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (k * Math.PI) / 2);
    s.profile(
      cream,
      [0, 0, k * 0.041],
      [
        [0, r - 0.026, r - 0.026],
        [0.01, r - 0.031, r - 0.031],
        [0.009, r - 0.06, r - 0.06],
        [0, r - 0.066, r - 0.066],
      ],
      36,
      tilt,
      false,
    );
    s.box(orange, [(r - 0.109) * k, 0, 0], [0.045, 0.108, 0.038], 0.011);
    s.box(honey, [(r - 0.116) * k, 0, 0.001], [0.04, 0.086, 0.049], 0.009);
    s.rod(teal, [0, 0, k * 0.026], [0, 0, k * 0.075], 0.063, 0.052, 16);
    s.egg(metal, [0, 0, k * 0.075], [0.029, 0.029, 0.012]);
  }
  return s;
}

/** Add only to the rider's private clone, after measuring wheel contacts. */
export function livery(model: Object3D, material: Material) {
  const cargo = model.getObjectByName('cargo_box');
  const front = model.getObjectByName('wheel_front'),
    rear = model.getObjectByName('wheel_rear');
  if (!cargo || !front || !rear) return;
  cargo.traverse(o => {
    if (o instanceof Mesh) o.visible = false;
  });
  const meshes = [
    new Mesh(tub().geometry(), material),
    new Mesh(wheel(0.335).geometry(), material),
    new Mesh(wheel(0.405).geometry(), material),
  ];
  for (const [i, part] of [cargo, front, rear].entries()) {
    meshes[i].castShadow = meshes[i].receiveShadow = true;
    part.add(meshes[i]);
  }
  return () => {
    for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
  };
}
