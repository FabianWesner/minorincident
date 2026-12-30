import { node } from './dom';
import './aimCursor.css';

/** Gameplay conditions for the system-cursor replacement. Menus, cards, cinematics and touch keep normal input UI. */
export interface AimCursorConditions {
  readonly screen: string;
  readonly touchUi: boolean;
  readonly scheme: string;
  readonly cinematic: boolean;
  readonly campaignOpen: boolean;
  readonly paused: boolean;
  readonly missionPhase: string | null;
}

export function aimCursorAllowed(c: AimCursorConditions): boolean {
  return (
    c.screen === 'game' &&
    !c.touchUi &&
    c.scheme !== 'touch' &&
    !c.cinematic &&
    !c.campaignOpen &&
    !c.paused &&
    (c.missionPhase === null || c.missionPhase === 'playing')
  );
}

const svgNamespace = 'http://www.w3.org/2000/svg';

/** Laser-pointer aim overlay. Pointer events move the marker directly, with no render-frame interpolation. */
export class AimCursor {
  readonly root = node('div', 'aim-cursor');
  private readonly laser: SVGSVGElement;
  private readonly line: SVGLineElement;
  private readonly marker = node('div', 'aim-cursor-marker');
  private active = false;
  private markerVisible = false;
  private laserVisible = false;
  private origin: { x: number; y: number } | null = null;
  private x = 0;
  private y = 0;
  private lineX1 = NaN;
  private lineY1 = NaN;
  private lineX2 = NaN;
  private lineY2 = NaN;
  constructor(
    private readonly canvas: HTMLElement,
    parent: HTMLElement = document.body,
  ) {
    this.laser = document.createElementNS(svgNamespace, 'svg');
    this.laser.setAttribute('class', 'aim-cursor-laser');
    this.laser.setAttribute('aria-hidden', 'true');
    this.laser.setAttribute('hidden', '');
    this.line = document.createElementNS(svgNamespace, 'line');
    this.laser.append(this.line);
    this.root.className = 'aim-cursor';
    this.marker.className = 'aim-cursor-marker';
    const pulse = node('span', 'aim-cursor-pulse');
    pulse.className = 'aim-cursor-pulse';
    const glow = node('span', 'aim-cursor-glow');
    glow.className = 'aim-cursor-glow';
    const core = node('span', 'aim-cursor-core');
    core.className = 'aim-cursor-core';
    pulse.append(glow, core);
    this.marker.append(pulse);
    this.root.setAttribute('aria-hidden', 'true');
    this.root.append(this.laser, this.marker);
    this.root.hidden = true;
    parent.append(this.root);
    canvas.addEventListener('pointermove', this.onMove, { passive: true });
    canvas.addEventListener('pointerdown', this.onMove, { passive: true });
    canvas.addEventListener('pointerenter', this.onMove, { passive: true });
    canvas.addEventListener('pointerleave', this.onLeave);
    document.addEventListener('pointerlockchange', this.onLock);
    window.addEventListener('blur', this.onLeave);
  }
  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    if (!active) this.hideMarker();
  }
  setLaser(origin: { x: number; y: number } | null): void {
    this.origin = origin;
    this.drawLaser();
  }
  private pointerLocked(): boolean {
    return !!document.pointerLockElement;
  }
  private readonly onMove = (event: PointerEvent): void => {
    if (!this.active || event.pointerType === 'touch' || this.pointerLocked()) return;
    this.x = event.clientX;
    this.y = event.clientY;
    this.marker.style.transform = `translate3d(${this.x}px, ${this.y}px, 0)`;
    this.showMarker();
    this.drawLaser();
  };
  private readonly onLeave = (): void => {
    this.hideMarker();
  };
  private readonly onLock = (): void => {
    if (this.pointerLocked()) this.hideMarker();
  };
  private showMarker(): void {
    if (this.markerVisible) return;
    this.markerVisible = true;
    this.root.hidden = false;
    this.canvas.classList.add('aim-cursor-canvas');
  }
  private hideMarker(): void {
    if (this.markerVisible) {
      this.markerVisible = false;
      this.root.hidden = true;
    }
    this.canvas.classList.remove('aim-cursor-canvas');
    this.setLaserVisible(false);
  }
  private drawLaser(): void {
    const origin = this.origin,
      visible = this.active && this.markerVisible && !!origin;
    if (!visible) {
      this.setLaserVisible(false);
      return;
    }
    if (this.lineX1 !== origin.x) this.line.setAttribute('x1', String((this.lineX1 = origin.x)));
    if (this.lineY1 !== origin.y) this.line.setAttribute('y1', String((this.lineY1 = origin.y)));
    if (this.lineX2 !== this.x) this.line.setAttribute('x2', String((this.lineX2 = this.x)));
    if (this.lineY2 !== this.y) this.line.setAttribute('y2', String((this.lineY2 = this.y)));
    this.setLaserVisible(true);
  }
  private setLaserVisible(visible: boolean): void {
    if (visible === this.laserVisible) return;
    this.laserVisible = visible;
    if (visible) this.laser.removeAttribute('hidden');
    else this.laser.setAttribute('hidden', '');
  }
  dispose(): void {
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerdown', this.onMove);
    this.canvas.removeEventListener('pointerenter', this.onMove);
    this.canvas.removeEventListener('pointerleave', this.onLeave);
    document.removeEventListener('pointerlockchange', this.onLock);
    window.removeEventListener('blur', this.onLeave);
    this.canvas.classList.remove('aim-cursor-canvas');
    this.root.remove();
    this.active = this.markerVisible = this.laserVisible = false;
  }
}
