import { Group, Mesh, Vector3 } from 'three/webgpu';
import type { AssetViewTraits } from '../../assets/viewTraits';
import type { Materials } from '../Materials';
import { Sculpt, type Point } from '../props/Sculpt';

type Assembly = NonNullable<AssetViewTraits['assembly']>;
const steel = '#354653',
  amber = '#e5a944',
  zinc = '#82969a';

// Keep the powered material, light indices and cables. Insert the extra
// length in the straight shaft between the cabinet and the upper fittings.
function extendShaft(source: Group, { kind, scale }: Assembly) {
  const root = source.clone(true);
  root.updateMatrixWorld(true);
  // The flood pivot is the twin lens centre. The pole gap starts above
  // the last access step and meter, below the transformer cabinet.
  const [base, shoulder, pivot] = kind === 'mast' ? [2.41, 2.6, 3.825] : [3.4, 3.52, 7.1425];
  const ratio = scale[0] / scale[1];
  const v = new Vector3();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const g = (node.geometry = node.geometry.clone());
    const p = g.getAttribute('position');
    const inverse = node.matrixWorld.clone().invert();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(node.matrixWorld);
      const t = Math.max(0, Math.min(1, (v.y - base) / (shoulder - base)));
      v.y = v.y * ratio + pivot * (1 - ratio) * t;
      v.applyMatrix4(inverse);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
  });
  return root;
}

function rail(s: Sculpt) {
  s.box('#766655', [0, 0.12, 0], [2.38, 0.24, 0.31]);
  s.box('#bcb097', [0, 0.27, 0], [2.38, 0.06, 0.36]);
  s.box('#644431', [-1.055, 1.33, 0], [0.21, 2.66, 0.21]);
  s.box('#938974', [-1.055, 0.23, 0], [0.27, 0.46, 0.49]);
  s.box(amber, [-1.055, 2.56, 0], [0.245, 0.04, 0.245]);
  s.box('#264844', [-1.055, 2.64, 0], [0.27, 0.12, 0.27]);
  s.box('#305453', [1.14, 1.39, 0], [0.08, 2.2, 0.09]);
  for (let i = 0; i < 9; i++) s.box('#305453', [-0.825 + i * 0.224, 1.39, 0], [0.035, 2.2, 0.045]);
  for (const y of [0.4, 1.86, 2.39]) s.box('#254644', [0, y, 0], [2.38, 0.064, 0.09]);
  s.box('#b57744', [0, 2.47, 0], [2.38, 0.095, 0.15]);
}

function wall(s: Sculpt) {
  for (const x of [-1.5, 1.5]) {
    s.box(steel, [x, 3.45, 0], [0.18, 6.9, 0.26]);
    s.box(zinc, [x, 0.21, 0], [0.18, 0.42, 0.4]);
  }
  for (let i = 0; i < 3; i++) {
    s.box(['#728386', '#adbbb6', '#95a7a5'][i], [0, i * 2.3 + 1.15, 0], [2.88, 2.3, 0.14]);
    s.box(steel, [0, i * 2.3 + 2.23, 0], [2.9, 0.14, 0.23]);
  }
  for (let i = -5; i <= 5; i++) s.box('#879591', [i * 0.25, 3.41, 0], [0.027, 6.72, 0.17]);
  s.box(amber, [0, 5.9, 0], [2.84, 0.19, 0.19]);
  s.box('#b74737', [0, 0.63, 0], [2.84, 0.16, 0.19]);
  s.rod('#b73530', [0, 1.53, -0.115], [0, 1.53, 0.115], 0.55, 0.55, 8);
  s.box('#fff2cd', [0, 1.53, 0], [0.77, 0.16, 0.24]);
}

function hangar(s: Sculpt, roof: Sculpt) {
  s.box('#959993', [0, 0.128, 0], [25.92, 0.256, 35.31]);
  for (const side of [-1, 1]) {
    // Retain the four existing column stations and the open centre aisle.
    for (const z of [-16.2, -5.4, 5.4, 16.2]) {
      const x = side * 11.1;
      s.box(steel, [x, 3.52, z], [0.34, 6.53, 0.34]);
      s.box(amber, [x, 0.85, z], [0.45, 1.18, 0.45]);
      for (const y of [0.53, 1.07]) s.box(steel, [x, y, z], [0.46, 0.21, 0.46]);
      roof.rod(zinc, [x, 5.1, z], [side * 9.3, 6.78, z], 0.13, 0.13, 4);
    }
    roof.box(amber, [side * 13, 6.86, 0], [0.16, 0.22, 35.65]);
  }
  roof.box(steel, [0, 6.93, 0], [26.16, 0.35, 35.65]);
  for (let i = -24; i <= 24; i++) roof.box('#566870', [i * 0.53, 7.13, 0], [0.07, 0.08, 35.63]);
  for (let i = -2; i <= 2; i++) {
    roof.box('#243a42', [0, 7.19, i * 6.8], [13, 0.13, 1.85]);
    for (let j = -4; j <= 4; j++) roof.box('#73969e', [j * 1.41, 7.27, i * 6.8], [1.34, 0.05, 1.64]);
  }
}

function bowl(s: Sculpt) {
  const rings: Point[][] = [[], [], [], [], []];
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const a = (2 * Math.PI * i) / steps;
    const r = 1 + 0.046 * Math.sin(7 * a) + 0.035 * Math.cos(11 * a);
    const x = 4.62 * r * Math.cos(a),
      z = 4.07 * r * Math.sin(a);
    const h = 0.45 + 0.13 * Math.cos(13 * a);
    const radii = [0, 0.61, 0.92, 1, 1.18],
      heights = [0.155, 0.17, h * 0.82, h, -0.04];
    rings.forEach((ring, j) => ring.push([x * radii[j], heights[j], z * radii[j]]));
    if (i % 2 === 0)
      s.box(
        i % 3 ? '#5c5855' : '#766355',
        [x, h - 0.06, z],
        [0.55 + 0.24 * Math.cos(i), 0.22, 0.55 + 0.23 * Math.sin(i)],
        0,
        -a + 0.19 * Math.sin(i),
      );
    if (i % 3 === 0) s.egg('#453c39', [x * 0.82, 0.2, z * 0.82], [0.23, 0.14, 0.32], 6);
  }
  s.sheet('#70584a', rings, [0.017, 0.06, 0.42, 1, 0.65]);
}

/** Author in metres. Convert once to placement space so culling, roof
 * cutaways and breakable anchors keep the original reference matrices. */
export function fullSizeModel(source: Group, assembly: Assembly, materials: Materials) {
  const { kind, scale } = assembly;
  if (kind === 'mast' || kind === 'pole') return extendShaft(source, assembly);
  const root = new Group(),
    body = new Sculpt(),
    roof = new Sculpt();
  if (kind === 'rail') rail(body);
  else if (kind === 'wall') wall(body);
  else if (kind === 'hangar') hangar(body, roof);
  else bowl(body);
  const add = (part: Sculpt, name: string) => {
    const g = part.geometry().scale(1 / scale[0], 1 / scale[1], 1 / scale[2]);
    const mesh = new Mesh(g, materials.fromVertexColors('structural-metalwork').seeThrough());
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  };
  add(body, 'structure');
  if (kind === 'hangar') add(roof, 'roof');
  return root;
}
