import { type BoxGeometry, Group, InstancedMesh, Matrix4, MeshBasicNodeMaterial, type Object3D, Vector3 } from 'three/webgpu';
import type { LevelViewHost } from '../../../render/levelView';
import { footprint, type FieldLight, type LightField } from '../../../render/LightField';
import { l2Dressing } from '../layout';

const pulseTicks = 15;
const gone = new Matrix4().makeScale(0, 0, 0);

function spill({ x, y, z }: Vector3, blue: boolean): FieldLight {
  return footprint({
    type: 'point',
    color: blue ? 'light_siren_blue' : 'light_siren_red',
    range: 7.6,
    intensity: 22,
    position: [x, y, z],
    direction: [0, -1, 0],
    flicker: 'none',
  });
}

interface Car {
  asset: string;
  /** Its name in the layout, which slides a car off its planned spot when a fence or lamp is in the way. */
  name: string;
  height: number;
  ref?: Object3D;
  origin: readonly [number, number];
  /** Last pose the lamps were set for. */
  pose: string;
}

/** Red and blue lamps of every lit police car and ambulance. They are bolted to the car: pushed, they go along; wrecked, they are out. */
export class LightBars extends Group {
  private readonly materials = [new MeshBasicNodeMaterial({ color: '#ff2a1a' }), new MeshBasicNodeMaterial({ color: '#2f6bff' })];
  private readonly lamps: InstancedMesh[];
  /** What each lamp throws on the street; none while the car is not there or wrecked. */
  private readonly lights: (FieldLight | undefined)[][] = [[], []];
  private readonly cars: Car[] = l2Dressing.flatMap((d, i) =>
    d.lit
      ? {
          asset: d.assetId,
          name: `l2-${d.kind}-${i}`,
          height: d.assetId === 'veh.police-suv' || d.assetId === 'veh.ambulance' ? 2.2 : 1.75,
          origin: [0, 0] as const,
          pose: '',
        }
      : [],
  );
  private readonly m4 = new Matrix4();
  private readonly at = new Vector3();
  private readonly size = new Vector3(0.3, 0.14, 0.3);
  constructor(
    private readonly host: LevelViewHost,
    box: BoxGeometry,
  ) {
    super();
    this.name = 'l2-light-bars';
    this.lamps = this.materials.map(material => {
      const mesh = new InstancedMesh(box, material, Math.max(1, this.cars.length));
      mesh.count = this.cars.length;
      mesh.frustumCulled = false;
      for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, gone);
      this.add(mesh);
      return mesh;
    });
  }
  private find(car: Car): void {
    this.host.districts()?.eachPlacement(car.asset, (ref, _groups, _index, origin) => {
      if (!String(ref.userData.placementId).endsWith(`/${car.name}`)) return;
      car.ref = ref;
      car.origin = origin;
    });
  }
  update(tick: number): void {
    // The two halves alternate every quarter second.
    const phase = Math.floor(tick / pulseTicks) % 2;
    this.lamps.forEach((mesh, i) => (mesh.visible = phase === i));
    this.cars.forEach((car, i) => {
      if (!car.ref) this.find(car);
      const { ref } = car;
      if (!ref) return;
      const out = !!ref.userData.destructed;
      const pose = [out, ...ref.position.toArray(), ...ref.quaternion.toArray()].join();
      if (pose === car.pose) return;
      car.pose = pose;
      this.lamps.forEach((mesh, blue) => {
        this.at
          .set(0.2, car.height, blue ? 0.35 : -0.35)
          .applyQuaternion(ref.quaternion)
          .add(ref.position);
        this.at.x += car.origin[0];
        this.at.z += car.origin[1];
        mesh.setMatrixAt(i, out ? gone : this.m4.compose(this.at, ref.quaternion, this.size));
        mesh.instanceMatrix.needsUpdate = true;
        this.lights[blue][i] = out ? undefined : spill(this.at, !!blue);
      });
    });
  }
  fieldLights(field: LightField): void {
    this.lamps.forEach((mesh, i) => {
      if (mesh.visible) for (const light of this.lights[i]) if (light) field.push(light);
    });
  }
  dispose(): void {
    for (const mesh of this.lamps) mesh.dispose();
    for (const material of this.materials) material.dispose();
  }
}
