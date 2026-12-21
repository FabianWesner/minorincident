import { afterEach, beforeEach, expect, test } from 'vitest';
import { action } from '../../src/data/actions/catalog';
import { alphaTypes, type AlphaType } from '../../src/data/alphaTypes';
import { lostLimbGameplay, type BodyPart } from '../../src/data/bodyDamage';
import { infectedDef, infectedRecovery, infectedSpecialMoves, type InfectedSpecialMove } from '../../src/data/infected';
import { attackVictim } from '../../src/sim/ai/infected/melee';
import { commitSpecial, specialReady } from '../../src/sim/ai/infected/specials';
import { canGrab, cut } from '../../src/sim/body/bodyState';
import { shellCuts } from '../../src/sim/combat/buckshot';
import type { BodyContact } from '../../src/sim/combat/BodyDamage';
import type { DamageEvent } from '../../src/sim/combat/Damage';
import { hitZone } from '../../src/sim/combat/hitZone';
import { moveAgent } from '../../src/sim/locomotion/AgentMotion';
import { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';

let w: SimWorld;
beforeEach(async () => {
  w = new SimWorld();
  await w.init();
  w.loadScenario('horde-arena', 41);
  w.requireCombat().damage.god = true;
});
afterEach(() => w.dispose());
function spawn(alphaType: AlphaType, z = 0) {
  return w.entities.get(w.requireInfected().spawn('infected.alpha', { x: 3, z }, { alphaType, state: 'chase', yaw: 0 }))!;
}

const target = { id: 1, x: 0, z: 0 };
const area = { x: 3, z: 0, radius: 3, dx: -1, dz: 0 };
function ready(e: EntitySnapshot, move: InfectedSpecialMove) {
  return specialReady(e, e.infected!, move, infectedSpecialMoves[move], w.tick, target, area);
}

// Select an isolated pellet pattern, then send the real shell through armour, HP and the body resolver.
function shell(e: EntitySnapshot, part: BodyPart): DamageEvent {
  const shotgun = action('weapon.shotgun');
  const player = w.entities.get(1)!;
  const hit: DamageEvent = {
    attackId: 1,
    actionId: shotgun.id,
    sourceId: 1,
    targetId: e.id,
    base: shotgun.damage,
    multiplier: 1,
    type: 'bullet',
    knockback: 0,
    stagger: 0,
    origin: { x: 0, z: e.transform.z + (part.endsWith('L') ? -0.44 : part.endsWith('R') ? 0.44 : 0) },
    direction: { x: 1, z: 0 },
    aim: { x: 1, z: 0, y: part === 'head' ? 0.25 : part.startsWith('leg') ? -0.24 : 0 },
  };
  const referent = { ...e, health: { ...e.health, current: part === 'head' ? 0 : e.health.current } };
  for (; hit.attackId < 1000; hit.attackId++) {
    const zone = hitZone(w.seed, w.tick, hit, e, player);
    const contact: BodyContact = { hit, zone, from: e.transform, fraction: 1, amount: 0, ground: false, cuts: [], pieces: [] };
    const pieces = shellCuts(w.seed, w.tick, contact, referent, player);
    if (pieces.length === 1 && pieces[0].root === part) return hit;
  }
  throw Error('Could not isolate ' + part);
}

test.each(Object.keys(alphaTypes) as AlphaType[])('%s loses its head only on the lethal shell and never rises', type => {
  const e = spawn(type);
  const damage = w.requireCombat().damage;
  const hit = shell(e, 'head');
  expect(damage.apply(hit)).toBeGreaterThan(0);
  expect(e.health.current).toBeGreaterThan(0);
  expect(e.body!.missing).not.toContain('head');
  const second = shell(e, 'head');
  damage.apply(second);
  expect(e.body!.missing).toContain('head');
  expect(e.infected!.recoverAt).toBe(-1);
  expect(damage.body.parts).toContainEqual(
    expect.objectContaining({ owner: e.id, part: 'head', includes: ['head'], vx: expect.any(Number) }),
  );
});

test('the headless corpse and its loose head persist past the last recovery tick', () => {
  const e = spawn('brute');
  e.health.current = 100;
  const damage = w.requireCombat().damage;
  damage.apply(shell(e, 'head'));
  const loose = damage.body.parts.find(p => p.owner === e.id && p.part === 'head')!;
  expect(loose.vx).toBeGreaterThan(0);
  for (let i = 0; i < (infectedRecovery.downS[1] + infectedRecovery.getUpS + 1) * 60; i++) w.update();
  const corpse = w.entities.get(e.id)!;
  expect(corpse.health.current).toBe(0);
  expect(corpse.infected!.recoverAt).toBe(-1);
  expect(corpse.corpse).toBeTruthy();
  expect(corpse.body!.missing).toContain('head');
  expect(damage.body.parts).toContainEqual(loose);
});

test('a single pellet cannot take the arm, a full shell interrupts a two-handed windup and weakens the rake', () => {
  const e = spawn('brute'),
    ai = w.requireInfected(),
    damage = w.requireCombat().damage;
  const rake = () => {
    const before = damage.godAbsorbed;
    attackVictim(ai, e, infectedDef(e.archetype).damage);
    return damage.godAbsorbed - before;
  };
  expect(rake()).toBe(25);
  const hit = shell(e, 'armL');
  damage.apply({ ...hit, multiplier: 1 / 8, pelletRays: [hit.direction] });
  expect(e.body!.missing).toEqual([]);
  commitSpecial(ai, e, 'alpha.ground-slam', infectedSpecialMoves['alpha.ground-slam'], target, area);
  damage.apply(hit);
  expect(e.body!.missing).toEqual(['armL']);
  expect(e.infected!.specialAttack?.stage).toBe('recovery');
  expect(canGrab(e)).toBe(false);
  expect(rake()).toBe(15);
  cut(e, 'foreArmR');
  expect(rake()).toBe(5);
});

test('each Alpha move requires the limbs it uses, including a leaper pin and a thrower lift', () => {
  for (const type of Object.keys(alphaTypes) as AlphaType[]) {
    const e = spawn(type);
    const b = e.infected!;
    b.cooldown = w.tick;
    for (const move of alphaTypes[type].moves) {
      delete e.body;
      expect(ready(e, move), move).toBe(true);
      cut(e, 'handR');
      expect(ready(e, move), move).toBe(['alpha.charge', 'alpha.roar'].includes(move));
      delete e.body;
      cut(e, 'shinL');
      expect(ready(e, move), move).toBe(!['alpha.charge', 'alpha.pounce'].includes(move));
    }
  }
});

test('a severed leg aborts a charge, slows real movement, then a second loss switches to the crawl gait', () => {
  const e = spawn('brute'),
    ai = w.requireInfected(),
    damage = w.requireCombat().damage;
  commitSpecial(ai, e, 'alpha.charge', infectedSpecialMoves['alpha.charge'], target, area);
  damage.apply(shell(e, 'legR'));
  expect(e.body!.missing).toEqual(['legR']);
  expect(e.infected!.specialAttack?.stage).toBe('recovery');
  const travel = (body: EntitySnapshot) => {
    const x = body.transform.x;
    for (let i = 1; i <= 120; i++) moveAgent(body, 2, 0, ai.infectedNav, w.tick + i, 0.5, true);
    return body.transform.x - x;
  };
  const full = travel(spawn('brute', 3));
  expect(full).toBeGreaterThan(3);
  expect(travel(e) / full).toBeCloseTo(lostLimbGameplay.limpSpeed, 2);
  e.health.current = e.health.max;
  delete e.infected!.specialAttack;
  e.transform.x = 3;
  delete e.locomotion;
  damage.apply(shell(e, 'legL'));
  expect(e.infected!.legLost).toBe(true);
  expect(travel(e) / full).toBeCloseTo(lostLimbGameplay.crawlSpeed, 2);
});

test('repeated axe sweeps weaken only the struck knee and only past the damage threshold', () => {
  const e = spawn('brute');
  const player = w.entities.get(1)!;
  const damage = w.requireCombat().damage;
  const axe = action('weapon.fire-axe');
  const hit: DamageEvent = {
    attackId: 1,
    actionId: axe.id,
    sourceId: 1,
    targetId: e.id,
    type: 'melee',
    combo: 3,
    base: axe.damage,
    multiplier: 1,
    knockback: 0,
    stagger: 0,
    origin: { x: 1.8, z: 0.3 },
    direction: { x: 1, z: 0 },
    aim: { x: 1, z: 0 },
  };
  let contacts = 0;
  for (; hit.attackId < 1000 && !e.body?.missing.length; hit.attackId++) {
    const zone = hitZone(w.seed, w.tick, hit, e, player);
    if (zone.zone !== 'legR') continue;
    damage.apply(hit);
    contacts++;
    if (e.health.current > 0.65 * e.health.max) expect(e.body!.missing).toEqual([]);
  }
  expect(contacts).toBeGreaterThan(1);
  expect(e.health.current).toBeGreaterThan(0);
  expect(e.body!.missing[0]).toMatch(/^(leg|shin)R$/);
});

test('finishing a downed Alpha with a head cut cancels the scheduled rise', () => {
  const e = spawn('thrower'),
    damage = w.requireCombat().damage;
  e.health.current = 1;
  damage.apply({ ...shell(e, 'head'), actionId: 'weapon.pistol', base: 25 });
  expect(e.infected!.recoverAt).toBeGreaterThan(w.tick);
  e.transform.yaw = Math.PI;
  damage.apply(shell(e, 'head'));
  expect(e.body!.missing).toContain('head');
  expect(e.infected!.recoverAt).toBe(-1);
});

test('a pin in progress releases the courier as soon as the leaper loses a hand', () => {
  const e = spawn('leaper'),
    player = w.entities.get(1)!,
    until = w.tick + 90;
  e.infected!.grabUntil = until;
  e.infected!.heardTargetId = 1;
  player.combat!.staggerUntil = until;
  w.requireCombat().damage.apply(shell(e, 'handR'));
  expect(e.body!.missing).toContain('handR');
  expect(e.infected!.grabUntil).toBe(0);
  expect(player.combat!.staggerUntil).toBe(w.tick);
});
