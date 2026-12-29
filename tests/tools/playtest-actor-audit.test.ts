import { expect, test, vi } from 'vitest';
import { createActorAudit } from '../../tools/playtest/actor-audit';
import type { Eyes } from '../../tools/playtest/eyes';

test('a freeze needs consecutive observations of the nearby infected, including after a retry', async () => {
  const issue = vi.fn();
  const audit = createActorAudit(issue);
  const enemy = { id: 108, d: 6, state: 'chase', moving: false, attacking: false };
  const sample = (tick: number, enemies = [enemy]) => audit.sample({ tick, enemies, allies: [] } as unknown as Eyes);
  for (let i = 0; i < 30; i++) await sample(i * 8);
  await sample(241, []);
  await sample(4371);
  expect(issue).not.toHaveBeenCalled();
  for (let i = 1; i <= 30; i++) await sample(4371 + i * 8);
  expect(issue).toHaveBeenCalledWith('P2', 'enemy-frozen', expect.stringContaining('4.0 s'));
  audit.reset();
  for (let i = 0; i <= 15; i++) await sample(i * 20);
  expect(issue).toHaveBeenLastCalledWith('P2', 'enemy-frozen', expect.stringContaining('5.0 s'));
});
