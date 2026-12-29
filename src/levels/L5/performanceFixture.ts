/** Owns the level's performance scene metadata and stress-fixture setup. */
import type { PerformanceFixture } from '../../sim/level/performanceFixture';
export const performanceScenes: readonly PerformanceFixture[] = [
  { id: 'perf-l5-aftermath', level: 'L5', spot: 'D-FAIR/W5/pair-plaza', district: 'D-FAIR', preservePose: true },
];
