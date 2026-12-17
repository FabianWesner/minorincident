import { DoubleSide, Vector3 } from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  dot,
  float,
  mat4,
  modelWorldMatrix,
  positionGeometry,
  positionLocal,
  mix,
  texture,
  positionWorld,
  renderGroup,
  sin,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { maizeMap } from './district/maize';
import type { Materials } from './Materials';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';

const nearby: number[] = [];
const search = { x: 0, z: 0, r: 22 };
const movers = Array.from({ length: 24 }, () => uniform(new Vector3(-10000, 0, -10000)).setGroup(renderGroup));
const directions = Array.from({ length: 24 }, () => uniform(new Vector3(0, 0, 0)).setGroup(renderGroup));
const ids = new Int32Array(24).fill(-1);
const seen = new Uint8Array(24);
const candidates = Array.from({ length: 21 }, () => ({ id: -1, x: 0, z: 0, speed: 0, vx: 0, vz: 0, score: 0 }));
let candidateCount = 0;
let lastTick = 0;
let lastWorld: SimWorld | undefined;
function put(id: number, x: number, speed: number, z: number, vx: number, vz: number, elapsed: number, reserved = -1): void {
  let slot = reserved >= 0 ? reserved : ids.indexOf(id, 3);
  if (slot < 0) slot = ids.indexOf(-1, 3);
  if (slot < 0) return;
  if (ids[slot] !== id) directions[slot].value.y = 0;
  ids[slot] = id;
  seen[slot] = 1;
  movers[slot].value.set(x, speed, z);
  const strength = Math.min(1, directions[slot].value.y + elapsed * 10);
  directions[slot].value.set(vx, strength, vz);
}
// Keep the nearest shared movers. A modest incumbent bias avoids repeated
// handoffs when two actors are nearly equally distant from the courier.
function consider(id: number, x: number, speed: number, z: number, vx: number, vz: number): void {
  const dx = x - search.x,
    dz = z - search.z;
  const score = (dx * dx + dz * dz) * (ids.indexOf(id, 3) >= 0 ? 0.8 : 1);
  let at = 0;
  while (at < candidateCount && (candidates[at].score < score || (candidates[at].score === score && candidates[at].id < id))) at++;
  if (at >= candidates.length) return;
  const last = Math.min(candidateCount, candidates.length - 1),
    item = candidates[last];
  for (let i = last; i > at; i--) candidates[i] = candidates[i - 1];
  candidates[at] = item;
  item.id = id;
  item.x = x;
  item.z = z;
  item.speed = speed;
  item.vx = vx;
  item.vz = vz;
  item.score = score;
  candidateCount = Math.min(candidateCount + 1, candidates.length);
}
let vehicleElapsed = 0;
let activeVehicle: number | null = null;
let actorWorld: SimWorld;
let actorElapsed = 0;
// SpatialHash can visit matches directly, avoiding a new backing array after
// clearing and repopulating the result on each frame.
function collectActor(id: number): void {
  const e = actorWorld.entities.get(id);
  if (
    !e ||
    e.id === 1 ||
    e.hidden ||
    e.health.current <= 0 ||
    !(e.infected || e.companion) ||
    Math.hypot(e.transform.x - search.x, e.transform.z - search.z) > 22
  )
    return;
  const v = e.survivor?.velocity ?? e.motion?.velocity ?? e.companion?.velocity;
  const vx = v?.x ?? e.locomotion?.vx ?? 0,
    vz = v?.z ?? e.locomotion?.vz ?? 0;
  const speed = Math.hypot(vx, vz);
  if (speed <= 0.1) return;
  if (e.companion) put(e.id, e.transform.x, speed, e.transform.z, vx / speed, vz / speed, actorElapsed, 1);
  else consider(e.id, e.transform.x, speed, e.transform.z, vx / speed, vz / speed);
}
// A reusable callback avoids creating a Map iterator or closure on each frame.
function collectVehicle(car: {
  entity: EntitySnapshot;
  physics: { speed: number; forwardSpeed: number; previous: { x: number; z: number } };
}): void {
  const e = car.entity,
    speed = Math.abs(car.physics.speed);
  if (speed <= 0.1 || Math.hypot(e.transform.x - search.x, e.transform.z - search.z) > 22) return;
  const dx = e.transform.x - car.physics.previous.x,
    dz = e.transform.z - car.physics.previous.z,
    distance = Math.hypot(dx, dz);
  const sign = car.physics.forwardSpeed < 0 ? -1 : 1;
  const vx = distance > 1e-5 ? dx / distance : Math.cos(e.transform.yaw) * sign;
  const vz = distance > 1e-5 ? dz / distance : -Math.sin(e.transform.yaw) * sign;
  if (activeVehicle === e.id) put(e.id, e.transform.x, speed, e.transform.z, vx, vz, vehicleElapsed, 2);
  else consider(e.id, e.transform.x, speed, e.transform.z, vx, vz);
}
/** Clear the shared shader's mover slots when its owning field goes away. */
export function resetCorn(): void {
  for (let i = 0; i < movers.length; i++) {
    movers[i].value.set(-10000, 0, -10000);
    directions[i].value.set(0, 0, 0);
  }
  ids.fill(-1);
  lastWorld = undefined;
}
/** Fixed twenty-four-slot upload: no per-stalk CPU work; the shader bends crop around nearby movers. */
export function updateCorn(world: SimWorld): void {
  const hero = world.entities.get(1);
  if (world !== lastWorld || world.tick < lastTick || !hero) {
    resetCorn();
    lastTick = world.tick;
    lastWorld = world;
    if (!hero) return;
  }
  const elapsed = Math.max(0, Math.min(60, world.tick - lastTick)) / 60;
  lastTick = world.tick;
  seen.fill(0);
  // Keep the courier, corgi and driven vehicle represented in crowded fields.
  const velocity = hero.survivor?.velocity ?? hero.motion?.velocity;
  const hx = velocity?.x ?? hero.locomotion?.vx ?? 0,
    hz = velocity?.z ?? hero.locomotion?.vz ?? 0;
  const heroSpeed = Math.hypot(hx, hz);
  // The courier always holds her slot: standing still in the crop keeps a parted pocket round her, so she stays readable
  // while hidden there (PO 12-17 corn concealment); a zero direction parts the stalks evenly with no forward lean.
  if (!hero.hidden && hero.health.current > 0) {
    const moving = heroSpeed > 0.1;
    put(
      hero.id,
      hero.transform.x,
      moving ? heroSpeed : 0,
      hero.transform.z,
      moving ? hx / heroSpeed : 0,
      moving ? hz / heroSpeed : 0,
      elapsed,
      0,
    );
  }
  search.x = hero.transform.x;
  search.z = hero.transform.z;
  candidateCount = 0;
  actorWorld = world;
  actorElapsed = elapsed;
  world.spatial.query(search, nearby, false, collectActor);
  if (world.systems.vehicles) {
    vehicleElapsed = elapsed;
    activeVehicle = world.systems.vehicles.active;
    world.systems.vehicles.cars.forEach(collectVehicle);
  }
  // Old owners retain their last pose while fading. New owners enter only when
  // a slot is free, so priority changes do not abruptly remove bent stalks.
  for (let i = 0; i < candidateCount; i++) {
    const c = candidates[i];
    put(c.id, c.x, c.speed, c.z, c.vx, c.vz, elapsed);
  }
  for (let i = 0; i < movers.length; i++)
    if (!seen[i] && ids[i] !== -1) {
      directions[i].value.y = Math.max(0, directions[i].value.y - elapsed);
      if (!directions[i].value.y) {
        ids[i] = -1;
        movers[i].value.set(-10000, 0, -10000);
      }
    }
}
export function cornMaterial(materials: Materials) {
  // StaticInstanceAttributes has already applied the placement to positionLocal.
  // Snap in prototype space so translated and half-turned blocks bend at their own roots.
  const row = positionGeometry.x.div(1.08).floor().add(0.5).mul(1.08);
  const station = positionGeometry.z.div(1.09).floor().add(0.5).mul(1.09);
  const root = vec3(row, 0, station);
  const map = maizeMap();
  const card = texture(map, attribute('_maize', 'vec2'));
  const crown = positionGeometry.y.smoothstep(0.36, 2.15);
  const straw = mix(vec3(0.13, 0.28, 0.055), vec3(1, 0.66, 0.16), crown);
  const leaf = mix(straw, attribute('color', 'vec3'), 0.23).mul(card.rgb.mul(0.7).add(0.55));
  const tint = attribute('_placementColor', 'vec3');
  const backlight = leaf.mul(crown.mul(0.38).add(0.075)).mul(tint);
  const material = materials.shaded(leaf, backlight, { opacity: card.a });
  material.addEventListener('dispose', () => map.dispose());
  const placement = mat4(
    attribute('_placement0', 'vec4'),
    attribute('_placement1', 'vec4'),
    attribute('_placement2', 'vec4'),
    attribute('_placement3', 'vec4'),
  );
  const rootWorld = modelWorldMatrix.mul(placement.mul(vec4(root, 1))).xyz;
  // Inactive uniform slots skip the wake calculation, keeping spare crowd capacity cheap.
  material.positionNode = Fn(() => {
    // Explicit assignment keeps this shared value outside every mover branch.
    const weight = float(0).toVar();
    weight.assign(positionLocal.y.smoothstep(0.05, 2.3));
    const result = vec3(0).toVar();
    for (let i = 0; i < movers.length; i++) {
      const actor = movers[i];
      If(directions[i].y.greaterThan(0), () => {
        const delta = rootWorld.xz.sub(actor.xz),
          forward = directions[i];
        // A one-second wake cannot reach beyond speed plus its 1.2 m radius.
        const reach = actor.y.add(1.21);
        If(dot(delta, delta).lessThanEqual(reach.mul(reach)), () => {
          // Estimate when the mover passed each vertex along its recent direction.
          // The swept wake fades to zero after one second without storing per-stalk state.
          const age = dot(delta, forward.xz).negate().div(actor.y.max(0.1)).clamp(0, 1);
          const offset = delta.add(forward.xz.mul(actor.y).mul(age)),
            radius = offset.length();
          // Stalks part away from the body, with a forward lean in its travel direction.
          // The 1.2 m smooth falloff lets them spring back continuously as the mover passes.
          const bend = radius
            .smoothstep(0.12, 1.2)
            .oneMinus()
            .mul(age.smoothstep(0, 1).oneMinus())
            .mul(weight)
            .mul(forward.y.smoothstep(0, 1))
            .mul(0.5);
          // Orient from the mover, not from the swept centerline: that centerline can
          // cross a stalk when the mover turns, reversing a full-strength lean in one tick.
          // Soften the direction near the body so passing directly over a root is smooth.
          const inverseSeparation = dot(delta, delta).max(0.36).inverseSqrt();
          const awayX = delta.x.mul(inverseSeparation),
            awayZ = delta.y.mul(inverseSeparation);
          result.addAssign(vec3(awayX.add(forward.x.mul(0.35)).mul(bend), bend.mul(-0.12), awayZ.add(forward.z.mul(0.35)).mul(bend)));
        });
      });
    }
    const wind = sin(positionWorld.x.mul(0.7).add(positionWorld.z.mul(0.4)).add(materials.wind.mul(1.5)))
      .mul(0.09)
      .mul(weight);
    // Keep roots planted and ease stalks back to full height across two rows.
    // The courier owns slot zero, even when stationary. Use the same falloff
    // across tile boundaries regardless of nearby enemies or camera zoom.
    const distance = rootWorld.xz.sub(movers[0].xz).length();
    const pocket = distance.smoothstep(0.95, 3.2).oneMinus();
    const drop = positionGeometry.y.mul(attribute('_placement1', 'vec4').y).mul(pocket).mul(0.89);
    return positionLocal.add(result).add(vec3(wind, drop.negate(), wind.mul(0.4)));
  })();
  material.side = DoubleSide;
  material.alphaTest = 0.42;
  material.alphaToCoverage = true;
  material.name = 'pal_l10-dry-corn';
  material.userData.batchFeatures = 'corn-field';
  return material;
}
