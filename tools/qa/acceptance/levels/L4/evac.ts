/** Owns the level's evacuation staging, passenger observations and capture fixtures. */
import { ordinaryEvac, type EvacPolicy } from '../evacPolicy';
import { campaignNeighbor } from '../../campaignOrder';
export const evac = {
  ...ordinaryEvac,
  selected: review => review !== campaignNeighbor('L4', -1) && review !== campaignNeighbor('L4', 3),
  async run({ session, load, capture }) {
    await load('L4');
    const buses = await session.page.evaluate(() => {
      const game = window.__EVAC_GAME__!,
        s = game.world.systems.missions!.state.l4!;
      return s.convoyIds
        .filter(id => game.world.entities.get(id)!.archetype === 'veh.evac-bus')
        .map(id => ({ id, position: game.world.entities.get(id)!.transform, count: s.evacueeIds.length / 2 }));
    });
    for (const [index, bus] of buses.entries()) await capture(`l4-bus${index}`, [bus.position.x, 1.4, bus.position.z], bus.count, bus.id);
    await session.page.evaluate(async () => {
      const api = window.__SS__!;
      for (let i = 0; i < 45 && api.missions.state()?.l4?.seated; i++) {
        api.pause();
        await api.step(60);
      }
    });
    for (const [index, bus] of buses.entries()) {
      const at = await session.page.evaluate(id => window.__EVAC_GAME__!.world.entities.get(id)!.transform, bus.id);
      await capture(`l4-unloaded${index}`, [at.x, 1.4, at.z], 0, bus.id);
    }
  },
  async prepareCapture({ session, name, negative }) {
    if (negative && name === 'l4-bus0')
      await session.page.evaluate(() => {
        // Negative fixture: every passenger copy stays hidden.
        const assets = window.__EVAC_GAME__!.view.diagnostics().entityAssets!;
        window.__EVAC_GAME__!.view.labControls().setPassengerPlacement(() => {
          for (const copy of assets.passengers.values()) copy.visible = false;
        });
      });
  },
  read: (_game, api) => {
    return { l4: api.missions.state()?.l4 };
  },
} satisfies EvacPolicy;
declare module '../evacPolicy' {
  interface EvacFields {
    l4: ReturnType<typeof evac.read>['l4'];
  }
}
