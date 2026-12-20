import { afterEach, expect, test } from 'vitest';
import { rebaseTicks } from '../../src/core/ticks';
import { humanInfected } from '../../src/data/infected';
import { infectedStrikes } from '../../src/data/motionTimings';
import { InfectedMoves } from '../../src/render/characters/InfectedMoves';
import { closeFootwork, witnessFall } from '../../src/sim/ai/infected/pack';
import { chooseStrike } from '../../src/sim/ai/infected/strike';
import { windup } from '../../src/sim/ai/infected/melee';
import { cut } from '../../src/sim/body/bodyState';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { groundBurn } from '../../src/sim/status/Status';
import { infectedTicks } from '../../src/sim/world/entityTicks';

let w: SimWorld;
afterEach(() => w.dispose());
async function arena() {
  w = new SimWorld();
  await w.init();
  w.loadScenario('horde-arena', 1);
  const ai = w.requireInfected();
  ai.configureHumanBrain();
  const spawn = (x: number, z = 0, id = 'infected.runner') => {
    const e = w.entities.get(ai.spawn(id, { x, z }, { state: 'chase' }))!;
    const b = e.infected!;
    if (b.human) Object.assign(b.human, { mode: 'chase', targetId: 1, looking: false, pauseUntil: 0 });
    b.state = 'chase';
    return e;
  };
  return { ai, player: w.entities.get(1)!, spawn };
}

test('the 12 ordinary roles have a deterministic repertoire independent of other draws and of entity ids', async () => {
  const { player, spawn } = await arena();
  for (const def of humanInfected.filter(t => !t.alpha)) {
    const e = spawn(1.1, 0, def.id),
      duplicate = structuredClone(e);
    duplicate.id += 50;
    duplicate.agent!.rng += 10;
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const prev = e.infected!.strike?.move;
      for (const actor of [e, duplicate]) chooseStrike(actor, player, w.tick, w.seed, false);
      const next = e.infected!.strike!;
      expect(next).toEqual(duplicate.infected!.strike);
      expect(next.windup).toBeGreaterThanOrEqual(Math.ceil(60 * def.windup));
      expect(next.move).not.toBe(prev);
      seen.add(next.move);
    }
    expect(seen.size, def.id).toBeGreaterThanOrEqual(2);
    w.requireInfected().release(e);
  }
});

test('fire, hands and legs constrain the selected move and the usable side', async () => {
  const { spawn, player } = await arena(),
    e = spawn(1.1);
  const draw = () => {
    chooseStrike(e, player, w.tick, w.seed, false);
    return e.infected!.strike!;
  };
  windup(w.requireInfected(), e, player);
  const hp = player.health.current;
  const status = w.requireCombat().status;
  status.apply(e, groundBurn, 1, 'fire');
  expect(e.combat!.attacking).toBe(false);
  expect(e.infected!.strike).toBeUndefined();
  for (let i = 0; i < 50; i++) {
    w.update();
    expect(e.combat!.attacking).toBe(false);
  }
  expect(player.health.current).toBe(hp);
  expect(e.transform.x).toBeGreaterThan(1.5);
  status.water.push({ ...e.transform, radius: 2 });
  w.update();
  expect(e.combat!.statuses).toHaveLength(0);
  expect(Array.from({ length: 10 }, draw).every(s => s.move !== 'flail')).toBe(true);
  cut(e, 'foreArmR');
  for (const s of Array.from({ length: 20 }, draw)) {
    expect(s.move).not.toBe('shove');
    expect(s.side).toBe(-1);
  }
  cut(e, 'shinL');
  cut(e, 'legR');
  expect(new Set([draw().move, draw().move])).toEqual(new Set(['ankle', 'snap']));
  cut(e, 'handL');
  expect([draw().move, draw().move]).toEqual(['snap', 'snap']);
});

test('telegraph, active pose, live damage, recovery and restored clocks agree', async () => {
  const { spawn, ai, player } = await arena(),
    e = spawn(1.15),
    b = e.infected!;
  w.requireCombat().damage.god = false;
  const view = new InfectedMoves();
  const phase = (tick: number) => view.sample(e, b.state, b.until, 0.35, tick, 0, 0, undefined).layers.attack;
  const hp = player.health.current;
  windup(ai, e, player);
  const strike = b.strike!,
    start = w.tick;
  expect(w.events.events().find(ev => ev.type === 'telegraph' && ev.sourceId === e.id)).toMatchObject({ duration: strike.windup / 60 });
  expect(b.until).toBe(start + strike.windup);
  expect(phase(start)).toBe(0);
  expect(phase(b.until)).toBe(0.5);
  while (w.tick < b.until - 1) w.update();
  expect(player.health.current).toBe(hp);
  w.update();
  expect(player.health.current).toBe(hp - 10);
  expect(strike.endedAt).toBe(w.tick);
  expect(phase(w.tick)).toBe(0.5);
  expect(b.cooldown).toBeGreaterThanOrEqual(w.tick + infectedStrikes[strike.move].recovery);
  expect(phase(b.cooldown)).toBeUndefined();
  const copy = structuredClone(b);
  rebaseTicks(copy, infectedTicks, 36);
  expect(copy.strike!.endedAt).toBe(w.tick + 36);
});

test('a different attacker cannot open another windup during the courier rise', async () => {
  const { spawn, ai, player } = await arena(),
    e = spawn(1.1);
  player.survivor!.knockdown = { started: w.tick, until: w.tick + 251, by: [e.id + 1] };
  windup(ai, e, player);
  expect(e.infected!.state).toBe('chase');
  expect(e.infected!.strike).toBeUndefined();
});

test('a swing can draw a backstep and a nearby death startles bystanders without cancelling commitments', async () => {
  const { spawn, ai, player } = await arena();
  const bodies = Array.from({ length: 6 }, (_, i) => spawn(1.35, i * 0.85 - 2.1));
  player.transform.yaw = 0;
  player.survivor!.attack = { actionId: 'weapon.bat', combo: 1, started: w.tick, activeAt: 10, recoveryAt: 16, endsAt: 30 };
  player.survivor!.animation = 'swing';
  for (const e of bodies) closeFootwork(ai, e, player, Math.hypot(e.transform.x, e.transform.z));
  expect(bodies.some(e => e.infected!.tactic?.kind === 'backstep')).toBe(true);
  for (const e of bodies) delete e.infected!.tactic;
  windup(ai, bodies[0], player);
  witnessFall(ai, bodies[3]);
  expect(bodies[0].infected!.tactic).toBeUndefined();
  expect(bodies.some(e => e.infected!.tactic?.kind === 'recoil')).toBe(true);
});

test('cover excludes contact bites and a moving target keeps a full-speed chase warning', async () => {
  const { spawn, player } = await arena(),
    e = spawn(1.15);
  for (let i = 0; i < 32; i++) {
    chooseStrike(e, player, w.tick, w.seed, true);
    expect(e.infected!.strike!.move).not.toBe('bite');
  }
  player.survivor!.velocity.x = 0.2;
  for (let i = 0; i < 12; i++) {
    const active = chooseStrike(e, player, w.tick, w.seed, false);
    expect(e.infected!.strike!.windup).toBe(21);
    expect(active).toBe(30);
  }
});

test('a recovering pursuer circles only with company and yields to focus and pursuit', async () => {
  const { ai, spawn, player } = await arena(),
    e = spawn(1.22),
    b = e.infected!;
  player.transform.yaw = 0;
  b.strike = { move: 'bite', windup: 24, count: 1, endedAt: w.tick - 10, side: 1 };
  b.cooldown = w.tick + 18;
  const orbit = () => closeFootwork(ai, e, player, 1.22);
  expect(orbit()).toBe(false);
  spawn(-1.3);
  b.human!.focusUntil = w.tick + 3;
  expect(orbit()).toBe(false);
  b.human!.focusUntil = 0;
  player.survivor!.velocity.x = 2;
  expect(orbit()).toBe(false);
  player.survivor!.velocity.x = 0;
  expect(orbit()).toBe(true);
  expect(Math.abs(e.transform.z)).toBeGreaterThan(0);
});
