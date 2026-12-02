/** Owns controlled fixture cases and their stable receipt clauses. */
import { emptyInput } from '../../../src/core/InputFrame';
import { healthBarFixture } from './health-bar-fixtures';
import { type FixtureContext, type FixtureTasks, arena, step } from '../acceptance/levels/fixtureContext';
export function fixtureTasks(context: FixtureContext): FixtureTasks {
  const { tier, add, fixture } = context;
  const tasks: FixtureTasks = {};

  tasks['health-bars'] = async () => {
    await fixture('health bar eligibility', () => healthBarFixture(tier, add));
  };
  tasks['approach-pickups'] = async () => {
    await fixture('approach pickups without E', async () => {
      const cells = [];
      for (const shelf of [false, true]) {
        const world = await arena(tier);
        try {
          const id = world.systems.combat!.pickups.spawn('weapon.bat', { x: 3.5, z: 0 }, false, {
            retain: true,
            interactTicks: 60,
            ...(shelf ? { surfaceY: 0.8 } : {}),
          });
          const at = { ...world.entities.get(id)!.transform };
          let distance: number | null = null;
          const stop = world.events.on('pickup.collected', event => {
            if (event.type === 'pickup.collected' && 'pickupId' in event && event.pickupId === id) {
              const p = world.entities.get(1)!.transform;
              distance = Math.hypot(p.x - at.x, p.z - at.z);
            }
          });
          for (let tick = 0; tick < 90 && distance === null; tick++) {
            world.applyInput({ ...emptyInput(), move: { x: 1, z: 0 } }, 'keyboard');
            world.update();
          }
          world.applyInput(emptyInput(), 'keyboard');
          step(world, 120);
          stop();
          const events = world.events
            .events()
            .filter(event => event.type === 'pickup.collected' && 'pickupId' in event && event.pickupId === id);
          cells.push({ shelf, distance, ePressed: false, collected: events.length, originalEntityRemaining: !!world.entities.get(id) });
        } finally {
          world.dispose();
        }
      }
      add(
        'G-10',
        'isolated ground/shelf weapon approach with E continuously false',
        cells,
        'one collection per specimen; ground≤1.5 m; shelf≤2.2 m',
        cells.every(cell => cell.distance !== null && cell.distance <= (cell.shelf ? 2.2 : 1.5) + 1e-6 && cell.collected === 1),
      );
      add(
        'G-11',
        'pickup remains removed for 120 ticks after transaction',
        cells,
        'one transaction and no original entity',
        cells.every(cell => cell.collected === 1 && !cell.originalEntityRemaining),
      );
    });
  };

  return tasks;
}
