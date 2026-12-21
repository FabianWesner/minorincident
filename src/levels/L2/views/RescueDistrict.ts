import { citrusBadge, marketFronts, mosaic, terrace, windowBays, windowStock, type MarketFront } from './shopDisplays';
import { footprint } from '../../../render/LightField';
import { palette } from '../../../data/palette';
import { bridgeApproachM } from '../rescueDressing';
import { bridgeApproach } from './bridgeApproach';
import { bayHardware, bayLights, baySpill, turnoutRack, washWater } from './apparatusBay';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import type { LevelViewHost } from '../../../render/levelView';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { paint } from '../../../render/district/signCanvas';
import { apron, crewEntry, dutyPane, engineDrive } from '../../../render/district/bayApron';
import { station, stationBorder, lintel } from '../../../render/district/bayTrim';
import { apparatusFloor, fireDept } from '../../../render/district/fireStationPanels';
import { l2, l2Station } from '../data';
import { grocer, paving } from './rescuePaving';

const brick = '#aa4936',
  wine = '#713639',
  butter = '#ffe7ac',
  teal = '#194849';
const east = Math.PI / 2;

function produce(s: Sculpt, x: number, color: string, low: boolean) {
  s.box('#694038', [x, 0.16, 0.41], [0.97, 0.31, 0.52]);
  for (let j = 0; j < 3; j++) s.box('#cb8351', [x, 0.07 + 0.121 * j, 0.68], [1, 0.094, 0.038]);
  for (const k of [-1, 1]) s.box('#e3a960', [x + k * 0.431, 0.196, 0.711], [0.08, 0.382, 0.023]);
  s.box('#3e453f', [x, 0.339, 0.413], [0.98, 0.036, 0.511]);
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 3; j++) {
      const u = x - 0.391 + i * 0.154 + 0.012 * Math.sin(4 * i + j);
      const v = 0.258 + j * 0.148;
      const h = 0.376 + 0.048 * Math.sin(0.63 * i) + 0.053 * (1 - j);
      s.egg(i % 3 || j % 2 ? color : '#fdaf34', [u, h, v], [0.085, 0.087, 0.089], low ? 5 : 7);
      if (!low && (i + j) % 3 === 1) s.egg('#6b972f', [u + 0.03, h + 0.081, v], [0.067, 0.023, 0.033], 5);
    }
  s.box(teal, [x, 0.285, 0.738], [0.277, 0.174, 0.024]);
  for (const k of [-1, 0, 1]) s.box(butter, [x + k * 0.057, 0.291, 0.756], [0.033, 0.061, 0.012]);
}

// Work in the two window frames already defined by the storefront. Keep
// both 2.6 m moving doorways clear to the full extent of the glass.
function shopfront(low: boolean, front: MarketFront) {
  const s = new Sculpt(8);
  const { left: a, right: b } = front;
  for (const [left, right] of windowBays(front)) {
    const x = (left + right) * 0.5,
      w = right - left;
    s.box(wine, [x, 0.472, 0.109], [w, 0.939, 0.043]);
    for (let i = 0; i < 5; i++) {
      const n = i % 2 ? 6 : 5;
      for (let j = 0; j < n; j++) {
        s.box(
          [brick, '#be6245', '#ae4938', '#b75641'][(i * 3 + j) % 4],
          [left + ((j + 0.5) * w) / n, 0.178 + i * 0.162, 0.138],
          [w / n - 0.024, 0.149, 0.03],
        );
      }
    }
    for (const z of [0.118, 0.173]) s.box(teal, [x, 0.082, z], [w, 0.16, 0.103]);
    s.box('#da9960', [x, 0.959, 0.128], [w, 0.137, 0.174], 0.026);
    s.box(butter, [x, 1.036, 0.123], [w, 0.038, 0.201]);
    for (const u of [left + 0.027, x, right - 0.027]) {
      s.box(teal, [u, 2.095, 0.133], [0.125, 2.135, 0.098]);
      s.box('#549080', [u, 2.095, 0.184], [0.028, 2.114, 0.013]);
    }
    s.box(teal, [x, 2.754, 0.132], [w, 0.065, 0.09]);
    windowStock(s, x, w, low);
    // The east bay nearest the corner is the crew's approach to the doors.
    if (x > 0) {
      produce(s, x - 0.534, '#a2bf35', low);
      produce(s, x + 0.529, '#fa5e2a', low);
    }
    // A scalloped valance and curved alternating canvas gores. The short
    // projection keeps trapped faces and the rescue animation in view.
    const n = 9;
    for (let j = 0; j < n; j++) {
      const l = left + (w * j) / n,
        r = left + (w * (j + 1)) / n;
      const col = j % 2 ? butter : '#2c7960';
      const cloth: Point[][] = [
        [3.13, 0.124],
        [3.073, 0.49],
        [2.942, 0.72],
        [2.79, 0.9],
        [2.704, 0.93],
      ].map(([h, z]) => [
        [r, h, z],
        [l, h, z],
      ]);
      s.sheet(col, cloth, [1, 1, 0.96, 0.78, 0.61]);
      s.sheet(
        col,
        cloth.map(row => row.reverse()),
        [0.65, 0.66, 0.54, 0.42, 0.394],
      );
      s.egg(col, [(l + r) * 0.5, 2.716, 0.93], [(r - l) * 0.504, 0.156, 0.036], 8);
    }
  }
  s.box('#183136', [(a + b) / 2, 3.287, 0.138], [b - a + 0.085, 0.525, 0.232], 0.037);
  s.box('#de8b38', [(a + b) / 2, 3.535, 0.15], [b - a + 0.12, 0.057, 0.287]);
  s.box('#fdd694', [0, 3.019, 0.14], [2.48, 0.036, 0.19]);
  return s;
}

// X/Z centre and extent, in metres. The same three slabs exclude the
// automatic lawn cover. Their surfaces have no effect on navigation.
const pavingBounds = {
  engine: [l2Station.x + 8.94, l2Station.z - 2.85, 6.28, 17.13],
  plaza: [-46.817 + l2.marketShiftX / 2, -40.12, 8.846 - l2.marketShiftX, 13.221],
  side: [-55.62 + l2.marketShiftX, -35.487, 8.744, 4.173],
} as const;
/** L1's baked courier-van apron (D-GROVE layout.py `paved apron under the van`), x/z centre and extent: its top is 5 cm up. */
const coveredApron = [-48.7925, -37.05, 6.4, 3.1] as const;
const apronTopM = 0.057;
const marketCorner = { x: -51.16 + l2.marketShiftX, z: -37.45 };
const lampDepthM = 1.32;
const marketLights = marketFronts.map(({ x, z, east: facesEast }) =>
  footprint({
    type: 'point',
    color: 'light_window_warm',
    intensity: 21,
    range: 7.1,
    flicker: 'none',
    position: [x + (facesEast ? lampDepthM : 0), 2.98, z + (facesEast ? 0 : lampDepthM)],
    direction: [0, -1, 0],
  }),
);
// Reflected beacon at the apron, timetable light and the street lamp by the gate.
const routePools = [
  [-71.6, 44.8, 'light_siren_red'],
  [-68.5, -9, 'light_neon_blue'],
  [18.3, 35, 'light_sodium'],
] as const;
const serviceLights = [
  ...bayLights,
  ...marketLights,
  ...routePools.map(([x, z, color]) =>
    footprint({
      type: 'point',
      color,
      intensity: 30,
      range: 6,
      flicker: 'none',
      position: [x, 2.4, z],
      direction: [0, -1, 0],
    }),
  ),
];
const beds = Object.values(pavingBounds);
export function rescuePaving(x: number, z: number) {
  return beds.some(([cx, cz, w, d]) => Math.abs(x - cx) < w * 0.5 + 0.18 && Math.abs(z - cz) < d * 0.5 + 0.18);
}

export class RescueDistrict extends DistrictDressing {
  // The cut fruit and juice stains share the same coordinates on the
  // tiled plaza. Paint them with the paving to avoid a decal per item.
  private coveredMarket(low: boolean) {
    const [cx, cz, w, d] = pavingBounds.plaza;
    const drops = new Sculpt(low ? 5 : 8);
    const colors = [palette.survivorRed, palette.schoolBusYellow, palette.foliageLight, palette.redDark];
    const radiusM = 0.088;
    const reachM = 2.71;
    const count = low ? 17 : 29;
    const spillX = -46.36,
      spillZ = -43.82;
    const pavedY = 0.009;
    const map = paint(872, 1212, c => {
      paving(c, false);
      c.translate(c.canvas.width / 2, c.canvas.height / 2);
      c.scale(c.canvas.width / w, c.canvas.height / d);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const r = radiusM * (1 + 0.14 * Math.cos(i * 3));
        const x = 0.76 * Math.cos(i * 2.4) - 0.58 * t;
        const z = reachM * t * t + 0.21 * Math.sin(i * 3.1);
        const ink = colors[i % colors.length];
        const h = r + pavedY;
        drops.egg(ink, [x, h, z], [r, r, r]);
        if (!low && i % 3 === 1) drops.egg(palette.foliageDark, [x + 0.044, h + r, z], [0.063, 0.023, 0.042], 5);
        c.save();
        c.translate(spillX + x - cx, spillZ + z - cz);
        if (i % 5 === 0) {
          c.globalAlpha = 0.38;
          c.fillStyle = ink;
          c.beginPath();
          c.ellipse(0.13, 0.06, 0.24, 0.091, 0.24 * i, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = 0.63;
        const stain = c.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 1.72);
        stain.addColorStop(0, palette.hairChestnut);
        stain.addColorStop(1, palette.hairChestnut + '00');
        c.fillStyle = stain;
        c.fillRect(-2 * r, -2 * r, 4 * r, 4 * r);
        c.restore();
      }
    });
    this.model(drops, spillX, spillZ, 0);
    const plaza = this.floor('plaza', map, cx, cz, w, d, pavedY, 0);
    // The district ground underneath these two overlays is lower than the
    // tiles. Register their tops for the boots and pooled contact shadows.
    plaza.updateMatrixWorld();
    this.view.districts()?.ground.add(plaza);
    // L1's courier-van apron (a baked dark slab 5 cm proud of the lawn) lies inside the plaza. PO 12-17 "L2 Seems like
    // there is piece of street on the boardwalk": the van is gone in L2, so cover the slab with the plaza's own tiles
    // (the same canvas region) and the boardwalk runs on without a road piece.
    const [lx, lz, lw, ld] = coveredApron;
    const source = map.image as HTMLCanvasElement,
      sx = source.width / w,
      sz = source.height / d;
    const crop = [(lx - lw / 2 - (cx - w / 2)) * sx, (lz - ld / 2 - (cz - d / 2)) * sz, lw * sx, ld * sz] as const;
    const tiles = paint(Math.round(crop[2]), Math.round(crop[3]), c => c.drawImage(source, ...crop, 0, 0, c.canvas.width, c.canvas.height));
    const covered = this.floor('loading', tiles, lx, lz, lw, ld, apronTopM, 0);
    covered.updateMatrixWorld();
    this.view.districts()?.ground.add(covered);
  }

  fieldLights() {
    const field = this.view.lighting()?.field;
    if (field?.active) for (const light of serviceLights) field.push(light);
  }

  constructor(private readonly view: LevelViewHost) {
    const host = view;
    super(host, 'rescue');
    // Match the forecourt blade and cap even at the lowest mesh tier.
    const stop = host.districts()?.world.districts[0]?.layout.placements.find(p => p.assetId === 'bld.gas-station');
    if (stop) {
      const [cx, , cz] = stop.position;
      const roof = new Sculpt(8);
      for (let i = -5; i <= 5; i++) {
        const v = i * 0.87;
        roof.box(i % 2 ? '#829793' : '#879e9c', [1.788, 5.166, v], [6.36, 0.086, 0.87]);
        roof.box('#49626a', [1.788, 5.22, v + 0.42], [6.36, 0.04, 0.038]);
      }
      this.model(roof, cx, cz, east);
      const blade = paint(512, 224, c => {
        c.fillStyle = teal;
        c.fillRect(0, 0, 512, 224);
        c.fillStyle = '#db5136';
        c.fillRect(0, 154, 512, 70);
        c.fillStyle = butter;
        c.font = 'italic 900 166px Arial';
        c.fillText('FUEL', 248, 91);
        c.font = 'bold 48px Arial';
        c.fillText('OPEN  24  HRS', 256, 193);
      });
      for (const side of [-1, 1]) this.sign(blade, cx - 4.579 + side * 0.245, 6.821, cz - 3.396, 3.24, 1.4, side * east);
    }
    this.object.name = 'Grove • firelight';
    const low = host.quality() === 'low';
    const { x, z } = l2Station;
    // The station is the same address where the first courier shift ends.
    this.floor('apparatus', paint(1120, 832, apparatusFloor), x - 1.65, z - 0.9, 8.405, 6.25, 0.534, east, baySpill());
    this.model(turnoutRack(low), x + 0.13, z - 1.12, east, true);
    this.model(station(), x - 4.49, z + 0.9, east);
    this.model(lintel(), x + 1.96, z + 0.81, east);
    this.sign(
      paint(1640, 320, c => fireDept(c, 'S U N S E T   G R O V E')),
      x + 1.96,
      4.76,
      z + 0.81,
      6.21,
      1.21,
      east,
    );
    const border = stationBorder(low);
    crewEntry(border, low);
    bayHardware(border, low);
    this.model(border, x, z, 0, true);
    this.sign(paint(384, 384, dutyPane), x + 2.035, 1.982, z - 4.42, 0.72, 0.696, east, true);
    this.floor('apron', paint(1392, 474, engineDrive), x + apron.x, z, apron.width, apron.depth, apron.y, east, washWater());
    const [ex, ez, ew, ed] = pavingBounds.engine;
    this.floor(
      'engine',
      paint(1392, 632, c => paving(c, true)),
      ex,
      ez,
      ed,
      ew,
      0.009,
      east,
      washWater(),
    );

    this.model(bridgeApproach(low), bridgeApproachM.x, bridgeApproachM.z, 0, 'whole');
    this.coveredMarket(low);
    this.floor('terrace', paint(704, 1760, mosaic), terrace.x, terrace.z, terrace.widthM, terrace.depthM, terrace.topM, 0);
    const badge = new Sculpt(low ? 6 : 10);
    citrusBadge(badge, low);
    this.model(badge, marketCorner.x, marketCorner.z, east / 2, true);
    const label = paint(1300, 180, grocer);
    const signDepthM = 0.268;
    for (const front of marketFronts) {
      const yaw = front.east ? east : 0;
      this.model(shopfront(low, front), front.x, front.z, yaw, true);
      this.sign(label, front.x + signDepthM * Math.sin(yaw), 3.285, front.z + signDepthM * Math.cos(yaw), 3.31, 0.458, yaw, true);
    }
    const side = this.floor(
      'side',
      paint(784, 392, c => paving(c, false)),
      ...pavingBounds.side,
      0.009,
      0,
    );
    side.updateMatrixWorld();
    this.view.districts()?.ground.add(side);
  }
}
