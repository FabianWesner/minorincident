import { expect, test, vi } from 'vitest';
import { loadLevel } from './world';
import { l2 } from '../../../src/levels/L2/data';
import { followFrustum } from '../../../tools/sim-runner/l3Bots';
import { l2Of } from '../../../src/levels/L2/access';

for (const tier of ['high', 'low'] as const)
  test(`5 L2 escape ${tier}: every street batch and bridge cluster admits its quota and reaches its authored home; the checkpoint ring registers the crossing`, async () => {
    const w = await loadLevel('L2', 1, tier);
    try {
      const s = w.missions!.state.l2!,
        c = l2Of(w.missions!)! as unknown as { spawnEscape(): void; emergePending(all?: boolean): void };
      w.combat!.damage.god = true;
      w.update();
      s.pending.length = 0;
      c.spawnEscape();
      // Move between valid town approaches so every queued entrance gets a turn outside the exclusion radius.
      // Never place the courier outside the authored walkable map merely to force admission.
      const player = w.entities.get(1)!,
        nav = w.infected!.nav;
      const viewpoints = [
        [70, 40],
        [70, -40],
        [-70, 40],
        [-70, -40],
      ].map(([x, z]) => {
        const cell = nav.nearestCell(x, z);
        if (cell < 0) throw new Error(`No walkable escape-wave viewpoint near ${x},${z}`);
        return { x: nav.x(cell), z: nav.z(cell) };
      });
      const entries = s.pending as { id: number; home: { x: number; z: number } }[],
        admitted = new Set<number>(),
        reached = new Set<number>();
      const scale = tier === 'low' ? l2.escape.lowScale : 1;
      // spawnEscape owns route preparation; this measures one authored escape.
      // The approved low-tier redesign keeps each authored street formation at four members.
      const groupCount = l2.escape.groups.reduce((n, [, , count]) => n + (tier === 'low' ? Math.max(4, count) : count), 0);
      const expected = l2.cluster.count + l2.escape.scattered.reduce((n, [, , count]) => n + Math.ceil(count * scale), 0) + groupCount;
      expect(entries.length, 'authoring must enumerate every escape batch').toBe(expected);
      // Keep phase calm to isolate this quota from the later market-collapse alarm.
      s.phase = 'calm';
      for (let i = 0; i < 90 * 60 && reached.size < expected; i++) {
        if (i % 1200 === 0) {
          const at = viewpoints[Math.floor(i / 1200) % viewpoints.length];
          Object.assign(player.transform, at, { y: w.districts!.groundHeight(at.x, at.z) + 0.7 });
          w.spatial.set(1, at.x, at.z);
          w.physics.playerBody!.setTranslation(player.transform, true);
          w.physics.playerBody!.setNextKinematicTranslation(player.transform);
        }
        followFrustum(w);
        c.emergePending(true);
        for (const q of entries) {
          const e = w.entities.get(q.id);
          if (e) e.health.current = e.health.max = 1_000_000;
        }
        w.update();
        for (const q of entries) {
          const e = w.entities.get(q.id);
          if (!e || e.hidden || e.pendingAdmission || e.infected?.hidden) continue;
          admitted.add(q.id);
          if (!e.emerging && Math.hypot(e.transform.x - q.home.x, e.transform.z - q.home.z) <= 10) {
            reached.add(q.id);
            w.infected!.release(e);
          }
        }
      }
      console.log(`[qa:invariants] L2/${tier}/escape authored=${expected} admitted=${admitted.size} reached=${reached.size}`);
      expect({ admitted: admitted.size, reached: reached.size }, 'waves invariant: every authored escape arrival').toEqual({
        admitted: expected,
        reached: expected,
      });
    } finally {
      vi.restoreAllMocks();
      w.dispose();
    }
    // L2 checkpoint (D3, 2026-11-29): standing on the marked ring registers the crossing at once, even before the radio call.
    {
      const w = await loadLevel('L2', 1, tier);
      try {
        const s = w.missions!.state.l2!;
        w.combat!.damage.god = true;
        w.update();
        s.phase = 'collapse';
        s.doorsOpenAt = w.tick;
        s.crewExitAt ||= w.tick;
        s.atDoorsAt ||= w.tick;
        s.radioAt = 0;
        const player = w.entities.get(1)!,
          at = { x: 78.2, z: 30.9 };
        Object.assign(player.transform, at, { y: w.districts!.groundHeight(at.x, at.z) + 0.7 });
        w.spatial.set(1, at.x, at.z);
        w.physics.playerBody!.setTranslation(player.transform, true);
        w.physics.playerBody!.setNextKinematicTranslation(player.transform);
        for (let i = 0; i < 90 && !s.crossedAt; i++) w.update();
        expect({ tier, radio: s.radioAt > 0, crossed: s.crossedAt > 0 }).toEqual({ tier, radio: true, crossed: true });
      } finally {
        vi.restoreAllMocks();
        w.dispose();
      }
    }
  }, 360_000);
