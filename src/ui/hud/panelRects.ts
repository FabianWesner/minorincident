import type { SimWorld } from '../../sim/root/SimWorld';
import type { PromptRect } from '../promptPosition';

/** What already stands on the screen, for whatever still looks for a place on it. */
export const panelRects = (panels: Iterable<HTMLElement | null>): PromptRect[] =>
  [...panels].flatMap(panel => {
    const box = panel?.getBoundingClientRect();
    return !panel || panel.hidden || !box!.width || !box!.height ? [] : [{ left: box!.left, top: box!.top, right: box!.right, bottom: box!.bottom }];
  });

const feetM = 0.7,
  headM = 0.95;
/** Head and chest of everybody in the picture: a caption that belongs to nobody stands beside them. `project`: a place in the world in screen coordinates -1..1. */
export function figureRects(
  world: { entities: Pick<SimWorld['entities'], 'iterate'> },
  project: (x: number, y: number, z: number) => readonly number[],
  width: number,
  height: number,
): PromptRect[] {
  const rects: PromptRect[] = [];
  for (const e of world.entities.iterate()) {
    if (e.hidden || e.corpse || !(e.id === 1 || e.civilian || e.infected || e.companion)) continue;
    const { x, y, z } = e.transform,
      top = project(x, y + headM, z),
      foot = project(x, y - feetM, z);
    if (top[2] > 1 || Math.abs(top[0]) > 1.1 || top[1] < -1 || foot[1] > 1) continue;
    const px = ((top[0] + 1) * width) / 2,
      from = ((1 - top[1]) * height) / 2,
      tall = ((1 - foot[1]) * height) / 2 - from;
    rects.push({ left: px - tall * 0.2, right: px + tall * 0.2, top: from, bottom: from + tall * 0.6 });
  }
  return rects;
}
