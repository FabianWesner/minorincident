import {
  BoxGeometry,
  CapsuleGeometry,
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  TorusGeometry,
  Vector3,
  type Material,
} from 'three/webgpu';
import { AssetRegistry } from '../../../render/assets/registry';
import { catalog } from '../../../data/actions/catalog';
import { l9Course as cfg } from '../data';
import type { Materials } from '../../../render/Materials';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { l9Of } from '../access';

type Fixed = (mat: Material, p: number[], s: number[], angle?: number, yaw?: number) => void;
type Box = (parent: Group, mat: Material, p: number[], s: number[], angle?: number) => Mesh;
/** One jump's dressing inputs (materials and the plate's surface line). */
interface RampKit {
  fixed: Fixed;
  ramp: (typeof cfg.ramps)[number];
  index: number;
  along: (u: number) => number;
  surface: (u: number) => number;
  top: Material;
  earth: Material;
  grass: Material;
  rubble: Material;
  rust: Material;
  slab: Material;
  glass: Material;
  tyre: Material;
  carPaint: Material[];
}
function earthRamp({ fixed, ramp, along, surface, top, earth, grass, rubble }: RampKit): void {
  // Grassy shoulders, a worn dirt lane and a few stones: an earth bank the APC drives up.
  for (const side of [-1, 1]) {
    fixed(grass, [ramp.x, 0.75, ramp.z + side * 4.1], [12.2, 0.22, 1.5], 0.18);
    fixed(earth, [ramp.x, 0.3, ramp.z + side * 4.1], [12, 0.5, 1.4], 0.18);
    for (const u of [-4, 0, 3.5])
      fixed(rubble, [along(u), surface(u) - 0.05, ramp.z + side * (3.2 + (u > 0 ? 0.1 : 0))], [0.55, 0.4, 0.5], 0.35 * side);
  }
  fixed(earth, [ramp.x, 1.23 + 0.17, ramp.z], [11.6, 0.05, 3.4], 0.18);
  // Landing: an earth mound with a grass cap.
  fixed(earth, [ramp.x + 12, 0.25, ramp.z], [6, 0.5, 6.4]);
  fixed(top, [ramp.x + 12, 0.53, ramp.z], [6.2, 0.1, 6.6]);
  for (const [dx, dz, size] of [
    [10.3, 3, 0.7],
    [13.2, -2.8, 0.6],
    [11.5, -3.1, 0.5],
  ] as const)
    fixed(rubble, [ramp.x + dx, 0.62, ramp.z + dz], [size, size * 0.8, size], dx);
}
function slabRamp({ fixed, ramp, along, surface, slab, rubble, rust }: RampKit): void {
  // A broken overpass span: spalled dark edges, transverse cracks and rebar sticking out of the lip.
  for (const side of [-1, 1]) fixed(rubble, [ramp.x, 1.23 + 0.17, ramp.z + side * 3.15], [12, 0.06, 0.5], 0.18);
  for (const u of [-4.2, -1.1, 2.3, 4.7])
    fixed(rubble, [along(u), surface(u) + 0.01, ramp.z + (u > 0 ? 0.3 : -0.4)], [0.14, 0.04, 5.6], 0.18);
  for (let i = 0; i < 6; i++)
    fixed(
      rust,
      [along(6) + 0.55, surface(6) + 0.12 + (i % 2) * 0.08, ramp.z - 2.75 + i * 1.1],
      [1.3, 0.06, 0.06],
      0.18 + (0.25 * (i % 3)) / 2,
    );
  fixed(slab, [ramp.x + 12, 0.25, ramp.z], [6, 0.5, 6.4]);
  for (const [dx, dz, w, h, a] of [
    [10.2, -1.6, 2.2, 0.35, 0.3],
    [13.0, 1.7, 2.4, 0.4, -0.25],
    [12.1, -0.2, 1.6, 0.3, 0.5],
  ] as const) {
    fixed(rubble, [ramp.x + dx, 0.62 + h / 2 - 0.1, ramp.z + dz], [w, h, w * 0.8], a, dx);
  }
  for (let i = 0; i < 5; i++)
    fixed(rust, [ramp.x + 9.8 + i * 0.9, 0.85 + (i % 2) * 0.15, ramp.z - 2.4 + i * 1.2], [1.1, 0.06, 0.06], 0.6 - i * 0.25);
}
function wreckRamp({ fixed, ramp, index, along, surface, carPaint, glass, rubble, tyre }: RampKit): void {
  // Crushed-car pile: the surface is a patchwork of flattened roofs, wheels poke out at the sides.
  for (const u of [-4, 0, 4])
    for (const [i, zc] of [-2.2, 0, 2.2].entries()) {
      const paint = carPaint[(index * 2 + Math.round(u / 4) + 1 + i * 2) % carPaint.length];
      fixed(paint, [along(u), surface(u) + 0.015, ramp.z + zc], [3.9, 0.05, 2.0], 0.18, (u + zc) * 0.02);
      fixed(glass, [along(u) + 0.3, surface(u) + 0.05, ramp.z + zc], [1.6, 0.03, 1.5], 0.18, (u + zc) * 0.02);
      fixed(rubble, [along(u) - 0.8, surface(u) + 0.05, ramp.z + zc], [0.1, 0.04, 1.9], 0.18);
    }
  for (const side of [-1, 1])
    for (const u of [-4.2, -1.4, 1.4, 4.2]) fixed(tyre, [along(u), surface(u) - 0.75, ramp.z + side * 3.28], [0.85, 0.85, 0.3], 0.18);
  // Landing: one layer of crushed car bodies (the landing block is 0.5 m high so a floored APC lands on it cleanly).
  for (const [layer, y] of [[0, 0.27]] as const)
    for (const zc of layer ? [-1.6, 1.6] : [-2.2, 0, 2.2])
      fixed(
        carPaint[(index + layer * 3 + Math.round(zc) + 4) % carPaint.length],
        [ramp.x + 12, y, ramp.z + zc],
        [layer ? 5.1 : 5.9, 0.5, layer ? 2.6 : 2.0],
        0,
        zc * 0.06,
      );
  fixed(glass, [ramp.x + 12.2, 0.53, ramp.z - 1.6], [1.6, 0.03, 1.5]);
}
/** The road furniture and animated bridge/rack read the same native mission state. */
export class L9Props extends Group {
  private readonly geometry = new BoxGeometry(1, 1, 1);
  private readonly bridge: Group[] = [];
  private readonly gate = new Group();
  private readonly bridgeGate = new Group();
  private readonly rack = new Group();
  private readonly registry: AssetRegistry;
  private readonly ownedMaterials: Material[] = [];
  private readonly textures: CanvasTexture[] = [];
  private readonly signGeometry = new PlaneGeometry(1, 1);
  private readonly bagGeometry = new CapsuleGeometry(0.22, 0.7, 3, 8);
  private readonly handleGeometry = new TorusGeometry(0.14, 0.025, 4, 8, Math.PI);
  private readonly poseMatrix = new Matrix4();
  private readonly positionV = new Vector3();
  private readonly rotationQ = new Quaternion();
  private readonly yawQ = new Quaternion();
  private readonly scaleV = new Vector3();
  constructor(
    private readonly world: SimWorld,
    materials: Materials,
  ) {
    super();
    this.name = 'l9-driving-course';
    this.registry = new AssetRegistry(() => {}, { materials });
    const concrete = materials.fromColor('l9-course-concrete', new Color('#68675c'), 0, true);
    const metal = materials.fromColor('l9-course-metal', new Color('#424e50'), 0, true);
    const paint = materials.fromColor('l9-course-paint', new Color('#d3a846'), 0, true);
    const red = materials.fromColor('l9-course-red', new Color('#a53523'), 0, true);
    const white = materials.fromColor('l9-course-white', new Color('#c4c1ab'), 0, true);
    const wood = materials.fromColor('l9-course-wood', new Color('#70543b'), 0, true);
    const river = materials.fromColor('l9-hollow-creek', new Color('#233e4a'), 0.08, true);
    const fuel = materials.fromColor('l9-leaking-fuel', new Color('#191d1b'), 0, true);
    const canvas = materials.fromColor('l9-weapon-duffel', new Color('#4b5943'), 0, true);
    const staticBoxes = new Map<Material, { p: number[]; s: number[]; angle: number; yaw: number }[]>();
    const box = (parent: Group, mat: Material, p: number[], s: number[], angle = 0) => {
      const mesh = new Mesh(this.geometry, mat);
      mesh.position.set(p[0], p[1], p[2]);
      mesh.scale.set(s[0], s[1], s[2]);
      mesh.rotation.z = angle;
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const fixed = (mat: Material, p: number[], s: number[], angle = 0, yaw = 0) => {
      const list = staticBoxes.get(mat) ?? [];
      list.push({ p, s, angle, yaw });
      staticBoxes.set(mat, list);
    };
    fixed(river, [516, -4.6, 0], [10, 0.08, 180]);
    for (let i = 0; i < 10; i++)
      fixed(fuel, [cfg.tanker.x - 1.5 * i, 0.055, cfg.tanker.z + Math.sin(i) * 0.4], [2, 0.035, 0.45 + (i % 3) * 0.3]);
    this.dressRamps(materials, fixed, concrete, paint);
    this.dressCourse(fixed, { paint, red, white, wood, metal });
    this.buildGates(red, white);
    this.buildBridge(box, concrete, metal);
    this.buildRack(box, metal, canvas);
    this.instanceStatic(staticBoxes);
  }
  // Physical ramp plates and their broken landing obstacles are authored together with the Rapier boxes in
  // LevelNineDriving.rebuild. Each jump is dressed as what it is (a flat grey slab read as one for all five):
  // a broken overpass span with spalled edges, cracks and rebar; grass-topped earth banks (embankment, creek bank, ditch);
  // a pile of crushed cars. Colliders are unchanged; every added box stays inside the plate / landing-block volume.
  private dressRamps(materials: Materials, fixed: Fixed, concrete: Material, paint: Material): void {
    const earth = materials.fromColor('l9-ramp-earth', new Color('#5a4630'), 0, true);
    const grass = materials.fromColor('l9-ramp-grass', new Color('#4f6c39'), 0, true);
    const dry = materials.fromColor('l9-ramp-dry-grass', new Color('#7b7343'), 0, true);
    const slab = materials.fromColor('l9-ramp-slab', new Color('#7a796d'), 0, true);
    const rubble = materials.fromColor('l9-ramp-rubble', new Color('#4d4c45'), 0, true);
    const rust = materials.fromColor('l9-ramp-rebar', new Color('#6d3b22'), 0, true);
    const tyre = materials.fromColor('l9-ramp-tyre', new Color('#1d1f1f'), 0, true);
    const carPaint = ['#8a3a2b', '#3f5f7a', '#b89a3c', '#6d7568', '#c2bfae', '#2f3a35'].map((c, i) =>
      materials.fromColor(`l9-ramp-car-${i}`, new Color(c), 0, true),
    );
    const glass = materials.fromColor('l9-ramp-glass', new Color('#1b2428'), 0, true);
    const rampKind: Record<string, 'slab' | 'earth' | 'wrecks'> = {
      overpass: 'slab',
      'wreck-pile': 'wrecks',
      embankment: 'earth',
      'creek-bank': 'earth',
      ditch: 'earth',
    };
    const cosA = Math.cos(0.18),
      sinA = Math.sin(0.18);
    for (const [index, ramp] of cfg.ramps.entries()) {
      const kind = rampKind[ramp.id] ?? 'slab',
        along = (u: number) => ramp.x + u * cosA,
        surface = (u: number) => 1.23 + u * sinA + 0.16;
      const top = kind === 'earth' ? (ramp.id === 'ditch' ? dry : grass) : kind === 'wrecks' ? carPaint[2] : slab;
      fixed(kind === 'slab' ? concrete : top, [ramp.x, 1.23, ramp.z], [12, 0.32, 6.6], 0.18);
      // Volume under the plate: six slices follow its rise so the ramp is solid from the side, not a floating board.
      for (const u of [-5, -3, -1, 1, 3, 5]) {
        const h = surface(u) - 0.2,
          mat = kind === 'earth' ? earth : kind === 'wrecks' ? carPaint[(index + Math.round((u + 5) / 2)) % carPaint.length] : rubble;
        fixed(mat, [along(u), h / 2, ramp.z], [2.04, h, 6.5]);
      }
      const kit: RampKit = { fixed, ramp, index, along, surface, top, earth, grass, rubble, rust, slab, glass, tyre, carPaint };
      if (kind === 'earth') earthRamp(kit);
      else if (kind === 'slab') slabRamp(kit);
      else wreckRamp(kit);
      for (const side of [-1, 1])
        for (let i = 0; i < 6; i++) fixed(paint, [ramp.x - 10 + i * 1.5, 0.08, ramp.z + side * 3.6], [0.7, 0.04, 0.2]);
      this.sign('RAMP  /  DETOUR', ramp.x - 13, ramp.z + 7, paint);
    }
  }
  /** Boost strips, the repair bay, road signs, bridgehead sandbags and floodlight masts. */
  private dressCourse(
    fixed: Fixed,
    { paint, red, white, wood, metal }: Record<'paint' | 'red' | 'white' | 'wood' | 'metal', Material>,
  ): void {
    // Boost strips: orange bars across the lane and a roadside board.
    for (const b of cfg.boosts) {
      for (let i = 0; i < 4; i++) fixed(red, [b.x - 3 + i * 2, 0.07, b.z], [0.7, 0.04, 9]);
      this.sign('OPEN ROAD  ·  FLOOR IT', b.x - 6, b.z + 8, paint);
    }
    for (const side of [-1, 1]) {
      fixed(paint, [cfg.repair.x, 0.065, cfg.repair.z + side * 4], [13, 0.045, 0.2]);
      fixed(paint, [cfg.repair.x + side * 6.5, 0.065, cfg.repair.z], [0.2, 0.045, 8]);
    }
    this.sign('REPAIR', cfg.repair.x, cfg.repair.z + 8, paint);
    this.sign('EVACUATION  /  STOP', cfg.evacuation.x - 4, 9, white);
    this.sign('HOLLOW CREEK', 474, -9, white);
    this.sign('FIRE  /  DETOUR', cfg.fire.x - 20, cfg.fire.z + 9, red);
    this.sign('ROAD', -448, -9, white);
    this.sign('FARMS', -448, 10, white);
    // Bridgehead sandbags and floodlight masts frame the bay and army trucks.
    for (let x = 445; x <= 469; x += 2) {
      fixed(wood, [x, 0.4, -8], [1.7, 0.8, 0.9]);
      fixed(wood, [x, 0.4, 8], [1.7, 0.8, 0.9]);
    }
    for (const x of [446, 466])
      for (const z of [-12, 12]) {
        fixed(metal, [x, 3.5, z], [0.18, 7, 0.18]);
        fixed(white, [x, 6.8, z], [1.3, 0.35, 0.4]);
      }
  }
  /** Striped barrier gates (instanced red/white stripes). */
  private buildGates(red: Material, white: Material): void {
    for (const [parent, spacing, y, sx, sy] of [
      [this.gate, 1, 1.1, 0.3, 1.4],
      [this.bridgeGate, 1.8, 0.9, 0.5, 1.8],
    ] as const)
      for (let parity = 0; parity < 2; parity++) {
        const count = parent === this.bridgeGate ? 19 : 7,
          stripes = new InstancedMesh(this.geometry, parity ? red : white, count);
        for (let i = 0; i < count; i++) {
          this.poseMatrix.compose(
            this.positionV.set(0, y, (i * 2 + parity - count + 0.5) * spacing),
            this.rotationQ.identity(),
            this.scaleV.set(sx, sy, spacing),
          );
          stripes.setMatrixAt(i, this.poseMatrix);
        }
        stripes.instanceMatrix.needsUpdate = true;
        stripes.castShadow = stripes.receiveShadow = true;
        parent.add(stripes);
      }
    this.gate.position.x = cfg.gate.x;
    this.bridgeGate.position.x = cfg.bridgeGate.x;
    this.add(this.gate, this.bridgeGate);
  }
  // The baked terrain has a gap at x=508..524. The bridge sections must
  // occupy that gap, otherwise the road hides them when they drop.
  private buildBridge(box: Box, concrete: Material, metal: Material): void {
    for (let i = 0; i < 4; i++) {
      const span = new Group();
      span.position.set(508 + i * 4, 0.05, 0);
      box(span, concrete, [2, -0.2, 0], [3.96, 0.4, 12]);
      for (const side of [-1, 1]) box(span, metal, [2, 0.55, side * 5.9], [4, 1.1, 0.12]);
      this.bridge.push(span);
      this.add(span);
    }
  }
  // The same rack stays on the hull before the impact, then tumbles out.
  private buildRack(box: Box, metal: Material, canvas: Material): void {
    for (const z of [-0.65, 0.65]) box(this.rack, metal, [0, 0.4, z], [0.15, 1.2, 0.12]);
    for (const y of [0, 0.8]) box(this.rack, metal, [0, y, 0], [0.15, 0.12, 1.5]);
    const duffel = new Mesh(this.bagGeometry, canvas);
    duffel.position.set(-0.3, -0.2, 0);
    duffel.rotation.x = Math.PI / 2;
    duffel.castShadow = true;
    this.rack.add(duffel);
    for (const z of [-0.22, 0.22]) {
      box(this.rack, metal, [-0.3, -0.19, z], [0.47, 0.45, 0.07]);
      const handle = new Mesh(this.handleGeometry, metal);
      handle.rotation.y = Math.PI / 2;
      handle.position.set(-0.3, 0.02, z);
      this.rack.add(handle);
    }
    this.add(this.rack);
  }
  /** One instanced batch per material for every fixed box. */
  private instanceStatic(staticBoxes: Map<Material, { p: number[]; s: number[]; angle: number; yaw: number }[]>): void {
    for (const [mat, boxes] of staticBoxes) {
      const mesh = new InstancedMesh(this.geometry, mat, boxes.length);
      boxes.forEach((b, i) => {
        this.poseMatrix.compose(
          this.positionV.set(b.p[0], b.p[1], b.p[2]),
          this.rotationQ
            .setFromAxisAngle(this.scaleV.set(0, 0, 1), b.angle)
            .premultiply(this.yawQ.setFromAxisAngle(this.scaleV.set(0, 1, 0), b.yaw)),
          this.scaleV.set(b.s[0], b.s[1], b.s[2]),
        );
        mesh.setMatrixAt(i, this.poseMatrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = mesh.receiveShadow = true;
      this.add(mesh);
    }
  }
  private sign(text: string, x: number, z: number, postMaterial: Material): void {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#25362c';
    c.fillRect(0, 0, 512, 128);
    c.strokeStyle = '#c9c7ad';
    c.lineWidth = 7;
    c.strokeRect(5, 5, 502, 118);
    c.fillStyle = '#ece6c9';
    c.font = 'bold 37px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 256, 64);
    const texture = new CanvasTexture(canvas),
      material = new MeshBasicNodeMaterial({ map: texture });
    this.textures.push(texture);
    this.ownedMaterials.push(material);
    const board = new Mesh(this.signGeometry, material);
    board.position.set(x, 3, z);
    board.rotation.y = -Math.PI / 4;
    board.scale.set(5, 1.25, 1);
    this.add(board);
    const post = new Mesh(this.geometry, postMaterial);
    post.position.set(x, 1.5, z);
    post.scale.set(0.12, 3, 0.12);
    this.add(post);
  }
  /** Compile both gate variants before the crossing can reveal them. */
  warm(): () => void {
    const gate = this.gate.visible, bridge = this.bridgeGate.visible;
    this.gate.visible = this.bridgeGate.visible = true;
    return () => { this.gate.visible = gate; this.bridgeGate.visible = bridge; };
  }
  async load(): Promise<void> {
    // The wreck-pile jump reads as one: crushed cars flank its landing block (render only, outside the flight path). All on the far (north) side; one on the camera side drew see-through when it stood between the camera and the APC.
    const pile = cfg.ramps.find(r => r.id === 'wreck-pile');
    if (pile)
      for (const [dx, dz, yaw, roll] of [
        [8.5, -6.4, 0.15, 0],
        [14.5, -6.2, 2.6, 0.35],
        [-9, -5.6, 1.2, 0],
      ] as const) {
        const wreck = await this.registry.loadAsset('veh.wreck', 'lod1');
        wreck.position.set(pile.x + dx, roll ? 0.5 : 0, pile.z + dz);
        wreck.rotation.set(roll, yaw, 0);
        wreck.traverse(node => {
          if (node instanceof Mesh) node.castShadow = node.receiveShadow = true;
        });
        this.add(wreck);
      }
    for (const [i, id] of ['weapon.shotgun', 'weapon.army-mg', 'weapon.handgun'].entries()) {
      const model = await this.registry.loadAsset(catalog[id].viewAssetId, 'lod1');
      model.position.set(0.15, i * 0.3, 0);
      model.scale.setScalar(0.8);
      model.rotation.z = Math.PI / 2;
      this.rack.add(model);
    }
  }
  update(alpha = 1): void {
    const crash = l9Of(this.world.systems.missions),
      s = crash?.state,
      driving = s?.driving;
    if (!s || !driving) return;
    const car = this.world.entities.get(s.carId)!,
      t = this.world.tick + alpha - s.startedAt,
      approach = s.approachTicks ?? 180;
    this.gate.visible = driving.gateClosed;
    this.bridgeGate.visible = !driving.evacuationDone;
    for (const [i, span] of this.bridge.entries()) {
      const fall = s.phase === 'driving' ? 0 : Math.max(0, Math.min(1, (t - approach - i * 14) / 35));
      span.rotation.z = -fall * 1.1;
      span.position.y = 0.05 - fall * 2.5;
    }
    const p = car.transform,
      fall = Math.max(0, (t - approach) / 60),
      loose = ['fall', 'impact', 'crawl', 'done'].includes(s.phase);
    if (!loose) {
      const body = this.world.systems.vehicles?.cars.get(s.carId)?.physics;
      if (body) {
        // Match VehicleView's interpolated chassis, including ramp pitch/roll.
        // A tick-pose rack slid through the interpolated roof between sim ticks.
        this.rack.quaternion.copy(body.previousRotation).slerp(this.rotationQ.copy(body.rotation), alpha);
        this.positionV.set(-2.2, 0.35, 0).applyQuaternion(this.rack.quaternion);
        this.rack.position
          .set(
            body.previous.x + (p.x - body.previous.x) * alpha,
            body.previous.y + (p.y - body.previous.y) * alpha,
            body.previous.z + (p.z - body.previous.z) * alpha,
          )
          .add(this.positionV);
      } else {
        this.rack.position.set(p.x - Math.cos(p.yaw) * 2.2, p.y + 0.35, p.z + Math.sin(p.yaw) * 2.2);
        this.rack.rotation.set(0, p.yaw, 0);
      }
    } else {
      const from = s.fallFrom ?? s.from;
      this.rack.position.set(
        from.x + Math.cos(from.yaw) * Math.min(10, fall * 5) - 2,
        Math.max(-4.4, from.y + 0.5 - fall * fall * 3),
        from.z + Math.min(5, fall * 2),
      );
      const tumble = Math.min(2.5, fall);
      this.rack.rotation.set(tumble * 2.5, from.yaw, tumble * 1.7);
    }
  }
  dispose(): void {
    this.registry.dispose();
    this.geometry.dispose();
    this.signGeometry.dispose();
    this.bagGeometry.dispose();
    this.handleGeometry.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
