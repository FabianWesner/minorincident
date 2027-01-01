import { l4 } from '../data';
import { fairDrapery, hall } from './fairDrapery';
import { hardwareName } from '../../../render/district/ShopFloor';
import { checkInLights, hardwareFascia, northRow, reliefPools, shopFront, streetColours } from './reliefRoute';
import type { LevelViewHost } from '../../../render/levelView';
import { cityFlag, registration, standard, stations, supplyStandard } from './reception';
import { Sculpt } from '../../../render/props/Sculpt';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { paint } from '../../../render/district/signCanvas';
import { memorial, plaque, seafarers } from './peaceGarden';
import { harbourSquare } from './harbourSquare';
import { header } from '../../../render/district/plazaTiles';

const ink = '#19384a',
  sea = '#2b6775',
  cream = '#ffefc9',
  sun = '#ffb537',
  red = '#e65534';

function lamp(s: Sculpt, x: number, y: number, z: number) {
  s.profile(
    ink,
    [x, y, z],
    [
      [0, 0.106, 0.106],
      [0.049, 0.101, 0.101],
      [0.073, 0.076, 0.076],
    ],
  );
  s.profile(
    sun,
    [x, y + 0.067, z],
    [
      [0, 0.074, 0.074],
      [0.126, 0.074, 0.074],
      [0.162, 0.053, 0.053],
      [0.17, 0.029, 0.029],
    ],
  );
  s.box(cream, [x, y + 0.161, z + 0.073], [0.057, 0.088, 0.007]);
}

/** The middle of the supply counter, whose front is to the east. */
const desk = { x: -25.2, z: 0.6 };

/** Fit the quartermaster's equipment to the folding desk. The centre
 * of the mat is reserved for the original story prop. */
function supply(low: boolean) {
  const s = new Sculpt(low ? 6 : 10);
  s.box(ink, [0, 0.548, 0.332], [1.94, 0.595, 0.117]);
  s.box(sea, [0, 0.48, 0.395], [1.96, 0.471, 0.025]);
  s.box(cream, [0, 0.175, 0.397], [1.92, 0.133, 0.026]);
  s.box(red, [0, 0.144, 0.413], [1.92, 0.055, 0.021]);
  s.box(ink, [0, 0.865, 0.402], [2.015, 0.104, 0.035]);
  for (const k of [-1, 1]) {
    s.box(ink, [k * 0.976, 0.505, 0], [0.042, 0.78, 0.772]);
    s.box(sea, [k * 0.999, 0.505, 0], [0.014, 0.667, 0.709]);
    s.box(sun, [k * 0.994, 0.888, 0], [0.068, 0.064, 0.814]);
    s.box(sun, [k * 0.9, 0.867, 0.424], [0.18, 0.076, 0.034]);
    s.box(cream, [k * 0.917, 0.526, 0.415], [0.062, 0.428, 0.027]);
    for (const z of [-0.3, 0.3]) {
      s.box(ink, [k * 0.953, 0.456, z], [0.086, 0.824, 0.082]);
      s.box(sun, [k * 0.953, 0.15, z], [0.092, 0.106, 0.088]);
    }
  }
  // The step the quartermaster stands on: two planks on a crate.
  const { step } = l4.calm,
    [w, d] = [2 * step.halfZ, 2 * step.halfX],
    [cx, cz] = [desk.z - step.z, step.x - desk.x];
  for (const k of [-1, 1]) s.box('#a9794c', [cx, step.topM - 0.025, cz + (k * d) / 4], [w, 0.05, d / 2 - 0.02]);
  s.box('#7d5636', [cx, (step.topM - 0.05) / 2, cz], [w - 0.06, step.topM - 0.05, d - 0.06]);
  // Folded blankets bound with webbing over the issued field case.
  for (let i = 0; i < 3; i++) {
    s.box([sea, '#89a49b', '#c1ccad'][i], [-0.512, 1.128 + i * 0.09, 0.013], [0.523, 0.103, 0.371], low ? 0 : 0.039);
  }
  for (const x of [-0.663, -0.361]) s.box('#896342', [x, 1.21, 0.013], [0.061, 0.293, 0.386], low ? 0 : 0.016);
  lamp(s, 0.866, 0.91, -0.205);
  supplyStandard(s, low);
  return s;
}

export class Fairhaven extends DistrictDressing {
  private readonly pools: ReturnType<typeof reliefPools>;
  constructor(private readonly sceneView: LevelViewHost) {
    const host = sceneView;
    super(host, 'fairhaven');
    this.object.name = 'Fairhaven • reception';
    const low = host.quality() === 'low',
      east = Math.PI / 2;
    this.model(streetColours(), 0, 0, 0, true);
    this.model(fairDrapery(), hall.x, hall.z, 0, true);
    this.model(northRow(), 0, 0, 0, true);
    this.model(checkInLights(), 0, 0, 0);
    const door = host.world.systems.missions!.def.anchors['l4-cellar-door'];
    // The trigger is out on the pavement, 1.86 m in front of the store.
    const { signY, width, height, overhang, setback } = shopFront;
    const fasciaZ = door.z - setback;
    this.model(hardwareFascia(), door.x, fasciaZ, 0, true);
    this.sign(paint(900, 170, hardwareName), door.x, signY, fasciaZ + overhang + 0.006, width, height, 0, true);
    this.pools = reliefPools(door.x, fasciaZ + overhang);
    this.floor('square', paint(low ? 1024 : 1792, low ? 1550 : 2712, harbourSquare), -17, 6.75, 38, 57.5, 0.058, 0);
    this.model(seafarers(low), memorial.x, memorial.z, east);
    this.sign(paint(504, 188, plaque), memorial.x + memorial.depth, memorial.plateY, memorial.z, 1.35, 0.518, east);
    const { x: deskX, z: deskZ } = desk;
    this.model(supply(low), deskX, deskZ, east);
    this.sign(paint(880, 240, cityFlag), deskX + standard.faceZ, standard.panelY, deskZ, standard.width, standard.height, east);
    this.sign(
      paint(640, 144, c => header(c, 'SUPPLY')),
      -24.78,
      0.53,
      0.6,
      1.686,
      0.415,
      east,
    );
    this.sign(paint(1536, 74, stations), registration.x, registration.y, registration.z, registration.spanM, 0.293, 0);
    this.sign(
      paint(900, 156, c => header(c, 'REGISTRATION')),
      -19.995,
      2.43,
      -8.8,
      3.526,
      0.603,
      east,
    );
  }

  fieldLights() {
    const field = this.sceneView.lighting()?.field;
    if (!field?.active || this.sceneView.world.systems.missions?.state.l4?.descendAt) return;
    for (const pool of this.pools) field.push(pool);
  }
}
