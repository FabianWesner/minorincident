import { afterEach, expect, test } from 'vitest';
import { keyed } from '../../src/sim/world/AgentKeys';
import { characterOf, type Character } from '../../src/sim/character/character';
import { prowl } from '../../src/sim/ai/infected/pursuit';
import { spells } from '../../src/sim/ai/infected/packIntent';
import { neighbourly } from '../../src/sim/outbreak/neighbours';
import { residentStep } from '../../src/sim/outbreak/residentIntent';
import { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
async function arena() {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 7);
  w.systems.infected!.configureHumanBrain();
  return w;
}
function look(e: EntitySnapshot, accept: (c: Character) => boolean) {
  for (let i = 1; i < 20000; i++) {
    e.agent = { ...keyed(e), look: i };
    if (accept(characterOf(e))) return;
  }
  throw new Error('No matching look');
}
function zombie(w: SimWorld, x: number, z = 0) {
  const e = w.entities.get(w.systems.infected!.spawn('infected.runner', { x, z }, { state: 'chase' }))!;
  Object.assign(e.infected!.human!, { mode: 'chase', targetId: 1, pauseUntil: 0, lockedAt: w.tick });
  return e;
}
const bold = (t: Character) => t.courage > 0.6 && t.courage < 0.66 && t.company > 0.6;
function adult(w: SimWorld, x: number, z: number, accept = bold) {
  const e = w.entities.get(w.systems.npcs!.civilians.spawn('cashier', { x, z }))!;
  e.civilian!.state = 'alarmed';
  e.civilian!.panic = { walkSpeed: 1, fleeSpeed: 3.6, startleTicks: 30, refuge: null, target: null, repickAt: 0, noticed: 0 };
  look(e, accept);
  return e;
}
/** Residents only: the infected stands where it is. */
function play(w: SimWorld, people: EntitySnapshot[], ticks: number, each: () => void) {
  for (let i = 0; i < ticks; i++, w.tick++) {
    for (const e of people) residentStep(w, e);
    each();
  }
}

test('two see one another first, go in from two sides, strike and step back: over two seconds in all', async () => {
  const w = await arena(),
    a = adult(w, 9, -3),
    b = adult(w, 9, 3),
    z = zombie(w, 4),
    hp = z.health.current,
    barks: number[] = [],
    stages = new Set<string>();
  w.events.on('civilian.bark', e => barks.push((e as { id: number }).id));
  let together = 0,
    faced = false,
    apart = 0;
  play(w, [a, b], 300, () => {
    if (a.mind?.intent === 'attack together' && b.mind?.intent === 'attack together') together++;
    if (a.mind?.stage) stages.add(a.mind.stage);
    if (a.mind?.stage === 'look' && a.transform.yaw * Math.sign(b.transform.z - a.transform.z) < 0) faced = true;
    if (a.mind?.strikeAt) apart = Math.max(apart, Math.hypot(a.transform.x - b.transform.x, a.transform.z - b.transform.z));
  });
  expect(together).toBeGreaterThan(110);
  expect([...stages]).toEqual(['look', 'go', 'back']);
  expect(faced).toBe(true);
  expect(apart).toBeGreaterThan(1);
  expect(barks.length).toBeGreaterThan(0);
  expect(z.health.current).toBeLessThan(hp);
  expect(z.health.current).toBeGreaterThan(0);
  expect([a.mind?.intent, b.mind?.intent]).toEqual(['flee', 'flee']);
  expect(neighbourly.restTicks).toBeGreaterThanOrEqual(300);
});

test('a frozen neighbour is fetched and both run together; a child fetches nobody', async () => {
  const w = await arena(),
    a = adult(w, 14, 0, t => t.wits < 0.15 && t.courage < 0.2),
    b = adult(w, 14, 4, t => t.company > 0.7 && t.courage > 0.4 && t.courage < 0.47);
  zombie(w, 5);
  let fetched = 0;
  play(w, [a], 13, () => {});
  expect(a.mind?.intent).toBe('freeze');
  play(w, [a, b], 120, () => {
    if (b.mind?.intent === 'fetch') fetched++;
  });
  expect(fetched).toBeGreaterThan(40);
  expect([a.mind?.intent, a.mind?.partner, b.mind?.intent, b.mind?.partner]).toEqual(['flee', b.id, 'flee', a.id]);
  b.civilian!.adult = false;
  delete b.mind;
  expect(residentStep(w, b)).toBe(false);
  expect(b.mind).toBeUndefined();
});

test('one that circles keeps its distance and its face on her, then rushes', async () => {
  const w = await arena(),
    her = w.entities.get(1)!,
    a = zombie(w, -5),
    b = zombie(w, 6.5);
  her.transform.yaw = 0;
  w.systems.combat!.damage.god = true;
  look(a, t => t.temper < 0.12 && t.wits > 0.75 && t.company < 0.55);
  b.transform.yaw = Math.PI;
  let circled = 0,
    off = 0,
    turned = 0,
    after = '';
  const start = Math.atan2(a.transform.z - her.transform.z, a.transform.x - her.transform.x);
  for (let i = 0; i < 400 && !after; i++) {
    // The other one stands before her.
    Object.assign(b.transform, { x: 6.5, z: 0, yaw: Math.PI });
    w.update();
    const dx = her.transform.x - a.transform.x,
      dz = her.transform.z - a.transform.z;
    if (a.mind?.intent === 'circle') {
      circled++;
      off = Math.max(off, Math.abs(Math.sin(a.transform.yaw + Math.atan2(dz, dx))));
      expect(Math.hypot(dx, dz)).toBeGreaterThan(prowl.fromM);
      turned = Math.abs(Math.sin(Math.atan2(-dz, -dx) - start));
    } else if (circled) after = a.mind!.intent;
  }
  expect(circled).toBeGreaterThanOrEqual(prowl.ticks);
  expect(off).toBeLessThan(0.1);
  expect(turned).toBeGreaterThan(0.3);
  expect(after).toBe('rush');
});

test('a call is long enough to be seen and turns the one who hears it', async () => {
  const w = await arena(),
    a = zombie(w, -6),
    b = zombie(w, -11);
  look(a, t => t.company > 0.85 && t.wits > 0.7 && t.temper < 0.4);
  look(b, t => t.company > 0.6);
  Object.assign(b.infected!.human!, { mode: 'wander', targetId: 0 });
  b.transform.yaw = Math.PI;
  const from = { ...a.transform };
  let called = 0;
  for (let i = 0; i < 160; i++) {
    w.update();
    if (a.mind?.intent === 'call') called++;
  }
  expect(spells.call / 60).toBeGreaterThanOrEqual(1.2);
  expect(called).toBeGreaterThanOrEqual(72);
  expect(from).toBeDefined();
  expect(b.infected!.human!.mode).toBe('chase');
});

test('the brave leave their hiding place for a neighbour who is held; people under orders never do', async () => {
  for (const ordered of [false, true]) {
    const w = await arena(),
      a = adult(w, 9, 0),
      victim = adult(w, 5, 0.9),
      z = zombie(w, 5);
    Object.assign(z.infected!, { state: 'bite' });
    z.infected!.human!.biteTargetId = victim.id;
    Object.assign(victim.civilian!, { state: 'grabbed', attacker: z.id });
    a.civilian!.state = 'calm';
    a.civilian!.panic!.haven = { route: [], leg: 0, x: 9, z: 0, cower: { x: 5, z: 0 } };
    if (ordered) a.civilian!.ordered = true;
    play(w, [a], 60, () => {});
    expect(a.mind?.intent === 'help').toBe(!ordered);
    expect(!!a.civilian!.panic!.haven).toBe(ordered);
  }
});

test('a call is open: whoever answers first goes along', async () => {
  const w = await arena(),
    a = adult(w, 9, -2),
    deaf = adult(w, 9, 0),
    b = adult(w, 9, 2),
    z = zombie(w, 4);
  a.mind = { intent: 'attack together', target: z.id, partner: deaf.id, since: 0 };
  a.feelings = { fear: 0, anger: 0, resolve: 0.5, at: 0 };
  let joined = false;
  play(w, [a, b], 60, () => {
    if (a.mind?.partner === b.id && b.mind?.partner === a.id && a.mind.stage === 'go') joined = true;
  });
  expect(joined).toBe(true);
});
