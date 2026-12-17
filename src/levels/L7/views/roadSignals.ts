import { Rng } from '../../../core/Rng';
import { bone, box, honey } from '../../../render/district/signCanvas';

type Ink = CanvasRenderingContext2D;
const cold = '#36e4ff';
const flame = '#ff7934';
const wearSeed = 379;

/** Narrow, broken ribbons of reflected light on wet tar. Draw below
 * the crossing paint so the dry grit on the stripes interrupts the pools. */
export function runoff(c: Ink, x: number, z: number, warm: boolean) {
  const rng = new Rng(wearSeed + Math.trunc(x), 'runoff');
  const tint = warm ? flame : cold;
  c.save();
  c.translate(x, z);
  c.rotate(-0.56);
  c.scale(1.24, 2.15);
  const reach = 3.82;
  const wash = c.createRadialGradient(0, 0, 0, 0, 0, reach);
  wash.addColorStop(0, tint + 'dd');
  wash.addColorStop(0.5, tint + '94');
  wash.addColorStop(1, tint + '00');
  c.fillStyle = wash;
  c.fillRect(-reach, -reach, 2 * reach, 2 * reach);
  const ripples = 205;
  for (let i = 0; i < ripples; i++) {
    const t = 2 * rng.next() - 1;
    const spread = 1 - t * t;
    const u = (rng.next() + rng.next() - 1) * 2.25 * spread;
    c.globalAlpha = spread * (0.2 + 0.46 * rng.next());
    c.fillStyle = i % 3 === 0 ? '#202638' : Math.abs(u) < 0.35 ? bone : tint;
    c.fillRect(u - 0.29, t * reach, 0.12 + rng.next() * 0.77, 0.028 + rng.next() * 0.077);
  }
  c.restore();
}

/** Rescue lane has paired reflective studs and a bus pictogram. */
export function coachLane(c: Ink, start: number, end: number, width: number) {
  const paint = '#139da7';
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

/** A wet brushed strip down each wheel track. Break the reflection at
 * patches of dry grit, leaving the raised studs and markings on top. */
export function wetTracks(c: Ink, start: number, end: number) {
  const grit = new Rng(wearSeed, 'wheel tracks');
  const pitch = 0.09;
  for (const track of [-3.1, -1.6, 1.6, 3.1]) {
    const sheen = c.createLinearGradient(0, track - 0.6, 0, track + 0.6);
    sheen.addColorStop(0, '#08192900');
    sheen.addColorStop(0.35, '#09192dcc');
    sheen.addColorStop(0.63, '#27435b80');
    sheen.addColorStop(1, '#09142400');
    c.fillStyle = sheen;
    c.fillRect(start, track - 0.6, end - start, 1.2);
    for (let x = start; x < end; x += pitch) {
      const strip = grit.next() * 0.98;
      box(c, x, track - 0.49 + strip, 0.18 + grit.next() * 1.3, 0.044, grit.next() < 0.8 ? '#06092155' : '#93ccde65');
    }
  }
}
