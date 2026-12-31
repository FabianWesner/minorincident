import { Vector3, type PerspectiveCamera } from 'three';
import type { SimWorld } from '../../sim/root/SimWorld';
import { style } from '../dom';
import { interactionPromptPosition, type PromptRect } from '../promptPosition';
import { coversFace, figureRects, hudPanels, panelRects } from './panelRects';

/** Room for them to walk on, and for her once the line has had to give way to her. */
const roomPx = 36,
  herRoomPx = 90;
/** She may pass under a line. Only when it hides her for longer than this does it go, once. */
const coveredTicks = 60;
const glide = 'translate .45s ease-in-out';

/** How long a line has stood over her, and whether it has gone aside already. */
export class CaptionHold {
  private since?: number;
  private moved = false;
  start(): void {
    this.since = undefined;
    this.moved = false;
  }
  /** True for the one time it has to go. */
  gives(tick: number, covered: boolean): boolean {
    if (!covered || this.moved) this.since = undefined;
    else if (this.since === undefined || tick < this.since) this.since = tick;
    this.moved ||= this.since !== undefined && tick - this.since > coveredTicks;
    return this.moved && this.since !== undefined;
  }
}

/** Before a lens at her height a line stands beside her. She changes sides with every turn; the line does not. */
export class CaptionSide {
  private words = '';
  private left = false;
  private readonly hold = new CaptionHold();
  of(tick: number, words: string, left: boolean): boolean {
    const fresh = !words || words !== this.words;
    this.words = words;
    if (fresh) this.hold.start();
    if (fresh || this.hold.gives(tick, left !== this.left)) this.left = left;
    return this.left;
  }
}

const grown = (rects: readonly PromptRect[], by: number): PromptRect[] =>
  rects.map(r => ({ left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by }));

/** Seen from above, a message comes up beside the faces in the picture, in its usual place or the nearest free one in the lower
 * half. There it stays until it ends: a line that wanders cannot be read. */
export class CaptionPlace {
  private words = '';
  private readonly by = { x: 0, y: 0 };
  private readonly hold = new CaptionHold();
  private readonly point = new Vector3();
  constructor(private readonly caption: HTMLElement) {}
  /** True when it has moved. `free`: nobody else decides where it stands. */
  update(world: SimWorld, camera: PerspectiveCamera, free: boolean): boolean {
    const { caption, by, hold } = this,
      words = free && !caption.hidden ? `${caption.textContent}:${innerWidth}:${innerHeight}` : '',
      fresh = words !== this.words;
    if (!words && !fresh) return false;
    this.words = words;
    if (fresh) {
      style(caption, 'transition', '');
      if (by.x || by.y) this.move(0, 0);
      hold.start();
    }
    if (!words) return fresh;
    const { left: x, top: y, width, height } = caption.getBoundingClientRect(),
      size = { width, height },
      people = figureRects(world, this.project(camera), innerWidth, innerHeight, fresh ? undefined : 1),
      covered = coversFace({ x, y }, size, people);
    if (!(fresh ? covered : hold.gives(world.tick, covered))) return fresh;
    const view: PromptRect = { left: 0, top: innerHeight / 2, right: innerWidth, bottom: innerHeight },
      panels = panelRects(document.querySelectorAll<HTMLElement>(hudPanels)),
      to = interactionPromptPosition({ x: x - by.x, y: y - by.y }, size, view, [...panels, ...grown(people, fresh ? roomPx : herRoomPx)]);
    if (!fresh) style(caption, 'transition', glide);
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
