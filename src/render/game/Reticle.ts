import './reticle.css';

/** The small cross in the middle of the picture while the mouse turns the view instead of moving a cursor. */
export class Reticle {
  private readonly root = document.createElement('div');
  constructor() {
    this.root.dataset.testid = 'platform-reticle';
    this.root.className = 'platform-reticle';
    this.root.setAttribute('aria-hidden', 'true');
  }
  show(visible: boolean): void {
    if (visible && !this.root.isConnected) document.querySelector('#game')?.append(this.root);
    if (this.root.hidden === visible) this.root.hidden = !visible;
  }
  dispose(): void {
    this.root.remove();
  }
}
