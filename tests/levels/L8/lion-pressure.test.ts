/** g-l8-lions (PO 2026-12-15, L8 lion arena: "Lions aren ot really attackoing me."; screenshot: the lioness down, the male at
 * ~25 % a few metres away, not engaging). Isolated: L8 staged at the lion habitat (uat-stage), god mode, the courier stands
 * inside and does not fire. Both lions keep coming at her, and a lone wounded male keeps attacking. */
import { expect, test } from 'vitest';
import { l8Of } from '../../../src/levels/L8/access';
import { arenaBoss } from '../../../src/levels/L8/actorState';
import { loadL8, stageArena } from '../../../tools/qa/acceptance/levels/L8/uat-stage';
import { entryPoint } from '../../../tools/qa/acceptance/levels/L8/uat-fight';
import { emptyInput } from '../../../src/core/InputFrame';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

/** Run `seconds` after the engagement; per lion: telegraphed moves, and seconds it stood 2.8-10 m from her (near, but out of
 * its swipe reach) doing nothing (no move, no pin, under 0.5 m moved per 0.5 s). */
function watch(w: SimWorld, seconds: number, setup?: (ids: number[]) => void) {
  const arena = l8Of(w.systems.missions!)!.state.arenas.find(a => a.id === 'lion')!,
    p = w.entities.get(1)!;
  const tells = new Map<number, number>(),
    idle = new Map<number, number>(),
    last = new Map<number, { x: number; z: number }>();
  w.events.on('telegraph', e => {
    if (e.type === 'telegraph' && arena.ids.includes(e.sourceId ?? -1)) tells.set(e.sourceId!, (tells.get(e.sourceId!) ?? 0) + 1);
  });
  for (let i = 0; i < 20 * 60 && arena.phase === 0; i++) {
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
  }
  expect(arena.phase, 'the fight starts with her inside').toBe(1);
  // A lion still turning at the engagement joins the fight once turned.
  for (let i = 0; i < 10 * 60 && arena.ids.some(id => !w.entities.get(id)!.infected); i++) {
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
  }
  setup?.(arena.ids);
  tells.clear();
  for (let i = 0; i < seconds * 60; i++) {
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
    if (w.tick % 30) continue;
    for (const id of arena.ids) {
      const e = w.entities.get(id)!;
      if (!e.infected || e.health.current <= 0) continue;
      const prev = last.get(id);
      last.set(id, { x: e.transform.x, z: e.transform.z });
      const d = Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z);
      if (!prev || d > 10 || d < 2.8 || e.infected.specialAttack || e.infected.grabUntil > w.tick) continue;
      if (Math.hypot(e.transform.x - prev.x, e.transform.z - prev.z) < 0.5) idle.set(id, (idle.get(id) ?? 0) + 0.5);
    }
  }
  return { arena, tells, idle };
}

test('both lions keep attacking a courier who stands in their habitat', async () => {
  const w = await loadL8(1);
  try {
    stageArena(w, 'lion');
    const p = w.entities.get(1)!;
    w.solids.relocate(p, { ...entryPoint('lion', 9), y: p.transform.y }, 'test.lion-pressure', 3, false);
    const { arena, tells, idle } = watch(w, 40);
    for (const id of arena.ids) {
      const who = w.entities.get(id)!.archetype;
      // Was: the lioness only on the male's roar cycle (every 14 s).
      expect(tells.get(id) ?? 0, `${who}: telegraphed attacks in 40 s`).toBeGreaterThanOrEqual(4);
      expect(idle.get(id) ?? 0, `${who}: seconds standing idle within 10 m of her`).toBeLessThanOrEqual(4);
      expect(arenaBoss(w.entities.get(id))?.engaged).toBe(true);
    }
  } finally {
    w.dispose();
  }
}, 180_000);

test('PO screenshot: the lioness down, the male at 25 % keeps attacking', async () => {
  const w = await loadL8(1);
  try {
    stageArena(w, 'lion');
    const p = w.entities.get(1)!;
    w.solids.relocate(p, { ...entryPoint('lion', 9), y: p.transform.y }, 'test.lion-pressure', 3, false);
    let male = 0;
    const { tells, idle } = watch(w, 30, ids => {
      const lions = ids.map(id => w.entities.get(id)!);
      male = lions.find(e => e.archetype === 'infected.lion')!.id;
      lions.find(e => e.archetype === 'infected.lioness')!.health.current = 0;
      const e = w.entities.get(male)!;
      e.health.current = Math.round(e.health.max * 0.25);
    });
    expect(tells.get(male) ?? 0, 'male: telegraphed attacks in 30 s').toBeGreaterThanOrEqual(5);
    expect(idle.get(male) ?? 0, 'male: seconds standing idle within 10 m of her').toBeLessThanOrEqual(3);
  } finally {
    w.dispose();
  }
}, 180_000);
