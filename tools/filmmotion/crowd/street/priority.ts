import type { EntitySnapshot } from '../../../../src/sim/world/types';

type Jump = { who: string; distance: number; wait?: number };
export function priority(later: string[], ready: Set<string>) {
  const queue = [...later];
  const jumps: Jump[] = [];
  const misses = new Set<string>();
  const pending = new Map<string, { event: Jump; start: number }>();
  function next(entities: Iterable<EntitySnapshot>, here: { x: number; z: number }, file: (e: EntitySnapshot) => string | undefined, wanted: readonly string[] = []) {
    const called = wanted.find(who => queue.includes(who));
    if (called) return queue.splice(queue.indexOf(called), 1)[0];
    let best = 64;
    let index = 0;
    for (const e of entities) {
      const distance = Math.hypot(e.transform.x - here.x, e.transform.z - here.z);
      if (distance >= best) continue;
      const who = file(e);
      if (!who || ready.has(who)) continue;
      const i = queue.indexOf(who);
      if (i < 0) continue;
      best = distance;
      index = i;
    }
    const [who] = queue.splice(index, 1);
    if (index) {
      const event = { who, distance: best };
      jumps.push(event);
      pending.set(who, { event, start: performance.now() });
    }
    return who;
  }
  function complete(who: string) {
    ready.add(who);
    const jump = pending.get(who);
    if (jump) jump.event.wait = performance.now() - jump.start;
    pending.delete(who);
  }
  function admitted(who: string) {
    if (ready.has(who)) return true;
    if (!misses.has(who)) console.warn('[film] late stock inside admission radius', who);
    misses.add(who);
    return false;
  }
  return { next, complete, jumps, misses, admitted };
}
