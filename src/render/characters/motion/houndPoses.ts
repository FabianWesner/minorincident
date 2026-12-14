import { dogCoats } from '../../../data/dogAppearance';
import { packStride } from './houndStride';
import type { CrowdClip } from '../../assets/crowd';
import { pulse, tau } from './pose';

export const pack = new Set(dogCoats.map(coat => (coat ? 'inf.dog.' + coat : 'inf.dog')));

// AnimalMoves maps the last warning tick to .4 in dog-lunge-bite.
// The live jaw opens on release. Add tension before that, then a short
// closing beat over it. The live lift and paw solver keep the ground.
export function packMotion(
  clip: CrowdClip,
  matrices: Float32Array,
  rotate: (index: number, x: number, y: number, z: number, children?: number[]) => void,
) {
  packStride(clip, matrices);
  const { parts } = clip;
  const head = parts.indexOf('head'),
    jaw = parts.indexOf('jaw'),
    tail = parts.indexOf('tail');
  return (frame: number, name: string, t: number) => {
    const at = (joint: number) => (frame * parts.length + joint) * 16;
    const loop = t * tau,
      idle = /idle|search/.test(name);
    const leap = name === 'dog-lunge-bite',
      fast = name === 'dog-gallop' || name === 'run';
    const brace = leap ? pulse(0.015, 0.31, 0.445, t) : 0;
    const launch = leap ? pulse(0.36, 0.51, 0.73, t) : 0;
    const bite = leap ? pulse(0.46, 0.606, 0.741, t) : 0;
    const flinch = name === 'hurt' ? pulse(0, 0.172, 0.73, t) : 0;
    const look = idle ? 0.304 : fast || leap ? 0.028 : 0.112;
    const pitch = (fast ? -0.064 : -0.029) + 0.047 * Math.cos(loop * 2 - 0.59);
    rotate(
      at(head),
      -0.051 + 0.077 * Math.sin(loop) + 0.251 * flinch,
      look * Math.sin(loop - 0.34),
      pitch - 0.21 * brace + 0.144 * launch - 0.112 * bite + 0.121 * flinch,
      [jaw],
    );
    rotate(at(jaw), 0, 0, -0.076 - 0.032 * Math.cos(loop * 2 - 0.84) - 0.214 * brace + 0.26 * bite - 0.124 * flinch);
    rotate(
      at(tail),
      0.059 * Math.cos(loop),
      (0.264 + 0.167 * brace) * Math.sin(loop - 0.91),
      (fast ? 0.357 : 0.113) + 0.097 * Math.sin(loop * 2 - 1.11) + 0.319 * brace - 0.226 * launch + 0.314 * flinch,
    );
  };
}
