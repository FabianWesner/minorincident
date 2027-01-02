import { Vector2, Vector3, type Vector4, type Box3, type Camera, type Mesh, type Node } from 'three/webgpu';
import {
  bool,
  dot,
  fract,
  mix,
  normalWorld,
  positionView,
  positionWorld,
  screenCoordinate,
  screenSize,
  screenUV,
  smoothstep,
  uniform,
  renderGroup,
  vec2,
} from 'three/tsl';

/** One player see-through hole shared by every occluder (leaf crowns, buildings, roofs, poles, props).
 * Foliage writes the projected centre/depth/radius each frame; DistrictView projects the complete subject before every render. Screen UV has a top-left origin. */
export const seeThrough = {
  /** Ground-plane depth from the courier towards the Game lens. */
  front: uniform(new Vector3(0, 0, 1)).setGroup(renderGroup),
  /** Ground position for walls batched across both sides of a street. */
  player: uniform(new Vector2()).setGroup(renderGroup),
  /** 1 while the lens stands behind her and looks the way she does. */
  overShoulder: uniform(0).setGroup(renderGroup),
  /** Only non-solid street dressing can pass through the eye on foot. */
  trimDistance: uniform(0).setGroup(renderGroup),
  center: uniform(new Vector2(-10, -10)).setGroup(renderGroup),
  /** View-space z of the courier's farthest body point; only fragments nearer the camera are cut. */
  depth: uniform(0).setGroup(renderGroup),
  radius: uniform(0.1).setGroup(renderGroup),
  /** Hole radius for solid occluders (screen-height units): covers the courier or the complete player vehicle. */
  solidRadius: uniform(0.17).setGroup(renderGroup),
  /** Solid reveal is immediate, including the first presented frame. */
  strength: uniform(0).setGroup(renderGroup),
  /** A building encloses the lens; only that placement clears its foreground. */
  cover: uniform(0).setGroup(renderGroup),
  /** World height of the subject's lowest point (feet or tyres). Solid occluders retain the support surface below it. */
  floor: uniform(0).setGroup(renderGroup),
  /** Share of an occluder that survives inside the clear disc. 0 for the courier and her corgi (no dither dots over the figures; the disc is cut clean),
   * .35 while the player drives or rides a vehicle so a faded car or bus still reads as one. */
  retain: uniform(0).setGroup(renderGroup),
  /** 1 while the courier is on foot: vehicle hulls cut a clean, depth-limited disc (no retained dither share). */
  hullClean: uniform(0).setGroup(renderGroup),
  /** On-foot hull disc from the courier's own box (no corgi or group union): centre, radius (screen heights), far depth. */
  hullCenter: uniform(new Vector2(-10, -10)).setGroup(renderGroup),
  hullRadius: uniform(0).setGroup(renderGroup),
  hullDepth: uniform(0).setGroup(renderGroup),
  /** (metro tunnel and station) uses a clean silhouette cut instead of fragment dither (stipple on the arches). */
  solidSilhouette: uniform(0).setGroup(renderGroup),
  /** Height above her feet that solid occluders always keep (vertical faces; support faces keep .08 m more). 0.22 everywhere;
   * horizontal support faces retain at least .45 m. 0.42 in the metro, whose rails rise 0.4 m above the track bed she walks on: a lower band sliced the
   * rail web and crown into a saw-tooth around her. */
  keepBand: uniform(0.22).setGroup(renderGroup),
  /** 1 while rooms under a roof are sawn open for the view from above (SectionCut.ts). */
  section: uniform(0).setGroup(renderGroup),
  /** Legacy boss-mask diagnostic: the current Alpha-sized Mega stays opaque. */
  bossStrength: uniform(0).setGroup(renderGroup),
  /** Boss hole radius in screen heights (the boss hole is about a courier wide, not a survivor group). */
  bossRadius: uniform(0.12).setGroup(renderGroup),
};

/** Placements lower than this never count as occluders (DistrictView's camera-to-courier tests) and are never cut.
 * At zoom 0.66 the group-sized solid hole spans most of the frame, and a
 * bench nearer the camera than the courier lost everything above 0.3 m (planks, back) while a building occluded her. */
export const occluderMinHeight = 1.1;
/** LOD0 carries detail (lids, handles) the lower LODs lack, so a prop just under the limit at LOD1 (the height DistrictView classifies by) can draw a few cm above it at LOD0.
 * Every LOD of such a prop must stay uncut, else the hero batch carries the cut material the classification says it never has (forecourt recycling bin, 1.1165 m at LOD0). */
export const lodHeightSlack = 1.1;

/** Soft circular mask around the courier: 0 at the centre, 1 outside the radius and behind the courier. */
export const seeThroughHole = (scale = 1, radius: Node<'float'> = seeThrough.radius, inner = 0.55) =>
  positionView.z.greaterThan(seeThrough.depth).select(
    smoothstep(
      radius.mul(inner * scale),
      radius.mul(scale),
      screenUV
        .sub(seeThrough.center)
        .mul(vec2(screenSize.x.div(screenSize.y), 1))
        .length(),
    ),
    1,
  );

export const screenNoise = () => fract(fract(dot(screenCoordinate.xy.floor(), vec2(0.06711056, 0.00583715))).mul(52.9829189));

function behindPlayer() {
  return positionWorld.xz.dot(seeThrough.front.xy).add(seeThrough.front.z).lessThanEqual(0);
}

const localEye = new Vector3();
const trimSpan = new Vector3();

/** Fade a small freestanding panel as one piece. A depth cut through its
 * bars exposes the far faces at the centre of the picture. */
export function keepTrim() {
  const coverage = uniform(1).onObjectUpdate(({ camera, object }) => {
    const reach = seeThrough.trimDistance.value;
    if (!reach || !camera || !object) return 1;
    const box = (object as Mesh).geometry.boundingBox;
    if (!box) return 1;
    const span = box.getSize(trimSpan);
    if (span.y > 3 || Math.max(span.x, span.z) > 4 || Math.min(span.x, span.z) > 1.5) return 1;
    camera.getWorldPosition(localEye);
    const gap = box.distanceToPoint(object.worldToLocal(localEye));
    return Math.max(0, Math.min(1, (gap - 0.12) / reach));
  });
  return seeThroughKeep().and(coverage.greaterThan(screenNoise()));
}

/** A gantry can fill the lens on the way up. Keep the 5.7 m road and the rails beside
 * the courier intact. This runs on the original deck mesh as well as placed instances. */
export const keepDeckSign = () =>
  positionWorld.y.lessThanEqual(seeThrough.floor.add(1.6).max(5.85))
    .or(seeThrough.strength.lessThan(0.5))
    .or(positionView.z.negate().smoothstep(3, 5).greaterThan(screenNoise()));

/** Solid occluders use a tighter circle than leaf crowns: a lamp post beside the courier stays whole.
 * They dissolve with an ordered (interleaved gradient noise) dither instead of blending, so
 * they stay opaque, depth-writing and in their batch. Horizontal supports through 0.45 m above the courier's feet (ground, kerbs, lawns, and the deck or stair she stands on) are kept:
 * The cut dissolved a jagged hole in the floor under the gunner.
 * As the `maskNode` of a lit material pass `normalWorldGeometry` for `facing`: the mask is built before the light, and a `normalWorld`
 * asked for there leaves every light without a direction, so the surface is drawn pure black. */
export const seeThroughKeep = (eligible?: Node<'float'>, deck = false, facing: Node<'vec3'> = normalWorld) => {
  // fix68-a: `deck` (the raised highway ramp) keeps everything up to 1.6 m above her feet, so the 0.95 m jersey rails and the
  // deck edge she walks along stay whole; only the gantry and lamp heads above head height dissolve.
  // QA #48 (pharmacy): the kept 0.3 m band of a wall standing right in front of her drew its top edge across her feet, so she read as
  // standing on the roof edge. Support surfaces (facing up) keep the 0.3 m band; vertical faces keep 0.22 m, so 20 cm kerbs stay whole.
  // A courier on the street must not cut the adjacent 0.4 m station apron.
  // Preserve step-height horizontal tops while vertical cover keeps its tight band.
  const cuttable = positionWorld.y
    .greaterThan(seeThrough.floor.add(seeThrough.keepBand.add(0.08).max(deck ? 1.6 : 0.45)))
    .or(
      facing.y
        .lessThan(0.5)
        .and(positionWorld.y.greaterThan(seeThrough.floor.add(deck ? seeThrough.keepBand.max(1.6) : seeThrough.keepBand))),
    );
  const hole = cuttable.select(mix(1, seeThroughHole(1, seeThrough.solidRadius, 0.85), seeThrough.strength), 1);
  const noise = screenNoise();
  // A true building occluder fades as one object, including walls and roof.
  // Screen-space ordered noise gives the instanced opaque batch a soft dissolve
  // without depth-cutting the near wall into a floating roof/rear-wall slab.
  // A placement enclosing most of the lens cannot leave a roof across the
  // entire viewport. Its foreground surfaces clear, while supports and surfaces
  // behind the subject stay intact. Other placements keep the bounded disc.
  // The ramp's bounding box encloses the camera whenever she stands on it, which would clear every surface nearer than her (a straight
  // cut through the deck): the deck mode never takes the lens branch.
  const lens = deck
    ? undefined
    : eligible
        ?.greaterThan(1.5)
        .and(seeThrough.strength.greaterThan(0.5))
        .and(positionView.z.greaterThan(seeThrough.depth))
        .and(positionWorld.y.greaterThan(seeThrough.floor.add(0.08)));
  // Buildings (placements): fully clear the centre. A retained opaque core stacked foreground walls into a dark floating blob.
  const keep = seeThrough.solidSilhouette.greaterThan(0.5).select(hole.greaterThan(0.5), hole.greaterThan(noise));
  // Vehicles and props retain a screen-stable share of their surface inside the disc (retain = .35 while the player drives or
  // rides, 0 for the courier and her corgi on foot: no dither dots over the figures). Shared noise across layers keeps the rest open.
  const retained = hole.mul(seeThrough.retain.oneMinus()).add(seeThrough.retain);
  const silhouette = seeThrough.solidSilhouette.greaterThan(0.5).select(retained.greaterThan(0.5), retained.greaterThan(noise));
  const ordinary = lens ? keep.and(lens.not()) : keep;
  // Leave the subject clear as soon as the wall crosses the sight line. The
  // rest of its pixels and shadow return gradually as she rounds a corner.
  // The projected box includes companions and the floor. A high fragment
  // on a back wall can be closer in view space than the courier's feet.
  const behind = behindPlayer();
  if (!eligible) {
    // In one street mesh the end of the opposite wall can project
    // ahead of her along the alley. Only open the camera side of
    // each axis on foot. A vehicle needs its full silhouette. From
    // behind her the lens can look along an axis, which kept half of
    // what stood in front of it. The opening is narrow there anyway.
    const side = positionWorld.xz.sub(seeThrough.player).mul(seeThrough.front.xy);
    const across = side.x.min(side.y).lessThan(0).and(seeThrough.retain.equal(0)).and(seeThrough.overShoulder.equal(0));
    return behind.or(silhouette).or(across);
  }
  const fade = restored(eligible).oneMinus();
  // Nothing stays at the end of the fade: a share that is kept lies as a net of dots over everybody behind the wall.
  // The foundation outline (CutawayWalls) says that there is a building.
  const whole = noise.greaterThan(seeThrough.strength.mul(fade.max(hole.oneMinus().mul(fade.mul(12).min(1)))));
  // Of a building the walls beyond her stay. A vehicle beside her goes with all its parts.
  return behind.and(eligible.lessThan(4.5)).or(eligible.lessThan(0.5)).or(eligible.greaterThan(2.5).select(whole, ordinary));
};

/** Foreground detail which has its own visibility rule from above. Test the actual
 * fragments against her projected body, even when a ray misses a narrow upright. */
export const keepBehind = (otherwise: Node<'bool'> = bool(true)) =>
  // Early material masks run before the surface normal is available. The
  // on-foot hull test uses just position and her own projected box.
  seeThrough.overShoulder.greaterThan(0).select(seeThroughKeepHull(), otherwise);

/** 0..1: how much of a placement that fades as a whole is there (`cutMode`: 3..4, or 5..6 for one that goes in one piece). */
const restored = (mode: Node<'float'>) => mode.greaterThan(4.5).select(mode.sub(5), mode.sub(3));

/** The same instance blend in the shadow map, with a stable texel pattern. */
export function placementShadow(mode: Node<'float'>) {
  const noise = screenNoise();
  // A vehicle leaves its shadow: something still stands in the way there.
  return mode.lessThan(2.5).or(mode.greaterThan(4.5)).or(restored(mode).greaterThan(noise));
}

/** A closed hull has no playable interior. Clear its full depth inside the
 * same bounded opening, so cutting its near wall cannot expose an unlit rear
 * step or chassis fragment behind the courier. Eligibility is still tested
 * against the camera-to-subject segments before this mode is enabled. */
export const seeThroughKeepHull = () => {
  const distance = screenUV
    .sub(seeThrough.center)
    .mul(vec2(screenSize.x.div(screenSize.y), 1))
    .length();
  const hole = mix(1, smoothstep(seeThrough.solidRadius.mul(0.85), seeThrough.solidRadius, distance), seeThrough.strength);
  const noise = screenNoise();
  const retained = hole.mul(seeThrough.retain.oneMinus()).add(seeThrough.retain);
  // On foot the cut is a clean disc edge with no dither and only hull fragments nearer the lens than
  // the courier go, so a truck she stands beside keeps its far half instead of dissolving into road-coloured noise.
  // The disc is her own projected box, so only hull pixels over her body and nearer than her are removed.
  const own = screenUV
    .sub(seeThrough.hullCenter)
    .mul(vec2(screenSize.x.div(screenSize.y), 1))
    .length();
  const clean = positionView.z
    .lessThanEqual(seeThrough.hullDepth)
    .or(own.greaterThan(seeThrough.hullRadius))
    .or(seeThrough.strength.lessThan(0.5));
  return positionWorld.y
    .lessThanEqual(seeThrough.floor.add(0.08))
    .or(behindPlayer())
    .or(seeThrough.hullClean.greaterThan(0.5).select(clean, retained.greaterThan(noise)));
};

/** A vehicle whose hull opens only over her (`courierCut`), in a level where vehicles go as a whole or not at all (`cutMode` 5..6). */
export const seeThroughKeepPlacedHull = (mode: Node<'float'>) =>
  mode.greaterThan(4.5).select(mode.greaterThan(5.99).or(seeThroughKeep(mode)), seeThroughKeepHull());

/** Mega Alpha dither (same noise as solid occluders): only boss fragments nearer the lens than the courier's far body point and inside a small
 * disc around her are dropped, so a boss standing in front keeps its silhouette, arms and red eyes while the courier stays readable. */
export const seeThroughKeepBoss = () => {
  const hole = mix(1, seeThroughHole(1, seeThrough.bossRadius, 0.6), seeThrough.bossStrength);
  const noise = screenNoise();
  return hole.greaterThan(noise);
};

/** The screen radius can cover a group, but the depth belongs to the player. `overShoulder`: the lens stands beside her, so the
 * plane follows the viewing direction; one square to the line from the lens to her runs slantwise into the car she faces. */
export function revealFront(camera: Camera, player?: { x: number; z: number }, room?: Vector4, overShoulder = false): void {
  const plane = seeThrough.front.value;
  seeThrough.overShoulder.value = +(overShoulder && !!player);
  if (!player) {
    plane.set(0, 0, 1);
    return;
  }
  const x = overShoulder ? camera.matrixWorld.elements[8] : camera.position.x - player.x;
  const z = overShoulder ? camera.matrixWorld.elements[10] : camera.position.z - player.z;
  const length = Math.hypot(x, z);
  if (length < 0.001) {
    plane.set(0, 0, 1);
    return;
  }
  // An open room has a single mesh for foreground walls and rear furniture.
  // Never reach past its middle into that furniture when she walks among it.
  let depth = player.x * x + player.z * z;
  if (room && room.z > 0 && room.w > 0) depth = Math.max(depth, room.x * x + room.y * z);
  plane.set(x / length, z / length, -depth / length);
  seeThrough.player.value.set(player.x, player.z);
}

/** The CPU side of the same plane, for the choice of what may open at all: true for a point level with her or ahead of her. */
export function beyondHer(point: { x: number; z: number }): boolean {
  const { x, y, z } = seeThrough.front.value;
  return point.x * x + point.z * y + z <= 0;
}

const revealCorner = new Vector3();
/** Project the subject (courier or whole player vehicle) into the shared hole uniforms: the fully clear inner disc encloses every corner, depth is its nearest point.
 * Also used by scenes without a DistrictView, so Scene Lab asset-only scenes reveal the courier the same way. */
export function projectReveal(camera: Camera & { aspect: number }, box: Box3): void {
  seeThrough.floor.value = box.min.y;
  const { u, v, radius, depth } = projectBox(camera, box);
  seeThrough.center.value.set(u, v);
  seeThrough.solidRadius.value = radius / 0.85;
  seeThrough.depth.value = depth - 0.05;
}
/** The courier's own on-foot hull disc: no union, enclosing circle of her projected box. */
export function projectHullReveal(camera: Camera & { aspect: number }, box: Box3 | undefined): void {
  if (!box) {
    seeThrough.hullCenter.value.set(-10, -10);
    seeThrough.hullRadius.value = 0;
    return;
  }
  const { u, v, radius, depth } = projectBox(camera, box);
  seeThrough.hullCenter.value.set(u, v);
  seeThrough.hullRadius.value = radius;
  seeThrough.hullDepth.value = depth - 0.05;
}
function projectBox(camera: Camera & { aspect: number }, box: Box3): { u: number; v: number; radius: number; depth: number } {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity,
    depth = Infinity;
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        revealCorner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        depth = Math.min(depth, revealCorner.z);
        revealCorner.set(x, y, z).project(camera);
        const u = revealCorner.x * 0.5 + 0.5,
          v = 0.5 - revealCorner.y * 0.5;
        left = Math.min(left, u);
        right = Math.max(right, u);
        top = Math.min(top, v);
        bottom = Math.max(bottom, v);
      }
  return { u: (left + right) / 2, v: (top + bottom) / 2, radius: Math.hypot((right - left) * camera.aspect, bottom - top) / 2, depth };
}
