import { describe, expect, it } from 'vitest';
import { aggregate, flags, sampleTicks, type ProbeEvent, type Sample } from '../../tools/headless/qa/metrics';

const base: Omit<Sample, 'tick' | 'section'> = {
  x: 0,
  z: 0,
  dead: false,
  waiting: false,
  driving: false,
  nearestEnemy: 5,
  followers: 0,
  farFollowers: 0,
  dog: null,
};
/** `seconds` of samples in one section, moving 1 m per sample unless `still`. */
function stretch(section: string, fromTick: number, seconds: number, over: Partial<Sample> = {}, still = false): Sample[] {
  const n = (seconds * 60) / sampleTicks;
  return Array.from({ length: n }, (_, i) => ({
    ...base,
    section,
    tick: fromTick + i * sampleTicks,
    x: still ? 0 : fromTick + i,
    ...over,
  }));
}

describe('headless QA metrics', () => {
  it('assigns events to the section of the latest sample and counts distinct attackers', () => {
    const samples = [...stretch('a', 0, 10), ...stretch('b', 600, 10)];
    const events: ProbeEvent[] = [
      { tick: 30, kind: 'attack', source: 7, onPlayer: true },
      { tick: 40, kind: 'attack', source: 7, onPlayer: true },
      { tick: 50, kind: 'hit', source: 7 },
      { tick: 50, kind: 'damage', amount: 12.4 },
      { tick: 700, kind: 'attack', source: 8, onPlayer: false },
      { tick: 900, kind: 'death' },
      { tick: 901, kind: 'failed', reason: 'escort-lost' },
    ];
    const [a, b] = aggregate(samples, events);
    expect(a).toMatchObject({ section: 'a', seconds: 10, attackStarts: 2, threats: 1, hitsTaken: 1, attackers: 1, damage: 12 });
    expect(b).toMatchObject({ section: 'b', followerAttacks: 1, deaths: 1, failures: ['escort-lost'] });
  });

  it('measures quiet stretches and flags boring and harmless sections', () => {
    const samples = stretch('walk', 0, 60, { nearestEnemy: Infinity });
    const [m] = aggregate(samples, []);
    expect(m.longestQuiet).toBe(60);
    expect(flags([m]).map(f => f.kind)).toEqual(['boring', 'harmless']);
    // Scripted sections (cinematics) are never boring.
    expect(flags([m], new Set(['walk']))).toEqual([]);
  });

  it('counts stuck time only when standing still is not excused', () => {
    const stuck = aggregate(stretch('s', 0, 20, {}, true), [])[0];
    expect(stuck.stuckSeconds).toBeGreaterThanOrEqual(15);
    expect(flags([stuck]).some(f => f.kind === 'stuck')).toBe(true);
    // In a ring, fighting (enemy within 4 m) or driving: not stuck.
    expect(aggregate(stretch('s', 0, 20, { waiting: true }, true), [])[0].stuckSeconds).toBe(0);
    expect(aggregate(stretch('s', 0, 20, { nearestEnemy: 2 }, true), [])[0].stuckSeconds).toBe(0);
    expect(aggregate(stretch('s', 0, 20, { driving: true }, true), [])[0].stuckSeconds).toBe(0);
  });

  it('flags lost and far followers', () => {
    const samples = [
      ...stretch('escort', 0, 20, { followers: 10, followerDeaths: 0 }),
      ...stretch('escort', 1200, 40, { followers: 6, farFollowers: 1, followerDeaths: 3 }),
    ];
    const [m] = aggregate(samples, []);
    expect(m).toMatchObject({ followersIn: 10, followersOut: 6, followersDied: 3, longestFar: 40 });
    // Boarding a bus (followers leave the count) is not a loss.
    const [boarded] = aggregate(
      [...stretch('board', 0, 10, { followers: 10, followerDeaths: 0 }), ...stretch('board', 600, 10, { followers: 0, followerDeaths: 0 })],
      [],
    );
    expect(flags([boarded]).some(f => f.kind === 'follower-lost')).toBe(false);
    expect(
      flags([m])
        .map(f => f.kind)
        .filter(k => k.startsWith('follower')),
    ).toEqual(['follower-lost', 'follower-far']);
  });
});

describe('headless QA hazard metrics', () => {
  it('sums hazard damage per section and flags 100 HP or more', () => {
    const [m] = aggregate(stretch('hide', 0, 10), [
      { tick: 60, kind: 'hazard', amount: 35, source: 'hazard.fire (-6, 31)' },
      { tick: 120, kind: 'hazard', amount: 35, source: 'hazard.fire (-6, 31)' },
      { tick: 180, kind: 'hazard', amount: 35, source: 'hazard.fire (-6, 31)' },
    ]);
    expect(m).toMatchObject({ hazardDamage: 105, hazards: ['hazard.fire (-6, 31)'], hitsTaken: 0 });
    expect(flags([m]).map(f => f.kind)).toContain('hazard');
  });
});
