/** Owns the level's evacuation staging, passenger observations and capture fixtures. */
import assert from 'node:assert/strict';
import { ordinaryEvac, type EvacPolicy } from '../evacPolicy';

export const evac = {
  ...ordinaryEvac,
  selected: review => review !== 'L3',
  outputPrefix: (review, rosterSize) => (review === 'L7' ? `roster-${rosterSize}-` : ''),
  async run({ session, load, capture, out, rosterSize }) {
    await load('L7');
    const l7 = await session.page.evaluate(rosterSize => {
      const w = window.__EVAC_GAME__!.world,
        d = (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).departure!.state;
      const base = w.entities.get(
        (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).encounters!.state.roster[0].id,
      )!;
      for (
        let slot = (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).encounters!.state.roster.length;
        slot < rosterSize;
        slot++
      ) {
        const id = w.systems.npcs!.civilians.outbreak!.spawnPedestrian(base.transform, { model: base.appearance!.asset });
        const key = `capacity-${slot}`,
          entity = w.entities.get(id)!;
        entity.civilian!.survivor = { ...base.civilian!.survivor!, slot, key };
        (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).encounters!.state.roster.push({
          id,
          key,
          injured: false,
          status: 'following',
          passed: false,
        });
      }
      return {
        busId: d.busId,
        position: w.entities.get(d.busId)!.transform,
        roster: (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).encounters!.state.roster.map(r => r.id),
      };
    }, rosterSize);
    assert.equal(l7.roster.length, rosterSize);
    const at = [l7.position.x, 1.4, l7.position.z];
    await capture('l7-empty', at, 0, l7.busId);
    // Isolate the production boarding lifecycle at its authored queue: retain all
    // existing identities, move the real group to the queue and step the existing sim.
    await session.page.evaluate(() => {
      const w = window.__EVAC_GAME__!.world;
      for (const e of w.systems.infected!.active) {
        e.hidden = true;
        e.health.current = 0;
      }
      window.__SS__!.teleport('player', { x: -70.5, z: 47.5 });
      for (const r of (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).encounters!.state.roster) {
        const e = w.entities.get(r.id)!;
        const slot = e.civilian!.survivor!.slot;
        window.__SS__!.teleport(e.id, { x: -68 + Math.floor(slot / 3) * 0.9, z: 46.7 + (slot % 3) * 0.8 });
      }
    });
    for (const target of [1, 6, 12, rosterSize]) {
      const count = await session.page.evaluate(async target => {
        const api = window.__SS__!,
          w = window.__EVAC_GAME__!.world;
        for (
          let tick = 0;
          tick < 3600 &&
          (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).departure!.boarded.length < target;
          tick++
        ) {
          api.pause();
          await api.step(1);
        }
        return (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).departure!.boarded.length;
      }, target);
      assert.equal(count, target, 'production boarding reaches requested count');
      await capture(`l7-boarded${target}`, at, target, l7.busId);
    }
    await session.page.evaluate(async () => {
      await window.__SS__!.step(90);
    });
    const moving = await session.page.evaluate(() => {
      const w = window.__EVAC_GAME__!.world;
      return {
        phase: (w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).departure!.state.phase,
        at: w.entities.get((w.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).departure!.state.busId)!
          .transform,
      };
    });
    assert.equal(moving.phase, 'departing');
    await session.screenshot(`${out}/l7-native-departure.png`);
    await capture('l7-departing', [moving.at.x, 1.4, moving.at.z], rosterSize, l7.busId);
  },
  async prepareCapture({ session, expected, occluded }) {
    if (occluded && expected === 1)
      await session.page.evaluate(() => {
        const game = window.__EVAC_GAME__!;
        const assets = (
          game.view as unknown as {
            entityAssets: {
              updatePassengers(): void;
              passengers: Map<number, { visible: boolean; pose(seat: unknown, wheel?: unknown, fit?: number): void }>;
              passengerSeats: Map<number, { position: { x: number; z: number } }>;
            };
          }
        ).entityAssets;
        const update = assets.updatePassengers.bind(assets);
        assets.updatePassengers = () => {
          update();
          for (const [id, copy] of assets.passengers)
            if (copy.visible) {
              const seat = assets.passengerSeats.get(id)!;
              const rows = Math.max(
                6,
                Math.ceil(
                  (game.world.levelServices.L7 as import('../../../../../src/levels/L7/services').L7Services).encounters!.state.roster
                    .length / 4,
                ),
              );
              seat.position.x = -4.25 + (0.5 * 7.37) / rows;
              seat.position.z = -0.94;
              copy.pose(seat, undefined, 0.85);
            }
        };
      });
  },
  read: (_game, api) => {
    return { l7: api.getState().l7Departure };
  },
} satisfies EvacPolicy;
declare module '../evacPolicy' {
  interface EvacFields {
    l7: ReturnType<typeof evac.read>['l7'];
  }
}
