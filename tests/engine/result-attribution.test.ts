/**
 * PO 2026-12-17 (L9 result card "Infected taken down 0, Survivors saved 4"): "I didn't rescue a single survivor, so why is that
 * shown? And I ran over lots and lots of zombies, but it says zero here." The card counts every infected the courier took down by
 * any means (her vehicle, guns, explosions) and only the people she rescued.
 */
import { afterEach, expect, test } from 'vitest';
import { sandboxMissionId } from '../../src/sim/missions/types';
import { missionControls } from '../../src/sim/missions/controls';
import { missionSandbox } from '../../src/debug/scenarios/mission-sandbox';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { spawnDummy } from '../../src/debug/dummies';
import { testInternals as vehiclesInternals } from '../../src/sim/vehicles/Vehicles';
import { minigunRound } from '../../src/sim/combat/MountedGun';
import { L9Controller } from '../../src/levels/L9/index';
import { levelPackages } from '../../src/sim/level/levelRegistry';
import { missionResultStats } from '../../src/presentation/resultStats';
import type { LevelNineCrash } from '../../src/levels/L9/LevelNineCrash';
import type { Mission } from '../../src/sim/missions/Mission';
import type { MissionResult } from '../../src/sim/missions/types';

let world: SimWorld | undefined;
afterEach(() => {
  world?.dispose();
  world = undefined;
});
async function sandbox(): Promise<SimWorld> {
  world = new SimWorld();
  await world.init();
  world.loadScenario('combat-arena', 1);
  world.scenario = sandboxMissionId('mission-sandbox');
  world.loadMission(missionSandbox());
  missionControls(world).begin();
  return world;
}
const takenDown = (w: SimWorld) => w.systems.missions!.state.stats.kills + w.systems.missions!.state.stats.knockdowns;

function runOver(w: SimWorld, driven: boolean): void {
  const player = w.entities.get(1)!;
  const targetId = spawnDummy(w, 'infected.dummy', { x: player.transform.x, z: player.transform.z }, { hp: 100 });
  const target = w.entities.get(targetId)!;
  const carId = w.systems.vehicles!.spawn('vehicle.sedan', { x: target.transform.x, z: target.transform.z });
  const car = w.systems.vehicles!.cars.get(carId)!;
  Object.assign(car.entity.transform, { yaw: 0 });
  car.entity.vehicle!.driver = 1;
  w.systems.vehicles!.active = driven ? carId : null;
  car.physics.speed = 15;
  car.physics.intent.throttle = 1;
  car.physics.intent.brake = false;
  vehiclesInternals(w.systems.vehicles!).infected(car);
  w.systems.vehicles!.active = null;
  expect(target.health.current, 'the contact takes the infected down').toBe(0);
}

test('a run-over with the vehicle she drives counts; a vehicle nobody of hers drives does not', async () => {
  const w = await sandbox();
  runOver(w, true);
  expect(takenDown(w)).toBe(1);
  runOver(w, false);
  expect(takenDown(w), 'an AI/scripted vehicle is not her take-down').toBe(1);
});

test('vehicle gatling rounds count as her take-downs', async () => {
  const w = await sandbox();
  const player = w.entities.get(1)!;
  const pivot = { x: player.transform.x, y: 1.4, z: player.transform.z };
  const targetId = spawnDummy(w, 'infected.dummy', { x: pivot.x + 8, z: pivot.z }, { hp: 30 });
  const target = w.entities.get(targetId)!;
  for (let i = 1; i <= 60 && target.health.current > 0; i++)
    minigunRound(w, 2_000_000 + i, pivot, 0, 0.5, () => ({ ...pivot, x: pivot.x + 0.5 }), new Set([1]));
  expect(target.health.current, 'the burst takes the dummy down').toBe(0);
  expect(takenDown(w)).toBe(1);
});

test('her shot barrel and an ally are told apart', async () => {
  const w = await sandbox();
  const player = w.entities.get(1)!;
  const allyId = spawnDummy(w, 'infected.dummy', { x: player.transform.x + 20, z: player.transform.z }, { hp: 100 });
  const a = spawnDummy(w, 'infected.dummy', { x: player.transform.x + 4, z: player.transform.z + 4 }, { hp: 10 });
  const b = spawnDummy(w, 'infected.dummy', { x: player.transform.x + 4, z: player.transform.z - 4 }, { hp: 10 });
  const hit = (sourceId: number, targetId: number) =>
    w.systems.combat!.damage.apply({
      attackId: w.tick,
      actionId: 'test.blast',
      sourceId,
      targetId,
      origin: w.entities.get(sourceId)!.transform,
      direction: { x: 1, z: 0 },
      base: 500,
      multiplier: 1,
      type: 'explosive',
      knockback: 0,
      stagger: 0,
    });
  w.entities.get(allyId)!.faction = 'environment'; // stands in for a barrel or a lit fire
  w.entities.get(allyId)!.playerDamageSource = true; // e.g. a barrel she shot: its blast is hers
  hit(allyId, a);
  expect(takenDown(w)).toBe(1);
  w.entities.get(allyId)!.playerDamageSource = false; // someone else's source
  hit(allyId, b);
  expect(takenDown(w)).toBe(1);
});

test('a hold counts as saved only when she hit the holder just before it broke', async () => {
  const w = await sandbox();
  const mission = w.systems.missions!;
  const player = w.entities.get(1)!;
  const holder = spawnDummy(w, 'infected.dummy', { x: player.transform.x + 2, z: player.transform.z }, { hp: 500 });
  mission.civilianSaved(901, holder);
  expect(mission.state.stats.rescued, 'a hold that broke by itself (or by an ally) is not her rescue').toBe(0);
  w.systems.combat!.damage.apply({
    attackId: 1,
    actionId: 'test.punch',
    sourceId: 1,
    targetId: holder,
    origin: player.transform,
    direction: { x: 1, z: 0 },
    base: 5,
    multiplier: 1,
    type: 'melee',
    knockback: 0,
    stagger: 0,
  });
  mission.civilianSaved(902, holder);
  mission.civilianSaved(902, holder);
  expect(mission.state.stats.rescued, 'her hit freed one person, once').toBe(1);
});

test('L9: the scripted evacuees reaching the trucks are not her rescue; the row hides without one', () => {
  const level = { state: { driving: { evacuated: [11, 12, 13] } } } as unknown as LevelNineCrash;
  const controller = new L9Controller(level, { world: {} } as unknown as Mission) as unknown as { result?: () => unknown };
  expect(controller.result, 'L9 no longer turns the evacuation into "Survivors saved"').toBeUndefined();
  const l9 = levelPackages().find(level => level.id === 'L9')!;
  const result: MissionResult = { time: 167, kills: 20, knockdowns: 40, damage: 0, deaths: 0, rescued: 0, optionalObjectives: [] };
  const mission = { world: { level: l9, systems: {} }, state: { result, phase: 'result' } } as unknown as Mission;
  const rows = Object.fromEntries(missionResultStats(mission).map(row => [row.key, row.value]));
  expect(rows).toEqual({ infected: '60', lost: '0', deaths: '0', time: '2:47' });
  // Freeing an evacuee from an infected's hold is a rescue of hers and shows.
  const freed = { ...mission, state: { result: { ...result, rescued: 1 }, phase: 'result' } } as unknown as Mission;
  expect(missionResultStats(freed).find(row => row.key === 'saved')?.value).toBe('1');
});
