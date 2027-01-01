import { MathUtils, Vector3 } from 'three';
import { positionWorld, renderGroup, screenCoordinate, uniform, vec2 } from 'three/tsl';
import type { LevelViewHost } from '../levelView';
import type { LookUniforms } from '../LookUniforms';
import { keepBehind } from '../SeeThrough';
import type { PaletteMaterial } from '../PaletteMaterial';

export const armYaw = 0.77;
const bowlX = 0.546 * Math.cos(armYaw),
  bowlZ = -0.546 * Math.sin(armYaw);
type Point = { x: number; y: number; z: number };

/** Look down the ray from a fighter's feet to the lens. Project the height
 * of the body at each fitting, including the offset of the basket arm. */
export function lanternCover(eye: Point, feet: Point, x: number, z: number, height = 1.68) {
  const dx = eye.x - feet.x,
    dz = eye.z - feet.z;
  const length = dx * dx + dz * dz;
  if (length < 0.01) return 0;
  const overlap = (px: number, pz: number, radius: number, bottom: number, top: number) => {
    const vx = px - feet.x,
      vz = pz - feet.z;
    const t = (vx * dx + vz * dz) / length;
    if (t <= 0 || t >= 1) return 0;
    const y = feet.y + (eye.y - feet.y) * t;
    const gap = Math.max(y - top, bottom - y - height * (1 - t), Math.hypot(vx - t * dx, vz - t * dz) - radius);
    // Half the width of a body. With more room than that the whole lamp was gone while she walked past beside it.
    return 1 - MathUtils.smoothstep(gap, 0.12, 0.38);
  };
  return Math.max(overlap(x, z, 0.17, 0.5, 2.95), overlap(x, z, 0.39, 2.85, 3.87), overlap(x + bowlX, z + bowlZ, 0.417, 1.87, 2.99));
}

const slot = () => uniform(new Vector3()).setGroup(renderGroup);
const byLook = new WeakMap<LookUniforms, LanternReveal>();

/** One shared screen-door fade for the cast post, its powered glass and
 * the independently instanced flower basket. Other props keep their masks. */
class LanternReveal {
  private readonly first = slot();
  private readonly second = slot();
  private readonly copies = new WeakMap<PaletteMaterial, PaletteMaterial>();
  private readonly dog = new Vector3();
  private readonly nearby: Point[] = [];
  readonly mask;
  constructor() {
    const fade = (lamp: ReturnType<typeof slot>) => positionWorld.xz.sub(lamp.xy).length().lessThan(1.37).select(lamp.z, 0);
    const noise = screenCoordinate.xy.floor().dot(vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract();
    // Burnt streets have no baskets and no list of planted posts. Behind her
    // use the same foreground test for the post, glass and any basket.
    this.mask = keepBehind(noise.greaterThanEqual(fade(this.first).max(fade(this.second))));
  }
  fitting(source: PaletteMaterial) {
    let owned = this.copies.get(source);
    if (!owned) {
      // The disc of the other props cut a lamp that stood beside her, down to its foot: a loose round plate on the pavement.
      owned = source.frozenCopy().seeThrough(false);
      owned.maskNode = this.mask;
      this.copies.set(source, owned);
    }
    return owned;
  }
  update(host: LevelViewHost, posts: readonly [number, number][]) {
    const first = this.first.value,
      second = this.second.value;
    first.z = second.z = 0;
    const hero = host.character()?.position;
    if (!hero) return;
    this.nearby.length = 0;
    for (const e of host.world.entities.iterate()) {
      if (!e.infected || e.health.current <= 0 || e.hidden || e.infected.hidden || e.corpse) continue;
      const p = e.transform;
      if ((p.x - hero.x) ** 2 + (p.z - hero.z) ** 2 < 5.2 ** 2) this.nearby.push(p);
    }
    const eye = host.camera.position;
    const dog = host.npcs()?.companionHead(this.dog);
    this.nearby.push(hero);
    for (const [x, z] of posts) {
      if ((x - hero.x) ** 2 + (z - hero.z) ** 2 > 13 ** 2) continue;
      let fade = dog ? lanternCover(eye, this.dog, x, z, 0.38) : 0;
      for (const p of this.nearby) fade = Math.max(fade, lanternCover(eye, p, x, z));
      if (fade > first.z) {
        second.copy(first);
        first.set(x, z, fade);
      } else if (fade > second.z) second.set(x, z, fade);
    }
  }
}

export function lanternReveal(look: LookUniforms) {
  let reveal = byLook.get(look);
  if (!reveal) byLook.set(look, (reveal = new LanternReveal()));
  return reveal;
}
