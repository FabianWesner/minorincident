import { expect, test } from 'vitest';
import { staysOriginal } from '../../../src/debug/filmFigures';
import { onVehicleStep } from '../../../src/data/vehicleDoors';
import type { RoutineProps } from '../../../src/render/npc/RoutineProps';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const props = {
  stagedPoses: new Map(), stagedMotions: new Map(), preferred: new Map(), idleClips: new Map(),
  conversationParticipants: new Set(), talkGestures: new Map(),
} as unknown as RoutineProps;
const world = () => ({ tick: 100, entities: { get: () => undefined }, systems: {}, story: {} }) as unknown as SimWorld;
const person = (civilian: object) =>
  ({ id: 10, transform: { x: 0, y: 0.7, z: 0 }, appearance: { handProp: null }, civilian: { state: 'calm', scheduleStep: 0, ...civilian } }) as unknown as EntitySnapshot;

test('a survivor who picks up a rifle keeps his body', () => {
  const w = world(),
    sam = person({ survivor: {}, schedule: [{ activity: 'walk', target: { x: 9, z: 0 } }] });
  expect(staysOriginal(sam, w, props)).toBe(false);
  sam.civilian!.ally = { role: 'civilian', weapon: 'rifle', gun: {} } as never;
  sam.appearance!.handProp = 'rifle';
  w.tick++;
  expect(staysOriginal(sam, w, props)).toBe(false);
});

test('whoever is first seen in a chat keeps the body when a fright ends it', () => {
  const w = world(),
    resident = person({ schedule: [{ activity: 'chat', target: { x: 0, z: 0 } }] });
  const chatting = staysOriginal(resident, w, props);
  resident.civilian!.state = 'flee';
  for (let i = 0; i < 120; i++) {
    w.tick++;
    expect(staysOriginal(resident, w, props)).toBe(chatting);
  }
});

test('on the step of a vehicle he walks in his own body, and only there', () => {
  const w = world(),
    boarding = { ...person({ floorY: 0.4 }), passengerOf: 7 } as EntitySnapshot;
  expect(staysOriginal(boarding, w, props)).toBe(false);
  expect(onVehicleStep(boarding)).toBe(true);
  expect(onVehicleStep({ ...boarding, hidden: true })).toBe(false);
  expect(onVehicleStep({ ...person({}), passengerOf: 7 } as EntitySnapshot)).toBe(false);
});
