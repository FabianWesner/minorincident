// The heroine of the game goes on with all she does; she is only not seen, the film's stands in her place. The game keeps poses that require precise contact with props or another actor.
import type { Object3D } from 'three/webgpu';
import { CharacterView as Live } from '../../../../src/render/characters/CharacterView';
import { eyes, unseen } from './given';
export class CharacterView extends Live {
  private known = -1;
  private needsContacts = false;
  private staged = false;

  override update(...a: Parameters<Live['update']>) {
    super.update(...a);
    const [pose, , , ride] = a;
    this.needsContacts = !!(this.sight || ride || this.rideWeight || pose.carrying || pose.scriptedClip ||
      pose.variant === 'male' || pose.animation === 'rack-grab');
    this.useOriginal(this.staged);
  }

  useOriginal(staged: boolean) {
    this.staged = staged;
    const through = this.needsContacts || staged;
    let n = 0;
    this.traverse(() => void n++);
    if (n === this.known && through === eyes.through) return;
    this.known = n;
    eyes.through = through;
    this.traverse((o: Object3D) => unseen(o, !through));
  }
}
