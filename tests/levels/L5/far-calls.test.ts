import { afterEach, expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { farCallLines, farCallTuning, quarterOf } from '../../../src/levels/L5/farCalls';
import { levelFiveDialogue } from '../../../src/levels/L5/dialogue';
import { l5 } from '../../../src/levels/L5/data';
import { presentationOf } from '../../../src/presentation/levelPresentation';
import { loadLevel } from '../../../tools/sim-runner/load';

let world: SimWorld | undefined;
afterEach(() => world?.dispose());

test('north is where the radar has it', () => {
  const at = { x: 0, z: 0 };
  expect(quarterOf(at, { x: 0, z: -9 })).toBe('north');
  expect(quarterOf(at, { x: 9, z: -9 })).toBe('north-east');
  expect(quarterOf(at, { x: 0, z: 9 })).toBe('south');
  expect(quarterOf(at, { x: -9, z: 0.5 })).toBe('west');
});

test('after the first rescues a quiet search gives the count and, again and again, a sign from far off with its direction', async () => {
  const w = (world = await loadLevel('L5', 1)),
    mission = w.systems.missions!,
    s = mission.state.l5!,
    player = w.entities.get(1)!;
  w.systems.combat!.damage.god = true;
  for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
  s.phase = 'search';
  s.searchAt = w.tick;
  const said: { id: string; at: number }[] = [];
  w.events.on('dialogue.line', e => {
    if (e.type === 'dialogue.line' && e.id.startsWith('L5.far.')) said.push({ id: e.id, at: w.tick });
  });
  const objective = () => presentationOf(w).objective?.text?.(mission, 'Look for anyone still alive');
  const stand = (x: number, z: number) => {
    Object.assign(player.transform, { x, z });
    w.physics.playerBody!.setTranslation(player.transform, true);
  };
  for (let i = 0; i < 60 * (farCallTuning.quietS + 5); i++) w.update();
  // The first two have a marker: no hint is needed.
  expect(said).toEqual([]);
  for (const key of l5.firstRescue.route) {
    const ring = mission.def.anchors[`l5-ring-${key}`];
    for (let i = 0; i < 60 * 12 && (i < 30 || s.survivors.find(r => r.key === key)!.status === 'hidden'); i++) {
      if (s.survivors.find(r => r.key === key)!.status === 'hidden') stand(ring.x + 1, ring.z + 0.5);
      w.update();
    }
  }
  expect(objective()).toContain('2 of 5 found');
  const from = w.tick,
    spot = { ...player.transform };
  for (let i = 0; i < 60 * (farCallTuning.quietS + 2 * farCallTuning.everyS + 8); i++) {
    for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
    stand(spot.x, spot.z);
    w.update();
  }
  expect(said.length).toBeGreaterThanOrEqual(2);
  expect((said[0].at - from) / 60).toBeLessThan(farCallTuning.quietS + 10);
  // The nearest one who is still hidden, and the way to him as it is from here.
  const left = s.survivors
    .filter(r => r.status === 'hidden')
    .map(r => ({ key: r.key, ...mission.def.anchors[`l5-ring-${r.key}`] }))
    .sort((a, b) => Math.hypot(a.x - spot.x, a.z - spot.z) - Math.hypot(b.x - spot.x, b.z - spot.z))[0];
  expect(said[0].id).toBe(`L5.far.${left.key}.${quarterOf(spot, left)}`);
  expect(levelFiveDialogue[said[0].id]).toBe(farCallLines[said[0].id]);
}, 180_000);
