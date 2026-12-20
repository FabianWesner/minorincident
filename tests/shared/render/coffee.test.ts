import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import paths from '../../../src/assets/civilianBakes.json' with { type: 'json' };
import { boxOf, staticClipping } from '../../../src/debug/scenelab/geometry';
import { viewProbes } from '../../../src/presentation/ViewQa';
import { decodeCivilianBake } from '../../../src/render/assets/civilianBakeData';
import { loadCivilianSource } from '../../../src/render/assets/civilianSource';
import { framesPerClip } from '../../../src/render/characters/crowdClipNames';
import { CrowdGunAim } from '../../../src/render/characters/GunAim';
import { civilianPoseAtlas, civilianPoseNames } from '../../../src/render/characters/motion/civilianPoses';
import { coffeeLips, cupRadius, cupSocket, rimHeight, sipTarget, tipCup } from '../../../src/render/characters/motion/coffee';
import { fitCupGrip, uprightHand } from '../../../src/render/npc/civilianGrip';
import { fitForearms } from '../../../src/render/npc/fitForearms';
import { prepareCivilianRig } from '../../../src/render/npc/prepareCivilianGeometry';
import { RoutineProps } from '../../../src/render/npc/RoutineProps';

const drinkers = ['civilian-man-a', 'civilian-man-b', 'civilian-woman-a', 'civilian-woman-b', 'civilian-elderly', 'national-guard'];

test('L4 keeps the off-duty gunner’s coffee in hand until the alarm', () => {
  const props = new RoutineProps();
  props.held('coffee', new Matrix4(), 87, undefined, undefined, true);
  expect(props.counts().get('coffee')).toBe(1);
  props.dispose();
});

function checkGrip(hand: Float32Array, side: 'L' | 'R') {
  const props = new RoutineProps();
  const previous = viewProbes.routineHands;
  try {
    viewProbes.routineHands = true;
    props.held('coffee', new Matrix4(), side === 'R' ? 1 : 2, hand);
    const { geometry, matrix } = props.contacts[0];
    const pos = geometry.getAttribute('position'),
      ix = geometry.index;
    const cup = new Float32Array((ix?.count ?? pos.count) * 3),
      point = new Vector3();
    for (let i = 0; i < cup.length / 3; i++)
      point
        .fromBufferAttribute(pos, ix ? ix.getX(i) : i)
        .applyMatrix4(matrix)
        .toArray(cup, i * 3);
    const sets = [hand, cup].map((tris, i) => ({ id: String(i), assetId: String(i), tris, box: boxOf(tris) }));
    expect(staticClipping(sets)).toEqual([]);
    const [x, , z] = cupSocket[side];
    // The fingers must get around to the front of the cup, with skin close to the paper.
    expect(sets[0].box.max[0]).toBeGreaterThan(x + 0.03);
    expect(sets[0].box.min[0]).toBeLessThan(x - 0.03);
    let distance = Infinity;
    for (let i = 0; i < hand.length; i += 3) distance = Math.min(distance, Math.hypot(hand[i] - x, hand[i + 2] - z));
    expect(distance).toBeLessThan(0.06);
    return new Vector3(-cupRadius, rimHeight, 0).applyMatrix4(matrix);
  } finally {
    viewProbes.routineHands = previous;
    props.dispose();
  }
}

test.each(drinkers)('%s seated and standing, both hands wrap the cup and bring its rim to the lip', async name => {
  const id = 'npc.' + name;
  for (const lod of ['lod0', 'lod1', 'lod2'] as const) {
    const model = await loadCivilianSource(id, lod, async url => Uint8Array.from(readFileSync('public' + url)).buffer);
    prepareCivilianRig(model, id);
    const path = (paths as Record<string, string>)[id + ':' + lod];
    const baked = decodeCivilianBake(Uint8Array.from(gunzipSync(readFileSync('public' + path))).buffer);
    fitForearms(baked);
    const clip = civilianPoseAtlas(baked, model, id);
    const { parts } = clip;
    const aim = new CrowdGunAim(model, parts);
    for (const side of ['L', 'R'] as const) {
      const hand = new Matrix4(),
        wrist = parts.indexOf('hand' + side);
      const rim = checkGrip(fitCupGrip(baked, side), side);
      for (const row of ['idle', 'npc-sit', 'npc-sit@0'] as const)
        for (let f = 0; f < framesPerClip; f++) {
          const i = (civilianPoseNames.indexOf(row) * framesPerClip + f) * parts.length * 16;
          const pose = new Float32Array(clip.matrices.slice(i, i + parts.length * 16));
          const lip = new Vector3(...coffeeLips[id], 0).applyMatrix4(new Matrix4().fromArray(pose, parts.indexOf('head') * 16));
          for (const sip of [0, 1]) {
            aim.hold(pose, sip, cupSocket[side], sipTarget(pose, parts, coffeeLips[id], side, sip), side);
            uprightHand(pose, wrist, hand);
            tipCup(pose, hand, wrist, sip);
            if (sip) expect(lip.distanceTo(rim.clone().applyMatrix4(hand))).toBeLessThan(0.001);
            else expect(new Vector3(0, 1, 0).transformDirection(hand).y).toBeCloseTo(1);
          }
        }
    }
  }
});
