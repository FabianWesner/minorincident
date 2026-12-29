/** Owns the level's performance scene metadata and stress-fixture setup. */
import type { PerformanceFixture } from '../../sim/level/performanceFixture';
export const performanceScenes: readonly PerformanceFixture[] = [
  { id: 'perf-l6-mainstreet', level: 'L6', spot: 'D-SUBWAY/W0/l6-shelter-calm', district: 'D-SUBWAY', anchor: 'player-start' },
];
