import type { Face } from './model';

function clamp(x: number, a = 0, b = 1) {
  return x < a ? a : x > b ? b : x;
}

/** The courier skin's eight face channels (courierFace.ts): lid opening,
 * asymmetry, outer brow rise, brow lift; mouth half width, half gap, corner
 * rise, teeth. The ranges are the authored presets', so blends stay in style. */
export function courierChannels(face: Face, out: number[] = new Array<number>(8)): number[] {
  out[0] = 0.94 * face.lids;
  out[1] = clamp(face.asym * 0.34, -0.34, 0.34);
  out[2] = 5 + 12 * face.knit - 17 * face.worry;
  out[3] = 9 * face.lift;
  out[4] = clamp(30 + 11 * face.width + 9 * Math.max(0, face.corner) - 9 * face.worry * (1 - face.width), 21, 41);
  out[5] = 2 + 20 * face.open;
  out[6] = face.corner >= 0 ? -3 + 20 * face.corner : -3 + 12 * face.corner;
  out[7] = clamp(face.teeth);
  return out;
}

/** Pack a face into the shared portrait code (facialMotion.livingFace):
 * 512 x (blink + 16 dart + 256 open + 4096 brow). Brow 0 keeps the painted
 * resting face (the only code with its painted smile); 1..3 lift a neutral
 * brow over a drawn mouth; 4..7 draw the worried arch. */
/** `voice`: how far the recording heard opens the mouth; without one the syllables are made up. */
export function packFace(face: Face, seconds: number, talking: boolean, voice?: number): number {
  const closed = clamp((0.42 - face.lids) / 0.32);
  const blink = Math.round(15 * clamp(Math.max(face.blink, closed)));
  const dart = Math.round(7 * clamp(face.gazeX, -1, 1));
  let open = face.open;
  if (voice !== undefined) open = Math.max(open, 0.8 * voice);
  else if (talking) {
    // Syllables at ~4 Hz grouped into words with short rests between them,
    // for exactly as long as the line's subtitle or bubble runs.
    const word = Math.floor(seconds * 2.6);
    const rest = ((word * 2654435761) >>> 0) % 5 === 0 ? 0.25 : 1;
    const syllable = Math.sin(seconds * 25 + Math.sin(seconds * 7));
    open = Math.max(open, rest * clamp(0.33 + 0.4 * syllable + 0.13 * Math.sin(seconds * 6)));
  }
  let brow = 0;
  const distress = Math.max(face.worry, face.guarded ? 0.3 : 0);
  if (face.worry > 0.28 || (face.guarded && face.knit < 0.3)) brow = 4 + Math.round(3 * clamp(face.lift * 0.6 + distress * 0.5));
  else if (face.guarded || talking || face.knit > 0.25 || face.corner < 0.05 || open > 0.12)
    brow = 1 + Math.round(2 * clamp(face.lift + 0.35 - 0.6 * face.knit));
  // The painted resting mouth stays painted: no drawn jaw over it.
  if (brow === 0) open = 0;
  return 512 * (blink + 16 * (8 + dart) + 256 * Math.round(15 * clamp(open)) + 4096 * brow);
}

/** A dead resident on the frozen corpse layer: lids shut, jaw a little open, no smile. */
export const deadFace = 512 * (15 + 16 * 8 + 256 * 2 + 4096);
/** The same face `ticks` after death: the lids fall within a quarter of a second. Needs no face budget, and is seen from any side. */
export const closingFace = (ticks: number) => deadFace - 512 * Math.round(15 * clamp(1 - ticks / 15));

/** Decode helper for tests and reports. */
export function unpackFace(code: number) {
  const c = Math.floor(code / 512);
  return { blink: c % 16, dart: (Math.floor(c / 16) % 16) - 8, open: Math.floor(c / 256) % 16, brow: Math.floor(c / 4096) };
}
