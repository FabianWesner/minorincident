import { assetView } from '../../assets/viewTraits';
import { facadeSignOfAsset } from '../../data/facadeSigns';
/** Authored district mechanisms: doors, gun mounts, rotating machinery, sign visibility and window power. */
import { Matrix4, Vector3, Mesh, type Object3D, type Material } from 'three/webgpu';
import { attribute, luminance, uniform } from 'three/tsl';
import { spinNodes } from '../../data/spinNodes';
import { buildingDoors, doorwayOf, doorZone, doorSwingS } from '../../data/buildingDoors';
import { vehicleDoors, vehicleDoorTicks, vehicleLeaves } from '../../data/vehicleDoors';
import { doorPlane } from '../../sim/vehicles/climbIn';
import type { Materials } from '../Materials';
import type { DistrictParts, LodBatch } from './DistrictBuild';
import type { EntitySnapshot } from '../../sim/world/types';

/** Living, shown people (courier, pedestrians, story actors, infected) for the automatic street doors. */
export function* doorBodies(entities: Iterable<EntitySnapshot>): Generator<{ x: number; z: number }> {
  for (const e of entities)
    // An actor waiting for a free spot still walks through the door in the picture.
    if (!(e.pendingAdmission ? e.pendingAdmission.hidden : e.hidden) && e.health.current > 0 && (e.id === 1 || e.civilian || e.infected)) yield e.transform;
}
export class DistrictMechanisms {
  constructor(
    private readonly parts: DistrictParts,
    private readonly materials: Materials,
    private readonly seconds: () => number,
  ) {}
  private readonly machineGunPoint = new Vector3();
  private readonly machineGunHeading = new Vector3();
  private readonly machineGunInverse = new Matrix4();
  /** HMG nests retain their authored gun/muzzle hierarchy so shots rotate the
   * actual barrel and originate at its socket, including every nested transform. */
  machineGunState() {
    return this.parts.machineGuns.map(n => ({
      muzzle: n.muzzle.getWorldPosition(new Vector3()).toArray(),
      gun: n.gun.getWorldPosition(new Vector3()).toArray(),
    }));
  }
  aimMachineGun(at: { x: number; z: number }, direction: { x: number; z: number }): Vector3 | null {
    let nest: (typeof this.parts.machineGuns)[number] | undefined,
      distance = Infinity;
    for (const candidate of this.parts.machineGuns) {
      const p = candidate.root.getWorldPosition(this.machineGunPoint),
        d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < distance) {
        nest = candidate;
        distance = d;
      }
    }
    if (!nest || distance > 3) return null;
    nest.root.updateWorldMatrix(true, true);
    const heading = this.machineGunHeading
      .set(direction.x, 0, direction.z)
      .transformDirection(this.machineGunInverse.copy(nest.gun.parent!.matrixWorld).invert());
    nest.gun.rotation.y = -Math.atan2(heading.z, heading.x);
    nest.root.updateWorldMatrix(true, true);
    return nest.muzzle.getWorldPosition(new Vector3());
  }
  private readonly doorOpen = new Map<Object3D, { entry: LodBatch; k: number; applied: number; way: ReturnType<typeof doorwayOf> }>();
  /**
   * Buildings with animated street doors (src/data/buildingDoors.ts) swing their leaves open while someone stands in or
   * walks up to the doorway and close behind them.
   * `held` doors (SimWorld.doors: a threshold point, e.g. a house the residents come out of) stay open. Each
   * placement swings on its own (several houses share one batch).
   */
  updateDoors(bodies: Iterable<{ x: number; z: number }>, held: Iterable<{ x: number; z: number }> = []): void {
    const seconds = this.seconds();
    held = [...held];
    this.vehicleDoors(held, seconds);
    const doored = this.parts.lodBatches.filter(entry => buildingDoors[entry.id]?.leaves.length);
    if (!doored.length) return;
    const list = [...bodies],
      holds = [...held];
    for (const entry of doored) {
      const def = buildingDoors[entry.id];
      for (const ref of entry.refs) {
        // Authored building placements do not move; only their leaf instance buffers do.
        let state = this.doorOpen.get(ref);
        if (!state) {
          const way = doorwayOf(
            {
              assetId: entry.id,
              position: [ref.position.x, ref.position.y, ref.position.z],
              yaw: 2 * Math.atan2(ref.quaternion.y, ref.quaternion.w),
              scale: [ref.scale.x, ref.scale.y, ref.scale.z],
            },
            entry.origin,
          );
          this.doorOpen.set(ref, (state = { entry, k: 0, applied: -1, way }));
        }
        const way = state.way;
        // Scripted single leaves sweep the full aperture width; reserve body clearance before allowing them to close.
        const open =
          !!way &&
          (holds.some(h => Math.hypot(h.x - way.centre.x, h.z - way.centre.z) < 1) ||
            list.some(
              b =>
                !def.onCue &&
                doorZone(way, b) &&
                (!def.scripted || (b.x - way.centre.x) * way.out.x + (b.z - way.centre.z) * way.out.z < way.width + 0.35),
            ));
        state.k = Math.max(0, Math.min(1, state.k + ((open ? 1 : -1) * seconds) / doorSwingS));
        const eased = state.k * state.k * (3 - 2 * state.k);
        if (state.applied === eased) continue;
        state.applied = eased;
        for (const group of [entry.hero, entry.near, entry.far])
          for (const leaf of def.leaves) {
            const closed = leaf.closed ?? 0;
            group.pose(leaf.node, closed + (leaf.open - closed) * eased, ref);
          }
      }
    }
  }
  /** Vehicles that stand there as part of the place: only a story opens their doors. */
  private vehicleDoors(held: Iterable<{ x: number; z: number }>, seconds: number): void {
    const holds = [...held];
    for (const entry of this.parts.lodBatches) {
      if (!vehicleDoors[entry.id]?.leaves) continue;
      for (const ref of entry.refs) {
        const was = (ref.userData.vehicleDoorK as number | undefined) ?? 0;
        if (!was && !holds.length) continue;
        const [x, z] = [ref.position.x + entry.origin[0], ref.position.z + entry.origin[1]],
          door = doorPlane(entry.id, { x, z, yaw: 2 * Math.atan2(ref.quaternion.y, ref.quaternion.w) }),
          open = holds.some(h => Math.hypot(h.x - door.x, h.z - door.z) < 0.5);
        const k = Math.max(0, Math.min(1, was + ((open ? 1 : -1) * seconds * 60) / vehicleDoorTicks));
        if (k === was) continue;
        ref.userData.vehicleDoorK = k;
        for (const { node, yaw, ...shift } of vehicleLeaves(entry.id, k * k * (3 - 2 * k)))
          for (const group of [entry.hero, entry.near, entry.far]) group.pose(node, yaw, ref, 'y', shift);
      }
    }
  }
  /** The checkpoint can stream in after the mission first raises its arm; cache on each placement. */
  updateBoomGates(open: number): void {
    for (const entry of this.parts.lodBatches)
      if (assetView(entry.id)?.mechanism === 'boom-gate')
        for (const ref of entry.refs) {
          if (ref.userData.boomGatePose === open) continue;
          ref.userData.boomGatePose = open;
          for (const group of [entry.hero, entry.near, entry.far]) group.pose('gateArm', (Math.PI / 2) * open, ref, 'x');
        }
  }
  doorState(): { assetId: string; position: [number, number, number]; open: number }[] {
    return [...this.doorOpen].map(([ref, state]) => ({
      assetId: state.entry.id,
      position: [ref.position.x + state.entry.origin[0], ref.position.y, ref.position.z + state.entry.origin[1]] as [
        number,
        number,
        number,
      ],
      open: state.k,
    }));
  }
  private spinActive = false;
  private spinLevel = 0;
  private readonly spinAngles = new Map<string, number>();
  /** Machinery running (a level's finale) or idle: fans, turbine rotors and valve wheels pick their rate from this. */
  setMachineryActive(on: boolean): void {
    this.spinActive = on;
  }
  /** Scene Lab reads the same rotation nodes that are written to the rendered batches. */
  machineryProbe() {
    return { active: this.spinActive, level: this.spinLevel, angles: Object.fromEntries(this.spinAngles) };
  }
  /** One shared angle per rotation node, written only into that node's split batch (no extra draw calls per placement). */
  updateSpin(seconds: number): void {
    this.spinLevel += (+this.spinActive - this.spinLevel) * (1 - Math.exp(-1.2 * seconds));
    for (const entry of this.parts.lodBatches) {
      const nodes = spinNodes[entry.id];
      if (!nodes || !entry.refs.length) continue;
      for (const spin of nodes) {
        const key = `${entry.id}/${spin.node}`;
        const rate = spin.idle + (spin.active - spin.idle) * this.spinLevel;
        if (rate < 1e-4 && this.spinAngles.has(key)) continue;
        const angle = ((this.spinAngles.get(key) ?? 0) + rate * seconds) % (Math.PI * 2);
        this.spinAngles.set(key, angle);
        for (const group of [entry.hero, entry.near, entry.far]) group.pose(spin.node, angle, undefined, spin.axis);
      }
    }
  }
  updateSigns(overview: boolean): void {
    for (const batch of this.parts.signBatches) {
      const flags = batch.supports
        .map(support =>
          !overview &&
          this.parts.lodBatches.some(
            entry =>
              entry.id === support.asset &&
              entry.origin[0] === batch.origin[0] &&
              entry.origin[1] === batch.origin[1] &&
              [entry.hero, entry.near, entry.far].some(
                lod =>
                  lod.visible &&
                  !lod.userData.placeholder &&
                  (!facadeSignOfAsset(support.asset)?.lod2Board ||
                    lod === entry.far ||
                    (lod === entry.hero && entry.heroShown === 'lod2') ||
                    (lod === entry.near && !entry.nearLoaded)) &&
                  lod.references.some(
                    ref =>
                      !ref.userData.occluder &&
                      !ref.userData.lensOccluder &&
                      ref.position.distanceToSquared(this.signPosition.fromArray(support.position)) < 0.0001,
                  ),
              ),
          )
            ? '1'
            : '0',
        )
        .join('');
      if (batch.visible === flags) continue;
      batch.visible = flags;
      const indices: number[] = [];
      for (let i = 0; i < flags.length; i++) if (flags[i] === '1') indices.push(...batch.indicesBySign[i]);
      const index = batch.geometry.getIndex()!;
      index.array.set(indices);
      index.needsUpdate = true;
      batch.geometry.setDrawRange(0, indices.length);
    }
  }
  private readonly signPosition = new Vector3();
  private marketDoorK: number | null = null;
  /**
   * Grove Market doors (kit.market-doors): both glazed leaves swing 100 degrees outward when the
   * firefighters force the doors. The target follows the mission state every frame, so the open pose survives the checkpoint,
   * a restore and a reload (the first call jumps to the target instead of animating); changes ease over 0.45 s.
   */
  marketDoors(open: boolean, instant = false): void {
    const target = open ? 1 : 0,
      from = this.marketDoorK ?? target;
    const k =
      instant || this.marketDoorK === null
        ? target
        : from + Math.sign(target - from) * Math.min(Math.abs(target - from), this.seconds() / 0.45);
    this.marketDoorK = k;
    const eased = 1 - (1 - k) * (1 - k);
    for (const entry of this.parts.lodBatches)
      if (assetView(entry.id)?.mechanism === 'swing-doors')
        for (const ref of entry.refs) {
          if (ref.userData.marketDoorPose === eased) continue;
          ref.userData.marketDoorPose = eased;
          for (const group of [entry.hero, entry.near, entry.far]) {
            group.pose('marketLeafL', 1.75 * eased, ref);
            group.pose('marketLeafR', -1.75 * eased, ref);
          }
        }
  }
  /** Scene Lab door gate: the current openness (0 closed, 1 open) of the market doors, null before the first update. */
  marketDoorOpenness(): number | null {
    return this.marketDoorK;
  }
  /** Scene Lab door gate: every market door placement with its pose and leaf batches. */
  marketDoorPlacements(): { pose: number | null; leaves: string[] }[] {
    return this.parts.lodBatches
      .filter(e => assetView(e.id)?.mechanism === 'swing-doors')
      .flatMap(e => e.refs.map(ref => ({ pose: ref.userData.marketDoorPose ?? null, leaves: e.hero.doors })));
  }
  /** The exit streams in late; every new placement must receive its current pose. */
  northgate(closed: boolean): void {
    for (const e of this.parts.lodBatches)
      if (assetView(e.id)?.mechanism === 'gate-leaf')
        for (const ref of e.refs) {
          if (ref.userData.northgateClosed === closed) continue;
          ref.userData.northgateClosed = closed;
          for (const b of [e.hero, e.near, e.far]) b.pose('exitGate', closed ? 0 : Math.PI * 0.55, ref);
        }
  }
  private readonly circuitMaterials = new Map<string, { material: Material; power: { value: number } }>();
  /** Power circuits by asset (a level running its own mains and emergency lights): lit windows of every asset follow
   * `on(assetId)`. One resident shader per light group; power changes only its uniform. */
  powerCircuits(on: (assetId: string) => boolean): void {
    for (const entry of this.parts.lodBatches) {
      const lit = on(entry.id);
      entry.lit = lit;
      let state = this.circuitMaterials.get(entry.id);
      for (const batch of [entry.hero, entry.near, entry.far])
        batch.traverse(node => {
          if (!(node instanceof Mesh) || node.name !== 'window-light') return;
          if (!state) {
            const power = uniform(lit ? 1 : 0),
              base = this.materials.sample(attribute('_palette', 'float'));
            const glow = base.div(luminance(base).max(0.001)).mul(2).mul(power);
            const material = this.materials.shaded(base.mul(power.oneMinus().mul(0.08)), glow).seeThrough();
            material.name = 'emi_static-windows';
            state = { material, power };
            this.circuitMaterials.set(entry.id, state);
          }
          if (node.material !== state.material) node.material = state.material;
        });
      if (state) state.power.value = lit ? 1 : 0;
    }
  }
  dispose(): void {
    for (const { material } of this.circuitMaterials.values()) material.dispose();
    this.circuitMaterials.clear();
  }
}
