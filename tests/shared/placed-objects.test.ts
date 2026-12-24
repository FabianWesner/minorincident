import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { compositions } from '../../src/content/compositions';
import { levelConfig } from '../../src/presentation/levelPresentation';
import { levelPackages } from '../../src/sim/level/levelRegistry';

const assets = 'public/assets/layouts';
type Node = { extras?: { assetId?: string } };

/** Names the exported ground file gives the placed objects: plain nodes, or the compact records of a packed export. */
function drawnMarkers(district: string): string[] {
  const glb = readFileSync(`${assets}/${district}.base.glb`);
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  const packed = json.scenes[0].extras?.layoutMarkers;
  const nodes = (json.nodes as Node[]).flatMap(n => n.extras?.assetId ?? []);
  const records = (packed?.records ?? []).flatMap((r: [string, number]) => packed.extras[r[1]].assetId ?? []);
  return [...nodes, ...records].sort();
}

// The other levels place their objects straight from the layout and do not read the markers.
const marked = levelPackages().flatMap(level =>
  levelConfig(level).district.decayReferences
    ? []
    : compositions[level.id].districts.flatMap(({ id }) => {
        const layout = JSON.parse(readFileSync(`${assets}/${id}.layout.json`, 'utf8'));
        return layout.terrainChunks?.length ? [] : [[level.id, id, layout.placements.map((p: { assetId: string }) => p.assetId)] as const];
      }),
);
test('levels that draw from markers are covered', () => expect(marked.map(([level]) => level)).toContain('L1'));
test.each(marked)('%s draws every object %s places', (_, district, placed) => {
  expect(drawnMarkers(district)).toEqual([...placed].sort());
});
