import { precinctPools } from './precinctFront';
import { waiting } from './commandPost';
import { footprint, type LightField } from '../../../render/LightField';
import { coachSeat } from '../../../data/vehicles';
import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  Quaternion,
  Vector3,
  Shape,
  ShapeGeometry,
} from 'three/webgpu';
import { l3Dressing } from '../layout';
import { L3_GATES } from '../LevelThreeCollapse';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { Materials } from '../../../render/Materials';
import { AssetRegistry } from '../../../render/assets/registry';
import { VehicleOccupant } from '../../../render/characters/VehicleOccupant';

type Box = { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw?: number };

const up = new Vector3(0, 1, 0);
// Lens centres, housing clearance and face size in the patrol models' local frame.
const lightBar = { x: 0.2, offset: 0.443, sedanY: 1.789, wagonY: 2.227, sx: 0.314, sy: 0.162, sz: 0.636 };
/** A faded three-piece turn arrow, worn through in two cracks, lying flat. */
function turnLaneGeometry(): ShapeGeometry {
  const piece = (points: [number, number][]) => {
    const shape = new Shape();
    shape.moveTo(...points[0]);
    for (const p of points.slice(1)) shape.lineTo(...p);
    shape.closePath();
    return shape;
  };
  const geometry = new ShapeGeometry([
    piece([
      [1.1, 0],
      [0.2, 0.75],
      [0.2, 0.28],
      [0.05, 0.28],
      [0.05, -0.28],
      [0.2, -0.28],
      [0.2, -0.75],
    ]),
    piece([
      [-0.08, 0.28],
      [-0.5, 0.24],
      [-0.48, -0.28],
      [-0.08, -0.28],
    ]),
    piece([
      [-0.62, 0.26],
      [-1.1, 0.28],
      [-1.1, -0.22],
      [-0.6, -0.28],
    ]),
  ]);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}
/**
 * E21 code-art set dressing driven by the L3 sim state: police light bars on the lit cruisers of the yard and the Boulevard
 * (alternating red/blue, a handful of instanced draws) and the striped yard gates the officers left behind pull shut behind
 * the squad. Same pattern as L2Props.
 */
export class L3Props extends Group {
  private readonly spill = [[], []] as ReturnType<typeof footprint>[][];
  private static readonly pulseTicks = 15;
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly red = new MeshBasicNodeMaterial({ color: '#ff2a1a' });
  private readonly detourGeometry: ShapeGeometry;
  private readonly m4 = new Matrix4();
  private readonly at = new Vector3();
  private readonly scaleV = new Vector3();
  private readonly turn = new Quaternion();
  private readonly bars: InstancedMesh[] = [];
  private readonly gates: InstancedMesh[] = [];
  private readonly registry: AssetRegistry;
  private readonly passengers: VehicleOccupant[] = [];
  private readonly queue: VehicleOccupant[] = [];
  constructor(
    private readonly world: SimWorld,
    private readonly materials: Materials,
    private readonly low: boolean,
  ) {
    super();
    this.name = 'l3-props';
    this.registry = new AssetRegistry(() => {}, { materials });
    const instanced = (material: MeshBasicNodeMaterial | ReturnType<Materials['get']>, boxes: Box[]) => {
      const mesh = new InstancedMesh(this.box, material, Math.max(1, boxes.length));
      mesh.count = boxes.length;
      mesh.frustumCulled = false;
      boxes.forEach((b, i) => {
        this.m4.compose(this.at.set(b.x, b.y, b.z), this.turn.setFromAxisAngle(up, b.yaw ?? 0), this.scaleV.set(b.sx, b.sy, b.sz));
        mesh.setMatrixAt(i, this.m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
      this.add(mesh);
      return mesh;
    };
    const red: Box[] = [],
      blue: Box[] = [];
    for (const d of l3Dressing)
      if (d.lit) {
        const yaw = d.yaw ?? 0;
        const ax = Math.cos(yaw);
        const az = -Math.sin(yaw);
        const { offset, sedanY, wagonY, x, sx, sy, sz } = lightBar;
        const y = d.assetId === 'veh.police-suv' ? wagonY : sedanY;
        for (const [side, list] of [[-1, red], [1, blue]] as const) {
          list.push({ x: d.x - az * side * offset + ax * x, y, z: d.z + ax * side * offset + az * x, sx, sy, sz, yaw });
        }
      }
    // Match the car's reveal mask when the courier is on the far side.
    const lens = (tint: string) => materials.fromColor('patrol-lens', new Color(tint), 7.5).seeThrough();
    this.bars.push(instanced(lens('#ff423e'), red), instanced(lens('#295fff'), blue));
    for (const [phase, lamps] of [red, blue].entries()) {
      // The visible lens and the light on uniforms and pavement share a phase.
      for (const lamp of lamps)
        this.spill[phase].push(footprint({
          position: [lamp.x, lamp.y, lamp.z],
          type: 'point',
          color: phase ? 'light_siren_blue' : 'light_siren_red',
          intensity: 46,
          range: 8.3,
          direction: [0,-1,0],
          flicker: 'none',
        }));
    }
    // Old turn-lane paint at the open cross-links: part of the street, not navigation UI (G-08 no route
    // steering). Lit like the asphalt, faded and low contrast, and worn through in two cracks; it never glows.
    this.detourGeometry = turnLaneGeometry();
    this.paintTurnLanes(materials);
    // Gate panels: white and red stripes across each yard opening, shown once the gates are shut.
    const white: Box[] = [],
      stripes: Box[] = [];
    for (const w of Object.values(L3_GATES)) {
      const along = w.halfX > w.halfZ ? 'x' : 'z',
        length = 2 * (along === 'x' ? w.halfX : w.halfZ),
        n = Math.max(2, Math.round(length / 0.8));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n - 0.5,
          list = k % 2 ? stripes : white;
        list.push({
          x: w.x + (along === 'x' ? t * length : 0),
          y: 0.85,
          z: w.z + (along === 'z' ? t * length : 0),
          sx: along === 'x' ? length / n : 0.16,
          sy: 1.1,
          sz: along === 'z' ? length / n : 0.16,
        });
      }
    }
    this.gates.push(instanced(materials.get('picketWhite'), white), instanced(this.red, stripes));
    this.update();
  }
  /** The worn turn arrows at the open cross-links (instanced, lit like the asphalt). */
  private paintTurnLanes(materials: Materials): void {
    const detours = [
      [-96, -28, 0],
      [-90, -28, Math.PI / 2],
      [-90, -14, Math.PI / 2],
      [-96, 0, 0],
      [-90, 0, Math.PI / 2],
      [-90, 14, Math.PI / 2],
      [-90, 28, 0],
      [-22, 28, 0],
      [-13.75, 28, -Math.PI / 2],
      [-13.75, 14, -Math.PI / 2],
      [-22, 0, 0],
      [-13.75, 0, -Math.PI / 2],
      [-13.75, -14, -Math.PI / 2],
      [-13.75, -28, 0],
    ];
    const worn = materials.fromColor('l3-worn-turn-paint', new Color('#868174'));
    const paint = new InstancedMesh(this.detourGeometry, worn, detours.length);
    paint.receiveShadow = true;
    for (const [i, [x, z, direction]] of detours.entries()) {
      this.m4.compose(this.at.set(x, 0.12, z), this.turn.setFromAxisAngle(this.scaleV.set(0, 1, 0), -direction), this.scaleV.set(1, 1, 1));
      paint.setMatrixAt(i, this.m4);
    }
    paint.instanceMatrix.needsUpdate = true;
    paint.frustumCulled = false;
    this.add(paint);
  }
  /** Static checkpoint passengers reuse the transport's seated civilian rigs. */
  async load(): Promise<void> {
    const models = ['npc.civilian-man-a', 'npc.civilian-woman-b', 'npc.civilian-elderly'];
    await Promise.all(
      l3Dressing
        .filter(d => d.assetId === 'veh.evac-bus')
        .map(async (d, busIndex) => {
          const bus = new Group();
          bus.name = `l3-bus-passengers-${busIndex}`;
          bus.position.set(d.x, 0, d.z);
          bus.rotation.y = d.yaw ?? 0;
          this.add(bus);
          await Promise.all(
            [-2.4, -0.6, 1.25].flatMap((x, row) =>
              [-coachSeat.window, coachSeat.window].map(async (z, side) => {
                const seat = new Group();
                seat.position.set(x, coachSeat.height, z);
                bus.add(seat);
                const passenger = await VehicleOccupant.load(
                  this.registry,
                  -1 - busIndex * 6 - row * 2 - side,
                  models[(row + side + busIndex) % models.length],
                  this.materials,
                );
                passenger.scenery = true;
                bus.add(passenger);
                passenger.pose(seat, undefined, coachSeat.fit);
                this.passengers.push(passenger);
              }),
            ),
          );
        }),
    );
    // Seated families share the same rig and material registry as the bus
    // occupants. Keep their seat indices out of the transport diagnostics.
    const facingStreet = -Math.PI / 2;
    const riders = await Promise.all(Array.from({ length: waiting.seats }, (_, i) =>
      VehicleOccupant.load(this.registry, -1 - this.passengers.length - i, models[i % models.length], this.materials, this.low),
    ));
    for (const [i, rider] of riders.entries()) {
      const seat = new Group();
      this.add(seat);
      seat.position.set(waiting.centreX + (i - (waiting.seats - 1) / 2) * waiting.step, waiting.hipY, waiting.front + waiting.inset);
      seat.rotation.y = facingStreet + (i % 2 ? 0.17 : -0.17);
      rider.scenery = true;
      this.add(rider);
      rider.pose(seat, undefined, waiting.fit);
      this.queue.push(rider);
    }
  }
  /** QA view of the static checkpoint passengers (GameView.diagnostics().levels). */
  diagnostics() {
    return { passengers: this.passengers };
  }
  fieldLights(field?: LightField): void {
    if (!field?.active) return;
    for (const pool of precinctPools) field.push(pool);
    for (const pool of this.spill[this.phase]) field.push(pool);
  }
  private get phase() {
    return Math.floor(this.world.tick / L3Props.pulseTicks) % 2;
  }
  update(): void {
    const s = this.world.systems.missions?.state.l3;
    const phase = this.phase;
    this.bars[0].visible = phase === 0;
    this.bars[1].visible = phase === 1;
    const nearBoarding = (this.world.entities.get(1)?.transform.x ?? 0) > waiting.centreX - 40;
    if (nearBoarding) {
      const seconds = this.world.tick / 60;
      for (const rider of this.passengers) rider.express(seconds, false);
      for (const [index, rider] of this.queue.entries()) {
        // Each pair trades the speaking role while both keep their seated gaze.
        rider.express(seconds, Math.floor(seconds / 2 + index) % 2 === 0);
        rider.speak(seconds, this.queue[index ^ 1]);
      }
    }
    for (const g of this.gates) g.visible = !!s?.gatesClosedAt;
  }
  dispose(): void {
    for (const passenger of this.queue) passenger.dispose();
    for (const passenger of this.passengers) passenger.dispose();
    this.registry.dispose();
    this.box.dispose();
    this.red.dispose();
    this.detourGeometry.dispose();
  }
}
