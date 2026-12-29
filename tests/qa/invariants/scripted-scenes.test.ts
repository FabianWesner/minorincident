import { expect, test } from 'vitest';
import { loadLevel } from './world';
import { oracle } from './oracles';
import { l5Of } from '../../../src/levels/L5/access';
import { testInternals as l5Internals } from '../../../src/levels/L5/LevelFiveAftermath';

for (const tier of ['low', 'high'] as const)
  test(`3 late scripted scenes ${tier}: firefighter invitation and metro lookout persist`, async () => {
    const errors = new Set<string>();
    const fire = await loadLevel('L1', 1, tier);
    try {
      const m = fire.systems.missions!,
        state = m.state.l1!;
      for (const [id, step] of Object.entries(m.state.steps)) step.status = id === 'firestation' ? 'active' : 'completed';
      // The actor must already be visible on the approach, before the invitation bark range.
      const door = m.def.anchors['fire-bay-door'],
        player = fire.entities.get(1)!;
      Object.assign(player.transform, { x: door.x + 18, z: door.z });
      fire.physics.playerBody!.setTranslation(player.transform, true);
      fire.physics.playerBody!.setNextKinematicTranslation(player.transform);
      for (let i = 0; i < 20 * 60; i++) {
        fire.update();
        const actor = fire.entities.get(state.firefighterId ?? 0);
        if (oracle.actor({ inScriptedScene: true, exists: !!actor, hidden: !!actor?.hidden }))
          errors.add(`L1/${tier}: invited firefighter missing/hidden at ${fire.tick}`);
      }
      expect(state.firefighterId).toBeGreaterThan(0);
    } finally {
      fire.dispose();
    }
    const metro = await loadLevel('L5', 1, tier);
    try {
      const m = metro.systems.missions!,
        s = m.state.l5!;
      // Isolate the authored reveal lifecycle from a random resident biting the stationary lookout.
      // Combat loss is a valid story exit and is covered by the campaign suites, not this visibility probe.
      for (const e of [...metro.systems.infected!.active]) metro.systems.infected!.release(e);
      metro.systems.combat!.damage.god = true;
      // The production search completion reveals the hidden lookout; the initial-cast sweep cannot reach this beat.
      l5Internals(l5Of(m)!).findAll();
      const id = s.lookoutId;
      expect(id).toBeGreaterThan(0);
      for (let i = 0; i < 20 * 60; i++) {
        metro.update();
        const actor = metro.entities.get(id);
        if (oracle.actor({ inScriptedScene: true, exists: !!actor, hidden: !!actor?.hidden }))
          errors.add(`L5/${tier}: revealed lookout missing/hidden at ${metro.tick}`);
      }
      expect(metro.entities.get(id)?.civilian?.story?.clip).toBe('npc-wave-in');
    } finally {
      metro.dispose();
    }
    expect([...errors].slice(0, 20), 'actors invariant: late scene visibility').toEqual([]);
  }, 120_000);
