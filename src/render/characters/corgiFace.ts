import { color, mix, positionGeometry, texture, uniform, varying, vec2 } from 'three/tsl';
import { Vector2, type Texture } from 'three/webgpu';

/** Keep the scanned eyes and nose. Retract the painted tongue and lift
 * the inner brow when a warning becomes fear. */
export class CorgiFace {
  private readonly reaction = uniform(new Vector2());
  private last = -Infinity;
  update(time: number, alert: boolean, scared: boolean) {
    const dt = time >= this.last ? time - this.last : Infinity;
    this.last = time;
    const gain = 1 - Math.exp(-16 * dt);
    const v = this.reaction.value;
    v.x += (Number(alert || scared) - v.x) * gain;
    v.y += (Number(scared) - v.y) * gain;
  }
  surface(map: Texture) {
    const p = varying(positionGeometry.mul(1000));
    const u = p.z.abs(),
      y = p.y;
    const base = texture(map).rgb;
    const browX = u.sub(79);
    const slope = this.reaction.y.mul(-0.88).add(0.28);
    const brow = vec2(browX.div(25), y.sub(443).sub(slope.mul(browX)).div(5)).length();
    const eye = vec2(u.sub(76), y.sub(402));
    const radius = eye.div(vec2(24, 28)).length();
    const glint = eye.sub(vec2(2, 12)).length().smoothstep(5, 8).oneMinus();
    const iris = mix(color('#271b1c'), color('#ffffff'), glint);
    const coat = mix(base, iris, radius.smoothstep(0.78, 1.05).oneMinus().mul(p.x.smoothstep(200, 265)));
    const fur = mix(coat, color('#6f321c'), brow.smoothstep(0.75, 1.15).oneMinus());
    const muzzle = vec2(u.div(74), y.sub(305).div(53)).length().smoothstep(0.88, 1.1).oneMinus();
    const lip = y.sub(325).add(this.reaction.y.mul(0.006).mul(u.pow2()));
    const mouth = vec2(u.div(40), lip.div(this.reaction.y.mul(6).add(4))).length();
    const pale = mix(color('#e3bca0'), color('#fff4e8'), y.smoothstep(243, 322));
    const face = mix(pale, color('#49222a'), mouth.smoothstep(0.7, 1.1).oneMinus());
    return mix(coat, mix(fur, face, muzzle), p.x.smoothstep(190, 245).mul(this.reaction.x));
  }
}
