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
  for (let i = 0; i < 26; i++) {
    c.save();
    c.translate(cell + 20 + rand.next() * 152, 20 + rand.next() * 152);
    c.rotate(rand.next() * Math.PI);
    c.fillStyle = '#24192599';
    c.fillRect(-6, -8, 15, 21);
    c.fillStyle = i % 3 ? '#ffeecc' : '#e2af79';
    c.fillRect(-7, -11, 14, 20);
    c.fillStyle = i % 2 ? '#b83430' : '#176383';
    c.fillRect(-7, -10, 14, 7);
    for (let j = 0; j < 3; j++) c.fillRect(-5, j * 3, 10, 1);
    c.restore();
  }
  const masonry = ['#913d2f', '#ad6651', '#555462', '#d28e61'];
  for (let i = 0; i < 133; i++) {
    c.save();
    c.translate(2 * cell + 15 + rand.next() * 162, radius + (rand.next() - 0.5) * 140 * rand.next());
    c.rotate(rand.next() * Math.PI);
    const w = 2 + rand.next() ** 2 * 11;
    c.fillStyle = '#281929b0';
    c.fillRect(-w, -w * 0.5, w * 2, w * 1.3);
    c.fillStyle = masonry[i % masonry.length];
    c.fillRect(-w, -w * 0.68, w * 2, w);
    c.fillStyle = '#ffdc988c';
    c.fillRect(-w, -w * 0.68, w * 2, 1.5);
    c.restore();
  }
}

export function streetDebris(host: LevelViewHost): LevelView {
  const rows: DistrictDecal[] = [];
  const rand = new Rng(48, 'fair sweep');
  function mark(cell: number, x: number, y: number, z: number, w: number, d: number) {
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
  const object = new DistrictDecals(rows, paint(cell * 4, cell * 4, debris));
  const update = () => {
    object.visible = host.world.systems.missions?.state.l5?.phase !== 'cellar';
    if (object.visible) object.update(host.view.cameraTarget, host.quality() === 'low');
  };
  return { object, update, dispose: () => object.dispose() };
}
