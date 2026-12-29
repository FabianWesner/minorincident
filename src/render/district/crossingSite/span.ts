import { Sculpt } from '../../props/Sculpt';
const blue = '#3f6282',
  flange = '#7999a8',
  soot = '#252a3b',
  bolted = '#acb6b4',
  warning = '#f6b343';
const sides = [-1, 1];

/** Four independent four-metre bays. Keep their hinges at the near
 * corners, with an open centre so the driver sees the hand-off. */
export function span(low: boolean) {
  const s = new Sculpt(8);
  s.box('#535364', [2, -0.17, 0], [3.984, 0.34, 12]);
  s.box(soot, [0.108, 0.008, 0], [0.174, 0.016, 11.8]);
  for (const k of sides) {
    const z = k * 5.96;
    s.box(blue, [2, -0.48, z], [4, 0.914, 0.36]);
    s.box(flange, [2, -0.866, z], [4, 0.103, 0.58]);
    s.box('#9b907e', [2, 0.1, z], [4, 0.211, 0.61]);
    for (const y of [0.89, 3.985]) {
      s.box(blue, [2, y, z], [4, 0.241, 0.238]);
      s.box(flange, [2, y + 0.136, z], [4, 0.067, 0.381]);
    }
    for (const x of [0.113, 3.887]) {
      s.box(blue, [x, 2, z], [0.219, 4.181, 0.327]);
      s.box('#a5bac1', [x, 1.959, z - k * 0.164], [0.086, 3.472, 0.049]);
      for (const y of [0.446, 3.768]) {
        s.box('#446c80', [x, y, z], [0.391, 0.644, 0.447]);
        if (!low) for (const d of [-0.175, 0.175]) s.rod(bolted, [x, y + d, z - k * 0.226], [x, y + d, z - k * 0.281], 0.056, 0.056, 6);
      }
    }
    for (const x of [0.219, 3.781]) {
      s.rod(blue, [x, 0.224, z], [2, 3.949, z], 0.158, 0.158, 6);
      s.rod(flange, [x, 0.224, z - k * 0.118], [2, 3.949, z - k * 0.118], 0.073, 0.073, 5);
    }
    s.box('#d98d34', [2, 0.604, z - k * 0.157], [4, 0.146, 0.131]);
    s.box(blue, [2, 3.825, z], [0.775, 0.577, 0.442]);
    s.box('#ffd276', [2, 3.84, z - k * 0.242], [0.42, 0.208, 0.072], 0.028);
    for (let i = 0; i < 8; i++) {
      s.box(i % 2 ? soot : warning, [(i + 0.5) * 0.5, 0.217, z], [0.49, 0.018, 0.5]);
      if (!low) s.box('#847468', [0.21 + i * 0.5, 0.006, k * 4.716], [0.051, 0.012, 1.05]);
    }
    s.box('#f3d288', [2, 0.009, k * 0.105], [3.715, 0.017, 0.089]);
    s.box('#e8e4c8', [2, 0.008, k * 5.34], [3.828, 0.018, 0.144]);
    s.box(soot, [2, -0.457, k * 3.012], [3.973, 0.389, 0.321]);
    s.rod(blue, [0.123, -0.517, k * 5.87], [3.924, -0.517, 0], 0.139, 0.139, 5);
  }
  return s;
}

/** The bridge's last four bays over the gully (west abutment at x 508, 4 m each) and their pose once the span has broken:
 * L9 animates the fall (`L9Props`), L10 opens on the fallen bays (`CrossingSite`). */
export const spanBays = { count: 4, length: 4, fromX: 508, deckHeight: 0.05, roll: -1.1, drop: 2.5 } as const;
