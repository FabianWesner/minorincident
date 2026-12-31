import { palette } from '../../../data/palette';
import { seeThroughKeep, seeThroughKeepHull } from '../../../render/SeeThrough';
import { CircleGeometry, Color, Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Texture } from 'three/webgpu';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { DoorPrint, hall, reception, sortingRoom } from './entryGlass';
import type { TransientLight } from '../../../render/LightField';
import { entranceLights, portico, blocksCourier, boards, gate, gateAxis, gateSite, pillar, lens, signBadge, signs, signText, stands } from './clinic';
import { fireDept, apparatusFloor } from '../../../render/district/fireStationPanels';
import { apron, crewEntry, dutyPane, engineDrive } from '../../../render/district/bayApron';
import { serviceBay, sill } from './garage';
import { fuelPrices, washPrint, serviceWall } from './forecourt';
import { workshop } from './workshop';
import { station, lintel, stationBorder } from '../../../render/district/bayTrim';
import { cornerIronwork } from '../../../render/district/streetMetal';
import { dogwood, roseScreen, windowBox, driftingPetals } from '../../../render/district/floweringTrees';
import { terrace, mosaic } from './terrace';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { paint, sunrise } from '../../../render/district/signCanvas';
import { airMail, annexName, shop, welcome } from './shopSigns';
import { Dispensary } from './Dispensary';
import { depotFlowers } from '../../../render/district/flowerClusters';
import { daily, officeTrim, pickup, pickupFace } from './sortingOffice';

const pine = '#134749',
  brass = '#ffc66a',
  cream = '#fff6db',
  dark = '#41303a';
const halfTurn = Math.PI / 2;

function gateway() {
  const s = new Sculpt();
  for (const k of [-1, 1]) {
    const x = k * 0.825;
    s.box(pine, [x, 0.65, 0], [0.148, 1.3, 0.148], 0.017);
    s.box(dark, [x, 0.15, 0], [0.244, 0.28, 0.244], 0.026);
    s.box(cream, [x, 0.6, 0.077], [0.061, 0.72, 0.02]);
    for (const y of [0.28, 0.91, 1.81]) s.box(brass, [x, y, 0], [0.21, 0.073, 0.21], 0.012);
    s.egg(brass, [x, 1.889, 0], [0.067, 0.073, 0.067]);
    s.rod(pine, [x, 1.75, 0], [0, 2.133, 0], 0.056);
  }
  s.box('#0e383d', [0, 1.393, 0], [2.25, 0.897, 0.189], 0.083);
  s.box(brass, [0, 1.393, 0.074], [2.185, 0.836, 0.068], 0.031);
  s.egg(pine, [0, 2.135, 0], [0.444, 0.444, 0.112], 32);
  s.egg(brass, [0, 2.135, 0.026], [0.415, 0.415, 0.118], 32);
  for (const k of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const w = 0.2 + i * 0.07;
      s.box(brass, [k * (0.32 + w * 0.5), 1.792 + i * 0.071, 0.044], [w, 0.038, 0.096], 0.016);
    }
  return s;
}

function festoon(s: Sculpt, x: number, y: number, z: number, w: number, drop: number, bulbs: number) {
  function at(i: number): Point {
    const t = i / bulbs;
    return [x + w * t, y - 4 * drop * t * (1 - t), z];
  }
  for (let i = 0; i < bulbs; i++) {
    const p = at(i);
    s.rod(dark, p, at(i + 1), 0.012, 0.012, 5);
    const [a, b, c] = p;
    s.rod(pine, p, [a, b - 0.058, c], 0.025, 0.031);
    s.egg(cream, [a, b - 0.085, c], [0.039, 0.051, 0.039], 8);
  }
}

function trim() {
  const s = new Sculpt(8);
  // Knuckle joints, bright trim and suspended lamps under the depot awning.
  for (const x of [-2.05, 2.05]) {
    s.rod(pine, [x, 1.96, 1.325], [x, 2.41, 2.134], 0.024);
    s.rod(brass, [x, 2.215, 1.325], [x, 2.215, 1.777], 0.021);
    s.egg(brass, [x, 2.216, 1.78], [0.042, 0.042, 0.042]);
  }
  for (let j = 0; j < 3; j++) festoon(s, -2.05 + j * 1.364, 2.384, 2.05, 1.364, 0.12, 6);
  for (const x of [-1.804, -0.385]) s.box(brass, [x, 1.527, 1.305], [0.028, 1.756, 0.04]);
  s.box(brass, [-1.09, 2.099, 1.313], [1.44, 0.044, 0.05]);
  // Terracotta lip, foot and ochre band around the existing doorstep pot.
  for (const [h, r, color] of [
    [0.593, 0.305, '#b24931'],
    [0.628, 0.313, '#ffb452'],
    [0.663, 0.314, '#e47a45'],
  ] as const)
    s.rod(color, [2.18, h - 0.034, 1.98], [2.18, h, 1.98], r - 0.004, r, 12);
  s.rod('#a94431', [2.18, 0.266, 1.98], [2.18, 0.316, 1.98], 0.261, 0.263, 12);
  // Hood over the sorting room window, with cleats and a deep brass sill.
  s.box(pine, [2.387, 2.421, -0.5], [0.418, 0.08, 1.425], 0.022);
  s.box(brass, [2.593, 2.396, -0.5], [0.036, 0.083, 1.43]);
  s.box(brass, [2.334, 1.112, -0.5], [0.215, 0.063, 1.29]);
  for (const z of [-1.063, 0.063]) s.rod(pine, [2.24, 2.149, z], [2.5, 2.414, z], 0.031);
  return s;
}
function clinicTrim() {
  const s = new Sculpt(8);
  for (const x of [-1.28, 1.52]) {
    s.rod(pine, [x, 2.898, 2.75], [x, 2.728, 3.407], 0.023);
    s.egg(brass, [x, 2.73, 3.407], [0.051, 0.043, 0.044]);
  }
  for (const x of [-1.86, -0.9]) s.box(pine, [x, 1.73, 2.562], [0.043, 1.845, 0.037]);
  for (const y of [0.84, 1.237, 2.27, 2.625]) s.box('#427a80', [-1.38, y, 2.562], [1, 0.038, 0.034]);
  portico(s);
  // Rubber strips on the existing raised stone and a folded brass edge.
  s.box('#264854', [0.13, 0.312, 4.383], [2.48, 0.015, 0.052]);
  s.box(brass, [0.13, 0.287, 4.394], [2.48, 0.038, 0.022]);
  for (const z of [4.227, 4.287, 4.347]) s.box('#3b4955', [0.13, 0.319, z], [2.46, 0.004, 0.031]);
  // The door threshold retains the existing actor and parcel clearances.
  s.box('#64afaf', [0.132, 2.569, 2.802], [2.55, 0.052, 0.038]);
  for (const x of [-0.73, 0.96]) s.egg(cream, [x, 2.555, 2.819], [0.104, 0.038, 0.056]);
  return s;
}

/** All panels are in building coordinates. The dispensary uses the window
 * events directly so its printed glass can break independently of the lights. */
export class Frontages implements LevelView {
  readonly object = new Group();
  readonly dispensary = new Dispensary();
  private materials = new Set<MeshBasicNodeMaterial>();
  private readonly wash = new Group();
  private washRef?: import('three').Object3D;
  private readonly films: DoorPrint[] = [];
  private readonly windows: MeshBasicNodeMaterial[] = [];
  private readonly lightPools: TransientLight[] = [];
  private threshold?: TransientLight;
  private warning = false;
  private readonly coolSpill = '#' + new Color(palette.tealLight).multiplyScalar(3.2).getHexString();
  private readonly posts: Group[] = [];
  private readonly lamps = new MeshBasicNodeMaterial({ color: 0x9bfff7, vertexColors: true });
  private readonly ceramic = paint(768, 768, mosaic);
  private readonly petals: ReturnType<typeof driftingPetals>;
  private readonly shopFloor = paint(1024, 704, serviceBay);
  private readonly apparatus = paint(1120, 832, apparatusFloor);
  private readonly drive = paint(1392, 474, engineDrive);
  constructor(
    private host: LevelViewHost,
    private readonly alarmAt: () => number | null,
  ) {
    const cafe = this.site(-69.37, 6.8, 0.84);
    this.model(cafe, gateway());
    const compact = host.quality() === 'low';
    const bench = this.site(20.895, 39.625, halfTurn);
    this.model(bench, workshop(compact));
    const diffuser = this.panel(bench, null, [0, 2.597, 0.389], 1.412, 0.087);
    diffuser.material.color.setRGB(3.1, 2.32, 0.57);
    const bay = this.site(22.932, 39.625);
    this.model(bay, sill());
    this.floor(bay, 'grove:bay', this.shopFloor, 4.328, 2.95, 0.254);
    this.floor(this.site(-78.65, 41.6, halfTurn), 'grove:stationFloor', this.apparatus, 8.405, 6.25, 0.534);
    const board = this.site(-75.04, 43.31, halfTurn);
    this.model(board, lintel());
    this.panel(
      board,
      paint(1640, 320, c => fireDept(c, 'S U N S E T   G R O V E')),
      [0, 4.76, 0],
      6.21,
      1.21,
    );
    this.model(this.site(-81.49, 43.4, halfTurn), station());
    const border = stationBorder(compact);
    crewEntry(border, compact);
    // The staff entrance is behind the chase, away from the open bay.
    // Cut it only where it actually crosses the courier silhouette.
    this.model(this.site(-77, 42.5), border, 'gate');
    const concrete = this.site(-77 + apron.x, 42.5, halfTurn);
    this.floor(concrete, 'grove:drive', this.drive, apron.width, apron.depth, apron.y);
    const pane = this.panel(this.site(-77 + 2.035, 42.5 - 4.42, halfTurn), paint(384, 384, dutyPane), [0, 1.982, 0], 0.72, 0.696);
    pane.material.maskNode = seeThroughKeepHull();
    const cornerTree = this.site(-71.806, 5.733);
    this.model(cornerTree, dogwood(compact));
    this.petals = driftingPetals(host.materials!.fromVertexColors('grove:garden'), compact);
    cornerTree.add(this.petals.object);
    this.update(0);
    this.model(this.site(-71.548, 15.76), cornerIronwork(compact));
    for (const k of [-1, 1]) {
      const screen = this.site(-75.17, 15.76 + k * 6.252);
      screen.scale.z = -k;
      this.model(screen, roseScreen(compact, k));
      const tiles = this.site(-72.168, 15.76 + k * 6.12);
      if (k === 1) tiles.scale.z = -1;
      this.floor(tiles, 'grove:cafeTiles', this.ceramic, 4.166, 4.278, 0.284);
      this.model(this.site(-71.948, 15.76 + k * 5.4), terrace(compact));
      this.model(this.site(-71.548, 15.76 + k * 6.64), windowBox(compact));
    }
    this.panel(cafe, paint(1024, 388, welcome), [0, 1.393, 0.111], 2.152, 0.815);
    this.panel(cafe, paint(256, 256, sunrise), [0, 2.135, 0.15], 0.777);
    const shopfront = this.site(-72.699, 15.76, halfTurn);
    const glass = paint(640, 768, c => shop(c, false));
    for (const x of [-2.55, 2.55]) this.panel(shopfront, glass, [x, 1.86, 1.415], 1.807, 1.795);
    this.depot(compact);
    const corner = this.site(-37.8 + 2.222, -40.775 - 0.5, halfTurn);
    this.panel(corner, paint(512, 584, airMail), [0, 1.72, 0], 0.993, 1.136).material.maskNode = seeThroughKeepHull();
    this.entrance(compact);
    this.serviceLane();
    this.porchLights();
  }
  private serviceLane() {
    // Anchors on the reverse faces of the sign and shop in the baked model.
    const pylon = this.site(-44.025, 35.703);
    this.panel(pylon, paint(480, 822, fuelPrices), [0, 5.783, 0], 2.08, 3.56);
    this.model(this.site(-39.305, 44.355), serviceWall());
    // The upper arch belongs to the roof group. Follow its cutaway.
    this.wash.position.set(-47.503, 3.68, 41.5);
    this.wash.rotation.y = halfTurn;
    this.object.add(this.wash);
    this.panel(this.wash, paint(512, 256, washPrint), [0, 0, 0], 1.29, 0.655);
  }
  private porchLights() {
    const field = this.host.lighting()?.field;
    if (field) {
      // Only occupied premises spill light in the morning. The field
      // shades the crew, the dog and passing infected in the same pass.
      const warm = palette.corgiOrangeLight;
      this.lightPools.push(
        field.addTransient({ x: -37.63, z: -38.62 }, warm, 4.5, 2.76, Infinity),
        field.addTransient({ x: 21.78, z: 39.63 }, warm, 6.8, 2.69, Infinity),
        field.addTransient({ x: -75.42, z: 41.95 }, warm, 4.3, 3.24, Infinity),
        field.addTransient({ x: -75.42, z: 45.17 }, warm, 4.3, 3.24, Infinity),
      );
    }
  }
  private entrance(compact: boolean) {
    const district = this.host.districts()!;
    district.hideAsset('prop.lab-signs', true);
    for (const [site, x, z] of boards) {
      const row = this.site(x, z);
      this.model(row, signs(site, compact), 'gate');
      this.panel(row, paint(800, 240, signText(site)), [0.012, 0.819, 0.071], 2.326, 0.698).material.maskNode = seeThroughKeepHull();
      this.panel(row, paint(256, 300, signBadge(site)), [-1.688, 0.808, 0.044], 0.588, 0.699).material.maskNode = seeThroughKeepHull();
    }
    const entry = this.site(gateSite.x, gateSite.z);
    // The top rails sit directly over the district pickets. Use their
    // shared courier-and-dog opening, keeping the two lamps independent.
    this.model(entry, gate(compact));
    for (const side of [-1, 1]) {
      const post = this.site(gateSite.x + side * gateAxis, gateSite.z);
      this.model(post, pillar(compact), 'fixed');
      post.add(new Mesh(lens(), this.lamps));
      this.posts.push(post);
    }
    this.model(this.site(57.8, -6.8), stands(compact), 'fixed');
    this.model(this.site(-43.6, -36.2), stands(compact), 'fixed');
    const lab = this.site(66, -17.4435);
    this.model(lab, clinicTrim());
    lab.add(new Mesh(entranceLights(), this.lamps));
    for (const [index, side] of [-1, 1].entries()) {
      const door = new DoorPrint('bld.clinic-annex', index, 0.18 + side * 0.9);
      lab.add(door);
      this.films.push(door);
      const pane = this.panel(door, paint(384, 960, reception(side)), [-0.45 * side, 1.518, 0.056], 0.759, 1.846);
      this.windows.push(pane.material);
    }
    // Behind the leaves stood a bare violet wall: he carried the parcel into nothing, and the lit room was only on the shut doors.
    this.windows.push(this.panel(lab, paint(1024, 480, hall), [0, 1.69, -0.63], 5.9, 2.74).material);
    this.panel(lab, paint(1200, 256, annexName), [0.17, 3.31, 2.847], 4.12, 0.865);
    this.dispensary.position.set(-1.38, 1.73, 2.553);
    lab.add(this.dispensary);
  }
  private depot(compact: boolean) {
    const depot = this.site(-37.8, -40.775);
    const door = new DoorPrint('bld.courier-depot', 0, 1.35);
    depot.add(door);
    this.films.push(door);
    const pane = this.panel(door, paint(640, 768, sortingRoom), [-0.68, 1.74, 0.055], 1.192, 1.403);
    pane.material.color.setScalar(1.48);
    const office = trim();
    officeTrim(office, compact);
    depotFlowers(office, compact);
    // Use the courier's own silhouette for the frame and the print. A shared
    // opening around her and the dog cuts straight through the chalkboard.
    this.model(depot, office, 'gate');
    this.panel(
      depot,
      paint(640, 768, c => shop(c, true)),
      [-1.095, 1.59, 1.291],
      1.399,
      1.861,
    ).material.maskNode = seeThroughKeepHull();
    this.panel(depot, paint(800, 230, pickup), pickupFace, 1.085, 0.317).material.maskNode = seeThroughKeepHull();
    this.panel(depot, paint(640, 960, daily), [-0.7, 0.95, 2.542], 0.776, 1.138).material.maskNode = seeThroughKeepHull();
  }
  private floor(site: Group, key: string, map: Texture, width: number, depth: number, height: number) {
    const floor = new Mesh(new PlaneGeometry(width, depth), this.host.materials!.fromTexture(key, map));
    floor.rotation.x = -halfTurn;
    floor.position.y = height;
    floor.receiveShadow = true;
    site.add(floor);
  }
  private site(x: number, z: number, yaw = 0) {
    const g = new Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    this.object.add(g);
    return g;
  }
  private model(site: Group, s: Sculpt, part: 'gate' | 'fixed' | 'facade' = 'facade') {
    const material = this.host.materials!.fromVertexColors('grove:' + part);
    if (part !== 'fixed') material.seeThrough(part === 'gate' ? 'hull' : true);
    const m = new Mesh(s.geometry(), material);
    m.castShadow = m.receiveShadow = true;
    site.add(m);
  }
  private panel(site: Group, map: Texture | null, at: Point, width: number, height?: number) {
    const material = new MeshBasicNodeMaterial({ map });
    material.maskNode = seeThroughKeep();
    this.materials.add(material);
    const mesh = new Mesh(height ? new PlaneGeometry(width, height) : new CircleGeometry(width / 2, 48), material);
    mesh.position.fromArray(at);
    site.add(mesh);
    return mesh;
  }
  overlay() {
    const district = this.host.districts();
    if (!district) return;
    for (const film of this.films) film.follow(district);
    if (!this.washRef)
      district.eachPlacement('kit.car-wash', ref => {
        this.washRef = ref;
      });
    this.wash.visible = !!this.washRef && !this.washRef.userData.roofHidden;
  }
  update(alpha: number) {
    const { world } = this.host;
    this.petals.update((world.tick + alpha) / 60);
    const courier = this.host.character()?.position;
    for (const post of this.posts) post.visible = !courier || !blocksCourier(post.position, this.host.camera.position, courier);
    const alarmAt = this.alarmAt();
    const warning = alarmAt !== null;
    if (!this.threshold || this.warning !== warning) {
      this.threshold?.remove();
      this.warning = warning;
      this.threshold = this.host
        .lighting()
        ?.field.addTransient({ x: 66.17, z: -13.65 }, warning ? palette.infectedEye : this.coolSpill, warning ? 5.1 : 3.6, 3.3, Infinity);
    }
    if (alarmAt !== null) {
      const t = (world.tick + alpha - alarmAt) / 60;
      const glow = this.host.flashReduction() ? 0.34 : 0.5 + 0.5 * Math.cos(t * 4.85);
      this.lamps.color.setRGB(1.37 + glow * 1.35, 0.023 + glow * 0.21, 0.014 + glow * 0.031);
      for (const window of this.windows) window.color.setRGB(1 + glow * 0.55, 0.21, 0.14);
    } else {
      this.lamps.color.setRGB(0.65, 2.5, 2.84);
      for (const window of this.windows) window.color.setScalar(1);
    }
  }
  dispose() {
    this.threshold?.remove();
    for (const light of this.lightPools) light.remove();
    this.dispensary.dispose();
    this.petals.object.dispose();
    this.object.traverse(child => {
      if (child instanceof Mesh) child.geometry.dispose();
    });
    this.lamps.dispose();
    this.ceramic.dispose();
    this.shopFloor.dispose();
    this.apparatus.dispose();
    this.drive.dispose();
    for (const m of this.materials) {
      m.map?.dispose();
      m.dispose();
    }
  }
}
