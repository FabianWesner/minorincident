import { afterEach, expect, test } from 'vitest';
import { catalog } from '../../src/data/actions/catalog';
import { meleeChains, comboDefinition } from '../../src/data/meleeCombos';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { hitZone } from '../../src/sim/combat/hitZone';
import { embedded, fall } from '../../src/sim/combat/fallModel';
import type { DamageEvent } from '../../src/sim/combat/Damage';
import type { CoverWall } from '../../src/sim/combat/HitQuery';
import type { HitZone } from '../../src/data/bodyDamage';

let world: SimWorld;
const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
async function setup() {
  world = new SimWorld();
  worlds.push(world);
  await world.init();
  world.loadScenario('horde-arena', 25);
  return world.entities.get(world.requireInfected().spawn('infected.runner', { x: 8, z: 0 }, { yaw: Math.PI }))!;
}
function bullet(z = 0, y = 0.08): DamageEvent {
  return {
    actionId: 'weapon.handgun',
    attackId: 3,
    sourceId: 1,
    targetId: 2,
    origin: { x: 5, z },
    aim: { x: 1, y, z: 0 },
    direction: { x: 1, z: 0 },
    type: 'bullet',
    base: 20,
    multiplier: 1,
    knockback: 0,
    stagger: 0,
  };
}

test('ray, side, vertical pitch, stance and missing anatomy agree with the point of contact', async () => {
  const e = await setup();
  const zone = (hit: DamageEvent) => hitZone(25, 2, hit, e, undefined);
  for (const side of [-1, 1]) {
    const h = zone(bullet(-side * 0.28));
    expect(h.zone).toBe(side < 0 ? 'armL' : 'armR');
    expect(h.moment! * side).toBeLessThan(0);
    expect(h.point.z * side).toBeLessThan(0);
    expect(zone(bullet(-side * 0.16, -0.32)).zone).toBe(side < 0 ? 'legL' : 'legR');
  }
  expect(zone(bullet(0, 0.31)).zone).toBe('head');
  e.body = { v: 1, missing: ['armL'], wounds: [] };
  expect(zone(bullet(0.28)).zone).toBe('torso');
  e.body.missing.push('legL', 'legR');
  expect(zone(bullet())).toMatchObject({ prone: true });
  expect(zone(bullet()).heightM).toBeLessThan(0.45);
});

async function drop(zone: HitZone, speed = 0, wall = false) {
  const e = await setup();
  const side = zone.endsWith('L') ? -1 : zone.endsWith('R') ? 1 : 0;
  const shot = bullet(-side * 0.26);
  shot.targetId = e.id;
  e.motion = { velocity: { x: -speed, z: 0 }, distance: 1, speed, moving: speed > 0 };
  if (wall) (world.systems.combat!.query.walls as CoverWall[]).push({ x: 9.55, z: 0, y: 1, halfY: 1, halfX: 0.1, halfZ: 3 });
  const z = hitZone(25, 0, shot, e, undefined);
  z.zone = zone;
  z.heightM = zone.startsWith('leg') ? 0.42 : zone === 'head' ? 1.65 : 1.04;
  if (wall) shot.actionId = 'weapon.shotgun';
  const f = fall(world, e, shot, undefined, z, { x: 8, z: 0 }, false);
  if (wall) expect(embedded(world, e, f.landing)).toBe(false);
  return f;
}
test('same impact seed turns shoulders in opposite directions and drops onto the unsupported knee', async () => {
  for (const side of [-1, 1]) {
    const arm = await drop(side < 0 ? 'armL' : 'armR');
    expect(arm.turn! * side).toBeLessThan(-1.6);
    const leg = await drop(side < 0 ? 'legL' : 'legR');
    expect(leg.direction.z * side).toBeLessThan(-0.75);
    expect(leg.turn! * side).toBeLessThan(-0.6);
    const trip = await drop(side < 0 ? 'legL' : 'legR', 4);
    expect(trip.direction.x).toBeLessThan(-0.85);
    expect(trip.supine).toBe(false);
  }
  expect((await drop('head')).travelM).toBeLessThan((await drop('torso')).travelM);
});
test('a spinning shoulder still sweeps the final footprint into the near face of cover', async () => {
  const f = await drop('armR', 0, true);
  expect(f.contact?.kind).toBe('wall');
  expect(f.contact!.normal.x).toBeLessThan(-0.95);
  expect(f.landing.x).toBeLessThan(9.45);
});
test('axe clicks cycle four planes on the catalog clock, even after a pause', async () => {
  const e = await setup();
  const id = 'weapon.fire-axe',
    def = catalog[id];
  const combat = world.systems.combat!;
  combat.setLoadout([id], ['weapon.fists']);
  const observed: number[] = [];
  world.events.on('combat.attack', event => {
    if (event.type === 'combat.attack' && event.actionId === id) observed.push(event.combo!);
  });
  for (const [combo, name] of meleeChains[id].entries()) {
    const beat = comboDefinition(def, combo);
    expect(beat).toMatchObject({ damage: def.damage, range: def.range, arc: def.arc, cooldown: def.cooldown, knockback: def.knockback });
    const contact = hitZone(25, 2, { ...bullet(), actionId: id, type: 'melee', combo, origin: { x: 6.7, z: 0 } }, e, undefined);
    if (name === 'low-sweep') expect(contact.zone).toMatch(/^leg/);
    if (name === 'split') expect(contact.direction.y).toBeLessThan(-0.75);
    if (name === 'cut-left') expect(contact.direction.z).toBeLessThan(-0.6);
    if (name === 'cut-right') expect(contact.direction.z).toBeGreaterThan(0.6);
  }
  for (let i = 0; i < 202; i++) {
    world.clearInput();
    if ([0, 30, 60, 160, 190].includes(i)) world.setInput({ aim: { x: 1, z: 0 }, left: { down: true, held: true, up: false } });
    world.update();
  }
  expect(observed).toEqual([0, 1, 2, 3, 0]);
});

test('the bat reverses its sweep, fists rise and kick low, a crawling victim stays low', async () => {
  const e = await setup();
  const strike = (actionId: string, combo: number) =>
    hitZone(25, 2, { ...bullet(), actionId, type: 'melee', combo, origin: { x: 6.7, z: 0 } }, e, undefined);
  const forehand = strike('weapon.bat', 0);
  expect(forehand.direction.z).toBeLessThan(-0.5);
  expect(strike('weapon.bat', 1).direction.z).toBeGreaterThan(0.5);
  expect(strike('weapon.bat', 2).direction.y).toBeLessThan(-0.7);
  const kick = strike('weapon.fists', 2);
  expect(kick.heightM).toBeLessThan(strike('weapon.fists', 0).heightM);
  expect(strike('weapon.fists', 4).direction.y).toBeGreaterThan(0.6);
  e.body = { v: 1, missing: ['legL', 'legR'], wounds: [] };
  const crawl = strike('weapon.fire-axe', 3);
  expect(crawl.prone).toBe(true);
  expect(crawl.zone).not.toMatch(/^leg/);
  expect(crawl.heightM).toBeLessThan(0.4);
  const f = fall(world, e, bullet(), undefined, crawl, { x: 8, z: 0 }, false);
  expect(f.supine).toBe(false);
  expect(Math.abs(f.turn!)).toBeLessThan(1.1);
});
