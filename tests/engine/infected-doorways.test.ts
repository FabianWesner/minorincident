import { expect, test } from 'vitest';
import { runLevel } from '../../tools/sim-runner/levels';
import { stationaryInputs } from '../../tools/qa/acceptance/levels/stationary';
import type { SimWorld } from '../../src/sim/root/SimWorld';

/** Infected brake at every turn of their route. At full pace they overshoot a narrow doorway, turn back and overshoot again. */
test('L4 hold: approaching infected walk through the doorways instead of stepping back and forth in front of them', async () => {
  let world: SimWorld | undefined,
    start = 0,
    windows = 0;
  const trails = new Map<number, { x: number; z: number; walked: number }[]>(),
    stuck: string[] = [];
  await runLevel('L4', 'complete', 1, 250, 'auto', undefined, undefined, 0, {
    quality: 'high',
    passive: true,
    stopWhen: () => !!start && world!.tick - start > 1200,
    beforeBegin(w) {
      world = w;
      stationaryInputs(w, () => w.systems.missions!.state.l4?.phase === 'war');
    },
    onTick(w) {
      const { phase, steps } = w.systems.missions!.state;
      if (!start && phase === 'playing' && steps.hold?.status === 'active') start = w.tick;
      if (!start) return;
      for (const e of w.systems.infected!.active) {
        if (e.health.current <= 0 || e.infected!.hidden || !['alerted', 'chase'].includes(e.infected!.state)) {
          trails.delete(e.id);
          continue;
        }
        const trail = trails.get(e.id) ?? [],
          last = trail.at(-1),
          { x, z } = e.transform;
        trail.push({ x, z, walked: last ? last.walked + Math.hypot(x - last.x, z - last.z) : 0 });
        if (trail.length > 121) trail.shift();
        trails.set(e.id, trail);
        if (trail.length < 121 || (w.tick - start) % 120) continue;
        windows++;
        // Two seconds of walking that end where they began.
        if (trail[120].walked - trail[0].walked > 2.5 && Math.hypot(x - trail[0].x, z - trail[0].z) < 0.7)
          stuck.push(`${e.archetype} ${e.id} at ${x.toFixed(1)},${z.toFixed(1)} +${(w.tick - start) / 60}s`);
      }
    },
  }).catch(error => {
    if (error?.name !== 'LevelRunStopped' && !String(error).includes('stopped by observer')) throw error;
  });
  expect(windows).toBeGreaterThan(100);
  expect(stuck.length, stuck.join('; ')).toBeLessThanOrEqual(1);
}, 120_000);
