import { Vector3, type PerspectiveCamera } from 'three';
import type { SimWorld } from '../../sim/root/SimWorld';
import { style } from '../dom';
import { interactionPromptPosition, type PromptRect } from '../promptPosition';
import { coversFace, figureRects, hudPanels, panelRects } from './panelRects';

const everyTicks = 6,
  /** Room for them to walk on before it has to move again. */
  roomPx = 36;

/** Seen from above, a message moves out of its usual place when somebody's face gets under it, to the nearest free one in the
 * lower half of the picture, and stays there until the next message. */
export class CaptionPlace {
  private words = '';
  private tick = -1;
  private readonly by = { x: 0, y: 0 };
  private readonly point = new Vector3();
  constructor(private readonly caption: HTMLElement) {}
  /** True when it has moved. `free`: nobody else decides where it stands. */
  update(world: SimWorld, camera: PerspectiveCamera, free: boolean): boolean {
    const { caption, by } = this,
      words = free && !caption.hidden ? `${caption.textContent}:${innerWidth}:${innerHeight}` : '',
      fresh = words !== this.words;
    if (!fresh && (!words || (world.tick >= this.tick && world.tick < this.tick + everyTicks))) return false;
    this.words = words;
    this.tick = world.tick;
    if (fresh && (by.x || by.y)) this.move(0, 0);
    if (!words) return fresh;
    const people = figureRects(world, this.project(camera), innerWidth, innerHeight),
      { left: x, top: y, width, height } = caption.getBoundingClientRect(),
      size = { width, height };
    if (!coversFace({ x, y }, size, people)) return fresh;
    const view: PromptRect = { left: 0, top: innerHeight / 2, right: innerWidth, bottom: innerHeight },
      room = people.map(r => ({ left: r.left - roomPx, top: r.top - roomPx, right: r.right + roomPx, bottom: r.bottom + roomPx })),
      to = interactionPromptPosition({ x: x - by.x, y: y - by.y }, size, view, [...panelRects(document.querySelectorAll<HTMLElement>(hudPanels)), ...room]);
    this.move(Math.round(to.x - x + by.x), Math.round(to.y - y + by.y));
    return true;
  }
  private project(camera: PerspectiveCamera) {
    return (x: number, y: number, z: number) => this.point.set(x, y, z).project(camera).toArray();
  }
  private move(x: number, y: number): void {
    Object.assign(this.by, { x, y });
    style(this.caption, 'translate', x || y ? `${x}px ${y}px` : '');
  }
}
