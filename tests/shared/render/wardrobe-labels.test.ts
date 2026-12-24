import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };
import { assetView } from '../../../src/assets/viewTraits';
import record from '../../../tools/assets/wardrobe_labels.json' with { type: 'json' };
import { resolveCrowdAppearance } from '../../../src/render/characters/CrowdAppearance';
import type { EntitySnapshot } from '../../../src/sim/world/types';

type Labels = { labels: string; top?: number; trousers?: number; hair?: number };
const maps: Record<string, Record<string, Labels>> = record;

/** Digest of the label channel (the ALPH chunk) of a shipped map. */
function labelsOf(file: string): string {
  const data = readFileSync(file);
  for (let at = 12; at + 8 <= data.length; ) {
    const size = data.readUInt32LE(at + 4);
    if (data.toString('latin1', at, at + 4) === 'ALPH')
      return createHash('sha256')
        .update(data.subarray(at + 8, at + 8 + size))
        .digest('hex')
        .slice(0, 16);
    at += 8 + size + (size % 2);
  }
  return 'none';
}

const dressed = manifest.map(asset => asset.id).filter(id => id.startsWith('npc.') && assetView(id)?.crowdOutfit);

test('fourteen residents promise a wardrobe', () => expect(dressed).toHaveLength(14));

// A repaint writes plain labels: everybody would wear the same clothes. Run tools/assets/wardrobe_labels.py after painting.
test.each(dressed)('the shipped maps of %s name the clothes and hair to dye', id => {
  const name = id.slice('npc.'.length);
  for (const lod of [0, 1, 2])
    for (const tier of ['mid', 'low']) {
      const map = maps[name]?.[`lod${lod}.${tier}`];
      const file = `skin.${name}.lod${lod}.${tier}.webp`;
      expect(labelsOf(`public/assets/models/skinned/${file}`), file).toBe(map?.labels);
      for (const garment of ['top', 'trousers', 'hair'] as const) expect(map?.[garment], `${file}: ${garment}`).toBeGreaterThan(0.01);
    }
});

// Their caps and hair are sculpted on: a shared hat or wig would sit on top of them.
test.each(dressed)('%s keeps its own head, alive and infected', id => {
  for (let entity = 1; entity <= 60; entity++) {
    const person = { id: entity, archetype: 'infected.runner', infected: { variant: id } } as unknown as EntitySnapshot;
    expect(resolveCrowdAppearance(person)).toMatchObject({ accessory: null, hidesHair: false, slot: 0 });
  }
});
