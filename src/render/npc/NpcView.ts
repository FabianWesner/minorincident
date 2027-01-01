import { viewProbes } from '../../presentation/ViewQa';
import { residentBody } from '../crowdModels';
import { CorgiFace } from '../characters/corgiFace';
import { bubbleSpeaker, speakingNpc } from './talkingNpc';
import { eyeGlance } from '../characters/facialMotion';
import { EmotionField, emotionField } from '../characters/emotion/field';
import { deadFace, packFace } from '../characters/emotion/faces';
import { FaceTick } from '../characters/emotion/faceBudget';
import type { QualityTier } from '../../core/Quality';
import { livingStencil } from '../characters/figureStencil';
import { listen, type Noise } from '../characters/motion/startle';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { dogCoat } from '../../data/dogAppearance';
import type { CrowdAccessories } from '../characters/CrowdAccessories';
// World-anchored badges and transient bark messages adapt Bruno InteractivePoints.js/Bubble.js (MIT).
import {
  BoxGeometry,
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
import { AssetRegistry } from '../assets/registry';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Materials } from '../Materials';
import { disposeCharacter } from '../characters/rig';
import { createCivilianPlaceholder, createCorgiPlaceholder } from './placeholders';
import { restoreStanding } from './prepareCivilianGeometry';
import { CivilianCrowd } from './CivilianCrowd';
import { QuadrupedAnimator } from '../characters/QuadrupedAnimator';
import { passengerModel, passengerVariant } from '../characters/passengers';
import { ears } from './earMotion';
import { CorgiTongue } from '../characters/CorgiTongue';
import { MotionPresentation } from '../characters/MotionPresentation';
import { MotionPhase } from '../characters/MotionPhase';
import { viewConfigOf } from '../../presentation/levelPresentation';
import { NpcAnimator } from '../characters/NpcAnimator';
import { civilianHeight, fitCivilianHeight } from './figureHeight';
import { attribute, style, text } from '../../ui/dom';
import { EntityCache } from '../EntityCache';
interface Hero {
  model: string;
  humanAnimator?: NpcAnimator;
  portrait?: ReturnType<typeof passengerVariant>;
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
  heroStages: ReadonlyMap<number, import('../levelView').StagedHero> = new Map();
  private stagedPoses: ReadonlyMap<number, import('../../sim/world/types').Transform> = new Map();
  /** Seconds of inactivity before the companion settles. */
  private companionSitDelayS = 4;
  greeting?: import('../characters/motion/briefingPose').Greeting;
  noise?: Noise;
  parcel?: import('../characters/motion/handoff').DeliveryLook;
  setCompanionRestDelay(seconds: number): void {
    this.companionSitDelayS = seconds;
  }
  sidecarSeat?: (out: Vector3) => boolean;
  street?: import('../GroundField').StreetHeight;
  companionHead(out: Vector3): boolean {
    for (const [id, hero] of this.heroes) {
      if (!hero.root.visible || !hero.head || !this.world.entities.get(id)?.companion) continue;
      hero.head.localToWorld(out.set(0.152, 0.116, 0));
      return true;
    }
    return false;
  }
  private readonly civilians: CivilianCrowd;
  private readonly epoch = (): number => this.world.entities.restoreEpoch;
  /** Owner key: the drawn model, so an id that now belongs to another look rebuilds its figure. */
  private readonly heroes = new EntityCache<Hero>(this.epoch, hero => this.dropHero(hero));
  private readonly registry: AssetRegistry;
  private readonly dogFace = new CorgiFace();
  private dog!: Group;
  private readonly pets = new Map<string, Group>();
  private readonly petLoads = new Map<string, Promise<void>>();
  private readonly humans = new Map<string, Group>();
  private readonly humanLoads = new Map<string, Promise<void>>();
  private child!: Group;
  private dogSource = 'placeholder';
  private readonly placeholders: Group[] = [];
  private readonly cars: InstancedMesh;
  private readonly transform = new Matrix4();
  private readonly presentation = new MotionPresentation(Infinity, this.epoch);
  private readonly motion = new MotionPhase(this.epoch);
  private readonly point = new Vector3();
  private readonly bark = document.createElement('div');
  private previewBark = false;
  private barkUntil = -1;
  /** A film scene is shown: its arrow points at nothing the picture tells of. */
  filming = false;
  private threatId = -1;
  private readonly off: () => void;
  constructor(
    readonly world: SimWorld,
    readonly materials: Materials,
    accessories?: CrowdAccessories,
    warmCrowd?: (batch: Group) => Promise<void>,
    crowdRegistry?: AssetRegistry,
    private quality: QualityTier = 'high',
  ) {
    super();
    this.registry = new AssetRegistry(() => {}, { materials: materials });
    this.name = 'npcs';
    this.civilians = new CivilianCrowd(world, materials, accessories, warmCrowd, crowdRegistry, quality);
    this.add(this.civilians);
    this.matrixAutoUpdate = false;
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
    this.quality = tier;
    this.civilians.setQuality(tier);
  }
  setAlarm(alarm?: import('./RoutineProps').RoutineProps['alarm']): void {
    this.civilians.props.alarm = alarm;
  }
  /** Supply held props for actors whose story staging overrides their ordinary routine. */
  setPreferredProps(props: ReadonlyMap<number, import('../../sim/npc/types').CivilianProp>): void {
    this.civilians.setPreferredProps(props);
  }
  /** Supply nearby obstacles to avoid while an actor joins a conversation. */
  setConversationObstacles(points: ReadonlyMap<number, readonly { x: number; z: number }[]>): void {
    this.civilians.setConversationObstacles(points);
  }
  /** Supply temporary conversation gestures for particular actors. */
  setTalkGestures(gestures: ReadonlyMap<number, import('./RoutineProps').TalkGesture>): void {
    this.civilians.setTalkGestures(gestures);
  }
  /** Supply drawn actor motion while keeping the simulation's body untouched. */
  setStagedMotions(motions: ReadonlyMap<number, import('./RoutineProps').StagedActorMotion>): void {
    this.civilians.setStagedMotions(motions);
  }
  setStagedPoses(poses: ReadonlyMap<number, import('./RoutineProps').StagedPose>): void {
    this.stagedPoses = poses;
    this.civilians.setStagedPoses(poses);
  }
  /** Supply idle animation choices for specific actors. */
  setIdleClips(clips: ReadonlyMap<number, import('./civilian/shared').Clip>): void {
    this.civilians.setIdleClips(clips);
  }
  /** Stage actors who are joining an in-person exchange. */
  setConversationParticipants(ids: ReadonlySet<number>): void {
    this.civilians.setConversationParticipants(ids);
  }
  /** Supply possible start positions for an off-screen conversation participant. */
  setConversationStarts(points: ReadonlyMap<number, readonly { x: number; z: number }[]>): void {
    this.civilians.setConversationStarts(points);
  }
  /** Supply authored clips that should continue while an actor speaks. */
  setSpokenStoryClips(clips: ReadonlyMap<number, import('./RoutineProps').SpokenStoryClip>): void {
    this.civilians.setSpokenStoryClips(clips);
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
    const models = [
      this.dog,
      ...viewConfigOf(this.world).actors.futurePetModels.flatMap(id => {
        const pet = this.pets.get(id);
        return pet ? [pet] : [];
      }),
    ];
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
    const candidate = this.world.systems.districts?.composition.scene?.candidate;
    const textured = this.registry.has('skin.corgi.trellis');
    const coatId = textured ? 'corgi.trellis' : viewConfigOf(this.world).actors.companionModel;
    const lod = this.quality === 'low' ? 'lod1' : 'lod0';
    const loaded = await this.registry.loadSkin(coatId, lod);
    this.dog = loaded.userData.placeholder ? createCorgiPlaceholder() : (loaded as Group);
    if (textured) {
      const donorBodyHeight = 0.4;
      const size = this.dog.getObjectByName('body')!.position.y / donorBodyHeight;
      this.dog.getObjectByName('root')!.userData.companionScale = size;
      // The scanned muzzle is shorter than the donor jaw. Keep the tongue
      // root inside the lower lip even at full gallop.
      const tongue = this.dog.getObjectByName('tongue');
      if (tongue) tongue.position.addScaledVector(new Vector3(-0.039, 0.048, 0), size);
      this.previewBark = candidate === 'corgi-bark';
    }
    this.dogSource = loaded.userData.placeholder ? 'placeholder' : 'glb';
    if (loaded.userData.placeholder) this.placeholders.push(this.dog);
    const pets = new Set(
      [...this.world.entities.iterate()].flatMap(e => (e.civilian?.pet === 'dog' ? [e.civilian.model ?? 'amb.dog'] : [])),
    );
    for (const model of viewConfigOf(this.world).actors.futurePetModels) pets.add(model);
    await Promise.all([...pets].map(model => this.loadPet(model)));
    const humanModels = new Set(viewConfigOf(this.world).actors.initialEscortModels);
    if ([...this.world.entities.iterate()].some(e => e.escort && !e.escort.child)) humanModels.add('npc.civilian-man-a');
    await Promise.all([...humanModels].map(model => this.loadHuman(model)));
    this.child = (await (passengerModel(this.registry, this.materials, 'npc.brother', this.quality === 'low') ??
      this.registry.loadAsset('npc.brother', 'lod1'))) as Group;
    fitCivilianHeight(this.child, 'npc.brother');
    this.child.traverse(node => {
      if (node instanceof Mesh) node.castShadow = node.receiveShadow = true;
    });
    const body = this.dog.getObjectByName('skin_body') as Mesh;
    (body.material as Material).dispose();
    const map = textured ? await this.registry.skinAlbedo(this.registry.definition('skin.' + coatId).skinAlbedo![lod]) : null;
    const coat = map
      ? this.materials.fromTexture(coatId, map, undefined, undefined, () => this.dogFace.surface(map))
      : this.materials.fromVertexColors('surface:corgi');
    coat.companion.value = coat.movingFigure.value = 1;
    const fill = viewConfigOf(this.world).actors.companionFill ?? 1.8;
    coat.figureFill.value = fill;
    coat.figureRim.value = fill > 0 ? 0.5 : 0;
    coat.userData.sharedPalette = true;
    livingStencil(coat);
    body.material = coat;
  }
  private loadPet(model: string): Promise<void> {
    let pending = this.petLoads.get(model);
    if (!pending) {
      const skin = 'hound-' + (dogCoat(model) ?? 'brown');
      const lod = this.quality === 'low' ? 'lod1' : 'lod0';
      const path = this.registry.definition('skin.' + skin).skinAlbedo?.[lod];
      pending = this.registry.loadSkin(skin, lod).then(async root => {
        const body = root.getObjectByName('skin_body') as Mesh;
        (body.material as Material).dispose();
        const fur = path
          ? this.materials.fromTexture('surface:hound', await this.registry.skinAlbedo(path))
          : this.materials.fromVertexColors('surface:hound');
        fur.movingFigure.value = 1;
        fur.userData.sharedPalette = true;
        body.material = fur;
        // Match the adult hound at the shoulder before and after a turn.
        root.scale.multiplyScalar(0.76);
        this.pets.set(model, root);
      });
      this.petLoads.set(model, pending);
    }
    return pending;
  }
  private loadHuman(model: string): Promise<void> {
    let pending = this.humanLoads.get(model);
    if (!pending) {
      pending = (
        passengerModel(this.registry, this.materials, model, this.quality === 'low') ?? this.registry.loadAsset(model, 'lod1')
      ).then(loaded => {
        const root = loaded.userData.placeholder ? createCivilianPlaceholder() : (loaded as Group);
        if (loaded.userData.placeholder) {
          root.userData.placeholder = true;
          this.placeholders.push(root);
        } else if (!root.userData.fieldResident) restoreStanding(root);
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
    (hero.root.getObjectByName('skin_body') as import('three').SkinnedMesh | undefined)?.skeleton?.dispose();
    hero.humanAnimator?.dispose();
    hero.badge?.remove();
  }
  update(camera: Camera, alpha = 1, lodCamera = camera): void {
    if (this.greeting) this.civilians.benchTime = this.greeting.seconds;
    emotionField(this.world).people.begin(EmotionField.unbudgeted ? undefined : camera, typeof innerHeight === 'number' ? innerHeight : 900);
    this.civilians.update(alpha, camera, lodCamera, this.street);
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
            : residentBody(
                e,
                e.appearance?.asset ??
                  e.civilian?.model ??
                  // A generic escort archetype has no model of its own.
                  (e.archetype.startsWith('npc.') && this.registry.has(e.archetype) ? e.archetype : 'npc.civilian-man-a'),
              )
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
      const skin = root.getObjectByName('skin_body');
      if (skin && root.userData.fieldResident) skin.userData.variant = passengerVariant(e.id, e);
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
        portrait: e.escort ? skin?.userData.variant : undefined,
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
      if (e.companion) hero.tongue = new CorgiTongue(root);
      this.heroes.set(e.id, hero, drawnModel);
      this.add(root);
    }
    return hero;
  }
  /** The story figure's own emotion (emotion/model.ts) packed into its portrait code. */
  private heroFace(portrait: { w: number }, yaw: number, e: EntitySnapshot, time: number, down: boolean, speed: number, headY: number) {
    const field = emotionField(this.world);
    const { x, z } = e.transform;
    const talking = speakingNpc(this.world, e.id) || bubbleSpeaker(this.world, e.id);
    const tick = field.people.admit(e.id, x, headY, z, yaw, talking);
    // A resting face opens its eyes, and one that lies turns away from every camera.
    if (tick !== FaceTick.Update && (e.escort?.state === 'dead' || e.health.current <= 0)) {
      portrait.w = (portrait.w % 512) + deadFace;
      return;
    }
    portrait.w = (portrait.w % 512) + field.portrait(field.people, tick, e.id, () => {
      // Speakers look into the camera (at the player); others keep the courier in view.
      const target = talking && !field.speakingToCourier ? field.people.camera : this.world.entities.get(1)!.transform;
      const glance = eyeGlance(Math.atan2(z - target.z, target.x - x) - yaw);
      // Escort contact starts a one-second recovery. The initial gasp
      // settles into the same frightened breathing used while taking cover.
      const recovery = (e.escort?.attackAt ?? 0) - this.world.tick;
      const face = field.face(e, time, x, z, {
        dead: e.escort?.state === 'dead',
        down,
        grabbed: recovery > 42,
        frightened: recovery > 0 || e.escort?.state === 'cover',
        running: speed > 2,
        carrying: e.escort?.state === 'follow',
        talking,
        glance,
        yaw,
      });
      return packFace(face, time, talking, field.voices.get(e.id));
    });
  }
  private poseFight(hero: Hero, e: EntitySnapshot, foe: EntitySnapshot | undefined, stage: string | undefined, time: number) {
    // Bridge the bite reach only after foot placement, leaving both simulation bodies untouched.
    if (foe && hero.animator?.biteStrength) {
      const gap = Math.hypot(e.transform.x - foe.transform.x, e.transform.z - foe.transform.z);
      const surge = hero.animator.biteStrength;
      hero.root.translateX(Math.min(0.52, Math.max(0, gap - 0.7)) * surge);
      hero.root.position.y += 0.11 * surge;
    }
    this.dogFace.update(
      time,
      !!stage && stage !== 'none',
      stage === 'nervous' || e.companion!.courage < 35,
      stage === 'growl',
      hero.animator?.biteAge,
    );
  }

  /** Position, epilogue staging, animation and escort badge of one drawn companion/escort/pet. */
  private poseHero(e: EntitySnapshot, hero: Hero, camera: Camera, alpha: number): void {
    if (hero.tick !== this.world.tick) {
      hero.moving = e.motion?.moving ?? Math.hypot(hero.x - e.transform.x, hero.z - e.transform.z) > 0.001;
      hero.x = e.transform.x;
      hero.z = e.transform.z;
      hero.tick = this.world.tick;
    }
    const turn = this.street && e.companion && !e.companion.riding ? 9.5 : Infinity;
    const stagedHero = this.heroStages.get(e.id);
    // A precise head contact pins the whole pose. Otherwise the mark
    // follows the same turn limits, interpolation and paw solver as play.
    const pinned = stagedHero?.headTarget !== undefined;
    const mark = !pinned && e.companion ? stagedHero : undefined;
    const rootOffset = e.escort || e.civilian?.pet === 'dog' ? 0.7 : 0.3;
    // Marks are at the paws, live snapshots at the body centre. Interpolate
    // in the same space even as the live dog climbs a different tread.
    const body = mark ? { x: mark.x, y: (this.street?.(mark.x, mark.z) ?? mark.y) + rootOffset, z: mark.z, yaw: mark.yaw } : e.transform;
    // Contact pushes the companion backwards. Face the opponent through
    // the usual turn limiter even when the velocity points away from it.
    const fight = e.companion?.fight,
      foe = fight && this.world.entities.get(fight.target);
    const warn = foe ? { stage: 'growl' as const, threat: foe.id } : e.companion?.warn;
    const lure = e.companion ? this.world.systems.combat?.effects.lureOn(e.id) : undefined;
    const lureBark = !!lure && (this.world.tick - lure.created) % 90 < 45;
    const warning = warn ?? (lureBark ? { stage: 'bark' as const } : undefined);
    const facing = foe && !stagedHero ? { ...body, yaw: Math.atan2(body.z - foe.transform.z, foe.transform.x - body.x) } : body;
    const presented = this.presentation.sample(e.id, facing, this.world.tick, alpha, turn);
    if (e.escort?.child && viewProbes.figures?.brother?.(this.world)) {
      hero.root.visible = false;
      hero.root.position.set(presented.x, presented.y - rootOffset, presented.z);
      if (hero.badge) this.escortBadge(e, hero, hero.badge, e.escort, camera);
      return;
    }
    hero.root.visible = pinned || (!e.hidden && e.companion?.state !== 'hide');
    hero.root.position.set(presented.x, presented.y - rootOffset, presented.z);
    hero.root.rotation.set(0, presented.yaw, 0);
    if (e.companion?.riding && this.sidecarSeat?.(this.point)) hero.root.position.copy(this.point);
    const stagedPose = this.stagedPoses.get(e.id);
    if (stagedPose) {
      hero.root.position.set(stagedPose.x, stagedPose.y - 0.7, stagedPose.z);
      hero.root.rotation.y = stagedPose.yaw;
    }
    if (stagedHero && !mark) {
      hero.root.position.set(stagedHero.x, stagedHero.y, stagedHero.z);
      hero.root.rotation.y = stagedHero.yaw;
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
    const motion = stagedHero ?? e.motion ?? this.motion.sample(e.id, this.world.tick, e.transform.x, e.transform.z);
    const waiting = e.companion && this.greeting?.release === 1;
    const time = waiting ? this.greeting!.seconds : Math.max(0, this.world.tick + alpha - 1) / 60,
      distance = Math.max(0, motion.distance - (motion.speed * (1 - alpha)) / 60);
    // The corgi sits down next to her as the cure is released (story-script epilogue beat 1).
    if (hero.animator && e.companion) {
      hero.animator.sitAfter = waiting ? Infinity : e.companion.riding ? 0 : this.companionSitDelayS;
      const free = !pinned && !e.companion.riding && (!warning || warning.stage === 'none');
      const pickup = e.companion.state === 'fetch' && e.companion.pickup ? this.world.entities.get(e.companion.pickup) : undefined;
      hero.animator.pickupDistance = pickup ? Math.hypot(pickup.transform.x - body.x, pickup.transform.z - body.z) : Infinity;
      hero.animator.courage = e.companion.courage;
      const now = this.world.tick + alpha - 1;
      hero.animator.biteAge = fight && fight.bitAt >= 0 ? Math.max(0, now - fight.bitAt) / 60 : Infinity;
      hero.animator.bittenAge = fight && fight.hurtAt >= 0 ? Math.max(0, now - fight.hurtAt) / 60 : Infinity;
      hero.animator.noise = free ? this.noise : undefined;
      hero.animator.parcel = free ? this.parcel : undefined;
    }
    if (hero.animator)
      hero.animator.update(
        time,
        motion.speed,
        distance,
        this.previewBark && e.companion
          ? { stage: 'bark' }
          : warning && { stage: warning.stage, threat: 'threat' in warning ? warning.threat : undefined, toward: 'threat' in warning ? this.world.entities.get(warning.threat)?.transform ?? null : null },
        e.companion && !pinned && !e.companion.riding ? this.street : undefined,
      );
    else {
      hero.humanAnimator!.update(time, stagedPose ? 0 : motion.speed, distance, down);
      if (hero.portrait) this.heroFace(hero.portrait, hero.root.rotation.y, e, time, down, motion.speed, hero.root.position.y + civilianHeight(hero.model) * 0.9);
    }
    if (e.companion) {
      this.poseFight(hero, e, stagedHero ? undefined : foe, warning?.stage, time);
      ears(hero.root, time, motion.speed, !!warning && warning.stage !== 'none', hero.animator?.parcel?.tick, hero.animator?.attention);
      if (hero.animator?.noise) listen(hero.root, hero.animator.noise.tick);
      this.greeting?.corgi(hero.root);
    }
    if (stagedHero?.headTarget && hero.head) {
      const target = stagedHero.headTarget;
      hero.head.userData.stagedRestY ??= hero.head.position.y;
      hero.head.position.y = hero.head.userData.stagedRestY as number;
      hero.head.userData.stagedRestPitch ??= hero.head.rotation.z;
      hero.head.rotation.z = (hero.head.userData.stagedRestPitch as number) + target.pitch;
      hero.root.updateMatrixWorld(true);
      hero.head.getWorldPosition(this.point);
      hero.root.position.add(new Vector3(target.x - this.point.x, 0, target.z - this.point.z));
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
    text(badge, escort.state === 'downed' ? '+' : escort.state === 'scared' ? '!' : escort.state === 'cover' ? '◆' : escort.order === 'wait' ? 'Ⅱ' : '↑');
  }
  /** The corgi's bark arrow toward the threat it warns about. */
  private updateBark(camera: Camera): void {
    const threat = this.world.entities.get(this.threatId);
    style(this.bark, 'display', !this.filming && this.world.tick < this.barkUntil && threat ? '' : 'none');
    if (threat) {
      this.point.set(threat.transform.x, 0.7, threat.transform.z).project(camera);
      // At the edge of the picture, clear of the faces in it. What is behind the lens is projected the wrong way round.
      if (this.point.z > 1) this.point.multiplyScalar(-1);
      const length = Math.max(Math.abs(this.point.x), Math.abs(this.point.y)) || 1;
      style(this.bark, 'left', `${((this.point.x / length) * 0.42 + 0.5) * innerWidth}px`);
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
  /** Head attachment point for a presented actor, once its model has loaded. */
  headOf(id: number): Object3D | undefined {
    return this.heroes.get(id)?.head;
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
    this.off();
    this.bark.remove();
    for (const h of this.heroes.values()) this.dropHero(h);
    this.heroes.clear();
    if (this.dog) disposeCharacter(this.dog);
    for (const pet of this.pets.values()) disposeCharacter(pet);
    for (const root of [this.child, ...this.humans.values()]) if (root?.userData.fieldResident) disposeCharacter(root);
    this.civilians.dispose();
    for (const root of this.placeholders) disposeCharacter(root);
    this.cars.geometry.dispose();
    (this.cars.material as MeshLambertNodeMaterial).dispose();
    this.cars.dispose();
    void this.registry.dispose();
    this.clear();
  }
}
