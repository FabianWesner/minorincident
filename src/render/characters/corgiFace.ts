import { color, mix, positionGeometry, texture, uniform, uv, varying, vec2 } from 'three/tsl';
import { Vector4, type Texture } from 'three/webgpu';

/** Keep the scanned eyes and nose. Retract the painted tongue and lift
 * the inner brow when a warning becomes fear. */
export class CorgiFace {
  private readonly reaction = uniform(new Vector4(0, 0, 0, 0));
  private last = -Infinity;
  update(time: number, alert: boolean, scared: boolean, growl = false, age = Infinity) {
    const dt = time >= this.last ? time - this.last : Infinity;
    this.last = time;
    const gain = 1 - Math.exp(-16 * dt);
    const v = this.reaction.value;
    v.x += (Number(alert || scared) - v.x) * gain;
    v.y += (Number(scared && !growl) - v.y) * gain;
    v.z += (Number(growl) - v.z) * gain;
    v.w = growl ? Math.max(0, 1 - Math.abs(age - 0.08) * 5) : 0;
  }
  surface(map: Texture) {
    const p = varying(positionGeometry.mul(1000));
    const u = p.z.abs(),
      y = p.y;
    const base = texture(map).rgb;
    const browX = u.sub(79);
    const snarl = this.reaction.z;
    const slope = snarl.mul(0.44).add(this.reaction.y.mul(-0.88).add(0.28));
    const brow = vec2(
      browX.div(snarl.mul(10).add(25)),
      y.sub(443).add(snarl.mul(13)).sub(slope.mul(browX)).div(snarl.mul(4).add(5)),
    ).length();
    const eye = vec2(u.sub(76), y.sub(402));
    const radius = eye.div(vec2(24, 28)).length();
    const glint = eye.sub(vec2(2, 12)).length().smoothstep(5, 8).oneMinus();
    const iris = mix(color('#271b1c'), color('#ffffff'), glint);
    const coat = mix(base, iris, radius.smoothstep(0.78, 1.05).oneMinus().mul(p.x.smoothstep(200, 265)));
    const fur = mix(coat, color('#6f321c'), brow.smoothstep(0.75, 1.15).oneMinus());
    const muzzle = vec2(u.div(snarl.mul(18).add(74)), y.sub(305).div(53))
      .length()
      .smoothstep(0.88, 1.1)
      .oneMinus();
    const lip = y.sub(325).add(this.reaction.y.mul(0.006).mul(u.pow2()));
    const jaw = this.reaction.w.mul(11).add(snarl.mul(16));
    const opening = lip.add(jaw.mul(0.68)).sub(snarl.mul(0.003).mul(u.pow2()));
    const mouth = vec2(u.div(snarl.mul(38).add(40)), opening.div(this.reaction.y.mul(6).add(4).add(jaw))).length();
    const fang = u.sub(49).abs().add(opening.mul(-0.46)).smoothstep(5, 8).oneMinus().mul(snarl);
    const pale = mix(color('#e3bca0'), color('#fff4e8'), y.smoothstep(243, 322));
    const chin = mix(pale, color('#40151c'), y.smoothstep(275, 300).oneMinus().mul(snarl));
    const face = mix(chin, mix(color('#40151c'), color('#fff6de'), fang), mouth.smoothstep(0.7, 1.1).oneMinus());
    // The modelled tongue has one texel of the skin to itself (skin.corgi.trellis/build.py); the warning's muzzle is painted around it.
    const tongue = uv().sub(vec2(0.5, 0.992)).length().smoothstep(0.0004, 0.0008);
    return mix(coat, mix(fur, face, muzzle), p.x.smoothstep(190, 245).mul(this.reaction.x).mul(tongue));
  }
}
