import { normalWorldGeometry, positionView, uniform } from 'three/tsl';
import { screenNoise, seeThroughKeep } from '../../../render/SeeThrough';
import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';
import { Box3, Group, InstancedMesh, Matrix4, Quaternion, Ray, Vector3 } from 'three/webgpu';
import {
  l8PathWalls,
  l8ConnectorGates,
  l8EncounterGates,
  l8GateClosed,
  l8PlazaGates,
  l8Route,
  l8YardGates,
  l8YardWalls,
} from '../data/bosses';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { Materials } from '../../../render/Materials';
import { l8Of } from '../access';

/** A 2 m keeper door. Each run divides its own span between the piers.
 * The origin is at the threshold so a broken section sinks into the paving. */
function keeperDoor() {
  const panel = new Sculpt();
  const pine = palette.backpackTealDark,
    gold = palette.schoolBusYellow;
  for (const x of [-0.458, 0.458]) {
    panel.box(pine, [x, 1.39, 0], [0.076, 2.77, 0.172]);
    for (const h of [0.255, 2.535]) panel.box(gold, [x, h, 0], [0.082, 0.141, 0.182]);
  }
  for (const h of [0.263, 2.39, 2.746]) panel.box(pine, [0, h, 0], [0.947, 0.11, 0.129]);
  for (let i = -2; i <= 2; i++) panel.box(pine, [i * 0.152, 1.529, 0], [0.016, 2.284, 0.042]);
  panel.box(palette.woodWarm, [0, 0.82, 0], [0.909, 0.202, 0.094]);
  panel.box(palette.hairShadow, [0, 1.246, 0], [0.411, 0.667, 0.128]);
  for (const side of [-1, 1]) {
    const z = side * 0.067;
    panel.rod(gold, [-0.157, 1.053, z], [0.151, 1.417, z], 0.033, 0.033, 6);
    panel.rod(gold, [0.157, 1.053, z], [-0.151, 1.417, z], 0.033, 0.033, 6);
  }
  return panel.geometry();
}

const bayWidthM = 2.35;
const crosswise = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
const straight = new Quaternion();

/** Keeper fences draw the same boxes that own physical route admission (the cell doors follow `l8GateClosed`, the same rule as the sim barriers). */
export class L8Gates extends Group {
  private readonly behind = uniform(0);
  private readonly geometry = keeperDoor();
  private readonly bays: { p: Vector3; span: number; rotation: Quaternion }[] = [];
  private readonly mesh: InstancedMesh;
  private readonly poseMatrix = new Matrix4();
  private readonly collapseScale = new Vector3(1, 1, 1);
  /** One drawn panel per gate/wall (its bays share the flag), for the courier x-ray test. */
  private readonly panels: {
    bounds: Box3;
    shown: boolean;
    first: number;
    height?: number;
    gate: boolean;
    breach: boolean;
    key?: string;
  }[] = [];
  private readonly ray = new Ray();
  private readonly target = new Vector3();
  private readonly hit = new Vector3();
  constructor(
    private readonly world: SimWorld,
    materials: Materials,
  ) {
    super();
    this.name = 'l8-keeper-gates';
    const fence = (box: { x: number; z: number; halfX: number; halfZ: number }, gate: boolean, breach = false, key?: string) => {
      const horizontal = box.halfX > box.halfZ,
        length = 2 * (horizontal ? box.halfX : box.halfZ);
      this.panels.push({
        bounds: new Box3(
          new Vector3(box.x - (horizontal ? box.halfX : 0.09), 0, box.z - (horizontal ? 0.09 : box.halfZ)),
          new Vector3(box.x + (horizontal ? box.halfX : 0.09), 2.8, box.z + (horizontal ? 0.09 : box.halfZ)),
        ),
        shown: true,
        first: this.bays.length,
        gate,
        breach,
        key,
      });
      const count = Math.ceil(length / bayWidthM),
        span = length / count;
      for (let i = 0; i < count; i++) {
        const along = (i + 0.5) * span - length / 2;
        this.bays.push({
          p: new Vector3(box.x + (horizontal ? along : 0), 0, box.z + (horizontal ? 0 : along)),
          span,
          rotation: horizontal ? straight : crosswise,
        });
      }
    };
    l8PathWalls.forEach((box, i) => fence(box, i === 0, false, i === 0 ? 'path.0' : undefined));
    l8YardWalls.forEach((box, i) => {
      if (i !== 2) fence(box, false);
    });
    l8YardGates.forEach(box => fence(box, true));
    for (const stage of l8Route) {
      if (stage.entry) fence(stage.entry, true, false, `${stage.id}.entry`);
      if (stage.exit) fence(stage.exit, true, false, `${stage.id}.exit`);
    }
    for (const [side, box] of Object.entries(l8PlazaGates)) fence(box, true, false, `plaza.${side}`);
    l8ConnectorGates.forEach((box, i) => fence(box, true, false, `connector.${i}`));
    fence(l8EncounterGates.elephant, true, false, 'elephant');
    fence(l8EncounterGates.elephantEntry, true, false, 'elephantEntry');
    fence(l8EncounterGates.elephantExit, true, false, 'elephantExit');
    fence({ x: 0, z: -86, halfX: 2.7, halfZ: 0.4 }, true, false, 'perimeter.0');
    fence({ x: 0, z: 86, halfX: 2.7, halfZ: 0.4 }, true, false, 'perimeter.1');
    fence({ x: -116, z: 0, halfX: 0.4, halfZ: 2.7 }, true, false, 'perimeter.2');
    // The east service gate has its own articulated leaves in the baked district.
    const material = materials.fromVertexColors('keeper-door');
    if (__QA_HOOKS__) {
      // These instanced bars are outside the district's cutaway batches.
      // Clear her silhouette in Game too. Only Behind needs the extra near-lens fade.
      const keep = positionView.z.negate().smoothstep(0.72, 1.65).greaterThan(screenNoise());
      material.maskNode = this.behind.lessThan(0.5).or(keep).and(seeThroughKeep(undefined, false, normalWorldGeometry));
    }
    this.mesh = new InstancedMesh(this.geometry, material, this.bays.length);
    this.mesh.userData.scenery = 'metal';
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.add(this.mesh);
    this.update();
  }
  update(behind = false): void {
    this.behind.value = behind ? 1 : 0;
    const arenas = l8Of(this.world.systems.missions)?.state.arenas;
    const closed = !arenas || l8Route.some(stage => stage.id !== 'elephant' && arenas.find(a => a.id === stage.id)?.phase !== 3);
    const finalApproachOpen = !!arenas && arenas.filter(a => a.id !== 'elephant').every(a => a.phase === 3);
    const eastBreakAt = l8Of(this.world.systems.missions)?.state.perimeterGateBreaks?.[3];
    const eastBreachOpen = eastBreakAt != null && this.world.tick >= eastBreakAt;
    const ctx = l8Of(this.world.systems.missions)?.bosses.gateContext() ?? { arenas: [], sealed: false };
    // Repack only when a door changes state or a breach is moving.
    let changed = false;
    this.panels.forEach(panel => {
      const outerIndex = panel.key?.startsWith('perimeter.') ? Number(panel.key.slice('perimeter.'.length)) : -1;
      const breakAt = outerIndex >= 0 ? l8Of(this.world.systems.missions)?.state.perimeterGateBreaks?.[outerIndex] : undefined;
      const elapsed = breakAt == null ? -1 : this.world.tick - breakAt;
      const collapsing = elapsed >= 0 && elapsed < 24;
      const hidden =
        outerIndex >= 0
          ? elapsed >= 24
          : panel.key === 'elephant'
            ? !this.world.systems.missions?.state.states.breached || arenas?.find(a => a.id === 'elephant')?.phase === 3 || eastBreachOpen
            : panel.key === 'elephantEntry'
              ? finalApproachOpen && !arenas?.some(a => a.id === 'elephant' && a.phase > 0 && a.phase < 3 && a.armed)
              : panel.key === 'elephantExit'
                ? arenas?.find(a => a.id === 'elephant')?.phase === 3
                : panel.key?.startsWith('connector.')
                  ? !arenas || !l8GateClosed(panel.key, ctx) || finalApproachOpen
                  : panel.key
                    ? !arenas || !l8GateClosed(panel.key, ctx)
                    : (panel.gate && !closed) || (panel.breach && !!arenas?.some(a => a.id === 'elephant' && a.phase > 0));
      const height = hidden ? 0 : collapsing ? 1 - elapsed / 24 : 1;
      if (panel.height === height) return;
      panel.shown = !hidden;
      panel.height = height;
      changed = true;
    });
    if (changed) this.packVisibleBays();
  }

  /** Open doors must submit no triangles, including in the moon shadow pass. */
  private packVisibleBays(): void {
    let count = 0;
    this.panels.forEach((panel, index) => {
      if (!panel.height) return;
      const end = this.panels[index + 1]?.first ?? this.bays.length;
      for (let i = panel.first; i < end; i++) {
        const { p, span, rotation } = this.bays[i];
        this.poseMatrix.compose(p, rotation, this.collapseScale.set(span, panel.height, 1));
        this.mesh.setMatrixAt(count++, this.poseMatrix);
      }
    });
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }
  /** The panels stand inside the sim barrier, so she never
   * overlaps one, but a 2.8 m lattice between the camera and her chest or head hides her behind its rods. Like a vehicle hull,
   * the caller then draws her in the foreground slice with the gold contour. */
  courierOccluded(camera: Vector3, courier: { x: number; y: number; z: number }): boolean {
    for (const height of [0.35, 0.85]) {
      this.target.set(courier.x, courier.y + height, courier.z);
      const distance = camera.distanceTo(this.target);
      this.ray.origin.copy(camera);
      this.ray.direction.copy(this.target).sub(camera).normalize();
      for (const panel of this.panels)
        if (panel.shown && this.ray.intersectBox(panel.bounds, this.hit) && this.hit.distanceTo(camera) < distance) return true;
    }
    return false;
  }
  dispose(): void {
    this.geometry.dispose();
    this.mesh.dispose();
  }
}
