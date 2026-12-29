/* eslint-disable @typescript-eslint/no-explicit-any -- one-off diagnostic script (r26-l8follow), not shipped */
// Usage: node --import tsx/esm tools/qa/acceptance/levels/L8/boarding-queue.ts [seed] [fromS] [toS]  -- who blocks the L8 boarding queue
import { loadLevel } from '../../../../sim-runner/load';
import { followFrustum } from '../../frustum';
import { LevelEightBot } from '../../../../../src/debug/bot/levels/L8/bot';
import { preset } from '../../../../../src/sim/progression/Campaign';
const seed = Number(process.argv[2] ?? 1),
  from = Number(process.argv[3] ?? 0),
  to = Number(process.argv[4] ?? 1200);
const campaign: any = preset('L8-default' as any);
campaign.seed = seed;
campaign.settings.quality = 'low';
const w: any = await loadLevel('L8', seed, campaign, 0, { quality: 'low' } as any);
const bot: any = new LevelEightBot(w, 'complete');
const zoo = w.systems.missions.controller.level;
const player = w.entities.get(1);
const lastPhases = new Map<string, number>();
let tracked = 0,
  movedAt = 0,
  longest = 0,
  at = { x: 0, z: 0 };

for (let i = 0; i < to * 60 && !bot.finished; i++) {
  followFrustum(w);
  w.applyInput(bot.sample(), 'keyboard');
  w.update();
  if (zoo.state.arenas.every((a: any) => a.phase === 3)) {
    const car = w.entities.get(zoo.state.carId)?.vehicle;
    const headId = zoo.passengers().find((id: number) => !car?.passengers?.some((p: any) => p.id === id && p.phase === 'seated')) ?? 0;
    const head = w.entities.get(headId);
    if (headId !== tracked || (head && Math.hypot(head.transform.x - at.x, head.transform.z - at.z) > 0.1)) {
      if (tracked) {
        const span = w.tick - movedAt;
        if (span > longest) {
          longest = span;
          console.log('HEAD_STALL', seed, tracked, movedAt, w.tick, span / 60, at.x, at.z);
        }
      }
      tracked = headId;
      movedAt = w.tick;
      if (head) at = { x: head.transform.x, z: head.transform.z };
    }
  }
  for (const arena of zoo.state.arenas) {
    if (lastPhases.get(arena.id) !== arena.phase) {
      console.log('ARENA', seed, w.tick, arena.id, arena.phase, 'player', player.transform.x, player.transform.z);
      lastPhases.set(arena.id, arena.phase);
    }
  }
  if (i >= from * 60 && i % (6 * 60) === 0) {
    const zebra = zoo.state.arenas.find((a: any) => a.id === 'zebra');
    const carrier = w.entities.get(zebra?.carrier);
    if (carrier && zebra.phase === 0)
      console.log('CARRIER', seed, w.tick, carrier.id, carrier.transform.x, carrier.transform.z, carrier.infected?.state);
    const door = w.systems.vehicles.passengerDoor(zoo.state.carId),
      seated = new Set(
        (w.entities.get(zoo.state.carId).vehicle.passengers ?? []).filter((p: any) => p.phase === 'seated').map((p: any) => p.id),
      );
    const queue = zoo.passengers().filter((id: number) => !seated.has(id));
    const head = w.entities.get(queue[0]);
    console.log(
      `t=${(i / 60) | 0} boarding=${zoo.boarding()} door=${door.x.toFixed(0)},${door.z.toFixed(0)} queue=${queue.length} head=${queue[0]}@${head?.transform.x.toFixed(1)},${head?.transform.z.toFixed(1)} detour=${JSON.stringify(zoo.boardingDetours?.get(queue[0])?.path?.length)} stagger=${head?.combat?.staggerUntil - w.tick} state=${head?.civilian?.state}`,
    );
    if (head) {
      const near = [...w.entities.iterate()]
        .filter((e: any) => e.id !== head.id && Math.hypot(e.transform.x - head.transform.x, e.transform.z - head.transform.z) < 3)
        .map(
          (e: any) =>
            `${e.id}:${e.archetype}:${e.health.current > 0 ? 'live' : 'dead'}@${e.transform.x.toFixed(0)},${e.transform.z.toFixed(0)}`,
        );
      console.log('   near', near.join(' '));
    }
  }
}
process.exit(0);
