/** P2-B (pre-deploy QA 2026-12-15, verbatim): "L10 final console stand: the real-input playtest dies 14–15 times in a row at
 * 'Install the cure'. Each respawn lands 3–9 m from the console, back in the same pack." Cause (g-l10-console): a death restores
 * the install snapshot without the assault's bodies, so the current wave was owed in full and charged her 3-5 s after the
 * respawn, inside the 15 s mercy window. The finale now honours the respawn's regroup window: no assault admission and no charge
 * progress until it ends; afterwards the stand resumes at full pressure. */
import { expect, test } from 'vitest';
import { migrateCureResume } from '../../../src/levels/L10/cureSave';
import { decodeSave } from '../../../src/sim/progression/Save';
import { loadLevel } from '../../../tools/sim-runner/load';
import { emptyInput } from '../../../src/core/InputFrame';
import { readFixture } from '../../../tools/qa/fixture-io';
import { cureAssaultSlots, cureEncounters, cureEncounterSlots, curePaceEncounters } from '../../../src/levels/L10/encounters';
import { RETIRED_SLOT } from '../../../src/levels/L10/encounters/tuning';
import { l10EncountersOf, l10PursuitOf } from '../../../src/levels/L10/services';
import { respawnHold } from '../../../src/sim/missions/Respawn';
import { cureFinaleText } from '../../../src/levels/L10/LevelTenFinale';
import { followFrustum } from '../../../tools/qa/acceptance/frustum';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

const assaultIds = (world: SimWorld): Set<number> =>
  new Set(
    Object.entries(l10EncountersOf(world)!.state.spawned)
      .filter(([key, id]) => key.startsWith('dispersal-assault:') && (world.entities.get(id)?.health.current ?? 0) > 0)
      .map(([, id]) => id),
  );

test('L10 console stand: a respawn gets its regroup window (no assault admission, charge paused), then the assault resumes', async () => {
  const f = readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz');
  const decoded = decodeSave(JSON.stringify(f.campaign));
  if (decoded.status !== 'ok') throw new Error('decode');
  const world = await loadLevel('L10', 1, decoded.save),
    mission = world.systems.missions!;
  if (decoded.save.levelResume) mission.loadResume(decoded.save.levelResume);
  expect(mission.state.states['cure-installed']).toBe(true);
  expect(mission.state.checkpoint).toBe('cure-disperse-ready');
  const c = mission.def.anchors['cure-console'],
    player = world.entities.get(1)!;
  // Both halves of this pre-shortening save used the console at x 4002.
  expect(c.x).toBe(1502);
  expect(world.entities.get(mission.state.actors['arena-gate-switch'])?.transform).toMatchObject({ x: c.x + 10, z: c.z + 26 });
  expect(player.transform.x - c.x).toBeCloseTo(2.593, 2);
  expect(decoded.save.levelResume!.checkpoint.entities[0].transform.x).toBeCloseTo(player.transform.x);
  const tick = (n: number, interact = false) => {
    for (let i = 0; i < n; i++) {
      const frame = emptyInput();
      frame.interact = interact && i % 2 === 0;
      // The browser's follow camera (spawn frustum) every tick, as the headless game and the QA runners set it.
      followFrustum(world, 1);
      world.applyInput(frame, 'keyboard');
      world.update();
    }
  };
  // Stand at the console, activate the charge and let the assault arrive.
  Object.assign(player.transform, { x: c.x + 1.2, z: c.z });
  world.physics.playerBody!.setTranslation({ x: c.x + 1.2, y: player.transform.y, z: c.z }, true);
  for (let i = 0; i < 120 && !mission.state.states['charge-active']; i += 2) tick(2, true);
  expect(mission.state.states['charge-active']).toBe(true);
  world.debug.god = true;
  // Since they come from hidden ground they reach her later and together: all three may lie dead in the very last tick.
  let arrived = 0;
  for (let i = 0; i < 600; i++) {
    tick(1);
    arrived = Math.max(arrived, assaultIds(world).size);
  }
  expect(arrived).toBe(3);
  world.debug.god = false;

  const encounters = l10EncountersOf(world)!;
  const die = () => {
    world.systems.player!.damage(1e6, world.tick, true);
    for (let i = 0; i < 1200 && player.survivor!.diedAt !== null; i++) tick(1);
    expect(player.survivor!.diedAt).toBeNull();
    const hold = respawnHold(world)!;
    expect(hold).not.toBeNull();
    return hold;
  };
  /** Ticks through the regroup window (until `stopAt`, default its end): no new assault member, no charge, no assault clock. */
  const quietWindow = (hold: { until: number }, stopAt = hold.until - 1) => {
    const charge = mission.state.counters['charge-ticks'],
      clock = encounters.state.assaultTicks,
      wave = encounters.state.assaultWave,
      before = assaultIds(world);
    while (world.tick < stopAt) {
      tick(1);
      for (const id of assaultIds(world)) expect(before.has(id)).toBe(true);
      expect(mission.state.counters['charge-ticks']).toBe(charge);
      expect(encounters.state.assaultTicks).toBe(clock);
      expect(encounters.state.assaultWave).toBe(wave);
    }
    return { charge, before };
  };

  // Death and the respawn at the console checkpoint; a second death 5 s into the window opens a fresh window.
  const first = die();
  quietWindow(first, world.tick + 300);
  const second = die();
  expect(second.until).toBeGreaterThan(first.until);
  const { charge, before } = quietWindow(second);
  expect(player.health.current).toBe(player.health.max);
  expect(cureFinaleText(mission)).toMatch(/^Get ready · Charge paused · \d+\/60 s$/);
  // After it the stand is live again: the charge counts and the assault admits.
  world.debug.god = true;
  tick(600);
  expect(mission.state.counters['charge-ticks']).toBeGreaterThan(charge);
  expect([...assaultIds(world)].some(id => !before.has(id))).toBe(true);

  // Mega phase: the charge is full; a death there holds the service breach for the window too.
  mission.state.counters['charge-ticks'] = 3600;
  for (let i = 0; i < 120 && mission.state.steps.mega.status !== 'active'; i++) tick(1);
  expect(mission.state.steps.mega.status).toBe('active');
  world.debug.god = false;
  const mega = die();
  quietWindow(mega);
  expect(encounters.state.finaleEntry).toBeDefined();
  // The breach admits again once the window has ended.
  world.debug.god = true;
  const afterMega = assaultIds(world);
  const priorSlots = new Set(Object.keys(encounters.state.spawned));
  tick(600);
  expect([...assaultIds(world)].some(id => !afterMega.has(id))).toBe(true);
  // Only service reinforcements can join the duel. A frozen clock must
  // neither refill the last charge wave nor pack the stairs on respawn.
  const arrivals = Object.keys(encounters.state.spawned).filter(key => key.startsWith('dispersal-assault:') && !priorSlots.has(key));
  expect(arrivals.length).toBeGreaterThan(0);
  expect(arrivals.length).toBeLessThanOrEqual(2);
  expect(arrivals.every(key => key.startsWith('dispersal-assault:service:'))).toBe(true);
  world.dispose();
}, 120_000);

test('finishing a trailing hospital pack cannot take away the installed console checkpoint', async () => {
  const f = readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz');
  const decoded = decodeSave(JSON.stringify(f.campaign));
  if (decoded.status !== 'ok') throw new Error('decode');
  const world = await loadLevel('L10', 1, decoded.save);
  try {
    const mission = world.systems.missions!;
    mission.loadResume(decoded.save.levelResume!);
    expect(mission.state.checkpoint).toBe('cure-disperse-ready');
    const hospital = curePaceEncounters.find(group => group.setPiece === 'field-hospital')!;
    const slots = l10EncountersOf(world)!.state.spawned;
    mission.state.states['l10-hospital-checkpoint'] = false;
    for (const slot of cureEncounterSlots(hospital)) slots[`${slot.key}:0`] = RETIRED_SLOT;
    for (let i = 0; i < 10; i++) {
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
    }
    expect(mission.state.states['l10-hospital-checkpoint']).toBe(false);
    expect(mission.state.checkpoint).toBe('cure-disperse-ready');
  } finally {
    world.dispose();
  }
}, 30_000);

test('the opening surround and early-kill defence keep their roster, the Mega gets an escort from three directions', () => {
  const group = cureEncounters.find(g => g.assault)!;
  const opening = cureEncounterSlots(group);
  expect(cureAssaultSlots(group, 0, false)).toEqual(opening);
  expect(cureAssaultSlots(group, 4, true)).toEqual(opening);
  const escort = cureAssaultSlots(group, 4, false);
  expect(escort).toHaveLength(4);
  expect(escort.filter(slot => slot.archetype === 'infected.dog')).toHaveLength(1);
  const [x, z] = group.at;
  for (const [dx, dz] of [[-20, 0], [0, -20], [0, 20]]) {
    expect(escort.some(slot => Math.hypot(slot.x - x - dx, slot.z - z - dz) < 0.1)).toBe(true);
  }
});

test('December 20 console saves rebase both halves once, keeping the charge, equipment and bodies', () => {
  const decoded = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz').campaign));
  if (decoded.status !== 'ok') throw new Error('decode');
  const current = decoded.save.levelResume!;
  const previous = structuredClone(current);
  for (const half of [previous.current, previous.checkpoint]) {
    delete half.state.states['short-approach'];
    half.state.counters['charge-ticks'] = 768;
    for (const e of half.entities) e.transform.x += 300;
    const player = half.entities[0];
    player.survivor!.checkpoint.x += 300;
    const body = { ...player, id: 98765, corpse: true, transform: { ...player.transform, x: 1805 } };
    half.entities.push(body);
    const sleeping = { ...body, id: 98766, transform: { ...body.transform, x: 1458, z: 95 } };
    half.seams!.chunks = { inactive: [['cure-9-2', JSON.stringify([{ tick: 20, entity: sleeping }])]] };
  }
  const moved = migrateCureResume(previous) as typeof current;
  for (const name of ['current', 'checkpoint'] as const) {
    const half = moved[name];
    expect(half.entities[0]).toEqual(current[name].entities[0]);
    expect(half.arsenal).toEqual(current[name].arsenal);
    expect(half.state.counters['charge-ticks']).toBe(768);
    expect(half.entities.find(e => e.id === 98765)?.transform.x).toBe(1505);
    const { inactive } = half.seams!.chunks as { inactive: [string, string][] };
    expect(inactive[0][0]).toBe('cure-6-2');
    expect(JSON.parse(inactive[0][1])).toMatchObject([{ tick: 20, entity: { id: 98766, corpse: true, transform: { x: 1158 } } }]);
  }
  expect(migrateCureResume(moved)).toEqual(moved);
});

test('the console arcs only on earned charge, reaches the apron and leaves the outer hold lane clear', async () => {
  const decoded = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz').campaign));
  if (decoded.status !== 'ok') throw new Error('decode');
  const world = await loadLevel('L10', 1, decoded.save);
  try {
    const mission = world.systems.missions!;
    mission.loadResume(decoded.save.levelResume!);
    const c = mission.def.anchors['cure-console'];
    const place = (offset: number) => {
      const t = world.entities.get(1)!.transform;
      Object.assign(t, { x: c.x + offset, z: c.z });
      world.physics.playerBody!.setTranslation(t, true);
      world.spatial.set(1, t.x, t.z);
    };
    const advance = () => {
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
    };
    const hits: number[] = [];
    world.events.on('combat.hit', e => {
      if (e.type === 'combat.hit' && e.actionId === 'environment.console-discharge') hits.push(e.targetId);
    });
    place(-42);
    mission.state.states['charge-active'] = true;
    mission.state.counters['charge-ticks'] = 299;
    advance();
    expect(mission.state.counters['charge-ticks']).toBe(299);
    expect(hits).toEqual([]);
    place(2);
    const ai = world.systems.infected!;
    const near = ai.spawn('infected.runner', { x: c.x - 4, z: c.z + 1 });
    const far = ai.spawn('infected.runner', { x: c.x - 9, z: c.z + 1 });
    advance();
    expect(mission.state.counters['charge-ticks']).toBe(300);
    expect(hits).toContain(near);
    expect(hits).not.toContain(far);
    const count = hits.length;
    advance();
    expect(hits).toHaveLength(count);
    expect(world.entities.get(near)?.health.current).toBe(0);
    expect(world.entities.get(far)?.health.current).toBeGreaterThan(0);
  } finally {
    world.dispose();
  }
}, 30_000);

test('a Mega phase change beside the fuel tanks captures the fight but retries at the console', async () => {
  const decoded = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz').campaign));
  if (decoded.status !== 'ok') throw new Error('decode');
  const world = await loadLevel('L10', 1, decoded.save);
  try {
    const mission = world.systems.missions!;
    mission.loadResume(decoded.save.levelResume!);
    const c = mission.def.anchors['cure-console'];
    const p = world.entities.get(1)!;
    Object.assign(p.transform, { x: c.x - 16, z: c.z + 12 });
    world.physics.playerBody!.setTranslation(p.transform, true);
    world.spatial.set(1, p.transform.x, p.transform.z);
    const mega = l10PursuitOf(world)!.entity()!;
    mega.infected!.megaPhase = 1;
    mega.health.current = mega.health.max / 2;
    const advance = () => {
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
    };
    advance();
    expect(mega.infected!.megaPhase).toBe(2);
    expect(p.survivor!.checkpoint).toMatchObject({ x: c.x + 1, z: c.z });
    expect(Math.hypot(p.transform.x - c.x, p.transform.z - c.z)).toBeGreaterThan(15);
    world.systems.player!.damage(1e6, world.tick, true);
    for (let i = 0; i < 900 && p.survivor!.diedAt !== null; i++) advance();
    const restored = world.entities.get(1)!;
    expect(restored.survivor!.diedAt).toBeNull();
    expect(Math.hypot(restored.transform.x - c.x, restored.transform.z - c.z)).toBeLessThan(2);
    expect(l10PursuitOf(world)!.entity()!.infected!.megaPhase).toBe(2);
  } finally {
    world.dispose();
  }
}, 30_000);

test('a kill on the way back to the console survives a death before release', async () => {
  const decoded = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz').campaign));
  if (decoded.status !== 'ok') throw new Error('decode');
  const world = await loadLevel('L10', 1, decoded.save);
  try {
    const mission = world.systems.missions!;
    mission.loadResume(decoded.save.levelResume!);
    const pursuit = l10PursuitOf(world)!;
    mission.state.states['charge-active'] = true;
    mission.state.counters['charge-ticks'] = 3600;
    const advance = () => {
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
    };
    advance();
    pursuit.entity()!.health.current = 0;
    pursuit.state.mode = 'dead';
    advance();
    expect(mission.state.states['mega-dead']).toBe(true);
    world.systems.player!.damage(1e6, world.tick, true);
    for (let i = 0; i < 900 && world.entities.get(1)!.survivor!.diedAt !== null; i++) advance();
    advance();
    expect(world.entities.get(1)!.survivor!.diedAt).toBeNull();
    expect(l10PursuitOf(world)!.alive()).toBe(false);
    expect(mission.state.steps.release.status).toBe('active');
    expect(mission.state.states['cure-released']).toBe(false);
    // Returning diagonally from the tanks can put her against the back
    // corner of the console at 2.2 m. E must work here, but not off-site.
    const c = mission.def.anchors['cure-console'];
    expect(c.radius).toBeLessThanOrEqual(2.5);
    const t = world.entities.get(1)!.transform;
    Object.assign(t, { x: c.x - 1.03, z: c.z - 1.95 });
    world.physics.playerBody!.setTranslation(t, true);
    world.spatial.set(1, t.x, t.z);
    world.applyInput({ ...emptyInput(), interact: true }, 'keyboard');
    world.update();
    expect(mission.state.states['cure-released']).toBe(true);
  } finally {
    world.dispose();
  }
}, 30_000);

test('the console trap requires both actors on the apron and fires once per phase', async () => {
  const decoded = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz').campaign));
  if (decoded.status !== 'ok') throw new Error('decode');
  const world = await loadLevel('L10', 1, decoded.save);
  try {
    const mission = world.systems.missions!;
    mission.loadResume(decoded.save.levelResume!);
    const c = mission.def.anchors['cure-console'];
    const mega = l10PursuitOf(world)!.entity()!;
    const p = world.entities.get(1)!;
    mission.state.states['charge-active'] = false;
    const advance = (playerX: number, bossX: number) => {
      Object.assign(p.transform, { x: c.x + playerX, z: c.z });
      world.physics.playerBody!.setTranslation(p.transform, true);
      world.spatial.set(1, p.transform.x, p.transform.z);
      Object.assign(mega.transform, { x: c.x + bossX, z: c.z + 1, y: 0.7 });
      world.spatial.set(mega.id, mega.transform.x, mega.transform.z);
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
    };
    const hp = mega.health.current;
    advance(12, 4);
    advance(1, 12);
    expect(mega.health.current).toBe(hp);
    advance(8, 4);
    expect(mission.state.counters['charge-ticks']).toBe(0);
    expect(mega.health.current).toBe(hp - 800);
    advance(1, 4);
    expect(mega.health.current).toBe(hp - 800);
    mega.health.current = hp * 0.65;
    advance(1, 4);
    expect(mega.health.current).toBe(hp * 0.65 - 800);
  } finally {
    world.dispose();
  }
}, 30_000);
