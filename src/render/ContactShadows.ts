import { viewProbes } from '../presentation/ViewQa';
import { pickBodies } from './characters/PickBodies';
import { bracedStance } from './characters/motion/civilianPoses';
import type { DistrictView } from './DistrictView';
import { worldAssets } from '../content/assets/worldDefinitions';
import { pressedM } from './district/parkedContact';
import { assetViewTraits } from '../assets/viewTraits';
import { groundDepth, groundLayers } from './GroundLayers';
import { InstancedMesh, Matrix4, MeshBasicNodeMaterial, PlaneGeometry, Vector3, type Object3D } from 'three/webgpu';
import { color, uv, vec4 } from 'three/tsl';
import type { SimWorld } from '../sim/root/SimWorld';
import { MotionPresentation } from './characters/MotionPresentation';
import type { CharacterView } from './characters/CharacterView';
import type { NpcView } from './npc/NpcView';
import type { StreetHeight } from './GroundField';

/** A smooth radial footprint, shared by all figure types; one draw for companions and humans. */
export function contactShadowMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  groundDepth(material, groundLayers.footprint);
  material.name = 'keep_contactShadow';
  const opacity = uv().sub(0.5).length().mul(2).smoothstep(0.12, 1).oneMinus().pow(2).mul(0.3);
  material.outputNode = vec4(color('#50375f'), opacity);
  return material;
}
// Frozen bodies use posed bounds because the feet can be well away from
// the centre of mass. Reuse the crowd upload and the caller's scratch space.
export function appendBodyContact(
  shadows: InstancedMesh,
  diameterM: number,
  mesh: InstancedMesh,
  index: number,
  matrix: Matrix4,
  scale: Vector3,
) {
  const liftM = 0.018,
    feather = 1.16;
  const { geometry } = mesh;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  mesh.getMatrixAt(index, matrix);
  bounds.getCenter(scale).setY(liftM).applyMatrix4(matrix);
  matrix.setPosition(scale);
  bounds.getSize(scale).multiplyScalar(feather / diameterM);
  matrix.scale(scale.setY(1));
  shadows.setMatrixAt(shadows.count++, matrix);
}
const actorCapacity = 512;
const footprintSize = 1.4;
const flatThreshold = 0.988;
const lyingThreshold = 0.97;
/** Axles (metres along the vehicle), wheel radius and half the track of the large vehicles. From the street their tyres
 * seemed to float without a shade; the view from above keeps its look. */
const largeWheels: Record<string, readonly [axles: readonly number[], radius: number, side: number]> = {
  'veh.school-bus': [[-2.53, 2.8], 0.56, 1.37],
  'veh.evac-bus': [[-2.96, 2.38], 0.47, 1.2],
  'veh.ambulance': [[-1.95, 2.25], 0.52, 1.09],
  'veh.military-apc': [[-2, -0.7, 0.68, 1.97], 0.61, 1.28],
};
/** A car on its side: metres that its shade goes beyond the body, from the soft outer one to the dark one along the seam. */
const lyingShades = [1.5, 0.7, 0.35] as const;
type ParkedContact = { ref: Object3D; marks: Matrix4[]; lying: Matrix4[]; origin: readonly [number, number]; road?: { x: number; y: number; z: number } };

/** Use the same unit quad and upload as the feet. Wheels have four contact
 * points in the vehicle frame plus a broad, soft undercarriage footprint. */
function parkedContacts(district?: DistrictView | null) {
  const cars: ParkedContact[] = [];
  if (!district) return cars;
  const wheels = Object.entries(assetViewTraits).flatMap(([asset, { carProfileM: car }]) =>
    car ? [[asset, [[car[0], car[1]], car[2], car[3]]] as [string, (typeof largeWheels)[string]]] : [],
  );
  if (__QA_HOOKS__ && viewProbes.figures) wheels.push(...Object.entries(largeWheels));
  for (const [asset, [axles, r, side]] of wheels) {
    const rear = Math.min(...axles),
      front = Math.max(...axles);
    const footprint = (x: number, z: number, width: number, depth: number, y: number) =>
      new Matrix4().makeScale(width / footprintSize, 1, depth / footprintSize).setPosition(x, y, z);
    const marks = [footprint((front + rear) / 2, 0, front - rear + 3.4, side * 4.52, 0.008)];
    for (const x of axles) for (const z of [-side, side]) marks.push(footprint(x, z, r * 3.48, r * 2.52, 0.009));
    // The same three shades under its left or right side. The quad's own up is the car's Z there.
    const { x: length, y: height, z: width } = worldAssets[asset]?.dimensions ?? { x: 0, y: 0, z: 0 };
    const lying = lyingShades.slice(0, height ? undefined : 0).map((beyond, k) =>
      new Matrix4()
        .makeRotationX(-Math.PI / 2)
        .scale(new Vector3((length + beyond) / footprintSize, 1, (height + beyond) / footprintSize))
        .setPosition(0, height / 2, width / 2 - pressedM - 0.02 - 0.001 * k),
    );
    district.eachPlacement(asset, (ref, _groups, _index, origin) => {
      cars.push({ ref, marks, lying, origin });
    });
  }
  return cars;
}

export class ContactShadows extends InstancedMesh {
  private readonly parked: ParkedContact[];
  private readonly chassis = new Matrix4();
  private readonly transform = new Matrix4();
  private readonly point = new Vector3();
  constructor(
    private readonly world: SimWorld,
    district?: DistrictView | null,
  ) {
    const parked = parkedContacts(district);
    const geometry = new PlaneGeometry(footprintSize, footprintSize);
    geometry.rotateX(-Math.PI / 2);
    super(geometry, contactShadowMaterial(), actorCapacity + parked.reduce((n, car) => n + Math.max(car.marks.length, car.lying.length), 0));
    this.parked = parked;
    this.name = 'figure-contact-shadows';
    this.frustumCulled = false;
    this.count = 0;
  }
  private readonly stance = { feet: new Vector3(), hip: new Vector3(), head: new Vector3() };
  private readonly presentation = new MotionPresentation(Infinity, () => this.world.entities.restoreEpoch);
  /** Footprints sit under the presented (alpha-interpolated) figures, not their tick transforms, or they stair-step under them. */
  update(alpha = 1, npcs?: NpcView | null, courier?: CharacterView | null): void {
    this.count = 0;
    const street = npcs?.street;
    for (const entity of this.world.entities.iterate()) {
      // Infected use CrowdView's pooled footprint (including its culling and corpse policy).
      if (
        entity.hidden ||
        entity.faction === 'infected' ||
        !(entity.survivor || entity.civilian || entity.escort || entity.companion) ||
        this.count >= actorCapacity
      )
        continue;
      if (street && entity.companion && (entity.companion.riding || entity.companion.state === 'hide')) continue;
      const pet = entity.companion || entity.civilian?.pet;
      this.transform.makeScale(pet ? 0.85 : 1, 1, pet ? 0.6 : 0.8);
      const previous = entity.id === 1 ? this.world.previousPlayer : null,
        t = entity.transform;
      const at = previous
        ? { x: previous.x + (t.x - previous.x) * alpha, z: previous.z + (t.z - previous.z) * alpha }
        : this.presentation.sample(entity.id, t, this.world.tick, alpha);
      const height = street?.(at.x, at.z);
      const floor = height == null ? (this.world.systems.districts?.groundHeight(at.x, at.z) ?? 0) + 0.022 : height + 0.006;
      this.transform.setPosition(at.x, floor, at.z);
      this.setMatrixAt(this.count++, this.transform);
      if (!street) continue;
      if (bracedStance(entity.civilian?.story?.clip) && this.count < actorCapacity && pickBodies.body(entity.id, this.stance)) {
        // The lean puts the body shadow behind the leading boot. Centre
        // a tighter contact on the actual planted stance on both tiers.
        const { x, z } = this.stance.feet;
        this.transform.makeScale(0.61, 1, 0.61).setPosition(x, floor, z);
        this.setMatrixAt(this.count++, this.transform);
      } else if (entity.companion) {
        const dog = npcs?.heroRoot(entity.id);
        if (dog?.visible) for (const paw of ['pawFL', 'pawFR', 'pawBL', 'pawBR']) this.pad(street, dog.getObjectByName(paw), 0.081, 0.33);
      } else if (entity.id === 1 && courier?.visible) {
        this.pad(street, courier.node('footL'), 0.104, 0.43);
        this.pad(street, courier.node('footR'), 0.104, 0.43);
      }
    }
    this.addParked(__QA_HOOKS__ && viewProbes.figures ? street : undefined);
    this.visible = this.count > 0;
    if (this.count) {
      this.instanceMatrix.clearUpdateRanges();
      this.instanceMatrix.addUpdateRange(0, this.count * 16);
      this.instanceMatrix.needsUpdate = true;
    }
  }
  private addParked(street?: StreetHeight | null) {
    for (const car of this.parked) {
      const { ref, origin } = car;
      const { propEnabled, destructed, occluder } = ref.userData;
      if (propEnabled === false || destructed || occluder || !ref.visible) continue;
      const upright = this.point.set(0, 1, 0).applyQuaternion(ref.quaternion).y >= flatThreshold,
        onSide = !upright && this.point.set(0, 0, -1).applyQuaternion(ref.quaternion).y >= lyingThreshold;
      if (!upright && !onSide) continue;
      const marks = upright ? car.marks : car.lying;
      this.chassis.compose(ref.position, ref.quaternion, ref.scale);
      this.chassis.elements[12] += origin[0];
      this.chassis.elements[14] += origin[1];
      if (street && upright) {
        // The drawn road can lie a few centimetres over the wheels' floor, which hides the shade.
        const { 12: x, 13: y, 14: z } = this.chassis.elements;
        if (!car.road || Math.abs(car.road.x - x) + Math.abs(car.road.z - z) > 0.02) car.road = { x, z, y: street(x, z) ?? y };
        this.chassis.elements[13] = Math.max(y, Math.min(car.road.y, y + 0.12));
      }
      for (const mark of marks) this.setMatrixAt(this.count++, this.transform.multiplyMatrices(this.chassis, mark));
    }
  }
  /** Smaller, darker contacts follow the posed feet. Retract each as it lifts.
   * These are instances of the same feathered quad as the broad body shadow. */
  private pad(street: StreetHeight, joint: Object3D | undefined, depth: number, width: number) {
    if (!joint || this.count >= actorCapacity) return;
    const { x, y, z } = joint.localToWorld(this.point.set(0.05, -depth, 0));
    const h = street(x, z);
    if (h === null || Math.abs(y - h) > 0.12) return;
    const size = width * (1 - Math.max(0, y - h) / 0.12);
    this.transform.makeScale(size, 1, size).setPosition(x, h + 0.007, z);
    this.setMatrixAt(this.count++, this.transform);
  }
  /** First footprints' world positions (x, z), for presentation tests. */
  getState() {
    return Array.from({ length: Math.min(this.count, 8) }, (_, i) => {
      this.getMatrixAt(i, this.transform);
      return [this.transform.elements[12], this.transform.elements[14]];
    });
  }
  dispose(): void {
    this.geometry.dispose();
    (this.material as MeshBasicNodeMaterial).dispose();
    super.dispose();
  }
}
