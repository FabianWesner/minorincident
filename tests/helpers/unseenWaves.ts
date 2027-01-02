import type { SimWorld } from '../../src/sim/root/SimWorld';

/** The corner search goes so far on foot from the place asked for (hiddenWays.ts). */
export const cornerWalkM = 60;
export interface UnseenArrival {
  id: number;
  pack: number;
  alpha: boolean;
  tick: number;
  asked: { x: number; z: number };
  /** Metres on foot from there to where he came into being; Infinity: no way. */
  walkM: number;
}
/** From now on notes everybody who comes by `requestUnseen`, with the place his own request asked for. */
export function followUnseen(world: SimWorld): UnseenArrival[] {
  const ai = world.systems.infected!,
    { director, infectedNav: nav } = ai,
    asked = new Map<object, { x: number; z: number }>(director.queue.filter(q => q.unseen).map(q => [q.options, { ...q.position }])),
    came: UnseenArrival[] = [];
  const onFoot = (from: { x: number; z: number }, to: { x: number; z: number }) => {
    const cells: number[] = [];
    if (!nav.path(nav.nearestCell(from.x, from.z, 0.45), nav.nearestCell(to.x, to.z, 0.45), cells, 1_000_000)) return Infinity;
    return cells.reduce((m, c, i) => (i ? m + Math.hypot(nav.x(c) - nav.x(cells[i - 1]), nav.z(c) - nav.z(cells[i - 1])) : 0), 0);
  };
  const request = director.requestUnseen.bind(director),
    spawn = ai.spawn.bind(ai);
  director.requestUnseen = (archetype, position, options) => {
    request(archetype, position, options);
    asked.set(director.queue.at(-1)!.options, { ...position });
  };
  ai.spawn = (archetype, position, options) => {
    const id = spawn(archetype, position, options),
      place = options && asked.get(options);
    if (place)
      came.push({
        id,
        pack: options.pack ?? 0,
        alpha: archetype === 'infected.alpha',
        tick: world.tick,
        asked: place,
        walkM: onFoot(place, position),
      });
    return id;
  };
  return came;
}
