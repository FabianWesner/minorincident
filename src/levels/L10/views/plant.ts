import { Sculpt } from '../../../render/props/Sculpt';
import { palette as p } from '../../../data/palette';

/** Twin filter pods just outside the clear four-metre entrance. */
export function airlock(low: boolean) {
  const s = new Sculpt(low ? 6 : 10);
  for (const sign of [-1, 1]) {
    const x = sign * 2.52;
    s.box(p.navy, [x, 0.286, 0], [0.952, 0.572, 1.022], 0.074);
    s.rod(p.polo, [x, 0.553, 0], [x, 3.396, 0], 0.415, 0.337);
    for (const y of [0.746, 1.18, 2.964, 3.41]) {
      s.rod(y > 2 ? p.silver : p.schoolBusYellow, [x, y - 0.089, 0], [x, y + 0.089, 0], 0.464, 0.464);
    }
    for (const face of [-1, 1]) {
      const z = face * 0.406;
      s.box(p.navySeam, [x, 2.055, z], [0.454, 1.631, 0.208], 0.06);
      s.box(p.bone, [x, 2.051, z * 1.229], [0.28, 1.41, 0.148], 0.04);
      if (!low) for (let j = 0; j < 4; j++) s.box(p.poloDark, [x, 1.528 + j * 0.339, z * 1.42], [0.339, 0.042, 0.064]);
      s.rod(p.brass, [sign * 3.952, 0.466, z], [sign * 3.952, 3.511, z], 0.086);
      s.rod(p.brass, [sign * 3.952, 3.511, z], [x, 3.511, z], 0.086);
    }
    s.box(p.denim, [x, 3.567, 0], [0.896, 0.155, 1.123], 0.047);
    s.box(p.tealLight, [x, 3.713, 0], [0.599, 0.134, 0.559], 0.063);
  }
  return s;
}

/** Colour-separated return and supply pipes follow the inside edges of the shell. */
export function pipeRack(low: boolean, halfSpan: number) {
  const s = new Sculpt(low ? 6 : 9);
  for (const x of [-halfSpan, 0, halfSpan]) {
    s.box(p.pantsCargo, [x, 0.146, 0], [0.388, 0.294, 0.649], 0.056);
    s.box(p.poloDark, [x, 1.702, 0], [0.194, 3.346, 0.222]);
    s.box(p.silver, [x, 3.255, 0.266], [0.325, 0.142, 0.917]);
    s.box(p.bone, [x, 3.076, 0.518], [0.647, 0.206, 0.293], 0.046);
    if (!low) s.rod(p.denimLight, [x, 2.505, 0], [x, 3.179, 0.63], 0.069);
  }
  for (const [j, color] of [p.poloLight, p.brass].entries()) {
    const z = 0.102 + j * 0.424;
    s.rod(color, [-halfSpan, 3.514, z], [halfSpan, 3.514, z], 0.184);
    for (const x of [-halfSpan, halfSpan]) {
      s.rod(color, [x, 0, z], [x, 3.514, z], 0.18);
      s.egg(p.pantsCargo, [x, 3.514, z], [0.236, 0.237, 0.235]);
    }
    if (!low) for (let k = -1; k <= 1; k++) s.rod(p.navy, [k * 2.14 - 0.083, 3.514, z], [k * 2.14 + 0.083, 3.514, z], 0.201);
  }
  return s;
}

export function gateTower() {
  const s = new Sculpt(8);
  s.box(p.navy, [0, 0.201, 0], [0.818, 0.401, 0.818], 0.059);
  s.rod(p.pantsCargo, [0, 0.354, 0], [0, 3.376, 0], 0.364, 0.277);
  for (const y of [0.569, 1.241, 3.165, 3.524]) {
    s.rod(p.schoolBusYellow, [0, y - 0.113, 0], [0, y + 0.113, 0], 0.375, 0.375);
  }
  for (const y of [0.9, 1.8, 2.7]) {
    for (const x of [-0.311, 0.311]) {
      s.rod(p.poloLight, [x * 0.732, y, 0], [x * 1.72, y, 0], 0.139);
      for (const d of [1.223, 1.591]) s.rod(p.silver, [x * d, y, 0], [x * (d + 0.1), y, 0], 0.186);
    }
  }
  s.rod(p.navySeam, [0, 3.36, 0], [0, 3.74, 0], 0.262, 0.296);
  return s.geometry();
}

export function relay() {
  const s = new Sculpt();
  s.box(p.pantsCargo, [0, 0.127, 0], [0.755, 0.255, 0.675], 0.053);
  s.box(p.polo, [0, 0.688, 0], [0.641, 1.03, 0.535], 0.05);
  for (const sign of [-1, 1]) {
    s.box(p.navy, [0, 0.866, 0.277 * sign], [0.487, 0.411, 0.06], 0.025);
    s.rod(p.schoolBusYellow, [0, 0.862, 0.292 * sign], [0, 0.862, 0.354 * sign], 0.155);
    s.rod(p.survivorRed, [0, 0.862, 0.354 * sign], [0, 0.862, 0.413 * sign], 0.102);
    for (let i = 0; i < 3; i++) s.box(p.navy, [0, 0.356 + i * 0.086, 0.261 * sign], [0.338, 0.042, 0.062]);
  }
  s.box(p.brass, [0, 1.25, 0], [0.832, 0.164, 0.696], 0.06);
  s.rod(p.pantsCargo, [0, 1.323, 0], [0, 1.435, 0], 0.214);
  return s.geometry();
}
