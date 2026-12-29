/** g-l8-zebra-gate (pre-deploy QA batch226, P2 'Zebras frozen in the paddock gate'): after the L8 'zebra' checkpoint was
 * restored, zebras #48/#49 stood ~40 s at (45.3, 30.1) and (45.2, 28.6), just outside the shut west gate, without moving
 * or attacking. The armed fight's stray return skipped a body in the gate's doorway and restarted its 2 s count on every
 * stall stampede into the gate. Isolated: L8 staged at the zebra arena (uat-stage), the fight armed, one zebra shut outside
 * at the QA position, then the mission's own retry record restored into a fresh world (Mission.saveResume / loadResume). */
import { expect, test } from 'vitest';
import { l8Of } from '../../../src/levels/L8/access';
import { l8Route, inRect } from '../../../src/levels/L8/data/bosses';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { loadL8, stageArena, step } from '../../../tools/qa/acceptance/levels/L8/uat-stage';

const zebraArena = (w: SimWorld) => l8Of(w.systems.missions!)!.state.arenas.find(a => a.id === 'zebra')!;

test('a zebra shut outside the armed paddock gate after a checkpoint restore rejoins the fight', async () => {
  const staged = await loadL8(1);
  stageArena(staged, 'zebra');
  const p = staged.entities.get(1)!;
  // Into the paddock, 8 m past the west gate: the fight starts and the gate shuts behind her.
  staged.solids.relocate(p, { x: 54, z: 32, y: p.transform.y }, 'test.zebra-gate', 3, false);
  step(staged, 600, w => !!zebraArena(w).armed);
  const armed = zebraArena(staged);
  expect(armed.armed, 'the fight is armed (committed; the entry gate stays open, PO 12-16)').toBe(true);
  // The QA position: in the open-gate doorway on the outside, x 45.3 (the gate line is x = 46).
  const shutOut = staged.entities.get(armed.ids[0])!;
  staged.solids.relocate(shutOut, { x: 45.3, z: 30.1, y: shutOut.transform.y }, 'test.zebra-gate', 0.5, false);
  expect(shutOut.transform.x, 'placed outside the gate line').toBeLessThan(46);
  const resume = structuredClone(staged.systems.missions!.saveResume());
  staged.dispose();

  const w = await loadL8(1);
  w.systems.missions!.loadResume(resume);
  w.systems.combat!.damage.god = true;
  const arena = zebraArena(w),
    zone = l8Route.find(r => r.id === 'zebra')!.zone,
    zebra = w.entities.get(shutOut.id)!,
    courier = w.entities.get(1)!.transform;
  expect(arena.armed, 'the restored fight is armed').toBe(true);
  expect(zebra.transform.x, 'restored outside the gate').toBeLessThan(46);
  const restoredAt = w.tick;
  let backInAt = -1,
    closest = Infinity;
  const hits: number[] = [];
  w.events.on('combat.hit', e => {
    if (e.type === 'combat.hit' && e.targetId === 1 && e.sourceId === zebra.id) hits.push(w.tick);
  });
  step(w, 20 * 60, () => {
    if (backInAt < 0 && inRect(zebra.transform, zone)) backInAt = w.tick;
    if (backInAt >= 0) closest = Math.min(closest, Math.hypot(zebra.transform.x - courier.x, zebra.transform.z - courier.z));
  });
  w.dispose();
  // Returned through the gate after the 2 s stray grace plus the end of a move in progress (a stall stampede: 1 s windup,
  // its run and 2 s recovery), not held outside for the rest of the fight (QA: ~40 s).
  expect(backInAt, 'the zebra is back inside the paddock').toBeGreaterThanOrEqual(0);
  expect(backInAt - restoredAt, 'back inside within 6 s of the restore').toBeLessThan(6 * 60);
  // Back in the fight: it comes for her (close in for a kick or trample her).
  expect(hits.length > 0 || closest < 3, `closest approach ${closest.toFixed(1)} m, hits ${hits.length}`).toBe(true);
}, 180_000);
