/** Owns the level's browser test fixtures while preserving the public test API names and production paths. */
import type { Game } from '../../../game/Game';
import type { SSTestApi } from '../../../debug/testApi';
import { l8Of } from '../access';
export function testApi(game: Game, teleport: SSTestApi['teleport']): SSTestApi['testFixtures'] {
  return {
    l8Boarding: () => {
      const zoo = l8Of(game.world.systems.missions),
        vehicles = game.world.systems.vehicles;
      if (!zoo || !vehicles) throw new Error('Load L8 before preparing its boarding fixture');
      if (!zoo.advance()) throw new Error('Could not advance L8 to the breach');
      // This isolated shader fixture starts after the gate walk and Hale's
      // key handover/death. Ordinary play and the native story test own that beat.
      game.world.systems.missions!.completeObjective('sanctuary');
      game.world.systems.missions!.setState('hale-keys', true);
      game.world.systems.missions!.setState('hale-fallen', true);
      zoo.state.departureAt = 0;
      // p1-l8rework: the driver unlocks only after every arena boss (incl. the elephant) is defeated.
      for (const arena of zoo.state.arenas) arena.phase = 3;
      const hale = game.world.entities.get(zoo.state.haleId);
      if (hale?.civilian) {
        hale.health.current = 0;
        hale.civilian.state = 'finished';
      }
      // s246: with the tour skipped Hale is already on the roster; he falls above, so count only the living boarders.
      const entry = vehicles.passengerDoor(zoo.state.carId);
      let boarded = 0;
      for (const id of zoo.passengers()) {
        const actor = game.world.entities.get(id);
        if (!actor || actor.health.current <= 0 || actor.infected) continue;
        teleport(id, entry);
        if (!vehicles.boardPassenger(zoo.state.carId, id)) throw new Error(`L8 passenger ${id} could not enter the APC`);
        boarded++;
      }
      return boarded;
    },
  };
}
