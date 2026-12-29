import type { SimWorld } from '../../root/SimWorld';
import { TICKS_PER_SECOND as TICKS } from '../../../core/maths';

/** Reading time of one spoken line: at least 2.5 s, else 1 s plus 70 ms per character (PO 2026-12-16: a bubble must stay readable). */
export const readingTicks = (text: string): number => Math.ceil(Math.max(2.5, 1 + 0.07 * [...text].length) * TICKS);

/** Build the checkpointed speech record and its matching presentation event from one tick and speaker position. */
export function speechBubble(
  world: SimWorld,
  speakerId: number,
  text: string,
  at: number,
  until: number,
  position?: { x: number; z: number; y?: number },
  id = speakerId,
) {
  const speaker = world.entities.get(speakerId);
  if (!speaker) return undefined;
  const atPosition = position ?? { x: speaker.transform.x, z: speaker.transform.z };
  const bubble = { id, text, at, until };
  return { bubble, event: { type: 'story.say' as const, tick: at, id, text, position: atPosition } };
}
