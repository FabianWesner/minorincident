import { Mesh } from 'three/webgpu';
import { bakery, boardedCounter, chalk, dispensary } from './lastOrders';
import { float } from 'three/tsl';
import type { LevelViewHost } from '../../../render/levelView';
import { footprint } from '../../../render/LightField';
import { singedSquare } from './singedSquare';
import { paint } from '../../../render/district/signCanvas';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { salvage } from './ruins';
import { oldIntake } from './oldIntake';
import { entrancePools, lampGlass } from './platformLights';
import { opening } from './opening';
import { passage, tunnel } from './passage';

export class Aftermath extends DistrictDressing {
  private readonly pools;
  private readonly landing;
  constructor(
    private view: LevelViewHost,
    square: (c: CanvasRenderingContext2D) => void,
  ) {
    super(view, 'aftermath');
    this.object.name = 'Fairhaven • six hours later';
    const low = view.quality() === 'low',
      district = view.districts()!;
    this.floor(
      'burns',
      paint(low ? 1024 : 1792, low ? 1550 : 2712, c => singedSquare(c, square)),
      -17,
      6.75,
      38,
      57.5,
      0.058,
      0,
      {
        ashSweep: float(0.68),
      },
    );
    const layout = district.world.districts[0].layout;
    const [rx, , rz] = layout.anchors['l5-hide-rosa'].position;
    const pharmacy = layout.placements.find(p => p.assetId === 'bld.pharmacy' && Math.hypot(p.position[0] - rx, p.position[2] - rz) < 1);
    if (pharmacy) this.model(dispensary(), pharmacy.position[0], pharmacy.position[2], 0);
    this.model(boardedCounter(), bakery.x, bakery.edge, 0, true);
    this.sign(paint(696, 228, chalk), bakery.x, bakery.centre, bakery.edge, bakery.width, bakery.height, 0, true);
    this.model(oldIntake(district.world.districts[0].decay.placements, low), 0, 0, 0);
    for (const patch of salvage(district, low)) this.model(patch, 0, 0, 0);
    const [x, , z] = layout.placements.find(p => p.assetId === 'bld.metro-entrance')!.position;
    this.landing = opening(view, 'bld.metro-entrance', { x, z: z - 2.77 }, 0, 2.39, 0.15, 1.17, 1.01);
    const offset = (tunnel.halfWidth + tunnel.outside) / 2;
    const lamps = new Mesh(lampGlass(offset, tunnel.front), view.materials!.get('windowGlow', 1.67));
    lamps.position.set(x, 0, z);
    this.object.add(lamps);
    this.pools = entrancePools(x, z, offset, tunnel.front);
    this.pools.push(
      footprint({
        type: 'point',
        color: 'light_window_warm',
        intensity: 4.1,
        range: 5.3,
        flicker: 'none',
        shadow: 'none',
        position: [x, 3.38, z + 3.776],
        direction: [0, -1, 0],
      }),
    );
    this.pools.push(footprint({
      type: 'point', color: 'light_window_warm', intensity: 2.6, range: 3.4, flicker: 'none', shadow: 'none',
      position: [x + 1.24, 1.46, z - 5.13], direction: [0, -1, 0],
    }));
    this.model(passage(low), x, z, 0, 'whole');
  }
  scenery() {
    this.landing.scenery!();
  }
  override dispose() {
    this.landing.dispose();
    super.dispose();
  }
  fieldLights() {
    const field = this.view.lighting()?.field;
    if (field?.active) for (const pool of this.pools) field.push(pool);
  }
}
