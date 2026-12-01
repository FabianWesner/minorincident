/** The one full-screen black fade: the strand rescue (TrapRescue.fading) and a level's scripted cut (LevelShell.fade, with its
 * own durations). Presentation only. */
export class ScreenFade {
  private readonly root = document.createElement('div');
  private on = false;
  constructor(parent: HTMLElement = document.body) {
    Object.assign(this.root.style, {
      position: 'fixed',
      inset: '0',
      background: '#000',
      opacity: '0',
      pointerEvents: 'none',
      transition: 'opacity .2s linear',
      zIndex: '40',
    });
    this.root.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.root);
  }
  set(fading: boolean, outS = 0.2, inS = 0.2): void {
    if (fading !== this.on) {
      this.on = fading;
      this.root.style.transitionDuration = `${fading ? outS : inS}s`;
      this.root.style.opacity = fading ? '1' : '0';
    }
  }
}
