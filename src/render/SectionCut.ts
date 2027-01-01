import type { Node } from 'three/webgpu';
import { bool, frontFacing, positionWorld, vec4 } from 'three/tsl';
import type { SectionPlan } from '../presentation/levelViewConfig';
import { keepBehind, seeThrough, seeThroughKeep } from './SeeThrough';

/** Seen from above, rooms under a roof are drawn like a model that somebody has sawn open: nothing above `over`, and the walls on the
 * lens's side only as high as `nearOver`. Each wall keeps its height wherever she walks, so nothing rises or flickers. */
export function sectionHeight(plan: SectionPlan, x: number, z: number): number {
  const { floor, stair } = plan;
  if (x > plan.openX) return Infinity;
  const ground = floor + stair.rise * Math.min(1, Math.max(0, (x - stair.x[0]) / (stair.x[1] - stair.x[0])));
  return ground + (plan.near.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1) ? plan.nearOver : plan.over);
}

function height(plan: SectionPlan): Node<'float'> {
  const { x, z } = positionWorld;
  const { stair } = plan;
  const ground = x.sub(stair.x[0]).div(stair.x[1] - stair.x[0]).clamp(0, 1).mul(stair.rise).add(plan.floor);
  const near = plan.near.reduce<Node<'bool'>>(
    (any, [x0, x1, z0, z1]) => any.or(x.greaterThan(x0).and(x.lessThan(x1)).and(z.greaterThan(z0)).and(z.lessThan(z1))),
    bool(false),
  );
  return ground.add(near.select(plan.nearOver, plan.over)).add(x.greaterThan(plan.openX).select(1000, 0));
}

/** What is lower over her feet than this hides only her legs: counters and kerbs stay whole beside her. */
const counterM = 1.15;
const on = () => seeThrough.section.greaterThan(0.5);
/** What is left of a solid. `open`: it also opens over her, like the houses elsewhere. */
export function sectionKeep(plan: SectionPlan, open: boolean, closed: boolean): Node<'bool'> {
  const below = positionWorld.y.lessThan(height(plan));
  const shown = open ? below.and(positionWorld.y.lessThan(seeThrough.floor.add(counterM)).or(seeThroughKeep())) : below;
  // The far side of its faces is drawn only as the surface of the cut.
  // The cut from above is off in the street. Open only foreground detail
  // between the shoulder lens and her, never the wall she is facing.
  const face = closed ? frontFacing : bool(true);
  return on().select(shown, open ? face.and(keepBehind()) : face);
}
/** The sawn surface: the inside of a hollow model, in one quiet tone. */
export function sectionFill(lit: Node<'vec4'>): Node<'vec4'> {
  return frontFacing.select(lit, vec4(0.012, 0.018, 0.024, 1));
}
