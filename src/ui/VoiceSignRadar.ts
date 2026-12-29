import type { RadarVoiceSign } from '../presentation/levelPresentation';
import { attribute, node, setHidden, style } from './dom';
import { viewProbes } from '../presentation/ViewQa';
import { radarAxes, radarEdgePct, radarPlacement } from './radarScale';

/** Where a radar mark sits: inside range at its position, beyond range (or as a hint) clamped to the edge in its direction. */
export function voiceSignPlacement(
  sign: Pick<RadarVoiceSign, 'x' | 'z' | 'kind'>,
  px: number,
  pz: number,
  cameraFactor = 1,
  yaw = 0,
): { left: number; top: number; clamped: boolean } {
  const dx = sign.x - px,
    dz = sign.z - pz,
    d = Math.hypot(dx, dz);
  // A hint shows only a direction: always on the edge ring.
  if (sign.kind === 'hint') {
    const { right, down } = radarAxes(dx, dz, yaw);
    return { left: 50 + (right * radarEdgePct) / (d || 1), top: 50 + (down * radarEdgePct) / (d || 1), clamped: true };
  }
  return radarPlacement(dx, dz, true, cameraFactor, yaw);
}

const COMPASS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'] as const;
/** Compass word from (px, pz) towards (x, z): world X is east, Z is south. */
export function compassFrom(px: number, pz: number, x: number, z: number): string {
  const angle = Math.atan2(z - pz, x - px);
  return COMPASS[(Math.round(angle / (Math.PI / 4)) + 8) % 8];
}

/** Voice marks for heard signs of life (level presentation `signs`): allocated once, never rebuilt per frame. */
export class VoiceSignRadar {
  private readonly pins: HTMLSpanElement[] = [];
  private count = 0;
  constructor(map: HTMLElement) {
    for (let i = 0; i < 8; i++) {
      const pin = node('span', `minimap-voice-${i}`, '♪');
      pin.className = 'hud-pin hud-pin-voice';
      pin.hidden = true;
      this.pins.push(pin);
      map.append(pin);
    }
  }
  update(signs: readonly RadarVoiceSign[] | undefined, px: number, pz: number, cameraFactor = 1, yaw = 0): void {
    let count = 0;
    for (const sign of signs ?? []) {
      const pin = this.pins[count];
      if (!pin) break;
      count++;
      const { left, top, clamped } = voiceSignPlacement(sign, px, pz, cameraFactor, yaw);
      setHidden(pin, false);
      attribute(pin, 'data-survivor', sign.key);
      attribute(pin, 'data-kind', sign.kind);
      attribute(pin, 'data-active', String(sign.active));
      attribute(pin, 'data-clamped', String(clamped));
      attribute(pin, 'aria-label', sign.kind === 'hint' ? 'Someone may still be out this way' : 'A sign of life heard here');
      style(pin, 'left', `${left}%`);
      style(pin, 'top', `${top}%`);
      viewProbes.mapPin?.(pin, sign.x, sign.z);
    }
    for (let i = count; i < this.count; i++) setHidden(this.pins[i], true);
    this.count = count;
  }
}
