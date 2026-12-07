import type { SimWorld } from '../../root/SimWorld';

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
  world.events.emit({ type: 'story.say', tick: at, id, text, position: atPosition });
  return bubble;
}
