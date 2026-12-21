/**
 * PO 12-16 (L6): "These doors ... should close automatically as soon as all survivors and the user have passed through
 * them ... there should be a solid wall and it should stay closed at least for like 5 seconds, and then zombies can break
 * through it and follow up." Native sequence at gate 90: waits for a survivor still behind, closes itself once everyone
 * and the courier are through, holds full HP for five seconds under attack, then breaks and the pursuer follows.
 */
import { expect, test } from 'vitest';
import { loadLevel as loadMissionLevel } from '../qa/invariants/world';
import { l6 } from '../../src/levels/L6/data';
import { gateBulkheads } from '../../src/levels/L6/stationShell';

test('L6 bulkhead closes the tunnel wall to wall beside the 2.2 m gate opening', () => {
  const boxes = gateBulkheads();
  expect(boxes).toHaveLength(l6.gates.length * 2);
  for (const x of l6.gates) {
    const [south, north] = boxes.filter(b => b.id.includes(`-${x}-`));
    // Tunnel walls at z 11.2 / 18.8; the gate entity spans z 13.9..16.1.
    expect(south.aabb.min[2]).toBeLessThanOrEqual(11.2);
    expect(south.aabb.max[2]).toBeCloseTo(13.9, 5);
    expect(north.aabb.min[2]).toBeCloseTo(16.1, 5);
    expect(north.aabb.max[2]).toBeGreaterThanOrEqual(18.8);
    for (const b of [south, north]) expect(b.aabb.max[1] - b.aabb.min[1]).toBeGreaterThan(2.3);
  }
});

test('L6 service gate: waits for the group, closes itself, holds 5 s, then the horde breaks through', async () => {
  const w = await loadMissionLevel('L6', 1);
  try {
    const m = w.systems.missions!;
    m.completeObjective('shelter');
    m.completeObjective('stop');
    for (let i = 0; i < 30; i++) w.update();
    const s = m.state.l6!,
      gate = s.gates.find(g => g.x === 90)!;
    expect(w.systems.infected!.infectedNav.clear(90, 12.5, 0.35), 'the bulkhead beside the gate is solid').toBe(false);
    expect(w.systems.infected!.infectedNav.clear(90, 17.5, 0.35), 'the bulkhead beside the gate is solid').toBe(false);
    const ai = w.systems.infected!;
    for (const e of [...ai.active]) ai.release(e);
    w.systems.combat!.damage.god = true;
    const place = (id: number, x: number, z = 15) => {
      const e = w.entities.get(id)!;
      expect(w.solids.relocate(e, { x, y: 1.3, z }, 'test.l6-gate-sequence', 1.5)).toBeTruthy();
    };
    const live = s.survivors.filter(r => r.status === 'shelter' || r.status === 'following');
    live.forEach((r, i) => place(r.id, 99 + (i % 8) * 1.1, 13.5 + Math.floor(i / 8) * 1.2));
    // One survivor still behind the gate and within reach holds it open.
    const late = live[0];
    place(late.id, 84);
    s.leaderX = 105;
    s.leaderZ = 15;
    const player = w.entities.get(1)!;
    Object.assign(player.transform, { x: 93, y: 1.3, z: 17.3 });
    w.physics.playerBody?.setTranslation({ ...player.transform }, true);
    w.spatial.set(1, 93, 17.3);
    let waited = false;
    for (let i = 0; i < 120; i++) {
      w.update();
      // Keep the late survivor behind the line (the follow AI would walk it through).
      if (w.entities.get(late.id)!.transform.x > 88) place(late.id, 84);
      waited ||= m.state.subtitle?.text === 'Waiting for the group…';
    }
    expect(gate.closedAt, 'a survivor behind and within reach keeps the gate open').toBe(0);
    expect(waited, 'the HUD explains the wait').toBe(true);
    place(late.id, 100, 16.5);
    let closedAfter = -1;
    for (let i = 0; i < 180 && !gate.closedAt; i++) {
      w.update();
      if (gate.closedAt) closedAfter = i;
    }
    expect(gate.closedAt, 'everyone through: the gate shuts itself').toBeGreaterThan(0);
    expect(closedAfter).toBeLessThanOrEqual(90);
    const shut = w.entities.get(gate.id)!;
    expect(shut.barricade!.intact).toBe(true);
    // Infected pile onto the gate from the tunnel side.
    const outbreak = w.systems.npcs!.civilians.outbreak!;
    const ids = [0, 1, 2, 3].map(i =>
      outbreak.spawnPedestrian({ x: 87.5 - i * 0.6, z: 14.4 + (i % 2) * 1.2 }, { model: 'npc.civilian-man-a.aftermath' }),
    );
    for (const id of ids) {
      outbreak.turnNow(w.entities.get(id)!);
      ai.press(id, 1, w.tick + 7200, 24);
      ai.rush(id, player.transform, w.tick + 7200, true);
    }
    s.infectedIds.push(...ids);
    let hitDuringHold = false;
    for (let i = 0; w.tick - gate.closedAt < l6.gate.holdS * 60; i++) {
      w.update();
      hitDuringHold ||= shut.barricade!.hitTick > gate.closedAt;
      expect(shut.barricade!.intact, 'the gate holds for its five seconds').toBe(true);
      expect(shut.health.current).toBe(shut.health.max);
    }
    let brokeAt = 0,
      followed = false;
    for (let i = 0; i < 60 * 90 && !followed; i++) {
      w.update();
      if (!brokeAt && gate.brokenAt) brokeAt = w.tick;
      followed =
        !!brokeAt &&
        ids.some(id => {
          const e = w.entities.get(id);
          return !!e && e.health.current > 0 && e.transform.x > gate.x + 1;
        });
    }
    console.log(
      `[l6-gate] closed after ${closedAfter} ticks, hit during hold ${hitDuringHold}, broke ${(brokeAt - gate.closedAt) / 60} s after closing, followed ${followed}`,
    );
    expect(gate.brokenAt, 'the horde breaks the gate after the hold').toBeGreaterThan(gate.closedAt + l6.gate.holdS * 60 - 1);
    expect(followed, 'infected follow through the breach').toBe(true);
  } finally {
    w.dispose();
  }
}, 180_000);

test('Northgate advances from the approach into the stair lane, including on an off-centre retry', async () => {
  const w = await loadMissionLevel('L6', 1);
  try {
    const m = w.systems.missions!;
    m.completeObjective('shelter');
    m.completeObjective('stop');
    m.completeObjective('retreat');
    const move = (x: number, z: number) => {
      w.solids.relocate(w.entities.get(1)!, { x, y: 1.32, z }, 'test.northgate-marker', 0, false);
      w.update();
      return m.anchor(m.state.marker!).x;
    };
    expect(move(241, 14)).toBe(244);
    expect(move(244.1, 15)).toBe(250);
    expect(move(245, 14)).toBe(250);
    expect(move(250, 15)).toBe(273);
  } finally {
    w.dispose();
  }
});
