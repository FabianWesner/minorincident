import { palette } from '../../data/palette';
import { Sculpt } from './Sculpt';

/** A continuous reflective rail along the full face of a closed gate. */
export function barrierRail(length: number) {
  const s = new Sculpt();
  const spans = Math.min(256, Math.ceil(length / 4));
  const step = length / spans;
  for (let i = 0; i < spans; i++) {
    const z = i * step - length / 2;
    s.box(palette.uiDark, [0, 0.62, z], [0.26, 1.24, 0.22]);
    s.box(palette.schoolBusYellow, [0, 1.22, z], [0.29, 0.15, 0.25]);
    for (let j = 0; j < 4; j++)
      s.box(j % 2 ? palette.picketWhite : palette.sirenRed, [0, 0.85, z + (j + 0.5) * step / 4], [0.32, 0.49, step / 4]);
  }
  return s.geometry();
}
