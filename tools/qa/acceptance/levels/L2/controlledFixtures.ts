import { batteries } from './batteries';
/** Owns controlled fixture cases and their stable receipt clauses. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { emptyInput } from '../../../../../src/core/InputFrame';
import { loadMission } from '../../../../sim-runner/load';
import { campaignTuning } from '../../../../../src/data/campaignTuning';
import { axeFixture } from './axeFixture';
import { type FixtureContext, type FixtureTasks } from '../fixtureContext';
export function fixtureTasks(context: FixtureContext): FixtureTasks {
  return {
    'runner-panic': runnerPanicTask(context),
    'ambush-visibility': ambushVisibilityTask(context),
    'axe-roundhouse': axeRoundhouseTask(context),
    'production-batteries': productionBatteriesTask(context),
  };
}

function runnerPanicTask(context: FixtureContext): FixtureTasks[string] {
  const { add, fixture } = context;
  return async () => {
    await fixture('pedestrian runner panic propagation', async () => {
      const cases = [];
      for (let index = 0; index < 4; index++) {
        const { world, mission } = await loadMission('L2', 1);
        try {
          const ids = mission.state.l2!.benchIds,
            runner = world.entities.get(ids[index])!;
          const outbreak = world.systems.npcs!.civilians.outbreak!;
          for (let tick = 0; tick < 30; tick++) {
            world.applyInput(emptyInput(), 'keyboard');
            world.update();
          }
          const p = runner.transform;
          outbreak.panic(runner, { x: p.x - Math.cos(p.yaw) * 5, z: p.z + Math.sin(p.yaw) * 5 });
          const exposed = new Map<number, { firstSeen: number; reacted: number | null }>();
          for (let tick = 0; tick < 600; tick++) {
            for (const id of ids) {
              const e = world.entities.get(id)!;
              if (
                id === runner.id ||
                exposed.has(id) ||
                e.civilian?.state !== 'calm' ||
                e.civilian.story ||
                !runner.motion ||
                runner.motion.speed < 2
              )
                continue;
              const dx = p.x - e.transform.x,
                dz = p.z - e.transform.z,
                distance = Math.hypot(dx, dz);
              const facing = (dx * Math.cos(e.transform.yaw) - dz * Math.sin(e.transform.yaw)) / (distance || 1);
              if (
                distance <= campaignTuning.civilians.noticeRangeM &&
                facing >= Math.cos((campaignTuning.civilians.noticeConeDeg * Math.PI) / 360) &&
                world.systems.combat!.query.visible(e.transform, p, runner.id) &&
                (!outbreak.blockers || outbreak.blockers.clear(e.transform, p))
              ) {
                exposed.set(id, { firstSeen: world.tick, reacted: null });
              }
            }
            world.applyInput(emptyInput(), 'keyboard');
            world.update();
            for (const [id, sample] of exposed)
              if (sample.reacted === null && world.entities.get(id)!.civilian!.state !== 'calm') sample.reacted = world.tick;
          }
          cases.push({ runner: runner.id, index, neighbors: [...exposed].map(([id, sample]) => ({ id, ...sample })) });
        } finally {
          world.dispose();
        }
      }
      const neighbors = cases.flatMap(c => c.neighbors);
      add(
        'L2-13',
        'native visible runner-to-calm pedestrian propagation',
        { cases, observedNeighbors: neighbors.length },
        'Existing calm neighbors with actual clear sight of a runner moving>=2m/s react by the next production perception poll (6 ticks); no injected actors or other panic stimulus',
        neighbors.length > 0 && neighbors.every(n => n.reacted !== null && n.reacted - n.firstSeen <= 6),
      );
    });
  };
}

function ambushVisibilityTask(context: FixtureContext): FixtureTasks[string] {
  const { tier, sourceHash, add, fixture } = context;
  return async () => {
    await fixture('rendered ambush visibility', () => {
      const path = 'docs/reports/fix55-a/L2-06-visibility.json';
      type Actor = { id: number; projectedBounds: number[][] };
      type Sample = { tick: number; afterS: number; actors: Actor[] };
      type Cell = {
        tier: string;
        zoom: number;
        backend: string;
        quality: string;
        doorsOpenAt: number;
        tick: number;
        afterS: number;
        actors: Actor[];
        samples: Sample[];
      };
      const evidence = existsSync(path)
        ? (JSON.parse(readFileSync(path, 'utf8')) as { sourceHash: string; toolSha256: string; rows: Cell[] })
        : null;
      const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
      const matches = evidence?.sourceHash === sourceHash && evidence.toolSha256 === sha('tools/qa/acceptance/levels/L2/visibility.ts');
      for (const zoom of [0.5, 1.5]) {
        const cell = evidence?.rows.find(row => row.tier === tier && row.zoom === zoom);
        const qualified =
          matches &&
          cell?.backend === 'webgl' &&
          cell.quality === tier &&
          cell.afterS === 0.5 &&
          cell.samples.length === 31 &&
          cell.samples.every((sample, i) => sample.tick === cell.doorsOpenAt + i && Math.abs(sample.afterS - i / 60) < 1e-9);
        const allOffscreen =
          qualified &&
          cell.actors.length > 0 &&
          cell.samples.every(sample =>
            sample.actors.every(
              actor =>
                actor.projectedBounds.length === 3 &&
                actor.projectedBounds.every(bounds => bounds.length === 2 && bounds.every(Number.isFinite) && bounds[0] <= bounds[1]) &&
                actor.projectedBounds.some(bounds => bounds[1] < -1 || bounds[0] > 1),
            ),
          );
        // A conservative body box outside a frustum plane proves absence.
        // Box overlap would require a pixel check; it cannot establish a PASS.
        add(
          'L2-06',
          `actual follow-camera first-half-second visibility at zoom${zoom}`,
          {
            qualified,
            allOffscreen,
            samples: cell?.samples.length,
            firstTick: cell?.samples[0]?.tick,
            lastTick: cell?.tick,
            path,
            sha256: evidence ? sha(path) : null,
          },
          'first ambush visible in actual camera within0.5s after doorsOpen',
          allOffscreen ? false : undefined,
        );
      }
    });
  };
}

function axeRoundhouseTask(context: FixtureContext): FixtureTasks[string] {
  const { add, fixture } = context;
  return async () => {
    await fixture('axe single and roundhouse', async () => {
      const cells = await axeFixture(),
        crowd = cells.find(cell => cell.count === 3)!;
      add(
        'L2-10',
        'axe single/roundhouse target selection',
        cells,
        'single swing with1–2 nearby; roundhouse hits all3',
        cells.every(cell =>
          cell.count < 3 ? cell.style === 'single' && cell.hitIds.length >= 1 : cell.style === 'roundhouse' && cell.hitIds.length === 3,
        ),
      );
      add(
        'L2-10',
        'axe measured roundhouse displacement',
        crowd.pushes,
        'each of3 targets pushed≥2 m',
        crowd.pushes.length === 3 && crowd.pushes.every(push => push.metres >= 2),
      );
    });
  };
}

function productionBatteriesTask(context: FixtureContext): FixtureTasks[string] {
  const { tier, add, fixture, result } = context;
  return () =>
    fixture('production input batteries', async () => {
      result.observations = {};
      await batteries(tier, add, result.observations);
    });
}
