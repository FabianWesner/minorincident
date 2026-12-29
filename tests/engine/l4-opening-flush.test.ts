import { expect, test, vi } from 'vitest';
import { loadLevel } from '../qa/invariants/world';
import { l4, l4Emergence, l4Route, l4RoutePose, l4ConvoyStations } from '../../src/levels/L4/data';
import { l4Of } from '../../src/levels/L4/access';
import { breachLeg } from '../../src/levels/L4/actorState';
import { arrive } from '../../src/levels/L4/war/convoy';
import { turn } from '../../src/levels/L4/war/population';
import { flushGroups, waves } from '../../src/levels/L4/war/waves';
import { followFrustum } from '../../tools/qa/acceptance/frustum';

// g-threat-main round 2: waves() counts war-0 before its first flush, so the opening branches keyed on `s.wave === 0` never
// ran (the war-0 cohort's first windup came at 20.1 s from a far mouth). The opening flush must use the nearest legal mouth
// per edge, grace its first three courier-bound bodies, and walk them by the ordinary press (no scripted inside leg for bodies
// that emerge outside the wire). Groups keep the authored courier/soldier alternation.
test('L4 war-0 opening flush: nearest mouths, graced courier-bound spearhead', async () => {
  const w = await loadLevel('L4', 1, 'high');
  try {
    const m = w.systems.missions!,
      s = m.state.l4!,
      war = l4Of(m)!;
    const route = l4Route(),
      stations = l4ConvoyStations(route.length);
    for (const [i, id] of s.convoyIds.entries()) Object.assign(w.entities.get(id)!.transform, l4RoutePose(route, stations.end[i]));
    arrive(war);
    const player = w.entities.get(1)!;
    // Where the passive courier stands at the turn (threat audit, seed 1).
    Object.assign(player.transform, { x: -22.85, z: 0.74 });
    w.physics.playerBody!.setTranslation(player.transform, true);
    followFrustum(w);
    turn(war);
    for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
    s.pend.fill(0);
    s.emergedIds.length = 0;
    s.edgeNext.fill(0);
    s.phase = 'war';
    s.wave = 0;
    s.waveAt = w.tick;
    s.perimeterAt = Infinity;
    s.perimeterPending = 0;
    s.alarmPending = 0;
    const pressed = new Map<number, number>();
    const press = w.systems.infected!.press.bind(w.systems.infected!);
    vi.spyOn(w.systems.infected!, 'press').mockImplementation((id, targetId, until, bias) => {
      pressed.set(id, targetId);
      return press(id, targetId, until, bias);
    });
    waves(war);
    expect(s.wave, 'war-0 is counted when announced').toBe(1);
    flushGroups(war);
    const bodies = s.emergedIds.map(id => ({ id, e: w.entities.get(id)!, origin: s.origin[id] }));
    expect(bodies.length).toBeGreaterThan(0);
    // Groups alternate between the courier and the soldiers; both kinds are in the opening.
    expect(bodies.some(b => pressed.get(b.id) === 1)).toBe(true);
    expect(bodies.some(b => pressed.get(b.id) !== 1)).toBe(true);
    // No scripted inside leg for a body outside the wire (it froze the groups at their mouths).
    for (const { e } of bodies) expect(breachLeg(e), `#${e.id} breach leg`).toBeUndefined();
    // Each edge's group comes from its nearest eligible mouth: the west edge uses the west door (21.6 m), not its street mouth (31.1 m).
    const west = bodies.filter(b => l4Emergence[b.origin]?.edge === 0);
    expect(west.length).toBeGreaterThan(0);
    expect(new Set(west.map(b => b.origin))).toEqual(new Set([1]));
    // The first three courier-bound bodies carry the spearhead grace.
    const graced = bodies.filter(b => (b.e.infected!.spearheadUntil ?? 0) > w.tick);
    expect(graced.map(b => b.id)).toEqual(bodies.filter(b => pressed.get(b.id) === 1).slice(0, 3).map(b => b.id));
    expect(s.war0Spear).toBe(3);
    expect(l4.war.spearhead.untilS).toBeGreaterThan(0);
  } finally {
    w.dispose();
  }
});
