import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { alphaLookAssets } from '../../src/data/alphaLooks';
import { decodeCivilianBake } from '../../src/render/assets/civilianBakeData';
import { fitAlphaNeck, packCrowdParts } from '../../src/render/assets/crowdParts';
import { posedGeometry } from '../../src/render/characters/posedGeometry';

const deliveries = JSON.parse(readFileSync('src/assets/civilianBakes.json', 'utf8')) as Record<string, string>;

test.each(alphaLookAssets)('%s keeps its shoulders when the head comes off at each LOD', model => {
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    const bytes = gunzipSync(readFileSync(`public${deliveries[`${model}:${lod}:infected`]}`));
    const { clip, geometry } = decodeCivilianBake(Uint8Array.from(bytes).buffer);
    packCrowdParts(geometry);
    fitAlphaNeck(geometry, clip, 1);
    expect(clip.neckCut, lod).toBeDefined();
    const head = posedGeometry(
      geometry,
      clip,
      0,
      clip.parts.filter(p => p !== 'head'),
      false,
      true,
    );
    head.computeBoundingBox();
    const size = head.boundingBox!.getSize(new Vector3());
    expect(head.index!.count, lod).toBeGreaterThan(0);
    expect(size.y, lod).toBeGreaterThan(0.2);
    expect(size.y, lod).toBeLessThan(0.65);
    expect(size.z, lod).toBeLessThan(0.9);
    const body = posedGeometry(geometry, clip, 0, ['head'], false);
    const parts = body.getAttribute('_parts');
    const shoulder = clip.parts.indexOf('head');
    let collar = 0;
    for (let i = 0; i < parts.count; i++) if (parts.getX(i) === shoulder) collar++;
    expect(collar, lod).toBeGreaterThan(0);
  }
});
