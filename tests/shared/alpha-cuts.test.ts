import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Box3, type BufferGeometry, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { assetView } from '../../src/assets/viewTraits';
import { alphaLookAssets } from '../../src/data/alphaLooks';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { fitFigure } from '../../src/render/characters/fitFigure';
import { posedGeometry } from '../../src/render/characters/posedGeometry';

const deliveries = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) as Record<string, string>;
/** Height and width (m) of the severed head where the approved one, with its hair, hood or helmet, is bigger than 0.65 by 0.9.
 * Largest measured level plus about 2 %. */
const approvedHeads: Record<string, [height: number, width: number]> = {
  // 0.738 high: the thick neck goes along.
  'inf.alpha': [0.755, 0.9],
  // 0.793 high with the hard hat.
  'inf.alpha-worker': [0.81, 0.9],
  // 0.767 high with the hood.
  'inf.alpha-hoodie': [0.785, 0.9],
  // 0.701 high with the helmet.
  'inf.alpha-fire': [0.715, 0.9],
  // 0.984 high and 0.935 wide: the biggest head of all, with swept-back hair.
  'inf.alpha-suit': [1, 0.955],
};

test.each(alphaLookAssets)('%s keeps its shoulders when the head comes off at each LOD', model => {
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    const bytes = gunzipSync(readFileSync(`public${deliveries[`${model}:${lod}:infected`]}`));
    const { clip, geometry } = fitFigure(decodeCivilianBake(Uint8Array.from(bytes).buffer), model);
    expect(clip.neckCut, lod).toBeDefined();
    const chest = ['torso', 'armL', 'armR', 'head'].map(name => clip.parts.indexOf(name));
    const drawn = (of: BufferGeometry, parts?: number[]) => {
      const { position, _parts } = of.attributes,
        index = of.index!,
        box = new Box3(),
        point = new Vector3();
      for (let k = 0; k < index.count; k++) {
        const i = index.getX(k);
        if (_parts.getW(i) < 1024 && (!parts || parts.includes(_parts.getX(i)))) box.expandByPoint(point.fromBufferAttribute(position, i));
      }
      return box.getSize(new Vector3());
    };
    const head = posedGeometry(
      geometry,
      clip,
      0,
      clip.parts.filter(p => p !== 'head'),
      false,
      true,
    );
    const size = drawn(head);
    const [height, width] = approvedHeads[model] ?? [0.65, 0.9];
    expect(head.index!.count, lod).toBeGreaterThan(0);
    expect(size.y, lod).toBeGreaterThan(0.2);
    expect(size.y, lod).toBeLessThan(height);
    expect(size.z, lod).toBeLessThan(width);
    // What stays behind is as broad in the shoulders as before, and much broader than what came off.
    const body = posedGeometry(geometry, clip, 0, ['head'], false);
    const shoulders = drawn(body, chest).z;
    expect(shoulders / drawn(posedGeometry(geometry, clip, 0, [], false), chest).z, lod).toBeGreaterThan(0.95);
    expect(size.z / shoulders, lod).toBeLessThan(0.8);
    const parts = body.getAttribute('_parts');
    const shoulder = clip.parts.indexOf('head');
    let collar = 0;
    for (let i = 0; i < parts.count; i++) if (parts.getX(i) === shoulder) collar++;
    // Where the head joint also carries the shoulder hump, some of its surface stays as a collar. Where it carries only the
    // head, nothing may stay: half a hood on the neck is no clean cut.
    if (assetView(model)?.ownHead) expect(collar, lod).toBe(0);
    else expect(collar, lod).toBeGreaterThan(0);
  }
});
