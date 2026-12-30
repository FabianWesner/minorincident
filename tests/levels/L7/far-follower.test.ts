/** A follower left behind walked one beat in three: the way to her is worked out anew with every cell she enters, and he stood until it reached him. */
import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';

test('a follower left 30 m behind runs on while she runs', async () => {
  const { world: w } = await loadMission('L7', 1);
  try {
    w.systems.combat!.damage.god = true;
    const her = w.entities.get(1)!,
      ai = w.systems.infected!;
    const put = (id: number, x: number, z: number) => {
      const e = w.entities.get(id)!;
      e.transform.x = x;
      e.transform.z = z;
      if (id === 1) {
        w.physics.playerBody!.setTranslation(e.transform, true);
        w.physics.playerBody!.setNextKinematicTranslation(e.transform);
      }
      w.solids.forget(e);
      w.spatial.set(id, x, z);
      return e;
    };
    w.update();
    const last = [...w.entities.iterate()].find(e => e.civilian?.survivor?.mode === 'follow' && !e.civilian.ally)!;
    put(1, 215, 15);
    put(last.id, 245, 15);
    // With a dead Alpha in the street the group has a route grid of its own, which closes the ground he covers.
    const alpha = w.entities.get(ai.spawn('infected.alpha', { x: 262, z: 15 }))!;
    alpha.health.current = 0;
    alpha.corpse = true;
    alpha.infected!.state = 'dead';
    let far = 0;
    const steps: number[] = [];
    for (let i = 0; i < 180; i++) {
      for (const e of [...ai.active]) if (e !== alpha) ai.release(e);
      w.setInput({ move: { x: -1, z: 0 } });
      const from = { ...last.transform };
      w.update();
      const gap = Math.hypot(last.transform.x - her.transform.x, last.transform.z - her.transform.z);
      if (gap > 18 && i > 30) {
        far++;
        steps.push(Math.hypot(last.transform.x - from.x, last.transform.z - from.z) * 60);
      }
    }
    expect(w.followers.corpseNav()).not.toBe(ai.nav);
    expect(far).toBeGreaterThan(60);
    const slow = steps.filter(v => v < 4).length;
    expect(slow / steps.length).toBeLessThan(0.05);
  } finally {
    w.dispose();
  }
}, 120_000);
