import type { SimWorld } from '../../sim/root/SimWorld';
import type { PromptRect } from '../promptPosition';

/** The fixed panels of the HUD, its messages apart. */
export const hudPanels = '.hud-panel:not(.story-bubble),.hud-map,.hud-weather,.onboarding,.mission-toast,.checkpoint-toast,[data-input-hint],[data-testid=pause-button]';

/** What already stands on the screen, for whatever still looks for a place on it. */
export const panelRects = (panels: Iterable<HTMLElement | null>): PromptRect[] =>
  [...panels].flatMap(panel => {
    const box = panel?.getBoundingClientRect();
    return !panel || panel.hidden || !box!.width || !box!.height ? [] : [{ left: box!.left, top: box!.top, right: box!.right, bottom: box!.bottom }];
  });

/** Somebody's head is under the box: the upper half of what `figureRects` keeps free. */
export const coversFace = (at: { x: number; y: number }, size: { width: number; height: number }, people: readonly PromptRect[]): boolean =>
  people.some(r => at.x < r.right && at.x + size.width > r.left && at.y < (r.top + r.bottom) / 2 && at.y + size.height > r.top);

const feetM = 0.7,
  headM = 0.95;
/** Head and chest of everybody in the picture: a caption that belongs to nobody stands beside them. `project`: a place in the world in screen coordinates -1..1. `only`: this one alone. */
export function figureRects(
  world: { entities: Pick<SimWorld['entities'], 'iterate'> },
  project: (x: number, y: number, z: number) => readonly number[],
  width: number,
  height: number,
  only?: number,
): PromptRect[] {
  const rects: PromptRect[] = [];
  for (const e of world.entities.iterate()) {
    if ((only !== undefined && e.id !== only) || e.hidden || e.corpse || !(e.id === 1 || e.civilian || e.infected || e.companion)) continue;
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

/** Where a mark of the size of the arrow stands clear of the line `r` along the top edge. */
export function below(r: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'> | undefined, x: number, y: number): number {
  const over = !!r && r.right > r.left && x > r.left - 24 && x < r.right + 24 && y > r.top - 26 && y < r.bottom + 26;
  return over ? r.bottom + 26 : y;
}
