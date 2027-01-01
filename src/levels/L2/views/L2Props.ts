import { marketFronts, windowBays } from './shopDisplays';
import { footprint, type FieldLight, type LightField } from '../../../render/LightField';
import {
  AdditiveBlending,
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three/webgpu';
import { viewProbes } from '../../../presentation/ViewQa';
import { stationApronY, l2, l2Anchors, l2Beacons, l2Station, l2WeaponPickup } from '../data';
import { l2Dressing } from '../layout';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { Materials } from '../../../render/Materials';
import { paint } from '../../../render/district/signCanvas';
import { gatePanel } from './gatePanel';
import { dutyBoard } from './rescuePaving';
import type { LevelViewHost, StagedCourier } from '../../../render/levelView';
import { axeEdge, axeHead, axeRackParts, axeRackX } from './axeRack';
import { L2RescueProps } from './L2RescueProps';
import { markerSurfaceY } from '../../../render/ObjectiveMarker';
import { objectiveRingRadius } from '../../../presentation/markerAnchor';

type Box = { x: number; y: number; z: number; sx: number; sy: number; sz: number };
type Instanced = (material: MeshBasicNodeMaterial | ReturnType<Materials['get']>, count: number) => InstancedMesh;
const pulseTicks = 15;
const beaconHeightM = 3.3;

/** The red domes face the apron. Keep the warm reflected cone off the parked cab. */
function beaconSpill(x: number, z: number) {
  return footprint({
    type: 'spot',
    color: 'light_fire',
    range: 5,
    angle: 54,
    intensity: 10,
    position: [x, beaconHeightM, z],
    direction: [Math.cos(l2Station.yaw), -1, -Math.sin(l2Station.yaw)],
    flicker: 'none',
  });
}

function spill(x: number, y: number, z: number, blue = false) {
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

/** The lamps and their spill share the same world positions and visible phase. */
export class L2Props extends Group {
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly red = new MeshBasicNodeMaterial({ color: '#ff2a1a' });
  private readonly blue = new MeshBasicNodeMaterial({ color: '#2f6bff' });
  private readonly glass = new MeshBasicNodeMaterial({ color: '#cfe8f2' });
  private readonly m4 = new Matrix4();
  private readonly at = new Vector3();
  private readonly scaleV = new Vector3();
  private readonly turn = new Quaternion();
  /** Alarm beacons on the station front (station-local x 1.7, see l2Beacons): housing, red dome with a bright lens, rotating flare fan. */
  private readonly beacons: { root: Group; dome: Mesh; fan: Group; light: FieldLight }[] = [];
  private readonly beaconGeo = {
    housing: new CylinderGeometry(0.2, 0.24, 0.14, 14),
    dome: new SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    fan: new CircleGeometry(3.4, 14, 0, 0.5).rotateX(-Math.PI / 2),
    lens: new SphereGeometry(0.09, 8, 6),
  };
  private readonly beaconMat = {
    housing: new MeshBasicNodeMaterial({ color: '#2a2a2e' }),
    lens: new MeshBasicNodeMaterial({ color: '#ffd2c4' }),
    dome: new MeshBasicNodeMaterial({ color: '#ff3a24' }),
    glow: new MeshBasicNodeMaterial({
      color: '#ff2a1a',
      transparent: true,
      opacity: 0.16,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }),
  };
  private readonly bars: { mesh: InstancedMesh; boxes: Box[]; lights: FieldLight[] }[] = [];
  /** Per gate: open and closed offsets of its panel. */
  private readonly gates: { mesh: Mesh; open: [number, number]; closed: [number, number] }[] = [];
  private readonly axe = new Group();
  private readonly tool = new Group();
  private readonly markerAxe = new Group();
  private closeAxe?: Group;
  private takingAt?: number;
  private taken = false;
  pickup?: StagedCourier;
  private readonly shopGlass = new MeshBasicNodeMaterial({ color: '#a9d4e6', transparent: true, opacity: 0.08, depthWrite: false });
  /** The optional rack keeps its item frame and ground ring while boarding owns the main objective marker. */
  private readonly glint = new Group();
  private readonly axeRing = new Mesh(
    new TorusGeometry(objectiveRingRadius - 0.05, 0.05, 6, 24),
    new MeshBasicNodeMaterial({ color: '#ffcf77', depthTest: true, depthWrite: false, toneMapped: false, fog: false }),
  );
  private readonly gold = new MeshBasicNodeMaterial({
    color: '#ffe02b',
    transparent: true,
    opacity: 0.55,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  private readonly board = new MeshBasicNodeMaterial({ map: paint(600, 520, dutyBoard) });
  private readonly frame = new MeshBasicNodeMaterial({ color: '#e9dfc4' });
  private readonly haft = new MeshBasicNodeMaterial({ color: '#c98a4b' });
  readonly rescue: L2RescueProps;
  private readonly world: SimWorld;
  constructor(
    private readonly host: LevelViewHost,
    materials: Materials,
  ) {
    super();
    this.name = 'l2-props';
    this.world = host.world;
    this.rescue = new L2RescueProps(host.world);
    this.add(this.rescue);
    const instanced = (material: MeshBasicNodeMaterial | ReturnType<Materials['get']>, count: number) => {
      const mesh = new InstancedMesh(this.box, material, Math.max(1, count));
      mesh.count = count;
      mesh.frustumCulled = false;
      this.add(mesh);
      return mesh;
    };
    this.buildBeacons();
    this.lightBars(instanced);
    this.axeRack(host.world);
    this.marketGlass(instanced);
    this.checkpointGates(materials);
    this.brokenWindows(instanced, materials);
    this.update();
  }
  // In the station frame (local +x out of the bays), so they follow the restored Fire Station 3 frame.
  private buildBeacons(): void {
    for (const [bx, bz] of l2Beacons) {
      const root = new Group();
      root.position.set(bx, beaconHeightM, bz);
      root.rotation.y = l2Station.yaw;
      root.visible = false;
      const housing = new Mesh(this.beaconGeo.housing, this.beaconMat.housing);
      housing.rotation.z = Math.PI / 2;
      housing.position.x = 0.08;
      const bracket = new Mesh(this.box, this.beaconMat.housing);
      bracket.scale.set(0.22, 0.1, 0.1);
      bracket.position.set(-0.1, 0, 0);
      const dome = new Mesh(this.beaconGeo.dome, this.beaconMat.dome);
      dome.rotation.z = -Math.PI / 2;
      dome.position.x = 0.15;
      const fan = new Group();
      fan.position.x = 0.15;
      for (const a of [0, Math.PI]) {
        const f = new Mesh(this.beaconGeo.fan, this.beaconMat.glow);
        f.rotation.y = a;
        fan.add(f);
      }
      const lens = new Mesh(this.beaconGeo.lens, this.beaconMat.lens);
      lens.position.x = 0.2;
      root.add(housing, bracket, dome, lens, fan);
      this.add(root);
      this.beacons.push({ root, dome, fan, light: beaconSpill(bx, bz) });
    }
  }
  // Light bars on every lit police car / ambulance of the dressing and the checkpoint: red and blue halves.
  private lightBars(instanced: Instanced): void {
    const red: Box[] = [],
      blue: Box[] = [];
    for (const d of l2Dressing)
      if (d.lit) {
        const ax = Math.cos(d.yaw ?? 0),
          az = -Math.sin(d.yaw ?? 0),
          y = d.assetId === 'veh.police-suv' || d.assetId === 'veh.ambulance' ? 2.2 : 1.75;
        for (const [side, list] of [
          [-1, red],
          [1, blue],
        ] as const)
          list.push({ x: d.x - az * side * 0.35 + ax * 0.2, y, z: d.z + ax * side * 0.35 + az * 0.2, sx: 0.3, sy: 0.14, sz: 0.3 });
      }
    for (const [material, boxes] of [
      [this.red, red],
      [this.blue, blue],
    ] as const) {
      const lights = boxes.map(({ x, y, z }) => spill(x, y, z, material === this.blue));
      this.bars.push({ mesh: instanced(material, boxes.length), boxes, lights });
    }
  }

  fieldLights(field?: LightField): void {
    if (!field?.active) return;
    for (const bar of this.bars) if (bar.mesh.visible) for (const light of bar.lights) field.push(light);
    for (const beacon of this.beacons) if (beacon.root.visible) field.push(beacon.light);
  }
  // The fire axe on its rack, mounted on the station front facing the street: a dark board with a pale frame, a wooden
  // haft and a big red head so it reads at game-camera size. Unlit colours (the bay is dark). The whole tool lifts off together.
  // Built in the station frame (local +x out of the bays) at the stand-to-interact anchor, so it follows the station.
  // The ring sits on the authored anchor's ground (Scene Lab has no mission).
  private axeRack(world: SimWorld): void {
    const [rx, rz] = l2Anchors['l2-axe-rack'];
    for (const g of [this.axe, this.glint]) {
      g.position.set(rx, 0, rz);
      g.rotation.y = l2Station.yaw;
    }
    this.axeRing.rotation.x = Math.PI / 2;
    this.axeRing.renderOrder = 94;
    this.axeRing.position.set(rx, markerSurfaceY(world, { x: rx, z: rz, y: stationApronY }) + 0.08, rz);
    this.add(this.axeRing);
    const materials = { frame: this.frame, board: this.board, haft: this.haft, head: this.red, edge: this.frame },
      shapes = { head: axeHead(), edge: axeEdge() };
    for (const { part, size, at } of axeRackParts) {
      const m = new Mesh(part === 'head' || part === 'edge' ? shapes[part] : this.box, materials[part]);
      m.scale.set(...size);
      m.position.set(...at);
      (part === 'frame' || part === 'board' ? this.axe : this.markerAxe).add(m);
    }
    // Only the border draws through foreground props, keeping the axe itself legible inside it.
    for (const [y, z, height, width] of [
      [0.675, 0, 0.08, 1.95],
      [2.425, 0, 0.08, 1.95],
      [1.55, -0.975, 1.75, 0.08],
      [1.55, 0.975, 1.75, 0.08],
    ]) {
      const glow = new Mesh(this.box, this.gold);
      glow.renderOrder = 94;
      glow.scale.set(0.05, height, width);
      glow.position.set(axeRackX - 0.02, y, z);
      this.glint.add(glow);
    }
    this.add(this.glint);
    this.tool.add(this.markerAxe);
    this.axe.add(this.tool);
    this.add(this.axe);
  }
  // The shopfront batch owns the masonry and jambs. Only the glass needs
  // a translucent draw. Keep both moving doors separate from the fixed panes.
  private marketGlass(instanced: Instanced): void {
    const glassHeightM = 2.1,
      sillM = 1;
    const panes: Box[] = [];
    for (const front of marketFronts) {
      const { x, z, east } = front;
      for (const [a, b] of windowBays(front)) {
        const centre = (a + b) / 2,
          width = b - a;
        panes.push({
          x: x + (east ? 0 : centre),
          y: sillM + glassHeightM / 2,
          z: z + (east ? centre : 0),
          sx: east ? 0.2 : width,
          sy: glassHeightM,
          sz: east ? width : 0.2,
        });
      }
    }
    const glass = instanced(this.shopGlass, panes.length);
    this.place(glass, panes);
    glass.frustumCulled = true;
  }
  private checkpointGates(materials: Materials): void {
    const [z0, z1] = l2.checkpoint.gateZ,
      x = l2.checkpoint.gateX;
    const material = materials.fromVertexColors('rescue:panels');
    const panel = (length: number, yaw: number, open: [number, number], closed: [number, number]) => {
      const mesh = new Mesh(gatePanel(length), material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.rotation.y = yaw;
      mesh.position.set(open[0], 0, open[1]);
      this.gates.push({ mesh, open, closed });
      this.add(mesh);
    };
    panel(z1 - z0 - 2.4, Math.PI / 2, [x - 0.2, z1 + 4.6], [x, (z0 + z1) / 2]);
    panel(3.4, 0, [79.75, 37.4], [81.9, 35.05]);
  }
  // Broken windows: a dark pane on the facade and pale glass shards on the pavement in front of it.
  private brokenWindows(instanced: Instanced, materials: Materials): void {
    const panes: Box[] = [],
      shards: Box[] = [];
    for (const d of l2Dressing)
      if (d.kind === 'broken-window') {
        const out = d.yaw ? -1 : 1;
        panes.push({ x: d.x, y: 1.3, z: d.z - out * 0.8, sx: 1.3, sy: 0.9, sz: 0.06 });
        for (let k = 0; k < 6; k++)
          shards.push({
            x: d.x + Math.sin(k * 2.3) * 0.7,
            y: 0.03,
            z: d.z + out * (0.3 + (k % 3) * 0.25),
            sx: 0.18 + (k % 2) * 0.1,
            sy: 0.02,
            sz: 0.12,
          });
      }
    const paneMesh = instanced(materials.get('uiDark'), panes.length);
    paneMesh.name = 'l2-broken-window-panes';
    this.place(paneMesh, panes);
    this.place(instanced(this.glass, shards.length), shards);
    for (const { mesh, boxes } of this.bars) this.place(mesh, boxes);
  }
  private place(mesh: InstancedMesh, boxes: Box[]): void {
    boxes.forEach((b, i) => {
      this.m4.compose(this.at.set(b.x, b.y, b.z), this.turn.identity(), this.scaleV.set(b.sx, b.sy, b.sz));
      mesh.setMatrixAt(i, this.m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  /** The interaction may finish immediately on a key press. Give both paths
   * the same reach and lift, without delaying the grant or locking input. */
  private liftAxe(taken: boolean): void {
    const { host } = this;
    const eyes = __QA_HOOKS__ && !!viewProbes.figures && !!host.view.eye;
    // The game-size marker has an oversized haft. Use the actual weapon at arm's length.
    if (eyes && !taken && !this.closeAxe) {
      const model = host.actions()?.copyOf(l2WeaponPickup);
      if (model) {
        this.closeAxe = new Group().add(model);
        // Hang it by the right grip, shaft upwards, blade along the board.
        this.closeAxe.rotation.set(0, Math.PI / 2, Math.PI / 2, 'YZX');
        this.closeAxe.position.set(axeRackX + 0.16, 1.49, 0.38);
        this.tool.add(this.closeAxe);
      }
    }
    if (this.closeAxe) this.closeAxe.visible = eyes;
    this.markerAxe.visible = !this.closeAxe?.visible;
    const { tick } = this.world,
      step = this.world.systems.missions?.state.steps.axe,
      player = this.world.entities.get(1)!;
    const active = !!step?.interaction && (!taken || !this.taken);
    if (active) this.takingAt ??= tick - step.interaction + 1;
    this.taken = taken;
    this.pickup = undefined;
    this.tool.visible = !taken;
    this.tool.position.set(0, eyes ? -0.085 : 0, 0);
    if (this.takingAt === undefined) return;
    const t = tick - this.takingAt,
      { x, z } = player.transform,
      haft = this.axe.localToWorld(new Vector3(axeRackX + 0.16, 0, 0.38));
    if (
      (!taken && !active) || t < 0 || t >= 50 || !player.survivor || player.health.current <= 0 ||
      Math.hypot(x - this.axe.position.x, z - this.axe.position.z) > 1.65
    ) {
      this.takingAt = undefined;
      return;
    }
    const ease = (start: number, end: number) => {
      const u = Math.max(0, Math.min(1, (t - start) / (end - start)));
      return u * u * (3 - 2 * u);
    };
    const reach = ease(0, 18) * (1 - ease(eyes ? 40 : 34, 50)),
      lift = ease(19, 27),
      pull = ease(23, 35);
    // Keep the rack model in both hands until the grant, even on an immediate key press; then it is her own, in the same picture.
    const equipped = taken && t >= 35;
    if (eyes) this.tool.position.set(0.055 * pull, this.tool.position.y + 0.048 * lift - 0.01 * pull, 0);
    else this.tool.position.set(0.25 * pull, 0.18 * lift - 0.1 * pull, 0);
    this.tool.visible = eyes || !equipped;
    const centre = this.tool.localToWorld(new Vector3(axeRackX + 0.16, 1.42, 0.38));
    const stand = eyes ? 0.305 : 0.5;
    this.pickup = {
      pose: player.survivor,
      stowed: !equipped,
      gives: eyes ? undefined : this.tool,
      facingYaw: l2Station.yaw + Math.PI,
      exchange: { step: {
        x: (haft.x + stand * Math.cos(l2Station.yaw) - x) * reach,
        z: (haft.z - stand * Math.sin(l2Station.yaw) - z) * reach,
        weight: reach,
      } },
      hold: eyes ? {
        tool: this.tool,
        left: { x: centre.x, y: centre.y - 0.05, z: centre.z },
        right: { x: centre.x, y: centre.y + 0.07, z: centre.z },
        weight: ease(5, 18) * (1 - ease(35, 42)),
      } : {
        left: { x: centre.x, y: centre.y + 0.13, z: centre.z },
        right: { x: centre.x, y: centre.y - 0.13, z: centre.z },
        weight: ease(5, 18) * (1 - ease(33, 40)),
        lean: 0.23 * reach * (1 - pull),
      },
    };
  }
  update(): void {
    const s = this.world.systems.missions?.state.l2,
      tick = this.world.tick;
    if (!s) return;
    this.rescue.update();
    const alarm = s.alarmAt > 0 && tick >= s.alarmAt && s.phase !== 'calm' && s.phase !== 'done';
    // Beacons only while the alarm sounds and until the truck leaves; the flare fan turns.
    const lit = alarm && s.phase !== 'ride' && s.phase !== 'arrived';
    this.beacons.forEach((b, i) => {
      b.root.visible = lit;
      if (!lit) return;
      b.fan.rotation.y = tick * 0.16 + i * 1.7;
      b.dome.scale.setScalar(Math.floor(tick / 12) % 2 ? 1.12 : 1);
    });
    // Light bars alternate red and blue every quarter second.
    const phase = Math.floor(tick / pulseTicks) % 2;
    this.bars[0].mesh.visible = phase === 0;
    this.bars[1].mesh.visible = phase === 1;
    this.liftAxe(s.axe);
    const hint = this.world.systems.missions?.state.steps.axe?.status === 'active' && !s.axe;
    this.glint.visible = hint && !this.pickup;
    this.axeRing.visible =
      hint && this.world.systems.missions?.state.phase === 'playing' && this.world.systems.missions.state.marker !== 'l2-axe-rack';
    if (hint) this.gold.opacity = 0.55 + 0.15 * Math.sin(tick * 0.1);
    const closing = s.crossedAt > 0 ? Math.min(1, (tick - s.crossedAt) / 36) : 0;
    for (const { mesh, open, closed } of this.gates) {
      mesh.position.set(open[0] + (closed[0] - open[0]) * closing, 0, open[1] + (closed[1] - open[1]) * closing);
    }
  }
  dispose(): void {
    for (const { mesh } of this.gates) mesh.geometry.dispose();
    for (const mesh of this.children) if (mesh instanceof InstancedMesh) mesh.dispose();
    for (const part of this.markerAxe.children) if (part instanceof Mesh && part.geometry !== this.box) part.geometry.dispose();
    this.rescue.dispose();
    this.axeRing.geometry.dispose();
    this.axeRing.material.dispose();
    for (const g of Object.values(this.beaconGeo)) g.dispose();
    for (const m of Object.values(this.beaconMat)) m.dispose();
    this.gold.dispose();
    this.board.map?.dispose();
    this.board.dispose();
    this.frame.dispose();
    this.shopGlass.dispose();
    this.haft.dispose();
    this.box.dispose();
    this.red.dispose();
    this.blue.dispose();
    this.glass.dispose();
  }
}
