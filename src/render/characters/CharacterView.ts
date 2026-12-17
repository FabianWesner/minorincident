import {firstPersonGrip} from './firstPersonGrip';
import { courierFace } from './courierFace';
import type { StreetHeight } from '../GroundField';
import { carton } from '../actions/carriedProps';
import { AssetRegistry } from '../assets/registry';
import { loadSurvivor, tierGearOf, displayTier, type TierGear } from './wardrobe';
import { Box3, Color, Group, Mesh, Quaternion, Vector3, type Material } from 'three/webgpu';
import type { AssetDef } from '../../assets/types';
import { palette, type PaletteToken } from '../../data/palette';
import { characterNodes } from '../../data/survivor';
import { batchRigidParts } from './batchRigidParts';
import type { GearTier, SurvivorState, SurvivorVariant } from '../../data/survivor';
import type { Materials } from '../Materials';
import type { PaletteMaterial } from '../PaletteMaterial';
import { KeyframeAnimator, type RidePose } from './KeyframeAnimator';
import { disposeCharacter, loadCharacter } from './rig';
import { skinClips } from './clips';
import { GunAim, type LongGunHold } from './GunAim';
import { LimbIK } from './LimbIK';
import { RiderContacts } from './RiderContacts';
import { CourierLiving } from './CourierRig';
import { courierForegroundOn, onFootCourierMaterial, useCourierDepth } from './courierDepth';
import { adultMaleStandingHeight, heroineStandingHeight } from '../npc/figureHeight';

/** Up to `limit` posed (skinned) vertices of a mesh in world space. */
function posedPoints(mesh: Mesh, limit: number): Vector3[] {
  const position = mesh.geometry.getAttribute('position'),
    step = Math.max(1, Math.floor(position.count / limit)),
    out: Vector3[] = [];
  for (let i = 0; i < position.count; i += step) {
    const v = new Vector3();
    if ((mesh as import('three').SkinnedMesh).isSkinnedMesh) (mesh as import('three').SkinnedMesh).getVertexPosition(i, v);
    else v.fromBufferAttribute(position, i);
    out.push(v.applyMatrix4(mesh.matrixWorld));
  }
  return out;
}
/** Body surface samples: every posed vertex plus a 1.5 cm grid inside long triangles (decimated flat areas such as the cap have 6 cm
 * triangles, so nearest-vertex distance overstated the gap there; the guard stays at its limit, only the reference got denser). */
function bodySurface(mesh: Mesh): Vector3[] {
  const position = mesh.geometry.getAttribute('position'),
    index = mesh.geometry.getIndex(),
    skinned = (mesh as import('three').SkinnedMesh).isSkinnedMesh;
  const posed: Vector3[] = [];
  for (let i = 0; i < position.count; i++) {
    const v = new Vector3();
    if (skinned) (mesh as import('three').SkinnedMesh).getVertexPosition(i, v);
    else v.fromBufferAttribute(position, i);
    posed.push(v.applyMatrix4(mesh.matrixWorld));
  }
  const out = posed.slice();
  if (!index) return out;
  for (let t = 0; t < index.count; t += 3) {
    const a = posed[index.getX(t)],
      b = posed[index.getX(t + 1)],
      c = posed[index.getX(t + 2)];
    const edge = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
    if (edge < 0.02) continue;
    const n = Math.min(8, Math.ceil(edge / 0.015));
    for (let i = 1; i < n; i++)
      for (let j = 1; i + j < n; j++)
        out.push(
          new Vector3()
            .addScaledVector(a, 1 - (i + j) / n)
            .addScaledVector(b, i / n)
            .addScaledVector(c, j / n),
        );
  }
  return out;
}
// The shoulder pivot of each skinned rig, and the frame below the eye
// reserved for the sleeve. The original skeleton supplies the motion.
const shoulderHeight = 0.927;
const sleeveDrop = 0.235;
const sleeveReach = 0.32;
const gunDrop = 0.2;
// In close view the unbraced shoulder sits higher than the aimed stance.
// Translate and pitch the entire sleeve rig. The hand socket keeps its clip.
const carryDrop = 0.295;
const carryReach = 0.65;
const carryAngle = 1.25;
const phoneInset = 0.193;
const phoneAspect = 0.47;
type VariantModel = Awaited<ReturnType<typeof loadCharacter>>;
interface VariantOptions {
  materials: Materials;
  bloodFeedback: boolean;
  low: boolean;
  outfit: 'survivor' | 'courier';
  skin: boolean;
  sleeveSkins: import('../../presentation/levelViewConfig').CourierViewConfig['sleeveSkins'];
  /** Asset id of the carried story prop (on the backpack socket); undefined = none. */
  storyProp: string | undefined;
  headAccessories: readonly import('../../presentation/levelViewConfig').HeadAccessory[];
}
type LoadedCharacter = Awaited<ReturnType<typeof loadCharacter>> & {
  assetId: string;
  animator: KeyframeAnimator;
  living?: CourierLiving;
  tierGear?: TierGear;
  body: Set<Mesh>;
  headAccessories: Map<string, Group>;
  storyProp?: Group;
  grips?: {right:Mesh;left:Mesh};
  aim: GunAim;
  sockets: Record<'LEFT' | 'RIGHT', { socket: import('three').Object3D; hand: import('three').Object3D }>;
};
/** Hero hierarchy presentation. Cosmetic variants share identical sim state and attachment rules. */
export class CharacterView extends Group {
  private readonly registry = new AssetRegistry(() => {});
  constructor() {
    super();
    this.userData.nodeBuildScope = 'character';
  }
  /** The same presentation silhouette used through faded buildings: keep the
   * courier readable at boss contact without dissolving the boss's body. Called every frame: the near-camera depth
   * slice is a uniform switch (courierDepth: no shader rebuild); later attachments get the shared depth node. */
  setForeground(active: boolean): void {
    courierForegroundOn.value = active ? 1 : 0;
    const order = active ? 20 : 0;
    this.traverse(node => {
      if (!(node instanceof Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) useCourierDepth(material);
      node.renderOrder = order;
    });
  }
  private readonly characters = new Map<SurvivorVariant, LoadedCharacter>();
  private readonly eye = { heading: 0, pitch: 0, x:0, z:0, y: 0, melee: false, inset: 0 };
  sight?: typeof this.eye;
  /** Sample the displayed pose after camera interpolation so the wrist cannot
   * turn a frame before the scenery on high-refresh screens. */
  setSight(camera?: import('three').PerspectiveCamera, melee = false) {
    this.sight = camera ? this.eye : undefined;
    if (!camera) return;
    const facing = camera.getWorldDirection(this.scratchB);
    this.eye.heading = Math.atan2(facing.z, facing.x);
    this.eye.pitch = -Math.asin(Math.min(1, Math.max(-1, facing.y)));
    this.eye.x = camera.position.x;
    this.eye.z=camera.position.z;
    this.eye.y = camera.position.y;
    this.eye.melee = melee;
    this.eye.inset = phoneInset * Math.min(1, Math.max(0, (1 - camera.aspect) / (1 - phoneAspect)));
  }
  private variant: SurvivorVariant = 'female';
  private tier: GearTier = 0;
  private readonly facingAxis = new Vector3(0, 1, 0);
  private facingTime = -1;
  private turn = 0;
  private readonly bloodMaterials: PaletteMaterial[] = [];
  /** `outfit` picks the hero model set: campaign levels keep the courier (E19). Same rig and clips. */
  /** Both couriers share the fitted skinned rig and clips; skin=0 keeps the release fallback. */
  skinned = false;
  private readonly riders = new Map<SurvivorVariant, { arms: [LimbIK, LimbIK]; legs: [LimbIK, LimbIK]; soleHeight: number }>();
  private readonly lastContacts = new RiderContacts();
  private readonly contactTarget = new Vector3();
  private readonly pole = new Vector3();
  private readonly contactRotation = new Quaternion();
  private readonly gripRotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
  private readonly mountOffset = new Vector3();
  private readonly transitionOffset = new Vector3();
  private readonly lastPresented = new Vector3();
  private readonly lastPresentedRotation = new Quaternion();
  private readonly transitionRotation = new Quaternion();
  private contactHistory = false;
  private rideAttached = false;
  private contactEvaluation = -1;
  private readonly appliedOffset = new Vector3();
  private readonly appliedRotation = new Quaternion();
  cpuMs = 0;
  get skinActive(): boolean {
    return this.riders.has(this.variant);
  }
  get loadedVariantCount(): number {
    return this.characters.size;
  }
  /** QA animation capture: the loaded variant's rig and animator (tools/playeranim/record). */
  characterFor(variant: SurvivorVariant) {
    return this.characters.get(variant);
  }
  /** Rest-pose ankle height above the sole (rig units) of the drawn skinned courier: the ground contacts' own sole. */
  get restSole(): number | undefined {
    return this.riders.get(this.variant)?.soleHeight;
  }
  /** Held gear remains stowed until the hands have released the bicycle. */
  get rideWeight(): number {
    return this.characters.get(this.variant)?.animator.rideWeight ?? 0;
  }
  private prepareVariant?: (variant: SurvivorVariant) => Promise<void>;
  private readonly variantLoads = new Map<SurvivorVariant, Promise<void>>();
  /** A menu selection can change while the first level is loading behind it. Join preparation
   * before revealing that choice, without downloading both cosmetics at boot. */
  async readyVariant(variant: SurvivorVariant): Promise<boolean> {
    if (this.characters.has(variant)) return false;
    if (!this.variantLoads.has(variant)) this.variantLoads.set(variant, this.prepareVariant?.(variant) ?? Promise.resolve());
    await this.variantLoads.get(variant);
    return true;
  }
  /** Variants whose skinned body is a textured 3D-pipeline body (the female courier since 10-24). */
  readonly textured = new Set<SurvivorVariant>();
  private readonly textureReleases: (() => void)[] = [];
  async init(
    materials: Materials,
    bloodFeedback = false,
    low = false,
    outfit: 'survivor' | 'courier' = 'survivor',
    skin = false,
    storyProp: string | undefined = undefined,
    variants: readonly SurvivorVariant[] = ['female', 'male'],
    headAccessories: readonly import('../../presentation/levelViewConfig').HeadAccessory[] = [],
    sleeveSkins?: VariantOptions['sleeveSkins'],
  ): Promise<void> {
    this.portrait = courierFace(materials);
    this.prepareVariant = variant => this.init(materials, bloodFeedback, low, outfit, skin, storyProp, [variant], headAccessories, sleeveSkins);
    const options: VariantOptions = { materials, bloodFeedback, low, outfit, skin, storyProp, headAccessories, sleeveSkins };
    for (const variant of variants) {
      if (this.characters.has(variant)) continue;
      await this.initVariant(variant, options);
    }
    if (!this.parcel) this.makeParcel(materials);
  }
  private async initVariant(variant: SurvivorVariant, o: VariantOptions): Promise<void> {
    const { outfit, storyProp, headAccessories } = o;
    const id = `char.${outfit}-${variant}`,
      def = this.registry.definition(id);
    const { character, isSkin } = await this.loadVariantModel(variant, o, def);
    this.skinned ||= isSkin;
    if (character.source === 'placeholder') console.info(JSON.stringify({ type: 'asset.placeholder', id, reason: character.reason }));
    if (character.source === 'glb') {
      const bounds = new Box3().setFromObject(character.model),
        height = bounds.max.y - bounds.min.y;
      const target = variant === 'female' ? heroineStandingHeight : adultMaleStandingHeight;
      if (height > 0) {
        character.model.scale.multiplyScalar(target / height);
        character.model.updateMatrixWorld(true);
      }
    }
    this.figureMaterials(character, variant, def, o);
    // Everything the survivor GLB itself draws; any later mesh on the rig is an attachment (see looseAttachments).
    const body = new Set<Mesh>();
    character.model.traverse(node => {
      if (node instanceof Mesh) body.add(node);
    });
    const tierGear = tierGearOf(character.model);
    if (isSkin) {
      const r = character.rig;
      this.riders.set(variant, {
        arms: [new LimbIK(r.armL, r.foreArmL, r.handL), new LimbIK(r.armR, r.foreArmR, r.handR)],
        legs: [new LimbIK(r.legL, r.shinL, r.footL), new LimbIK(r.legR, r.shinR, r.footR)],
        soleHeight: r.footL.getWorldPosition(this.scratchA).y - r.root.getWorldPosition(this.scratchB).y,
      });
    }
    const prop = storyProp ? await this.loadStoryProp(o, storyProp, character) : undefined;
    const mounted = new Map<string, Group>();
    for (const accessory of headAccessories) mounted.set(accessory.id, await this.loadHeadAccessory(o, variant, character, accessory));
    const animator = new KeyframeAnimator(character.rig, isSkin ? skinClips : undefined, character.model);
    const living = animator.bones ? new CourierLiving(character.rig, animator.bones, variant === 'female' ? 1 : 2) : undefined;
    const grips=tierGear?.field ? {
      right:firstPersonGrip(tierGear.field.mesh.material as Material,false,variant==='male'),
      left:firstPersonGrip(tierGear.field.mesh.material as Material,true,variant==='male'),
    }:undefined;
    if(grips) character.rig.weaponSocketR.add(grips.right,grips.left);
    this.characters.set(variant, {
      grips,
      ...character,
      assetId: isSkin ? `${id}.skin` : id,
      animator,
      living,
      tierGear,
      body,
      headAccessories: mounted,
      storyProp: prop,
      aim: new GunAim(
        character.rig.armR,
        character.rig.foreArmR,
        character.rig.handR,
        character.rig.torso,
        [character.rig.armL, character.rig.foreArmL, character.rig.handL],
        [character.rig.weaponSocketR, character.rig.weaponSocketL],
        character.rig.head,
        character.rig.root.userData.faceElevation,
      ),
      sockets: {
        LEFT: { socket: character.rig.weaponSocketL, hand: character.rig.handL },
        RIGHT: { socket: character.rig.weaponSocketR, hand: character.rig.handR },
      },
    });
    this.add(character.model);
    // Before the first compile (warm-up), so the foreground slice never rebuilds her programs during play.
    character.model.traverse(node => {
      if (node instanceof Mesh) for (const m of Array.isArray(node.material) ? node.material : [node.material]) useCourierDepth(m);
    });
  }
  /** The survivor GLB (skinned courier body when requested), or the placeholder when the asset is not integrated. */
  private async loadVariantModel(variant: SurvivorVariant, o: VariantOptions, def: AssetDef) {
    const { low, outfit, skin } = o;
    let isSkin = skin;
    const character = await loadCharacter(
      variant,
      async () => {
        if (skin) return loadSurvivor(this.registry, variant, low, outfit === 'courier', o.sleeveSkins?.[variant]);
        return this.registry.loadRigPart(def.id, low);
      },
      skin ? 1.49 : def?.dimensions.y,
    );
    isSkin &&= character.source === 'glb';
    return { character, isSkin };
  }
  /** Batched rigid parts on the shared vertex-colour material; every other source material becomes a palette/texture copy. */
  private figureMaterials(character: VariantModel, variant: SurvivorVariant, def: AssetDef | undefined, o: VariantOptions): void {
    const { materials, bloodFeedback } = o;
    const vertexMaterial = materials.fromVertexColors(`character:${variant}`);
    vertexMaterial.movingFigure.value = 1;
    vertexMaterial.heroFigure.value = 1;
    vertexMaterial.bloodCoverage.value = 0;
    vertexMaterial.userData.sharedPalette = true;
    if (bloodFeedback) this.bloodMaterials.push(vertexMaterial);
    const boundaries = [
      ...new Set([...characterNodes, ...(def?.requiredNodes ?? []), ...(def?.animatedNodes ?? []), ...(def?.sockets ?? [])]),
    ];
    batchRigidParts(character.model, boundaries, vertexMaterial, source => {
      const token = source.name.replace(/^pal_/, '') as PaletteToken;
      return ['survivorRed', 'backpackTeal', 'picketWhite'].includes(token)
        ? new Color(palette[token])
        : (source as import('three').MeshStandardMaterial).color;
    });
    const oldMaterials = new Set<Material>(),
      replacements = new Map<Material, Material>();
    character.model.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const remap = (source: Material): Material => {
        if (source === vertexMaterial) return source;
        if (source.name === 'pal_vertexColor' || source.name === 'tex_vertexColor') {
          oldMaterials.add(source);
          return vertexMaterial;
        }
        const map = (source as import('three').MeshStandardMaterial).map as import('three/webgpu').Texture | null;
        if (source.name === 'tex_baseColor' && map) {
          const cached = replacements.get(source);
          if (cached) return cached;
          const textured = onFootCourierMaterial(materials, variant, map);
          if (bloodFeedback) this.bloodMaterials.push(textured);
          this.textureReleases.push(() => {
            materials.releaseTexture(map);
            if (!o.skin) map.dispose(); // Skin albedos belong to the asset registry.
          });
          this.textured.add(variant);
          oldMaterials.add(source);
          replacements.set(source, textured);
          return textured;
        }
        let replacement = replacements.get(source);
        if (replacement) return replacement;
        const token = source.name.replace(/^pal_/, '') as PaletteToken;
        if (['survivorRed', 'backpackTeal', 'picketWhite'].includes(token)) replacement = materials.unique(token);
        else replacement = materials.fromColor(`${variant}:${source.name}`, (source as import('three').MeshStandardMaterial).color);
        replacement.userData.sharedPalette = true;
        (replacement as PaletteMaterial).movingFigure.value = 1;
        (replacement as PaletteMaterial).heroFigure.value = 1;
        if (bloodFeedback) this.bloodMaterials.push(replacement as PaletteMaterial);
        oldMaterials.add(source);
        replacements.set(source, replacement);
        return replacement;
      };
      object.material = Array.isArray(object.material) ? object.material.map(remap) : remap(object.material);
      object.castShadow = object.receiveShadow = true;
    });
    for (const material of oldMaterials) material.dispose();
  }
  /** The carried story prop on the backpack socket (hidden until the story shows it). */
  private async loadStoryProp(o: VariantOptions, assetId: string, character: VariantModel): Promise<Group> {
    const { materials, low } = o;
    const canister = await this.registry.loadRigPart(assetId, low);
    canister.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const remap = (source: Material): Material => {
        const material =
          node.geometry.hasAttribute('color') && !source.name.startsWith('emi_')
            ? materials.fromVertexColors('story-prop:carried')
            : materials.fromColor(
                `story-prop:${source.name}`,
                (source as import('three').MeshStandardMaterial).color,
                source.name.startsWith('emi_') ? 0.6 : 0,
              );
        material.movingFigure.value = 1;
        material.heroFigure.value = 1;
        material.userData.sharedPalette = true;
        source.dispose();
        return material;
      };
      node.material = Array.isArray(node.material) ? node.material.map(remap) : remap(node.material);
    });
    canister.name = 'backpack-story-prop';
    canister.visible = false;
    // Cancel the asset's presentation turn: its frame faces the bag, window faces backward.
    canister.updateMatrixWorld(true);
    const back = canister.getObjectByName('backSocket')!.getWorldPosition(new Vector3()).applyAxisAngle(this.facingAxis, Math.PI);
    canister.rotation.y = Math.PI;
    canister.scale.setScalar(0.8);
    canister.position.set(-0.14, 0, 0).addScaledVector(back, -0.8);
    character.rig.backpackSocket.add(canister);
    canister.traverse(node => {
      if (node instanceof Mesh) node.castShadow = true;
    });
    return canister;
  }
  private async loadHeadAccessory(
    o: VariantOptions,
    variant: SurvivorVariant,
    character: VariantModel,
    accessory: import('../../presentation/levelViewConfig').HeadAccessory,
  ): Promise<Group> {
    const { materials, low } = o;
    const model = await this.registry.loadRigPart(accessory.id, low);
    model.name = accessory.name;
    model.visible = false;
    const fit = accessory.fits[this.textured.has(variant) && variant === 'female' ? 'texturedFemale' : variant];
    model.position.set(...fit.position);
    model.scale.set(...fit.scale);
    model.userData.worn = model.scale.clone();
    model.traverse(node => {
      if (node instanceof Mesh) {
        const source = node.material as import('three').MeshStandardMaterial;
        node.material = materials.fromColor(
          `${accessory.materialKey}:${source.name}`,
          source.color,
          source.name.startsWith('emi_') ? 0.8 : 0,
        );
        node.material.movingFigure.value = 1;
        node.material.heroFigure.value = 1;
        node.material.userData.sharedPalette = true;
        source.dispose();
        node.castShadow = true;
      }
    });
    character.rig.head.add(model);
    return model;
  }
  update(pose: SurvivorState, tick: number, alpha: number, ride?: RidePose, strafe = false, street?: StreetHeight): void {
    const started = performance.now();
    const before = this.characters.get(pose.variant)?.animator.evaluations;
    if (this.variant !== pose.variant) {
      this.contactEvaluation = -1;
      this.contactHistory = false;
      this.rideAttached = false;
    }
    this.variant = pose.variant;
    this.tier = pose.gearTier;
    // Look-at is presentation only: off while striking (the body snaps onto the aim), hurt, dead, riding or in scripted actions.
    this.lookWeight = !['idle', 'walk', 'run'].includes(pose.animation) || (pose.attack && tick < pose.attack.endsAt + 6) || ride ? 0 : 1;
    if (pose.animation === 'hurt') this.hurtTick = pose.animationTick;
    for (const [variant, character] of this.characters) {
      character.model.visible = variant === pose.variant;
      const eyeView = !!this.sight && character.model.visible;
      if (eyeView) {
        const eye = this.eye,
          pitch = eye.pitch;
        const height = eye.y - this.position.y;
        const forward = eye.melee ? carryReach : sleeveReach;
        const pivot = eye.melee ? carryDrop + eye.inset * 0.75 + sleeveDrop : gunDrop;
        const angle = eye.melee ? carryAngle - pitch : 0;
        character.model.rotation.z = angle;
        character.model.position.set(
          forward * Math.cos(pitch) - pivot * Math.sin(pitch) + shoulderHeight * Math.sin(angle),
          height - shoulderHeight * Math.cos(angle) - pivot * Math.cos(pitch) - forward * Math.sin(pitch),
          eye.melee ? 0.115 - eye.inset : .028-eye.inset*.55,
        );
        // Eye clearance can move the camera sideways at pillars. Follow that
        // translation in the courier's local frame as well as the pitch.
        const dx=eye.x-this.position.x,dz=eye.z-this.position.z;
        character.model.position.x+=dx*Math.cos(eye.heading)+dz*Math.sin(eye.heading);
        character.model.position.z+=dz*Math.cos(eye.heading)-dx*Math.sin(eye.heading);
      } else if (character.tierGear?.eyeActive) {
        character.model.rotation.z = 0;
        character.model.position.set(0, 0, 0);
      }
      if(character.grips) character.grips.left.visible=character.grips.right.visible=false;
      displayTier(character.tierGear, pose.gearTier, eyeView, eyeView && this.eye.melee);
      if (character.model.visible) character.animator.update(pose, tick, alpha, this.turn, ride, strafe, street);
    }
    // E19 story: the courier parcel sits between her hands while she carries it.
    const character = this.characters.get(this.variant);
    if (this.parcel) this.parcel.visible = !!pose.carrying && !!character && !ride; // riding: the parcel rides in the cargo box (BicycleView)
    if (this.parcel?.visible && character) {
      this.updateMatrixWorld(true);
      const l = character.rig.handL.getWorldPosition(this.scratchA),
        r = character.rig.handR.getWorldPosition(this.scratchB);
      this.parcel.position.copy(this.worldToLocal(l.add(r).multiplyScalar(0.5)));
      this.parcel.position.y += 0.04;
    }
    if (this.characters.get(pose.variant)?.animator.evaluations !== before) this.cpuMs = performance.now() - started;
  }
  /** Mission inventory owns this accessory. Keep it collapsed when hidden so materials link while loading. */
  showHeadAccessory(id: string, carried: boolean, ready = false): void {
    for (const character of this.characters.values()) {
      const lamp = character.headAccessories.get(id);
      if (!lamp) continue;
      lamp.visible = carried || ready;
      if (lamp.userData.worn) {
        if (carried) lamp.scale.copy(lamp.userData.worn);
        else lamp.scale.setScalar(1e-3);
      }
    }
  }
  /** World yaw of the drawn head's forward (+X, the axis the lamp
   * is mounted on), after strafe/pointer facing, the aim layer and the glance. Null before the figure has loaded. */
  headYaw(): number | null {
    const character = this.characters.get(this.variant);
    if (!character) return null;
    const head = character.rig.head;
    head.updateWorldMatrix(true, false);
    const forward = this.scratchA.set(head.matrixWorld.elements[0], head.matrixWorld.elements[1], head.matrixWorld.elements[2]);
    return Math.hypot(forward.x, forward.z) < 1e-4 ? this.facing : Math.atan2(-forward.z, forward.x);
  }
  showStoryProp(carried: boolean): void {
    for (const character of this.characters.values()) if (character.storyProp) character.storyProp.visible = carried;
  }
  private carEvaluation = -1;
  private readonly carRest = new Map<import('three').Object3D, Quaternion>();
  /** Repeated renders of a paused tick must not accumulate the step/landing bend. */
  carStep(bend: number): void {
    const character = this.characters.get(this.variant);
    if (!character) return;
    const nodes = [character.rig.torso, character.rig.legL, character.rig.legR, character.rig.shinL, character.rig.shinR];
    if (this.carEvaluation !== character.animator.evaluations || !this.carRest.has(character.rig.torso)) {
      this.carEvaluation = character.animator.evaluations;
      this.carRest.clear();
      for (const node of nodes) this.carRest.set(node, node.quaternion.clone());
    }
    for (const [i, node] of nodes.entries()) {
      node.quaternion.copy(this.carRest.get(node)!);
      node.rotateZ(bend * (i >= 3 ? 2 : -1));
    }
  }
  /** Seat and limb contacts follow the mixer on the presentation clock. */
  applyRideContacts(contacts?: RiderContacts, street?: StreetHeight): void {
    const character = this.characters.get(this.variant),
      rider = this.riders.get(this.variant);
    if (!rider || !character) return;
    const started = performance.now(),
      weight = character.animator.rideWeight;
    if (this.contactEvaluation === character.animator.evaluations) {
      this.position.add(this.appliedOffset);
      this.quaternion.copy(contacts && weight >= 1 ? contacts.orientation : this.appliedRotation);
      if (contacts && weight >= 1) this.seatPelvis(contacts.seat, -0.04);
      this.presentLiving(character, weight);
      return;
    }
    this.contactEvaluation = character.animator.evaluations;
    this.appliedOffset.copy(this.position).multiplyScalar(-1);
    if (!!contacts !== this.rideAttached) {
      // The sim seats/exits instantly. Start the visual transfer at the last
      // presented position, including the parked-bike capsule clearance.
      this.transitionOffset.copy(this.contactHistory ? this.lastPresented : this.position).sub(this.position);
      this.transitionRotation.copy(this.contactHistory ? this.lastPresentedRotation : this.quaternion);
      this.rideAttached = !!contacts;
    }
    this.position.addScaledVector(this.transitionOffset, contacts ? 1 - weight : weight);
    if (contacts) this.quaternion.copy(this.transitionRotation).slerp(contacts.orientation, weight);
    else if (weight > 0) this.quaternion.slerp(this.transitionRotation, weight);
    if (contacts) {
      for (const name of ['seat', 'handL', 'handR', 'footL', 'footR'] as const) this.lastContacts[name].copy(contacts[name]);
      this.lastContacts.orientation.copy(contacts.orientation);
    }
    if (contacts && weight > 0) {
      this.updateMatrixWorld(true);
      character.rig.hip.getWorldPosition(this.scratchA);
      this.mountOffset.copy(contacts.seat).sub(this.scratchA);
      this.mountOffset.y -= 0.04;
      this.position.addScaledVector(this.mountOffset, weight);
    }
    if (weight > 0) {
      this.updateMatrixWorld(true);
      const c = this.lastContacts,
        scale = this.scale.y;
      this.contactRotation.copy(c.orientation).multiply(this.gripRotation);
      for (const [i, side] of (['L', 'R'] as const).entries()) {
        // The clamped weapon socket lies inside the mitten's curled fingers.
        this.contactTarget
          .copy(character.rig[`weaponSocket${side}`].position)
          .multiplyScalar(character.rig.handL.getWorldScale(this.scratchA).y)
          .applyQuaternion(this.contactRotation);
        this.contactTarget.multiplyScalar(-1).add(c[`hand${side}`]);
        this.pole.set(-0.3, -0.5, side === 'L' ? -1 : 1).applyQuaternion(c.orientation);
        rider.arms[i].solve(this.contactTarget, this.pole, this.contactRotation, weight);
        this.contactTarget
          .set(0, rider.soleHeight * scale, 0)
          .applyQuaternion(c.orientation)
          .add(c[`foot${side}`]);
        this.pole.set(1, 0, side === 'L' ? -0.15 : 0.15).applyQuaternion(c.orientation);
        rider.legs[i].solve(this.contactTarget, this.pole, c.orientation, weight);
      }
      this.updateMatrixWorld(true);
    }
    if (street && (contacts || weight > 0) && weight < 1) character.animator.plantRider(street);
    this.appliedOffset.add(this.position);
    this.appliedRotation.copy(this.quaternion);
    this.lastPresented.copy(this.position);
    this.lastPresentedRotation.copy(this.quaternion);
    this.contactHistory = true;
    this.presentLiving(character, weight);
    this.cpuMs += performance.now() - started;
  }
  private portrait?: ReturnType<typeof courierFace>;
  private lookTarget: Vector3 | null = null;
  glanceAt(target: Vector3 | null): void {
    this.lookTarget = target;
  }
  express(time: number, state: import('./courierFace').Expression): void {
    const blink = this.characters.get(this.variant)?.living?.stats.blink;
    this.portrait?.track(time, state, this, this.facing, this.lookTarget, blink);
  }
  private lookWeight = 0;
  private hurtTick = -1;
  /** Skeleton v2 living layer (look-at, blink, ponytail, bag, helpers): the last pose layer of the frame. */
  private presentLiving(character: LoadedCharacter, rideWeight: number): void {
    if (!character.living) return;
    character.model.updateWorldMatrix(true, true);
    character.living.present({
      eyeOpening: character.animator.eyeOpening,
      time: character.animator.time,
      evaluation: character.animator.evaluations,
      look: this.lookTarget,
      lookWeight: rideWeight > 0 ? 0 : this.lookWeight,
      hurtTick: this.hurtTick,
      ground: rideWeight > 0 ? undefined : character.rig.root.getWorldPosition(this.scratchA).y,
    });
  }
  /** Riding: moves the whole figure so its pelvis lands on `target` (world, the saddle) after this frame's pose update. */
  seatPelvis(target: Vector3, lift = 0): void {
    const character = this.characters.get(this.variant);
    if (!character) return;
    this.updateMatrixWorld(true);
    character.rig.hip.getWorldPosition(this.scratchA);
    this.position.x += target.x - this.scratchA.x;
    this.position.z += target.z - this.scratchA.z;
    this.position.y += target.y + lift - this.scratchA.y;
    this.updateMatrixWorld(true);
  }
  /** Solve the arms after seating: keep the authored limb lengths and place each palm on its grip. */
  holdHandlebar(left: Vector3, right: Vector3): void {
    const character = this.characters.get(this.variant);
    if (!character) return;
    for (const [side, grip] of [
      ['L', left],
      ['R', right],
    ] as const) {
      const arm = character.rig[`arm${side}`],
        forearm = character.rig[`foreArm${side}`],
        hand = character.rig[`hand${side}`];
      this.updateMatrixWorld(true);
      const target = arm.parent!.worldToLocal(grip.clone()).sub(arm.position);
      const a = forearm.position.length(),
        b = hand.position.length(),
        d = Math.max(0.0001, Math.min(a + b - 0.0001, target.length()));
      const axis = target.clone().normalize(),
        along = (a * a + d * d - b * b) / (2 * d);
      const bend = new Vector3(0, -1, 0).addScaledVector(axis, axis.y).normalize();
      const elbow = axis
        .clone()
        .multiplyScalar(along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
      arm.quaternion.setFromUnitVectors(forearm.position.clone().normalize(), elbow.clone().normalize());
      const lower = axis.multiplyScalar(d).sub(elbow).applyQuaternion(arm.quaternion.clone().invert());
      forearm.quaternion.setFromUnitVectors(hand.position.clone().normalize(), lower.normalize());
    }
    this.updateMatrixWorld(true);
  }
  private parcel: Group | null = null;
  get carriedParcel() {
    return this.parcel;
  }
  private readonly scratchA = new Vector3();
  private readonly scratchB = new Vector3();
  /** Cardboard parcel with the teal depot tape (matches the clerk's hand prop). */
  private makeParcel(materials: Materials): void {
    const group = new Group();
    group.name = 'carried-parcel';
    group.visible = false;
    group.add(new Mesh(carton(), materials.fromVertexColors('handheld:carton')));
    for (const mesh of group.children) {
      mesh.castShadow = true;
      // Like the body (initVariant): install the foreground depth graph before the warm-up compiles the parcel. setForeground
      // added it on the first played frame instead, so the depot pickup rebuilt the parcel's main and shadow graphs.
      useCourierDepth((mesh as Mesh).material as import('three').Material);
    }
    this.parcel = group;
    this.add(group);
  }
  /** Scene Lab guard (floating gear): for every visible mesh on the rig that the survivor GLB does not draw itself
   * (gear, accessories), the largest distance in cm from one of its vertices to the nearest posed body vertex. Held weapons
   * (hand sockets) and the separately gated headlamp/story props are skipped. Debug-only: walks posed vertices on the CPU. */
  looseAttachments(): { name: string; gapCm: number; at: number[] }[] {
    const character = this.characters.get(this.variant);
    if (!character || !this.visible) return [];
    this.updateMatrixWorld(true);
    const skip = new Set<import('three').Object3D>([
      character.rig.weaponSocketL,
      character.rig.weaponSocketR,
      ...character.headAccessories.values(),
      ...(character.storyProp ? [character.storyProp] : []),
    ]);
    const shown = (node: import('three').Object3D): boolean => {
      for (let n: import('three').Object3D | null = node; n; n = n.parent) {
        if (!n.visible || skip.has(n)) return false;
        if (n === this) return true;
      }
      return false;
    };
    const bodyPoints = [...character.body].filter(shown).flatMap(mesh => bodySurface(mesh));
    const report: { name: string; gapCm: number; at: number[] }[] = [];
    character.model.traverse(node => {
      if (!(node instanceof Mesh) || character.body.has(node) || !shown(node)) return;
      let gap = 0,
        at = [0, 0, 0],
        vertex = 0;
      // Gear shells are closed: their skin-side (inner) vertices lie on the skin by construction and carry `_inner` = 1 (written by the gear
      // build, assets/acc.courier-gear). The guard measures those, i.e. the gap between the gear and the skin, never a plate's outer face.
      // Meshes without `_inner` (other accessories) measure every vertex.
      const inner = node.geometry.getAttribute('_inner'),
        position = node.geometry.getAttribute('position');
      // Only drawn geometry counts: the tier gear is one mesh whose draw range grows per tier, so at tier 1-3 the
      // tier-4 goggle vertices exist in the buffer but are not drawn. Vertices are taken from the indexed triangles inside the
      // draw range; each one is labelled with the tier whose triangles first use it (tierTris, cumulative triangle ends).
      const index = node.geometry.getIndex(),
        range = node.geometry.drawRange,
        tierTris = node.userData.tierTris as number[] | undefined;
      const drawn = new Map<number, number>();
      if (index) {
        const from = Math.max(0, range.start),
          to = Math.min(index.count, range.start + (Number.isFinite(range.count) ? range.count : index.count));
        for (let k = from; k < to; k++) {
          const v = index.getX(k);
          if (!drawn.has(v)) drawn.set(v, tierTris ? tierTris.findIndex(end => k < end * 3) + 1 : 0);
        }
      } else for (let i = 0; i < position.count; i++) drawn.set(i, 0);
      const all = posedPoints(node, position.count),
        picks: number[] = [];
      for (const i of drawn.keys()) if (!inner || inner.getX(i) > 0.5) picks.push(i);
      picks.sort((a, b) => a - b);
      const stride = Math.max(1, Math.floor(picks.length / 300));
      for (let k = 0; k < picks.length; k += stride) {
        const p = all[picks[k]];
        let best = Infinity;
        for (const b of bodyPoints) best = Math.min(best, p.distanceToSquared(b));
        if (Math.sqrt(best) > gap) {
          gap = Math.sqrt(best);
          vertex = picks[k];
          at = p.toArray().map(v => Math.round(v * 1000) / 1000);
        }
      }
      if (!picks.length) return;
      const tier = drawn.get(vertex) ?? 0;
      report.push({
        name: `${node.parent?.name || node.name || 'mesh'}${tier ? `.t${tier}` : ''}`,
        gapCm: Math.round(gap * 1000) / 10,
        at: [...at, vertex],
      });
    });
    return report;
  }
  setBlood(coverage: number): void {
    for (const material of this.bloodMaterials) material.bloodCoverage.value = coverage;
  }
  /** `striking` snaps the body onto the attack direction (QA1-06: strikes read side-on when the
   * 6 rad/s locomotion turn lags a 0.27 s jab); locomotion keeps the bounded turn. */
  /** `spin` (radians) is a presentation-only turn on top of the tracked heading (bat roundhouse, 00 §6.2). */
  face(yaw: number, time: number, striking = false, frame?: Quaternion, spin = 0, snap = false): void {
    if (frame) {
      this.quaternion.copy(frame);
      this.facing = yaw;
      this.facingTime = time;
      this.turn = 0;
      return;
    }
    // Facing is tracked as a scalar heading. Reading it back from `rotation.y` (an XYZ Euler decomposed from the
    // slerped quaternion) wraps beyond +-90 deg, which made the turn rate flip sign and the courier wobble while walking
    // diagonally (walk micro-vibration).
    if (snap || this.facingTime < 0 || time < this.facingTime) this.facing = yaw;
    const dt = Math.max(0, time - this.facingTime);
    let delta = Math.atan2(Math.sin(yaw - this.facing), Math.cos(yaw - this.facing));
    if (!striking && Math.abs(delta) < 0.006) delta = 0;
    this.turn = Math.abs(delta) > 0.12 ? Math.sign(delta) : 0;
    const amount =
      Math.abs(delta) > 0 ? Math.min(1 - Math.exp(-(striking ? 60 : 24) * dt), ((striking ? 40 : 6) * dt) / Math.abs(delta)) : 1;
    this.facing += delta * amount;
    this.quaternion.setFromAxisAngle(this.facingAxis, this.facing + spin);
    this.facingTime = time;
  }
  aimGun(direction: { x: number; z: number }, elevation = 0, reach = 0.995, turnTorso = true, lateral = 0, hold?: LongGunHold): void {
    this.lookWeight = 0;
    const current=this.characters.get(this.variant);
    if(this.sight && !this.sight.melee && current?.grips && current.tierGear?.field){
      current.tierGear.field.mesh.visible=false;
      current.grips.right.visible=true;
      current.grips.left.visible=!!hold;
      if(hold) current.grips.left.position.fromArray(hold.support).multiplyScalar(hold.scale);
    }
    current?.aim.apply(direction, undefined, elevation, reach, turnTorso, lateral, hold);
    this.updateMatrixWorld(true);
  }
  private facing = 0;
  /** Rig node of the visible variant (kick trails follow the foot). */
  node(name: keyof LoadedCharacter['rig']) {
    return this.characters.get(this.variant)?.rig[name];
  }
  /** Conservative posed-body bounds for world UI, including the head and extended arms. */
  healthBarBounds(out: Box3): boolean {
    const character = this.characters.get(this.variant);
    if (!this.visible || !character?.model.visible) return false;
    out.makeEmpty();
    for (const name of ['head', 'hip', 'armL', 'armR', 'handL', 'handR', 'footL', 'footR'] as const)
      out.expandByPoint(character.rig[name].getWorldPosition(this.scratchA));
    out.expandByScalar(0.3);
    return true;
  }
  /** Sockets of the visible variant; undefined while the figure is (re)loading, e.g. during a level hand-over. */
  socket(side: 'LEFT' | 'RIGHT') {
    return this.characters.get(this.variant)?.sockets[side];
  }
  getState() {
    const character = this.characters.get(this.variant);
    return {
      visible: this.visible,
      storyPropVisible: character?.storyProp?.visible ?? false,
      supportHandGap: character?.aim.contactGap ?? 0,
      gunPose: character
        ? Object.fromEntries(
            ['armR', 'foreArmR', 'handR', 'armL', 'foreArmL', 'handL', 'weaponSocketL', 'weaponSocketR', 'torso', 'head'].map(name => [
              name,
              character.rig[name as keyof LoadedCharacter['rig']].getWorldPosition(new Vector3()).toArray(),
            ]),
          )
        : null,
      modelId: character?.assetId,
      gearMeshes:
        character?.tierGear && character.tierGear.mesh.geometry.drawRange.count > character.tierGear.end[0]
          ? [character.tierGear.mesh.name]
          : [],
      position: this.position.toArray(),
      orientation: this.quaternion.toArray(),
      yaw: this.facing,
      pelvis: character?.rig.hip.getWorldPosition(this.scratchA).toArray() ?? null,
      head: character?.rig.head.getWorldPosition(this.scratchA).toArray() ?? null,
      feet: character
        ? [character.rig.footL.getWorldPosition(this.scratchA).toArray(), character.rig.footR.getWorldPosition(this.scratchA).toArray()]
        : null,
      bloodCoverage: this.bloodMaterials[0]?.bloodCoverage.value ?? 0,
      variant: this.variant,
      gearTier: this.tier,
      animation: character?.animator.state,
      clip: character?.animator.clip,
      missingClips: character?.animator.missingClips ?? 0,
      footContacts: character?.animator.footContacts() ?? [],
      evaluations: character?.animator.evaluations ?? 0,
      skinned: this.skinActive,
      cpuMs: this.cpuMs,
      rideWeight: character?.animator.rideWeight ?? 0,
      sources: [...this.characters].map(([variant, c]) => ({ variant, source: c.source, reason: c.reason })),
    };
  }
  dispose(): void {
    void this.registry.dispose();
    for (const character of this.characters.values()) disposeCharacter(character.model);
    for (const release of this.textureReleases.splice(0)) release();
    this.textured.clear();
    this.parcel?.traverse(node => {
      if (node instanceof Mesh) node.geometry.dispose();
    });
    this.parcel = null;
    this.characters.clear();
    this.variantLoads.clear();
    this.prepareVariant = undefined;
    this.riders.clear();
    this.bloodMaterials.length = 0;
    this.clear();
  }
}
