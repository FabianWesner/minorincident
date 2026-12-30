import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l4Of } from '../../../src/levels/L4/access';
import { updateSquad } from '../../../src/levels/L4/war/squad';

test('squad Bravo runs into the picture, nobody of it comes into being inside', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('turn');
    const war = l4Of(mission)!,
      { director } = world.systems.infected!;
    // The courier stands on Lakeshore: the picture covers both places the fireteams come from.
    director.offscreen = p => Math.abs(p.x - 22) > 13 || Math.abs(p.z - 44) > 9;
    war.s.phase = 'war';
    war.s.squadTeams = 0;
    war.s.sirenAt = world.tick - 60 * 60;
    updateSquad(war);
    const squad = war.s.squadIds!.map(id => world.entities.get(id)!);
    expect(squad).toHaveLength(8);
    expect(squad.filter(e => !director.offscreen(e.transform)).map(e => [e.transform.x, e.transform.z])).toEqual([]);
    // On ground from which they get to their posts.
    const grid = world.systems.districts!.nav,
      reached = grid.flood([squad[0].civilian!.ally!.post!.x, squad[0].civilian!.ally!.post!.z]);
    expect(squad.every(e => reached[grid.index(e.transform.x, e.transform.z)] === 1)).toBe(true);
  } finally {
    world.dispose();
  }
}, 120_000);
