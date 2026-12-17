import { lowSetPieceRange } from '../../../render/lodPolicy';
import { Rng } from '../../../core/Rng';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { paint } from '../../../render/district/signCanvas';
import type { LevelViewHost } from '../../../render/levelView';
import { Sculpt } from '../../../render/props/Sculpt';
import { legend } from './wayfinding';

const red = '#ca352a',
  cream = '#fff1cc',
  steel = '#335057',
  brass = '#ffb337';
const front = Math.PI / 2;

// The service side faces the road. Lit shelves behind the glass and a
// weathered brick plinth keep it legible in the APC's side windows.
function storefront() {
  return paint(1024, 352, c => {
    const rng = new Rng(84, 'storefront');
    c.fillStyle = '#372832';
    c.fillRect(0, 0, 1024, 352);
    for (let i = 0; i < 17; i++)
      for (let j = -1; j < 25; j++) {
        c.fillStyle = ['#984d3d', '#ab614d', '#84433b', '#713637'][Math.floor(rng.next() * 4)];
        c.fillRect(j * 42 + (i % 2) * 21, i * 21, 40, 19);
      }
    const glass = c.createLinearGradient(0, 95, 0, 290);
    glass.addColorStop(0, '#1b303a');
    glass.addColorStop(0.52, '#47636a');
    glass.addColorStop(1, '#da8849');
    for (let i = 0; i < 8; i++) {
      const x = 34 + i * 120;
      c.fillStyle = '#19252e';
      c.fillRect(x, 92, 120, 190);
      c.fillStyle = glass;
      c.fillRect(x + 5, 98, 110, 175);
      for (const row of [218, 259]) {
        c.fillStyle = '#1b2633';
        c.fillRect(x + 5, row, 110, 6);
        for (let j = 0; j < 8; j++) {
          c.fillStyle = ['#603639', '#2c4443', '#8d4737', '#c68849'][Math.floor(rng.next() * 4)];
          c.fillRect(x + 7 + j * 13, row, 11, -12 - rng.next() * 16);
        }
      }
      c.fillStyle = '#ffdc96';
      c.fillRect(x + 10, 103, 100, 6);
      c.fillStyle = '#c2dfeb33';
      c.beginPath();
      c.moveTo(x + 10, 115);
      c.lineTo(x + 82, 115);
      c.lineTo(x + 10, 216);
      c.fill();
    }
    c.fillStyle = '#ae2724';
    c.fillRect(0, 5, 1024, 78);
    c.fillStyle = '#ffbc42';
    c.fillRect(0, 78, 1024, 7);
    c.fillStyle = cream;
    c.font = 'italic 900 61px Arial';
    c.fillText('SUNSET   FUEL', 512, 44);
    c.font = '900 30px Arial';
    c.fillText('OPEN 24H', 124, 43);
    c.fillText('MARKET', 898, 43);
    for (let i = 0; i < 13000; i++) {
      c.fillStyle = i % 2 ? '#ffdab424' : '#29132638';
      c.fillRect(rng.next() * 1024, rng.next() * 352, 2, 2);
    }
  });
}

function fittings() {
  const s = new Sculpt();
  for (const k of [-1, 1]) {
    s.box(steel, [-5.21, 1.98, k * 4.77], [0.18, 3.54, 0.18]);
    s.box(cream, [-5.3, 1.06, k * 2.35], [0.32, 0.1, 4.7]);
    s.box(steel, [-5.41, 2.95, k * 2.42], [0.63, 0.13, 4.84]);
    s.box(red, [-5.74, 2.91, k * 2.42], [0.08, 0.22, 4.84]);
    s.box(cream, [-5.75, 2.81, k * 2.42], [0.09, 0.05, 4.84]);
    for (let j = 1; j < 4; j++) s.box(steel, [-5.2, 1.95, k * (0.01 + j * 1.135)], [0.12, 1.72, 0.065]);
    for (const z of [1, 2.12, 3.27, 4.51]) s.box(cream, [-1.064, 1.78, k * z], [0.11, 1.76, 0.085]);
    s.box(brass, [-1.073, 1.51, k * 0.115], [0.09, 0.48, 0.054]);
    s.box(steel, [-3.17, 1.99, k * 4.86], [3.6, 1.64, 0.09]);
    for (let j = 0; j < 8; j++) s.box('#82a5aa', [-4.7 + j * 0.44, 2.06, k * 4.92], [0.39, 1.38, 0.05]);
    for (const y of [0.82, 2.99]) s.box(red, [-3.19, y, k * 4.91], [3.89, 0.19, 0.09]);
    const z = k * 2.642;
    s.box(brass, [2, 2.49, z], [0.47, 0.66, 0.59]);
    for (const side of [-1, 1]) {
      const x = 2 + side * 0.701;
      s.box(steel, [x + side * 0.35, 1.72, z], [0.08, 0.29, 0.51]);
      s.box('#aedcc2', [x + side * 0.396, 1.75, z], [0.02, 0.105, 0.39]);
      s.box(red, [x, 2.02, z], [0.71, 0.155, 0.81]);
      const h = z - k * 0.435;
      s.rod(steel, [x - 0.16, 1.91, h], [x - 0.2, 0.79, h], 0.044);
      s.rod(steel, [x - 0.2, 0.79, h], [x + 0.14, 0.7, h], 0.044);
      s.rod(steel, [x + 0.14, 0.7, h], [x + 0.18, 1.46, h], 0.044);
      s.rod(brass, [x + 0.18, 1.46, h], [x + 0.09, 1.63, h], 0.07);
    }
    s.box(cream, [1.78, 4.39, k * 4.83], [6.71, 0.14, 0.12]);
  }
  for (const z of [-3.6, 0, 3.6]) s.box(steel, [1.8, 4.22, z], [6.6, 0.15, 0.18]);
  s.box(steel, [-5.24, 2.98, 0], [0.26, 0.15, 9.52]);
  s.box(steel, [-5.2, 1.95, 0], [0.12, 1.72, 0.065]);
  return s;
}

/** Use the set piece's transform and visibility range across all three model tiers. */
export class FuelStop extends DistrictDressing {
  constructor(
    private readonly view: LevelViewHost,
    private readonly id: number,
  ) {
    super(view, 'fuel-stop');
    this.model(fittings(), 0, 0, 0, 'whole', true);
    const facade = storefront();
    const panes = facade.clone();
    panes.repeat.set(0.46, 0.51);
    panes.offset.set(0.034, 0.21);
    for (const k of [-1, 1]) this.sign(panes, -1.13, 1.78, k * 2.716, 3.8, 1.63, front, 'whole');
    this.sign(facade, -5.144, 1.96, 0, 9.51, 3.38, -front, 'whole');
    this.sign(legend('SUNSET   FUEL', '#b22524'), 5.177, 4.717, 0, 4.18, 0.66, front, 'whole');
    this.sign(legend('MINI MART', '#1a5355'), -1.08, 3.21, 0, 3.47, 0.61, front, 'whole');
    this.sign(legend('FUEL', '#1a5355'), 3.396, 6.821, -4.8, 3.24, 1.54, Math.PI, 'whole');
    this.sign(legend('FUEL', '#1a5355'), 3.396, 6.821, -4.35, 3.24, 1.54, 0, 'whole');
  }

  update() {
    const entity = this.view.world.entities.get(this.id);
    this.object.visible = false;
    if (!entity || entity.hidden) return;
    const { x, z, yaw } = entity.transform,
      t = this.view.view.cameraTarget;
    this.object.position.set(x, 0, z);
    this.object.rotation.y = yaw;
    this.object.visible = this.view.quality() !== 'low' || Math.hypot(x - t.x, z - t.z) <= lowSetPieceRange;
  }
}
