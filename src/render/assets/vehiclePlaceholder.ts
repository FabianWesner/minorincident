import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, type Material } from 'three/webgpu';
import type { VehicleDef } from '../../data/vehicles';
import { palette } from '../../data/palette';
/** Contract-complete arcade vehicle used until the catalog asset is integrated. */
export function vehiclePlaceholder(def: VehicleDef, paint?: Material): Group {
  const root = new Group();
  root.name = def.asset;
  root.userData.placeholder = true;
  const bodyMaterial =
    paint ??
    new MeshBasicNodeMaterial({
      color: def.view?.placeholderPaint ? palette[def.view.placeholderPaint] : def.emergency ? '#f2e6dc' : '#d9363e',
    });
  const dark = new MeshBasicNodeMaterial({ color: '#25222c' }),
    glass = new MeshBasicNodeMaterial({ color: '#2f6e6a' });
  const box = (name: string, x: number, y: number, z: number, px: number, py: number, pz: number, material: Material) => {
    const mesh = new Mesh(new BoxGeometry(x, y, z), material);
    mesh.name = name;
    mesh.position.set(px, py, pz);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  box('body', def.length, 0.6, def.width, 0, 0.7, 0, bodyMaterial);
  box('cabin', def.length * 0.52, 0.65, def.width * 0.88, -0.15, 1.25, 0, glass);
  for (let i = 0; i < 4; i++) {
    const node = new Group();
    node.name = ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'][i];
    node.position.set(i < 2 ? def.wheelbase / 2 : -def.wheelbase / 2, def.wheelRadius, (i % 2 === 0 ? 1 : -1) * def.width * 0.4);
    const wheel = new Mesh(new CylinderGeometry(def.wheelRadius, def.wheelRadius, 0.22, 12), dark);
    wheel.rotation.x = Math.PI / 2;
    node.add(wheel);
    const spoke = new Mesh(new BoxGeometry(0.06, def.wheelRadius * 1.5, 0.23), bodyMaterial);
    node.add(spoke);
    root.add(node);
  }
  box('lightsFront', 0.08, 0.18, def.width * 0.8, def.length / 2, 0.8, 0, new MeshBasicNodeMaterial({ color: '#ffc773' }));
  box('lightsBrake', 0.08, 0.18, def.width * 0.8, -def.length / 2, 0.8, 0, new MeshBasicNodeMaterial({ color: '#ff2d2d' }));
  for (const [name, z] of [
    ['driverSeat', 0.35],
    ['exitL', def.width / 2 + 0.55],
    ['exitR', -def.width / 2 - 0.55],
  ] as const) {
    const node = new Group();
    node.name = name;
    node.position.set(0.2, 0.7, z);
    root.add(node);
  }
  if (def.emergency)
    for (const [name, z, color] of [
      ['sirenL', 0.3, '#ff2d2d'],
      ['sirenR', -0.3, '#2f6bff'],
    ] as const)
      box(name, 0.5, 0.2, 0.4, 0, 1.68, z, new MeshBasicNodeMaterial({ color }));
  if (def.view?.ladder) box('ladder', def.length * 0.75, 0.12, 0.6, -0.3, 1.9, 0, bodyMaterial);
  return root;
}
