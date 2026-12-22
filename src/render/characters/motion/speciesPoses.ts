import { pulse, tau } from './pose';

const species: Record<string, 'ape' | 'monkey'> = {
  'amb.gorilla': 'ape',
  'inf.gorilla': 'ape',
  'amb.monkey': 'monkey',
  'inf.monkey': 'monkey',
};
export const habitat = new Set(Object.keys(species));

type Rotation = (index: number, x: number, y: number, z: number, children?: number[]) => void;

// Only the secondary chain moves here. The live pound, leap and dive
// controllers own the palms, feet, body trajectory and contact tick.
export function habitatMotion(model: string, sick: boolean, parts: string[], rotate: Rotation) {
  const kind = species[model],
    monkey = kind === 'monkey';
  const head = parts.indexOf('head'),
    tail = parts.indexOf(monkey ? 'backpackSocket' : 'tail');
  return (frame: number, name: string, t: number) => {
    const at = (joint: number) => (frame * parts.length + joint) * 16;
    const beat = t * tau,
      fast = /run|sprint/.test(name),
      watch = /idle|search/.test(name);
    const brace = name === 'windup' ? pulse(0, 0.71, 1, t) : 0;
    const release = name === 'swing' ? pulse(0, 0.17, 0.7, t) : 0;
    const recoil = name === 'hurt' ? pulse(0, 0.2, 0.9, t) : 0;
    const scan = (watch ? 0.277 : fast ? 0.039 : 0.094) * Math.sin(beat - 0.31);
    const bob = Math.cos(2 * beat - 0.61) * (fast ? 0.084 : 0.039);
    const cock = monkey ? 0.128 : 0.055;
    rotate(
      at(head),
      (sick ? -0.091 : 0) + cock * Math.sin(beat) + 0.208 * recoil,
      scan * (monkey ? 1.31 : 0.68),
      (sick && !monkey ? 0.33 : 0) + bob + 0.174 * brace - 0.215 * release + 0.17 * recoil - (fast ? 0.11 : 0),
    );
    // The monkey's tail grows out of the lower back and rides the spare
    // torso socket. Keep root motion small to preserve the fur overlap.
    if (monkey)
      rotate(
        at(tail),
        0.063 * Math.sin(beat),
        (0.243 + 0.12 * brace) * Math.sin(beat - 1.27),
        0.091 * Math.cos(beat * 2 - 0.93) - 0.067 * release,
      );
  };
}
