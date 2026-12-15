import { describe, expect, it, vi } from 'vitest';
import { setArenaBoss } from '../../../src/levels/L8/actorState';
import type { L8ArenaState, L8BossArenas } from '../../../src/levels/L8/L8BossArenas';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const start = vi.hoisted(() => vi.fn());
vi.mock('../../../src/levels/L8/arenas/moves', async original => ({
  ...(await original<typeof import('../../../src/levels/L8/arenas/moves')>()),
  start,
}));
const { beginCycle } = await import('../../../src/levels/L8/arenas/tactics');

/** g-l8-playtest (pre-deploy P2-4, 'Kill flamingos 7/8 · 1 left' for minutes): the last bird dived from its pad (11, -32)
 * at the courier at (8.9, -20.6) into the reed clump at (9.5, -23.5) every volley, stopped behind it and flew home; her
 * shots hit the reeds. A volley dive now needs scenery that lets the bird reach her (within its 1.1 m strike radius). */
function volley(sceneryClear: (length: number) => number) {
  start.mockClear();
  const courier = { id: 1, transform: { x: 8.9, y: 0.7, z: -20.6 } } as EntitySnapshot;
  const bird = {
    id: 50,
    transform: { x: 10.9, y: 0.7, z: -31.5, yaw: 0 },
    health: { current: 52, max: 170 },
    combat: { radius: 0.25 },
    infected: {},
  } as unknown as EntitySnapshot;
  setArenaBoss(bird, { arena: 'flamingo', slot: 0, engaged: true, exposedUntil: 0, readyAt: 0 });
  const arena = { id: 'flamingo', ids: [50], phase: 2 } as unknown as L8ArenaState;
  const arenas = {
    w: {
      tick: 1000,
      entities: { get: (id: number) => (id === 1 ? courier : id === 50 ? bird : undefined) },
      systems: { combat: { query: { visible: () => true } } },
      // Bodies on (courier at the far end): the lane's first half is free either way.
      solids: { sweep: (_e: unknown, _d: unknown, length: number, _r: number, _push: boolean, bodies: boolean) => (bodies ? length * 0.9 : sceneryClear(length)) },
    },
  } as unknown as L8BossArenas;
  beginCycle(arenas, bird, arena);
  return start.mock.calls.map(call => (call[1] as EntitySnapshot).id);
}

describe('L8 flamingo volley lanes', () => {
  it('dives on an open lane', () => {
    expect(volley(length => length)).toEqual([50]);
  });

  it('dives when scenery stops it within its strike radius of her', () => {
    expect(volley(length => length - 1)).toEqual([50]);
  });

  it('sits a volley out when scenery blocks the second half of its lane (it walks round instead)', () => {
    // The reed clump 7.8 m along an 11.1 m lane: the old first-half rule let it dive into the reeds.
    expect(volley(length => length * 0.7)).toEqual([]);
  });
});
