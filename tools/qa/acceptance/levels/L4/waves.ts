import { breachLeg } from '../../../../../src/levels/L4/actorState';
import { l4BreachApproaches, l4Emergence } from '../../../../../src/levels/L4/data';
import { l4BreachSite } from '../../../../../src/levels/L4/perimeter';
import type { L4State } from '../../../../../src/levels/L4/state';
import { resumeCursor, type WaveHookContext } from '../../../threat/waveHooks';

/** L4 wave admission hooks: route cohorts follow the authored breach and emergence queues. */
export function observeWaves(
  { world, identity, wave, findWave, add, cursors, edgeQueues }: WaveHookContext,
  war: L4State,
  tick: number,
): void {
  // A retry before the war restores the checkpoint's emergence log (war and collapse keep the live world on a death).
  resumeCursor(cursors, 'l4', war.emergedIds.length);
  for (const side of ['west', 'north', 'south'] as const) {
    const breach = war.breaches?.[side];
    if (!breach?.openAt) continue;
    const cohort = wave(`breach-${side}`, breach.openAt, 'L4 breach.openAt');
    const sites = (['west', 'north', 'south'] as const)
      .filter(s => war.breaches?.[s]?.openAt)
      .map(s => ({ side: s, centre: l4BreachSite(s).centre }));
    for (const e of world.systems.infected!.active) {
      const body = e.infected!;
      if (e.health.current <= 0 || e.hidden || breachLeg(e) !== 'outside' || !body.scripted) continue;
      const routed = sites
        .slice()
        .sort(
          (a, b) =>
            Math.hypot(body.scripted!.x - a.centre.x, body.scripted!.z - a.centre.z) -
            Math.hypot(body.scripted!.x - b.centre.x, body.scripted!.z - b.centre.z),
        )[0];
      if (routed?.side === side) add(cohort, e.id, `routed/${identity(e)}`);
    }
  }
  for (const id of war.emergedIds.slice(cursors.l4)) {
    const origin = war.origin[id],
      edge = l4Emergence[origin]?.edge;
    const queue = edgeQueues.get(edge);
    while (queue?.length && queue[0].remaining <= 0) queue.shift();
    if (queue?.length) {
      add(queue[0].wave, id, `${cursors.l4}/${id}/${tick}`);
      queue[0].remaining--;
    } else if (origin >= l4Emergence.length) {
      const side = l4BreachApproaches[origin - l4Emergence.length]?.side;
      const cohort = side && findWave(`breach-${side}`);
      if (cohort) add(cohort, id, `${cursors.l4}/${id}/${tick}`);
    }
    cursors.l4++;
  }
}

export const l4WaveHooks = {
  bind({ world, wave, edgeQueues }: WaveHookContext): void {
    world.events.on('l4.wave', event => {
      if (event.type !== 'l4.wave') return;
      const state = world.systems.missions!.state.l4!,
        key = `${state.phase}-${event.wave}@${event.tick}`;
      const cohort = wave(key, event.tick, 'l4.wave', event.count);
      for (const edge of event.edges) {
        const queue = edgeQueues.get(edge) ?? [],
          quota = Math.ceil(event.count / event.edges.length),
          existing = queue.reduce((total, entry) => total + entry.remaining, 0),
          opening = Math.max(0, state.pend[edge] - existing - quota);
        if (opening) queue.push({ wave: wave('opening-alarm', state.turnAt, 'L4 opening pending street cohorts'), remaining: opening });
        queue.push({ wave: cohort, remaining: quota });
        edgeQueues.set(edge, queue);
      }
    });
  },
  afterTick(context: WaveHookContext): void {
    const state = context.world.systems.missions!.state.l4;
    if (state) observeWaves(context, state, context.world.tick);
  },
};

import type { WavePolicy } from '../../../threat/waveHooks';
export const wavePolicy: WavePolicy = {
  hooks: l4WaveHooks,
  shared: false,
  acceptance: [
    { prefix: 'breach-', exact: false },
    { prefix: 'war-0@', exact: false },
  ],
};
