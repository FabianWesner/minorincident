import { BoxGeometry, CapsuleGeometry, ConeGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import { createSurvivorPlaceholder } from '../characters/placeholder';
import { disposeCharacter } from '../characters/rig';
/** Civilian clothes retain E07's mapped shirt colors, without survivor equipment or gore. */
export function createCivilianPlaceholder(): Group {
  const root = createSurvivorPlaceholder('male'),
    bag = root.getObjectByName('backpackSocket')!;
  for (const mesh of [...bag.children]) {
    bag.remove(mesh);
    disposeCharacter(mesh as Group);
  }
  root.traverse(n => {
    if (n instanceof Mesh) {
      const m = n.material as MeshBasicMaterial;
      if (m.name === 'pal_survivorRed') {
        m.color.set('#e5d9b9');
        m.name = 'pal_infectedShirt';
      }
    }
  });
  const head = root.getObjectByName('head')!;
  for (const z of [-0.09, 0.09]) {
    const eye = new Mesh(new SphereGeometry(0.036, 8, 6), new MeshBasicMaterial({ color: '#ff1d2f' }));
    (eye.material as MeshBasicMaterial).name = 'emi_eyes';
    eye.position.set(0.175, 0.02, z);
    head.add(eye);
  }
  // Visible branching marks on cheeks/forearms; the crowd shader reveals them as the body turns.
  const material = new MeshBasicMaterial({ color: '#422c68' });
  material.name = 'keep_veins';
  for (const name of ['head', 'foreArmL', 'foreArmR'])
    for (let i = 0; i < 3; i++) {
      const mark = new Mesh(new BoxGeometry(0.008, 0.09, 0.008), material);
      mark.position.set(name === 'head' ? 0.188 : 0.05, name === 'head' ? -0.05 : -0.07, (i - 1) * 0.024);
      mark.rotation.x = (i - 1) * 0.5;
      root.getObjectByName(name)!.add(mark);
    }
  return root;
}
/** Asset contract fallback for char.corgi: +X, squat orange/cream body, upright ears and teal pack. */
export function createCorgiPlaceholder(): Group {
  const root = new Group();
  root.name = 'root';
  root.userData.placeholder = true;
  const joint = (name: string, parent: Group, position: [number, number, number]) => {
    const g = new Group();
    g.name = name;
    g.position.set(...position);
    parent.add(g);
    return g;
  };
  const orange = new MeshBasicMaterial({ color: '#e6a163' }),
    cream = new MeshBasicMaterial({ color: '#fff0d0' }),
    dark = new MeshBasicMaterial({ color: '#302539' }),
    teal = new MeshBasicMaterial({ color: '#2f6e6a' });
  const box = (parent: Group, size: [number, number, number], position: [number, number, number], material: MeshBasicMaterial) => {
    const mesh = new Mesh(new BoxGeometry(...size), material);
    mesh.position.set(...position);
    parent.add(mesh);
  };
  const body = joint('body', root, [0, 0.3, 0]);
  const trunk = new Mesh(new CapsuleGeometry(0.18, 0.42, 4, 8), orange);
  trunk.rotation.z = Math.PI / 2;
  body.add(trunk);
  box(body, [0.25, 0.12, 0.3], [0.2, -0.12, 0], cream);
  const head = joint('head', body, [0.38, 0.08, 0]);
  box(head, [0.3, 0.29, 0.32], [0, 0, 0], orange);
  box(head, [0.14, 0.12, 0.22], [0.19, -0.055, 0], cream);
  box(head, [0.06, 0.05, 0.1], [0.27, -0.02, 0], dark);
  for (const z of [-0.1, 0.1]) {
    const ear = new Mesh(new ConeGeometry(0.12, 0.27, 3), orange);
    ear.scale.z = 0.45;
    ear.position.set(-0.03, 0.25, z);
    head.add(ear);
    box(head, [0.02, 0.035, 0.035], [0.155, 0.055, z], dark);
  }
  box(head, [0.31, 0.055, 0.34], [0, -0.15, 0], new MeshBasicMaterial({ color: '#bd4349' }));
  box(head, [0.022, 0.14, 0.055], [0.16, 0.065, 0], cream);
  const tag = new Mesh(new SphereGeometry(0.04, 8, 6), new MeshBasicMaterial({ color: '#ffcb63' }));
  tag.position.set(0.2, -0.18, 0);
  head.add(tag);
  const tail = joint('tail', body, [-0.4, 0.04, 0]);
  box(tail, [0.2, 0.09, 0.09], [-0.08, 0, 0], orange);
  for (const [name, x, z] of [
    ['legFL', 0.25, -0.13],
    ['legFR', 0.25, 0.13],
    ['legBL', -0.25, -0.13],
    ['legBR', -0.25, 0.13],
  ] as const) {
    const leg = joint(name, body, [x, -0.12, z]);
    box(leg, [0.1, 0.15, 0.1], [0, -0.075, 0], cream);
  }
  const pack = joint('packSocket', body, [0, 0.2, 0]);
  box(pack, [0.29, 0.17, 0.32], [0, 0.035, 0], teal);
  joint('front', root, [0.7, 0.3, 0]);
  return root;
}
