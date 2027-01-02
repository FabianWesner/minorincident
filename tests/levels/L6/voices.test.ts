import { expect, test } from 'vitest';
import { levelSixAudio } from '../../../src/levels/L6/views/audio';
import { preset } from '../../../src/sim/progression/Campaign';
import { loadLevel } from '../../../tools/sim-runner/load';

test('the post-L5 shelter gives the two recorded parts to Rosa and Marcus, never to their substitutes', async () => {
  const world = await loadLevel('L6', 1, preset('L6-default'), 0, { quality: 'low' });
  try {
    const shelter = world.systems.missions!.state.l6!;
    const medic = shelter.survivors.find(row => row.key === 'rosa')!;
    const guard = shelter.survivors[0];
    const recording = levelSixAudio.recording!;
    expect(shelter.say?.id).toBe(medic.id);
    expect(recording('L6.injury.treatment', world, medic.id)).toBe('L6.injury.treatment');
    expect(recording('L6.injury.treatment', world, guard.id)).toBeUndefined();
    expect(recording('L6.tunnel', world, guard.id)).toBe('L6.tunnel');
    expect(recording('L6.tunnel', world, medic.id)).toBeUndefined();
  } finally {
    world.dispose();
  }
}, 120_000);
