import { describe, expect, it } from 'vitest';
import { characterOf, feelingsOf } from '../../src/sim/character/character';
import { AgentKeys } from '../../src/sim/world/AgentKeys';
import type { EntitySnapshot } from '../../src/sim/world/types';

const body = (id: number) => ({ id }) as EntitySnapshot;

describe('character', () => {
  it('is kept when a person turns, and differs between people', () => {
    const keys = new AgentKeys(),
      people = Array.from({ length: 400 }, (_, i) => body(i + 1));
    for (const e of people) keys.assign(e, 'civilian', 7);
    const before = people.map(characterOf);
    for (const e of people) keys.assign(e, 'infected', 7, true);
    expect(people.map(characterOf)).toEqual(before);
    for (const trait of ['courage', 'temper', 'company', 'wits', 'expression'] as const) {
      const all = before.map(c => c[trait]);
      expect(all.every(v => v >= 0 && v < 1)).toBe(true);
      // Both ends exist in a street of 400, most are in between.
      expect(all.filter(v => v < 0.25).length).toBeGreaterThan(20);
      expect(all.filter(v => v > 0.75).length).toBeGreaterThan(20);
      expect(all.filter(v => v >= 0.25 && v <= 0.75).length).toBeGreaterThan(240);
    }
  });
  it('starts calm', () => expect(feelingsOf(body(1))).toMatchObject({ fear: 0, anger: 0, resolve: 0 }));
});
