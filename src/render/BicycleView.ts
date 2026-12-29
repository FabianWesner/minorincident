import { BikeTransfer } from './vehicles/BikeTransfer';
import { bikeGlint, raiseMotorbikeBar } from './vehicles/bicycleTrim';
import { carton } from './actions/carriedProps';
import { devicePrompt } from '../ui/devicePrompt';
import {
  Box3,
  BoxGeometry,
  Camera,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  Quaternion,
  SphereGeometry,
  SpotLight,
  TorusGeometry,
  Vector3,
  type Object3D,
} from 'three/webgpu';
import '../render/interaction.css';
import { AssetRegistry } from './assets/registry';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { Materials } from './Materials';
import { RiderContacts } from './characters/RiderContacts';
import { tyreProfile, tyreRing, tyreHalfWidth, type Profile } from './TyreContact';
import { bicycleGeometry } from '../data/bicycleGeometry';
import { bicycleHandling } from '../data/vehicles';
import { campaignTuning } from '../data/campaignTuning';

/** The delivered cargo bike is courier-sized (2.8 m); the game courier is chibi (1.4 m), so the bike is drawn at toy scale: saddle at the hips, cargo box below the rider's chest. */
const ASSET = 'veh.courier-bike',
  WHEEL_R = { F: 0.335, R: 0.405 },
  SCALE = bicycleGeometry.scale;
const AXLE = new Vector3(0, 0, 1);
/** A knocked-over bike tips to ~80 degrees (resting on bar end and pedal) over FALL_TICKS sim ticks. */
const FALL_ANGLE = 1.4,
  FALL_TICKS = 21;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Code placeholder with the animated-node contract (wheelF/R, handlebar, crank, pedals) until the production GLB is registered. */
function bicyclePlaceholder(): Group {
  const root = new Group();
  root.name = 'root';
  root.userData.placeholder = true;
  const mat = (color: string) => new MeshBasicNodeMaterial({ color });
  const orange = mat('#e8892b'),
    teal = mat('#27a6a0'),
    dark = mat('#22202a'),
    silver = mat('#b9c0c8');
  const part = (
    parent: Object3D,
    name: string,
    geometry: BoxGeometry | TorusGeometry,
    material: MeshBasicNodeMaterial,
    x: number,
    y: number,
    z: number,
  ) => {
    const m = new Mesh(geometry, material);
    m.name = name;
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const group = (parent: Object3D, name: string, x: number, y: number, z: number) => {
    const g = new Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  part(root, 'frame', new BoxGeometry(1.5, 0.1, 0.1), orange, 0.05, 0.55, 0);
  part(root, 'basket', new BoxGeometry(0.7, 0.4, 0.55), teal, 0.45, 0.6, 0);
  part(root, 'seat', new BoxGeometry(0.3, 0.08, 0.18), dark, -0.58, 1.12, 0);
  const handlebar = group(root, 'handlebar', 0, 1.17, 0);
  part(handlebar, 'bar', new BoxGeometry(0.08, 0.06, 0.6), dark, 0, 0, 0);
  const wheel = (name: string, x: number, r: number) => {
    const w = group(root, name, x, r, 0);
    part(w, 'tire', new TorusGeometry(r - 0.03, 0.035, 8, 24), dark, 0, 0, 0);
    for (const a of [0, Math.PI / 2]) {
      const s = part(w, 'spoke', new BoxGeometry(2 * r - 0.08, 0.02, 0.02), silver, 0, 0, 0);
      s.rotation.z = a;
    }
    return w;
  };
  wheel('wheelF', 1.03, WHEEL_R.F);
  wheel('wheelR', -0.94, WHEEL_R.R);
  const crank = group(root, 'crank', -0.1, 0.3, 0);
  part(crank, 'arm', new BoxGeometry(0.04, 0.34, 0.04), silver, 0, 0, 0);
  part(crank, 'pedalL', new BoxGeometry(0.14, 0.03, 0.08), dark, 0, 0.17, 0.12);
  part(crank, 'pedalR', new BoxGeometry(0.14, 0.03, 0.08), dark, 0, -0.17, -0.12);
  return root;
}
/** Code-built motorbike + sidecar visual until the authored LOD asset is integrated. */
function motorbikePlaceholder(): Group {
  const root = new Group();
  root.name = 'root';
  root.userData.placeholder = true;
  const mat = (color: string) => new MeshBasicNodeMaterial({ color });
  const dark = mat('#252735'),
    red = mat('#bb4437'),
    metal = mat('#aab1bb'),
    seat = mat('#392c2b');
  const part = (
    parent: Object3D,
    name: string,
    geometry: import('three').BufferGeometry,
    material: MeshBasicNodeMaterial,
    x: number,
    y: number,
    z: number,
  ) => {
    const m = new Mesh(geometry, material);
    m.name = name;
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const wheel = (name: string, x: number, z: number) => {
    const g = new Group();
    g.name = name;
    g.position.set(x, 0.36, z);
    root.add(g);
    part(g, 'tire', new TorusGeometry(0.32, 0.065, 8, 24), dark, 0, 0, 0);
    return g;
  };
  wheel('wheelF', 0.92, 0);
  wheel('wheelR', -0.72, 0);
  wheel('sidecarWheel', -0.35, 0.82);
  part(root, 'frame', new BoxGeometry(1.35, 0.12, 0.12), red, 0.02, 0.62, 0);
  part(root, 'engine', new BoxGeometry(0.46, 0.42, 0.38), metal, -0.12, 0.42, 0);
  part(root, 'tank', new CylinderGeometry(0.24, 0.31, 0.42, 12), red, 0.32, 0.81, 0).rotation.z = Math.PI / 2;
  part(root, 'seat', new BoxGeometry(0.52, 0.1, 0.3), seat, -0.43, 1.02, 0);
  const handle = new Group();
  handle.name = 'handlebar';
  handle.position.set(0.72, 1.05, 0);
  root.add(handle);
  part(handle, 'bar', new BoxGeometry(0.08, 0.06, 0.55), dark, 0, 0, 0);
  const leftGrip = new Group();
  leftGrip.name = 'grip_l';
  leftGrip.position.z = -0.25;
  handle.add(leftGrip);
  const rightGrip = new Group();
  rightGrip.name = 'grip_r';
  rightGrip.position.z = 0.25;
  handle.add(rightGrip);
  const rests = new Group();
  rests.name = 'footrests';
  rests.position.set(-0.15, 0.28, 0);
  root.add(rests);
  const footL = new Group();
  footL.name = 'pedal_l';
  footL.position.z = 0.18;
  rests.add(footL);
  const footR = new Group();
  footR.name = 'pedal_r';
  footR.position.z = -0.18;
  rests.add(footR);
  part(root, 'sidecarFrame', new BoxGeometry(0.7, 0.12, 0.1), metal, -0.32, 0.35, 0.65);
  part(root, 'sidecarTub', new BoxGeometry(0.98, 0.42, 0.72), red, -0.3, 0.58, 0.78);
  part(root, 'sidecarSeat', new BoxGeometry(0.48, 0.08, 0.46), seat, -0.28, 0.82, 0.78);
  const sidecarSeat = new Group();
  sidecarSeat.name = 'sidecar_seat';
  sidecarSeat.position.set(-0.28, 0.9, 0.78);
  root.add(sidecarSeat);
  part(root, 'exhaust', new CylinderGeometry(0.055, 0.055, 0.7, 8), metal, -0.55, 0.4, -0.26).rotation.z = Math.PI / 2;
  return root;
}
/** Hub height above the lowest tyre point when the wheel plane is rolled by `lean`: the outer shoulder of a wide tyre dips below the tread. */
const hubAbove = (profile: Profile, fallback: number, lean: number) => {
  const c = Math.cos(lean),
    s = Math.abs(Math.sin(lean));
  let best = fallback * c;
  for (const [radial, axial] of profile) best = Math.max(best, radial * c + axial * s);
  return best;
};
/** The motorbike's headlight and exhaust puff (null on the bicycle). */
function motorbikeExtras(root: Group, motorbike: boolean): { headlight: SpotLight | null; exhaustPuff: Mesh | null } {
  const headlight = motorbike ? new SpotLight('#fff0c8', 0, 16, 0.34, 0.42, 1.3) : null;
  if (headlight) {
    headlight.position.set(0.68, 0.58, 0);
    headlight.target.position.set(11, -0.08, 0);
    root.add(headlight, headlight.target);
  }
  const exhaustPuff = motorbike
    ? new Mesh(
        new SphereGeometry(0.16, 8, 6),
        new MeshBasicNodeMaterial({ color: '#aaa8a6', transparent: true, opacity: 0.4, depthWrite: false }),
      )
    : null;
  if (exhaustPuff) {
    exhaustPuff.position.set(-0.8, 0.25, -0.16);
    exhaustPuff.visible = false;
    root.add(exhaustPuff);
  }
  return { headlight, exhaustPuff };
}
/** Courier parcel that rides on the cargo box lid while she carries it (dropped in when she mounts). */
function cargoParcel(model: Object3D, lean: Group, find: (name: string) => Object3D | undefined): { top: Vector3; parcel: Group } {
  lean.updateMatrixWorld(true);
  const basket = find('cargo_box') ?? find('basket') ?? model,
    box = new Box3().setFromObject(basket),
    top = box.getCenter(new Vector3());
  top.y = box.max.y;
  // The delivered tub carries no measurable mesh under the `basket` node: fall back to its authored position (lid top ~0.85 m in model units).
  if (!Number.isFinite(top.y)) top.set(0.43 * SCALE, 0.85 * SCALE, 0);
  const lid = find('box_lid_top');
  if (lid) {
    lid.getWorldPosition(top);
    lean.worldToLocal(top);
  }
  const parcel = new Group();
  parcel.visible = false;
  parcel.add(new Mesh(carton().translate(0, 0.12, 0), new MeshBasicNodeMaterial({ vertexColors: true })));
    parcel.children[0].castShadow = true;
  lean.add(parcel);
  return { top, parcel };
}
type Bike = NonNullable<EntitySnapshot['bicycle']>;
type Presented = { x: number; y: number; z: number; yaw: number };
type Ride = ReturnType<BicycleView['presentRide']>;
interface Rig {
  rings: [Vector3[], Vector3[]];
  profiles: [Profile, Profile];
  halfWidths: [number, number];
  root: Group;
  model: Object3D;
  wheelF?: Object3D;
  wheelR?: Object3D;
  wheelSide?: Object3D;
  exhaustPuff: Mesh | null;
  handlebar?: Object3D;
  crank?: Object3D;
  pedals: Object3D[];
  lean: Group;
  seat?: Object3D;
  kickstand?: Object3D;
  headlight: SpotLight | null;
  kick: number;
  parcel: Group;
  top: Vector3;
  glint: Mesh;
  offset: number;
  wheelAngle: number;
  last: { x: number; z: number } | null;
  leanAngle: number;
  fallKey: string;
  fallLift: number;
}
/**
 * Courier bicycle (spec 5.10). Follows the authoritative bicycle entity; wheels roll with the travelled distance, the crank
 * turns with the pedal phase, the handlebar and front wheel steer, and the frame leans into turns like a toy. Uses the
 * registered `veh.courier-bike` model when it is integrated, a contract-complete code placeholder before that.
 */
export class BicycleView extends Group {
  private readonly registry: AssetRegistry;
  private readonly transfer: BikeTransfer;
  private rig: Rig | null = null;
  private loading = false;
  private disposed = false;
  constructor(
    private readonly world: SimWorld,
    materials: Materials,
    private readonly low = false,
  ) {
    super();
    this.transfer = new BikeTransfer(world.systems.districts?.districts[0]?.layout.placements);
    this.name = 'bicycle';
    this.userData.nodeBuildScope = 'vehicle';
    this.prompt.className = 'interaction-prompt bike-prompt';
    this.prompt.dataset.testid = 'bike-prompt';
    this.prompt.hidden = true;
    this.prompt.innerHTML = '<strong>Cargo bike</strong><span>Stand here or press E to ride</span>';
    document.querySelector('#game')?.append(this.prompt);
    this.registry = new AssetRegistry(() => {}, { materials });
  }
  /** Ridden bike geometry, excluding the parked interaction glint. */
  playerBounds(out: Box3): boolean {
    if (!this.rig) return false;
    out.setFromObject(this.rig.lean);
    return !out.isEmpty();
  }
  async load(): Promise<void> {
    await this.build();
    this.update();
  }
  private async build(): Promise<void> {
    if (this.rig || this.loading) return;
    this.loading = true;
    const bike = this.world.systems.vehicles?.bicycle.entity;
    let model = await this.registry.loadAsset(
      bike?.bicycle?.motorbike ? 'veh.courier-motorbike' : ASSET,
      bike?.bicycle?.motorbike && this.low ? 'lod1' : 'lod0',
    );
    if (bike?.bicycle?.motorbike && model.userData.placeholder) model = motorbikePlaceholder();
    // A missing or invalid GLB falls back to the registry's generic box: use the animated code placeholder instead.
    if (
      !bike?.bicycle?.motorbike &&
      (model.userData.placeholder || !(model.getObjectByName('wheel_front') ?? model.getObjectByName('wheelF')))
    ) {
      // A registered GLB without the rider nodes would leave the courier unseated on the box placeholder.
      if (!model.userData.placeholder) console.error(`${ASSET}: GLB lacks the rideable node contract (wheels, seat, grips, pedals)`);
      model = bicyclePlaceholder();
    }
    this.loading = false;
    if (this.disposed) return;
    const lean = new Group(),
      root = new Group();
    lean.add(model);
    root.add(lean);
    this.add(root);
    const { headlight, exhaustPuff } = motorbikeExtras(root, !!bike?.bicycle?.motorbike);
    const find = (name: string) => model.getObjectByName(name);
    const wheelF = find('wheel_front') ?? find('wheelF'),
      wheelR = find('wheel_rear') ?? find('wheelR');
    for (const w of [wheelF, wheelR]) if (w) w.rotation.order = 'YXZ';
    if (bike?.bicycle?.motorbike) raiseMotorbikeBar(model);
    model.scale.setScalar(SCALE);
    model.traverse(n => {
      if (n instanceof Mesh) {
        n.castShadow = true;
        n.receiveShadow = true;
      }
    });
    // Courier parcel that rides on the cargo box lid while she carries it (dropped in when she mounts), and a glint above the parked bike.
    const { top, parcel } = cargoParcel(model, lean, find);
    const glint = bikeGlint();
    root.add(glint);
    const seat = find('seat') ?? find('driverSeat'), saddle = new Vector3();
    if (seat) lean.worldToLocal(seat.getWorldPosition(saddle));
    const profiles: [Profile, Profile] = [tyreProfile(wheelR, SCALE), tyreProfile(wheelF, SCALE)];
    this.rig = {
      rings: [tyreRing(profiles[0], SCALE), tyreRing(profiles[1], SCALE)],
      profiles,
      halfWidths: [tyreHalfWidth(profiles[0]), tyreHalfWidth(profiles[1])],
      seat: find('seat') ?? find('driverSeat'),
      kickstand: find('kickstand'),
      headlight,
      exhaustPuff,
      kick: 0,
      parcel,
      top,
      glint,
      root,
      model,
      wheelF,
      wheelR,
      wheelSide: find('sidecar_wheel'),
      handlebar: find('handlebar'),
      crank: find('crank'),
      pedals: [find('pedalL') ?? find('pedal_l'), find('pedalR') ?? find('pedal_r')].filter((n): n is Object3D => !!n),
      lean,
      offset: -saddle.x,
      wheelAngle: 0,
      last: null,
      leanAngle: 0,
      fallKey: '',
      fallLift: 0,
    };
  }
  /** The drawn bike's root (Scene Lab presence check); null until the model is built. */
  drawnRoot(): Object3D | null {
    return this.rig?.root ?? null;
  }
  /** Rear and front wheel nodes (tyre meshes below them): Scene Lab measures the drawn tyre against the drawn ground. */
  wheelNodes(): Object3D[] {
    return this.rig ? [this.rig.wheelR, this.rig.wheelF, this.rig.wheelSide].filter((n): n is Object3D => !!n) : [];
  }
  /** World position of the saddle (the `seat` node); the rider's pelvis is placed here every frame. */
  seatWorld(out: Vector3): boolean {
    const rig = this.rig;
    if (!rig?.seat) return false;
    rig.root.updateMatrixWorld(true);
    rig.seat.getWorldPosition(out);
    return true;
  }
  /** Sidecar seating follows the drawn frame, including lean and suspension. */
  sidecarSeatWorld(out: Vector3): boolean {
    const rig = this.rig,
      seat = rig?.model.getObjectByName('sidecar_seat');
    if (!rig || !seat) return false;
    rig.root.updateMatrixWorld(true);
    seat.getWorldPosition(out);
    return true;
  }
  private readonly contacts = new RiderContacts();
  frameOrientation(out: Quaternion): boolean {
    if (!this.rig) return false;
    this.rig.root.updateMatrixWorld(true);
    this.rig.lean.getWorldQuaternion(out);
    return true;
  }
  snapshot() {
    const rig = this.rig;
    if (!rig) return null;
    rig.root.updateMatrixWorld(true);
    const wheels = [rig.wheelR, rig.wheelF].map((wheel, i) => {
      const p = wheel?.getWorldPosition(new Vector3());
      if (!p || !wheel) return null;
      // Lowest drawn tyre point: the axle's tilt is the wheel's roll; the tyre profile gives the dip of its shoulder.
      const axle = new Vector3(0, 0, 1).applyQuaternion(wheel.getWorldQuaternion(new Quaternion()));
      p.y -= hubAbove(rig.profiles[i], (i === 0 ? WHEEL_R.R : WHEEL_R.F) * SCALE, Math.asin(Math.min(1, Math.abs(axle.y))));
      return p.toArray();
    });
    return {
      position: rig.root.position.toArray(),
      orientation: rig.lean.getWorldQuaternion(new Quaternion()).toArray(),
      seat: rig.seat?.getWorldPosition(new Vector3()).toArray() ?? null,
      wheels,
    };
  }
  /** Progress of the presented saddle, including interrupted transfers. */
  get seatWeight() {
    return this.transfer.seat;
  }
  /** Side of the landing relative to the final, parked heading. */
  get parkingSide() {
    const bike = this.world.systems.vehicles?.bicycle.entity?.transform;
    const player = this.world.entities.get(1)?.transform;
    if (!bike || !player) return 0;
    return Math.sign((bike.x - player.x) * Math.sin(bike.yaw) + (bike.z - player.z) * Math.cos(bike.yaw));
  }
  private riderNodes: { handL: Object3D; handR: Object3D; footL: Object3D; footR: Object3D } | undefined;
  /** Sample the model's named attachment nodes after its crank/steer/lean update.
   * No anatomy or saddle coordinates are duplicated in the rider. */
  riderContacts(): RiderContacts | undefined {
    const rig = this.rig;
    if (!rig) return;
    if (!this.riderNodes) {
      const left = rig.model.getObjectByName('grip_l'),
        right = rig.model.getObjectByName('grip_r');
      const pedalL = rig.model.getObjectByName('pedal_l'),
        pedalR = rig.model.getObjectByName('pedal_r');
      if (!left || !right || !pedalL || !pedalR) return;
      this.riderNodes = { handL: left, handR: right, footL: pedalL, footR: pedalR };
    }
    if (!rig.seat) return;
    rig.root.updateMatrixWorld(true);
    rig.seat.getWorldPosition(this.contacts.seat);
    for (const name of ['handL', 'handR', 'footL', 'footR'] as const) this.riderNodes[name].getWorldPosition(this.contacts[name]);
    rig.lean.getWorldQuaternion(this.contacts.orientation);
    return this.contacts;
  }
  /** Authored palm contact points follow the handlebar's steering and frame lean. */
  gripsWorld(left: Vector3, right: Vector3): boolean {
    const rig = this.rig,
      l = rig?.model.getObjectByName('grip_l'),
      r = rig?.model.getObjectByName('grip_r');
    if (!rig || !l || !r) return false;
    rig.root.updateMatrixWorld(true);
    l.getWorldPosition(left);
    r.getWorldPosition(right);
    return true;
  }
  /** Drawn ground height (GameView: the district's baked roads and paving); null where it draws none. */
  ground: ((x: number, z: number) => number | null) | null = null;
  private groundAt(x: number, z: number): number {
    return this.ground?.(x, z) ?? this.world.systems.districts?.pavingHeight(x, z) ?? 0;
  }
  /** Where the bottom of a wheel of radius r rests with its hub above (x, z), rolling along (fx, fz): a circle on the drawn
   * ground, sampled along the wheel's centre line and both tyre shoulders, so it rolls up kerbs and over road paint instead
   * of stepping through them at the hub line. Leaned by `lean`, the raised shoulder clears the ground by side * sin(lean)
   * (the lowered one is covered by the frame lift). */
  private contact(x: number, z: number, fx: number, fz: number, r: number, half: number, lean: number): number {
    let hub = -Infinity;
    for (const side of [-half, 0, half])
      for (let i = -12; i <= 12; i++) {
        const d = (i / 12) * r * 0.95,
          raised = Math.max(0, side * Math.sin(lean));
        hub = Math.max(hub, this.groundAt(x + fx * d + fz * side, z + fz * d - fx * side) + Math.sqrt(r * r - d * d) - raised);
      }
    return hub - r;
  }
  private readonly ringPoint = new Vector3();
  /** Smallest height of a drawn tyre's tread above the drawn ground (null without tread points); the ring is taken before the wheel's spin, so it stays at the bottom. */
  private clearance(wheel: Object3D | undefined, ring: Vector3[]): number | null {
    if (!wheel || !ring.length) return null;
    let gap = Infinity;
    for (const local of ring) {
      const p = this.ringPoint.copy(local).applyAxisAngle(AXLE, -wheel.rotation.z).applyMatrix4(wheel.matrixWorld);
      gap = Math.min(gap, p.y - this.groundAt(p.x, p.z));
    }
    return gap;
  }
  /** Crank, steer, lean and speed step once per sim tick: present them between the last two ticks at the render alpha
   * (unsampled ticks of a multi-tick frame reconstructed linearly, as in MotionPresentation). */
  private readonly rideTicks = { tick: -1, from: { pedal: 0, steer: 0, lean: 0, speed: 0 }, to: { pedal: 0, steer: 0, lean: 0, speed: 0 } };
  private readonly rideFrame = { pedal: 0, steer: 0, lean: 0, speed: 0 };
  private presentRide(b: { pedal: number; steer: number; lean?: number; speed: number }, alpha: number) {
    const s = this.rideTicks,
      tick = this.world.tick,
      now = { pedal: b.pedal, steer: b.steer, lean: b.lean ?? 0, speed: b.speed };
    if (s.tick < 0 || tick < s.tick || tick - s.tick > 10) {
      Object.assign(s.from, now);
      Object.assign(s.to, now);
      s.tick = tick;
    } else if (tick !== s.tick) {
      const k = (tick - s.tick - 1) / (tick - s.tick);
      for (const key of ['pedal', 'steer', 'lean', 'speed'] as const) s.from[key] = s.to[key] + (now[key] - s.to[key]) * k;
      Object.assign(s.to, now);
      s.tick = tick;
    }
    const a = Math.max(0, Math.min(1, alpha));
    for (const key of ['pedal', 'steer', 'lean', 'speed'] as const) this.rideFrame[key] = lerp(s.from[key], s.to[key], a);
    return this.rideFrame;
  }
  /** Crank phase and steer as presented this frame (the rider's pedalling clip follows the drawn crank). */
  get presentedRide(): { pedal: number; steer: number } | null {
    return this.rideTicks.tick < 0 ? null : this.rideFrame;
  }
  private readonly prompt = document.createElement('div');
  private readonly projection = new Vector3();
  private readonly presented = { x: 0, y: 0, z: 0, yaw: 0 };
  private parkedPose: (Presented & {
    steer: number;
    pedal: number;
    speed: number;
    ground: SimWorld['systems']['districts'];
    sampler: BicycleView['ground'];
  }) | null = null;
  update(camera?: Camera, alpha = 1, view?: import('./View').View): void {
    const bike = this.world.systems.vehicles?.bicycle.entity;
    if (!bike?.bicycle) return;
    if (!this.rig) {
      void this.build();
      return;
    }
    // Ridden, the sim pins the bike onto the rider after physics: render it at the rider's interpolated transform.
    // The sim pins before post-physics sync. Use the same two rider ticks as the camera to avoid judder.
    const rig = this.rig,
      b = bike.bicycle,
      rider = this.world.entities.get(1)?.transform,
      from = b.mounted && rider ? this.world.previousPlayer : null,
      to = bike.transform;
    const target =
      from && rider
        ? Object.assign(this.presented, {
            x: lerp(from.x, rider.x, alpha),
            y: to.y,
            z: lerp(from.z, rider.z, alpha),
            yaw: from.yaw + Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw)) * alpha,
          })
        : to;
    const t = this.transfer.frame(target, b.mounted, this.world.tick + alpha - 1, !!b.fallen) ?? target;
    const ride = this.presentRide(b, alpha);
    const riding = b.mounted,
      cached = this.parkedPose;
    const settled =
      !riding && !this.transfer.seat && !b.fallen &&
      cached &&
      cached.x === t.x &&
      cached.y === t.y &&
      cached.z === t.z &&
      cached.yaw === t.yaw &&
      cached.steer === ride.steer &&
      cached.pedal === ride.pedal &&
      cached.speed === ride.speed &&
      cached.ground === this.world.systems.districts &&
      cached.sampler === this.ground;
    // Parked wheels have the same ground/tyre contacts until their pose changes.
    // Keep the glint and camera-facing prompt live below the cached geometry solve.
    if (!settled) this.settleBike(rig, b, t, ride, riding, alpha);
    this.bikeExtras(rig, b, riding);
    if (view?.showingFilm) {
      rig.glint.visible = false;
      this.prompt.hidden = true;
    } else this.parkedPrompt(rig, t, riding, camera, !!view?.streetLevel);
  }
  /** Parked wheels have the same ground/tyre contacts until their pose changes; otherwise solve the pose again. */
  private settleBike(rig: Rig, b: Bike, t: Presented, ride: Ride, riding: boolean, alpha: number): void {
    const contacts = this.bikeContacts(rig, b, t, ride),
      { drawn, solve, xR, rR, rF } = contacts;
    let { gR, gF, pitch } = contacts;
    // Toy feel: lean into the turn while riding.
    // Kickstand folds up while riding and is down when parked (`kickstand` node of the rebuilt model; absent on the old one).
    // Knocked over by an infected (sim `fallen`): the frame tips onto its side over ~0.35 s and lies there, kickstand up.
    const fallen = riding ? undefined : b.fallen,
      fall = fallen ? Math.min(1, Math.max(0, (this.world.tick + alpha - fallen.at) / FALL_TICKS)) : 0;
    rig.kick = riding || fallen ? lerp(rig.kick, 1, 0.2) : 0;
    if (rig.kickstand) rig.kickstand.rotation.z = (rig.kick * Math.PI) / 2;
    rig.leanAngle = riding ? ride.lean : fallen ? fallen.side * FALL_ANGLE * fall * fall : 0;
    // Rolled about the tyre contact line, the wide tyre's shoulder dips below the road: lift the frame by that dip
    // (no pedal bob: the wheels stay on the ground and the rider's own ride clip carries the stroke).
    const lift = Math.max(
      hubAbove(rig.profiles[0], rR, rig.leanAngle) - rR * Math.cos(rig.leanAngle),
      hubAbove(rig.profiles[1], rF, rig.leanAngle) - rF * Math.cos(rig.leanAngle),
    );
    rig.lean.rotation.x = rig.leanAngle;
    rig.lean.rotation.z = pitch;
    rig.lean.position.y = lift;
    if (fallen) this.lieOnGround(rig, t, fallen, fall);
    else rig.fallKey = '';
    // Settle on what is drawn: the posed tyres (steer, lean and pitch together) against the drawn ground under them
    // (a second pass absorbs the shift of the contacts that the re-pitch causes).
    if (drawn && !fallen)
      for (let pass = 0; pass < 2; pass++) {
        rig.root.updateMatrixWorld(true);
        const cR = this.clearance(rig.wheelR, rig.rings[0]),
          cF = this.clearance(rig.wheelF, rig.rings[1]);
        if (cR === null || cF === null || Math.max(Math.abs(cR), Math.abs(cF)) < 5e-4) break;
        gR -= cR;
        gF -= cF;
        pitch = solve(gR, gF);
        rig.root.position.y = gR + rR - xR * Math.sin(pitch) - rR * Math.cos(pitch);
        rig.lean.rotation.z = pitch;
      }
    if (riding && b.motorbike && b.squashBumpAt !== undefined) {
      const age = (this.world.tick + alpha - b.squashBumpAt) / 18;
      if (age >= 0 && age < 1) {
        const bump = Math.sin(Math.PI * age);
        rig.root.position.y += 0.12 * bump;
        rig.lean.rotation.z += 0.08 * Math.sin(2 * Math.PI * age);
      }
    }
    this.parkedPose =
      !riding && !this.transfer.seat && !fallen
        ? {
            x: t.x,
            y: t.y,
            z: t.z,
            yaw: t.yaw,
            steer: ride.steer,
            pedal: ride.pedal,
            speed: ride.speed,
            ground: this.world.systems.districts,
            sampler: this.ground,
          }
        : null;
  }
  /** Each wheel rests on the drawn ground under its own contact point; the frame pitches between them. Spins wheels and cranks. */
  private bikeContacts(rig: Rig, b: Bike, t: Presented, ride: Ride) {
    rig.model.position.x = (this.transfer.seat) * rig.offset;
    // Each wheel rests on the paving under its own contact point (kerbs, crosswalk slabs): the frame pitches between them.
    const districts = this.world.systems.districts,
      fx = Math.cos(t.yaw),
      fz = -Math.sin(t.yaw);
    const xR = rig.model.position.x + bicycleGeometry.rearWheel,
      xF = rig.model.position.x + bicycleGeometry.frontWheel;
    // Heights are the drawn ground (asphalt tops out 5 cm above the layout's paving 0), not the sim plane.
    const drawn = !!districts || !!this.ground,
      rR = WHEEL_R.R * SCALE,
      rF = WHEEL_R.F * SCALE;
    const steering = (ride.steer * bicycleHandling.maxSteering) / (1 + ride.speed / campaignTuning.bicycle.speedMs),
      sx = Math.cos(t.yaw - steering),
      sz = -Math.sin(t.yaw - steering);
    const lean = b.mounted ? ride.lean : 0,
      [halfR, halfF] = rig.halfWidths;
    // Pitching the frame swings each hub along the heading by R * sin(pitch) (1.7 cm on a kerb): sample under the pitched hubs.
    // Hubs at ground + radius: (xF - xR) sin(p) + (rF - rR) cos(p) = gF - gR + rF - rR.
    const k = Math.hypot(xF - xR, rF - rR),
      solve = (rear: number, front: number) =>
        Math.asin(Math.max(-1, Math.min(1, (front - rear + rF - rR) / k))) - Math.atan2(rF - rR, xF - xR);
    let gR = Math.max(0, t.y),
      gF = gR,
      pitch = 0;
    if (drawn)
      for (let pass = 0; pass < 2; pass++) {
        const c = Math.cos(pitch),
          s = Math.sin(pitch),
          hR = xR * c - rR * s,
          hF = xF * c - rF * s;
        gR = this.contact(t.x + fx * hR, t.z + fz * hR, fx, fz, rR, halfR, lean);
        gF = this.contact(t.x + fx * hF, t.z + fz * hF, sx, sz, rF, halfF, lean);
        pitch = solve(gR, gF);
      }
    rig.root.visible = true;
    rig.root.position.set(t.x, gR + rR - xR * Math.sin(pitch) - rR * Math.cos(pitch), t.z);
    rig.root.rotation.y = t.yaw;
    if (rig.last) {
      const d = Math.hypot(t.x - rig.last.x, t.z - rig.last.z);
      rig.wheelAngle += d;
    }
    rig.last = { x: t.x, z: t.z };
    if (rig.wheelF) {
      rig.wheelF.rotation.z = -rig.wheelAngle / (WHEEL_R.F * SCALE);
      rig.wheelF.rotation.y = -steering;
    }
    if (rig.wheelR) rig.wheelR.rotation.z = -rig.wheelAngle / (WHEEL_R.R * SCALE);
    if (rig.wheelSide) rig.wheelSide.rotation.z = -rig.wheelAngle / (0.34 * SCALE);
    if (rig.handlebar) rig.handlebar.rotation.y = -steering;
    if (rig.crank) {
      rig.crank.rotation.z = -ride.pedal;
      for (const p of rig.pedals) p.rotation.z = ride.pedal;
    }
    return { drawn, solve, gR, gF, pitch, xR, rR, rF };
  }
  /** Exhaust puff, headlight and the parcel dropping into the cargo box. */
  private bikeExtras(rig: Rig, b: Bike, riding: boolean): void {
    // Parcel in the cargo box: she carries it (sim `survivor.carrying`) and is riding; it drops in over ~0.35 s.
    const exhaust = rig.exhaustPuff;
    if (exhaust) {
      const phase = (this.world.tick % 36) / 36,
        puff = riding && Math.abs(b.speed) > 0.6 && phase < 0.5;
      exhaust.visible = puff;
      if (puff) {
        exhaust.position.x = -1 - phase * 0.55;
        const scale = 0.25 + phase * 0.9;
        exhaust.scale.setScalar(scale);
      }
    }
    if (rig.headlight) rig.headlight.intensity = this.world.systems.lightPower?.night ? 8 : 0;
    const carrying = !!this.world.entities.get(1)?.survivor?.carrying;
    rig.parcel.visible = riding && carrying;
  }
  carry(held: Object3D | null): void {
    if (this.rig) this.transfer.carry(held, this.rig);
  }
  private parkedPrompt(rig: Rig, t: Presented, riding: boolean, camera: Camera | undefined, street: boolean): void {
    // Parked bike: floating teal glint (readable from the start) and a ride prompt when close.
    const player = this.world.entities.get(1)?.transform,
      dist = player ? Math.hypot(player.x - t.x, player.z - t.z) : Infinity;
    const bike = this.world.systems.vehicles?.bicycle;
    const near = !riding && !!camera && (bike ? bike.canInteract() && !this.world.systems.missions?.interactionAvailable() : dist <= 1.6);
    rig.glint.visible = !riding && dist < 30 && !near && this.transfer.seat < 0.2;
    rig.glint.position.set(0, 1.5 + Math.sin(this.world.tick / 20) * 0.08, 0);
    rig.glint.rotation.y = this.world.tick / 25;
    if (this.prompt.hidden === near) this.prompt.hidden = !near;
    if (near && camera) {
      this.prompt.querySelector('span')!.textContent = devicePrompt(
        bike && !bike.entity?.bicycle?.armed ? 'Press E to ride' : 'Stand here or press E to ride',
        document.body.classList.contains('touch-ui'),
      );
      if (street) {
        this.prompt.style.left = '75%';
        this.prompt.style.top = '30%';
        return;
      }
      this.projection.set(t.x, 1.9, t.z).project(camera);
      this.prompt.style.left = `${((this.projection.x + 1) * innerWidth) / 2}px`;
      this.prompt.style.top = `${((1 - this.projection.y) * innerHeight) / 2}px`;
    }
  }
  private readonly fallBox = new Box3();
  /** Lying frame: no pitch, the lowest drawn point (bar end, pedal, tyre side) rests on the highest drawn ground under it.
   * The settled pose never changes, so its lowest point is measured once and reused (no per-frame vertex walk). */
  private lieOnGround(
    rig: NonNullable<BicycleView['rig']>,
    t: { x: number; z: number; yaw: number },
    fallen: { at: number; side: number },
    fall: number,
  ): void {
    rig.lean.rotation.z = 0;
    rig.lean.position.y = 0;
    const fx = Math.cos(t.yaw),
      fz = -Math.sin(t.yaw),
      along = [bicycleGeometry.rearWheel, 0, bicycleGeometry.frontWheel];
    const ground = Math.max(...along.map(a => this.groundAt(t.x + fx * a, t.z + fz * a)));
    const key = `${fallen.at}:${fallen.side}`;
    if (fall < 1 || rig.fallKey !== key) {
      rig.root.position.y = 0;
      rig.root.updateMatrixWorld(true);
      const low = -this.fallBox.setFromObject(rig.model, true).min.y;
      if (fall >= 1) {
        rig.fallKey = key;
        rig.fallLift = low;
      }
      rig.root.position.y = ground + low;
    } else rig.root.position.y = ground + rig.fallLift;
  }
  dispose(): void {
    this.prompt.remove();
    this.disposed = true;
    if (this.rig) {
      const roots = [
        this.rig.parcel,
        this.rig.glint,
        ...(this.rig.exhaustPuff ? [this.rig.exhaustPuff] : []),
        ...(this.rig.model.userData.placeholder ? [this.rig.model] : []),
      ];
      const materials = new Set<MeshBasicNodeMaterial>();
      for (const root of roots)
        root.traverse(node => {
          if (node instanceof Mesh) {
            node.geometry.dispose();
            for (const material of Array.isArray(node.material) ? node.material : [node.material])
              materials.add(material as MeshBasicNodeMaterial);
          }
        });
      for (const material of materials) material.dispose();
    }
    this.clear();
    this.rig = null;
    void this.registry.dispose();
  }
}
