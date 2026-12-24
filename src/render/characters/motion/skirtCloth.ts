import { Matrix4, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { ease } from './pose';

/**
 * The sides and the back of a skirt hang by a share on a second unused joint (`worn`, assets/skin.civilian-woman-a/sculpt.py).
 * On her feet that joint moves the way the thighs would have moved the cloth. On her back both joints lay the skirt down: its front
 * falls onto her legs and between them, the rest onto the road. On a seat the back stays under her thighs.
 */
const holder = 'weaponSocketL',
  front = 'backpackSocket';

/** Points of the skirt in the rest pose, x y z each, with the four joints that bear a point and their shares. */
export interface SkirtPoints {
  points: number[];
  joints: number[];
  shares: number[];
}

/** Read the outermost points of the cloth off the drawn figure. Undefined where no cloth hangs on the second joint. */
export function skirtPoints(geometry: BufferGeometry, parts: readonly string[]): SkirtPoints | undefined {
  const back = parts.indexOf(holder),
    lap = parts.indexOf(front),
    { position, _skin: skin } = geometry.attributes,
    owner = geometry.getAttribute('_parts') ?? geometry.getAttribute('_part_index');
  if (back < 0 || lap < 0 || !skin) return undefined;
  const outer = new Map<string, { away: number; at: number[]; joints: number[]; shares: number[] }>();
  let held = false;
  for (let i = 0; i < position.count; i++) {
    const packed = skin.getX(i),
      w = [skin.getY(i), skin.getZ(i), skin.getW(i) % 1],
      joints = [owner.getX(i), packed % 32, Math.floor(packed / 32) % 32, Math.floor(packed / 1024)],
      shares = [1 - w[0] - w[1] - w[2], ...w];
    const on = (joint: number) => joints.reduce((sum, j, k) => sum + (j === joint ? shares[k] : 0), 0);
    if (on(back) > 0.02) held = true;
    if (on(back) + on(lap) < 0.05) continue;
    const at = [position.getX(i), position.getY(i), position.getZ(i)],
      away = Math.hypot(at[0], at[2]),
      key = Math.round(at[1] / 0.04) + ':' + Math.floor((Math.atan2(at[2], at[0]) / Math.PI) * 8);
    // The lining lies inside the cloth and goes along with it.
    if (away > (outer.get(key)?.away ?? 0)) outer.set(key, { away, at, joints, shares });
  }
  if (!held) return undefined;
  const all = [...outer.values()];
  return { points: all.flatMap(p => p.at), joints: all.flatMap(p => p.joints), shares: all.flatMap(p => p.shares) };
}

/** Her legs and hips as rows of balls, in standing metres: joint, two ends and the two radii. */
const flesh = ['L', 'R'].flatMap((side): [string, number[], number[], number, number][] => {
  const k = side === 'L' ? -1 : 1;
  return [
    ['leg' + side, [0.02, 0.69, 0.09 * k], [0.018, 0.345, 0.092 * k], 0.088, 0.072],
    ['shin' + side, [0.018, 0.33, 0.092 * k], [0.012, 0.13, 0.095 * k], 0.07, 0.05],
    ['hip', [0.02, 0.64, 0.05 * k], [0.02, 0.76, 0.05 * k], 0.112, 0.112],
  ];
});
const balls = 5,
  hipHeight = 0.72;
const cloth = {
  /** Between cloth and skin, and between cloth and road. */
  over: 0.026,
  road: 0.005,
  /** How far it can fall, before she lies. */
  fall: 0.3,
  /** How far below the axis of a leg the back of it lies, in radii: at the hem and higher up. */
  tuck: 0.4,
  seat: 1.1,
  /** How much further up its middle is drawn at the hem, towards the front that spans from knee to knee. */
  close: 1.9,
  /** How far to the side of her standing middle the cloth lies at most. */
  side: 0.165,
  /** How much the joints would rather stay where they are. */
  stay: 0.004,
};

type ClothPoint = ReturnType<typeof clothPoints>[number];
/** The points with what the front joint (`s`), the second one (`b`) and all others bear of them. */
function clothPoints(skirt: SkirtPoints, socket: number, back: number, unit: number) {
  return Array.from({ length: skirt.points.length / 3 }, (_, i) => {
    const [x, y, z] = skirt.points.slice(i * 3, i * 3 + 3),
      borne: [number, number][] = [];
    let s = 0,
      b = 0;
    for (let k = i * 4; k < i * 4 + 4; k++) {
      const joint = skirt.joints[k],
        share = skirt.shares[k];
      if (joint === socket) s += share;
      else if (joint === back) b += share;
      else if (share > 0) borne.push([joint, share]);
    }
    return {
      p: [x, y, z, 1],
      s,
      b,
      borne,
      ahead: ease(-0.05, 0.06, x / unit - 0.02),
      tuck:
        cloth.tuck +
        (cloth.seat - cloth.tuck) * ease(0.33, 0.52, y / unit) -
        cloth.close * ease(0.1, 0.03, Math.abs(z) / unit) * ease(0.55, 0.36, y / unit),
      /** Drawn in to the side of the leg. */
      drawn: [x, y, z + Math.sign(z) * Math.min(0, cloth.side * unit - Math.abs(z)) * ease(0.6, 0.4, y / unit)],
      now: [0, 0, 0],
      goal: [0, 0, 0],
    };
  });
}

/** One constant matrix for every joint that bears cloth: summed over those joints, skin times matrix moves the second joint.
 * It then follows the thighs as the cloth would without it, by least squares over the points it holds. */
function followThighs(points: ClothPoint[], skins: ReadonlyMap<number, Matrix4>, socket: number, legs: number[]): [Matrix4, Matrix4][] {
  const products = (share: (point: ClothPoint) => number, ridge = 0) =>
      Array.from({ length: 4 }, (_, r) =>
        Array.from({ length: 4 }, (_, c) =>
          points.reduce((sum, point) => sum + share(point) * point.p[r] * point.p[c], r === c ? ridge : 0),
        ),
      ),
    held = products(point => point.b),
    settle = invert(products(point => point.b, 1e-4));
  return [...new Set([socket, ...legs, ...points.flatMap(point => point.borne.map(([joint]) => joint))])].map(
    (joint): [Matrix4, Matrix4] => {
      const own = products(
          ({ s, b, borne }) =>
            (b / (1 - b)) * (joint === socket ? s : borne.reduce((sum, [j, share]) => sum + (j === joint ? share : 0), 0)),
        ),
        leg = legs.includes(joint) ? 0.5 : 0,
        by = Array.from({ length: 4 }, (_, r) =>
          Array.from({ length: 4 }, (_, c) => own[r].reduce((sum, v, k) => sum + (v - leg * held[r][k]) * settle[k][c], r === c ? leg : 0)),
        );
      return [skins.get(joint)!, new Matrix4().set(...(by.flat() as Parameters<Matrix4['set']>))];
    },
  );
}

/** Moves both joints so that the points of the cloth come nearest to where they miss. */
function jointFit(points: ClothPoint[]) {
  const both = points.map(({ p, s, b }) => [...p.map(v => v * s), ...p.map(v => v * b)]),
    size = points.reduce((sum, { s, b }) => sum + s + b, 0) / points.length,
    pair = invert(
      Array.from({ length: 8 }, (_, r) =>
        Array.from({ length: 8 }, (_, c) => {
          const kept = r >> 2 === c >> 2 ? points.reduce((sum, { p }) => sum + p[r & 3] * p[c & 3], 0) * cloth.stay * size : 0;
          return both.reduce((sum, a) => sum + a[r] * a[c], kept) + (r === c ? 1e-6 : 0);
        }),
      ),
    );
  const change = new Float64Array(24);
  /** Add `pair` · Σ row · miss to the joint, whose columns stand from `from` on. */
  function shift(m: Matrix4, from: number) {
    for (let column = 0; column < 4; column++)
      for (let axis = 0; axis < 3; axis++) {
        let sum = 0;
        for (let k = 0; k < 8; k++) sum += pair[from + column][k] * change[k * 3 + axis];
        m.elements[column * 4 + axis] += sum;
      }
  }
  /** `miss` tells by how much a point misses its goal along an axis. */
  return (ahead: Matrix4, behind: Matrix4, miss: (point: ClothPoint, axis: number) => number) => {
    change.fill(0);
    for (const [i, point] of points.entries())
      for (let axis = 0; axis < 3; axis++) {
        const by = miss(point, axis);
        for (let k = 0; k < 8; k++) change[k * 3 + axis] += both[i][k] * by;
      }
    shift(ahead, 0);
    shift(behind, 4);
  };
}

/** Where cloth lies on her legs and hips in the row at hand. */
function legShape(parts: readonly string[], unit: number) {
  const bodies = flesh.map(([name, a, b, ra, rb]) => ({
    part: parts.indexOf(name),
    a: a.map(v => v * unit),
    b: b.map(v => v * unit),
    ra: ra * unit,
    rb: rb * unit,
  }));
  const spheres = new Float64Array(bodies.length * balls * 4);
  const pose = (skins: ReadonlyMap<number, Matrix4>) => {
    let n = 0;
    for (const { part, a, b, ra, rb } of bodies) {
      const e = skins.get(part)!.elements;
      for (let k = 0; k < balls; k++) {
        const t = k / (balls - 1),
          [x, y, z] = a.map((v, axis) => v + (b[axis] - v) * t);
        for (let axis = 0; axis < 3; axis++) spheres[n++] = e[axis] * x + e[axis + 4] * y + e[axis + 8] * z + e[axis + 12];
        spheres[n++] = ra + (rb - ra) * t;
      }
    }
  };
  /** How high cloth lies there: over the flesh, and down from it at its sides as steep as a roof. */
  const over = (x: number, z: number) => {
    let high = cloth.road;
    for (let n = 0; n < spheres.length; n += 4) {
      const r = spheres[n + 3] + cloth.over,
        d = Math.hypot(x - spheres[n], z - spheres[n + 2]);
      high = Math.max(high, spheres[n + 1] + (d < r * Math.SQRT1_2 ? Math.sqrt(r * r - d * d) : r * Math.SQRT2 - d));
    }
    return high;
  };
  /** The back of the cloth is drawn up between the legs, or one would look into the skirt from her feet: how high it lies there. */
  const between = (x: number, z: number, tuck: number) => {
    let level = 0,
      all = 0;
    for (let n = 0; n < spheres.length; n += 4) {
      const near = 1 / (0.002 + (x - spheres[n]) ** 2 + 0.3 * (z - spheres[n + 2]) ** 2) ** 2;
      all += near;
      level += near * (spheres[n + 1] - tuck * spheres[n + 3]);
    }
    return Math.max(cloth.road, level / all);
  };

  /** Height of the undersides of both thighs at the knees. */
  const seat = () => (spheres[(balls - 1) * 4 + 1] + spheres[(3 * balls + balls - 1) * 4 + 1]) / 2 - bodies[0].rb - cloth.over;
  return { joints: bodies.map(b => b.part), pose, over, between, seat };
}

const apply = (m: Matrix4, p: readonly number[], share: number, out: number[]) => {
  const e = m.elements;
  for (let axis = 0; axis < 3; axis++) out[axis] += share * (e[axis] * p[0] + e[axis + 4] * p[1] + e[axis + 8] * p[2] + e[axis + 12]);
};

/** Lays the cloth of one row once the front joint is set. */
export function skirtSolver(clip: CrowdClip): ((matrices: Float32Array, base: number) => void) | undefined {
  const { skirt, binds } = clip;
  if (!skirt || !binds) return undefined;
  const back = clip.parts.indexOf(holder),
    socket = clip.parts.indexOf(front),
    bind = (part: number) => new Matrix4().fromArray(binds, part * 16),
    legs = [clip.parts.indexOf('legL'), clip.parts.indexOf('legR')],
    hip = clip.parts.indexOf('hip'),
    unit = new Vector3().setFromMatrixPosition(bind(legs[0]).invert()).y / hipHeight;
  const shape = legShape(clip.parts, unit);
  const moving = [...new Set([...skirt.joints.filter((_, k) => skirt.shares[k] > 0), ...shape.joints, socket, back])],
    bindOf = new Map(moving.map(part => [part, bind(part)])),
    seats = new Map([socket, back].map(part => [part, bind(part).invert()])),
    skins = new Map(moving.map(part => [part, new Matrix4()]));
  const points = clothPoints(skirt, socket, back, unit),
    follow = followThighs(points, skins, socket, legs),
    fit = jointFit(points),
    part = new Matrix4();
  const place = () => {
    for (const { p, s, b, borne, now } of points) {
      now.fill(0);
      for (const [joint, share] of borne) apply(skins.get(joint)!, p, share, now);
      if (s) apply(skins.get(socket)!, p, s, now);
      if (b) apply(skins.get(back)!, p, b, now);
    }
  };
  /** Where every point should lie. */
  const aim = (lying: number, seated: number) => {
    const under = shape.seat();
    for (const { now, goal, ahead, tuck, p, drawn } of points) {
      const [x, y, z] = now,
        beside = [...now],
        leg = skins.get(legs[p[2] > 0 ? 1 : 0])!;
      apply(leg, drawn, lying, beside);
      apply(leg, p, -lying, beside);
      goal[0] = beside[0];
      goal[2] = beside[2];
      const down = Math.max(shape.over(x, z), y - cloth.fall);
      goal[1] = y + lying * (ahead * down + (1 - ahead) * shape.between(x, z, tuck) - y);
      // Up against the thighs, behind the bend of the knees.
      goal[1] += seated * (1 - ahead) * Math.max(0, under - goal[1]);
    }
  };

  return (matrices, base) => {
    for (const [part, skin] of skins) skin.fromArray(matrices, base + part * 16).multiply(bindOf.get(part)!);
    const [left, right] = legs.map(leg => skins.get(leg)!.elements),
      behind = skins.get(back)!;
    behind.elements.fill(0);
    for (const [skin, by] of follow) {
      part.multiplyMatrices(skin, by);
      for (let i = 0; i < 16; i++) behind.elements[i] += part.elements[i];
    }
    const trunk = skins.get(hip)!.elements,
      tall = Math.hypot(trunk[0], trunk[1], trunk[2]),
      facing = trunk[1] / tall,
      // On the way down and up again her thighs face the sky before her chest does.
      lap = (left[1] + right[1]) / (2 * tall),
      lying = Math.max(ease(0.25, 0.75, facing), ease(0.08, 0.32, facing) * ease(0.4, 0.75, lap)),
      // How far a thigh is raised before the hips.
      raised = Math.min(
        ...[left, right].map(leg =>
          Math.atan2(
            -(leg[4] * trunk[0] + leg[5] * trunk[1] + leg[6] * trunk[2]),
            leg[4] * trunk[4] + leg[5] * trunk[5] + leg[6] * trunk[6],
          ),
        ),
      ),
      seated = ease(0.9, 1.3, raised) * ease(0.5, 0.8, trunk[5] / tall) * (1 - lying) * ease(-0.7, -0.3, facing);
    if (lying || seated) {
      shape.pose(skins);
      place();
      aim(lying, seated);
      const ahead = skins.get(socket)!;
      fit(ahead, behind, ({ now, goal }, axis) => goal[axis] - now[axis]);
      for (let round = 0; round < 4; round++) {
        place();
        // What the legs would come through counts more than what hangs a little high.
        fit(ahead, behind, ({ now, goal, ahead: front }, axis) => (axis === 1 ? 1.4 * front * Math.max(0, goal[1] - now[1]) : 0));
      }
      ahead.multiply(seats.get(socket)!).toArray(matrices, base + socket * 16);
    }
    behind.multiply(seats.get(back)!).toArray(matrices, base + back * 16);
  };
}

/** Gauss-Jordan with row exchange. */
function invert(m: number[][]): number[][] {
  const n = m.length,
    a = m.map((row, r) => [...row, ...row.map((_, c) => (r === c ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[best][c])) best = r;
    [a[c], a[best]] = [a[best], a[c]];
    const pivot = a[c][c];
    a[c] = a[c].map(v => v / pivot);
    for (let r = 0; r < n; r++)
      if (r !== c && a[r][c]) {
        const k = a[r][c];
        a[r] = a[r].map((v, i) => v - k * a[c][i]);
      }
  }
  return a.map(row => row.slice(n));
}
