// PO: "I tried this and it had zero effect on anything. No zombie reacted to it." The corgi lure must pull every
// ordinary infected within 15 m to the corgi for 5 s, keep them off the courier unless she hits them or stands within
// 1.2 m, resume their normal targeting afterwards, and leave protected states alone.
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { registerScenarios } from '../../src/sim/district/loader';
import { dHypot } from '../../src/core/deterministicMath';
import { corgiLureAvailable } from '../../src/sim/npc/corgiLure';
import type { EntitySnapshot, GameEvent } from '../../src/sim/world/types';
import { groundBurn, Status } from '../../src/sim/status/Status';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
registerScenarios({
  'corgi-lure-lab': {
    name: 'corgi-lure-lab',
    ground: { width: 100, depth: 100 },
    player: { x: 0, y: 0.705, z: 0 },
    survivor: true,
    combat: true,
    infected: true,
    navigationClearance: 0.35,
  },
});

async function setup() {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('corgi-lure-lab', 1);
  const ai = w.systems.infected!;
  ai.configureHumanBrain();
  for (const enemy of [...ai.active]) ai.release(enemy);
  const courier = w.entities.get(1)!;
  // The courier stands 8 m from the corgi; the corgi is 8 m west so the test group lies further west.
  const corgi = w.entities.get(w.systems.npcs!.companion.spawn())!;
  expect(w.solids.relocate(corgi, { x: -8, y: 0.3, z: 0 }, 'test.corgi', 0, false)).toBe(true);
  return { w, ai, courier, corgi };
}

function spawnRunner(w: SimWorld, corgi: EntitySnapshot, distance: number, angle = 0, chase = true) {
  const x = corgi.transform.x + Math.cos(angle) * distance,
    z = corgi.transform.z + Math.sin(angle) * distance;
  const id = w.systems.infected!.spawn('infected.runner', { x, z }, { state: chase ? 'chase' : 'idle' });
  const e = w.entities.get(id)!;
  const brain = e.infected!.human!;
  if (chase) {
    brain.mode = 'chase';
    brain.targetId = 1;
    brain.pauseUntil = 0;
    brain.looking = false;
    brain.seenX = w.entities.get(1)!.transform.x;
    brain.seenZ = w.entities.get(1)!.transform.z;
    brain.seenTick = w.tick;
    e.infected!.heardTargetId = 0;
  } else {
    // A still bystander at 18 m stays there; only the lure may move it.
    brain.mode = 'wander';
    brain.targetId = 0;
    brain.pauseUntil = w.tick + 1000;
    brain.looking = true;
    e.infected!.state = 'wander';
  }
  return e;
}
const pressLure = (w: SimWorld) => {
  w.setInput({ corgiLure: true });
  w.update();
  w.clearInput();
};
const advance = (w: SimWorld, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.update();
};
const elbow = (i: number) => Math.PI + ((i % 5) - 2) * 0.38;

test('ordinary infected at 3, 10 and 14 m run to the corgi, stay off the 8 m courier, and resume targeting after 5 s', async () => {
  const { w, ai, courier, corgi } = await setup();
  w.systems.combat!.setLoadout(['weapon.fire-axe'], ['ability.corgi-lure']);
  const lured = [3, 10, 14].flatMap((distance, k) => [0, 1, 2].map(i => spawnRunner(w, corgi, distance, elbow(k * 3 + i))));
  const far = [0, 1, 2].map(i => spawnRunner(w, corgi, 18, elbow(20 + i), false));
  const hitCourier: GameEvent[] = [];
  w.events.on('combat.hit', e => {
    if (e.type === 'combat.hit' && e.targetId === 1) hitCourier.push(e);
  });
  const attacksOnCourier: GameEvent[] = [];
  w.events.on('infected.attack', e => {
    if (e.type === 'infected.attack' && e.targetId === 1) attacksOnCourier.push(e);
  });
  const hp = courier.health.current;
  const lureHp = corgi.health.current;
  const lureCourage = corgi.companion!.courage;
  const start = lured.map(e => dHypot(e.transform.x - corgi.transform.x, e.transform.z - corgi.transform.z));
  pressLure(w);
  expect(ai.active.some(e => e.noiseTarget?.id === corgi.id), 'the zone marks infected at the corgi').toBe(true);
  advance(w, 1);
  const intent = lured.map(e => e.infected!.human!.lureMode);
  expect(intent.every(mode => mode !== undefined), 'the lure remembers each body\'s pre-lure intent').toBe(true);
  expect(intent, 'some bodies were still chasing the courier before the lure').toContain('chase');
  advance(w, 29);
  expect(lured.every(e => e.infected!.human!.mode === 'lured'), 'every body within 15 m turns to the lure within 0.5 s').toBe(true);
  for (let i = 0; i < lured.length; i++)
    if (start[i] > 4)
      expect(dHypot(lured[i].transform.x - corgi.transform.x, lured[i].transform.z - corgi.transform.z), `body ${i} runs toward the corgi`).toBeLessThan(start[i] - 0.5);
  advance(w, 210);
  const near = lured.filter(e => dHypot(e.transform.x - corgi.transform.x, e.transform.z - corgi.transform.z) <= 3).length;
  expect(near / lured.length, `${near}/${lured.length} reached the corgi`).toBeGreaterThanOrEqual(0.9);
  expect(lured.every(e => e.noiseTarget?.id === corgi.id), 'all in-range bodies stayed lured').toBe(true);
  expect(far.every(e => !e.noiseTarget), '18 m bodies are outside the lure').toBe(true);
  expect(far.every(e => dHypot(e.transform.x - corgi.transform.x, e.transform.z - corgi.transform.z) > 8), '18 m bodies did not run in').toBe(true);
  expect(hitCourier, 'the courier 8 m away is never hit during the lure').toHaveLength(0);
  expect(attacksOnCourier, 'no lured body attacks the courier').toHaveLength(0);
  expect(courier.health.current).toBe(hp);
  expect(corgi.health.current).toBe(lureHp);
  expect(corgi.companion!.courage).toBe(lureCourage);
  expect(corgi.companion!.state).not.toBe('hide');
  // After 5 s the lure releases and each body resumes its pre-lure intent and target.
  for (let i = 0; i < 100 && lured.some(e => e.infected!.human!.mode === 'lured'); i++) w.update();
  expect(lured.every(e => !e.noiseTarget && e.infected!.human!.mode !== 'lured'), 'lure expires after 5 s').toBe(true);
  expect(
    lured.every((e, i) => e.infected!.human!.mode === intent[i] && (intent[i] !== 'chase' || e.infected!.human!.targetId === 1)),
    'normal targeting resumes',
  ).toBe(true);
});

test('protected bodies are not yanked out of their state', async () => {
  const { w, ai, corgi } = await setup();
  w.systems.combat!.setLoadout(['weapon.fire-axe'], ['ability.corgi-lure']);
  const burning = spawnRunner(w, corgi, 5, Math.PI, true);
  const pinned = spawnRunner(w, corgi, 6, Math.PI + 0.4, true);
  const downed = spawnRunner(w, corgi, 7, Math.PI - 0.4, true);
  const stunned = spawnRunner(w, corgi, 6.5, Math.PI - 0.2, true);
  const scripted = spawnRunner(w, corgi, 14, Math.PI + 0.2, true);
  scripted.infected!.scripted = { x: scripted.transform.x, z: scripted.transform.z };
  for (const e of [burning, pinned, downed, stunned, scripted]) {
    const brain = e.infected!.human!;
    brain.mode = 'wander';
    brain.targetId = 0;
    brain.ignoreId = 1;
    brain.ignoreUntil = w.tick + 1000;
    brain.pauseUntil = w.tick + 1000;
    brain.looking = true;
    e.infected!.state = 'wander';
  }
  w.systems.combat!.status.apply(burning, { kind: 'burning', duration: 30, maxStacks: 1, dps: 0, slow: 0 }, 1, 'test');
  w.systems.combat!.status.apply(pinned, { kind: 'pinned', duration: 30, maxStacks: 1, dps: 0, slow: 1 }, 1, 'test');
  w.systems.combat!.status.apply(stunned, { kind: 'stunned', duration: 30, maxStacks: 1, dps: 0, slow: 0 }, 1, 'test');
  w.systems.combat!.damage.apply({
    attackId: 1,
    actionId: 'weapon.bat',
    sourceId: 1,
    targetId: downed.id,
    origin: { x: 0, z: 0 },
    direction: { x: 1, z: 0 },
    base: 999,
    multiplier: 1,
    type: 'melee',
    knockback: 0,
    stagger: 0,
  });
  expect(downed.health.current).toBe(0);
  expect(downed.infected!.recoverAt).toBeGreaterThan(w.tick);
  // Hide the courier so the scripted walker is not interrupted by its authored notice rules before the lure check.
  w.entities.get(1)!.hidden = true;
  const guarded = [burning, pinned, downed, stunned, scripted];
  const positions = guarded.map(e => ({ x: e.transform.x, z: e.transform.z }));
  const states = guarded.map(e => ({ mode: e.infected!.human!.mode, state: e.infected!.state }));
  pressLure(w);
  advance(w, 90);
  expect(burning.noiseTarget, 'burning body is not recruited').toBeUndefined();
  expect(pinned.noiseTarget, 'pinned body is not recruited').toBeUndefined();
  expect(downed.noiseTarget, 'downed body is not recruited').toBeUndefined();
  expect(stunned.noiseTarget, 'stunned body is not recruited').toBeUndefined();
  expect(scripted.noiseTarget, 'scripted body is not recruited').toBeUndefined();
  for (let i = 0; i < guarded.length; i++) {
    expect(guarded[i].infected!.human!.mode, `protected body ${i} keeps its mode`).not.toBe('lured');
    expect(guarded[i].infected!.human!.mode).toBe(states[i].mode);
  }
  expect(downed.health.current).toBe(0);
  expect(downed.infected!.recoverAt).toBeGreaterThan(w.tick - 90);
  for (const i of [0, 1, 3]) {
    expect(dHypot(guarded[i].transform.x - positions[i].x, guarded[i].transform.z - positions[i].z), `protected body ${i} stays put`).toBeLessThan(0.05);
  }
  expect(Status.speed(pinned)).toBe(0);
  expect(ai.active.includes(burning)).toBe(true);
});

test('damaging fire breaks an active lure and sends the runner away from the party', async () => {
  const { w, corgi } = await setup();
  const combat = w.requireCombat();
  combat.setLoadout(['weapon.fire-axe'], ['ability.corgi-lure']);
  const e = spawnRunner(w, corgi, 5, Math.PI);
  pressLure(w);
  advance(w, 10);
  expect(e.infected!.human!.mode).toBe('lured');
  const start = e.transform.x;
  combat.status.apply(e, groundBurn, 1, 'weapon.molotov');
  expect(e.noiseTarget).toBeUndefined();
  expect(e.infected!.human!.lureMode).toBeUndefined();
  for (let i = 0; i < 50; i++) {
    w.update();
    expect(e.infected!.human!.mode).not.toBe('lured');
    expect(e.combat!.attacking).toBe(false);
  }
  expect(e.transform.x).toBeLessThan(start - 0.5);
});

test('a courier hit or the courier at arm\'s reach releases a lured body to chase her; allies stay ignored', async () => {
  const { w, courier, corgi } = await setup();
  w.systems.combat!.setLoadout(['weapon.fire-axe'], ['ability.corgi-lure']);
  const hit = spawnRunner(w, corgi, 4, 0.2, true);
  const near = spawnRunner(w, corgi, 5, -0.5, true);
  const ally = spawnRunner(w, corgi, 5, 0.9, true);
  pressLure(w);
  advance(w, 20);
  expect([hit, near, ally].every(e => e.infected!.human!.mode === 'lured')).toBe(true);
  // Courier shot: damage from the courier breaks the lure on the hit body only.
  w.systems.combat!.damage.apply({
    attackId: 9001,
    actionId: 'weapon.bat',
    sourceId: 1,
    targetId: hit.id,
    origin: { x: courier.transform.x, z: courier.transform.z },
    direction: { x: 1, z: 0 },
    base: 1,
    multiplier: 1,
    type: 'melee',
    knockback: 0,
    stagger: 0,
  });
  // Courier stands inside 1.2 m of the second body: it leaves the lure to attack her.
  w.solids.relocate(courier, { x: near.transform.x + 0.7, y: courier.transform.y, z: near.transform.z }, 'test.courier', 0, false);
  w.physics.playerBody!.setTranslation({ x: courier.transform.x, y: courier.transform.y, z: courier.transform.z }, true);
  advance(w, 5);
  expect(hit.infected!.human!.mode, 'hit body chases the courier').toBe('chase');
  expect(hit.infected!.human!.targetId).toBe(1);
  expect(near.infected!.human!.targetId, 'body at arm\'s reach turns on the courier').toBe(1);
  expect(near.infected!.human!.mode, 'body at arm\'s reach is no longer lured').not.toBe('lured');
  expect(ally.infected!.human!.mode, 'the other lured body stays on the corgi').toBe('lured');
});

test('no corgi, hidden corgi or riding corgi: G does nothing and costs no cooldown; the button helper agrees', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('corgi-lure-lab', 1);
  const ai = w.systems.infected!;
  ai.configureHumanBrain();
  for (const enemy of [...ai.active]) ai.release(enemy);
  w.systems.combat!.setLoadout(['weapon.fire-axe'], ['ability.corgi-lure']);
  const loadout = w.systems.combat!.runner.loadout;
  expect(corgiLureAvailable(w)).toBe(false);
  pressLure(w);
  expect(w.systems.combat!.effects.zones).toHaveLength(0);
  expect(loadout.state.corgiReady).toBeUndefined();
  const corgi = w.entities.get(w.systems.npcs!.companion.spawn())!;
  expect(corgiLureAvailable(w)).toBe(true);
  corgi.hidden = true;
  expect(corgiLureAvailable(w)).toBe(false);
  pressLure(w);
  expect(w.systems.combat!.effects.zones).toHaveLength(0);
  expect(loadout.state.corgiReady).toBeUndefined();
  corgi.hidden = false;
  corgi.companion!.riding = true;
  expect(corgiLureAvailable(w)).toBe(false);
  pressLure(w);
  expect(w.systems.combat!.effects.zones).toHaveLength(0);
  expect(loadout.state.corgiReady).toBeUndefined();
  corgi.companion!.riding = false;
  expect(corgiLureAvailable(w)).toBe(true);
  pressLure(w);
  const zones = w.systems.combat!.effects.zones.filter(z => z.kind === 'lure');
  expect(zones).toHaveLength(1);
  expect(dHypot((zones[0] as unknown as { x: number }).x - corgi.transform.x, (zones[0] as unknown as { z: number }).z - corgi.transform.z)).toBeLessThan(0.01);
  expect(loadout.state.corgiReady).toBeGreaterThan(w.tick);
});
