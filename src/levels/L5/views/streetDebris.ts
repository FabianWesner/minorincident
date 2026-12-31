import { support, suitcases } from './ruins';
import { paperScatter } from '../../../render/district/paperScatter';
import { Rng } from '../../../core/Rng';
import { DistrictDecals } from '../../../render/district/DistrictDecals';
import { paint } from '../../../render/district/signCanvas';
import type { DistrictDecal } from '../../../render/districtArt';
import type { LevelView, LevelViewHost } from '../../../render/levelView';

const cell = 192;
const road = 0.073,
  walk = 0.157;
const routes = [-40, 46];

// Smoke-blackened paving, a windrow of fair programmes and pulverised brick.
function debris(c: CanvasRenderingContext2D) {
  const rand = new Rng(87, 'fairground');
  const radius = cell / 2;
  const burn = c.createRadialGradient(radius, radius, 6, radius, radius, radius);
  burn.addColorStop(0, '#1c1125cc');
  burn.addColorStop(0.51, '#46263490');
  burn.addColorStop(1, '#56353400');
  c.fillStyle = burn;
  c.fillRect(0, 0, cell, cell);
  for (let i = 0; i < 180; i++) {
    const distance = radius * rand.next(),
      theta = i * 2.4;
    c.fillStyle = i % 4 ? '#312638aa' : '#c8814980';
    c.fillRect(radius + Math.cos(theta) * distance, radius + Math.sin(theta) * distance, 2 + rand.next() * 4, 2);
  }
  for (let i = 0; i < 2; i++) {
    c.save();
    c.translate(cell * 1.5, cell * (0.5 + i));
    c.scale(7, 7);
    c.fillStyle = '#24192599';
    c.fillRect(-6, -8, 15, 21);
    c.fillStyle = i % 3 ? '#ffeecc' : '#e2af79';
    c.fillRect(-7, -11, 14, 20);
    c.fillStyle = i % 2 ? '#b83430' : '#176383';
    c.fillRect(-7, -10, 14, 7);
    for (let j = 0; j < 3; j++) c.fillRect(-5, j * 3, 10, 1);
    c.restore();
  }
  // Broken bricks have chipped ends, not a second run of printed cards.
  const masonry = ['#913d2f', '#ad6651', '#555462', '#d28e61'];
  for (let i = 0; i < 64; i++) {
    c.save();
    c.translate(2 * cell + 15 + rand.next() * 162, radius + (rand.next() - 0.5) * 136);
    c.beginPath();
    for (let j = 0; j < 6; j++) {
      const r = 2 + rand.next() * 5;
      c.lineTo(Math.cos(j) * r, Math.sin(j) * r * 1.7);
    }
    c.fillStyle = masonry[i % 4];
    c.fill();
    c.restore();
  }
}

export function streetDebris(host: LevelViewHost): LevelView {
  const rows: DistrictDecal[] = [];
  const rand = new Rng(48, 'fair sweep');
  const district = host.districts();
  const scatter = paperScatter(rows, 'aftermath', (x, z) => (district ? support(district, x, z) : 0));
  for (const [x, z] of suitcases) scatter(5, x + 1.47, z, 1.58, 0.81, 0, 9);
  function mark(cell: number, x: number, y: number, z: number, w: number, d: number) {
    if (cell === 1) return scatter(cell, x, z, w, d, rand.next() * 0.45 - 0.22);
    rows.push({
      id: 'sweep-' + rows.length,
      scene: 'aftermath',
      cell,
      position: [x, y, z],
      yaw: rand.next() * 0.45 - 0.22,
      size: [w, d],
      ground: true,
    });
  }
  for (const axis of routes) {
    for (let x = -80; x < 82; x += 9 + rand.next() * 6) {
      const side = rand.next() < 0.5 ? 1 : -1;
      mark(0, x, road, axis + side, 6 + rand.next() * 3, 4);
      mark(2, x + 1, road, axis + side * 2, 4.2, 1.9);
      if ([-58, 14, 50].some(link => Math.abs(x - link) < 5)) continue;
      mark(1, x, walk, axis + side * 4.4, 3.8, 1.54);
    }
  }
  for (const [x, z] of [
    [-79, -44.5],
    [-31, 50.5],
    [39, 41.5],
  ]) {
    mark(2, x, walk, z, 4.3, 1.7);
    mark(1, x + 1.6, walk + 0.002, z, 3.1, 1.52);
  }
  const object = new DistrictDecals(rows, paint(cell * 4, cell * 4, debris), district?.loose);
  const update = () => {
    object.visible = host.world.systems.missions?.state.l5?.phase !== 'cellar';
    if (object.visible) object.update(host.view.cameraTarget, host.quality() === 'low');
  };
  return { object, update, dispose: () => object.dispose() };
}
