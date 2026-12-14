import { Color, Mesh, Vector3 } from 'three/webgpu';
import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import { Cellar } from '../../../render/district/StoreRoom';
import { footprint } from '../../../render/LightField';
import type { LevelViewHost } from '../../../render/levelView';
import { Sculpt } from '../../../render/props/Sculpt';

const { brick, leather, leatherEdge, woodWarm, navySeam, khakiSeam, asphalt, khakiLight } = palette;
// Clear opening around the original stair island. The two near walls cut
// below the handrail while the two far walls carry the shop floor.
const well = { halfWidth: 3.405, halfDepth: 4.405, deck: 3.35, sill: 0.39, extent: 13 };
const plaster = [brick, leather, khakiSeam, brick];
const planks = [leather, woodWarm, leatherEdge, leather];

function tornFloor(s: Sculpt, random: Rng) {
  const { halfWidth, halfDepth, deck, sill, extent } = well;
  for (const sign of [-1, 1]) {
    const y = sign < 0 ? deck : sill;
    const w = extent - halfWidth;
    const d = extent - halfDepth;
    s.box(leatherEdge, [sign * (halfWidth + w / 2), y / 2, 0], [w, y, extent * 2]);
    s.box(leatherEdge, [0, y / 2, sign * (halfDepth + d / 2)], [halfWidth * 2, y, d]);
    for (let j = -16; j <= 16; ++j) {
      const z = j * 0.432;
      const length = 4.8 + random.next() * 0.83;
      const start = halfWidth + 5.57 - length;
      s.box(planks[(j + 16) % 4], [sign * (start + length / 2), y + 0.07, z], [length, 0.131, 0.425]);
      if (j % 4 === 0) s.box(navySeam, [sign * (start + 0.199), y + 0.143, z], [0.051, 0.021, 0.054]);
    }
    for (let j = -8; j <= 8; ++j) s.box(planks[(j + 9) % 4], [j * 0.398, y + 0.083, sign * (halfDepth + 2.8)], [0.388, 0.154, 5.6]);
    for (let j = -3; j <= 3; j++) {
      const z = j * 1.41;
      s.box(woodWarm, [sign * (halfWidth + 0.69), y - 0.17, z], [1.68, 0.28, 0.166]);
    }
  }
}

function brokenWall(s: Sculpt, random: Rng) {
  const { halfDepth, deck } = well;
  const z = -halfDepth - 0.47;
  // A ragged stepped break over the transom. Leave an opening behind
  // the bars, directly above the little basement window.
  for (let i = -10; i <= 8; i++) {
    const height = Math.min(7, 1 + Math.floor(Math.abs(i) * 0.46 + random.next() * 2.2));
    for (let j = 0; j < height; j++) {
      if (Math.abs(i) < 3 && j > 0) continue;
      const y = deck + 0.31 + j * 0.297;
      const x = i * 0.639 + (j % 2) * 0.31;
      s.box(plaster[Math.abs(i + j) % 4], [x, y, z], [0.626, 0.286, 0.477], 0.017);
      if (j === height - 1) s.box(khakiLight, [x, y + 0.161, z], [0.611, 0.049, 0.488]);
    }
  }
  for (const x of [-1.57, 0, 1.57]) {
    s.box(woodWarm, [x, 4.78, z + 0.291], [0.154, 2.4, 0.172]);
    s.box(navySeam, [x, 3.985, z + 0.296], [0.176, 0.205, 0.196]);
  }
  for (const y of [4.57, 5.89]) s.box(woodWarm, [0, y, z + 0.3], [3.32, 0.12, 0.16]);
  s.box(leather, [0, 3.99, z + 0.37], [3.411, 0.125, 0.343]);
  s.rod(leatherEdge, [-3.13, 3.57, z + 0.22], [-0.43, 6.21, z + 0.31], 0.116, 0.073, 5);
  for (let j = 0; j < 137; j++) {
    const sign = j % 2 ? 1 : -1;
    const y = sign < 0 ? deck : well.sill;
    const size = 0.061 + random.next() * 0.265;
    const x = sign * (well.halfWidth + 0.38 + random.next() * 3.32);
    const u = (random.next() - 0.5) * 12;
    const bevel = size > 0.22 ? 0.014 : 0;
    s.box([brick, asphalt, khakiSeam, leatherEdge][j % 4], [x, y + 0.187, u], [size, 0.132, size * 1.78], bevel, j * 2.7);
  }
}

// The near end of the shop is cut away, exposing the cinders in
// the floor void. The bent shutter keeps the leaning debris in place.
function breach(s: Sculpt, random: Rng) {
  const x = well.halfWidth + 2.92;
  const y = well.sill + 0.18;
  for (let i = 0; i < 5; i++) {
    s.box(i % 2 === 0 ? leatherEdge : navySeam, [x, y + 0.15 + i * 0.31, 0], [0.447, 0.301, 9.23 - i * 0.153]);
  }
  for (const z of [-3.21, 0.89, 3.98]) {
    s.box(woodWarm, [x - 0.218, y + 0.81, z], [0.28, 1.66, 0.236]);
    s.box(navySeam, [x - 0.22, y + 1.348, z], [0.312, 0.274, 0.272]);
  }
  for (let i = 0; i < 40; i++) {
    const dx = random.next() * 1.28;
    const rise = (1.34 - dx) * 0.41;
    const z = (random.next() - 0.5) * 7.88;
    s.egg(i % 3 ? asphalt : leatherEdge, [x - dx - 0.26, y + 0.08, z], [0.29 + rise, rise + 0.19, 0.46 + random.next() * 0.43], 6);
    s.box(plaster[i % 4], [x - dx - 0.31, y + rise + 0.242, z], [0.366, 0.246, 0.646], 0.022, random.next() * 3);
  }
  for (const [z, yaw] of [
    [-1.11, 0.197],
    [1.84, -0.262],
  ])
    s.box(woodWarm, [x - 1.123, y + 0.73, z], [0.229, 0.193, 3.52], 0.021, yaw);
}

// Only the drawer end of the bench survives below the transom. The
// tool case has fallen open against the broken trestle.
function damagedBench(s: Sculpt) {
  const z = -3.25;
  const { redDark, silver, schoolBusYellow, tealDark } = palette;
  s.box(leather, [1.32, 0.45, z], [0.83, 0.89, 0.59]);
  for (const [i, offset] of [0.03, 0.07, 0.22].entries()) {
    const y = 0.2 + i * 0.26;
    s.box(woodWarm, [1.32, y, z + offset], [0.78, 0.237, 0.62]);
    s.box(silver, [1.32, y, z + offset + 0.317], [0.203, 0.049, 0.033]);
  }
  s.box(woodWarm, [1.18, 0.9, z], [1.34, 0.116, 0.69]);
  for (let i = 0; i < 4; i++) {
    const d = z - 0.26 + 0.17 * i;
    s.rod(i % 2 ? leatherEdge : woodWarm, [0.57, 0.87, d], [-0.29 - i * 0.071, 0.11, d], 0.104, 0.074, 4);
  }
  const caseZ = z + 0.78;
  s.box(redDark, [0.31, 0.18, caseZ], [0.76, 0.24, 0.36], 0.036);
  s.box(navySeam, [0.31, 0.305, caseZ], [0.68, 0.016, 0.31]);
  s.box(redDark, [0.31, 0.43, caseZ - 0.17], [0.76, 0.342, 0.072]);
  for (const [i, ink] of [schoolBusYellow, tealDark].entries()) {
    const x = 1.37 + i * 0.31;
    s.rod(ink, [x, 0.96, z], [x, 1.29, z], 0.141);
    s.rod(silver, [x, 1.29, z], [x, 1.33, z], 0.149);
  }
}

const sun = new Color(palette.windowGlow).multiplyScalar(6.75);
const daylight = new Vector3(0.267, -0.56, 0.795).normalize();
const paneCentres = [-0.697, -0.228, 0.242, 0.707];
const transom = { y: 2.619, z: -3.612 };
function litWindow(view: LevelViewHost) {
  const panes = new Sculpt();
  for (const x of paneCentres) panes.box(palette.windowGlow, [x, transom.y, transom.z], [0.395, 0.676, 0.027]);
  return new Mesh(panes.geometry(), view.materials!.get('windowGlow', 1.69));
}

/** The morning light comes in through the basement transom. Reuse the
 * practical cone batch, its depth fade and its moving column of dust. */
export class UnderTheShop extends Cellar {
  private readonly panes: Vector3[];
  constructor(view: LevelViewHost) {
    const room = view.districts()!.world.districts[0].layout.anchors['cellar-interior'].position;
    const [x, , z] = room;
    super(view, x, z, [x - 1.666, 2.21, z + 0.68]);
    const s = new Sculpt(view.quality() === 'low' ? 5 : 8);
    const random = new Rng(317, 'splintered pine');
    tornFloor(s, random);
    brokenWall(s, random);
    breach(s, random);
    damagedBench(s);
    this.model(s, x, z, 0, 'whole');
    const glass = litWindow(view);
    glass.position.set(x, 0, z);
    this.object.add(glass);
    this.panes = paneCentres.map(offset => new Vector3(x + offset, transom.y, z + transom.z + 0.055));
    this.scenery();
  }
  scenery() {
    this.object.visible = this.view.world.systems.missions?.state.l5?.phase === 'cellar';
  }
  override fieldLights() {
    const light = this.view.lighting();
    if (!this.object.visible || !light?.field.active) return;
    super.fieldLights();
    for (const [i, pane] of this.panes.entries()) {
      light.practicalEffects.pushBeam(pane, daylight, 5.41, i % 2 ? 12.6 : 8.1, sun);
    }
    const p = this.panes[1];
    light.field.push(
      footprint({
        type: 'point',
        color: 'light_window_warm',
        intensity: 5.7,
        range: 4.1,
        flicker: 'none',
        shadow: 'none',
        position: [p.x, p.y - 0.62, p.z + 1.18],
        direction: [0, -1, 0],
      }),
    );
  }
}
