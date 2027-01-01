import { Box3, Mesh, Raycaster, Vector3, type Object3D } from 'three/webgpu';
import type { DistrictWorld } from '../../sim/world/DistrictWorld';
import { isStructuralOccluder, wallDressing, worldAssets } from '../../content/assets/worldDefinitions';
import { staticCollision } from '../../content/assets/staticCollision';
import manifest from '../../assets/manifest.json' with { type: 'json' };
import type { AssetDef } from '../../assets/types';
import type { View } from '../View';
import { beyondHer, occluderMinHeight, projectReveal, seeThrough } from '../SeeThrough';
import { boxPoints, hidesChest, hidesSubject, hidesWalker, sightEntry, type SightBox } from './sightBox';
import { drawnBetween } from './drawnBetween';
import type { DistrictParts, DressingEntry, LodBatch } from './DistrictBuild';
import { viewConfigOf } from '../../presentation/levelPresentation';
import { assetView } from '../../assets/viewTraits';

/** Distance (m) beyond a tall prop's footprint within which a courier it covers counts as tucked against it. */
const tuckMargin = 1.5;
/** Feet this far above a placement's base inside its footprint stand on it (ramp deck, platform), not beside it. */
const standOnLift = 0.3;
/** Nobody stands here: every roof goes back on. */
const outside = { x: Infinity, z: Infinity };
/** A lens at her height looks through windows and doors: rooms this near (m) are furnished. */
const furnishedRange = 22;
/** District visibility policy: which placements the courier see-through cuts, closed building interiors, lifted roofs
 * and the health-bar line of sight. Reads the built parts; changed interiors are handed back for repartitioning. */
export class DistrictOcclusion {
  constructor(
    /** Only what the policy reads, live (the build fills these after construction). */
    private readonly parts: Pick<DistrictParts, 'lodBatches' | 'dressingEntries' | 'maxBarTerrainHeight' | 'stepEdges'>,
    private readonly world: DistrictWorld,
    /** Re-select the LOD partition of a batch whose interior placements changed. */
    private readonly repartition: (entry: LodBatch, view: View) => void,
    private readonly repartitionDressing: (entry: DressingEntry) => void,
  ) {}
  /** Set the highest terrain column that can occlude a health bar. */
  setTerrainHeight(height: number): void {
    this.parts.maxBarTerrainHeight = height;
  }
  /** Interior culling counters for getState(). */
  interiorState() {
    return {
      cpuMs: this.interiorCpuMs,
      buildings: this.interiorBuildings.length,
      hiddenBuildings: this.interiorBuildings.filter(b => !b.visible).length,
      placements: this.interiorBuildings.reduce((n, b) => n + b.props.length, 0),
    };
  }
  /** Asset id whose placements the see-through cut leaves whole this frame (an objective building that must read as itself). */
  keepWhole: string | null = null;
  /** Placement whose roof stays visible during a story exterior shot. */
  keepRoof: string | null = null;
  /** Visible indoor rescue beat uses the existing roof cutaway. */
  marketRescueCutaway = false;
  /** Scene Lab A/B baseline: submit interiors of closed buildings too. */
  interiorCullOff = false;
  private interiorCpuMs = 0;
  private interiorRevision = 0;
  private appliedInteriorRevision = -1;
  private appliedInteriorCullOff = false;
  private appliedHeroLevel = false;
  private readonly interiorPose = { x: Infinity, y: Infinity, z: Infinity };
  private readonly interiorBuildings: {
    entry: LodBatch;
    ref: Object3D;
    props: { entry: LodBatch | DressingEntry; ref: Object3D }[];
    visible: boolean;
  }[] = [];
  /** Reveal and interior state for this frame: roofs, the courier see-through cut and closed interiors. Runs after the foliage update. */
  courierOccluded = false;
  /** A tall plant prop she is tucked against covers her this frame (its foreground is lens-cut; she also draws in the depth slice). */
  courierTucked = false;
  /** Level-specific (s236): a building between the lens and the courier or corgi fades as one object; every other level keeps the bounded lens cut. */
  wholeBuildings = false;
  /** The same for vehicles, in the levels that choose between the two: a hull cut open leaves a wheel and a slab of bodywork in the air. */
  wholeVehicles = false;
  private vehicleSilhouette = false;
  private lastRevealTime = -Infinity;
  private readonly lastCamera = new Vector3();
  update(
    view: View,
    reveal: boolean,
    player?: { x: number; y: number; z: number },
    subject?: Box3,
    vehicleSilhouette = false,
    companion?: { x: number; y: number; z: number },
    seconds?: number,
    members?: readonly Box3[],
  ): void {
    // Smooth only continuous camera moves. Spawn, teleport and scripted poses
    // must present the final reveal immediately, even while the clock is paused.
    const elapsed = seconds === undefined ? Infinity : seconds - this.lastRevealTime;
    const animate = elapsed >= 0 && !view.storyShot && this.lastCamera.distanceToSquared(view.camera.position) < 4;
    this.lastCamera.copy(view.camera.position);
    this.lastRevealTime = seconds ?? -Infinity;
    this.courierOccluded = this.courierTucked = false;
    this.vehicleSilhouette = vehicleSilhouette;
    if (player) this.updateRoofs(view.heroLevel ? outside : player);
    // From behind her, a fence or a wall the lens has to stand beyond is cut like in the game view.
    reveal &&= (!view.heroLevel || (view.streetLevel && !!view.behind)) && !view.freeLine;
    seeThrough.floor.value = player ? Math.max(0, player.y - 0.7) : 0;
    seeThrough.cover.value = 0;
    // The shader tests actual foreground fragments, including gates and car roofs that a chest ray misses.
    // Open immediately at spawn, teleport and checkpoint restore; never widen to the screen edges.
    seeThrough.strength.value = player && reveal && !this.seeThroughOff ? 1 : 0;
    this.occluderId = '';
    this.cutPlacements.clear();
    this.lensPlacements.clear();
    if (!player || !reveal || this.seeThroughOff) {
      this.updateCutPlacements();
      this.updateInteriors(view, player);
      return;
    }
    const feet = player.y - 0.7;
    const box =
      subject ??
      this.subjectBox.set(
        this.holeTarget.set(player.x - 0.55, feet, player.z - 0.55),
        this.holeCorner.set(player.x + 0.55, feet + 1.9, player.z + 0.55),
      );
    projectReveal(view.camera, box);
    if (this.seeThroughReference) {
      this.updateCutPlacements(true);
      this.updateInteriors(view, player);
      seeThrough.solidRadius.value = 3;
      seeThrough.strength.value = 1;
      return;
    }
    // Only the placements that actually sit between the lens and some part of the subject (courier or whole player vehicle) are eligible for the cut.
    this.occludedSubject(view, box, player, companion, members);
    if (this.keepWhole)
      for (const entry of this.parts.lodBatches)
        if (entry.id === this.keepWhole)
          for (const ref of entry.refs) {
            this.cutPlacements.delete(ref);
            this.lensPlacements.delete(ref);
          }
    // Clear only the foreground of placements that enclose most of the lens.
    // The normal courier disc stays bounded; player angle and zoom stay fixed.
    seeThrough.cover.value = +(this.lensPlacements.size > 0);
    this.updateCutPlacements(false, animate ? Math.min(1, elapsed / 0.18) : 1);
    this.updateInteriors(view, player);
  }
  /** Resolve ownership once from oriented building footprints, independently of asset/placement names. */
  tagInteriors(): void {
    for (const entry of this.parts.lodBatches)
      if (worldAssets[entry.id].category === 'building' && /^bld\./.test(entry.id))
        for (const ref of entry.refs) {
          this.interiorBuildings.push({ entry, ref, props: [], visible: true });
        }
    const props = [
      ...this.parts.lodBatches.filter(e => worldAssets[e.id].category === 'prop' && !worldAssets[e.id].foliage),
      ...this.parts.dressingEntries.filter(e => (manifest as AssetDef[]).find(a => a.id === e.id)?.category === 'prop'),
    ];
    // Ownership is resolved once at assembly. A building's enclosure frame is
    // identical for every prop; computing it per pair allocates millions of
    // temporary frames in the scenery pass.
    const buildings = this.interiorBuildings.map(building => {
      const foot = DistrictOcclusion.enclosure(building.entry);
      const frame = DistrictOcclusion.footFrame({ foot, origin: building.entry.origin }, building.ref, false);
      const [c, s] = frame;
      return {
        building,
        foot,
        frame,
        halfX: Math.abs(c * foot.hx * building.ref.scale.x) + Math.abs(s * foot.hz * building.ref.scale.z),
        halfZ: Math.abs(s * foot.hx * building.ref.scale.x) + Math.abs(c * foot.hz * building.ref.scale.z),
      };
    });
    for (const entry of props)
      for (const ref of entry.refs) {
        const [pc, ps, px, pz] = DistrictOcclusion.footFrame(entry, ref);
        const corners = [-entry.foot.hx, entry.foot.hx].flatMap(dx =>
          [-entry.foot.hz, entry.foot.hz].map(dz => [
            px + dx * ref.scale.x * pc + dz * ref.scale.z * ps,
            pz - dx * ref.scale.x * ps + dz * ref.scale.z * pc,
          ]),
        );
        const owner = buildings.find(({ building: b, foot, frame: [c, s, x, z], halfX, halfZ }) => {
          // A fully contained rectangle also contains its centre. This broad
          // rejection is padded so boundary rounding still reaches the exact test.
          if (
            Math.abs(px - x) > halfX + 0.001 ||
            Math.abs(pz - z) > halfZ + 0.001 ||
            ref.position.y < b.ref.position.y ||
            ref.position.y + entry.height * ref.scale.y >= b.ref.position.y + b.entry.height * b.ref.scale.y
          )
            return false;
          // The LOD0 bounds of a building include its open
          // apron/forecourt slabs. Only the walled enclosure is an interior; fall back to the bounds without wall boxes.
          // Require the complete prop footprint within the building, so doorstep/street furniture stays drawn.
          for (const [cx, cz] of corners) {
            const wx = cx - x,
              wz = cz - z;
            if (
              Math.abs((wx * c - wz * s) / b.ref.scale.x) >= foot.hx - 0.2 ||
              Math.abs((wx * s + wz * c) / b.ref.scale.z) >= foot.hz - 0.2
            )
              return false;
          }
          return true;
        });
        if (owner) {
          owner.building.props.push({ entry, ref });
          ref.userData.interiorBuilding = owner.building.ref;
        }
      }
  }
  /** Runs after reveal selection and applies changed buildings before this frame renders, even with a stationary camera. */
  private updateInteriors(view: View, player?: { x: number; y: number; z: number }): void {
    const started = performance.now();
    const x = player?.x ?? Infinity,
      y = player?.y ?? Infinity,
      z = player?.z ?? Infinity;
    if (
      this.appliedInteriorRevision === this.interiorRevision &&
      this.appliedInteriorCullOff === this.interiorCullOff &&
      this.appliedHeroLevel === view.heroLevel &&
      this.interiorPose.x === x &&
      this.interiorPose.y === y &&
      this.interiorPose.z === z
    ) {
      this.interiorCpuMs = performance.now() - started;
      return;
    }
    this.interiorPose.x = x;
    this.interiorPose.y = y;
    this.interiorPose.z = z;
    this.appliedInteriorRevision = this.interiorRevision;
    this.appliedInteriorCullOff = this.interiorCullOff;
    this.appliedHeroLevel = view.heroLevel;
    let changed: Set<LodBatch | DressingEntry> | undefined;
    for (const building of this.interiorBuildings) {
      const { entry, ref } = building;
      const [c, s, x, z] = DistrictOcclusion.footFrame(entry, ref);
      const dx = (player?.x ?? Infinity) - x,
        dz = (player?.z ?? Infinity) - z;
      const inside =
        !!player &&
        Math.abs((dx * c - dz * s) / ref.scale.x) < entry.foot.hx &&
        Math.abs((dx * s + dz * c) / ref.scale.z) < entry.foot.hz &&
        player.y >= ref.position.y &&
        player.y < ref.position.y + entry.height * ref.scale.y;
      const near = view.heroLevel && Math.hypot(dx, dz) < furnishedRange;
      const visible = this.interiorCullOff || inside || near || ref.userData.occluder === true;
      if (building.visible === visible) continue;
      building.visible = visible;
      for (const batch of [entry.hero, entry.near, entry.far]) batch.interiorVisible(visible, ref);
      for (const prop of building.props) {
        prop.ref.userData.interiorHidden = !visible;
        (changed ??= new Set()).add(prop.entry);
      }
    }
    for (const entry of changed ?? []) {
      if ('hero' in entry) this.repartition(entry, view);
      else this.repartitionDressing(entry);
    }
    this.interiorCpuMs = performance.now() - started;
  }
  // Legacy footprint probes remain available for diagnostics; they no longer control reveal.
  /** How far in front of the lens a solid occluder counts as filling the view. Measured at Kessler's Hardware
   * (blank viewport): the 35° follow camera saw its pitched roof 2.5-6 m away in every screen quarter. */
  static readonly hugDistance = 8;
  private readonly lensRay = new Vector3();
  private readonly lensPoint = new Vector3();
  private static readonly footFrames = new WeakMap<
    Object3D,
    {
      entry: Pick<LodBatch, 'foot' | 'origin'>;
      px: number;
      pz: number;
      qy: number;
      qw: number;
      sx: number;
      sz: number;
      frame: [number, number, number, number];
    }
  >();
  readonly cutPlacements = new Set<Object3D>();
  private readonly lensPlacements = new Set<Object3D>();
  /** QA reference: retain the production enclosure selection, but clear only
   * explicitly allowed placements. Called after interior visibility is settled. */
  probeLensCut(allowed: readonly string[]): void {
    for (const entry of this.parts.lodBatches) {
      if (entry.height < occluderMinHeight && !isStructuralOccluder(entry.id)) continue;
      for (const ref of entry.refs) {
        const id = `${entry.id}@${(ref.position.x + entry.origin[0]).toFixed(1)},${(ref.position.z + entry.origin[1]).toFixed(1)}`;
        const lens = seeThrough.cover.value === 1 && this.lensPlacements.has(ref) && allowed.includes(id);
        const whole = this.fadesWhole(entry.id);
        for (const batch of [entry.hero, entry.near, entry.far]) batch.seeThrough(lens, ref, lens, whole);
      }
    }
  }
  private fadesWhole(id: string): boolean {
    return id.startsWith('veh.') ? this.wholeVehicles : this.wholeBuildings && worldAssets[id].category === 'building';
  }
  private *blockers(): Iterable<LodBatch | DressingEntry> {
    yield* this.parts.lodBatches;
    for (const entry of this.parts.dressingEntries) if (wallDressing.has(entry.id)) yield entry;
  }
  private updateCutPlacements(all = false, step = 1): void {
    for (const entry of this.blockers()) {
      if ('batch' in entry) {
        for (const ref of entry.refs) {
          const enabled = all || this.cutPlacements.has(ref);
          if (ref.userData.occluder !== enabled) entry.batch.seeThrough(enabled, ref);
        }
        continue;
      }
      // Only a bounded cut exposes the inside of a shell. With a whole
      // building dissolve the inward-facing plaster would remain as a slab.
      if (entry.liner) entry.liner.visible = !this.wholeBuildings;
      if (entry.height < occluderMinHeight && !isStructuralOccluder(entry.id)) continue;
      const whole = this.fadesWhole(entry.id);
      for (const ref of entry.refs) {
        let enabled = all || this.cutPlacements.has(ref);
        const lens = this.lensPlacements.has(ref);
        const previous = ref.userData.wholeFade ?? 0,
          onePiece = whole && entry.id.startsWith('veh.');
        const fade = whole && entry.id !== this.keepWhole ? (enabled ? Math.min(1, previous + step) : Math.max(0, previous - step)) : 0;
        if (fade > 0 && !enabled) {
          this.cutPlacements.add(ref);
          enabled = true;
        }
        if (
          previous === fade &&
          ref.userData.occluder === enabled &&
          !!ref.userData.lensOccluder === lens &&
          !!ref.userData.wholeOccluder === (enabled && whole) &&
          !!ref.userData.onePiece === onePiece
        )
          continue;
        if (worldAssets[entry.id].category === 'building' && ref.userData.occluder !== enabled) this.interiorRevision++;
        ref.userData.wholeFade = fade;
        ref.userData.onePiece = onePiece;
        entry.hero.seeThrough(enabled, ref, lens, whole);
        entry.near.seeThrough(enabled, ref, lens, whole);
        entry.far.seeThrough(enabled, ref, lens, whole);
      }
    }
  }
  /** Local frame of a placement's real footprint (yaw only): `[cos, sin, centre x, centre z]` on the district plane. */
  private static readonly enclosures = new Map<string, LodBatch['foot']>();
  /** Local footprint of a building's walls: the union of its collision boxes at least 2 m tall (slabs, steps and
   * kerbs excluded). Buildings without wall boxes keep their LOD0 footprint. */
  static enclosure(entry: Pick<LodBatch, 'foot' | 'id'>): LodBatch['foot'] {
    let foot = this.enclosures.get(entry.id);
    if (!foot) {
      const walls = (staticCollision[entry.id]?.boxes ?? []).filter(b => b.max[1] - b.min[1] >= 2);
      if (!walls.length) foot = entry.foot;
      else {
        const x0 = Math.min(...walls.map(b => b.min[0])),
          x1 = Math.max(...walls.map(b => b.max[0])),
          z0 = Math.min(...walls.map(b => b.min[2])),
          z1 = Math.max(...walls.map(b => b.max[2]));
        foot = { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2 };
      }
      this.enclosures.set(entry.id, foot);
    }
    return foot;
  }
  private static footFrame(entry: Pick<LodBatch, 'foot' | 'origin'>, ref: Object3D, cache = true): [number, number, number, number] {
    const cached = cache ? this.footFrames.get(ref) : undefined;
    // Placement geometry is static; pushed props invalidate by their actual transform.
    // Reuse the frame across the camera ray and all forty lens samples.
    if (
      cached &&
      cached.entry === entry &&
      cached.px === ref.position.x &&
      cached.pz === ref.position.z &&
      cached.qy === ref.quaternion.y &&
      cached.qw === ref.quaternion.w &&
      cached.sx === ref.scale.x &&
      cached.sz === ref.scale.z
    )
      return cached.frame;
    const yaw = 2 * Math.atan2(ref.quaternion.y, ref.quaternion.w),
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      { cx, cz } = entry.foot;
    const frame: [number, number, number, number] = [
      c,
      s,
      ref.position.x + entry.origin[0] + cx * ref.scale.x * c + cz * ref.scale.z * s,
      ref.position.z + entry.origin[1] - cx * ref.scale.x * s + cz * ref.scale.z * c,
    ];
    if (cache)
      this.footFrames.set(ref, {
        entry,
        px: ref.position.x,
        pz: ref.position.z,
        qy: ref.quaternion.y,
        qw: ref.quaternion.w,
        sx: ref.scale.x,
        sz: ref.scale.z,
        frame,
      });
    return frame;
  }
  /** A tall solid placement sits right in front of the lens: points 1..hugDistance m along the centre and
   * the four quarter-screen rays (at least three of the five) fall inside its conservative upright box. */
  private huggedOccluder(view: View): boolean {
    const camera = view.camera,
      o = camera.position,
      near: {
        ref: Object3D;
        frame: [number, number, number, number];
        sx: number;
        sz: number;
        hx: number;
        hz: number;
        y0: number;
        y1: number;
      }[] = [];
    for (const entry of this.parts.lodBatches) {
      if (entry.height < occluderMinHeight && !isStructuralOccluder(entry.id)) continue;
      for (const ref of entry.refs) {
        const x = ref.position.x + entry.origin[0],
          z = ref.position.z + entry.origin[1],
          half = entry.half * Math.max(ref.scale.x, ref.scale.z);
        if (Math.abs(x - o.x) < half + DistrictOcclusion.hugDistance && Math.abs(z - o.z) < half + DistrictOcclusion.hugDistance)
          near.push({
            ref,
            frame: DistrictOcclusion.footFrame(entry, ref),
            sx: ref.scale.x,
            sz: ref.scale.z,
            hx: entry.foot.hx,
            hz: entry.foot.hz,
            y0: ref.position.y,
            y1: ref.position.y + entry.height * ref.scale.y,
          });
      }
    }
    if (!near.length) return false;
    let blocked = 0;
    const hits = new Set<Object3D>();
    for (const [sx, sy] of [
      [0, 0],
      [-0.5, -0.5],
      [0.5, -0.5],
      [-0.5, 0.5],
      [0.5, 0.5],
    ]) {
      this.lensRay.set(sx, sy, 0.5).unproject(camera).sub(o).normalize();
      for (let d = 1; d <= DistrictOcclusion.hugDistance; d++) {
        const p = this.lensPoint.copy(o).addScaledVector(this.lensRay, d);
        let hit = false;
        for (const b of near) {
          if (p.y <= b.y0 + 0.3 || p.y >= b.y1) continue;
          const [c, s, x, z] = b.frame,
            dx = p.x - x,
            dz = p.z - z;
          if (Math.abs((dx * c - dz * s) / b.sx) < b.hx && Math.abs((dx * s + dz * c) / b.sz) < b.hz) {
            hits.add(b.ref);
            hit = true;
          }
        }
        if (hit) {
          blocked++;
          break;
        }
      }
    }
    // Most of the frame, not a wall at one edge: a street corner keeps its ordinary courier-sized hole.
    if (blocked >= 3) for (const ref of hits) this.cutPlacements.add(ref);
    return blocked >= 3;
  }
  /** Debug/test: open the see-through hole across the whole screen (reference frame for visibility checks). */
  seeThroughReference = false;
  /** Scene Lab: solid occluders never open (the uncut picture the cut-pixel gate diffs against). */
  seeThroughOff = false;
  /** Legacy footprint-probe diagnostic; rendering now tests foreground fragments directly. */
  occluderId = '';
  private readonly holeTarget = new Vector3();
  private readonly holeCorner = new Vector3();
  private readonly subjectBox = new Box3();
  private readonly subjectPoints = Array.from({ length: 14 }, () => new Vector3());
  /** Segment (camera to chest) against conservative upright boxes of the tall instanced placements nearby. */
  private occluded(view: View, player: { x: number; y: number; z: number }): boolean {
    return this.cutBlockers(view, player, [this.subjectPoints[0].set(player.x, player.y + 0.2, player.z)], 1);
  }
  /** Segments from the camera to the centre and corners of the subject (courier or whole player vehicle) against the same boxes.
   * Every placement hit by any segment is marked for the per-placement cut; the rest stay opaque. */
  private occludedSubject(
    view: View,
    subject: Box3,
    courier?: { x: number; y?: number; z: number },
    companion?: { x: number; y: number; z: number },
    members: readonly Box3[] = [],
  ): boolean {
    const points = this.subjectPoints,
      centre = subject.getCenter(this.holeTarget);
    let n = boxPoints(subject, points, 0);
    // A picket can cover a wheel between the eight box corners. Check
    // the centre of each tyre-height edge as well as the ground under the seat.
    if (view.driving) {
      const axle = subject.min.y + 0.32;
      points[n++].set(centre.x, axle, centre.z);
      for (const x of [subject.min.x, subject.max.x]) points[n++].set(x, axle, centre.z);
      for (const z of [subject.min.z, subject.max.z]) points[n++].set(centre.x, axle, z);
    }
    // Buildings are revealed as a placement. A hit on a single generous
    // subject corner is not enough to cut the whole house: the camera-to-
    // subject centre or feet segment must cross its enclosure. Other occluders still
    // use the full projected body so narrow props cannot cover just the head.
    return this.cutBlockers(view, centre, points, n, courier, companion, members);
  }
  private readonly sight: SightBox = {
    lens: { x: 0, y: 0, z: 0 },
    cos: 1,
    sin: 0,
    scaleX: 1,
    scaleZ: 1,
    halfX: 0,
    halfZ: 0,
    bottom: 0,
    top: 0,
  };
  /** The corgi's generous box corner inside a prop's conservative box is contact, not cover; the
   * cut carved the uncovered console beside them into dark slivers. A subject point inside a non-building box only counts while
   * the courier herself stands within its footprint (tent, shelter); otherwise the segment must pass through the box in front of it. */
  private cutBlockers(
    view: View,
    player: { x: number; y: number; z: number },
    points: Vector3[],
    count: number,
    courier?: { x: number; y?: number; z: number },
    companion?: { x: number; y: number; z: number },
    members: readonly Box3[] = [],
  ): boolean {
    const o = view.camera.position;
    const models = viewConfigOf(this.world).district.modelAssets;
    let blocked = false;
    for (const entry of this.blockers()) {
      if (entry.height < occluderMinHeight && !isStructuralOccluder(entry.id)) continue;
      // In portrait, 2% of the long follow ray can span a whole
      // picket panel. Limit its end margin to the width of one slat.
      const traits = assetView(entry.id);
      const pickets = traits?.border?.paving;
      // Open framing leaves the space between uprights playable. Its visual
      // enclosure can differ from the original placement's bounding box.
      const open = traits?.notTucked || assetView(models?.[entry.id] ?? worldAssets[entry.id]?.aliasOf)?.notTucked;
      // The terrace extends beyond the windows. Test the shop facade against
      // walkers directly, retaining the full vehicle envelope on the road.
      const hx = traits?.shellHalfExtents?.x ?? entry.foot.hx;
      const walkers =
        (this.wholeBuildings && entry.id.startsWith('bld.')) ||
        (traits?.shellHalfExtents !== undefined && !view.driving && !this.vehicleSilhouette);
      for (const ref of entry.refs) {
        // Reject distant placements before deriving their oriented centre. Include the
        // entire centre offset so this preserves the exact 24 m test below at every yaw.
        const offset = Math.abs(entry.foot.cx * ref.scale.x) + Math.abs(entry.foot.cz * ref.scale.z);
        if (
          Math.abs(ref.position.x + entry.origin[0] - player.x) > 24 + offset ||
          Math.abs(ref.position.z + entry.origin[1] - player.z) > 24 + offset
        )
          continue;
        const [c, sn, x, z] = DistrictOcclusion.footFrame(entry, ref);
        if (Math.abs(x - player.x) > 24 || Math.abs(z - player.z) > 24) continue;
        // Slab test in the placement's local frame (oriented footprint, real height).
        const ox = o.x - x,
          oz = o.z - z,
          sx = ref.scale.x,
          sz = ref.scale.z;
        const lox = (ox * c - oz * sn) / sx,
          loz = (ox * sn + oz * c) / sz;
        // Small clutter can touch the courier's conservative footprint without covering her.
        let contact = false,
          tucked = false;
        if (courier && !entry.id.startsWith('bld.')) {
          const cx = courier.x - x,
            cz = courier.z - z,
            ux = Math.abs((cx * c - cz * sn) / sx),
            uz = Math.abs((cx * sn + cz * c) / sz);
          contact = ux >= entry.foot.hx || uz >= entry.foot.hz;
          // vqa-fix-3 P1 (console charge): pressed against the far side of a tall plant prop (the 7 m bullet tank), the
          // courier-sized disc only opened a porthole into the vessel and she was lost in it. Such a prop clears its whole
          // foreground (the lens cut keeps everything behind her and her floor), like an enclosing building.
          // The open gun platform is a deck, not an enclosing vessel.
          // Clearing its whole foreground leaves the mounted gun floating.
          tucked = !open && entry.height * ref.scale.y >= 4 && ux < entry.foot.hx + tuckMargin && uz < entry.foot.hz + tuckMargin;
          // The raised deck she walks on is not a prop she is tucked against; standing on the
          // placement (inside its footprint, feet above its base) kept her a gold foreground ghost for the whole climb.
          if (tucked && !contact && courier.y !== undefined && courier.y - 0.7 > ref.position.y + standOnLift) tucked = false;
        }
        const { sight } = this;
        sight.lens.x = lox;
        sight.lens.y = o.y;
        sight.lens.z = loz;
        sight.cos = c;
        sight.sin = sn;
        sight.scaleX = sx;
        sight.scaleZ = sz;
        sight.halfX = hx;
        sight.halfZ = entry.foot.hz;
        sight.bottom = ref.position.y;
        sight.top = ref.position.y + entry.height * ref.scale.y;
        const hides = (point: Vector3): boolean => {
          const dx = point.x - o.x,
            dz = point.z - o.z;
          const end = pickets ? 1 - Math.min(0.02, 0.12 / Math.max(Math.abs(dx), Math.abs(dz))) : 0.98;
          const enter = sightEntry(sight, dx, point.y - o.y, dz, end, contact);
          // From behind her, what begins level with her or ahead of her stands in her way or in plain view. It never opens.
          return enter >= 0 && !(view.heroLevel && beyondHer({ x: o.x + dx * enter, z: o.z + dz * enter }));
        };
        if (
          !(courier?.y === undefined
            ? hidesSubject(hides, points, count, members)
            : this.wholeVehicles && entry.id.startsWith('veh.')
              ? // It goes as a whole, so only when it hides her: over a low one she is seen.
                hidesChest(hides, courier, courier.y)
              : walkers
                ? hidesWalker(hides, courier, courier.y, companion)
                : hidesSubject(hides, points, count, members))
        )
          continue;
        // Behind her the lens stands close to everything she passes, often within its box. Only what is drawn between the two opens.
        // Wind moves branches away from their CPU geometry. Inside a tree's
        // projected bounds let the shader test the actual foreground pixels.
        if (view.heroLevel && courier && !worldAssets[entry.id]?.foliage) {
          if (!drawnBetween(o, { x: courier.x, y: courier.y ?? player.y, z: courier.z }, entry, ref)) continue;
        }
        if (this.vehicleSilhouette && entry.id.startsWith('veh.')) this.courierOccluded = true;
        // Static wrecks need the same cut eligibility as other foreground
        // solids. Keep the courier behind the hull while opening its surface.
        this.cutPlacements.add(ref);
        if (traits?.deckSurface) ref.userData.deckSurface = true;
        if (tucked) this.courierTucked = true;
        if (
          'hero' in entry &&
          (tucked ||
            ((entry.id.startsWith('bld.') || entry.id.startsWith('veh.') || traits?.occluderLensFraction !== undefined) &&
              this.coversLens(view, entry, ref, traits?.occluderLensFraction ?? 2 / 3)))
        )
          this.lensPlacements.add(ref);
        this.occluderId = `${entry.id}@${x.toFixed(1)},${z.toFixed(1)}`;
        blocked = true;
      }
    }
    return blocked;
  }
  /** Enclosing shells and nearby facades covering most of the screen must not leave a flat viewport.
   * Keep ordinary occluders on the courier disc (the garage fixture covers only ~60% by its bounding rectangle). */
  private coversLens(view: View, entry: LodBatch, ref: Object3D, threshold = 2 / 3): boolean {
    const camera = view.camera,
      o = camera.position,
      [c, s, x, z] = DistrictOcclusion.footFrame(entry, ref);
    const dx = o.x - x,
      dz = o.z - z,
      lx = Math.abs((dx * c - dz * s) / ref.scale.x),
      lz = Math.abs((dx * s + dz * c) / ref.scale.z);
    const top = ref.position.y + entry.height * ref.scale.y;
    if (
      o.y <= ref.position.y + 0.3 ||
      o.y > top + DistrictOcclusion.hugDistance ||
      lx > entry.foot.hx + DistrictOcclusion.hugDistance / Math.abs(ref.scale.x) ||
      lz > entry.foot.hz + DistrictOcclusion.hugDistance / Math.abs(ref.scale.z)
    )
      return false;
    if (lx < entry.foot.hx && lz < entry.foot.hz && o.y < top) return true;
    let left = 1,
      right = -1,
      bottom = 1,
      upper = -1;
    for (let corner = 0; corner < 8; corner++) {
      const px = (corner & 1 ? 1 : -1) * entry.foot.hx * ref.scale.x,
        pz = (corner & 2 ? 1 : -1) * entry.foot.hz * ref.scale.z;
      const p = this.lensPoint
        .set(x + px * c + pz * s, corner & 4 ? top : ref.position.y, z - px * s + pz * c)
        .applyMatrix4(camera.matrixWorldInverse);
      if (p.z >= -camera.near) return true;
      p.applyMatrix4(camera.projectionMatrix);
      left = Math.min(left, p.x);
      right = Math.max(right, p.x);
      bottom = Math.min(bottom, p.y);
      upper = Math.max(upper, p.y);
    }
    return (Math.max(0, Math.min(1, right) - Math.max(-1, left)) * Math.max(0, Math.min(1, upper) - Math.max(-1, bottom))) / 4 >= threshold;
  }
  private readonly barRay = Object.assign(new Raycaster(), { firstHitOnly: true });
  private readonly barBox = new Box3();
  private readonly barHit = new Vector3();
  /** Test drawn solid geometry: navigation boxes intentionally omit roofs and upper walls. */
  occludesSegment(origin: Vector3, target: Vector3): boolean {
    this.barRay.set(origin, this.barHit.copy(target).sub(origin).normalize());
    this.barRay.far = origin.distanceTo(target) - 0.01;
    // Generated retaining faces enclose the height field. Limit the filled-column
    // test to that terrain so overhanging decks still use their exact solid geometry.
    const ray = this.barRay.ray,
      horizontal = Math.hypot(ray.direction.x, ray.direction.z);
    if (this.parts.maxBarTerrainHeight > 0 && this.parts.stepEdges && horizontal > 1e-6)
      for (let distance = this.barRay.far - 0.15 / horizontal; distance > 0; distance -= 0.2 / horizontal) {
        const y = ray.origin.y + ray.direction.y * distance;
        const x = ray.origin.x + ray.direction.x * distance,
          z = ray.origin.z + ray.direction.z * distance;
        if (this.world.pavingHeight(x, z) > y + 0.05) return true;
        // All support tops are below the camera. Once above their maximum there
        // is no need to keep marching toward the lens.
        if (y > this.parts.maxBarTerrainHeight) break;
      }
    for (const entry of this.parts.lodBatches) {
      if ((entry.height < occluderMinHeight && !isStructuralOccluder(entry.id)) || !worldAssets[entry.id].world.solid) continue;
      // The instance partitions already contain exactly the drawn placements.
      // Avoid testing every hidden fence section for every health bar.
      for (const batch of [entry.hero, entry.near, entry.far])
        for (const ref of batch.references) {
          if (ref.userData.propEnabled === false) continue;
          const x = ref.position.x + entry.origin[0],
            z = ref.position.z + entry.origin[1];
          const half = entry.half * Math.max(ref.scale.x, ref.scale.z);
          this.barBox.min.set(x - half, ref.position.y, z - half);
          this.barBox.max.set(x + half, ref.position.y + entry.height * ref.scale.y, z + half);
          // Under a ceiling both endpoints can be inside the broad-phase box.
          if (
            !this.barBox.containsPoint(origin) &&
            (!this.barRay.ray.intersectBox(this.barBox, this.barHit) || this.barHit.distanceTo(origin) > this.barRay.far)
          )
            continue;
          if (batch.occludesReference(this.barRay, ref)) return true;
        }
    }
    return false;
  }
  private readonly roofPoint = new Vector3();
  /** Only the courier's own placement lifts its roof. Test in asset space so yaw, scale and rectangular footprints agree. */
  private updateRoofs(player: { x: number; y?: number; z: number }): void {
    for (const entry of this.parts.lodBatches) {
      const traits = assetView(entry.id);
      if (!traits?.splitRoof) continue;
      const shell = traits.shellHalfExtents;
      const { x, y, z } = worldAssets[entry.id].dimensions;
      for (const ref of entry.refs) {
        // Reject distant roofs before updating/inverting their placement matrices.
        // This sphere conservatively encloses the occupied prism at any yaw/scale.
        const radius = Math.hypot(x / 2, y, z / 2) * Math.max(ref.scale.x, ref.scale.y, ref.scale.z);
        let inside = false;
        if (Math.hypot(player.x - entry.origin[0] - ref.position.x, player.z - entry.origin[1] - ref.position.z) <= radius) {
          ref.worldToLocal(this.roofPoint.set(player.x - entry.origin[0], player.y ?? 0, player.z - entry.origin[1]));
          inside =
            Math.abs(this.roofPoint.x) < (shell?.x ?? x / 2) - 0.2 &&
            Math.abs(this.roofPoint.z) < (shell?.z ?? z / 2) - 0.2 &&
            this.roofPoint.y >= -0.1 &&
            this.roofPoint.y < y;
        }
        // Only the market rescue sets the cutaway.
        if (this.marketRescueCutaway && traits.rescueCutaway) inside = true;
        if (entry.id === this.keepRoof) inside = false;
        if (Boolean(ref.userData.roofHidden) === inside) continue;
        for (const group of [entry.hero, entry.near, entry.far]) group.roofVisible(!inside, ref);
      }
    }
  }
  /** Scene Lab: the courier hole's live state, and placements lower than an occluder whose drawn batch would still be cut
   * by it (must stay empty: a bench lost its planks at zoom 0.66). */
  seeThroughAudit(): {
    strength: number;
    cover: number;
    solidRadius: number;
    center: [number, number];
    occluder: string;
    cutLowProps: string[];
    cutPlacements: string[];
    lensPlacements: string[];
  } {
    const cut = new Set<string>(),
      eligible = new Set<string>(),
      lens = new Set<string>();
    for (const entry of this.parts.lodBatches)
      for (const ref of entry.refs)
        if (ref.userData.occluder === true) {
          const id = `${entry.id}@${(ref.position.x + entry.origin[0]).toFixed(1)},${(ref.position.z + entry.origin[1]).toFixed(1)}`;
          eligible.add(id);
          if (ref.userData.lensOccluder) lens.add(id);
        }
    for (const entry of this.parts.lodBatches) {
      if (entry.height >= occluderMinHeight || isStructuralOccluder(entry.id)) continue;
      for (const batch of [entry.hero, entry.near, entry.far])
        batch.traverse(node => {
          if (node instanceof Mesh && (Array.isArray(node.material) ? node.material : [node.material]).some(m => m.userData.seeThrough))
            cut.add(entry.id);
        });
    }
    return {
      strength: seeThrough.strength.value,
      cover: seeThrough.cover.value,
      solidRadius: seeThrough.solidRadius.value,
      center: seeThrough.center.value.toArray() as [number, number],
      occluder: this.occluderId,
      cutLowProps: [...cut].sort(),
      cutPlacements: [...eligible].sort(),
      lensPlacements: [...lens].sort(),
    };
  }
}
