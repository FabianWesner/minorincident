import { Vector3, type PerspectiveCamera } from 'three';

type Point = { x: number; z: number };
type Blow = { tick: number; x: number; z: number; force: number; mark?: HTMLElement };

/** Up means ahead. Resolve again each picture so the sign follows a turn. */
export function bearing(forward: Point, from: Point) {
  return Math.atan2(forward.x * from.z - forward.z * from.x, forward.x * from.x + forward.z * from.z);
}

function marker() {
  const mark = document.createElement('div');
  mark.dataset.testid = 'hit-bearing';
  mark.setAttribute('aria-hidden', 'true');
  mark.style.cssText = 'position:fixed;z-index:23;pointer-events:none;width:58px;height:17px;filter:drop-shadow(0 0 2px #210e10) drop-shadow(0 1px 1px #210e10)';
  const arrow = document.createElement('div');
  arrow.style.cssText = 'height:100%;background:linear-gradient(#fff5dc 18%,#ff8250 48%,#b52818);clip-path:polygon(0 100%,50% 0,100% 100%,50% 62%)';
  mark.append(arrow);
  document.querySelector('#game')?.append(mark);
  return mark;
}

export class HitBearing {
  private readonly forward = new Vector3();
  private readonly blows: Blow[] = [];

  add(tick: number, source: Point, target: Point, damage: number) {
    const x = source.x - target.x, z = source.z - target.z;
    if (!(Math.hypot(x, z) > 0) || !(damage > 0)) return;
    if (this.blows.length === 4) this.blows.shift()?.mark?.remove();
    this.blows.push({ tick, x, z, force: Math.min(1.3, Math.sqrt(damage / 10)) });
  }

  update(camera: PerspectiveCamera, now: number, eyes: boolean, shake: number) {
    if (!this.blows.length) return;
    if (!eyes) return this.clear();
    camera.getWorldDirection(this.forward);
    let pitch = 0, roll = 0;
    for (let i = this.blows.length - 1; i >= 0; i--) {
      const blow = this.blows[i], age = now - blow.tick;
      if (age < 0 || age >= 42) {
        blow.mark?.remove();
        this.blows.splice(i, 1);
        continue;
      }
      const angle = bearing(this.forward, blow);
      const side = Math.sin(angle), ahead = Math.cos(angle);
      // A fixed inset leaves the cue beside the dialogue and above the HUD.
      const edge = 1 / Math.max(Math.abs(side), Math.abs(ahead));
      const mark = blow.mark ??= marker();
      mark.style.left = `calc(50% + (50% - 22px) * ${side * edge})`;
      mark.style.top = `calc(50% - (50% - 22px) * ${ahead * edge})`;
      mark.style.transform = 'translate(-50%, -50%) rotate(' + angle + 'rad)';
      mark.style.opacity = String(Math.min(1, (42 - age) / 24));
      // One short deflection, eased back to the untouched player aim.
      if (age >= 16) continue;
      const kick = Math.sin(Math.PI * age / 16) * Math.exp(-age / 9) * blow.force;
      pitch += kick * (0.03 + 0.045 * ahead);
      roll += kick * side * 0.095;
    }
    if (shake && (pitch || roll)) {
      camera.rotateX(shake * Math.max(-0.06, Math.min(0.06, pitch)));
      camera.rotateZ(shake * Math.max(-0.075, Math.min(0.075, roll)));
      camera.updateMatrixWorld();
    }
  }

  clear() {
    for (const blow of this.blows) blow.mark?.remove();
    this.blows.length = 0;
  }
}
