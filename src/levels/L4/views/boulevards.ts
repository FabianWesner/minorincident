import type { DistrictLayout } from '../../../content/districts/types';
import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';

const grade = { lane: 0.012, sideStreet: 0.008, curb: 0.13, lines: 0.016, drains: 0.016 };
const paint = { crossing: 0.46, dash: 1.07, section: 4.2, shoulder: 0.37, gate: 4.8 };
const both = [-1, 1];
const { asphalt, sidewalk, canvasTan, khakiSeam, uiDark, grass, schoolBusYellow, picketWhite } = palette;

function avenue([[x0, z0], , [x1, z1]]: DistrictLayout['surfaces'][number]['polygon']) {
  const eastWest = x1 - x0 > z1 - z0;
  return {
    eastWest,
    start: eastWest ? x0 : z0,
    end: eastWest ? x1 : z1,
    axis: eastWest ? (z0 + z1) / 2 : (x0 + x1) / 2,
    half: (eastWest ? z1 - z0 : x1 - x0) / 2,
  };
}
type Avenue = ReturnType<typeof avenue>;

function markings(s: Sculpt, road: Avenue, network: Avenue[]) {
  const { start, end, axis, eastWest, half } = road;
  const cross = network.filter(r => r.eastWest !== eastWest && r.axis >= start && r.axis <= end);
  const mark = (at: number, offset: number, width: number, span: number, ink: string, height = grade.lines) => {
    const u = axis + offset;
    s.box(ink, eastWest ? [at, height, u] : [u, height, at], eastWest ? [width, 0.008, span] : [span, 0.008, width]);
  };
  // Each zebra fits between the opposing pavement mouths. No phantom
  // crossing on the lakeside of a T junction.
  for (const other of cross) {
    for (const dir of both) {
      const edge = other.axis + dir * (other.half + 1.26);
      if (edge <= start || edge >= end) continue;
      for (let i = 1 - half; i < half; i += 0.872) mark(edge, i, 1.79, paint.crossing, canvasTan);
      mark(edge + dir * 1.53, dir * half * 0.52, 0.226, half * 0.92, picketWhite);
    }
  }
  for (let at = start + 1.66; at < end; at += paint.section) {
    if (cross.some(j => Math.abs(j.axis - at) < j.half + paint.gate)) continue;
    for (const k of both) {
      const edge = k * (half - paint.shoulder);
      mark(at, edge, paint.section - 0.03, 0.15, schoolBusYellow);
      mark(at, edge - k * 0.23, paint.section - 0.03, 0.075, canvasTan);
      mark(at, edge - k * 0.5, 0.57, 0.21, picketWhite);
      if (Math.abs(Math.round(at / paint.section)) % 3 === 0) {
        mark(at, edge + k * 0.208, 0.87, 0.244, uiDark, grade.drains);
        for (let i = -2; i <= 2; i++) mark(at + i * 0.139, edge + k * 0.208, 0.05, 0.214, khakiSeam);
      }
    }
    if (eastWest) {
      for (const k of both) mark(at, k * 0.093, paint.dash + 0.137, 0.081, schoolBusYellow);
    } else mark(at, 0, paint.dash, 0.119, picketWhite);
  }
}

/** Street widths, slab heights and curb breaks come from the layout survey.
 * The paving under the camp has its own painted finish over this support. */
export function boulevards(layout: DistrictLayout) {
  const roads = new Sculpt(),
    walks = new Sculpt(),
    lawns = new Sculpt(),
    lines = new Sculpt();
  const network = layout.surfaces.filter(p => p.surface === 'asphalt').map(p => avenue(p.polygon));
  for (const { surface, polygon, height } of layout.surfaces) {
    const [[x0, z0], , [x1, z1]] = polygon;
    const dx = x1 - x0,
      dz = z1 - z0,
      x = (x0 + x1) / 2,
      z = (z0 + z1) / 2;
    if (surface === 'grass') {
      // The garden extension shares two corners with the main lawn.
      const bounds = layout.bounds;
      const loX = Math.min(...bounds.map(p => p[0])),
        hiX = Math.max(...bounds.map(p => p[0]));
      const loZ = Math.min(...bounds.map(p => p[1])),
        hiZ = Math.max(...bounds.map(p => p[1]));
      lawns.box(grass, [(loX + hiX) / 2, -0.12, (loZ + hiZ) / 2], [hiX - loX, 0.24, hiZ - loZ]);
      const extension = polygon.filter(p => p[0] > hiX);
      if (extension.length === 2)
        lawns.box(
          grass,
          [(hiX + extension[0][0]) / 2, -0.12, (extension[0][1] + extension[1][1]) / 2],
          [extension[0][0] - hiX, 0.24, Math.abs(extension[1][1] - extension[0][1])],
        );
    } else if (surface === 'asphalt') {
      const h = dx > dz ? grade.lane : grade.sideStreet;
      roads.box(asphalt, [x, h / 2, z], [dx, h, dz]);
    } else if (surface === 'tile' && height) {
      walks.box(sidewalk, [x, height / 2, z], [dx, height, dz]);
      if (height !== grade.curb) continue;
      const along = dx > dz;
      for (const dir of both) {
        const edge = dir * ((along ? dz : dx) * 0.5 - 0.143);
        lines.box(
          khakiSeam,
          [x + (along ? 0 : edge), height + 0.004, z + (along ? edge : 0)],
          along ? [dx, 0.009, 0.052] : [0.052, 0.009, dz],
        );
      }
    } else if (surface === 'gravel' && height) {
      roads.box(asphalt, [x, height / 2, z], [dx, height, dz]);
    }
  }
  // Vehicle gate from the square to the avenue.
  roads.box(asphalt, [7.95, 0.006, 5.75], [12.1, 0.012, 6.5]);
  for (const road of network) markings(lines, road, network);
  // Continue the road beyond the rail so the termination stays out of
  // frame. This extension lies wholly outside the playable footprint.
  for (const r of network) {
    if (!r.eastWest) continue;
    const runout = 32;
    roads.box(asphalt, [r.start - runout * 0.5, grade.lane * 0.5, r.axis], [runout, grade.lane, 2 * r.half]);
    for (let t = paint.section * 0.5; t < runout; t += paint.section)
      lines.box(canvasTan, [r.start - t, grade.lines, r.axis], [paint.dash, 0.008, 0.085]);
  }
  return { roads, walks, lawns, lines };
}
