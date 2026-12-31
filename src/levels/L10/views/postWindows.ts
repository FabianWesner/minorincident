import { palette as p } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';

/** The security booth has three solid amber windows at distance. Keep the
 * existing glass as the light behind the blinds. Stay inside the island. */
export function postWindows() {
  const s = new Sculpt();
  function sash(side: number, width: number, y: number) {
    // Along the counter, height above the pad and depth out from the glass.
    const box = (colour: string, u: number, h: number, out: number, w: number, height: number, depth: number) => {
      if (side) s.box(colour, [-1.2 + u, h, 2.9 + side * (1.441 + out)], [w, height, depth]);
      else s.box(colour, [0.46 + out, h, 2.9 + u], [depth, height, w]);
    };
    const bay = width / 3;
    for (const i of [-1, 0, 1]) {
      const x = i * bay;
      box(p.blueTrim, x, y - 0.13, 0.112, bay, 0.84, 0.022);
      box(i === 0 ? p.tealDark : p.backpackTeal, x, y - 0.13, 0.131, bay - 0.08, 0.77, 0.018);
      box(p.tealLight, x, y + 0.177, 0.145, bay - 0.08, 0.076, 0.012);
      for (let j = 0; j < 3; j++) box(p.navy, x, y + 0.36 + j * 0.083, 0.135, bay, 0.038, 0.045);
    }
    for (const i of [-1.5, -0.5, 0.5, 1.5]) box(p.denimLight, i * bay, y, 0.161, 0.056, 1.17, 0.065);
    box(p.navy, 0, y + 0.29, 0.171, width + 0.07, 0.069, 0.056);
    box(p.picketWhite, 0, y - 0.57, 0.151, width + 0.12, 0.065, 0.148);
    if (side) {
      // Sliding document tray and a pair of paper notices.
      box(p.uiDark, 0, y - 0.467, 0.154, 0.55, 0.13, 0.026);
      box(p.brass, 0, y - 0.555, 0.209, 0.61, 0.044, 0.065);
      box(p.picketWhite, -bay, y - 0.12, 0.15, 0.26, 0.35, 0.012);
      box(p.brass, -bay + 0.19, y - 0.2, 0.163, 0.18, 0.235, 0.012);
      for (let j = 0; j < 3; j++) box(p.denim, -bay, y - 0.03 - 0.05 * j, 0.16, 0.17, 0.018, 0.006);
    } else {
      box(p.uiDark, -0.43, 0.87, 0.025, 0.94, 0.47, 0.06);
      for (let j = 0; j < 5; j++) box(p.denimLight, -0.43, 0.72 + j * 0.075, 0.065, 0.86, 0.03, 0.042);
    }
  }
  sash(1, 2.836, 2.109);
  sash(-1, 2.836, 2.109);
  sash(0, 2.249, 2.117);
  return s;
}
