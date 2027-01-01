// PO 2026-12-16: one short end-of-level stat card for every level (infected, survivors saved, civilians lost, deaths, time).
import { describe, expect, it } from 'vitest';
import { levelPackages } from '../../src/sim/level/levelRegistry';
import { formatResultTime, missionResultStats, resultStatRows } from '../../src/presentation/resultStats';
import type { Mission } from '../../src/sim/missions/Mission';
import type { MissionResult } from '../../src/sim/missions/types';
import type { LevelPackage } from '../../src/sim/level/level';

const result: MissionResult = { time: 421.4, kills: 3, knockdowns: 9, damage: 55, deaths: 2, rescued: 4, optionalObjectives: [] };

function fakeMission(level: LevelPackage, extra: Record<string, unknown> = {}): Mission {
  const world = { level, levelServices: {}, systems: { npcs: { civilians: { turns: 2, outbreak: { stats: { turned: 3 } } } } } };
  return { world, state: { result, phase: 'result', ...extra } } as unknown as Mission;
}

describe('end-of-level stats', () => {
  it('uses the same short set in the same order on every level', () => {
    const levels = levelPackages();
    expect(levels.length).toBe(10);
    for (const level of levels) {
      const group = [{ status: 'out' }, { status: 'dead' }, { status: 'turned' }, { status: 'out' }];
      const extra = level.id === 'L6' ? { l6: { survivors: group } } : level.id === 'L5' ? { l5: { survivors: group } } : {};
      const rows = missionResultStats(fakeMission(level, extra));
      expect(rows.map(row => row.key), level.id).toEqual(['infected', 'saved', 'lost', 'deaths', 'time']);
      expect(rows.length, level.id).toBeLessThanOrEqual(5);
      expect(Object.fromEntries(rows.map(row => [row.key, row.value])), level.id).toEqual({
        infected: '12',
        saved: level.id === 'L5' || level.id === 'L6' ? '4 of 4' : '4',
        // L5 to L8 count their own group (here only L5 and L6 have one); every other level the pedestrians who turned.
        lost: level.id === 'L5' || level.id === 'L6' ? '2' : '5',
        deaths: '2',
        time: '7:01',
      });
    }
  });
  it('shows Survivors saved only on rescue levels or when she freed someone (PO 2026-12-17)', () => {
    const none = { ...result, rescued: 0 };
    for (const level of levelPackages()) {
      const group = [{ status: 'out' }];
      const extra = level.id === 'L6' ? { l6: { survivors: group } } : level.id === 'L5' ? { l5: { survivors: group } } : {};
      const mission = fakeMission(level, extra) as unknown as { state: { result: MissionResult } };
      mission.state.result = none;
      const saved = missionResultStats(mission as unknown as Mission).find(row => row.key === 'saved')?.value;
      const expected = level.id === 'L5' || level.id === 'L6' ? '0 of 1' : level.id === 'L7' || level.id === 'L8' ? '0' : undefined;
      expect(saved, level.id).toBe(expected);
    }
  });
  it('hides a row a level marks as not applying and shows nothing before a result', () => {
    expect(resultStatRows(result, { lost: 1 }, { saved: null }).map(row => row.key)).toEqual(['infected', 'lost', 'deaths', 'time']);
    expect(resultStatRows(result, { lost: 1 }, { lost: 0 }).find(row => row.key === 'lost')?.value).toBe('0');
    const empty = { world: { level: null, systems: {} }, state: { result: null } } as unknown as Mission;
    expect(missionResultStats(empty)).toEqual([]);
  });
  it('formats time as m:ss', () => {
    expect(formatResultTime(0)).toBe('0:00');
    expect(formatResultTime(59.6)).toBe('1:00');
    expect(formatResultTime(3725)).toBe('1:02:05');
  });
});
