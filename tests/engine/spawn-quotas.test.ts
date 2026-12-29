/** Admission shares lifetime stock and living/recovering wave quotas across resident and sleeping records. */
import { expect, test } from 'vitest';
import { spawnAdmission } from '../../src/sim/population/spawnQuotas';
import { levelRules } from '../../src/sim/level/levelRules';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';

const actor = (region: string, hp: number, recoverAt = -1, variant = 'ordinary') =>
  ({ archetype: 'alpha', health: { current: hp }, infected: { encounterRegion: region, variant, recoverAt } }) as EntitySnapshot;
function world(resident: EntitySnapshot[], sleeping: EntitySnapshot[] = []): SimWorld {
  return {
    rules: levelRules({
      director: {
        spawnQuotas: {
          archetypes: ['alpha'],
          exemptVariants: ['boss'],
          regions: { finite: { total: 2, recovering: Infinity }, waves: { total: Infinity, recovering: 2 } },
        },
      },
    }),
    entities: { iterate: () => resident },
    systems: { chunks: { inactiveEntities: () => sleeping } },
  } as unknown as SimWorld;
}

test('authored regions validate at request time and exemptions survive direct creation', () => {
  const w = world([]);
  expect(() => spawnAdmission(w, 'alpha', {}, 'request')).toThrow(RangeError);
  expect(() => spawnAdmission(w, 'alpha', { encounterRegion: 'missing' }, 'request')).toThrow(RangeError);
  expect(spawnAdmission(w, 'alpha', { variant: 'boss' }, 'request')).toBe('ok');
  expect(spawnAdmission(w, 'alpha', { variant: 'boss' }, 'make')).toBe('ok');
  expect(spawnAdmission(w, 'runner', {}, 'make')).toBe('ok');
});

test('finite stock counts dead sleepers; a wave can reuse dead slots while recovering bodies retain theirs', () => {
  const w = world([actor('finite', 100), actor('waves', 100)], [actor('finite', 0), actor('waves', 0)]);
  expect(spawnAdmission(w, 'alpha', { encounterRegion: 'finite' }, 'queue')).toBe('defer');
  expect(() => spawnAdmission(w, 'alpha', { encounterRegion: 'finite' }, 'make')).toThrow('cap reached');
  expect(spawnAdmission(w, 'alpha', { encounterRegion: 'waves' }, 'make')).toBe('ok');
  w.entities.iterate = () => [actor('waves', 100), actor('waves', 0, 1000), actor('waves', 100, -1, 'boss')].values();
  expect(spawnAdmission(w, 'alpha', { encounterRegion: 'waves' }, 'queue')).toBe('defer');
});
