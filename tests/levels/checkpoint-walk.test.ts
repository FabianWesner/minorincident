import { expect, test } from 'vitest';
import { loadMission } from '../../tools/sim-runner/load';

// Reviews load checkpoints through the graph walk (`?checkpoint=`, headless --checkpoint). L6's tunnel, L7's street and L9's drive
// checkpoints are taken from positions, not objectives: they answered "Unknown checkpoint" / "No active objective" (scale-unify).
test.each(['L6', 'L7', 'L9'] as const)(
  '%s: every authored checkpoint loads through Mission.loadCheckpoint',
  async level => {
    const ids = (await loadMission(level, 1)).mission.def.checkpoints;
    const failed: string[] = [];
    for (const id of ids) {
      const { mission } = await loadMission(level, 1);
      try {
        mission.loadCheckpoint(id);
        if (mission.state.checkpoint !== id) failed.push(`${id}: at ${mission.state.checkpoint}`);
      } catch (error) {
        failed.push(`${id}: ${(error as Error).message}`);
      }
    }
    expect(failed).toEqual([]);
  },
  120_000,
);
