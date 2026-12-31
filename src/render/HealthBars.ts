import {
  Box3,
  Color,
  Frustum,
  DataTexture,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
  type Texture,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Vector3,
  NoToneMapping,
  SRGBColorSpace,
  type PerspectiveCamera,
} from 'three/webgpu';
import { storyHidesHud } from '../presentation/objectiveView';
import { presentationOf } from '../presentation/levelPresentation';
import type { HealthBarDiagnostics } from './game/viewDiagnostics';
import { attribute, vec4, renderOutput, texture, viewportUV, Fn, Discard, fwidth, uv } from 'three/tsl';
import { BarPriority, endangered } from './actions/barPriority';
import { screenNoise } from './SeeThrough';
import { BarClearance } from './actions/barClearance';
import { Ray, ShapeType, type Collider } from '@dimforge/rapier3d-compat';
import { infectedDefinitions, infectedTraits } from '../data/infected';
import { healthBarColors, healthFraction, nightHealthBarGains } from '../ui/health';
import type { EntitySnapshot } from '../sim/world/types';
import type { SimWorld } from '../sim/root/SimWorld';
import { pickBodies } from './characters/PickBodies';
import { staticInstanceAttributes } from './StaticInstanceAttributes';
import { EntityCache } from './EntityCache';
import { viewProbes } from '../presentation/ViewQa';

/** All five followers keep a full bar; larger groups keep a compact health pip for every follower. */
export const followerBarsAlwaysMax = 5;
export const followerBarCap = Infinity;
/** Shielded riot infected and Alphas always keep their bar; the Mega does after cure installation. */
const noExclusions: ReadonlySet<number> = new Set();
const mandatoryBar = (
  e: EntitySnapshot,
  excluded: ReadonlySet<number> = noExclusions,
  levelMandatory = false,
  world?: Parameters<typeof presentationOf>[0],
) =>
  (presentationOf(world).actor?.mandatoryBar?.(e, excluded) ?? (!!e.combat?.shield || !!infectedTraits(e.archetype)?.alpha)) ||
  levelMandatory;
export const isFollower = (e: EntitySnapshot) =>
  (e.civilian?.survivor?.mode === 'follow' || e.civilian?.ally?.follow?.targetId === 1 || e.escort?.order === 'follow') &&
  !e.hidden &&
  !e.infection &&
  !['finished', 'infected'].includes(e.civilian?.state ?? '') &&
  e.health.current > 0 &&
  !e.corpse;
/** Every allied fighter (soldiers, officers, firefighters, armed civilians/survivors, squad members) still in the fight. */
export const isFightingAlly = (e: EntitySnapshot) =>
  !!e.civilian?.ally &&
  !e.hidden &&
  !e.corpse &&
  !e.infection &&
  !e.infected &&
  e.health.current > 0 &&
  !['finished', 'infected'].includes(e.civilian.state ?? '');
/** A hurt fighting ally keeps a teal allied bar until healed or dead; healthy fighters with no follower/squad role stay bare. */
export const isHurtFightingAlly = (e: EntitySnapshot) => isFightingAlly(e) && e.health.current < e.health.max;
/** Player interactions persist; proximity or damage from another actor alone reveals nothing. */
export function barEligible(
  e: EntitySnapshot,
  player: { x: number; z: number },
  bar: boolean,
  excluded: ReadonlySet<number> = noExclusions,
  hidden = false,
  levelMandatory = false,
  world?: Parameters<typeof presentationOf>[0],
): boolean {
  if (e.civilian?.survivor?.mode === 'follow' || e.civilian?.ally?.follow?.targetId === 1 || e.escort?.order === 'follow')
    return isFollower(e);
  if (isHurtFightingAlly(e)) return true;
  if (hidden) return false;
  return (
    bar &&
    e.faction === 'infected' &&
    !!e.infected &&
    e.health.current > 0 &&
    !e.hidden &&
    !e.infected.hidden &&
    !e.corpse &&
    (mandatoryBar(e, excluded, levelMandatory, world) ||
      !!e.infected.hitByPlayer ||
      ((e.infected.targetId === 1 ||
        e.infected.heardTargetId === 1 ||
        e.infected.human?.targetId === 1 ||
        e.infected.specialAttack?.grabbedId === 1) &&
        Math.hypot(e.transform.x - player.x, e.transform.z - player.z) <= 6))
  );
}
export function barSize(width: number, height: number): { width: number; height: number } {
  const phone = Math.min(width, height) <= 480;
  return { width: phone ? 48 : 64, height: phone ? 6 : 8 };
}
/** A small hit can barely move a bar. A gold chip remains for 0.3 s, with a minimum width; it is render-only. */
export const bossChipHoldTicks = 12,
  bossChipFadeTicks = 6,
  bossChipMinPx = 6;
export function bossChip(from: number, current: number, age: number, widthPx: number, pulse = false): number {
  if (age >= bossChipHoldTicks + bossChipFadeTicks || from <= current) return 0;
  const fade = age <= bossChipHoldTicks ? 1 : 1 - (age - bossChipHoldTicks) / bossChipFadeTicks;
  // A short expansion restarts on every heavy hit, even when rapid chip
  // damage would otherwise leave the minimum-width marker motionless.
  const minimum = bossChipMinPx + (pulse ? 4 * Math.max(0, 1 - age / 6) : 0);
  return Math.min(Math.max((from - current) * widthPx * fade, minimum * fade), widthPx);
}
export const followerPipSize = { width: 18, height: 3 } as const;
/** Keep a small set of live, healthy attackers legible in a crowd; damaged and special infected retain their bars. */
export const nearbyAttackerBarLimit = 6;
export function nearestHealthyAttackers(
  entities: Iterable<EntitySnapshot>,
  player: { x: number; z: number },
  excluded: ReadonlySet<number> = noExclusions,
  levelMandatory: (entity: EntitySnapshot) => boolean = () => false,
  world?: Parameters<typeof presentationOf>[0],
): Set<number> {
  const nearest: { id: number; distance: number }[] = [];
  for (const e of entities) {
    if (
      e.faction !== 'infected' ||
      e.health.current <= 0 ||
      e.hidden ||
      e.infected?.hidden ||
      e.corpse ||
      mandatoryBar(e, excluded, levelMandatory(e), world) ||
      e.infected?.hitByPlayer ||
      !(
        e.infected?.targetId === 1 ||
        e.infected?.heardTargetId === 1 ||
        e.infected?.human?.targetId === 1 ||
        e.infected?.specialAttack?.grabbedId === 1
      )
    )
      continue;
    const distance = Math.hypot(e.transform.x - player.x, e.transform.z - player.z);
    if (distance > 6) continue;
    let i = 0;
    while (i < nearest.length && nearest[i].distance <= distance) i++;
    if (i >= nearbyAttackerBarLimit) continue;
    nearest.splice(i, 0, { id: e.id, distance });
    if (nearest.length > nearbyAttackerBarLimit) nearest.pop();
  }
  return new Set(nearest.map(e => e.id));
}

/** Per-frame inputs shared by the bar steps. */
interface BarContext {
  camera: PerspectiveCamera;
  width: number;
  height: number;
  occluded: ((target: Vector3) => boolean) | undefined;
  player: EntitySnapshot;
  squad: Set<number>;
  ally: (e: EntitySnapshot) => boolean;
  compactFollowers: boolean;
  excluded: ReadonlySet<number>;
  nearbyAttackerIds: Set<number>;
}
interface BarSlot {
  opacity?: number;
  priority?: boolean;
  follower: boolean;
  unoccluded: boolean;
  displaySize: { width: number; height: number };
  pip: boolean;
  x: number;
  y: number;
}
/** Six pooled billboard meshes, independent of population and quality tier.
 * HP is read every presentation frame; nothing here writes simulation state. */
export class HealthBars extends Group {
  private readonly enemyMeshes: InstancedMesh[];
  private readonly followerMeshes: InstancedMesh[];
  // 0x3c00 is 1.0 in binary16.
  private readonly unoccluded = new DataTexture(new Uint16Array(4).fill(0x3c00), 1, 1, RGBAFormat, HalfFloatType);
  private readonly courierMask = texture(this.unoccluded);
  private readonly material: MeshBasicNodeMaterial;
  private readonly layerColors = new Map<InstancedMesh, { color: Color; gain: 'outline' | 'fill' | null }>();
  private readonly gains = [NaN, NaN];
  private readonly bounds = new Box3();
  private readonly projection = new Matrix4();
  private readonly frustum = new Frustum();
  private readonly point = new Vector3();
  private readonly center = new Vector3();
  private readonly barScale = new Vector3();
  private readonly barMatrix = new Matrix4();
  private readonly direction = new Vector3();
  private readonly screenPoint = new Vector3();
  private readonly heroBounds = new Box3();
  private readonly heroScreen = { left: 0, top: 0, right: 0, bottom: 0 };
  private readonly priority = new BarPriority();
  private aim?: number;
  private readonly clearance?: BarClearance;
  private readonly rows: { e: EntitySnapshot; slot: BarSlot; depth: number; from: number }[] = [];
  private readonly ray = new Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  private readonly solidCollider = (c: Collider) => !c.isSensor() && c.shapeType() === ShapeType.Cuboid;
  private readonly definitions = new Map(infectedDefinitions.map(def => [def.id, { ...def }]));
  private readonly probes: {
    id: number;
    fraction: number;
    x: number;
    y: number;
    width: number;
    height: number;
    gap: number;
    anchor: number[];
  }[] = [];
  /** Owner key: archetype, so a reused id with another infected starts a fresh chip. */
  private readonly chips = new EntityCache<{ last: number; from: number; at: number }>(() => this.world.entities.restoreEpoch);
  private readonly stopHit: () => void;
  private readonly alliedIds = new Set<number>();
  private readonly unoccludedIds = new Set<number>();
  private readonly mandatoryExclusions = new Set<number>();
  constructor(
    private readonly world: SimWorld,
    private readonly courierBounds?: (out: Box3) => boolean,
    private readonly companionHead?: (out: Vector3) => boolean,
  ) {
    super();
    if (companionHead) this.clearance = new BarClearance();
    this.name = 'infected-health-bars';
    // Match the resolved HDR scene texture even when post-processing is off.
    this.unoccluded.minFilter = this.unoccluded.magFilter = LinearFilter;
    this.unoccluded.needsUpdate = true;
    this.stopHit = world.events.on('combat.hit', event => {
      if (event.type !== 'combat.hit') return;
      this.priority.begin(world.entities.restoreEpoch, world.tick);
      this.priority.hit(event.sourceId, event.targetId, world.tick);
      if (event.amount <= 0) return;
      const e = world.entities.get(event.targetId);
      if (
        !e?.infected ||
        !(presentationOf(world).actor?.traits?.(e)?.boss || e.infected.special === 'armor' || e.combat?.shield) ||
        e.health.max <= 0
      )
        return;
      const current = healthFraction(e.health.current, e.health.max),
        previous = healthFraction(e.health.current + event.amount, e.health.max);
      const chip = this.chips.get(e.id, e.archetype);
      this.chips.set(
        e.id,
        {
          last: current,
          from: chip && world.tick - chip.at < bossChipHoldTicks + bossChipFadeTicks ? Math.max(chip.from, previous) : previous,
          at: world.tick,
        },
        e.archetype,
      );
    });
    // One material for every layer: the layer colour (with its night gain) is a per-instance
    // attribute, so all seven bar batches share one node build per pass (StaticInstanceAttributes).
    const material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    material.userData.batchFeatures = 'health-bars';
    // Convert each bar fragment directly; a full-screen output transform would overwrite the game image.
    material.fragmentNode = Fn(() => {
      Discard(attribute('_barOpacity', 'float').lessThanEqual(screenNoise()));
      const tone = attribute('_placementColor', 'vec3');
      if (companionHead) {
        const mask = this.courierMask.sample(viewportUV).a.toVar();
        // Radius in device pixels, including the short end of a nearly empty bar.
        const size = fwidth(uv()).max(0.00001).reciprocal();
        const radius = size.x.min(size.y).mul(0.46);
        const corner = uv().sub(0.5).abs().sub(0.5).mul(size).add(radius).max(0);
        Discard(corner.length().greaterThan(radius).or(mask.lessThan(0.5)));
        return renderOutput(vec4(tone.mul(uv().y.mul(0.52).add(0.69)), 1), NoToneMapping, SRGBColorSpace);
      }
      // The foreground courier also occludes world bars behind her face/body.
      Discard(this.courierMask.sample(viewportUV).a.lessThan(0.5));
      return renderOutput(vec4(tone, 1), NoToneMapping, SRGBColorSpace);
    })();
    this.material = material;
    const makeMeshes = (colors: readonly string[]) =>
      colors.map((color, i) => {
        const mesh = new InstancedMesh(new PlaneGeometry(1, 1), material, 400);
        mesh.geometry.setAttribute('_barOpacity', new InstancedBufferAttribute(new Float32Array(400), 1));
        mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(400 * 3), 3);
        this.layerColors.set(mesh, { color: new Color(color), gain: i === 0 ? 'outline' : i === 2 ? 'fill' : null });
        staticInstanceAttributes(mesh);
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.renderOrder = 100 + i;
        this.add(mesh);
        return mesh;
      });
    this.enemyMeshes = makeMeshes(
      companionHead
        ? ['#ffebb9', '#1c303b', '#fc5849', '#ffd45a']
        : [healthBarColors.outline, healthBarColors.background, healthBarColors.fill, '#ffd45a'],
    );
    this.followerMeshes = makeMeshes([healthBarColors.survivorOutline, healthBarColors.survivorBackground, healthBarColors.survivorFill]);
    this.tint(1, 1);
  }
  /** Writes each layer's (linear) colour times its night gain into every instance. */
  private tint(outline: number, fill: number): void {
    if (outline === this.gains[0] && fill === this.gains[1]) return;
    this.gains[0] = outline;
    this.gains[1] = fill;
    for (const [mesh, layer] of this.layerColors) {
      const gain = layer.gain === 'outline' ? outline : layer.gain === 'fill' ? fill : 1,
        colors = mesh.instanceColor!;
      for (let i = 0; i < colors.count; i++) colors.setXYZ(i, layer.color.r * gain, layer.color.g * gain, layer.color.b * gain);
      colors.needsUpdate = true;
    }
  }
  update(camera: PerspectiveCamera, width: number, height: number, occluded?: (target: Vector3) => boolean, cityNight = false, pin?: Group | null): void {
    this.tint(cityNight ? nightHealthBarGains.outline : 1, cityNight ? nightHealthBarGains.fill : 1);
    this.probes.length = 0;
    for (const layer of [...this.enemyMeshes, ...this.followerMeshes]) layer.count = 0;
    if (storyHidesHud(this.world)) return;
    const player = this.world.entities.get(1);
    if (!player) return;
    // "show a health bar for 'my' police officers" — the squad uses the follower bars; any hurt fighting ally
    // (soldiers, officers, firefighters, armed civilians/survivors) uses the same teal ally bar.
    const squad = this.alliedIds;
    const ally = (e: EntitySnapshot) =>
      isFollower(e) ||
      (squad.has(e.id) && e.health.current > 0 && !e.hidden && !e.corpse && !e.infection) ||
      isHurtFightingAlly(e);
    this.priority.begin(this.world.entities.restoreEpoch, this.world.tick);
    const input = this.world.inputFrame;
    this.aim = input?.attackTarget?.id;
    let gap = 0.65;
    let followerCount = 0;
    for (const e of this.world.entities.iterate()) {
      if (ally(e)) followerCount++;
      if (input?.attackTarget || !input?.aimPoint || !e.infected || e.hidden || e.health.current <= 0) continue;
      const d = Math.hypot(input.aimPoint.x - e.transform.x, input.aimPoint.z - e.transform.z);
      if (d < gap) {
        this.aim = e.id;
        gap = d;
      }
    }
    const compactFollowers = followerCount > followerBarsAlwaysMax;
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projection);
    this.measureHeroScreen(camera, player, width, height);
    if (this.companionHead) this.clearance!.update(camera, width, height, this.companionHead);
    // Include the dark backing of the occlusion chevron in the same ordered
    // lift as nearby faces. Its outer corner is (0.5, 0.34) at 1.28 scale.
    if (pin?.visible) this.clearance?.reserve(camera, width, height, pin.position, 0.78 * pin.scale.x);
    // In wave levels many ordinary infected can target the courier at once. Showing
    // every healthy nearby attacker makes a red bar thicket around the player.
    // Keep the six closest healthy attackers; damaged and mandatory bars are
    // still useful information and remain visible at any distance.
    const excluded = this.mandatoryExclusions;
    const nearbyAttackerIds = nearestHealthyAttackers(
      this.world.entities.iterate(),
      player.transform,
      excluded,
      e => !!presentationOf(this.world).actor?.traits?.(e)?.healthBarMandatory,
      this.world,
    );
    const c: BarContext = { camera, width, height, occluded, player, squad, ally, compactFollowers, excluded, nearbyAttackerIds };
    for (const e of this.world.entities.iterate()) {
      const civi = e.civilian;
      if (
        this.clearance && civi && !e.infected && e.health.current > 0 &&
        (civi.ally || civi.state === 'grabbed' || civi.state === 'bitten') && pickBodies.body(e.id, this.clearance.body)
      )
        this.clearance.reserve(camera, width, height);
      const slot = this.barSlot(e, c);
      if (!slot || !this.barVisible(e, c, slot)) continue;
      this.rows.push({ e, slot, depth: this.point.z, from: slot.y });
    }
    const visible = this.priority.filter(this.rows, this.world.tick ?? 0);
    this.clearance?.arrange(visible, this.world.tick, this.heroScreen);
    for (const { e, slot, depth } of visible) {
      this.point.z = depth;
      this.emitBar(e, c, slot);
    }
    this.rows.length = 0;
    for (const layer of [...this.enemyMeshes, ...this.followerMeshes]) {
      layer.visible = layer.count > 0;
      if (layer.count) {
        const opacity = layer.geometry.getAttribute('_barOpacity') as InstancedBufferAttribute;
        opacity.clearUpdateRanges();
        opacity.addUpdateRange(0, layer.count);
        opacity.needsUpdate = true;
        layer.instanceMatrix.clearUpdateRanges();
        layer.instanceMatrix.addUpdateRange(0, layer.count * 16);
        layer.instanceMatrix.needsUpdate = true;
      }
    }
  }
  /** Replace the current level's explicit allied health-bar roster. */
  setAlliedEntities(ids: Iterable<number>): void {
    this.alliedIds.clear();
    for (const id of ids) this.alliedIds.add(id);
  }
  /** Keep selected actors' bars visible through scene occluders and at the edge of the frame. */
  setUnoccludedEntities(ids: Iterable<number>): void {
    this.unoccludedIds.clear();
    for (const id of ids) this.unoccludedIds.add(id);
  }
  /** Exclude entities from automatic mandatory bars while retaining ordinary hit feedback. */
  setMandatoryExclusions(ids: Iterable<number>): void {
    this.mandatoryExclusions.clear();
    for (const id of ids) this.mandatoryExclusions.add(id);
  }
  /** The courier's screen rectangle: ordinary bars crossing it hide; followers and special threats move above it. */
  private measureHeroScreen(camera: PerspectiveCamera, player: EntitySnapshot, width: number, height: number): void {
    this.heroScreen.left = Infinity;
    this.heroScreen.top = Infinity;
    this.heroScreen.right = -Infinity;
    this.heroScreen.bottom = -Infinity;
    if (this.courierBounds?.(this.heroBounds) ?? !!pickBodies.bounds(player.id, this.heroBounds)) {
      for (const x of [this.heroBounds.min.x, this.heroBounds.max.x])
        for (const y of [this.heroBounds.min.y, this.heroBounds.max.y])
          for (const z of [this.heroBounds.min.z, this.heroBounds.max.z]) {
            this.screenPoint.set(x, y, z).project(camera);
            const sx = ((this.screenPoint.x + 1) * width) / 2,
              sy = ((1 - this.screenPoint.y) * height) / 2;
            this.heroScreen.left = Math.min(this.heroScreen.left, sx);
            this.heroScreen.right = Math.max(this.heroScreen.right, sx);
            this.heroScreen.top = Math.min(this.heroScreen.top, sy);
            this.heroScreen.bottom = Math.max(this.heroScreen.bottom, sy);
          }
    }
  }
  /** Whether an entity gets a bar this frame, and where it sits on screen (undefined: no bar). */
  private barSlot(
    e: EntitySnapshot,
    { camera, width, height, player, squad, ally, compactFollowers, excluded, nearbyAttackerIds }: BarContext,
  ): BarSlot | undefined {
    const traits = presentationOf(this.world).actor?.traits?.(e);
    const focus = !!e.infected && this.priority.important(e, this.aim, this.world.tick);
    const priority = focus || mandatoryBar(e, excluded, traits?.healthBarMandatory, this.world) ||
      !!traits?.boss || (ally(e) && (endangered(e) || this.unoccludedIds.has(e.id)));
    if (
      !(squad.has(e.id)
        ? ally(e)
        : barEligible(
            e,
            player.transform,
            this.definitions.get(e.archetype)?.bar === true,
            excluded,
            traits?.healthBarHidden,
            focus || traits?.healthBarMandatory,
            this.world,
          ))
    )
      return undefined;
    if (
      e.faction === 'infected' &&
      !priority &&
      !e.infected?.hitByPlayer &&
      !nearbyAttackerIds.has(e.id)
    )
      return undefined;
    // Riot/Alpha/Mega bars remain mandatory, including healthy threats.
    if (!pickBodies.bounds(e.id, this.bounds)) return undefined;
    const follower = ally(e),
      unoccluded = follower && this.unoccludedIds.has(e.id);
    // E32-AC09: the Mega's bar is larger; regular Alphas retain their E07 size and shared pool.
    const size = presentationOf(this.world).actor?.barDimensions?.(e, width, height) ?? barSize(width, height);
    // Use the actual displayed bounds, including pose blending and interpolated movement.
    this.bounds.getCenter(this.center);
    this.point.copy(this.center).project(camera);
    if (
      (this.point.z < -1 || this.point.z > 1 || Math.abs(this.point.x) > 1 || Math.abs(this.point.y) > 1) &&
      !(unoccluded && this.frustum.intersectsBox(this.bounds))
    )
      return undefined;
    const projectedTop = pickBodies.top(e.id, this.projection);
    if (projectedTop === null) return undefined;
    const top = ((1 - projectedTop) * height) / 2;
    let x = ((this.point.x + 1) * width) / 2,
      y = top - 2 - (size.height + 4) / 2;
    const pip = follower && compactFollowers;
    const displaySize = pip ? followerPipSize : size;
    if (pip) y = top - 2 - displaySize.height / 2;
    if (this.clearance) y = this.clearance.lift(x, y, displaySize.width, displaySize.height);
    // A visible body can extend above the frame at close zoom. Keep its
    // health UI inside the viewport, including the five follower bars.
    if (e.faction === 'infected' || follower) {
      x = Math.max(displaySize.width / 2 + 2, Math.min(width - displaySize.width / 2 - 2, x));
      y = Math.max(displaySize.height / 2 + 2, Math.min(height - displaySize.height / 2 - 2, y));
    }
    // Ordinary enemy bars crossing the courier disappear instead of piling
    // into a shared row above her head. Special threats and followers retain
    // their information above the silhouette.
    if (
      (follower || e.faction === 'infected') &&
      x + displaySize.width / 2 >= this.heroScreen.left - 2 &&
      x - displaySize.width / 2 <= this.heroScreen.right + 2 &&
      y + displaySize.height / 2 >= this.heroScreen.top - 2 &&
      y - displaySize.height / 2 <= this.heroScreen.bottom + 2
    ) {
      if (
        !follower && !priority &&
        !mandatoryBar(e, noExclusions, traits?.healthBarMandatory, this.world) &&
        !(e.infected?.special === 'armor' && e.infected.hitByPlayer)
      )
        return undefined;
      y = this.heroScreen.top - 4 - displaySize.height / 2;
    }
    if (
      x - displaySize.width / 2 - (pip ? 0 : 2) < 0 ||
      x + displaySize.width / 2 + (pip ? 0 : 2) > width ||
      y - displaySize.height / 2 < 0 ||
      y + displaySize.height / 2 > height
    )
      return undefined;
    return { priority, follower, unoccluded, displaySize, pip, x, y };
  }
  /** A lamp, café table or hydrant can cover the torso while the head is plainly visible: occlude only when the top is hidden. */
  private barVisible(e: EntitySnapshot, { camera, occluded, player }: BarContext, { unoccluded }: BarSlot): boolean {
    // A lamp, café table or hydrant can cover the torso while the head is
    // plainly visible. Occlude the head-anchored UI only when its top is hidden.
    this.center.y = Math.max(this.center.y, this.bounds.max.y - 0.05);
    this.direction.subVectors(this.center, camera.position);
    const distance = this.direction.length();
    this.direction.normalize();
    Object.assign(this.ray.origin, camera.position);
    Object.assign(this.ray.dir, this.direction);
    const physics = this.world.physics.world;
    // Cuboids include solid buildings, doors, vehicles and displaced props; ignore actor capsules and sensors.
    // The known escort keeps its individual health UI through fence/wall
    // reveals. A static head ray otherwise erases bars above visible bodies.
    if (
      !unoccluded &&
      physics?.castRay(this.ray, Math.max(0, distance - 0.01), true, undefined, undefined, undefined, undefined, this.solidCollider)
    )
      return false;
    // The courier reveal can expose a close enemy through district geometry
    // that still reports as opaque to the bar ray. Keep hit feedback for
    // nearby heavies; the physical solid ray above still blocks real walls.
    const closeHitHeavy =
      !!e.infected?.hitByPlayer &&
      (e.infected.special === 'armor' || !!e.combat?.shield) &&
      Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= 2.5;
    if (!unoccluded && !closeHitHeavy && occluded?.(this.center)) return false;
    return true;
  }
  private emitBar(e: EntitySnapshot, { camera, width, height }: BarContext, { follower, displaySize, pip, x, y, opacity = 1 }: BarSlot): void {
    this.center.copy(this.point);
    this.center.x = (x / width) * 2 - 1;
    this.center.y = 1 - (y / height) * 2;
    this.center.unproject(camera);
    const depth = -this.point.copy(this.center).applyMatrix4(camera.matrixWorldInverse).z;
    const unit = (2 * depth) / camera.projectionMatrix.elements[5] / height;
    const fraction = healthFraction(e.health.current, e.health.max),
      layers = follower ? this.followerMeshes : this.enemyMeshes;
    const indices = pip ? [1, 2] : [0, 1, 2];
    let chipPx = 0;
    // Small hits on armored and shielded infected can move the red fill by
    // less than a pixel. Show the same damage chip used for arena bosses.
    if ((presentationOf(this.world).actor?.traits?.(e)?.boss || e.infected?.special === 'armor' || e.combat?.shield) && !follower) {
      const held = this.chips.get(e.id, e.archetype),
        chip = held && held.at <= this.world.tick ? held : { last: fraction, from: fraction, at: -Infinity };
      if (fraction < chip.last - 1e-6) {
        chip.from = this.world.tick - chip.at < bossChipHoldTicks + bossChipFadeTicks ? Math.max(chip.from, chip.last) : chip.last;
        chip.at = this.world.tick;
      }
      chip.last = fraction;
      this.chips.set(e.id, chip, e.archetype);
      chipPx = bossChip(
        chip.from,
        fraction,
        this.world.tick - chip.at,
        displaySize.width,
        !!e.combat?.shield || e.infected?.special === 'armor',
      );
    }
    for (const i of indices) {
      const index = layers[i].count;
      const w = i === 0 ? displaySize.width + 2 : i === 1 ? displaySize.width : displaySize.width * fraction;
      const h = i === 0 ? displaySize.height + 2 : displaySize.height;
      this.point.copy(this.center);
      if (i === 2)
        this.point.addScaledVector(
          this.direction.setFromMatrixColumn(camera.matrixWorld, 0),
          (((fraction - 1) * displaySize.width) / 2) * unit,
        );
      this.barMatrix.compose(this.point, camera.quaternion, this.barScale.set(w * unit, h * unit, 1));
      layers[i].geometry.getAttribute('_barOpacity').setX(index, opacity);
      layers[i].setMatrixAt(index, this.barMatrix);
      layers[i].count++;
    }
    if (chipPx > 0) {
      const index = this.enemyMeshes[3].count;
      const chipCenter = Math.min(displaySize.width - chipPx / 2, displaySize.width * fraction + chipPx / 2);
      this.point
        .copy(this.center)
        .addScaledVector(this.direction.setFromMatrixColumn(camera.matrixWorld, 0), (chipCenter - displaySize.width / 2) * unit);
      this.barMatrix.compose(this.point, camera.quaternion, this.barScale.set(chipPx * unit, displaySize.height * unit, 1));
      this.enemyMeshes[3].geometry.getAttribute('_barOpacity').setX(index, opacity);
      this.enemyMeshes[3].setMatrixAt(index, this.barMatrix);
      this.enemyMeshes[3].count++;
    }
    if (viewProbes.healthBars)
      this.probes.push({
        id: e.id,
        fraction,
        x,
        y,
        width: displaySize.width,
        height: displaySize.height,
        gap: pip ? 0 : 2,
        anchor: this.center.toArray(),
      });
  }
  setCourierMask(mask?: Texture): void {
    this.courierMask.value = mask ?? this.unoccluded;
  }
  get count(): number {
    return this.enemyMeshes[0].count + this.followerMeshes[1].count;
  }
  snapshot() {
    return {
      count: this.probes.length || this.count,
      draws: [...this.enemyMeshes, ...this.followerMeshes].filter(mesh => mesh.count).length,
      bars: this.probes,
    };
  }
  /** The QA view of the presented bars and the hero's screen bounds. */
  diagnostics(): HealthBarDiagnostics {
    return { heroScreen: this.heroScreen, snapshot: () => this.snapshot() };
  }
  dispose(): void {
    this.stopHit();
    for (const layer of [...this.enemyMeshes, ...this.followerMeshes]) layer.geometry.dispose();
    this.material.dispose();
    this.unoccluded.dispose();
    this.clear();
  }
}

/** Test-only seam: the same HealthBars typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: HealthBars) =>
  target as unknown as { enemyMeshes: HealthBars['enemyMeshes']; chips: HealthBars['chips'] };
