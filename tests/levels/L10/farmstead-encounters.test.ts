import { expect, test } from 'vitest';
import { cureEncounters, cureEncounterSlots, curePaceEncounters, cureRoadsideSpot } from '../../../src/levels/L10/encounters';
import { pacedSetPieces } from '../../../src/levels/L10/encounters/tuning';

test('farmstead route has small off-road groups across the full PO stretch', () => {
  const groups = [...cureEncounters, ...curePaceEncounters].filter(g => g.at[0] >= 660 && g.at[0] <= 1860);
  expect(groups.map(g => g.id)).toEqual(expect.arrayContaining([
    'farm-yard-stragglers',
    'farmhouse-defense',
    'broken-paddock-group',
    'orchard-fence-group',
    'depot-alpha',
    'service-yard-stragglers',
    'workshop-yard-group',
    'broken-fence-group',
    'field-edge-pair',
    'military-verge-group',
  ]));
  const stations = groups.map(g => g.at[0]).sort((a, b) => a - b);
  expect(Math.max(...stations.slice(1).map((x, i) => x - stations[i]))).toBeLessThanOrEqual(160);
  expect(Math.min(...groups.map(g => g.at[0]))).toBeLessThanOrEqual(720);
  expect(Math.max(...groups.map(g => g.at[0]))).toBeGreaterThanOrEqual(1850);
  expect(groups.filter(g => g.approach === 'side').map(g => g.id)).toEqual(
    expect.arrayContaining(['service-yard-stragglers', 'broken-fence-group']),
  );
  for (const id of ['farm-yard-stragglers', 'broken-paddock-group', 'orchard-fence-group', 'service-yard-stragglers', 'workshop-yard-group', 'broken-fence-group', 'field-edge-pair', 'military-verge-group']) {
    const group = groups.find(g => g.id === id)!;
    expect(group.offRoad).toBe(true);
    expect(group.at[1]).not.toBe(95);
    expect(cureEncounterSlots(group).length).toBeLessThanOrEqual(15);
    expect(pacedSetPieces).toContain(id);
  }
});

test('farm roadside admissions exclude the full paved lane at bends and end caps', () => {
  const roads = { nodes: [], edges: [{ id: 'farm-lane', start: 'a', end: 'b', laneWidth: 6, points: [[0, 0], [20, 0], [20, 20]] as [number, number][] }] };
  for (const [x, z] of [[10, 0], [10, 4], [20, 10], [23, 2], [-3, 0]]) {
    expect(cureRoadsideSpot(roads, x, z), `${x},${z} is paved or inside the body margin`).toBe(false);
  }
  for (const [x, z] of [[10, 5], [25, 10], [-5, 0]]) expect(cureRoadsideSpot(roads, x, z)).toBe(true);
});
