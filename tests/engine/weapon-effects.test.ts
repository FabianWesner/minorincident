import { afterEach, expect, test } from 'vitest';
import { InfectedMoves } from '../../src/render/characters/InfectedMoves';
import { bodyPose } from '../../src/render/characters/combat/ChangedBody';
import { fearsFire } from '../../src/sim/ai/infected/panic';
import { windup } from '../../src/sim/ai/infected/melee';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { groundBurn, Status } from '../../src/sim/status/Status';
import type { CoverWall } from '../../src/sim/combat/HitQuery';
import type { DamageEvent } from '../../src/sim/combat/Damage';
import { hitZone } from '../../src/sim/combat/hitZone';
import { shellCuts } from '../../src/sim/combat/buckshot';
import type { EntitySnapshot } from '../../src/sim/world/types';

let w: SimWorld;
afterEach(() => w.dispose());
async function arena() {
  w = new SimWorld();
  await w.init();
  w.loadScenario('horde-arena', 41);
  return w.requireCombat();
}
function spawn(x = 3, z = 0, name = 'infected.runner') {
  return w.entities.get(w.requireInfected().spawn(name, { x, z }, { yaw: Math.PI, state: 'chase' }))!;
}
const burning = (e: EntitySnapshot) => e.combat?.statuses.find(s => s.kind === 'burning');
const shot = (target: EntitySnapshot, actionId: string): DamageEvent => ({
  attackId: 7,
  actionId,
  sourceId: 1,
  targetId: target.id,
  origin: { x: 0, z: 0 },
  direction: { x: 1, z: 0 },
  type: 'bullet',
  base: 240,
  multiplier: 1,
  knockback: 0,
  stagger: 0,
});

test('one shell can hit two sites, never the head on a survivor or more parts than connected rays', async () => {
  await arena();
  const e = spawn();
  const hit = shot(e, 'weapon.shotgun');
  const source = w.entities.get(1);
  const pattern = (count: number, fraction = 1) => {
    hit.pelletRays = Array.from({ length: count }, () => ({ x: 1, z: 0 }));
    return Array.from({ length: 128 }, (_, seed) => {
      const zone = hitZone(seed, 0, hit, e, source, false);
      return shellCuts(seed, 0, { hit, zone, from: e.transform, amount: 1, fraction, ground: false, cuts: [], pieces: [] }, e, source).map(
        c => c.root,
      );
    });
  };
  expect(pattern(8).flat()).not.toContain('head');
  expect(pattern(8, 0.39).flat()).toHaveLength(0);
  e.health.current = 0;
  expect(pattern(1).every(row => row.length <= 1)).toBe(true);
  const close = pattern(8);
  expect(pattern(8)).toEqual(close);
  expect(close.filter(row => row.includes('head')).length).toBeGreaterThan(20);
  expect(close.filter(row => row.length === 2).length).toBeGreaterThan(20);
  expect(close.every(row => new Set(row).size === row.length && row.length <= 2)).toBe(true);
  e.transform.x = 9;
  expect(pattern(8).flat()).toHaveLength(0);
});

test('ground fire lasts four full damage intervals with no courier loadout', async () => {
  const c = await arena();
  c.clearLoadout();
  const e = spawn();
  e.health.current = e.health.max = 200;
  c.status.apply(e, groundBurn, 1, 'hazard.fire', 0, { groundContact: true });
  for (let i = 0; i < 239; i++) w.update();
  expect(burning(e)).toBeUndefined();
  expect(e.health.current).toBe(200 - groundBurn.duration * groundBurn.dps);
});

test('a contact chain stops after two neighbours, water protects and the courier cannot catch it', async () => {
  const { status } = await arena();
  const e = spawn(0.7);
  const near = [spawn(0.7, 0.7), spawn(0.7, -0.7), spawn(1.5, 0)];
  const wet = spawn(0.4);
  status.water.push({ x: 0.4, z: 0, radius: 0.1 });
  for (let tick = 0; tick < 45; tick++) {
    w.tick = tick;
    status.apply(e, groundBurn, 1, 'weapon.flamethrower');
    status.update();
  }
  expect(near.filter(burning)).toHaveLength(2);
  expect(near.filter(burning).every(t => burning(t)?.caughtFrom === e.id && !burning(t)?.spreadLeft)).toBe(true);
  expect(burning(wet)).toBeUndefined();
  expect(burning(w.entities.get(1)!)).toBeUndefined();
  expect(burning(e)?.spreadLeft).toBe(0);
});

test('a burning lunge immediately releases, flail is a visual only, survivor can attack after water', async () => {
  const { status } = await arena();
  const ai = w.requireInfected(),
    e = spawn(1.1),
    player = w.entities.get(1)!;
  windup(ai, e, player);
  e.infected!.grabUntil = 100;
  status.apply(e, groundBurn, 1, 'weapon.molotov');
  expect(e.infected!.grabUntil).toBe(0);
  expect(e.combat!.attacking).toBe(false);
  const moves = new InfectedMoves();
  expect(moves.sample(e, 'chase', 0, 0, 1, 0, 4, 'run').layers.technique?.move).toBe('flail');
  expect(e.infected!.strike).toBeUndefined();
  status.water.push({ ...e.transform, radius: 1 });
  status.update();
  const hp = player.health.current;
  for (let i = 0; i < 160 && player.health.current === hp; i++) w.update();
  expect(player.health.current).toBeLessThan(hp);
  expect(fearsFire(spawn(6, 0, 'infected.firefighter'))).toBe(false);
});

test('Molotov flash chars on a direct lethal hit without fragmenting the corpse', async () => {
  const { damage } = await arena();
  const e = spawn(1);
  damage.apply({ ...shot(e, 'weapon.molotov'), type: 'explosive', radius: 4.5 });
  expect(e.body?.missing).toEqual([]);
  expect(e.body?.charred).toBeDefined();
  expect(e.body?.wounds.every(mark => mark.type === 'burn')).toBe(true);
});

test.each([true, false])('nail pins until expiry, embedded metal survives release, rear cover %s', async wall => {
  const c = await arena();
  const e = spawn();
  if (wall) (c.query.walls as CoverWall[]).push({ x: 3.7, z: 0, y: 1, halfY: 1, halfX: 0.1, halfZ: 2 });
  c.setLoadout(['weapon.nail-gun'], ['weapon.fists']);
  for (let i = 0; i < 20 && !e.body?.lodged; i++) {
    w.setInput({ aim: { x: 1, z: 0 }, left: { down: !i, held: true, up: false } });
    w.update();
  }
  const pin = e.body?.lodged?.pin;
  expect(pin?.wall).toBe(wall);
  if (wall) expect(pin?.x).toBeCloseTo(3.6);
  else expect(pin?.y).toBeCloseTo(0);
  expect(Status.speed(e)).toBe(0);
  w.tick = pin!.until;
  c.status.update();
  expect(Status.speed(e)).toBe(1);
  expect(e.body?.lodged?.actionId).toBe('weapon.nail-gun');
  const first = e.body!.lodged!.zone;
  const aim = { x: 1, z: 0, y: first === 'head' ? -0.5 : 0.45 };
  for (let n = 0; n < 3; n++) c.damage.apply({ ...shot(e, 'weapon.nail-gun'), base: 1, aim });
  expect(e.body!.lodged!.sites!.some(site => site.zone === first)).toBe(true);
  expect(e.body!.lodged!.sites).toHaveLength(2);
});

test('supine head and torso finishes select different repaired landings', async () => {
  const c = await arena();
  const e = spawn();
  c.damage.apply(shot(e, 'weapon.handgun'));
  const lying = e.body!.lying!;
  lying.supine = true;
  lying.zone = 'head';
  const head = bodyPose(e);
  lying.zone = 'torso';
  expect(bodyPose(e)).not.toBe(head);
});
