import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { infectedStrikes } from '../../src/data/motionTimings';
import { InfectedMoves } from '../../src/render/characters/InfectedMoves';
import { StandingStrike } from '../../src/render/characters/motion/standingStrike';
import { StrikeContacts } from '../../src/render/characters/motion/StrikeContacts';
import { strikeKeys, type StandingMove } from '../../src/render/characters/motion/strikeKeys';
import { createSurvivorPlaceholder } from '../../src/render/characters/placeholder';
import { disposeCharacter, resolveRig } from '../../src/render/characters/rig';
import { SimWorld } from '../../src/sim/root/SimWorld';

const moves = Object.keys(strikeKeys) as StandingMove[];

function pose(move: StandingMove, attack: number, side = 1, strikeStep = true, strikeContacts?: StrikeContacts) {
  const model = createSurvivorPlaceholder('male');
  const rig = resolveRig(model);
  new StandingStrike(rig).apply({
    attack,
    strikeStep,
    strikeContacts,
    technique: { move, windup: infectedStrikes[move].windup, side, count: 1 },
  });
  const point = (name: keyof typeof rig) => new Vector3().setFromMatrixPosition(rig[name].matrixWorld);
  const result = {
    hip: point('hip'),
    head: point('head'),
    left: point('handL'),
    right: point('handR'),
    rear: point('footL'),
    front: point('footR'),
  };
  disposeCharacter(model);
  return result;
}

test('the hands and body distinguish a high gather, a shove, a bite and the two calls', () => {
  const high = pose('cleave', 0.28);
  expect(Math.min(high.left.y, high.right.y)).toBeGreaterThan(high.head.y);
  expect(pose('cleave', 0.66).hip.y).toBeLessThan(high.hip.y - 0.15);
  expect(pose('shove', 0.28).hip.y).toBeLessThan(pose('howl', 0.5).hip.y - 0.1);
  expect(pose('bite', 0.5).head.x).toBeGreaterThan(pose('bite', 0.28).head.x + 0.35);
  expect(pose('howl', 0.5).right.z).toBeGreaterThan(pose('shriek', 0.5).right.z + 0.2);
  expect(pose('flail', 0.28).right.y).toBeGreaterThan(pose('flail', 0.28).left.y);
  expect(pose('flail', 0.5).right.y).toBeLessThan(pose('flail', 0.5).left.y);
});

test('mirroring leads with the surviving arm, keeping planted soles through impact and overshoot', () => {
  const idle = pose('reach', 0);
  for (const move of moves) {
    const hit = pose(move, 0.5);
    const reverse = pose(move, 0.5, -1);
    expect(reverse.left.distanceTo(hit.right.clone().setZ(-hit.right.z))).toBeLessThan(0.001);
    for (const phase of [0.28, 0.5, 0.59, 0.66, 0.81]) {
      const current = pose(move, phase);
      if (strikeKeys[move].save) continue;
      expect(current.rear.distanceTo(idle.rear)).toBeLessThan(0.001);
      if (phase >= 0.5 && phase <= 0.66) expect(current.front.distanceTo(hit.front)).toBeLessThan(0.001);
      expect(pose(move, phase, 1, false).front.distanceTo(idle.front)).toBeLessThan(0.001);
    }
  }
});

test('a stumble catches itself with the other foot, and one sole always stays planted', () => {
  const stumbles = moves.filter(move => strikeKeys[move].save);
  expect(stumbles).toEqual(['stumble']);
  const idle = pose('reach', 0);
  for (const move of stumbles) {
    const lead = pose(move, 0.5).front,
      saved = pose(move, 0.7).rear;
    // Both feet go forward: first the leading one with the blow, then the rear one past the hit to catch the body.
    expect(lead.x - idle.front.x).toBeGreaterThan(0.2);
    expect(saved.x - idle.rear.x).toBeGreaterThan(0.3);
    for (let phase = 0.02; phase < 0.995; phase += 0.02) {
      const { rear, front } = pose(move, phase);
      const sole =
        phase < 0.47 ? [rear, idle.rear] : phase < 0.61 ? [front, lead] : phase < 0.85 ? [rear, saved] : phase > 0.89 ? [front, idle.front] : [];
      if (sole.length) {
        const [foot, place] = sole;
        expect(Math.hypot(foot.x - place.x, foot.z - place.z), `${move} ${phase}: planted sole`).toBeLessThan(0.001);
        // It may just roll off or touch down where the other one takes over.
        expect(Math.abs(foot.y - place.y), `${move} ${phase}: sole on the road`).toBeLessThan(0.005);
      }
      expect(pose(move, phase, 1, false).front.distanceTo(idle.front)).toBeLessThan(0.001);
      expect(pose(move, phase, 1, false).rear.distanceTo(idle.rear)).toBeLessThan(0.001);
    }
  }
});

test('individual rhythms share both keys, and hands stop on the near side of a thin wall', async () => {
  const world = new SimWorld();
  try {
    await world.init();
    world.loadScenario('horde-arena', 1);
    Object.assign(world.entities.get(1)!.transform, { x: 10, z: 0 });
    const e = world.entities.get(world.requireInfected().spawn('infected.runner', { x: 0, z: 0 }, { state: 'chase' }))!;
    expect(e.transform.x).toBeCloseTo(0);
    const b = e.infected!,
      view = new InfectedMoves();
    world.solids.setBarrier('panel', { x: 0.51, y: 0.8, z: 0, halfX: 0.01, halfY: 1, halfZ: 2 });
    const contacts = new StrikeContacts().prepare(world, e);
    for (const move of moves) {
      for (const count of [1, 2, 9]) {
        const windup = infectedStrikes[move].windup + count;
        b.strike = { move, windup, side: 1, count };
        const phase = (tick: number) => view.sample(e, 'attack', windup, 1, tick, 0, 0, undefined).layers.attack;
        expect(phase(Math.round(0.56 * windup))).toBeCloseTo(0.28, 8);
        expect(phase(windup)).toBeCloseTo(0.5, 8);
      }
      const hit = pose(move, 0.5, 1, true, contacts);
      expect(Math.max(hit.left.x, hit.right.x), move).toBeLessThanOrEqual(0.361);
    }
  } finally {
    world.dispose();
  }
});
