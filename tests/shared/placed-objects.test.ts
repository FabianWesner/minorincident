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

test.each(levelPackages().map(level => [level.id, level] as const))('%s draws every object its layouts place', (id, level) => {
  for (const { id: district } of compositions[id].districts) {
    const layout = JSON.parse(readFileSync(`${assets}/${district}.layout.json`, 'utf8'));
    // These levels place objects straight from the layout and do not read the markers.
    if (layout.terrainChunks?.length || levelConfig(level).district.decayReferences) continue;
    expect(drawnMarkers(district), district).toEqual(layout.placements.map((p: { assetId: string }) => p.assetId).sort());
  }
});
