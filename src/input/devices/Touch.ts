// Adapted from folio-2025 by Bruno Simon (MIT).
// Source: Inputs/InteractiveButtons.js / Inputs/Pointer.js, commit 41046b5.
import { Nipple } from './Nipple';
import type { Vec2 } from '../../core/maths';
import { actionIconUrl } from '../../assets/icons';
import { node, text, setHidden, attribute, style } from '../../ui/dom';


type TouchAction = 'left' | 'right' | 'selector' | 'pause' | 'interact';
interface Contact {
  action: TouchAction;
  x: number;
  y: number;
  dx: number;
  dy: number;
  started: number;
}
/** Each contact has its own owner. Cancellation releases without firing an action. */
export class Touch {
  readonly stick = new Nipple();
  readonly element = document.createElement('div');
  readonly pauseElement = document.createElement('button');
  readonly aim: Vec2 = { x: 0, z: 0 };
  aiming = false;
  get holdingLeft(): boolean {
    for (const c of this.contacts.values()) if (c.action === 'left') return true;
    return false;
  }
  get holdingRight(): boolean {
    for (const c of this.contacts.values()) if (c.action === 'right') return true;
    return false;
  }
  get holdingInteract(): boolean {
    for (const c of this.contacts.values()) if (c.action === 'interact') return true;
    return false;
  }
  private readonly interactButton = document.createElement('button');
  setInteractable(on: boolean): void {
    if (this.interactButton.disabled === on) this.interactButton.disabled = !on;
  }
  private readonly slots = new Map<'left' | 'right', { button: HTMLButtonElement; icon: HTMLImageElement; hint: HTMLSpanElement }>();
  private driving = false;
  private readonly groundContacts = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;
  private pinching = false;
  private dragId: number | null = null;
  private stickId: number | null = null;
  private readonly contacts = new Map<number, Contact>();
  onDelta?: (dx: number, dy: number) => void;
  constructor(
    private readonly canvas: HTMLElement,
    private readonly activity: () => void,
    private readonly fire: (action: TouchAction, direction: Vec2 | null, side?: 'LEFT' | 'RIGHT') => void,
    private readonly zoom: (delta: number) => void = () => {},
  ) {
    this.element.dataset.touchControls = '';
    this.element.dataset.testid = 'touch-controls';
    this.element.style.cssText =
      'position:fixed;bottom:16px;right:16px;display:grid;grid-template-columns:64px 64px;gap:8px;touch-action:none';
    for (const action of ['left', 'right', 'interact', 'pause'] as const) {
      const button =
        action === 'pause' ? this.pauseElement : action === 'interact' ? this.interactButton : document.createElement('button');
      button.dataset.touchAction = action;
      button.dataset.testid = `touch-${action}`;
      button.textContent = action === 'interact' ? 'ACTION' : action.toUpperCase();
      button.setAttribute('aria-label', action === 'interact' ? 'ACTION' : `Touch ${action}`);
      button.style.cssText =
        'height:64px;color:white;background:#182333;border:2px solid white;border-radius:12px;touch-action:none;user-select:none';
      if (action === 'interact') button.disabled = true;
      if (action === 'left' || action === 'right') {
        const icon = node('img', `touch-icon-${action}`),
          hint = node('span', `touch-hint-${action}`, action.toUpperCase());
        icon.alt = '';
        button.replaceChildren(icon, hint);
        this.slots.set(action, { button, icon, hint });
      }
      if (action === 'pause') button.style.cssText += ';position:fixed;top:16px;right:16px;width:56px;height:56px';
      else this.element.append(button);
    }
  }
  /** Driving keeps the same three buttons; ACTION exits. */
  setDriving(on: boolean): void {
    this.setInteractable(on);
    this.driving = on;
    for (const [side, slot] of this.slots) {
      text(slot.hint, on ? (side === 'left' ? 'BOOST' : 'DRIFT') : side.toUpperCase());
      slot.icon.hidden = on;
      slot.button.setAttribute('aria-label', `Touch ${side}`);
    }
  }
  /** L1 starts with empty racks; hide empty image elements and stale prior-level icons. */
  setEmpty(side: 'left' | 'right'): void {
    const slot = this.slots.get(side)!;
    setHidden(slot.icon, false);
    attribute(slot.icon, 'src', actionIconUrl(side === 'left' ? 'icon.fists' : 'icon.kick'));
    attribute(slot.button, 'aria-label', `${side} · ${side === 'left' ? 'unarmed' : 'locked'}`);
    slot.button.classList.remove('is-selected');
    style(slot.button, '--progress', '0');
  }
  /** E14 presents the actions themselves as weapon slots, without changing release-to-fire. */
  setWeapon(
    side: 'left' | 'right',
    iconUrl: string,
    label: string,
    progress: number,
    selected: boolean,
    ammo: number,
    charges: number,
  ): void {
    const slot = this.slots.get(side)!;
    setHidden(slot.icon, this.driving);
    if (slot.icon.getAttribute('src') !== iconUrl) slot.icon.src = iconUrl;
    style(slot.button, '--progress', String(progress));
    slot.button.classList.toggle('is-selected', selected);
    attribute(slot.button, 'data-ammo', String(ammo));
    attribute(slot.button, 'data-charges', String(charges));
    if (!this.driving) attribute(slot.button, 'aria-label', `${side} · ${label}${selected ? ' selected' : ''}`);
  }
  init(): void {
    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', this.down);
    this.element.addEventListener('pointerdown', this.down);
    this.pauseElement.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.cancel);
    document.body.append(this.element, this.stick.element, this.pauseElement);
  }
  private readonly down = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') return;
    this.activity();
    event.preventDefault();
    const action = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-touch-action]')?.dataset.touchAction as
      | TouchAction
      | undefined;
    if (action && !(event.target as HTMLElement).closest<HTMLButtonElement>('button')?.disabled)
      this.contacts.set(event.pointerId, { action, x: event.clientX, y: event.clientY, dx: 0, dy: 0, started: performance.now() });
    else if (event.target === this.canvas) {
      this.groundContacts.set(event.pointerId, { x: event.clientX, y: event.clientY });
      // Two thumbs can move and look concurrently. A pair on the same side still zooms.
      const left = event.clientX < innerWidth / 2;
      if (this.onDelta && !this.pinching && !left && this.dragId === null) this.dragId = event.pointerId;
      else if (this.dragId !== null && left && this.stickId === null) {
        this.stickId = event.pointerId;
        this.stick.start(event.clientX, event.clientY);
      } else if (this.groundContacts.size === 2) {
        this.dragId = null;
        this.pinching = true;
        this.stick.release();
        this.stickId = null;
        this.pinchDistance = this.distance();
      } else if (!this.pinching && event.clientX < innerWidth / 2 && this.stickId === null) {
        this.stickId = event.pointerId;
        this.stick.start(event.clientX, event.clientY);
      }
    }
  };
  private readonly move = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') return;
    const previous = this.groundContacts.get(event.pointerId);
    if (previous) {
      if (this.dragId === event.pointerId) {
        this.onDelta?.(event.clientX - previous.x, event.clientY - previous.y);
        event.preventDefault();
      }
      this.groundContacts.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.pinching) {
        const distance = this.distance();
        if (distance > 0 && this.pinchDistance > 0) this.zoom(Math.log(this.pinchDistance / distance));
        this.pinchDistance = distance;
        event.preventDefault();
        return;
      }
    }
    if (event.pointerId === this.stickId) {
      this.activity();
      event.preventDefault();
      this.stick.drag(event.clientX, event.clientY);
    }
    const contact = this.contacts.get(event.pointerId);
    if (contact) {
      this.activity();
      contact.dx = event.clientX - contact.x;
      contact.dy = event.clientY - contact.y;
      if ((contact.action === 'left' || contact.action === 'right') && Math.hypot(contact.dx, contact.dy) >= 8) {
        this.aim.x = contact.dx;
        this.aim.z = contact.dy;
        this.aiming = true;
      }
    }
  };
  private readonly up = (event: PointerEvent): void => {
    this.end(event, true);
  };
  private readonly cancel = (event: PointerEvent): void => {
    this.end(event, false);
  };
  private distance(): number {
    const points = [...this.groundContacts.values()];
    return points.length === 2 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0;
  }
  private end(event: PointerEvent, fire: boolean): void {
    if (event.pointerId === this.dragId) this.dragId = null;
    this.groundContacts.delete(event.pointerId);
    if (!this.groundContacts.size) {
      this.pinching = false;
      this.pinchDistance = 0;
    }
    if (event.pointerId === this.stickId) {
      this.stick.release();
      this.stickId = null;
    }
    const contact = this.contacts.get(event.pointerId);
    if (!contact) return;
    this.contacts.delete(event.pointerId);
    this.aiming = false;
    if (fire) {
      this.activity();
      const distance = Math.hypot(contact.dx, contact.dy);
      if (distance >= 8) {
        this.aim.x = contact.dx / distance;
        this.aim.z = contact.dy / distance;
      }
      if (
        (contact.action === 'left' || contact.action === 'right') &&
        performance.now() - contact.started < 250 &&
        contact.dy <= -40 &&
        Math.abs(contact.dy) > Math.abs(contact.dx) * 1.5
      )
        this.fire('selector', null, contact.action === 'left' ? 'LEFT' : 'RIGHT');
      else this.fire(contact.action, distance >= 8 ? this.aim : null);
    }
  }
  release(): void {
    this.dragId = null;
    this.groundContacts.clear();
    this.pinching = false;
    this.pinchDistance = 0;
    this.stickId = null;
    this.stick.release();
    this.contacts.clear();
    this.aiming = false;
  }
  dispose(): void {
    this.release();
    this.canvas.removeEventListener('pointerdown', this.down);
    this.element.removeEventListener('pointerdown', this.down);
    this.pauseElement.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.cancel);
    this.element.remove();
    this.stick.element.remove();
    this.pauseElement.remove();
  }
}
