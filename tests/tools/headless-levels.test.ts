// Every campaign level loads in the headless game (tools/headless) and answers agent input: a short scripted run per
// level (walk toward the objective, tap E, attack the nearest threat) must tick, observe an objective and keep the
// courier alive. The full playthroughs are `npm run play:headless -- run --levels all` (docs: tools/headless/README.md).
import { afterAll, expect, test } from 'vitest';
import { levelIds } from '../../src/sim/level/level';
import { HeadlessGame } from '../../tools/headless/session';

const game = new HeadlessGame();
afterAll(() => game.dispose());

test.each([...levelIds])(
  '%s plays headless from its start',
  async level => {
    const start = await game.load({ level, seed: 1 });
    expect(start.level).toBe(level);
    expect(start.player).not.toBeNull();
    let o = start;
    for (let i = 0; i < 10; i++) {
      const threat = o.actors.find(a => a.role === 'enemy' && a.d < 6);
      o = game.step(
        threat ? { aim: threat, attack: true } : { ...(o.objective?.target ? { moveTo: o.objective.target } : {}), interact: i % 3 === 0 },
        12,
      );
    }
    expect(o.tick).toBeGreaterThan(start.tick);
    expect(['playing', 'cinematic', 'result', 'progression']).toContain(o.phase);
    expect(o.player!.dead).toBe(false);
    // Something told the player what to do: an objective line, a briefing/dialogue line or a cinematic.
    const told = o.objective !== null || start.objective !== null || o.phase === 'cinematic' || o.events.some(e => e.e === 'dialogue.line');
    expect(told).toBe(true);
  },
  60_000,
);
