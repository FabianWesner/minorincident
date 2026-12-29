import { expect, test } from 'vitest';
import { emptyInput } from '../../src/core/InputFrame';
import { SimWorld } from '../../src/sim/root/SimWorld';

// PO 2026-12-16: "The nail gun should have the effect that the zombie is stuck for at least 5 seconds. Currently it's stuck but
// only very short, like 1 second." One real nail (aimed right-hand shot) per body; the pin is the weapon's, the same in every level.
test('one nail holds a regular infected in place for 5 s; heavy bodies and Alphas shorter', async () => {
  for (const [archetype, seconds] of [
    ['infected.runner', 5],
    ['infected.firefighter', 5],
    ['infected.armored', 5],
    ['infected.brute', 2.5],
    ['infected.alpha', 0.5],
  ] as const) {
    const w = new SimWorld();
    await w.init();
    try {
      w.loadScenario('horde-arena', 1);
      w.systems.combat!.damage.god = true;
      for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
      w.systems.combat!.setLoadout(['weapon.fists'], ['weapon.nail-gun']);
      w.systems.combat!.runner.loadout.state.selectedSide = 'RIGHT';
      const player = w.entities.get(1)!;
      const target = w.entities.get(
        w.systems.infected!.spawn(archetype, { x: player.transform.x + 9, z: player.transform.z }, { state: 'chase' }),
      )!;
      target.health.current = target.health.max = 1e5;
      let pinnedAt = -1,
        movedAt = -1,
        at = { x: 0, z: 0 };
      for (let t = 0; t < 600 && movedAt < 0; t++) {
        const frame = emptyInput();
        if (pinnedAt < 0) {
          const dx = target.transform.x - player.transform.x,
            dz = target.transform.z - player.transform.z,
            d = Math.hypot(dx, dz);
          Object.assign(frame, { aim: { x: dx / d, z: dz / d }, aimPoint: { ...target.transform }, aimSource: 'pointer' });
          frame.right = { down: t % 20 === 0, held: true, up: false };
        }
        w.applyInput(frame, 'keyboard');
        w.update();
        if (pinnedAt < 0 && target.combat?.statuses.some(s => s.kind === 'pinned')) {
          pinnedAt = w.tick;
          at = { x: target.transform.x, z: target.transform.z };
        } else if (pinnedAt >= 0 && Math.hypot(target.transform.x - at.x, target.transform.z - at.z) > 0.05) movedAt = w.tick;
      }
      expect(pinnedAt, `${archetype}: the nail landed`).toBeGreaterThanOrEqual(0);
      const held = (movedAt - pinnedAt) / 60;
      expect(held, `${archetype}: held in place`).toBeGreaterThanOrEqual(seconds);
      expect(held, `${archetype}: then chases on`).toBeLessThan(seconds + 0.5);
    } finally {
      w.dispose();
    }
  }
}, 120_000);
