/** QA 2026-12-18 (L4 siren ring clear: FAIL P2): infected hopped 1.3-3.7 m about every 0.5 s near the siren (the ring clear teleported them).
 * They must now walk off at their own pace: no infected within 8 m of the siren moves like a teleport while the siren is armed, and the
 * respawn posts stay 10-14 m from the siren control. */
import { afterAll, expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { runL4 } from '../../../tools/qa/acceptance/levels/L4/runner';
import { l4 } from '../../../src/levels/L4/data';
import { dHypot } from '../../../src/core/deterministicMath';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

/** Per-tick move that is no walk, sprint or lunge (the old teleports were 1.3-3.7 m; chase steps stay under 0.65 m). */
const TELEPORT_M = 1.0;
/** Where the ring clear acts and the courier fights at the control. Farther out the convoy clearance (L4ConvoyClearance) also relocates bodies under vehicles (seed 2: a brute 1.2 m at 12.9 m). */
const NEAR_M = 8;
let world: SimWorld | undefined;
afterAll(() => world?.dispose());

test('L4 respawn posts for the siren run are 10-14 m from the siren control', async () => {
  const loaded = await loadMission('L4', 1);
  world = loaded.world;
  const mast = l4.opening.sirenMast;
  for (const [x, z] of l4.opening.runPosts) {
    const d = dHypot(x - mast.x, z - mast.z);
    expect(d).toBeGreaterThanOrEqual(10);
    expect(d).toBeLessThanOrEqual(14);
  }
}, 120_000);

test('no infected near the armed siren moves like a teleport (newbie bot, siren run)', async () => {
  const loaded = await loadMission('L4', 2);
  world = loaded.world;
  const { world: w, mission: m } = loaded,
    ring = m.def.anchors['l4-siren'],
    prev = new Map<number, { x: number; z: number; tick: number }>();
  let prevCourier = { x: 0, z: 0 },
    rang = -1,
    armedTicks = 0,
    held = 0;
  const worst: string[] = [];
  // Heavy benches changed the newbie bot's approach timing; hold briefly on
  // the ring approach so the clear-ring observation still covers >10 s.
  const applyInput = w.applyInput.bind(w);
  w.applyInput = (frame, scheme) => {
    const l4 = m.state.l4!;
    if (m.state.states['siren-armed'] && !l4.sirenAt && held < 720) {
      const p = w.entities.get(1)!.transform;
      if (dHypot(p.x - ring.x, p.z - ring.z) < 6) {
        held++;
        frame = { ...frame, move: { x: 0, z: 0 } };
      }
    }
    applyInput(frame, scheme);
  };
  w.events.on('l4.siren', () => (rang = w.tick));
  // A hit shoves its target (knockback is the physics, not the ring clear): skip a target for the tick of the hit and the next one.
  const shoved = new Map<number, number>();
  w.events.on('combat.hit', e => {
    if (e.type === 'combat.hit') shoved.set(e.targetId, w.tick);
  });
  runL4(w, m, 'newbie', {
    seed: 2,
    maxSeconds: 900,
    god: true,
    stopWhen: () => {
      const p = w.entities.get(1)!.transform,
        courierJumped = dHypot(p.x - prevCourier.x, p.z - prevCourier.z) > 3; // a respawn (shared mercy push-out also moves the pursuers)
      prevCourier = { x: p.x, z: p.z };
      if (m.state.states['siren-armed'] && !m.state.l4!.sirenAt) {
        armedTicks++;
        for (const e of w.systems.infected!.active) {
          const o = prev.get(e.id);
          prev.set(e.id, { x: e.transform.x, z: e.transform.z, tick: w.tick });
          if (!o || o.tick !== w.tick - 1 || courierJumped || w.tick - (shoved.get(e.id) ?? -9) <= 2 || dHypot(e.transform.x - ring.x, e.transform.z - ring.z) > NEAR_M) continue;
          const j = dHypot(e.transform.x - o.x, e.transform.z - o.z);
          if (j > TELEPORT_M) worst.push(`${w.tick} #${e.id} ${e.archetype} ${j.toFixed(2)} m ${e.infected?.state} sp=${JSON.stringify(e.infected?.specialAttack ?? null)?.slice(0, 120)} scr=${!!e.infected?.scripted} d=${dHypot(e.transform.x - ring.x, e.transform.z - ring.z).toFixed(1)}`);
        }
      } else prev.clear();
      return rang >= 0;
    },
  });
  // Sample sufficiency, not a gameplay target: with the natural knockdown (PO 12-19, combat-body) knocked-down infected stay
  // down 4.2 s instead of 1.3 s, and the seed-2 newbie bot rings the siren after 506 armed ticks (was > 600).
  expect(armedTicks).toBeGreaterThan(450);
  expect(worst).toEqual([]);
}, 600_000);
