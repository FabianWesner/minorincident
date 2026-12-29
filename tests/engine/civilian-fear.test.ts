import { expect, test } from 'vitest';
import { frightenedCivilian } from '../../src/render/npc/civilian/batch/CivilianRoutine';
import { levelConfig } from '../../src/presentation/levelPresentation';
import { preset } from '../../src/sim/progression/Campaign';
import { loadLevel } from '../../tools/sim-runner/load';

test('followers react to the breach even if still calm, and direct danger outlasts the alarm', async () => {
  const w = await loadLevel('L6', 1, preset('L6-default'), 0, { quality: 'low' });
  try {
    const alarm = (states: Record<string, boolean>) => levelConfig(w.level).crowd.civilianAlarm!({ ...w.systems.missions!.state, states });
    const follower = [...w.entities.values()].find(e => e.civilian?.survivor && !e.civilian.ally)!.civilian!;
    expect(frightenedCivilian(follower, 10, alarm({}))).toBe(false);
    expect(frightenedCivilian(follower, 10, alarm({ breached: true }))).toBe(true);
    const safe = alarm({ breached: true, exited: true });
    expect(frightenedCivilian({ ...follower, dangerUntil: 20 }, 19, safe)).toBe(true);
    expect(frightenedCivilian({ ...follower, dangerUntil: 20 }, 20, safe)).toBe(false);
    for (const state of ['flee', 'alarmed', 'hide', 'grabbed', 'bitten'] as const)
      expect(frightenedCivilian({ ...follower, state }, 30, false)).toBe(true);
  } finally {
    w.dispose();
  }
});
