import { test } from 'vitest';
import * as support from '../../helpers/architecture/architectureSupport';
const { architectureProgram, entityFieldWriters, expect, levelSeams, undeclaredEntityFields } = support;

test('single-level entity component fields are declared', () => {
  const writers = entityFieldWriters(architectureProgram());
  expect(writers.size, 'scanner must discover existing fields').toBeGreaterThan(0);
  expect(undeclaredEntityFields(writers, levelSeams.entityFields)).toEqual([]);
  expect(Object.keys(levelSeams.entityFields).filter(field => !writers.has(field))).toEqual([]);
});
