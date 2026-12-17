import { Sculpt } from '../../../render/props/Sculpt';
import { paint } from '../../../render/district/signCanvas';
import { l9Course as course } from '../data';

const zinc = '#7e939b',
  ink = '#283949',
  gold = '#e89931',
  shell = '#e3dbc6';
export const forkX = -500,
  faceHeight = 5.64,
  panelWidth = 4.64,
  panelHeight = 1.65;
export const destinations = ['↖   CITY ROAD', '↑   DRY LAKE', '↗   FARMS'];
export const markers: [number, number, string, string][] = [
  [course.repair.x, course.repair.z + 8, 'REPAIR   +', '#176655'],
  [course.evacuation.x - 4, 9, 'EVAC   /   STOP', '#a83828'],
  [474, -9, 'HOLLOW CREEK', '#265576'],
  [course.fire.x - 20, course.fire.z + 9, 'FIRE   /   DETOUR', '#b23c28'],
];
for (const { x, z } of course.ramps) markers.push([x - 13, z + 7, 'RAMP   /   DETOUR', '#915022']);
for (const { x, z } of course.boosts) markers.push([x - 6, z + 8, 'BOOST   ↑', '#295d72']);

export function legend(label: string, colour: string) {
  return paint(512, 180, c => {
    c.fillStyle = colour;
    c.fillRect(0, 0, 512, 180);
    c.strokeStyle = c.fillStyle = '#ffefcf';
    c.lineWidth = 6;
    c.beginPath();
    c.roundRect(9, 9, 494, 162, 15);
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 62px Arial, sans-serif';
    c.fillText(label, 256, 95, 452);
    c.fillStyle = '#1117252b';
    for (let i = 0; i < 180; i += 4) c.fillRect(0, i, 512, 1);
  });
}

function panel(s: Sculpt, y: number, z: number) {
  s.box(ink, [0, y, z], [0.202, panelHeight + 0.124, panelWidth + 0.109], 0.062);
  for (const k of [-1, 1]) {
    // Diagonal stays, mounting channels and amber end reflectors on the reverse.
    s.rod(zinc, [0.198, y - 0.53, z + k * 2.15], [0.198, y + 0.53, z], 0.05);
    s.box(zinc, [0.144, y, z + k * 2.16], [0.09, 1.58, 0.088]);
    s.box(gold, [0.202, y, z + k * 2.16], [0.03, 0.31, 0.095]);
    s.box(zinc, [0.133, y + 0.53 * k, z], [0.151, 0.116, 4.59]);
    s.box(ink, [-0.164, y + 0.94, z + k * 1.546], [0.714, 0.159, 0.58], 0.048);
    s.box('#ffdf93', [-0.526, y + 0.939, z + k * 1.546], [0.027, 0.1, 0.414]);
  }
}
export function gantry() {
  const s = new Sculpt(8);
  for (const k of [-1, 1]) {
    const z = k * 7.69;
    s.box('#827970', [0, 0.343, z], [0.956, 0.691, 1.049], 0.08);
    for (const x of [-0.36, 0.36]) {
      s.rod(zinc, [x, 0.61, z], [x, 6.53, z], 0.166, 0.137);
      for (let i = 0; i < 5; i++) s.rod(i % 2 ? ink : gold, [x, 0.69 + i * 0.24, z], [x, 0.93 + i * 0.24, z], 0.173);
      s.rod(ink, [x, 4.146, z], [x, 5.073, z - k * 1.504], 0.096);
    }
    for (let i = 0; i < 8; i++) s.rod(zinc, [-0.36, 1.877 + i * 0.562, z], [0.36, 1.877 + i * 0.562, z], 0.05);
    s.rod(zinc, [0.26, faceHeight + k * 0.616, -7.76], [0.26, faceHeight + k * 0.616, 7.76], 0.129);
  }
  for (let i = -6; i < 6; i++)
    s.rod(
      zinc,
      [0.32, faceHeight + (i % 2 ? 0.61 : -0.61), 1.275 * i],
      [0.32, faceHeight + (i % 2 ? -0.61 : 0.61), 1.275 * (i + 1)],
      0.067,
    );
  for (const z of [-5, 0, 5]) panel(s, faceHeight, z);
  return s;
}

export const markerHeight = 2.74;
export function marker() {
  const s = new Sculpt(7);
  for (const z of [-1.46, 1.46]) {
    s.rod(zinc, [0.164, 0, z], [0.164, 3.54, z], 0.096);
    s.rod('#776458', [0.164, 0, z], [0.164, 0.42, z], 0.215, 0.166);
    for (let i = 0; i < 4; i++) s.rod(i % 2 ? gold : ink, [0.164, 0.46 + i * 0.19, z], [0.164, 0.65 + i * 0.19, z], 0.112);
  }
  panel(s, markerHeight, 0);
  return s;
}
export function tower() {
  const s = new Sculpt(8);
  s.box(ink, [0, 0.352, 0], [0.96, 0.704, 1.27], 0.086);
  s.box(gold, [0, 0.492, 0], [0.981, 0.255, 1.288]);
  s.rod(zinc, [0, 0.64, 0], [0, 6.371, 0], 0.131, 0.094);
  for (const y of [2.91, 4.92, 5.89]) s.rod(ink, [0, y, 0], [0, y + 0.112, 0], 0.149);
  s.box(ink, [0, 6.016, 0], [0.19, 0.212, 2.13]);
  for (const z of [-0.573, 0.573]) {
    s.box(zinc, [0, 6.25, z], [0.62, 0.68, 0.921], 0.07);
    for (const x of [-0.313, 0.313]) s.box('#ffedb4', [x, 6.229, z], [0.029, 0.512, 0.745]);
    s.box('#ffdc94', [0, 5.896, z], [0.51, 0.045, 0.737]);
  }
  return s;
}
export function serviceBay() {
  const s = new Sculpt();
  for (const side of [-1, 1]) {
    s.box(shell, [0, 0.061, side * 4], [13, 0.02, 0.155]);
    s.box(shell, [side * 6.5, 0.061, 0], [0.155, 0.02, 8]);
    for (let j = 0; j < 21; j++) s.box(gold, [j * 0.58 - 5.8, 0.062, side * 3.48], [0.258, 0.02, 0.865], 0, 0.49);
  }
  for (const yaw of [0, Math.PI / 2]) s.box(shell, [0, 0.061, 0], [4, 0.022, 1.31], 0, yaw);
  return s;
}
export function spill() {
  const s = new Sculpt(7);
  for (let i = 0; i < 14; i++) {
    s.egg(i % 3 ? '#443847' : '#484459', [-1.28 * i, 0.028, Math.sin(i) * 0.42], [1.38, 0.023, 0.789 + 0.245 * Math.sin(i * 4)], 9);
  }
  return s;
}
