import { Rng } from '../../../core/Rng';
import { bone, box, honey } from '../../../render/district/signCanvas';

type Ink = CanvasRenderingContext2D;
const cold = '#64dbeb';
const flame = '#ff934c';
const wearSeed = 379;

/** Narrow, broken ribbons of reflected light on wet tar. Draw below
 * the crossing paint so the dry grit on the stripes interrupts the pools. */
export function runoff(c: Ink, x: number, z: number, warm: boolean) {
  const rng = new Rng(wearSeed + Math.trunc(x), 'runoff');
  const tint = warm ? flame : cold;
  c.save();
  c.translate(x, z);
  c.rotate(-0.56);
  c.scale(1, 2.45);
  const reach = 2.36;
  const wash = c.createRadialGradient(0, 0, 0, 0, 0, reach);
  wash.addColorStop(0, tint + 'b0');
  wash.addColorStop(0.5, tint + '48');
  wash.addColorStop(1, tint + '00');
  c.fillStyle = wash;
  c.fillRect(-reach, -reach, 2 * reach, 2 * reach);
  const ripples = 135;
  for (let i = 0; i < ripples; i++) {
    const t = 2 * rng.next() - 1;
    const spread = 1 - t * t;
    const u = (rng.next() + rng.next() - 1) * 2.25 * spread;
    c.globalAlpha = spread * (0.2 + 0.46 * rng.next());
    c.fillStyle = i % 3 === 0 ? '#202638' : Math.abs(u) < 0.35 ? bone : tint;
    c.fillRect(u - 0.29, t * reach, 0.12 + rng.next() * 0.77, 0.018 + rng.next() * 0.063);
  }
  c.restore();
}

/** Rescue lane has paired reflective studs and a bus pictogram. */
export function coachLane(c: Ink, start: number, end: number, width: number) {
  const paint = '#14838c';
  const half = width / 2;
  for (const k of [-1, 1]) {
    const z = k * (half - 0.43);
    box(c, start, z - 0.32, end - start, 0.64, paint + 'b5');
    for (let x = start; x < end; x += 1.65) {
      box(c, x, z - 0.135, 0.44, 0.27, '#132737', 0.06);
      box(c, x + 0.04, z - 0.09, 0.15, 0.18, bone);
      box(c, x + 0.26, z - 0.09, 0.14, 0.18, honey);
    }
  }
  const pitch = 24;
  for (let x = start + 5; x < end - 2; x += pitch) {
    box(c, x - 1.73, -1.64, 3.46, 3.28, paint, 0.68);
    box(c, x - 1, -1.13, 2, 2.07, bone, 0.28);
    box(c, x - 0.82, -0.65, 1.64, 0.92, paint, 0.12);
    box(c, x - 0.41, -0.98, 0.82, 0.19, paint);
    for (const k of [-1, 1]) {
      box(c, x + k * 0.62 - 0.18, 0.46, 0.36, 0.27, paint, 0.12);
      box(c, x + k * 0.62 - 0.21, 0.8, 0.42, 0.45, bone, 0.09);
    }
  }
}
