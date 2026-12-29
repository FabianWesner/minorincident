import { describe, expect, it } from 'vitest';
import { NavGrid } from '../../../src/sim/nav/NavGrid';
import { setArenaBoss, type L8ArenaBoss } from '../../../src/levels/L8/actorState';
// census first: it loads the level registry, which constructs the L8 probe (import cycle otherwise).
import { PathProbe } from '../../../tools/qa/accept/census';
import { L8Probe } from '../../../tools/qa/acceptance/levels/L8/probe';
import type { EntitySnapshot } from '../../../src/sim/world/types';

/** Orchestrator decision 2026-12-14 (g-l8-globals round 6): a flamingo in flight is airborne (no ground path), so the
 * bounded L8-06 census skips it like a climbing monkey; a grounded flamingo still counts, and behind a fence it is
 * unreachable. */
const wall = (x: number, z: number, halfX: number, halfZ: number) => ({ x, z, y: 1, halfX, halfZ, halfY: 1 });
const courier = { x: 0.3, z: -13.4 };

function flamingo(boss: Partial<L8ArenaBoss> = {}): EntitySnapshot {
  const e = { id: 53, transform: { x: -0.5, y: 0.7, z: -19.9 }, combat: { radius: 0.25 }, infected: {} } as unknown as EntitySnapshot;
  setArenaBoss(e, { arena: 'flamingo', slot: 3, engaged: true, exposedUntil: 0, readyAt: 0, ...boss });
  return e;
}
const flight = { start: 0, from: { x: -0.5, y: 0.82, z: -15.9 }, to: { x: 8.2, y: 0.82, z: -24.7 }, roof: false, flight: { ticks: 75, height: 3 } };

describe('L8-06 census and flamingo flights', () => {
  it('skips a flamingo in flight and nothing else', () => {
    const probe = new L8Probe();
    expect(probe.skipBoundedSample(flamingo({ traversal: flight }))).toBe(true);
    expect(probe.skipBoundedSample(flamingo())).toBe(false);
    // A monkey vault (a traversal without a flight arc) is still measured.
    expect(probe.skipBoundedSample(flamingo({ arena: 'monkey', traversal: { ...flight, flight: undefined } }))).toBe(false);
  });

  it('a grounded flamingo behind a fence still counts as unreachable', () => {
    // The pond's entry fence between the bird (inside) and her (outside), no gap.
    const fenced = new NavGrid({ width: 60, depth: 60 }, [wall(0, -18, 20, 0.3)], 0.65, { x: 0, z: -20 });
    const bird = flamingo();
    expect(new L8Probe().skipBoundedSample(bird)).toBe(false);
    expect(new PathProbe().query(fenced, bird, courier, 2.5)).toBe(false);
  });
});
