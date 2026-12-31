import { stationSteps } from '../../../tools/filmmotion/crowd/street/treads';
import { expect, it } from 'vitest';
import { Land, remembered, Tiles, type Tile } from '../../../tools/filmmotion/crowd/street/ground';

function sample(x: number, z: number, surface: (x: number, z: number) => number) {
  const page = remembered(surface);
  const tiles: Tile[] = [];
  new Tiles(page).around(14, x, z, tiles);
  const worker = new Land();
  worker.add(tiles);
  return [page, worker.at];
}

it('keeps the top of a riser under a shoe on the upper tread on both sides of the worker boundary', () => {
  for (const at of sample(37.185, -50.67, (_, z) => z < -50.68 ? 0.28125 : 0.4125)) {
    expect(at(37.185, -50.67)).toBeCloseTo(0.4125);
    expect(at(37.185, -50.69)).toBeCloseTo(0.28125);
  }
});

it('preserves descending risers across tiles and interpolates actual slopes', () => {
  for (const at of sample(3.2, 0, x => x < 3.17 ? 0.3 : 0.15)) {
    expect(at(3.16, 0)).toBeCloseTo(0.3);
    expect(at(3.18, 0)).toBeCloseTo(0.15);
  }
  for (const at of sample(0, 0, x => x * 1.25)) expect(at(0.04, 0)).toBeCloseTo(0.05);
});

it('does not drop the measured flat promenade when a worker tile changes', () => {
  for (const at of sample(34.5, 53.7, () => 0.11)) {
    for (let j = -25; j <= 25; j++) expect(at(34.5, 53.7 + j / 20)).toBeCloseTo(0.11);
  }
});

it('uses the stone on the entrance stairs, leaving nearby paving alone', () => {
  const door = { assetId: 'bld.metro-entrance', position: [1, 0, 0], yaw: -Math.PI / 2, id: 'door' };
  const decay = { placements: [door], colliders: [{ walkable: true, id: 'door/ingress-7' }] };
  const area = { districts: [{ origin: [36.7854, -49.56], decay }] } as unknown as Parameters<typeof stationSteps>[0];
  for (const at of sample(37.185, -50.966, stationSteps(area, () => 0.11))) {
    expect(at(37.185, -50.966)).toBeCloseTo(0.4);
    expect(at(37.185, -50.666)).toBeCloseTo(0.525);
    expect(at(36, -50.966)).toBeCloseTo(0.11);
  }
});
