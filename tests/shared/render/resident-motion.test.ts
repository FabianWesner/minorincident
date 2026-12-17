import { AnimalMoves } from '../../../src/render/characters/AnimalMoves';
import { authoredSoles } from '../../../src/render/characters/footSoles';
import { Group, Matrix4, Vector3 } from 'three';
import { CourierGroundContacts } from '../../../src/render/characters/CourierGroundContacts';
import { createSurvivorPlaceholder } from '../../../src/render/characters/placeholder';
import { disposeCharacter, resolveRig } from '../../../src/render/characters/rig';
import { CorgiReaction } from '../../../src/render/characters/motion/startle';
import { expect, test } from 'vitest';
import { expressionCode, eyeGlance, faceElevation } from '../../../src/render/characters/facialMotion';
import { balanceGaze, HeadTurn, speakerTurn } from '../../../src/render/characters/motion/gaze';
import { residents } from '../../../src/render/characters/motion/residents';
import { routines } from '../../../src/render/characters/motion/routines';
import { campaignCostumes } from '../../../src/render/characters/costumes';
import { personalize, fieldBearing } from '../../../src/render/characters/motion/bearing';

test('a speaker crossing behind a seated listener releases the gaze on both sides', () => {
  expect(Math.abs(speakerTurn(Math.PI - 0.001))).toBe(0);
  expect(Math.abs(speakerTurn(-Math.PI + 0.001))).toBe(0);
  expect(Math.abs(speakerTurn(Math.PI / 2 + 0.01))).toBe(0);
  expect(Math.abs(speakerTurn(-Math.PI / 2 - 0.01))).toBe(0);
  expect(speakerTurn(0.45)).toBeCloseTo(-speakerTurn(-0.45));
  expect(speakerTurn(0.45)).toBeGreaterThan(0);
});

test('the fitted gaze compensates mesh elevation and shoulder yaw through the stride', () => {
  const clips = { ...residents, ...routines };
  for (const id of Object.keys(campaignCostumes)) {
    for (const name of ['npc-sit', 'idle', 'npc-walk', 'run', 'civ-flee']) {
      let yaw = 0, pitch = 0;
      for (let frame = 0; frame <= 60; frame++) {
        const t = frame / 60;
        const p = clips[name](t);
        personalize(p, id, name, t);
        fieldBearing(p, id, name, t);
        balanceGaze(p, id, name);
        yaw = Math.max(yaw, Math.abs(p.hip[1] + p.torso[1] + p.head[1]));
        pitch = Math.max(pitch, p.hip[2] + p.torso[2] + p.head[2] + faceElevation(id));
        expect(Math.abs(p.head[1]) + speakerTurn(1)).toBeLessThan(70 * Math.PI / 180);
      }
      expect(pitch).toBeLessThan(0.07);
      if (name !== 'idle' && name !== 'npc-sit') expect(yaw, id + ' ' + name).toBeLessThan(0.15);
    }
  }
});

test('a passing target releases the eyes gradually and stays centred across the rear wrap', () => {
  const degree = Math.PI / 180;
  expect(eyeGlance(30 * degree)).toBeCloseTo(-0.5);
  for (let angle = 60; angle <= 270; angle++) {
    const glance = eyeGlance(angle * degree);
    expect(glance).toBeCloseTo(-eyeGlance(-angle * degree));
    expect(Math.abs(glance - eyeGlance((angle - 1) * degree))).toBeLessThan(0.06);
    if (angle >= 90) expect(glance).toBeCloseTo(0);
  }
});

test('lids close independently on a repeatable clock without overwriting the clothing or complexion code', () => {
  const blinks = (id: number) => {
    const times: number[] = [];
    let closed = false;
    for (let tick = 0; tick < 60 * 25; tick++) {
      const code = expressionCode(id, tick / 60, 0, false, false, false);
      expect(code % 512).toBe(0);
      const now = (code / 512) % 16 > 10;
      if (now && !closed) times.push(tick);
      closed = now;
    }
    return times;
  };
  const times = blinks(12);
  expect(times).toEqual(blinks(12));
  expect(times).not.toEqual(blinks(13));
  expect(times.length).toBeGreaterThan(4);
  for (let i = 1; i < times.length; i++) {
    expect(times[i] - times[i-1]).toBeGreaterThanOrEqual(120);
    expect(times[i] - times[i-1]).toBeLessThanOrEqual(360);
  }
});

test('fetch and recoil release back to the same paused companion pose', () => {
  const root = new Group();
  for (const name of ['body', 'head', 'jaw', 'tail', 'packSocket']) {
    const node = new Group();
    node.name = name;
    node.rotation.z = 0.1;
    root.add(node);
  }
  const head = root.getObjectByName('head')!;
  const pose = () => root.children.map(node => node.quaternion.toArray());
  const original = pose();
  const reaction = new CorgiReaction(root);
  for (let i = 0; i < 2; i++) {
    reaction.respond(1, 0);
    expect(head.rotation.z).toBeLessThan(0);
    reaction.restore();
    expect(pose()).toEqual(original);
    reaction.respond(0, 1);
    expect(head.rotation.z).toBeGreaterThan(0.1);
    reaction.restore();
    expect(pose()).toEqual(original);
  }
});

test('fitted shoes keep the donor roll length without inheriting a below-floor sole', () => {
  const root = new Group();
  root.name = 'root';
  root.scale.setScalar(0.9);
  const ankle = new Group();
  ankle.name = 'footL';
  ankle.position.y = 0.14;
  root.add(ankle);
  root.userData.meshSoles = true;
  root.userData.soleBounds = [[-0.1, -0.33, -0.05, 0.16, 0, 0.05]];
  const corners = authoredSoles(root, true)![0];
  expect(corners.map(p => p.x)).toEqual([-0.1, -0.1, 0.16, 0.16]);
  for (const point of corners) expect(ankle.localToWorld(point).y).toBeCloseTo(0);
  expect(authoredSoles(root)![0][0].y).toBe(-0.33);
});

test('a walking follower turns the trailing foot on its next stride without planting twice', () => {
  const model = createSurvivorPlaceholder('male');
  const rig = resolveRig(model);
  const contacts = new CourierGroundContacts(rig);
  const dt = 1 / 60, speed = 2, stride = 1, style = { stance: 0.56, maxSwing: 0.4 };
  contacts.update(0, stride, 0, 1, 0, dt, style);
  const lead = contacts.contact(0), trail = contacts.contact(1);
  // One tick before toe-off, only the trailing shoe still faces the old heading.
  contacts.inherit(0.04, [lead, { target: trail.target, yaw: trail.yaw + Math.PI / 4 }]);
  contacts.update(0.04, stride, 0, 1, speed, dt, style);
  expect(contacts.contact(1).locked).toBe(true);
  let landings = 0;
  for (let frame = 1; frame <= 17; frame++) {
    const locked = contacts.contact(1).locked;
    rig.root.position.x = frame * speed * dt;
    contacts.update(0.04 + rig.root.position.x / stride, stride, 0, 1, speed, dt, style);
    if (!locked && contacts.contact(1).locked) landings++;
  }
  expect(landings).toBe(1);
  disposeCharacter(model);
});

test('the crowd run clears both feet without snapping a swing to the next plant', () => {
  const model = createSurvivorPlaceholder('female');
  const rig = resolveRig(model);
  const contacts = new CourierGroundContacts(rig);
  const last = [new Vector3(), new Vector3()];
  // Measured speed and stride of the floral dress runner in Scene Lab.
  const speed = 3.18, stride = 1.18, dt = 1 / 60;
  let travel = 0, separation = 0;
  for (let frame = 0; frame < 180; frame++) {
    rig.root.position.x = frame * speed * dt;
    contacts.update((rig.root.position.x / stride) % 1, stride, 1, 1, speed, dt, { stance: 0.3, maxSwing: 0.4 });
    for (const [index, previous] of last.entries()) {
      const { target } = contacts.contact(index);
      if (frame > 30) travel = Math.max(travel, target.distanceTo(previous));
      previous.copy(target);
    }
    if (frame > 30) separation = Math.max(separation, last[0].distanceTo(last[1]));
  }
  disposeCharacter(model);
  expect(travel).toBeLessThan(0.18);
  expect(separation).toBeLessThan(0.7);
});

test('tracking holds a subject across competing threats and rate limits a change of side', () => {
  const turn = new HeadTurn();
  turn.sample(0, Math.PI, 1);
  let angle = 0;
  for (let frame = 1; frame < 30; frame++) {
    angle = turn.sample(frame / 60, -Math.PI, 2);
    expect(angle).toBeGreaterThan(0);
    expect(angle).toBeLessThanOrEqual((70 * Math.PI) / 180);
  }
  const next = turn.sample(0.5, -Math.PI, 2);
  expect(next).toBeLessThan(angle);
  expect(angle - next).toBeLessThanOrEqual(Math.PI / 60 + 1e-8);
  expect(turn.sample(0.5, Math.PI, 1)).toBe(next);
});

test('speech changes aperture and brows without changing the resident portrait or overriding distress', () => {
  const apertures = new Set<number>();
  const brows = new Set<number>();
  for (let tick = 0; tick < 120; tick++) {
    const t = tick / 60;
    const speech = expressionCode(3, t, 0, false, false, false, true);
    apertures.add((speech >> 17) & 15);
    brows.add(speech >> 21);
    const gasp = expressionCode(3, t, 0, false, true, true, true);
    expect(gasp).toBe(expressionCode(3, t, 0, false, true, true));
    expect(Math.fround(gasp + 287) % 512).toBe(287);
  }
  expect(apertures.size).toBeGreaterThan(6);
  expect(brows.size).toBe(3);
});

test('distressed dialogue articulates without relaxing the frightened brows', () => {
  const apertures = new Set<number>();
  for (let frame = 0; frame < 20; frame++) {
    const t = frame / 60;
    const line = expressionCode(11, t, 0, false, true, false, true);
    expect(line >> 21).toBeGreaterThanOrEqual(4);
    expect(line >> 21).toBe(expressionCode(11, t, 0, false, true, false) >> 21);
    apertures.add((line >> 17) & 15);
  }
  expect(apertures.size).toBeGreaterThan(6);
});

test('a released monkey falls from its last drawn height without carrying that height through a restore', () => {
  let epoch = 0;
  const moves = new AnimalMoves(() => epoch);
  const monkey = { id: 12 };
  const transform = new Matrix4();
  moves.monkeyDrop(monkey, false, 1, transform.makeTranslation(0, 0.8, 0));
  moves.monkeyDrop(monkey, true, 7, transform.makeTranslation(1, 0, 0));
  expect(transform.elements[13]).toBeGreaterThan(0);
  expect(transform.elements[13]).toBeLessThan(0.8);
  expect(transform.elements[12]).toBeGreaterThan(0);
  expect(transform.elements[12]).toBeLessThan(1);
  moves.monkeyDrop(monkey, true, 30, transform.makeTranslation(1, 0, 0));
  expect(transform.elements[13]).toBe(0);
  moves.monkeyDrop(monkey, false, 31, transform.makeTranslation(0, 1, 0));
  epoch++;
  moves.monkeyDrop(monkey, true, 32, transform.identity());
  expect(transform.elements[13]).toBe(0);
});
