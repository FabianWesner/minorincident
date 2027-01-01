/**
 * The machine gun over the counter. The quartermaster takes it from the desk and holds it out, she steps up and takes it: that
 * is a story beat of its own (`story()`), and only when she has it does the game give it to her and the alarm go off.
 */
import { l4 } from '../data';
import { ticks } from '../../../core/maths';
import { dHypot } from '../../../core/deterministicMath';
import { emptyInput } from '../../../core/InputFrame';
import { deriveStoryLock } from '../../../sim/level/worldFlags';
import type { LevelFourWar } from '../LevelFourWar';

export const issuing = (s: { issueAt: number; gunAt: number }): boolean => !!s.issueAt && !s.gunAt;

export function updateIssue(war: LevelFourWar): void {
  const { s, world, mission } = war,
    step = mission.state.steps.quartermaster;
  if (step?.status !== 'active' || world.entities.get(1)!.health.current <= 0) return;
  const reports = mission.interactStepInRange()?.id === 'quartermaster' && world.inputFrame.interact;
  if (!s.issueAt && !reports && step.interaction < ticks(l4.calm.issueS)) return;
  if (!s.issueAt) {
    s.issueAt = world.tick;
    deriveStoryLock(world);
  }
  if (world.tick - s.issueAt === ticks(l4.calm.saysS)) mission.radio('L4.gun');
  if (world.tick - s.issueAt >= ticks(l4.calm.handOverS)) {
    mission.completeObjective('quartermaster');
    deriveStoryLock(world);
    return;
  }
  // The last steps to the counter are hers too.
  const { x, z } = world.entities.get(1)!.transform,
    [cx, cz] = l4.calm.counter,
    far = dHypot(cx - x, cz - z),
    input = emptyInput();
  if (far > 0.08) input.move = { x: (cx - x) / Math.max(far, 0.6), z: (cz - z) / Math.max(far, 0.6) };
  if (world.storyLock) world.storyLock.scripted = input;
}
