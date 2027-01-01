import { cellarGrade, cellarRig } from './cellarLight';
import { Box3, Mesh, SphereGeometry, Vector3 } from 'three/webgpu';
import { Rng } from '../../core/Rng';
import { palette } from '../../data/palette';
import { stockShelf, wool } from './StoreRoom';
import { DistrictDressing } from './DistrictDressing';
import { bone, box, honey, paint, sea } from './signCanvas';
import { presentationOf } from '../../presentation/levelPresentation';
import { footprint } from '../LightField';
import type { LevelViewHost } from '../levelView';
import { Sculpt } from '../props/Sculpt';

export function hardwareName(c: CanvasRenderingContext2D) {
  box(c, 0, 0, 900, 170, sea);
  c.fillStyle = bone;
  c.font = '900 99px Arial';
  c.fillText('KESSLER’S', 450, 58);
  c.fillStyle = honey;
  c.font = 'bold 43px Arial';
  c.fillText('H A R D W A R E', 450, 135);
}

const { leather, leatherEdge, woodWarm, brick, khakiSeam, asphalt, navySeam, silver } = palette;
const slab = { halfWidth: 3.41, halfDepth: 4.41, west: 3.05, north: 3.24, lip: 0.42 };
const outer = 12;

// Cutting bench below the barred window. Keep all stock against the
// north wall, behind the existing barrel line and off the stair landing.
function workbench(s: Sculpt) {
  const centre = 0.71;
  const wall = -3.48;
  const oak = palette.woodWarm;
  s.box(oak, [centre, 0.872, wall + 0.201], [2.26, 0.118, 0.724], 0.027);
  for (const x of [centre - 0.97, centre + 0.97]) {
    s.box(leather, [x, 0.414, wall + 0.41], [0.127, 0.85, 0.123]);
    s.box(silver, [x, 0.126, wall + 0.41], [0.141, 0.14, 0.141]);
  }
  s.box(navySeam, [centre, 1.56, wall], [2.14, 1.243, 0.124], 0.045);
  for (const y of [1.01, 2.138]) s.box(oak, [centre, y, wall + 0.063], [2.18, 0.081, 0.105]);
  const tins = [palette.tealDark, palette.redDark, palette.schoolBusYellow];
  for (const [i, colour] of tins.entries()) {
    const x = centre - 0.88 + i * 0.34;
    s.rod(colour, [x, 0.93, wall + 0.326], [x, 1.321, wall + 0.326], 0.148);
    s.rod(silver, [x, 1.31, wall + 0.326], [x, 1.35, wall + 0.326], 0.159);
    s.box(palette.picketWhite, [x, 1.135, wall + 0.469], [0.143, 0.137, 0.018]);
  }
  const caseX = centre + 0.54;
  s.box(palette.redDark, [caseX, 1.058, wall + 0.34], [0.729, 0.251, 0.348], 0.046);
  for (const offset of [-0.19, 0.19]) {
    s.box(silver, [caseX + offset, 1.101, wall + 0.518], [0.061, 0.093, 0.023]);
    s.box(navySeam, [caseX + offset, 1.244, wall + 0.34], [0.053, 0.162, 0.058]);
  }
  s.box(navySeam, [caseX, 1.324, wall + 0.34], [0.431, 0.065, 0.071], 0.018);
}

/** A slice through the hardware store. The far shop floor stays at street
 * height. The near side steps down below the sightline to the stair. */
export class ShopFloor extends DistrictDressing {
  private readonly pendantLight;
  private readonly benchLight;
  private readonly bench: Box3;
  constructor(private readonly view: LevelViewHost) {
    const [x, , z] = view.districts()!.world.districts[0].layout.anchors['cellar-interior'].position;
    super(view, 'cellar');
    // The bench, tool board and tins are dressing, outside the district camera colliders.
    this.bench = new Box3(new Vector3(x - 0.42, 0, z - 3.65), new Vector3(x + 1.84, 2.44, z - 2.91));
    view.view.streetTrim = this.bench;
    const bulb: [number, number, number] = [x - 1.666, 2.21, z + 0.68];
    this.pendantLight = footprint({
      type: 'point',
      color: 'light_window_warm',
      intensity: 8,
      range: 4.9,
      flicker: 'none',
      shadow: 'none',
      position: bulb,
      direction: [0, -1, 0],
    });
    this.benchLight = footprint({
      type: 'point',
      color: 'light_neon_blue',
      intensity: 13,
      range: 5.2,
      flicker: 'none',
      shadow: 'none',
      position: [x, 2.4, z - 3.46],
      direction: [0, -1, 0],
    });
    this.floor('runner', paint(500, 980, wool), x - 0.19, z + 0.625, 1.926, 3.776, 0.103, 0);
    const glass = new Mesh(new SphereGeometry(0.146, 12, 8), view.materials!.get('windowGlow', 2.45));
    glass.position.set(...bulb);
    glass.scale.y = 1.22;
    this.object.add(glass);
    const s = new Sculpt(view.quality() === 'low' ? 5 : 8);
    const rng = new Rng(87, 'stockroom');
    for (const sign of [-1, 1]) {
      const level = sign < 0 ? slab.west : slab.lip;
      const width = outer - slab.halfWidth;
      const depth = outer - slab.halfDepth;
      const side = sign * (slab.halfWidth + width / 2);
      const end = sign * (slab.halfDepth + depth / 2);
      const height = sign < 0 ? slab.north : slab.lip;
      s.box(leather, [side, level / 2, 0], [width, level, outer * 2]);
      s.box(leatherEdge, [0, height / 2, end], [slab.halfWidth * 2, height, depth]);
      // Short, staggered floorboards. Keep the two outside courses out of
      // the stair well, even where individual boards have torn away.
      const boards = 21;
      for (let j = 0; j < boards; j++) {
        const color = rng.next() < 0.58 ? leather : leatherEdge;
        const length = 3.82 + rng.next() * 0.74;
        const x = sign * (slab.halfWidth + length * 0.5 + 0.09);
        const z = (j - 10) * 0.478;
        s.box(color, [x, level + 0.061, z], [length, 0.134, 0.463]);
        s.box(color, [(j - 10) * 0.32, height + 0.065, end], [0.308, 0.155, depth]);
        if (j % 3 !== 0) continue;
        const head = sign * (slab.halfWidth + 0.29 + rng.next() * 0.23);
        s.egg(silver, [head, level + 0.13, z], [0.031, 0.02, 0.031]);
      }
      for (const inset of [0.2, 1.87, 3.54]) {
        const x = sign * (slab.halfWidth + inset);
        s.box(leatherEdge, [x, level - 0.057, 0], [0.213, 0.167, 9.96]);
      }
      for (let i = 0; i < 74; i++) {
        const u = (rng.next() - 0.5) * 12;
        const v = sign * (0.39 + rng.next() * 4.6);
        const size = 0.087 + 0.21 * rng.next();
        const color = [brick, asphalt, leatherEdge, khakiSeam][i % 4];
        // Reserve rounded edges for large chunks. Small shards use indexed box faces.
        const bevel = size > 0.22 ? 0.024 : 0;
        s.box(color, [v + sign * slab.halfWidth, level + 0.223, u], [size, 0.112, size * 1.7], bevel, i);
        if (Math.abs(u) < slab.halfWidth)
          s.box(color, [u, height + 0.116, v + sign * slab.halfDepth], [size, 0.15, size * 1.51], bevel, -i);
      }
    }
    const wall = -slab.halfDepth - 0.21;
    for (const x of [-2.93, 0, 2.93]) {
      s.box(woodWarm, [x, slab.north + 0.619, wall], [0.28, 1.227, 0.294], 0.014);
      s.box(navySeam, [x, slab.north + 0.145, wall], [0.296, 0.204, 0.331]);
    }
    s.box(leatherEdge, [0, slab.north + 1.231, wall], [6.383, 0.285, 0.323], 0.028);
    for (const x of [-1.46, 1.46]) {
      s.box(navySeam, [x, slab.north + 0.094, wall], [2.726, 0.177, 0.334]);
      s.box(woodWarm, [x, slab.north + 0.113, wall], [2.688, 0.187, 0.412]);
    }
    stockShelf(s);
    workbench(s);
    // A hooded task light over the tins gives the blue pool a visible source.
    s.box(navySeam, [0.71, 2.37, -3.43], [2.03, 0.14, 0.33]);
    s.box(palette.picketWhite, [0.71, 2.29, -3.39], [1.84, 0.063, 0.25]);

    this.sign(paint(900, 170, hardwareName), x + 0.71, 1.749, z - 3.401, 1.92, 0.364, 0, 'whole');
    this.model(s, x, z, 0, 'whole');
    this.object.visible = false;
  }

  override dispose() {
    if (this.view.view.streetTrim === this.bench) this.view.view.streetTrim = undefined;
    super.dispose();
  }

  fieldLights() {
    if (!this.object.visible) return;
    const field = this.view.lighting()?.field;
    if (!field?.active) return;
    field.push(this.pendantLight);
    field.push(this.benchLight);
  }

  lightRig() {
    const light = this.view.lighting();
    const inside = !!presentationOf(this.view.world).lighting?.indoor?.(this.view.world);
    if (light && this.object.visible && !inside) {
      // Restore preset channels that the exterior day cycle leaves untouched.
      const { nodes, values } = light.look;
      nodes.gradeAmount.value = values.gradeAmount;
      nodes.vignette.value = values.vignette;
      nodes.cloudShadow.value = values.cloudShadow;
      nodes.bounce.value.set(values.bounce);
    }
    this.object.visible = inside;
    if (light && inside) cellarRig(light);
  }

  lighting() {
    const light = this.view.lighting();
    if (!light || !this.object.visible) return;
    const { camera, cameraTarget } = this.view.view;
    cellarGrade(light, camera.position.distanceTo(cameraTarget));
  }
}
