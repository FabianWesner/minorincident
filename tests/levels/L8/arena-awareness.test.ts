/** g-l8-uat (PO UAT 2026-12-12, items 7 and 6): arena animals notice the courier like ordinary infected, and every zebra
 * stampede runs at her. Isolated: L8 staged at one arena (tools/qa/acceptance/levels/L8/uat-stage.ts), god mode. */
import { expect, test } from 'vitest';
import { l8Of } from '../../../src/levels/L8/access';
import { loadL8, stageArena } from '../../../tools/qa/acceptance/levels/L8/uat-stage';
import { entryPoint, holdOnNearest } from '../../../tools/qa/acceptance/levels/L8/uat-fight';

test('UAT 7: lions shot from outside their habitat start the fight and come out at her', async () => {
  const w = await loadL8(1);
  stageArena(w, 'lion');
  const arena = l8Of(w.systems.missions!)!.state.arenas.find(a => a.id === 'lion')!,
    p = w.entities.get(1)!;
  w.solids.relocate(p, { ...entryPoint('lion', -6), y: p.transform.y }, 'test.uat-aware', 3, false);
  let hitsOnHer = 0;
  w.events.on('combat.hit', e => {
    if (e.type === 'combat.hit' && e.targetId === 1 && arena.ids.includes(e.sourceId)) hitsOnHer++;
  });
  let engagedAt = -1;
  for (let i = 0; i < 30 * 60 && hitsOnHer === 0; i++) {
    w.applyInput(holdOnNearest(w, arena.ids, 'weapon.army-mg'), 'keyboard');
    w.update();
    if (engagedAt < 0 && arena.phase > 0) engagedAt = i;
  }
  expect(engagedAt, 'the fight starts while she is outside').toBeGreaterThanOrEqual(0);
  expect(engagedAt, 'within 10 s of her first shots').toBeLessThan(10 * 60);
  expect(hitsOnHer, 'a lion reaches and hits her outside its habitat within 30 s').toBeGreaterThan(0);
  expect(arena.armed, 'the entry gate does not shut on a courier outside').toBeFalsy();
}, 120_000);

test('UAT 6: every zebra stampede aims at her, at the PO positions inside the paddock', async () => {
  const w = await loadL8(1);
  stageArena(w, 'zebra');
  const arena = l8Of(w.systems.missions!)!.state.arenas.find(a => a.id === 'zebra')!,
    p = w.entities.get(1)!;
  w.solids.relocate(p, { x: 58.34, z: 29.1, y: p.transform.y }, 'test.uat-zebra', 5, false);
  const seen = new Set<number>(),
    errorsDeg: number[] = [];
  for (let i = 0; i < 40 * 60; i++) {
    w.update();
    for (const id of arena.ids) {
      const e = w.entities.get(id)!,
        a = e.infected?.specialAttack;
      if (a?.move !== 'zebra.stampede' || seen.has(a.attackId)) continue;
      seen.add(a.attackId);
      const dx = p.transform.x - e.transform.x,
        dz = p.transform.z - e.transform.z,
        d = Math.hypot(dx, dz) || 1;
      errorsDeg.push((Math.acos(Math.max(-1, Math.min(1, (a.area.dx * dx + a.area.dz * dz) / d))) * 180) / Math.PI);
    }
  }
  expect(errorsDeg.length, 'the herd stampedes').toBeGreaterThanOrEqual(4);
  // She stands still, so the predicted aim point is her position.
  expect(Math.max(...errorsDeg), `aim errors ${errorsDeg.map(v => v.toFixed(0)).join(',')}`).toBeLessThan(10);
}, 120_000);
