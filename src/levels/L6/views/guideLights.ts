import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';
import { l6 } from '../data';
import { carriageCentres, sidingZ } from './siding';

const { navySeam, brass, windowGlow, picketWhite, backpackTeal, schoolBusYellow } = palette;
const sides = [-1, 1];
const centreZ = 15;
const rim = 3.31;
const lampPitch = 6;
const railHeight = 4.26;

// Two rows of shaded troughs running along the evacuation path. Only the
// diffusers and train destination strips are supplied by the mains.
function troughs(trim: Sculpt, mains: Sculpt) {
  for (let x = -24; x <= 24; x += lampPitch) {
    for (const z of [4.1, 9.16]) {
      trim.box(navySeam, [x, railHeight, z], [3.47, 0.188, 0.48]);
      trim.box(brass, [x, railHeight - 0.079, z], [3.52, 0.051, 0.516]);
      mains.box(picketWhite, [x, railHeight - 0.143, z], [3.27, 0.106, 0.407]);
      for (const side of sides) {
        const u = x + side * 1.49;
        trim.rod(navySeam, [u, railHeight, z], [u, 5.34, z], 0.045);
      }
    }
  }
  for (const x of carriageCentres) {
    mains.box(picketWhite, [x, 3.947, sidingZ - 1.542], [11.77, 0.079, 0.064]);
    for (const sign of sides) {
      mains.box(picketWhite, [x + sign * 4.02, 3.855, sidingZ - 1.624], [1.71, 0.092, 0.048]);
    }
  }
}

// Clear the train's walkable side and all the cross-passage mouths.
// The battery bands point to the moving gate without crossing the leaf.
function edgeLights(trim: Sculpt, battery: Sculpt) {
  // Inset between the tactile rows on the 66 cm platform lip.
  const edgeZ = 11.535;
  for (let i = -29; i < 30; i++) battery.box(windowGlow, [i + 0.5, 0.668, edgeZ], [0.76, 0.019, 0.113]);
  for (const gate of l6.gates) {
    const x = gate - 1.31;
    for (const side of sides) {
      const z = centreZ + side * rim;
      trim.box(backpackTeal, [x, 2.04, z], [0.41, 3.38, 0.31]);
      trim.box(schoolBusYellow, [x, 1.01, z], [0.448, 1.28, 0.33]);
      for (const y of [0.68, 0.96, 1.24, 1.52]) trim.box(navySeam, [x, y, z], [0.461, 0.138, 0.35]);
      battery.box(windowGlow, [x - 0.221, 2.51, z], [0.076, 1.44, 0.121]);
      const knee: [number, number, number] = [x, 3.48, z];
      const head: [number, number, number] = [x, 4.53, centreZ + side * 1.82];
      trim.rod(navySeam, knee, head, 0.207);
      battery.rod(windowGlow, [x - 0.21, knee[1], z], [x - 0.21, head[1], head[2]], 0.056);
    }
    trim.box(navySeam, [x, 4.53, centreZ], [0.454, 0.816, 3.83]);
  }
}

/** Low strips let the eye follow the escalator pitch past the escort. */
function escalator(battery: Sculpt) {
  const landingX = 252,
    beltZ = 15,
    edge = 0.741;
  for (const side of sides) {
    const z = beltZ + side * edge;
    battery.rod(windowGlow, [landingX - 2.712, 1.54, z], [landingX + 3.484, 4.948, z], 0.037);
  }
}

// Battery tubes follow the inside of a cast collar. Break the arc around
// the two overhead cable trays and keep the flat passages clear.
const collarOffsetM = 1.973;
const collarSegments = 16;
function collarLights(s: Sculpt, x: number, paired: boolean) {
  const point = (i: number): [number, number, number] => {
    const theta = (Math.PI * i) / collarSegments;
    return [x, 3.207 + 1.425 * Math.sin(theta), centreZ + 3.404 * Math.cos(theta)];
  };
  for (let i = 1; i < collarSegments - 1; i++) {
    const span = Math.min(i, collarSegments - 1 - i);
    if (span === 4 || span === 5 || (!paired && span > 5)) continue;
    s.rod(picketWhite, point(i), point(i + 1), paired ? 0.083 : 0.059);
  }
}

export function sectorAt(x: number) {
  return l6.gates.filter(g => x > g).length;
}

// Mount paired chevrons on the wall cable runs, halfway between the
// service openings. Their colour changes after each blast door.
export function sectorGuides() {
  const tones = ['windowGlow', 'survivorRed', 'schoolBusYellow', 'picketWhite'] as const;
  const strips = new Map<(typeof tones)[number], Sculpt>();
  for (let x = 36; x < 246; x += 12) {
    const tone = tones[sectorAt(x)];
    const s = strips.get(tone) ?? new Sculpt(6);
    strips.set(tone, s);
    const approach = l6.gates.some(gate => gate === x + 6) || x === 240;
    collarLights(s, x - collarOffsetM, approach);
    if (approach || sectorAt(x) === 2) collarLights(s, x + collarOffsetM, true);
    for (const k of sides) {
      const z = centreZ + k * 3.424;
      // Inspection lamps pick out the service side and break up the black arch.
      if (k === (sectorAt(x) % 2 ? 1 : -1)) {
        s.box(picketWhite, [x, 3.13, z], [4.6, 0.088, 0.12]);
        s.box(picketWhite, [x - 2.3, 2.92, z], [0.12, 0.51, 0.12]);
      }
      for (const offset of [-0.62, 0]) {
        const u = x + offset;
        for (const end of sides) s.rod(picketWhite, [u, 2.11 + end * 0.37, z], [u + 0.33, 2.11, z], 0.066);
      }
      s.box(picketWhite, [x, 0.783, z - k * 0.075], [6.8, 0.064, 0.068]);
    }
  }
  return strips;
}

export function guideLights() {
  const trim = new Sculpt(6),
    mains = new Sculpt(6),
    battery = new Sculpt(6);
  stationCanopy(trim, mains, battery);
  troughs(trim, mains);
  edgeLights(trim, battery);
  escalator(battery);
  return { trim, mains, battery };
}

// Suspend the station ribs above the existing signs and the train's roof.
// Small amber markers keep the shape visible after the long tubes go dark.
function stationCanopy(trim: Sculpt, mains: Sculpt, battery: Sculpt) {
  const fascia = '#356073',
    copper = '#d28a48';
  const ceiling = 5.12;
  for (const z of [-16, -10, -4, 2, 8, 14, 18]) {
    const span = z < 2 ? 28 : 57;
    trim.box(fascia, [0, ceiling, z], [span, 0.44, 0.28]);
    trim.box(copper, [0, ceiling - 0.23, z], [span, 0.05, 0.33]);
    for (let x = -span / 2 + 2; x < span / 2; x += lampPitch) {
      trim.box(navySeam, [x, ceiling - 0.25, z], [2.92, 0.17, 0.46]);
      mains.box(picketWhite, [x, ceiling - 0.35, z], [2.72, 0.05, 0.18]);
      battery.box(windowGlow, [x - 1.42, ceiling - 0.325, z], [0.12, 0.08, 0.51]);
    }
  }
  for (const x of [-12, -6, 0, 6, 12]) {
    trim.box(fascia, [x, ceiling, -0.8], [0.34, 0.52, 34]);
    for (const side of sides) {
      trim.rod(copper, [x, ceiling - 0.26, side * 0.18], [x + side * 1.52, ceiling - 0.26, 1.98], 0.055);
      trim.rod(copper, [x + side * 0.17, ceiling - 0.26, -16], [x + side * 0.17, ceiling - 0.26, 14], 0.059);
    }
  }
  for (const z of [1.73, 17.92]) {
    trim.box(navySeam, [0, 4.35, z], [56, 0.56, 0.27]);
    for (const y of [4.1, 4.59]) battery.box(windowGlow, [0, y, z], [56, 0.038, 0.31]);
    for (let x = -27; x <= 27; x += 3) trim.box(copper, [x, 4.35, z], [0.09, 0.49, 0.28]);
  }
}
