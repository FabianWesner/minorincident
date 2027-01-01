import { expect, test } from 'vitest';
import { BoxGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { ContactShadows } from '../../../src/render/ContactShadows';
import { viewProbes } from '../../../src/presentation/ViewQa';
import type { NpcView } from '../../../src/render/npc/NpcView';
import type { DistrictView } from '../../../src/render/DistrictView';
import { InstancedGroup } from '../../../src/render/InstancedGroup';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

const wheels = [-1.3, 1.4].flatMap(x => [-0.75, 0.75].map(z => [x, z]));
function street(asset: string) {
  const material = new MeshBasicMaterial(),
    model = new Group(),
    body = new Mesh(new BoxGeometry(4.2, 1, 1.8), material),
    tyre = new CylinderGeometry(0.4, 0.4, 0.2, 24).rotateX(Math.PI / 2);
  body.position.y = 0.85;
  model.add(body);
  for (const [x, z] of wheels) {
    const wheel = new Mesh(tyre, material);
    wheel.position.set(x, 0.4, z);
    model.add(wheel);
  }
  const ref = new Object3D(),
    batch = new InstancedGroup(model, [ref]);
  ref.position.y = 0.06;
  ref.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -0.086);
  Object.assign(ref.userData, { seated: true, propContactBatch: batch });
  let asked = 0;
  const district = {
    eachPlacement: (id: string, visit: (...a: unknown[]) => void) => id === asset && visit(ref, [batch, batch, batch], 0, [10, 0]),
    // A pavement 13 cm above the road from the middle of the car on.
    support: (_x: number, z: number) => (asked++, z > 0 ? 0.13 : 0),
  } as unknown as DistrictView;
  const world = { entities: { iterate: () => [], restoreEpoch: 0 }, systems: {}, tick: 0 } as unknown as SimWorld;
  return { ref, shades: new ContactShadows(world, district), asked: () => asked };
}
/** The flat quads under the tyres, or with `dark` below 1 the one under the body. */
function spots(shades: ContactShadows, dark = 1) {
  const out: Vector3[] = [];
  for (let i = 0; i < shades.count; i++) {
    const m = new Matrix4(),
      at = new Vector3(),
      size = new Vector3();
    shades.getMatrixAt(i, m);
    m.decompose(at, new Quaternion(), size);
    const tyre = shades.geometry.getAttribute('tyreSpot').getX(i);
    if (tyre && Math.abs(tyre - dark) < 0.01) {
      expect(m.elements[5]).toBeCloseTo(1);
      // Longer and wider than the wheels stand apart, or only as wide as a tyre's surroundings.
      expect(size.z > 0.8).toBe(dark < 1);
      out.push(at);
    }
  }
  return out;
}

test.each(['veh.sedan-red', 'veh.military-truck'])(
  '%s: a dark spot lies flat on road or pavement under each tyre, though the car leans',
  asset => {
    const { figures } = viewProbes;
    const { ref, shades, asked } = street(asset);
    shades.update();
    const at = spots(shades);
    expect(at).toHaveLength(4);
    for (const [x, z] of wheels) {
      const mine = at.filter(p => Math.hypot(p.x - 10 - x, p.z - z) < 0.1);
      expect(mine).toHaveLength(1);
      for (const { y } of mine) expect(y - (z > 0 ? 0.13 : 0)).toBeCloseTo(0.006, 2);
    }
    // One softer shade under the whole body, on the lower ground.
    const body = spots(shades, 0.75);
    expect(body).toHaveLength(1);
    expect(Math.hypot(body[0].x - 10.05, body[0].z)).toBeLessThan(0.1);
    expect(body[0].y).toBeCloseTo(0.004, 3);
    // A standing car asks for the ground once, not in every picture.
    const before = asked();
    shades.update();
    expect(asked()).toBe(before);
    ref.position.x += 1;
    shades.update();
    expect(spots(shades)[0].x).toBeCloseTo(at[0].x + 1);
    // Where the paving is drawn 3 cm over the ground the wheels stand on, the shade lies on the paving.
    viewProbes.figures = {} as NonNullable<typeof viewProbes.figures>;
    shades.update(1, { street: () => 0.03 } as unknown as NpcView);
    viewProbes.figures = figures;
    expect(Math.min(...spots(shades).map(p => p.y))).toBeCloseTo(0.036, 3);
    expect(Math.max(...spots(shades).map(p => p.y))).toBeCloseTo(0.136, 3);
    // Driven off or tipped over it has none.
    ref.userData.seated = false;
    shades.update();
    expect(spots(shades)).toHaveLength(0);
    expect(spots(shades, 0.75)).toHaveLength(0);
    shades.dispose();
  },
);
