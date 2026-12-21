import { expect, test, vi } from 'vitest';
import { Plane, Vector3 } from 'three';
import { BlastSources } from '../../../src/render/vfx/blasts/BlastSources';
import type { BlastState } from '../../../src/render/vfx/blasts/BlastState';
import type { BlastServices } from '../../../src/render/vfx/blasts/BlastServices';
import { impactProfile, sprayPattern } from '../../../src/presentation/impactProfile';
import { impact, deflect, type Hit } from '../../../src/render/characters/combat/Impact';
import { JointOffsets } from '../../../src/render/characters/combat/JointOffsets';
import { tug } from '../../../src/render/characters/combat/Nails';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const victim = () =>
  ({
    id: 2,
    health: { current: 40 },
    infected: {},
    transform: { yaw: Math.PI },
    combat: { reaction: { started: 0, until: 1 } },
  }) as EntitySnapshot;

function local(actionId: string, attackId = 1) {
  const hit = { tick: 0, actionId, attackId, damageType: 'bullet', type: 'combat.hit', direction: { x: 1, z: 0 } } as Hit;
  const e = victim();
  const reaction = impact(hit, e);
  expect(reaction.until).toBeGreaterThan(9);
  expect(e.combat!.reaction!.until).toBe(1);
  const out = new JointOffsets();
  const edits = vi.spyOn(out, 'add');
  for (const tick of [3, 9]) deflect(reaction, tick, 1, out);
  return edits.mock.calls;
}

test('weapon follow-through and exit sprays differ under identical stance, strength, direction and zone', () => {
  const actions = [
    'fists',
    'kick',
    'bat',
    'fire-axe',
    'machete',
    'handgun',
    'hunting-rifle',
    'army-mg',
    'assault-rifle',
    'rotary-minigun',
    'shotgun',
    'pipe-bomb',
    'rocket-launcher',
  ].map(id => 'weapon.' + id);
  expect(new Set(actions.map(id => JSON.stringify(local(id)))).size).toBe(actions.length);
  const sharedSpray = new Set(['weapon.handgun', 'weapon.army-mg']);
  const distinctSpray = actions.filter(id => !sharedSpray.has(id));
  expect(new Set(distinctSpray.map(id => JSON.stringify(sprayPattern(id)))).size).toBe(distinctSpray.length);
  expect(sprayPattern('weapon.army-mg')).toEqual(sprayPattern('weapon.handgun'));
  expect(local('weapon.army-mg', 1)).not.toEqual(local('weapon.army-mg', 2));
  expect(local('weapon.rotary-minigun', 1)).not.toEqual(local('weapon.rotary-minigun', 2));
  expect(sprayPattern('weapon.hunting-rifle')[0]).toBeGreaterThan(sprayPattern('weapon.assault-rifle')[0]);
  expect(sprayPattern('weapon.shotgun')[1]).toBeGreaterThan(sprayPattern('weapon.handgun')[1]);
});
test('handgun-class bullets reuse the handgun impact profile and exit spray', () => {
  const hit = (actionId: string) => ({ tick: 0, actionId, attackId: 1, damageType: 'bullet', type: 'combat.hit' }) as Hit;
  for (const actionId of ['weapon.pistol', 'weapon.machine-gun', 'weapon.army-mg']) {
    expect(impactProfile(hit(actionId)), `${actionId} impact`).toEqual(impactProfile(hit('weapon.handgun')));
    expect(impactProfile(hit(actionId)).family).toBe('pistol');
    expect(sprayPattern(actionId), `${actionId} spray`).toEqual(sprayPattern('weapon.handgun'));
  }
});
test('nail strain reverses as the foot tears free and ceases after recovery', () => {
  const e = victim();
  e.body = {
    v: 1,
    missing: [],
    wounds: [],
    lodged: { zone: 'legL', tick: 0, actionId: 'weapon.nail-gun', pin: { x: 0, y: 0, z: 0, wall: false, zone: 'legL', until: 300 } },
  };
  const out = new JointOffsets();
  const edits = vi.spyOn(out, 'add');
  tug(e, 1, out);
  expect(edits.mock.calls[0][3]).toBeLessThan(0);
  edits.mockClear();
  tug(e, 305, out);
  expect(edits.mock.calls[0][3]).toBeGreaterThan(0);
  expect(edits.mock.calls.some(([link]) => link === 'legL')).toBe(true);
  edits.mockClear();
  tug(e, 330, out);
  expect(edits).not.toHaveBeenCalled();
});

test('the game camera sees a burning body even when the centre of a high smoke plume is out of frame', () => {
  const sources = new BlastSources({
    host: { camera: {} },
    world: { systems: {} },
    frustum: { planes: [new Plane(new Vector3(0, -1, 0), 4)] },
    sourcePoint: new Vector3(),
  } as unknown as BlastState, {} as BlastServices);
  expect(sources.sourceVisible(0, 0, 3)).toBe(false);
  expect(sources.sourceVisible(0, 0, 3, 0.7)).toBe(true);
});
