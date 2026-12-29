import { type BufferGeometry, Vector3 } from 'three';
import { expect, test } from 'vitest';
import deliveries from '../../../src/assets/civilianBakes.json' with { type: 'json' };
import { animalInfected } from '../../../src/data/infected';
import { framesPerClip, infectedClips } from '../../../src/render/characters/crowdClipNames';
import { posedGeometry } from '../../../src/render/characters/posedGeometry';
import { deliveredFigure } from '../../../tools/build/deliveredFigure';

const size = 96;
/** Share of the head's outline that the rest of the body leaves visible from the game camera (36 degrees down), standing at `yaw`. */
function visibleHead(body: BufferGeometry, head: number, yaw: number) {
  const { position, _parts: parts } = body.attributes,
    index = body.index!,
    down = 0.2 * Math.PI;
  const view = new Vector3(Math.cos(yaw) * Math.cos(down), Math.sin(down), Math.sin(yaw) * Math.cos(down));
  const right = new Vector3(-Math.sin(yaw), 0, Math.cos(yaw)),
    up = new Vector3().crossVectors(right, view).negate();
  const drawn = (i: number) => parts.getW(i) < 1024 && parts.getZ(i) <= 1.5;
  const points = Array.from({ length: position.count }, (_, i) => {
    const p = new Vector3().fromBufferAttribute(position, i);
    return new Vector3(p.dot(right), p.dot(up), p.dot(view));
  });
  const seen = points.filter((_, i) => drawn(i));
  const x0 = Math.min(...seen.map(p => p.x)),
    y0 = Math.min(...seen.map(p => p.y));
  const scale = size / Math.max(Math.max(...seen.map(p => p.x)) - x0, Math.max(...seen.map(p => p.y)) - y0);
  const front = new Float32Array(size * size).fill(-Infinity),
    owner = new Uint8Array(size * size),
    outline = new Uint8Array(size * size);
  for (let t = 0; t < index.count; t += 3) {
    const face = [0, 1, 2].map(k => index.getX(t + k));
    if (!face.every(drawn)) continue;
    const isHead = face.filter(i => parts.getX(i) === head).length >= 2;
    const [a, b, c] = face.map(i => new Vector3((points[i].x - x0) * scale, (points[i].y - y0) * scale, points[i].z));
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(area) < 1e-6) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))); y < Math.min(size, Math.ceil(Math.max(a.y, b.y, c.y))); y++)
      for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))); x < Math.min(size, Math.ceil(Math.max(a.x, b.x, c.x))); x++) {
        const u = ((x + 0.5 - a.x) * (c.y - a.y) - (c.x - a.x) * (y + 0.5 - a.y)) / area,
          v = ((b.x - a.x) * (y + 0.5 - a.y) - (x + 0.5 - a.x) * (b.y - a.y)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const pixel = y * size + x,
          depth = a.z + u * (b.z - a.z) + v * (c.z - a.z);
        if (isHead) outline[pixel] = 1;
        if (depth <= front[pixel]) continue;
        front[pixel] = depth;
        owner[pixel] = isHead ? 1 : 0;
      }
  }
  const count = (pixels: Uint8Array) => pixels.reduce((sum, pixel) => sum + pixel, 0);
  return count(owner) / count(outline);
}

const people = Object.keys(deliveries)
  .filter(key => key.startsWith('inf.') && key.endsWith(':lod0:infected'))
  .map(key => key.split(':')[0])
  .filter(id => id !== 'inf.crawler' && !id.startsWith('inf.dog') && !animalInfected.some(def => def.id === id.replace(/^inf/, 'infected')));

test.each(people)('%s shows his head when he lies on his back', id => {
  const near = deliveredFigure(id, 'lod0');
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    const { geometry, clip } = lod === 'lod0' ? near : deliveredFigure(id, lod, near);
    const corpse = posedGeometry(geometry, clip, (infectedClips.indexOf('death-back') + 1) * framesPerClip - 1, [], false);
    const shares = Array.from({ length: 8 }, (_, k) => visibleHead(corpse, clip.parts.indexOf('head'), (k * Math.PI) / 4));
    // Behind raised shoulders a broad corpse looked headless from the feet: 0.13 to 0.3 were left of the head.
    const label = `${lod}: ${shares.map(share => share.toFixed(2)).join(' ')}`;
    expect(Math.min(...shares), label).toBeGreaterThan(0.5);
    expect(shares.reduce((sum, share) => sum + share) / shares.length, label).toBeGreaterThan(0.6);
    corpse.dispose();
    if (lod !== 'lod0') geometry.dispose();
  }
  near.geometry.dispose();
});

test('the brute shows his head from every side when he crumples', () => {
  const { geometry, clip } = deliveredFigure('inf.brute', 'lod0');
  const corpse = posedGeometry(geometry, clip, (infectedClips.indexOf('death-crumple') + 1) * framesPerClip - 1, [], false);
  // Face down, none of it was left from the feet.
  for (let k = 0; k < 8; k++) expect(visibleHead(corpse, clip.parts.indexOf('head'), (k * Math.PI) / 4)).toBeGreaterThan(0.5);
});
