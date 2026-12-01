import type { QualityTier } from '../../core/Quality';
import { livingStencil } from '../characters/figureStencil';
import { useCourierDepth } from '../characters/courierDepth';
import { PaletteMaterial } from '../PaletteMaterial';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { dogCoat, dogCoats } from '../../data/dogAppearance';
import type { CrowdAccessories } from '../characters/CrowdAccessories';
// World-anchored badges and transient bark messages adapt Bruno InteractivePoints.js/Bubble.js (MIT).
import {
  BoxGeometry,
  SphereGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertNodeMaterial,
  Vector3,
  type Camera,
  type Object3D,
  type Material,
} from 'three/webgpu';
import { batchRigidParts } from '../characters/batchRigidParts';
import { AssetRegistry } from '../../assets/registry';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Materials } from '../Materials';
import { disposeCharacter } from '../characters/rig';
import { createCivilianPlaceholder, createCorgiPlaceholder } from './placeholders';
import { restoreStanding } from './prepareCivilianGeometry';
import { CivilianCrowd } from './CivilianCrowd';
import { QuadrupedAnimator } from '../characters/QuadrupedAnimator';
import { CorgiTongue, markCorgiTongue } from '../characters/CorgiTongue';
import { MotionPresentation } from '../characters/MotionPresentation';
import { MotionPhase } from '../characters/MotionPhase';
import { presentationOf, viewConfigOf } from '../../presentation/levelPresentation';
import { NpcAnimator } from '../characters/NpcAnimator';
import { civilianHeight, fitCivilianHeight } from './figureHeight';
import { attribute, style, text } from '../../ui/dom';
import { EntityCache } from '../EntityCache';
interface Hero {
  model: string;
  humanAnimator?: NpcAnimator;
  animator: QuadrupedAnimator | null;
  root: Group;
  legs: Object3D[];
  head: Object3D | undefined;
  tail: Object3D | undefined;
  tongue?: CorgiTongue;
  badge: HTMLElement | null;
  source: string;
  moving: boolean;
  tick: number;
  x: number;
  z: number;
}
/** NPC presentation owns its resources and HUD; sim state is consumed but never modified. */
export class NpcView extends Group {
  sidecarSeat?: (out: Vector3) => boolean;
  private readonly civilians: CivilianCrowd;
  private readonly epoch = (): number => this.world.entities.restoreEpoch;
  /** Owner key: the drawn model, so an id that now belongs to another look rebuilds its figure. */
  private readonly heroes = new EntityCache<Hero>(this.epoch, hero => this.dropHero(hero));
  private readonly companionMaterials = new Set<Material>();
  private readonly registry: AssetRegistry;
  private dog!: Group;
  private readonly pets = new Map<string, Group>();
  private readonly petLoads = new Map<string, Promise<void>>();
  private readonly humans = new Map<string, Group>();
  private readonly humanLoads = new Map<string, Promise<void>>();
  private child!: Group;
  private dogSource = 'placeholder';
  private readonly placeholders: Group[] = [];
  private readonly cars: InstancedMesh;
  private readonly toyGeometry = new SphereGeometry(0.11, 10, 6);
  private toyBall: Mesh | null = null;
  private readonly transform = new Matrix4();
  private readonly presentation = new MotionPresentation(Infinity, this.epoch);
  private readonly motion = new MotionPhase(this.epoch);
  private readonly point = new Vector3();
  private readonly bark = document.createElement('div');
  private barkUntil = -1;
  private threatId = -1;
  private readonly off: () => void;
  constructor(
    readonly world: SimWorld,
    readonly materials: Materials,
    accessories?: CrowdAccessories,
    warmCrowd?: (batch: Group) => Promise<void>,
    crowdRegistry?: AssetRegistry,
    quality: QualityTier = 'high',
  ) {
    super();
    this.registry = new AssetRegistry(() => {}, { materials: materials });
    this.name = 'npcs';
    this.civilians = new CivilianCrowd(world, materials, accessories, warmCrowd, crowdRegistry, quality);
    this.add(this.civilians);
    if (viewConfigOf(world).actors.staticNpcMatrices) this.matrixAutoUpdate = false;
    this.cars = new InstancedMesh(new BoxGeometry(4, 1.2, 1.6), materials.unique('survivorRed'), 32);
    this.cars.count = 0;
    this.cars.castShadow = this.cars.receiveShadow = true;
    this.cars.frustumCulled = false;
    this.add(this.cars);
    this.bark.setAttribute('role', 'status');
    this.bark.setAttribute('data-corgi-warning', '');
    this.bark.style.cssText =
      'position:fixed;display:none;pointer-events:none;color:#ffcd63;background:#292537;border:2px solid #ffcd63;border-radius:14px;padding:8px;font:700 16px system-ui;z-index:7';
    document.querySelector('#game')!.appendChild(this.bark);
    this.off = world.events.on('corgi.bark', event => {
      if (event.type === 'corgi.bark') {
        this.barkUntil = event.tick + 180;
        this.threatId = event.threatId;
        this.bark.dataset.direction = `${event.direction.x},${event.direction.z}`;
      }
    });
  }
  setQuality(tier: 'high' | 'low'): void {
    this.civilians.setQuality(tier);
  }
  startStreaming(): void {
    this.civilians.startStreaming();
  }
  /** Wait for civilian batches and attached escort skins to finish streaming. */
  ready(): Promise<void> {
    return Promise.all([this.civilians.ready(), ...this.humanLoads.values(), ...this.petLoads.values()]).then(() => {});
  }
  /** Hidden companions and replenished pets need their skin/shadow programs
   * before appearing. Clones borrow the actual rigs without adding sim actors. */
  prewarmCorgi(at: Vector3): () => void {
    // The attached companion owns its courier-depth graphs; the raw asset
    // prototype retains ordinary world depth for ambient pets.
    const companion = [...this.heroes].find(([id]) => this.world.entities.get(id)?.companion)?.[1].root ?? this.dog;
    const models = viewConfigOf(this.world).actors.ambientDogsAnyCoat ? [companion, ...this.pets.values()] : [companion];
    const copies = models.map((model, i) => {
      const root = model.getObjectByName('skin_body') ? cloneSkeleton(model) : model.clone(true);
      root.position.copy(at);
      root.position.x += i * 0.4;
      this.add(root);
      return root;
    });
    return () => {
      for (const root of copies) root.removeFromParent();
    };
  }
  async init(camera?: import('three').Camera): Promise<void> {
    await this.civilians.init(camera);
    const loaded = await this.registry.loadAsset('char.corgi', 'lod1');
    this.dog = loaded.userData.placeholder ? createCorgiPlaceholder() : (loaded as Group);
    this.dogSource = loaded.userData.placeholder ? 'placeholder' : 'glb';
    if (loaded.userData.placeholder) this.placeholders.push(this.dog);
    const pets = new Set(
      [...this.world.entities.iterate()].flatMap(e => (e.civilian?.pet === 'dog' ? [e.civilian.model ?? 'amb.dog'] : [])),
    );
    // A level replenishes its ambient walkers after loading; their pets can use any coat.
    if (viewConfigOf(this.world).actors.ambientDogsAnyCoat) for (const coat of dogCoats) pets.add(`amb.dog${coat ? `.${coat}` : ''}`);
    await Promise.all([...pets].map(model => this.loadPet(model)));
    if (!viewConfigOf(this.world).actors.adultEscortOnDemand || [...this.world.entities.iterate()].some(e => e.escort && !e.escort.child))
      await this.loadHuman('npc.civilian-man-a');
    this.child = (await this.registry.loadAsset('npc.brother', 'lod1')) as Group;
    fitCivilianHeight(this.child, 'npc.brother');
    this.child.traverse(node => {
      if (node instanceof Mesh) node.castShadow = node.receiveShadow = true;
    });
    markCorgiTongue(this.dog);
    this.dog.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const remap = (old: Material) => {
        if (this.dog.userData.assetTextureMode === 'baseColor' && (old as import('three').MeshStandardMaterial).map) {
          const material = old as import('../PaletteMaterial').PaletteMaterial;
          material.movingFigure.value = 1;
          livingStencil(material);
          const fill = viewConfigOf(this.world).actors.companionFill;
          if (fill !== undefined) {
            material.figureFill.value = fill;
            material.figureRim.value = 0.5;
            material.companion.value = 1;
          }
          return material;
        }
        const color = (old as import('three').MeshBasicMaterial).color ?? new Color('#e5d9b9');
        const material = this.materials.fromColor(`npc:${old.name}:${old.side}`, old.name === 'emi_eyes' ? new Color('#302539') : color);
        material.movingFigure.value = 1;
        livingStencil(material);
        material.side = old.side;
        material.userData.sharedPalette = true;
        return material;
      };
      const old = node.material;
      node.material = Array.isArray(old) ? old.map(remap) : remap(old);
      if (this.dogSource === 'placeholder') for (const m of Array.isArray(old) ? old : [old]) m.dispose();
      node.castShadow = node.receiveShadow = true;
    });
    const companionFill = viewConfigOf(this.world).actors.companionFill;
    if (companionFill !== undefined) {
      const material = this.materials.fromVertexColors(`npc:${this.world.scenario!.toLowerCase()}-corgi`);
      material.movingFigure.value = 1;
      livingStencil(material);
      // Continuous moon bounce keeps the companion legible beyond the courier/lamp pools.
      material.figureFill.value = companionFill;
      material.figureRim.value = 0.5;
      material.companion.value = 1;
      material.userData.sharedPalette = true;
      const def = this.registry.definition('char.corgi');
      // The tongue stays its own mesh (batching skips hidden meshes) so it can retract (CorgiTongue).
      const tongues: Object3D[] = [];
      this.dog.traverse(node => {
        if (node.userData.corgiTongue && node.visible) {
          node.visible = false;
          tongues.push(node);
        }
      });
      batchRigidParts(
        this.dog,
        [...def.requiredNodes, ...def.animatedNodes, ...def.sockets],
        material,
        source => (source as import('three').MeshBasicMaterial).color,
      );
      for (const node of tongues) node.visible = true;
    }
  }
  private loadPet(model: string): Promise<void> {
    let pending = this.petLoads.get(model);
    if (!pending) {
      pending = this.registry.loadAsset('amb.dog', 'lod1', dogCoat(model)).then(root => {
        root.traverse(node => {
          if (node instanceof Mesh) node.castShadow = node.receiveShadow = true;
        });
        this.pets.set(model, root as Group);
      });
      this.petLoads.set(model, pending);
    }
    return pending;
  }
  private loadHuman(model: string): Promise<void> {
    let pending = this.humanLoads.get(model);
    if (!pending) {
      pending = this.registry.loadAsset(model, 'lod1').then(loaded => {
        const root = loaded.userData.placeholder ? createCivilianPlaceholder() : (loaded as Group);
        if (loaded.userData.placeholder) {
          root.userData.placeholder = true;
          this.placeholders.push(root);
        } else restoreStanding(root);
        fitCivilianHeight(root, model);
        root.traverse(node => {
          if (!(node instanceof Mesh)) return;
          if (!Array.isArray(node.material) && node.material.name === 'keep_veins') node.visible = false;
          if (loaded.userData.placeholder) {
            const remap = (old: Material) => {
              const color = (old as import('three').MeshBasicMaterial).color ?? new Color('#e5d9b9');
              const material = this.materials.fromColor(
                `npc:${old.name}:${old.side}`,
                old.name === 'emi_eyes' ? new Color('#302539') : color,
              );
              material.movingFigure.value = 1;
              livingStencil(material);
              material.side = old.side;
              material.userData.sharedPalette = true;
              old.dispose();
              return material;
            };
            node.material = Array.isArray(node.material) ? node.material.map(remap) : remap(node.material);
          }
          node.castShadow = node.receiveShadow = true;
        });
        this.humans.set(model, root);
      });
      this.humanLoads.set(model, pending);
    }
    return pending;
  }
  private dropHero(hero: Hero): void {
    this.remove(hero.root);
    hero.humanAnimator?.dispose();
    hero.badge?.remove();
  }
  update(camera: Camera, alpha = 1, lodCamera = camera): void {
    this.civilians.update(alpha, camera, lodCamera);
    let cars = 0;
    for (const [id, hero] of this.heroes) {
      const e = this.world.entities.get(id);
      if (e && (e.companion || e.escort || e.civilian?.pet)) continue;
      this.dropHero(hero);
      this.heroes.delete(id);
    }
    for (const e of this.world.entities.iterate()) {
      if (e.traffic) {
        this.transform.makeRotationY(e.transform.yaw);
        this.transform.setPosition(e.transform.x, 0.6, e.transform.z);
        this.cars.setMatrixAt(cars++, this.transform);
        continue;
      }
      if (!e.companion && !e.escort && !e.civilian?.pet) continue;
      const hero = this.ensureHero(e);
      if (!hero) continue;
      this.poseHero(e, hero, camera, alpha);
    }
    this.cars.count = cars;
    if (cars) this.cars.instanceMatrix.needsUpdate = true;
    this.updateBark(camera);
  }
  /** The drawn companion/escort/pet for an entity, created from its prototype on first use (undefined while loading). */
  private ensureHero(e: EntitySnapshot): Hero | undefined {
    const model =
      e.civilian?.pet === 'dog'
        ? (e.civilian.model ?? 'amb.dog')
        : e.escort
          ? e.escort.child
            ? 'npc.brother'
            : (e.appearance?.asset ??
              e.civilian?.model ??
              (e.archetype.startsWith('npc.') && e.archetype !== 'npc.escort' ? e.archetype : 'npc.civilian-man-a'))
          : 'char.corgi';
    if (e.escort && !e.escort.child && !this.humans.has(model)) void this.loadHuman(model);
    if (e.civilian?.pet === 'dog' && !this.pets.has(model)) {
      this.loadPet(model);
      return undefined;
    }
    const prototype =
      e.civilian?.pet === 'dog'
        ? this.pets.get(model)!
        : e.escort
          ? e.escort.child
            ? this.child
            : (this.humans.get(model) ?? this.humans.get('npc.civilian-man-a')!)
          : this.dog;
    if (!prototype) return undefined;
    const drawnModel = e.civilian?.pet === 'dog' ? model : (prototype.userData.assetId ?? model);
    let hero = this.heroes.get(e.id, drawnModel);
    if (!hero) {
      const root = prototype.getObjectByName('skin_body') ? (cloneSkeleton(prototype) as Group) : prototype.clone(true);
      if (e.civilian?.pet) {
        const pack = root.getObjectByName('packSocket');
        if (pack) pack.visible = false;
      }
      const legs = ['legFL', 'legFR', 'legBL', 'legBR', 'legL', 'legR']
        .map(name => root.getObjectByName(name))
        .filter((n): n is Object3D => !!n);
      const badge = e.escort ? document.createElement('div') : null;
      if (badge) {
        badge.dataset.escortId = String(e.id);
        badge.style.cssText =
          'position:fixed;pointer-events:none;transform:translate(-50%,-100%);background:#292537;color:#fff0cc;border:2px solid #d8bd74;border-radius:50%;padding:5px 9px;font:700 18px system-ui;z-index:6';
        document.querySelector('#game')!.appendChild(badge);
      }
      hero = {
        model: drawnModel,
        humanAnimator: e.escort ? new NpcAnimator(root) : undefined,
        animator: e.escort ? null : new QuadrupedAnimator(root),
        root,
        legs,
        head: root.getObjectByName('head'),
        tail: root.getObjectByName('tail'),
        badge,
        source: e.escort || e.civilian?.pet === 'dog' ? (prototype.userData.placeholder ? 'placeholder' : 'glb') : this.dogSource,
        moving: false,
        tick: -1,
        x: e.transform.x,
        z: e.transform.z,
      };
      if (e.companion) {
        hero.tongue = new CorgiTongue(root);
        // The vehicle silhouette protects both members of the reveal subject.
        // Own these graphs so ambient dogs retain their ordinary world depth.
        const copies = new Map<Material, Material>();
        root.traverse(node => {
          if (!(node instanceof Mesh)) return;
          const copy = (source: Material) => {
            let owned = copies.get(source);
            if (!owned) {
              owned = source instanceof PaletteMaterial ? source.frozenCopy() : source.clone();
              useCourierDepth(owned, true);
              copies.set(source, owned);
              this.companionMaterials.add(owned);
            }
            return owned;
          };
          node.material = Array.isArray(node.material) ? node.material.map(copy) : copy(node.material);
        });
      }
      this.heroes.set(e.id, hero, drawnModel);
      this.add(root);
    }
    return hero;
  }
  /** Position, epilogue staging, animation and escort badge of one drawn companion/escort/pet. */
  private poseHero(e: EntitySnapshot, hero: Hero, camera: Camera, alpha: number): void {
    if (hero.tick !== this.world.tick) {
      hero.moving = e.motion?.moving ?? Math.hypot(hero.x - e.transform.x, hero.z - e.transform.z) > 0.001;
      hero.x = e.transform.x;
      hero.z = e.transform.z;
      hero.tick = this.world.tick;
    }
    const presented = this.presentation.sample(e.id, e.transform, this.world.tick, alpha);
    hero.root.visible = !e.hidden && e.companion?.state !== 'hide';
    hero.root.position.set(presented.x, presented.y - (e.escort || e.civilian?.pet === 'dog' ? 0.7 : 0.3), presented.z);
    hero.root.rotation.set(0, presented.yaw, 0);
    if (e.companion?.riding && this.sidecarSeat?.(this.point)) hero.root.position.copy(this.point);
    const closingCast = presentationOf(this.world).camera?.closingPose?.(this.world, e);
    if (closingCast) {
      hero.root.position.set(closingCast.x, closingCast.y - 0.7, closingCast.z);
      hero.root.rotation.y = closingCast.yaw;
    }
    if (e.companion && hero.head && this.world.missions?.state.items.includes('corgi-toy')) {
      this.toyBall ??= new Mesh(this.toyGeometry, this.materials.get('backpackTeal'));
      if (this.toyBall.parent !== hero.head) {
        hero.head.add(this.toyBall);
        this.toyBall.position.set(0.28, -0.08, 0);
      }
      this.toyBall.visible = !this.world.missions.state.epilogue || this.world.missions.state.epilogue.phase === 'thanks';
    }
    const closing = e.companion && this.world.missions?.state.epilogue && this.world.missions.state.counters['epilogue-ticks'] >= 45 * 60;
    if (closing) {
      const seat = closingSeat(this.world);
      const returnTime = this.world.missions!.state.epilogue!.phase === 'thanks' ? this.world.missions!.state.epilogue!.phaseTicks / 60 : 6;
      // Settle beside the seated courier, facing her; the head is aligned to her near knee below.
      hero.root.position.set(seat.x + 0.48 + Math.max(0, 4.5 - returnTime * 1.5), 0.08, seat.z + 0.48);
      hero.root.rotation.y = Math.PI / 2;
    }
    const down =
      e.escort?.state === 'downed' ||
      e.escort?.state === 'dead' ||
      this.world.tick < (e.escort?.knockedUntil ?? 0) ||
      e.civilian?.state === 'down' ||
      e.civilian?.state === 'rising';
    if (down && hero.animator) {
      hero.root.rotation.z = Math.PI / 2;
      hero.root.position.y = 0.25;
    }
    const motion = e.motion ?? this.motion.sample(e.id, this.world.tick, e.transform.x, e.transform.z);
    const time = Math.max(0, this.world.tick + alpha - 1) / 60,
      distance = Math.max(0, motion.distance - (motion.speed * (1 - alpha)) / 60);
    const warn = e.companion?.warn;
    // The corgi sits down next to her as the cure is released (story-script epilogue beat 1).
    if (hero.animator && e.companion) hero.animator.sitAfter = e.companion.riding ? 0 : this.world.missions?.state.cureFront ? 0.8 : 4;
    if (hero.animator)
      hero.animator.update(
        time,
        closing
          ? this.world.missions!.state.epilogue!.phase === 'thanks' && this.world.missions!.state.epilogue!.phaseTicks < 180
            ? 1.5
            : 0
          : motion.speed,
        closing ? this.world.missions!.state.epilogue!.phaseTicks / 40 : distance,
        warn && { stage: warn.stage, toward: this.world.entities.get(warn.threat)?.transform ?? null },
      );
    else hero.humanAnimator!.update(time, closingCast ? 0 : motion.speed, distance, down);
    if (closing && hero.head) {
      // Presentation-only contact: place the corgi's animated head on the courier's near knee.
      const seat = closingSeat(this.world);
      hero.head.userData.closingRestY ??= hero.head.position.y;
      hero.head.position.y = hero.head.userData.closingRestY as number;
      hero.head.userData.closingRestPitch ??= hero.head.rotation.z;
      hero.head.rotation.z = (hero.head.userData.closingRestPitch as number) - 0.2;
      hero.root.updateMatrixWorld(true);
      hero.head.getWorldPosition(this.point);
      hero.root.position.add(new Vector3(seat.x + 0.26 - this.point.x, 0, seat.z + 0.52 - this.point.z));
    }
    hero.tongue?.update(time, motion.speed);
    if (hero.badge && e.escort) this.escortBadge(e, hero, hero.badge, e.escort, camera);
  }
  private escortBadge(
    e: EntitySnapshot,
    hero: Hero,
    badge: HTMLElement,
    escort: NonNullable<EntitySnapshot['escort']>,
    camera: Camera,
  ): void {
    this.point.set(e.transform.x, hero.root.position.y + civilianHeight(hero.model) + 0.15, e.transform.z).project(camera);
    style(badge, 'left', `${((this.point.x + 1) / 2) * innerWidth}px`);
    style(badge, 'top', `${((1 - this.point.y) / 2) * innerHeight}px`);
    style(badge, 'display', Math.abs(this.point.x) <= 1 && Math.abs(this.point.y) <= 1 ? '' : 'none');
    attribute(badge, 'data-order', escort.order);
    attribute(badge, 'data-state', escort.state);
    attribute(badge, 'aria-label', `Escort ${escort.state}`);
    text(badge, escort.state === 'downed' ? '+' : escort.state === 'cover' ? '◆' : escort.order === 'wait' ? 'Ⅱ' : '↑');
  }
  /** The corgi's bark arrow toward the threat it warns about. */
  private updateBark(camera: Camera): void {
    const threat = this.world.entities.get(this.threatId);
    style(this.bark, 'display', this.world.tick < this.barkUntil && threat ? '' : 'none');
    if (threat) {
      this.point.set(threat.transform.x, 0.7, threat.transform.z).project(camera);
      const length = Math.hypot(this.point.x, this.point.y) || 1;
      style(this.bark, 'left', `${((this.point.x / length) * 0.4 + 0.5) * innerWidth}px`);
      style(this.bark, 'top', `${(0.5 - (this.point.y / length) * 0.4) * innerHeight}px`);
      text(
        this.bark,
        `🐾 ${Math.abs(this.point.x) > Math.abs(this.point.y) ? (this.point.x > 0 ? '→' : '←') : this.point.y > 0 ? '↑' : '↓'}`,
      );
    }
  }
  /** Scene Lab probe: the presented corgi/escort figure of an entity. */
  heroRoot(id: number): Group | undefined {
    return this.heroes.get(id)?.root;
  }
  /** Scene Lab probe: the corgi animator's current clip. */
  heroClip(id: number): string | undefined {
    return this.heroes.get(id)?.animator?.clip;
  }
  /** Scene Lab probe: how far the corgi's tongue is out (0 retracted .. 1 out); null without a tongue mesh. */
  /** Scene Lab probe: largest jointed-leg detachment from the body (cm); null for escorts. */
  heroLimbGap(id: number): number | null {
    return this.heroes.get(id)?.animator?.limbGapCm() ?? null;
  }
  heroTongue(id: number): number | null {
    const t = this.heroes.get(id)?.tongue;
    return t?.found ? t.out : null;
  }
  gunMeshes() {
    return this.civilians.gunMeshes();
  }
  heldProps() {
    return this.civilians.heldProps();
  }
  drawnCorpses() {
    return this.civilians.drawnCorpses();
  }
  aimGun(id: number, direction: { x: number; y?: number; z: number }) {
    this.civilians.aimGun(id, direction);
  }
  shotMuzzle(id: number, direction: { x: number; y?: number; z: number }) {
    return this.civilians.shotMuzzle(id, direction);
  }
  muzzle(id: number) {
    return this.civilians.muzzle(id);
  }
  spout(id: number) {
    return this.civilians.spout(id);
  }
  snapshot() {
    return {
      civilians: this.civilians.snapshot(),
      heroes: [...this.heroes].map(([id, h]) => ({
        id,
        source: h.source,
        clip: h.animator?.clip ?? h.humanAnimator?.currentClip,
        model: h.model,
        position: h.root.position.toArray(),
        head: h.head?.getWorldPosition(this.point.clone()).toArray() ?? null,
        nodes: ['root', 'body', 'head', 'tail', 'legFL', 'legFR', 'legBL', 'legBR', 'packSocket'].filter(
          name => !!h.root.getObjectByName(name),
        ),
        facing: this.facing(h),
      })),
      cars: this.cars.count,
    };
  }
  /** Rendered body facing on the ground (radians, sim yaw convention): tail -> head in world space, so any model or animation flip shows up. */
  private facing(h: Hero): number | null {
    if (!h.head || !h.tail) return null;
    h.root.updateWorldMatrix(true, true);
    const head = h.head.getWorldPosition(new Vector3()),
      tail = h.tail.getWorldPosition(new Vector3());
    return -Math.atan2(head.z - tail.z, head.x - tail.x);
  }
  dispose(): void {
    this.toyGeometry.dispose();
    this.toyBall = null;
    this.off();
    this.bark.remove();
    for (const h of this.heroes.values()) {
      h.humanAnimator?.dispose();
      h.badge?.remove();
    }
    this.heroes.clear();
    for (const material of this.companionMaterials) material.dispose();
    this.companionMaterials.clear();
    this.civilians.dispose();
    for (const root of this.placeholders) disposeCharacter(root);
    this.cars.geometry.dispose();
    (this.cars.material as MeshLambertNodeMaterial).dispose();
    this.cars.dispose();
    void this.registry.dispose();
    this.clear();
  }
}

/** The courier's seat in the closing shot (asked only while the level's closing scene runs). */
function closingSeat(world: SimWorld): { x: number; z: number; y: number; yaw: number } {
  const seat = presentationOf(world).camera?.closingSeat?.(world);
  if (!seat) throw new Error('closing scene without a closing seat');
  return seat;
}
