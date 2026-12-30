import { afterEach, expect, test } from 'vitest';
import { onBeat } from '../../src/core/agent';
import { characterOf, type Character } from '../../src/sim/character/character';
import { choose, feel, huntScores, responseScores } from '../../src/sim/character/decisions';
import { packIntent, mourn, yieldStrike } from '../../src/sim/ai/infected/packIntent';
import { sight } from '../../src/sim/ai/infected/awareness';
import { residentStep } from '../../src/sim/outbreak/residentIntent';
import { vulnerable } from '../../src/sim/targeting/vulnerable';
import { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { keyed } from '../../src/sim/world/AgentKeys';
import { loadLevel } from '../../tools/sim-runner/load';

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
function zombie(w: SimWorld, x: number, z = 0) {
  const e = w.entities.get(w.systems.infected!.spawn('infected.runner', { x, z }, { state: 'chase' }))!;
  Object.assign(e.infected!.human!, { mode: 'chase', targetId: 1, pauseUntil: 0, lockedAt: w.tick });
  return e;
}
function look(e: EntitySnapshot, accept: (c: Character) => boolean) {
  for (let i = 1; i < 20000; i++) {
    e.agent = { ...keyed(e), look: i };
    if (accept(characterOf(e))) return;
  }
  throw new Error('No matching look');
}
function sample(w: SimWorld, e: EntitySnapshot) {
  while (!onBeat(keyed(e), w.tick, 12)) w.tick++;
  return packIntent(w, e, w.entities.get(1)!, 6);
}
function adult(w: SimWorld, x: number) {
  const e = w.entities.get(w.systems.npcs!.civilians.spawn('cashier', { x, z: 0 }))!;
  const c = e.civilian!;
  c.state = 'alarmed';
  c.panic = { walkSpeed: 1, fleeSpeed: 3, startleTicks: 30, refuge: null, target: null, repickAt: 0, noticed: 0 };
  look(e, t => t.courage > 0.75 && t.company > 0.6);
  return e;
}

test('a caller turns a sociable wanderer, leaving a loner alone', async () => {
  const w = await arena(),
    a = zombie(w, -6),
    b = zombie(w, -7),
    c = zombie(w, -8);
  look(a, t => t.company > 0.85 && t.wits > 0.7 && t.temper < 0.4);
  look(b, t => t.company > 0.6);
  look(c, t => t.company < 0.3);
  for (const o of [b, c]) Object.assign(o.infected!.human!, { mode: 'wander', targetId: 0 });
  expect(sample(w, a)).toBe('call');
  expect(b.infected!.human!.cueSource).toBe(a.id);
  expect(c.infected!.human!.cueUntil).toBe(0);
});

test('loss drives the timid back briefly and sends a hothead straight in', async () => {
  const w = await arena(),
    a = zombie(w, -6),
    b = zombie(w, -7);
  look(a, t => t.courage < 0.2 && t.temper < 0.3);
  look(b, t => t.courage > 0.7 && t.temper > 0.85);
  w.tick = 80;
  for (const o of [a, b]) mourn(o, w.tick);
  expect(sample(w, a)).toBe('fall back');
  expect(sample(w, b)).toBe('rush');
  expect(b.feelings!.anger).toBe(1);
  w.tick += 36;
  expect(sample(w, a)).not.toBe('fall back');
});

test('a slow observer needs another beat to notice, and hesitates under an aimed gun', async () => {
  const w = await arena(),
    e = zombie(w, -6),
    ai = w.systems.infected!,
    brain = e.infected!.human!;
  look(e, t => t.wits < 0.2 && t.courage < 0.25 && t.company > 0.55);
  brain.mode = 'wander';
  e.transform.yaw = 0;
  sight(ai, e, e.infected!, brain, ai.humanPerception!.humans.get(1)!);
  expect(brain.pauseUntil).toBe(w.tick + 24 + brain.reaction!);
  w.systems.combat!.setLoadout(['weapon.handgun'], ['weapon.kick']);
  w.entities.get(1)!.transform.yaw = Math.PI;
  expect(sample(w, e)).toBe('wait');
  expect(e.feelings!.fear).toBeGreaterThan(0.8);
});

test('a pack spaces windups while preserving recovery', async () => {
  const w = await arena(),
    a = zombie(w, -1.3),
    b = zombie(w, 1.3);
  sample(w, b);
  const cooldown = b.infected!.cooldown;
  a.infected!.state = 'attack';
  a.infected!.strike = { move: 'bite', windup: 24, side: 1, count: 1 };
  a.infected!.until = w.tick + 24;
  expect(yieldStrike(w, b)).toBe(true);
  w.tick += 5;
  expect(yieldStrike(w, b)).toBe(false);
  expect(b.infected!.cooldown).toBe(cooldown);
});

test('two adults agree, both strike from opposite sides, then break off on injury', async () => {
  const w = await arena(),
    a = adult(w, 8.75),
    b = adult(w, 11.25),
    z = zombie(w, 10);
  const hp = z.health.current;
  for (; w.tick < 23; w.tick++) for (const o of [a, b]) residentStep(w, o);
  expect([a.mind?.partner, b.mind?.partner]).toEqual([b.id, a.id]);
  expect(a.mind?.strikeTarget).toBe(z.id);
  expect(b.mind?.strikeTarget).toBe(z.id);
  expect(z.health.current).toBeLessThan(hp);
  b.health.current = b.health.max * 0.25;
  expect(residentStep(w, a)).toBe(false);
  expect(residentStep(w, b)).toBe(false);
});

test('a brave neighbour helps a held resident but protected and ordered people stay out', async () => {
  const w = await arena(),
    a = adult(w, 8.8),
    b = adult(w, 11),
    z = zombie(w, 10);
  b.civilian!.state = 'grabbed';
  b.civilian!.attacker = z.id;
  z.infected!.state = 'bite';
  z.infected!.human!.biteTargetId = b.id;
  for (; w.tick <= 12; w.tick++) residentStep(w, a);
  expect(a.mind?.intent).toBe('help');
  for (const name of ['mia', 'trial-woman']) {
    a.civilian!.model = name;
    expect(vulnerable(a)).toBe(true);
    expect(residentStep(w, a)).toBe(false);
  }
  a.civilian!.model = 'adult';
  a.civilian!.adult = false;
  expect(residentStep(w, a)).toBe(false);
  a.civilian!.adult = true;
  a.civilian!.story = { clip: 'sit', start: 0 };
  expect(residentStep(w, a)).toBe(false);
});

test('the same street admits rush, flank, circle, wait, call, flight, hiding and freezing', async () => {
  const w = await arena(),
    e = zombie(w, -6),
    actions = new Set<string>();
  for (let i = 1; i <= 200; i++) {
    e.agent = { ...keyed(e), look: i };
    delete e.feelings;
    const { c, f } = feel(e, 100, 1, 0.2, false);
    for (const pack of [false, true]) actions.add(choose(keyed(e), huntScores(c, f, pack, true, false, false, true)));
    const scared = feel(e, 112, 0, 1.2, false);
    actions.add(choose(keyed(e), responseScores(c, scared.f, true, false, false)));
  }
  expect([...actions].sort()).toEqual(['call', 'circle', 'flank', 'flee', 'freeze', 'hide', 'rush', 'wait']);
});

test('same seed and live resume preserve the decisions and movement of a chasing pair', async () => {
  const start = async () => {
    const w = await loadLevel('L1', 7);
    worlds.push(w);
    const p = w.entities.get(1)!.transform;
    return { w, ids: [zombie(w, p.x + 5, p.z).id, zombie(w, p.x + 6, p.z + 1).id] };
  };
  const trace = (w: SimWorld, ids: number[]) =>
    Array.from({ length: 36 }, () => {
      w.update();
      return structuredClone(
        ids.map(id => {
          const e = w.entities.get(id)!;
          return [e.transform, e.mind, e.feelings];
        }),
      );
    });
  const a = await start(),
    b = await start();
  expect(trace(a.w, a.ids)).toEqual(trace(b.w, b.ids));
  expect(a.w.entities.get(a.ids[0])?.mind).toBeDefined();
  const saved = JSON.parse(JSON.stringify(a.w.systems.missions!.saveResume()));
  const fresh = await loadLevel('L1', 7);
  worlds.push(fresh);
  fresh.systems.missions!.loadResume(saved);
  expect(trace(fresh, a.ids)).toEqual(trace(a.w, a.ids));
});

test('company seekers follow a safe refuge choice, loners choose the nearer door', async () => {
  const { Outbreak, testInternals } = await import('../../src/sim/outbreak/Outbreak');
  const w = await arena();
  const outbreak = new Outbreak(w, {
    refuges: [
      { id: 'east', x: 10, z: 0 },
      { id: 'west', x: -8, z: 0 },
    ],
  });
  try {
    const a = adult(w, 0),
      b = adult(w, 1),
      c = adult(w, -1);
    look(c, t => t.company < 0.25);
    for (const o of [a, b, c]) {
      o.civilian!.state = 'flee';
      o.civilian!.threat = { x: 0, z: -8 };
    }
    b.civilian!.panic!.refuge = 'east';
    for (; w.tick <= 12; w.tick++) for (const o of [a, c]) residentStep(w, o);
    expect(a.mind?.partner).toBe(b.id);
    expect(c.mind?.partner).toBeUndefined();
    for (const o of [a, c]) testInternals(outbreak).flee(o);
    expect(a.civilian!.panic!.refuge).toBe('east');
    expect(c.civilian!.panic!.refuge).toBe('west');
  } finally {
    outbreak.dispose();
  }
});

test('outnumbered adults decline a joint attack', async () => {
  const w = await arena(),
    a = adult(w, 8.75),
    b = adult(w, 11.25);
  zombie(w, 10);
  zombie(w, 10, 2);
  for (; w.tick < 24; w.tick++) for (const o of [a, b]) expect(residentStep(w, o)).toBe(false);
  expect(a.mind?.intent).not.toBe('attack together');
  expect(b.mind?.intent).not.toBe('attack together');
});

test('fire makes a cautious runner pause once and then close again', async () => {
  const w = await arena(),
    a = zombie(w, -6);
  look(a, t => t.courage < 0.24 && t.temper < 0.4 && t.company > 0.6);
  const fire = w.entities.create({
    kind: 'prop',
    archetype: 'fire',
    faction: 'environment',
    transform: { ...a.transform, x: -5 },
    health: { current: 1, max: 1 },
    hazard: { kind: 'fire', radius: 1, fuseAt: 0, exploded: false, activeUntil: 150, leaked: false },
  });
  w.spatial.set(fire.id, -5, 0);
  expect(sample(w, a)).toBe('wait');
  w.tick += 36;
  expect(sample(w, a)).not.toBe('wait');
});

test('a scripted flight and a seated bystander cannot be recruited', async () => {
  const w = await arena(),
    a = adult(w, 9),
    b = adult(w, 11);
  zombie(w, 10);
  b.civilian!.panic!.noticed = -1;
  for (; w.tick <= 12; w.tick++) {
    residentStep(w, a);
    expect(residentStep(w, b)).toBe(false);
  }
  expect(b.mind).toBeUndefined();
  expect(a.mind?.intent).not.toBe('attack together');
  b.civilian!.panic!.noticed = w.tick;
  b.civilian!.schedule = [{ activity: 'sit', anchor: 'chair', seat: b.transform, target: b.transform, ticks: 200 }];
  for (; w.tick <= 36; w.tick++) expect(residentStep(w, b)).toBe(false);
  expect(b.mind).toBeUndefined();
});

test('a careful hunter only takes the rear when another holds the front', async () => {
  const w = await arena(),
    a = zombie(w, 6),
    b = zombie(w, 5);
  w.entities.get(1)!.transform.yaw = 0;
  look(a, t => t.temper < 0.12 && t.wits > 0.75 && t.company < 0.55);
  expect(sample(w, a)).toBe('circle');
  b.transform.x = -5;
  w.spatial.set(b.id, -5, 0);
  w.tick += 36;
  expect(sample(w, a)).not.toBe('circle');
});

test('the least confident freeze, quick thinkers flee early, and a solitary neighbour hides', async () => {
  const w = await arena(),
    a = adult(w, 10),
    b = adult(w, 11),
    c = adult(w, 12);
  for (const e of [a, b, c]) e.civilian!.until = 18;
  look(a, t => t.wits < 0.15 && t.courage < 0.2 && t.company > 0.6);
  look(b, t => t.wits > 0.85 && t.courage < 0.4 && t.company > 0.7);
  look(c, t => t.wits > 0.6 && t.courage < 0.18 && t.company < 0.25);
  zombie(w, 16.5);
  for (; w.tick <= 12; w.tick++) for (const e of [a, b, c]) residentStep(w, e);
  expect(a.mind?.intent).toBe('freeze');
  expect(a.civilian!.until).toBeGreaterThan(18);
  expect(b.mind?.intent).toBe('flee');
  expect(b.civilian!.until).toBeLessThan(18);
  expect(c.mind?.intent).toBe('hide');
});

test('a direct invitation is answered after one beat while a new escape plan still has priority', async () => {
  const w = await arena(),
    a = adult(w, 8.75),
    b = adult(w, 11.25),
    z = zombie(w, 10);
  while (!onBeat(keyed(b), w.tick, 12)) w.tick++;
  a.mind = { intent: 'attack together', target: z.id, partner: b.id, since: w.tick };
  b.mind = { intent: 'flee', target: z.id, since: w.tick };
  feel(a, w.tick, 1, 0.5, false);
  expect(residentStep(w, b)).toBe(false);
  expect(b.mind.intent).toBe('flee');
  w.tick += 12;
  expect(residentStep(w, b)).toBe(true);
  expect(b.mind.intent).toBe('attack together');
  expect(b.mind.strikeTarget).toBe(z.id);
});
