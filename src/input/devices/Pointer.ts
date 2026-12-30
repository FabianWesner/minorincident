// Adapted from folio-2025 by Bruno Simon (MIT).
// Source: Inputs/Pointer.js, commit 41046b5.

/** Canvas-scoped mouse coordinates and buttons, with outside-canvas release. */
export class Pointer {
  x = 0;
  y = 0;
  valid = false;
  private readonly pressed = new Set<number>();
  onDelta?: (dx: number, dy: number) => void;
  /** The browser took the mouse back (its own Escape, another window) while the view still turns with it. */
  onLost?: () => void;
  private holding = false;
  constructor(
    private readonly element: HTMLElement,
    private readonly target: Window,
    private readonly activity: () => void,
    private readonly change: (token: string, held: boolean) => void,
  ) {}
  init(): void {
    this.element.tabIndex = 0;
    this.element.addEventListener('pointermove', this.move);
    this.element.addEventListener('pointerdown', this.move);
    this.element.addEventListener('mousedown', this.down);
    this.target.addEventListener('mouseup', this.up);
    this.target.addEventListener('pointercancel', this.cancel);
    this.element.addEventListener('auxclick', this.prevent);
    this.element.addEventListener('contextmenu', this.prevent);
    this.element.ownerDocument?.addEventListener('pointerlockchange', this.lockChanged);
  }
  private readonly lockChanged = (): void => {
    const lost = this.holding && document.pointerLockElement !== this.element;
    this.holding = document.pointerLockElement === this.element;
    if (lost && this.onDelta) this.onLost?.();
  };
  private readonly prevent = (event: Event): void => {
    event.preventDefault();
  };
  private readonly move = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    if (event.type === 'pointermove') this.onDelta?.(event.movementX, event.movementY);
    this.coordinates(event);
  };
  private coordinates(event: MouseEvent): void {
    this.x = event.clientX;
    this.y = event.clientY;
    this.valid = true;
    this.activity();
  }
  // Pointer events retain subpixel coordinates; mouse edges fire for each chorded button.
  private readonly down = (event: MouseEvent): void => {
    this.valid = true;
    this.activity();
    this.element.focus({ preventScroll: true });
    event.preventDefault();
    // A denied lock (including embedded play) still leaves ordinary canvas motion.
    if (event.button === 0 && this.onDelta && !document.pointerLockElement)
      this.lock();
    this.pressed.add(event.button);
    this.change(`Mouse${event.button}`, true);
  };
  private readonly up = (event: MouseEvent): void => {
    if (!this.pressed.delete(event.button)) return;
    this.change(`Mouse${event.button}`, false);
  };
  private readonly cancel = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') this.release();
  };
  isHeld(button: number): boolean {
    return this.pressed.has(button);
  }
  lock(): void {
    if (!document.pointerLockElement) this.element.requestPointerLock?.()?.catch(() => {});
  }
  unlock(): void {
    if (document.pointerLockElement !== this.element) return;
    this.holding = false;
    document.exitPointerLock();
  }
  release(): void {
    this.unlock();
    for (const button of this.pressed) this.change(`Mouse${button}`, false);
    this.pressed.clear();
    this.valid = false;
  }
  dispose(): void {
    this.release();
    this.element.removeEventListener('pointermove', this.move);
    this.element.removeEventListener('pointerdown', this.move);
    this.element.removeEventListener('mousedown', this.down);
    this.target.removeEventListener('mouseup', this.up);
    this.target.removeEventListener('pointercancel', this.cancel);
    this.element.removeEventListener('auxclick', this.prevent);
    this.element.removeEventListener('contextmenu', this.prevent);
    this.element.ownerDocument?.removeEventListener('pointerlockchange', this.lockChanged);
  }
}
