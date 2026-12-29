// The corgi lure in real level worlds: a placed group around the corgi (8 m from the courier) behaves like the engine
// fixture in L3, L5 and L7.
import { afterEach, expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { dHypot } from '../../src/core/deterministicMath';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

const clearAt = (w: SimWorld, corgi: EntitySnapshot, x: number, z: number): boolean => {
  const nav = w.systems.infected!.nav;
  return nav.clear(x, z, 0.45) && nav.visible(corgi.transform, { x, z }, 0.3) && w.solids.clear({ x, y: corgi.transform.y, z }, 0.42, undefined, false);
};

/** Best open spot 8 m from the courier with enough clear, visible ground around it for the placed group. */
function openCorgiSpot(w: SimWorld, courier: EntitySnapshot): { x: number; z: number } {
  const nav = w.systems.infected!.nav;
  const probe = { ...courier.transform, y: courier.transform.y - 0.4 };
  const countClear = (at: { x: number; z: number }) => {
    let score = 0;
    for (const dist of [3, 10, 14, 18]) {
      let ring = 0;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2,
          x = at.x + Math.cos(a) * dist,
          z = at.z + Math.sin(a) * dist;
        if (dHypot(x - courier.transform.x, z - courier.transform.z) < 4.5) continue;
        if (nav.clear(x, z, 0.45) && nav.visible(at, { x, z }, 0.3)) ring++;
      }
      score = Math.min(ring, dist === 3 ? 12 : 3) + score;
    }
    return score;
  };
  let best: { x: number; z: number } = { x: probe.x, z: probe.z },
    bestScore = -1;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2,
      x = probe.x + Math.cos(a) * 8,
      z = probe.z + Math.sin(a) * 8;
    if (!nav.clear(x, z, 0.45)) continue;
    const score = countClear({ x, z });
    if (score > bestScore) {
      bestScore = score;
      best = { x, z };
    }
  }
  return best;
}

/** Place `count` ordinary runners at roughly `distance` from the corgi, clear of the courier. */
function place(
  w: SimWorld,
  corgi: EntitySnapshot,
  courier: EntitySnapshot,
  distance: number,
  count: number,
  chase: boolean,
  used: { x: number; z: number }[],
): EntitySnapshot[] {
  const out: EntitySnapshot[] = [];
  for (let k = 0; k < count; k++) {
    let found: { x: number; z: number } | undefined;
    for (let i = 0; i < 72 && !found; i++) {
      const a = ((i + k * 3) / 72) * Math.PI * 2;
      for (const dr of [0, 0.35, -0.35, 0.7, -0.7, 1]) {
        const r = distance + dr,
          x = corgi.transform.x + Math.cos(a) * r,
          z = corgi.transform.z + Math.sin(a) * r;
        if (!clearAt(w, corgi, x, z) || dHypot(x - courier.transform.x, z - courier.transform.z) < 5) continue;
        if (used.some(p => dHypot(p.x - x, p.z - z) < 1.2)) continue;
        found = { x, z };
        break;
      }
    }
    expect(found, `a clear ${distance} m slot around ${corgi.transform.x.toFixed(1)},${corgi.transform.z.toFixed(1)}`).toBeDefined();
    const id = w.systems.infected!.spawn('infected.runner', found!, { state: chase ? 'chase' : 'idle' });
    const e = w.entities.get(id)!;
    // Keep the placed group alive through any level crossfire (e.g. L3's armed squad); downed bodies are protected.
    e.health.current = e.health.max = 10000;
    const brain = e.infected!.human!;
    if (chase) {
      brain.mode = 'chase';
      brain.targetId = 1;
      brain.pauseUntil = 0;
      brain.looking = false;
      brain.seenX = courier.transform.x;
      brain.seenZ = courier.transform.z;
      brain.seenTick = w.tick;
      e.infected!.state = 'chase';
    } else {
      brain.mode = 'wander';
      brain.targetId = 0;
      brain.ignoreId = 1;
      brain.ignoreUntil = w.tick + 1200;
      brain.pauseUntil = w.tick + 1200;
      brain.looking = true;
      // Face away from the corgi so the bystander does not herd-cue off the lured runners behind it.
      const yaw = -Math.atan2(found!.z - corgi.transform.z, found!.x - corgi.transform.x);
      e.transform.yaw = yaw;
      brain.lookYaw = yaw;
      e.infected!.state = 'wander';
    }
    used.push(found!);
    out.push(e);
  }
  return out;
}

test('L3, L5 and L7 real worlds: the corgi lure pulls a placed group, leaves 18 m bodies alone and keeps the courier safe', async () => {
  for (const level of ['L3', 'L5', 'L7'] as const) {
    const w = await loadLevel(level, 1);
    worlds.push(w);
    if (level === 'L5') w.systems.missions!.loadCheckpoint('outside');
    const ai = w.systems.infected!;
    for (const old of [...ai.active]) ai.release(old);
    // The placed-group check measures the lure; disable garrison crossfire and other human targets on the test bodies.
    for (const e of w.entities.iterate()) {
      if (e.civilian?.ally) delete e.civilian.ally;
      if (e.id !== 1 && !e.infected && !e.companion && (e.civilian || e.escort)) e.hidden = true;
    }
    const courier = w.entities.get(1)!,
      corgi = [...w.entities.iterate()].find(e => e.companion)!;
    expect(corgi, `${level} has its corgi`).toBeDefined();
    const spot = openCorgiSpot(w, courier);
    expect(w.solids.relocate(corgi, { ...spot, y: corgi.transform.y }, `${level}.corgi`, 0, false)).toBe(true);
    const used: { x: number; z: number }[] = [];
    const lured = [3, 10, 14].flatMap(d => place(w, corgi, courier, d, 3, true, used));
    const far = place(w, corgi, courier, 18, 3, false, used);
    const hp = courier.health.current;
    let hits = 0;
    w.events.on('combat.hit', e => {
      if (e.type === 'combat.hit' && e.targetId === 1) hits++;
    });
    w.setInput({ corgiLure: true });
    w.update();
    w.clearInput();
    for (let i = 0; i < 240; i++) w.update();
    const near = lured.filter(e => dHypot(e.transform.x - corgi.transform.x, e.transform.z - corgi.transform.z) <= 3).length;
    expect(near / lured.length, `${level}: ${near}/${lured.length} reached the corgi`).toBeGreaterThanOrEqual(0.9);
    expect(far.every(e => !e.noiseTarget && e.infected!.human!.mode !== 'lured'), `${level}: 18 m bodies stay outside`).toBe(true);
    expect(far.every(e => dHypot(e.transform.x - corgi.transform.x, e.transform.z - corgi.transform.z) > 8), `${level}: far bodies did not run in`).toBe(true);
    expect(hits, `${level}: no hits on the courier`).toBe(0);
    expect(courier.health.current).toBe(hp);
    expect(corgi.health.current).toBe(corgi.health.max);
    expect(corgi.companion!.courage).toBe(100);
    expect(corgi.companion!.state).not.toBe('hide');
    if (level === 'L5') {
      // Checkpoint restore discards the live lure zone and clears lured minds; G works again in the restored world.
      w.systems.missions!.restore('outside');
      expect(w.systems.combat!.effects.zones.some(z => z.kind === 'lure'), 'checkpoint restore discards the lure zone').toBe(false);
      expect(
        [...w.entities.iterate()].some(e => e.infected?.human?.mode === 'lured' || e.noiseTarget?.id === corgi.id),
        'checkpoint restore clears lured bodies',
      ).toBe(false);
      const restoredCorgi = [...w.entities.iterate()].find(e => e.companion)!,
        restoredCourier = w.entities.get(1)!;
      for (const e of w.entities.iterate())
        if (e.id !== 1 && !e.infected && !e.companion && (e.civilian || e.escort)) e.hidden = true;
      const again = place(w, restoredCorgi, restoredCourier, 4, 2, true, []);
      w.systems.combat!.runner.loadout.state.corgiReady = 0;
      w.setInput({ corgiLure: true });
      w.update();
      w.clearInput();
      for (let i = 0; i < 60; i++) w.update();
      expect(again.every(e => e.infected!.human!.mode === 'lured'), 'G lures again after checkpoint restore').toBe(true);
    }
  }
}, 180_000);
