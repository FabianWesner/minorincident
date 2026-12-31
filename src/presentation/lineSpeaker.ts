import type { SimWorld } from '../sim/root/SimWorld';
import { presentationOf } from './levelPresentation';

/** Who in the game says these words now: the figure of the story bubble or of the subtitle. A radio line has nobody; the courier has no voice. */
export function lineSpeaker(world: SimWorld, text: string): number | undefined {
  const { story } = presentationOf(world),
    say = story?.bubble?.(world);
  if (say?.text === text) return say.id > 1 ? say.id : undefined;
  const subtitle = world.systems.missions?.state.subtitle;
  if (!story?.speaking || subtitle?.text !== text || subtitle.until <= world.tick) return undefined;
  for (const e of world.entities.iterate()) if (e.id !== 1 && (e.civilian || e.escort) && story.speaking(world, e.id)) return e.id;
  return undefined;
}
