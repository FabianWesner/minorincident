import { viaductDetails } from './viaduct';
import { badgeBay, civicFront } from './precinctFront';
import { commandLabel, commandPost, assemblyTent, waiting, waitingBenches } from './commandPost';
import { shopTiles } from './marketRow';
import { powerLine } from '../responsePosts';
import { ballast, freight, freightBed, siding, spanTruss, spur, serviceCables } from './freightYard';
import { float, uv } from 'three/tsl';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { paint } from '../../../render/district/signCanvas';
import type { LevelViewHost } from '../../../render/levelView';
import { boardingTower } from './transitSteel';
import { alley, boardingPad, loadingPad, loadingBays, arrival, canopy, embark, forecourt, plaque, transit } from './precinctPaint';
import { l3ArmyOffset } from '../data';

const alleyCentres = [-90, -15, 85];

/** Decoration follows the existing buildings and gate. All surfaces stay
 * below the pavement edge and the view owns no obstacles. */
export class StationYard extends DistrictDressing {
  constructor(host: LevelViewHost) {
    super(host, 'avenues');
    this.object.name = 'Sunset Grove • shift change';
    const low = host.quality() === 'low',
      east = Math.PI / 2;
    const { x, z, width, height, relief, centre } = badgeBay;
    this.model(civicFront(low), x, z, 0, true);
    this.sign(paint(950, 300, plaque), x, centre, z + relief, width, height, 0, true);
    this.model(assemblyTent(low), commandPost.x, commandPost.z, 0, true);
    this.sign(
      paint(1024, 68, commandLabel),
      commandPost.x,
      commandPost.signY,
      commandPost.z + commandPost.front + 0.037,
      3.42,
      0.227,
      0,
      true,
    );
    this.model(waitingBenches(low), waiting.centreX, waiting.front, 0);
    this.sign(paint(1024, 84, canopy), -143.826, 2.604, -9.7, 4.064, 0.333, east, true);
    this.floor('desk', paint(low ? 700 : 1400, low ? 775 : 1550, forecourt), -135, -12.25, 14, 15.5, 0.059, 0);
    this.floor('bridge', paint(980, 484, arrival), -153.2, 0, 9.8, 4.84, 0.025, 0);
    this.shops(host);
    this.paths(low);
    this.viaduct(low);
    this.model(viaductDetails(host.districts()!.world.districts[0].decay.placements, low), 0, 0, 0, true);
    this.busStop(low);
  }

  private shops(host: LevelViewHost) {
    const floor = paint(448, 448, shopTiles);
    for (const lot of host.districts()!.world.districts[0].decay.placements) {
      const z = lot.position[2];
      const bounds = lot.visualAabb;
      if (bounds && z < -14 && z > -23 && (lot.assetId === 'bld.pharmacy' || lot.assetId === 'bld.cafe-corner')) {
        const { min, max } = bounds;
        this.floor('shop', floor, (min[0] + max[0]) / 2, (min[2] + max[2]) / 2, max[0] - min[0], max[2] - min[2], 0.014, 0);
      }
    }
  }

  private paths(low: boolean) {
    // Measured gravel height + 9 mm, below the existing decal layer.
    const paintY = 0.059;
    const path = paint(low ? 144 : 288, low ? 1008 : 2016, alley);
    for (const x of alleyCentres) {
      this.floor('path', path, x, 13, 3, 21, paintY, 0);
      this.floor('path', path, x, -12.5, 3, 20, paintY, Math.PI);
    }
  }

  private viaduct(low: boolean) {
    this.model(serviceCables(low), powerLine.start, powerLine.z, 0, 'whole');
    this.floor(
      'depot',
      paint(low ? 928 : 1856, low ? 448 : 896, loadingBays),
      loadingPad.x,
      loadingPad.z,
      loadingPad.width,
      loadingPad.depth,
      0.024,
      0,
      { ashSweep: float(0.94) },
    );
    this.model(spanTruss(low), freight.x, 0, 0, 'whole');
    this.model(siding(), spur.x, spur.z, 0, 'whole');
    this.floor('ballast', paint(low ? 1024 : 2048, low ? 120 : 240, ballast), spur.x, spur.z, spur.length, spur.width, 0.022, 0);
    const endOfLane = uv().x.sub(0.5).abs().smoothstep(0.4, 0.5);
    this.floor(
      'siding',
      paint(low ? 1024 : 2048, low ? 256 : 512, freightBed),
      freight.x,
      0,
      freight.width,
      freight.depth,
      freight.bed,
      0,
      { ashSweep: endOfLane.oneMinus().mul(0.91) },
    );
  }

  private busStop(low: boolean) {
    // Repeated foot traffic clears the central waiting lanes. Blend back
    // into the untouched ash at each edge, leaving individual tracks live.
    const edge = uv().sub(0.5).abs();
    const swept = edge.x.smoothstep(0.23, 0.5).oneMinus().mul(edge.y.smoothstep(0.23, 0.5).oneMinus()).mul(0.68);
    const busX = 149 + l3ArmyOffset;
    this.floor('buses', paint(low ? 1200 : 1920, low ? 398 : 637, embark), busX, 0, 24, 7.96, 0.059, 0, { ashSweep: swept });
    const platform = paint(low ? 960 : 1920, low ? 392 : 784, boardingPad);
    for (const side of [-1, 1]) {
      this.floor('platform', platform, busX, side * 8.9, 24, 9.8, 0.024, side > 0 ? Math.PI : 0, { ashSweep: float(0.85) });
    }
    this.model(boardingTower(low), busX - 1.6, -2.3, 0, true);
    this.sign(paint(750, 360, transit), busX - 1.6, 3.34, -2.181, 2.445, 1.173, 0, true);
  }
}
