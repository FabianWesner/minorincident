import { RiderAim } from './actions/RiderAim';
import { shotgunPump } from './actions/ShotgunPump';
import { actionDeadlines } from '../sim/combat/actionDeadlines';
import { combatMotion } from './characters/combat/CombatMotion';
import { assetView } from '../assets/viewTraits';
import { lightWick, emptyThrowHand, ActionProjectiles } from './actions/ActionProjectiles';
import { ActionPickups } from './actions/ActionPickups';
import { trailWriter } from './vfx/meleeTrail';
import { aimMotion, handling, raiseWeight } from './characters/motion/ranged';
import { gripTilt, holsters, torchGlowTexture } from './actionAppearance';
import { viewConfigOf } from '../presentation/levelPresentation';
import { useCourierDepth } from './characters/courierDepth';
import { courierGunHold, gunCarryElevation, gunHoldOffset, mountedGunHold } from './characters/GunAim';
import { meleeChains } from '../data/meleeCombos';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  type WebGPURenderer,
  type Material,
} from 'three/webgpu';
import { actionIconUrl } from '../assets/icons';
import { catalog, action, actionTraits } from '../data/actions/catalog';
import { lightPalette } from '../data/lights';
import { AssetRegistry, type PlaceholderLog } from './assets/registry';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { Materials } from './Materials';
import type { CharacterView } from './characters/CharacterView';
import type { PaletteMaterial } from './PaletteMaterial';
import type { ActionDef, Side } from '../data/actions/schema';
interface LoadedActionAsset {
  model: Object3D;
  source: 'glb' | 'placeholder';
  reason: string | null;
}
const sides = ['LEFT', 'RIGHT'] as const;
type Combat = NonNullable<SimWorld['systems']['combat']>;
/** Selected-side telegraph; fixed geometry buffers and reusable projectile meshes.
 * Ribbon buffer reuse is adapted from Bruno Trails.js (MIT); gameplay sockets/VFX/SFX come from ActionDef and combat events. */
export class ActionView extends Group {
  private readonly registry: AssetRegistry;
  private readonly placeholders: PlaceholderLog[] = [];
  private readonly assets = new Map<string, LoadedActionAsset>();
  private readonly heldMaterials = new Map<Material, Material>();
  private readonly bloodMaterials: PaletteMaterial[] = [];
  protected readonly held: Partial<Record<Side, { id: string; model: Object3D; holder: Group; tiltTick: number; pump?: ReturnType<typeof shotgunPump> }>> = {};
  /** Same drawn paving height field used by vehicles; sim support height is the fallback. */
  ground: ((x: number, z: number) => number | null) | null = null;
  private readonly pickupView: ActionPickups;
  private readonly geometry = new BufferGeometry();
  private readonly positions = new Float32Array(256 * 18);
  private readonly material = new MeshBasicNodeMaterial({ color: '#ffd166', depthWrite: false, side: DoubleSide });
  private readonly indicator = new Mesh(this.geometry, this.material);
  readonly rider = new RiderAim();
  private readonly flight = new ActionProjectiles(this);
  private readonly socketPosition = new Vector3();
  private readonly handPosition = new Vector3();
  private readonly gripPosition = new Vector3();
  private readonly trailGeometry = new BufferGeometry();
  private readonly trailPositions = new Float32Array(16 * 18);
  private readonly trailMaterial = new MeshBasicNodeMaterial({
    color: '#fff0ba',
    transparent: true,
    opacity: 0.75,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  private readonly drawTrail: ReturnType<typeof trailWriter>;
  private readonly trail = new Mesh(this.trailGeometry, this.trailMaterial);
  /** Roundhouse ribbon state: unwrapped bat-tip heading around the courier, sampled every frame. */
  private readonly arc = { id: -1, start: 0, angle: 0, raw: 0, inner: 0.5, outer: 1.2, y: 0.9, until: -1 };
  private readonly trailHistory = Array.from({ length: 16 }, () => ({ tick: -Infinity, tip: new Vector3(), grip: new Vector3() }));
  private trailCursor = 0;
  private trailTick = -1;
  private trailAttack = -1;
  private trailVertices = 0;
  private offset = 0;
  private maxHeight = 0;
  private cue: { origin: number[]; range: number; opacity: number } | null = null;
  private gunUntil = -1;
  private gunId = '';
  private gunSide: Side = 'LEFT';
  private readyTick = -1;
  private readonly gunDirection = { x: 1, z: 0 };
  private carryYaw = 0;
  private raiseId = -1;
  private raiseYaw = 0;
  /** Shot-time presentation intent (sim events can arrive between rendered frames). */
  aimGun(direction: { x: number; z: number }): void {
    this.gunSide = this.world.systems.combat!.runner.loadout.state.selectedSide;
    this.gunId = this.world.systems.combat!.runner.loadout.current(this.gunSide).id;
    Object.assign(this.gunDirection, direction);
    this.gunUntil = this.world.tick + 24;
  }
  muzzle(out: Vector3): Vector3 | null {
    const held = this.held[this.world.systems.combat?.runner.loadout.state.selectedSide ?? this.selected];
    const muzzle = held?.model.getObjectByName((held && actionTraits(held.id)?.view?.muzzleNode) ?? 'muzzle');
    if (!muzzle || !held?.holder.visible) return null;
    muzzle.updateWorldMatrix(true, false);
    return muzzle.getWorldPosition(out);
  }
  private selected: Side = 'LEFT';
  private shape = 'cone';
  /** The assault rifle's under-barrel torch, shown only while GameView's rifleTorch condition holds. */
  private rifleTorchOn = false;
  private readonly torchGeometries: BufferGeometry[] = [];
  private readonly torchGlowMaterials: SpriteMaterial[] = [];
  /** The yellow/cyan melee sector on the ground is not wanted in normal play; debug (?debug) or ?aimcone=1 brings it back. */
  showCone = false;
  private landing = { x: 0, z: 0 };
  constructor(
    private readonly world: SimWorld,
    private readonly character: CharacterView,
    private readonly materials: Materials,
    renderer: WebGPURenderer,
    private readonly stagedCourier: () => import('./levelView').StagedCourier | undefined,
  ) {
    super();
    this.pickupView = new ActionPickups(
      world,
      this,
      id => this.model(action(id)),
      (x, z) => this.ground?.(x, z) ?? null,
    );
    this.registry = new AssetRegistry(event => this.placeholders.push(event), { renderer, materials });
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setDrawRange(0, 0);
    this.indicator.frustumCulled = false;
    this.indicator.renderOrder = 2;
    this.add(this.indicator);
    this.drawTrail = trailWriter(this.trail, this.trailPositions);
    this.trailGeometry.setDrawRange(0, 0);
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 3;
    this.add(this.trail);
  }
  private readonly loading = new Map<string, Promise<void>>();
  /** Loads the carried actions, pickups on the ground and any weapons the mission grants later. */
  async init(): Promise<void> {
    const loadout = this.world.systems.combat?.runner.loadout,
      needed = new Set(['weapon.fists', 'weapon.kick', 'weapon.bat']);
    // The crash pickup is created on the first mission tick, after init scans
    // resident entities. Load its model before the loading draw.
    const opening = viewConfigOf(this.world).loading.openingPickup;
    if (opening) needed.add(opening);
    if (loadout) for (const side of sides) for (const slot of loadout.state[side].rack) needed.add(slot.id);
    for (const entity of this.world.entities.iterate())
      if (entity.pickup && 'actionId' in entity.pickup) needed.add(entity.pickup.actionId);
    // Weapons a level hands over later (fire axe, handgun, shotgun) must be loaded and warmed up too.
    for (const id of this.world.systems.combat?.withheld ?? []) needed.add(id);
    // Mission arsenal transactions are deferred until the player reaches a checkpoint. Load their view assets now,
    // while the level loading card is up; otherwise a later pickup builds held-weapon shaders during gameplay (rocket).
    for (const step of this.world.systems.missions?.def.steps ?? [])
      for (const action of step.onComplete ?? []) {
        if (action.kind === 'arsenal') for (const id of action.add) needed.add(id);
      }
    const defs = Object.values(catalog);
    await Promise.all(defs.filter(def => needed.has(def.id)).map(def => this.load(def)));
  }
  /** Prepare action models which a level will introduce after loading. */
  async prewarmActions(ids: readonly string[]): Promise<void> {
    await Promise.all(
      Object.values(catalog)
        .filter(def => ids.includes(def.id))
        .map(def => this.load(def)),
    );
  }
  /** Loading warm-up: a held-material clone of every loaded weapon not drawn now (rack weapons not in hand, issued guns)
   * at `at`, so their courier-fill materials compile behind the loading card instead of on the first equip. */
  prewarmHeld(at: Vector3): () => void {
    const group = new Group();
    group.name = 'held-weapon-prewarm';
    group.position.copy(at);
    const opening = viewConfigOf(this.world).loading.openingPickup;
    for (const asset of this.assets.values()) {
      const clone = asset.model.clone(true);
      clone.traverse(node => {
        if (node instanceof Mesh) {
          node.material = Array.isArray(node.material)
            ? node.material.map(m => this.heldMaterials.get(m) ?? m)
            : (this.heldMaterials.get(node.material) ?? node.material);
          node.userData.preRenderShared = true;
        }
      });
      // The torch's emissive lens and glow compile here too (drawn at `at` behind the opaque loading card).
      const torch = clone.getObjectByName('rifle-torch');
      if (torch) torch.visible = true;
      group.add(clone);
      // Ground models use the ordinary swatches, not the held courier materials. Every loaded weapon can lie on the
      // ground later (the opening pickup, L10's hunting rifle, drops): warm their swatch colours too, not only the opening one.
      group.add(asset.model.clone(true));
    }
    if (opening) {
      this.pickupView.prewarm(group);
    }
    if (!group.children.length) return () => {};
    this.add(group);
    group.updateMatrixWorld(true);
    return () => group.removeFromParent();
  }
  private load(def: (typeof catalog)[string]): Promise<void> {
    if (this.registry.definition(def.viewAssetId).nonModel) return Promise.resolve();
    let pending = this.loading.get(def.viewAssetId);
    if (!pending) {
      pending = this.registry.loadAsset(def.viewAssetId).then(model => this.register(def, model));
      this.loading.set(def.viewAssetId, pending);
    }
    return pending;
  }
  /** Model for an action, or null while it is still streaming in (the load is started on demand). */
  private model(def: (typeof catalog)[string]): Object3D | null {
    if (this.registry.definition(def.viewAssetId).nonModel) return null;
    const asset = this.assets.get(def.viewAssetId);
    if (asset) return asset.model;
    void this.load(def);
    return null;
  }
  /** The resting weapon alone, so a staged pickup can keep its interaction ring. */
  restingWeapon(id: number): Object3D | undefined {
    return this.pickupView.modelAt(id);
  }
  /** Another of this weapon, lying or in somebody's hands; null while it is still loading. */
  copyOf(id: string): Object3D | null {
    return this.model(action(id))?.clone(true) ?? null;
  }
  private register(def: (typeof catalog)[string], model: Object3D): void {
    if (this.assets.has(def.viewAssetId)) return;
    {
      model.traverse(node => {
        if (!(node instanceof Mesh)) return;
        // All weapons use the same shading and blood/depth controls. An identical swatch can share its graph;
        // per-asset names used to compile the same colors again for every checkpoint weapon.
        const remap = (source: Material): Material => {
          const { color, metalness, roughness } = source as import('three').MeshStandardMaterial;
          // Keep the authored sheen: metal reflects the environment, smooth paint/lacquer gets the specular highlight.
          return this.swatch(color, metalness >= 0.5 ? 2 : roughness < 0.5 ? 1 : 0);
        };
        node.material = Array.isArray(node.material) ? node.material.map(remap) : remap(node.material);
        node.castShadow = node.receiveShadow = true;
      });
      const grip = model.getObjectByName('grip')!;
      model.updateMatrixWorld(true);
      grip.getWorldPosition(this.gripPosition);
      model.position.sub(this.gripPosition);
      // A code-built torch child under the rifle's barrel near the
      // muzzle, so the asset GLB is never re-exported and both LODs get the same lamp. Gated by GameView's rifleTorch.
      if (def.view?.torch) this.attachRifleTorch(model);
      if (def.category === 'throwable') {
        const wick = model.getObjectByName('light:wick');
        if (wick) {
          const material = new SpriteMaterial({
            map: torchGlowTexture(), color: 0xff932d, transparent: true, depthWrite: false,
            blending: AdditiveBlending, toneMapped: false, fog: false,
          });
          this.torchGlowMaterials.push(material);
          const glow = new Sprite(material);
          glow.name = 'wick-glow';
          wick.add(glow);
          glow.scale.setScalar(0.26);
        }
      }
      const log = this.placeholders.find(e => e.id === def.viewAssetId);
      if (def.category === 'throwable' && !model.userData.placeholder)
        this.flight.thrown.register(this, def.viewAssetId, model, def.view?.heldScale ?? 1);
      this.assets.set(def.viewAssetId, { model, source: model.userData.placeholder ? 'placeholder' : 'glb', reason: log?.reason ?? null });
    }
  }
  /** The ground swatch material of a colour, registered with its held (courier-fill) counterpart. */
  private swatch(color: Color, surfaceClass = 0): PaletteMaterial {
    const material = this.materials.fromColor(`action:swatch:${surfaceClass}`, color);
    const heldMaterial = this.materials.fromColor('action-held:swatch', color, 0, false, surfaceClass);
    heldMaterial.movingFigure.value = 1;
    heldMaterial.heroFigure.value = 1;
    heldMaterial.userData.sharedPalette = true;
    // The courier's switchable depth before the loading warm-up compiles the held copy; applying it on attach
    // (CharacterView.setForeground) rebuilt the bat at the pickup (4 programs) and the fire axe at the start (7).
    useCourierDepth(heldMaterial);
    this.heldMaterials.set(material, heldMaterial);
    if (!this.bloodMaterials.includes(heldMaterial)) this.bloodMaterials.push(heldMaterial);
    material.userData.sharedPalette = true;
    if (!this.bloodMaterials.includes(material)) this.bloodMaterials.push(material);
    return material;
  }
  /** A small lamp housing under the barrel ahead of the handguard with an emissive warm-white lens (the beam colour),
   * a soft camera-facing glow sprite and a `torch-lens` node the light field aims its beam from. */
  private attachRifleTorch(model: Object3D): void {
    const torch = new Group();
    torch.name = 'rifle-torch';
    torch.visible = false;
    // The rifle is authored in metres, +X muzzle (assets/wpn.assault-rifle/build.py); the barrel line sits at y .267.
    const housing = new CylinderGeometry(0.03, 0.03, 0.095, 12).rotateZ(Math.PI / 2);
    // Housing and mount swatches get held counterparts like the rifle's own (a held rifle drew the ground swatch through
    // the courier's foreground slice, which rebuilt it in the first frame after a restore with the rifle in hand).
    const body = new Mesh(housing, this.swatch(new Color('#817b78')));
    body.position.set(0.327, 0.205, 0);
    const mountGeometry = new BoxGeometry(0.03, 0.045, 0.023);
    const mount = new Mesh(mountGeometry, this.swatch(new Color('#5b4f5c')));
    mount.position.set(0.318, 0.232, 0);
    const lensMaterial = this.materials.fromColor('rifle-torch:lens', new Color(lightPalette.light_led_white), 0.8);
    const lensHeld = this.materials.fromColor('rifle-torch:lens-held', new Color(lightPalette.light_led_white), 0.8);
    lensHeld.movingFigure.value = 1;
    lensHeld.heroFigure.value = 1;
    lensHeld.userData.sharedPalette = true;
    useCourierDepth(lensHeld);
    this.heldMaterials.set(lensMaterial, lensHeld);
    const lensGeometry = new CylinderGeometry(0.024, 0.024, 0.005, 12).rotateZ(Math.PI / 2);
    const lens = new Mesh(lensGeometry, lensMaterial);
    lens.position.set(0.377, 0.205, 0);
    const glowMaterial = new SpriteMaterial({
      map: torchGlowTexture(),
      color: lightPalette.light_led_white,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    const glow = new Sprite(glowMaterial);
    glow.name = 'torch-glow';
    glow.position.set(0.381, 0.205, 0);
    glow.scale.setScalar(0.32);
    const node = new Object3D();
    node.name = 'torch-lens';
    node.position.set(0.38, 0.205, 0);
    torch.add(body, mount, lens, glow, node);
    torch.traverse(part => {
      if (part instanceof Mesh) part.castShadow = true;
    });
    this.torchGeometries.push(housing, mountGeometry, lensGeometry);
    this.torchGlowMaterials.push(glowMaterial);
    model.add(torch);
  }
  /** Show or hide the rifle's torch on every drawn held clone (GameView owns the condition). */
  showRifleTorch(on: boolean): void {
    if (this.rifleTorchOn === on) return;
    this.rifleTorchOn = on;
    for (const side of sides) this.applyRifleTorch(this.held[side]);
  }
  private applyRifleTorch(held?: { id: string; model: Object3D }): void {
    const torch = held && actionTraits(held.id)?.view?.torch ? held.model.getObjectByName('rifle-torch') : null;
    if (torch) torch.visible = this.rifleTorchOn;
  }
  /** World lens position and the drawn barrel heading for the torch beam; false while the rifle is not in hand. */
  rifleTorchBeam(lens: Vector3, aim: Vector2): boolean {
    const held = this.held[this.world.systems.combat?.runner.loadout.state.selectedSide ?? this.selected];
    const torch = held?.holder.visible ? held.model.getObjectByName('rifle-torch') : null;
    if (!torch?.visible) return false;
    const node = torch.getObjectByName('torch-lens');
    if (!node) return false;
    node.updateWorldMatrix(true, false);
    lens.setFromMatrixPosition(node.matrixWorld);
    aim.set(node.matrixWorld.elements[0], node.matrixWorld.elements[2]).normalize();
    return true;
  }
  /** Six vertices form a thick ribbon segment; all buffers are allocated once. */
  private segment(ax: number, ay: number, az: number, bx: number, by: number, bz: number, width = 0.035): void {
    this.maxHeight = Math.max(this.maxHeight, ay, by);
    const dx = bx - ax,
      dz = bz - az,
      length = Math.hypot(dx, dz) || 1;
    const x = (-dz / length) * width,
      z = (dx / length) * width;
    if (this.offset + 18 > this.positions.length) return;
    const p = this.positions;
    let i = this.offset;
    p[i++] = ax + x;
    p[i++] = ay;
    p[i++] = az + z;
    p[i++] = ax - x;
    p[i++] = ay;
    p[i++] = az - z;
    p[i++] = bx + x;
    p[i++] = by;
    p[i++] = bz + z;
    p[i++] = bx + x;
    p[i++] = by;
    p[i++] = bz + z;
    p[i++] = ax - x;
    p[i++] = ay;
    p[i++] = az - z;
    p[i++] = bx - x;
    p[i++] = by;
    p[i++] = bz - z;
    this.offset = i;
  }
  private circle(x: number, z: number, radius: number, from = 0, angle = Math.PI * 2): void {
    for (let i = 0; i < 48; i++) {
      const a = from + (angle * i) / 48,
        b = from + (angle * (i + 1)) / 48;
      this.segment(x + Math.cos(a) * radius, 0.04, z + Math.sin(a) * radius, x + Math.cos(b) * radius, 0.04, z + Math.sin(b) * radius);
    }
  }
  private surfaceHeight(x: number, z: number): number {
    return this.ground?.(x, z) ?? this.world.systems.districts?.groundHeight(x, z) ?? this.world.systems.districts?.pavingHeight(x, z) ?? 0;
  }
  private surfaceCircle(x: number, z: number, radius: number): void {
    for (let i = 0; i < 48; i++) {
      const a = (i * Math.PI) / 24,
        b = ((i + 1) * Math.PI) / 24;
      const ax = x + Math.cos(a) * radius,
        az = z + Math.sin(a) * radius;
      const bx = x + Math.cos(b) * radius,
        bz = z + Math.sin(b) * radius;
      this.segment(ax, this.surfaceHeight(ax, az) + 0.035, az, bx, this.surfaceHeight(bx, bz) + 0.035, bz, 0.018);
    }
  }
  /** Rig node a non-selected weapon rides on: melee on the back, guns on the hip. */
  private holsterMount(category: string): Object3D | null {
    if (category !== 'melee' && category !== 'ranged') return null;
    return this.character.node(category === 'ranged' ? 'hip' : 'torso') ?? null;
  }
  update(): void {
    this.pickupView.update();
    const combat = this.world.systems.combat,
      player = this.world.entities.get(1);
    if (!combat || !player) return;
    if (!player.weapons) {
      this.flight.update(undefined, this.world.tick);
      for (const held of Object.values(this.held)) held.holder.removeFromParent();
      this.offset = 0;
      this.geometry.setDrawRange(0, 0);
      this.trailGeometry.setDrawRange(0, 0);
      return;
    }
    const loadout = combat.runner.loadout;
    // Weapons stay stowed for the entire forced-crash ending.
    const animation = player.survivor?.animation;
    const crash = this.stagedCourier();
    const scriptedEnding = !!crash?.stowed;
    const downed =
      player.health.current <= 0 ||
      (!!player.survivor?.knockdown && this.world.tick < player.survivor.knockdown.until) ||
      !!crash?.downed ||
      ['knockdown', 'get-up', 'die'].includes(String(animation)) ||
      ['crawl', 'get-up-prone'].includes(String(player.survivor?.scriptedClip)) ||
      scriptedEnding;
    // Draw the selected weapon in the dominant hand and hide the other slot.
    const selectedSide = loadout.state.selectedSide, selectedId = loadout.current(selectedSide).id;
    if (!player.riding && this.rider.queued) this.aimGun(this.rider.queued);
    const def = action(selectedId), gun = def.category === 'ranged';
    const aiming = !downed && !player.riding && gun && selectedSide === this.gunSide && selectedId === this.gunId && this.world.tick <= this.gunUntil;
    if (this.held[selectedSide]?.id !== selectedId || selectedSide !== this.selected) {
      this.readyTick = -1;
      if (!aiming) this.gunUntil = -1;
    }
    // Manned minigun: both hands on the spade grips, facing the aim; the carried weapon is not drawn (holders hidden below).
    const gunner = !!this.world.systems.mountedGun?.mounted && player.health.current > 0;
    const rideFire = !downed && !gunner && !!player.riding && !!def.motorbike;
    this.rider.pose(this.character, this.world.tick, selectedId, rideFire, combat.runner.running[selectedSide]);
    if (gunner) {
      this.readyTick = -1;
      this.gunUntil = -1;
      this.character.aimGun(this.world.systems.mountedGun!.aim, 0, 0.995, true, 0, mountedGunHold);
    } else if (gun && !downed && !player.riding && this.character.rideWeight === 0)
      this.aimCarriedGun(combat, selectedSide, selectedId, aiming, player.passengerOf !== undefined ? this.rider.pitch : 0);
    this.updateHeld(combat, player, selectedSide, scriptedEnding, downed, gunner, aiming);
    if (this.rider.queued) this.rider.release(this.muzzle(this.socketPosition));
    this.drawIndicator(combat, player, downed, aiming);
    this.updateProjectiles(combat);
    this.updateTrail();
  }
  /** The carried gun: raise, aim easing, recoil and the carry pose. */
  private aimCarriedGun(combat: Combat, selectedSide: Side, selectedId: string, aiming: boolean, hatchPitch: number): void {
    const age = this.gunUntil < 0 ? Infinity : this.world.tick - (this.gunUntil - 24);
    const input = this.world.inputFrame;
    const fire = selectedSide === 'LEFT' ? input.left : input.right;
    const aimingInput =
      !!input.aim && (!!input.pointerTarget || input.aimSource === 'keyboard' || input.aimSource === 'touch' || fire.down || fire.held);
    const dt = this.readyTick < 0 || this.world.tick < this.readyTick ? 1 / 60 : Math.max(0, this.world.tick - this.readyTick) / 60;
    this.readyTick = this.world.tick;
    if (aimingInput && input.aim && age !== 0) {
      const yaw = Math.atan2(this.gunDirection.z, this.gunDirection.x);
      const delta = Math.atan2(Math.sin(Math.atan2(input.aim.z, input.aim.x) - yaw), Math.cos(Math.atan2(input.aim.z, input.aim.x) - yaw));
      const next = yaw + delta * (1 - Math.exp(-18 * dt));
      this.gunDirection.x = Math.cos(next);
      this.gunDirection.z = Math.sin(next);
    }
    const pending = combat.runner.running[selectedSide];
    const raising = pending?.def.category === 'ranged' && !pending.resolved;
    const sight = this.character.sight;
    const weight = sight ? 1 : raiseWeight(age, aiming, combat.runner.gunReady.ticks, raising ? pending : undefined, this.world.tick);
    if (raising) Object.assign(this.gunDirection, pending.aim);
    const direction = this.handPosition.set(1, 0, 0).applyQuaternion(this.character.quaternion);
    if (raising && pending.id !== this.raiseId) {
      this.raiseId = pending.id;
      this.raiseYaw = this.carryYaw;
    }
    const facing = raising ? this.raiseYaw : Math.atan2(direction.z, direction.x),
      target = Math.atan2(this.gunDirection.z, this.gunDirection.x);
    const heading = sight?.heading ?? facing + Math.atan2(Math.sin(target - facing), Math.cos(target - facing)) * weight;
    this.carryYaw = heading;
    direction.set(Math.cos(heading), 0, Math.sin(heading));
    const asset = action(selectedId).viewAssetId;
    const aim = aimMotion(selectedId, age, weight, gunCarryElevation(asset));
    const hold = (sight ? assetView(asset)?.eyeHold : undefined) ?? courierGunHold(asset, !!sight, weight);
    const reloadLeft = combat.runner.loadout.current(selectedSide).reloadUntil - this.world.tick;
    const pump = action(selectedId).sound?.pumpAfterS;
    const clock = pump && age < 42 ? actionDeadlines(this.world, 1)?.actions.find(a => a.side === selectedSide && a.actionId === selectedId) : undefined;
    const cycleAge = clock?.pumpAt ? this.world.tick - clock.pumpAt + 27 : age;
    const cycle = handling(selectedId, cycleAge, reloadLeft, Math.ceil(action(selectedId).reloadTime * 60), hold);
    this.held[selectedSide]?.pump?.move(cycle.pumpTravel);
    this.character.aimGun(
      direction,
      aim.elevation + cycle.pitch + (sight ? -sight.pitch : aiming ? hatchPitch * weight : 0),
      aim.reach - cycle.tuck,
      weight > 0.001,
      gunHoldOffset(asset),
      cycle.grip,
    );
  }
  /** Selected weapon in the hand, the other slot holstered (or hidden while downed, riding, gunning or in the ending). */
  private updateHeld(
    combat: Combat,
    player: EntitySnapshot,
    selectedSide: Side,
    scriptedEnding: boolean,
    downed: boolean,
    gunner: boolean,
    aiming: boolean,
  ): void {
    const loadout = combat.runner.loadout;
    const striking = Object.keys(combat.runner.running).length > 0 || player.survivor?.animation === 'rack-grab';
    for (const side of sides) {
      const def = action(loadout.current(side).id);
      let held = this.held[side];
      if (held?.id !== def.id) {
        const model = this.model(def);
        if (!model) {
          if (held) held.holder.visible = false;
          continue;
        }
        held?.pump?.dispose();
        held?.holder.removeFromParent();
        const clone = model.clone(true),
          holder = new Group();
        // Pickups keep the ordinary world materials; only carried instances receive the courier fill.
        clone.traverse(node => {
          if (node instanceof Mesh)
            node.material = Array.isArray(node.material)
              ? node.material.map(m => this.heldMaterials.get(m) ?? m)
              : (this.heldMaterials.get(node.material) ?? node.material);
        });
        const pump = assetView(def.viewAssetId)?.courierHold?.pumpStroke ? shotgunPump(clone) : undefined;
        holder.add(clone);
        held = { id: def.id, model: clone, holder, tiltTick: -1, pump };
        this.held[side] = held;
        this.applyRifleTorch(held);
      }
      if (def.category === 'throwable' && def.effect?.kind === 'fire') lightWick(held.model, this.world.tick);
      const prop =
        def.category === 'melee' || def.category === 'ranged' || (def.category === 'throwable' && held.model.userData.placeholder !== true);
      const inHand = side === selectedSide,
        endingAxe = scriptedEnding && !!def.view?.endingHolster && inHand,
        mount = endingAxe
          ? this.holsterMount('melee')
          : inHand
            ? (this.character.socket('RIGHT')?.socket ?? null)
            : this.holsterMount(def.category);
      if (mount && held.holder.parent !== mount) mount.add(held.holder);
      const pose = endingAxe ? holsters.back : inHand ? null : holsters[def.category === 'ranged' ? 'hip' : 'back'];
      if (pose) {
        held.tiltTick = -1;
        held.holder.rotation.set(pose.rot[0], pose.rot[1], pose.rot[2]);
        held.holder.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
      } else {
        const resting = !striking && !aiming && def.category === 'melee';
        // Roll the tool about its grip so the cutting face clears the sight line.
        const firstPerson = this.character.sight?.melee;
        const roll = def.view?.firstPersonRoll ?? 0.22;
        const tilt = gripTilt(held.holder.rotation.z, held.tiltTick, this.world.tick, resting, firstPerson ? -0.32 : undefined);
        if (firstPerson) held.holder.rotation.set(roll, 0, tilt, 'ZXY');
        else held.holder.rotation.set(0, 0, tilt, 'XYZ');
        held.tiltTick = this.world.tick;
        held.holder.position.set(0, 0, 0);
      }
      const eye = this.character.sight ? assetView(def.viewAssetId) : undefined;
      const scale = eye?.eyeScale ?? eye?.eyeHold?.scale ?? courierGunHold(def.viewAssetId, !!eye)?.scale ?? def.view?.heldScale ?? 1;
      held.holder.scale.setScalar(inHand ? scale : 1);
      held.holder.visible =
        !scriptedEnding &&
        !downed &&
        !gunner &&
        inHand &&
        !!mount &&
        prop &&
        (player.riding ? this.rider.visible : this.character.rideWeight === 0) &&
        !(def.category === 'throwable' && emptyThrowHand(player.survivor?.attack, def.id, this.world.tick)) &&
        !def.bareHands &&
        !def.kick &&
        !(held.model.userData.placeholder === true && def.category === 'ability');
    }
  }
  /** The selected action's aim indicator (gun line, melee cone, throw arc or range circle). */
  private drawIndicator(combat: Combat, player: EntitySnapshot, downed: boolean, aiming: boolean): void {
    const loadout = combat.runner.loadout;
    this.selected = loadout.state.selectedSide;
    const state = loadout.state[this.selected],
      def = loadout.definition(loadout.current(this.selected).id),
      origin = player.transform;
    this.cue = null;
    this.shape = def.aimIndicator;
    this.offset = 0;
    this.maxHeight = 0;
    this.material.color.set(def.category === 'throwable' ? '#ffd166' : this.selected === 'LEFT' ? '#ffd166' : '#44ffe0');
    this.material.transparent = true;
    this.material.opacity = def.aimIndicator === 'line' ? 0.18 * Math.max(0, (this.gunUntil - this.world.tick) / 24) : 1;
    // A swing commits its direction and combo reach at startup. Keep the
    // visible cone on that committed strike while the cursor moves through
    // windup/recovery; a live cursor cone can promise hits behind the swing.
    const swing = combat.runner.running[this.selected];
    const meleeSwing = swing?.def.category === 'melee' ? swing : undefined;
    const aim = meleeSwing?.aim ?? state.aim,
      indicator = meleeSwing?.def ?? def;
    const angle = Math.atan2(aim.z, aim.x),
      halfArc = (indicator.arc * Math.PI) / 360;
    if (def.aimIndicator === 'line') {
      const muzzle = aiming ? this.muzzle(this.socketPosition) : null;
      if (muzzle) {
        const range = combat.query.clearDistance(muzzle, this.gunDirection, Math.min(4, def.range));
        this.cue = { origin: muzzle.toArray(), range, opacity: this.material.opacity };
        // Short, tapered and translucent; occlusion uses the same walls/fences as hitscan.
        for (let i = 0; i < 8; i++) {
          const a = (range * i) / 8,
            b = (range * (i + 1)) / 8;
          this.segment(
            muzzle.x + this.gunDirection.x * a,
            muzzle.y,
            muzzle.z + this.gunDirection.z * a,
            muzzle.x + this.gunDirection.x * b,
            muzzle.y,
            muzzle.z + this.gunDirection.z * b,
            0.012 * (1 - i / 8),
          );
        }
      }
    } else if (def.aimIndicator === 'cone') {
      if (this.showCone) this.circle(origin.x, origin.z, indicator.range, angle - halfArc, halfArc * 2);
      if (this.showCone)
        for (let sign = -1; sign <= 1; sign += 2) {
          const edge = halfArc * sign;
          this.segment(
            origin.x,
            0.04,
            origin.z,
            origin.x + Math.cos(angle + edge) * indicator.range,
            0.04,
            origin.z + Math.sin(angle + edge) * indicator.range,
          );
        }
    } else if (def.aimIndicator === 'arc') this.drawThrowArc(combat, player, def, state, aim, downed);
    else this.circle(origin.x, origin.z, def.range);
  }
  private drawThrowArc(
    combat: Combat,
    player: EntitySnapshot,
    def: ReturnType<Combat['runner']['loadout']['definition']>,
    state: Combat['runner']['loadout']['state'][Side],
    aim: { x: number; z: number },
    downed: boolean,
  ): void {
    const origin = player.transform;
    const frame = this.world.inputFrame,
      fire = this.selected === 'LEFT' ? frame.left : frame.right;
    const aimingThrow =
      !downed &&
      !player.riding &&
      player.health.current > 0 &&
      !!frame.aim &&
      (!!frame.pointerTarget ||
        frame.aimSource === 'pointer' ||
        frame.aimSource === 'keyboard' ||
        frame.aimSource === 'touch' ||
        fire.down ||
        fire.held ||
        frame.mouseAttack);
    if (aimingThrow) {
      const dx = state.aimPoint ? state.aimPoint.x - origin.x : aim.x * def.range,
        dz = state.aimPoint ? state.aimPoint.z - origin.z : aim.z * def.range;
      const distance = Math.hypot(dx, dz),
        scale = distance > def.range ? def.range / distance : 1;
      this.landing.x = origin.x + dx * scale;
      this.landing.z = origin.z + dz * scale;
      const time = Math.hypot(this.landing.x - origin.x, this.landing.z - origin.z) / (def.projectile?.speed ?? 12);
      const gravityHeight = 0.5 * (def.projectile?.gravity ?? 9.81) * time * time;
      for (let i = 0; i < 32; i += 2) {
        const a = i / 32,
          b = (i + 1) / 32;
        const ax = origin.x + dx * scale * a,
          az = origin.z + dz * scale * a;
        const bx = origin.x + dx * scale * b,
          bz = origin.z + dz * scale * b;
        const ay = (origin.y + gravityHeight * a) * (1 - a),
          by = (origin.y + gravityHeight * b) * (1 - b);
        const length = Math.hypot(bx - ax, bz - az),
          direction = { x: (bx - ax) / (length || 1), y: (by - ay) / (length || 1), z: (bz - az) / (length || 1) };
        const clear = Math.min(
          combat.query.clearDistance({ x: ax, y: ay, z: az }, direction, length),
          this.world.systems.destruction?.trace({ x: ax, y: ay, z: az }, direction, length)?.distance ?? length,
        );
        const f = length ? Math.min(1, clear / length) : 1;
        if (f > 0) this.segment(ax, ay, az, ax + (bx - ax) * f, ay + (by - ay) * f, az + (bz - az) * f, 0.018);
        if (clear < length - 1e-5) break;
      }
      this.surfaceCircle(this.landing.x, this.landing.z, def.splash?.radius ?? def.effect?.radius ?? 1);
    }
  }
  private updateProjectiles(combat: Combat): void {
    // Persistent zone silhouettes; hot fire, smoke, lure and shield share their authored radius.
    for (const zone of combat.effects.zones) this.circle(zone.x, zone.z, zone.radius);
    this.geometry.setDrawRange(0, this.offset / 3);
    this.geometry.getAttribute('position').needsUpdate = true;
    for (const { attack } of combat.projectiles)
      if (attack.sourceId !== 1 && attack.def.category === 'throwable') this.model(attack.def);
    this.flight.update(combat.projectiles, this.world.tick, this.character.socket('RIGHT')?.socket, combatMotion.get(this.world)?.palms);
  }
  /** Short ribbon from actual authored weapon-tip history, including overhead planes. */
  private updateTrail(): void {
    // Weapon swings trail from grip to tip; unarmed kicks (QA1-06) trail the striking foot so they read at distance.
    const kick = (a: { def: ActionDef; combo: number }) =>
      !!a.def.kick || (!!a.def.bareHands && /kick/.test(meleeChains[a.def.id]?.[a.combo] ?? ''));
    const attack = Object.values(this.world.systems.combat!.runner.running).find(
      a => a.def.category === 'melee' && ((!a.def.bareHands && !a.def.kick) || kick(a)),
    );
    const tick = this.world.tick;
    if (attack && attack.id !== this.trailAttack) {
      this.trailAttack = attack.id;
      for (const point of this.trailHistory) point.tick = -Infinity;
    }
    if (attack?.style === 'roundhouse' || this.arc.until > tick) {
      this.updateArc(attack, tick);
      return;
    }
    if (attack && tick !== this.trailTick && tick >= attack.activeAt - 3 && tick < attack.recoveryAt + 8) {
      const model = this.held[attack.side]?.model,
        foot = kick(attack),
        tip = foot ? this.character.node('footR') : model?.getObjectByName('tip'),
        grip = foot ? this.character.node('shinR') : model?.getObjectByName('grip');
      if (tip && grip) {
        this.character.updateMatrixWorld(true);
        const point = this.trailHistory[this.trailCursor++ % 16];
        point.tick = tick;
        tip.getWorldPosition(point.tip);
        grip.getWorldPosition(point.grip);
      }
    }
    this.trailTick = tick;
    this.trailVertices = 0;
    let previous: ActionView['trailHistory'][number] | undefined;
    for (let i = 0; i < 16; i++) {
      const point = this.trailHistory[(this.trailCursor + i) % 16];
      if (tick - point.tick > 9) continue;
      if (previous) {
        const fraction = 0.5 + 0.45 * Math.min(1, (tick - previous.tick) / 9);
        this.handPosition.lerpVectors(previous.grip, previous.tip, fraction);
        this.gripPosition.lerpVectors(point.grip, point.tip, fraction);
        for (const vertex of [this.handPosition, previous.tip, point.tip, this.handPosition, point.tip, this.gripPosition]) {
          vertex.toArray(this.trailPositions, this.trailVertices * 3);
          this.trailVertices++;
        }
      }
      previous = point;
    }
    this.drawTrail(this.trailVertices);
  }
  /** Bat roundhouse (00 §6.2): one wide, smooth ribbon that follows the bat tip round the courier through the spin,
   * tapering at its tail and fading out over a few ticks of the follow-through. */
  private updateArc(
    attack: { id: number; side: 'LEFT' | 'RIGHT'; activeAt: number; recoveryAt: number; style?: 'roundhouse' } | undefined,
    tick: number,
  ): void {
    const arc = this.arc,
      origin = this.character.position,
      tip = attack && this.held[attack.side]?.model.getObjectByName('tip'),
      grip = attack && this.held[attack.side]?.model.getObjectByName('grip');
    this.trailVertices = 0;
    if (attack?.style === 'roundhouse' && tip && grip && tick >= attack.activeAt - 1 && tick < attack.recoveryAt + 2) {
      this.character.updateMatrixWorld(true);
      tip.getWorldPosition(this.handPosition);
      grip.getWorldPosition(this.gripPosition);
      const raw = Math.atan2(this.handPosition.z - origin.z, this.handPosition.x - origin.x);
      if (arc.id !== attack.id) {
        arc.id = attack.id;
        arc.start = arc.angle = arc.raw = raw;
      }
      arc.angle += Math.atan2(Math.sin(raw - arc.raw), Math.cos(raw - arc.raw));
      arc.raw = raw;
      arc.outer = Math.max(1.3, Math.hypot(this.handPosition.x - origin.x, this.handPosition.z - origin.z) * 1.15);
      arc.inner = Math.max(0.35, Math.min(arc.outer - 0.35, Math.hypot(this.gripPosition.x - origin.x, this.gripPosition.z - origin.z)));
      arc.y = this.handPosition.y * 0.6 + this.gripPosition.y * 0.4;
      arc.until = attack.recoveryAt + 8;
    }
    const fade = arc.id === attack?.id && tick < (attack?.recoveryAt ?? 0) + 2 ? 1 : Math.max(0, (arc.until - tick) / 6);
    // The sweep turns clockwise from above (atan2 falls), so the tail lies at larger angles than the head.
    const span = Math.min(Math.abs(arc.angle - arc.start), Math.PI * 1.75) * fade,
      sign = arc.angle < arc.start ? 1 : -1,
      n = 15;
    if (span > 0.05)
      for (let i = 0; i < n; i++) {
        const a = arc.angle + (sign * span * i) / n,
          b = arc.angle + (sign * span * (i + 1)) / n;
        const ta = 1 - i / n,
          tb = 1 - (i + 1) / n,
          ia = arc.outer - (arc.outer - arc.inner) * ta,
          ib = arc.outer - (arc.outer - arc.inner) * tb;
        const ox = origin.x,
          oz = origin.z,
          y = arc.y;
        const quad = [
          [ox + Math.cos(a) * ia, y, oz + Math.sin(a) * ia],
          [ox + Math.cos(a) * arc.outer, y, oz + Math.sin(a) * arc.outer],
          [ox + Math.cos(b) * arc.outer, y, oz + Math.sin(b) * arc.outer],
          [ox + Math.cos(a) * ia, y, oz + Math.sin(a) * ia],
          [ox + Math.cos(b) * arc.outer, y, oz + Math.sin(b) * arc.outer],
          [ox + Math.cos(b) * ib, y, oz + Math.sin(b) * ib],
        ];
        for (const v of quad) {
          this.trailPositions.set(v, this.trailVertices * 3);
          this.trailVertices++;
        }
      }
    this.trailTick = tick;
    this.drawTrail(this.trailVertices, true);
  }
  setBlood(coverage: number): void {
    for (const material of this.bloodMaterials) material.bloodCoverage.value = coverage;
  }
  /** Scene Lab checks the visible gun in every state, including low ready. */
  gunMeshes(): { entity: number; geometry: import('three').BufferGeometry; matrix: import('three').Matrix4 }[] {
    const held = this.held[this.selected],
      result: { entity: number; geometry: import('three').BufferGeometry; matrix: import('three').Matrix4 }[] = [];
    if (!held?.holder.visible || action(held.id).category !== 'ranged') return result;
    held.model.updateWorldMatrix(true, true);
    held.model.traverse(node => {
      if (!(node instanceof Mesh)) return;
      // A gated attachment (the rifle torch, off outside its condition) is not part of the drawn gun.
      for (let parent = node.parent; parent && parent !== held.model; parent = parent.parent) if (!parent.visible) return;
      result.push({ entity: 1, geometry: node.geometry, matrix: node.matrixWorld });
    });
    return result;
  }
  getState() {
    this.character.updateMatrixWorld(true);
    const attachments = (['LEFT', 'RIGHT'] as const).map(side => {
      const nodes = this.character.socket('RIGHT'),
        held = this.held[side];
      if (!nodes)
        return {
          side,
          actionId: held?.id,
          visible: false,
          iconUrl: null,
          socket: null,
          holstered: false,
          handDistance: 0,
          gripDistance: 0,
          attached: false,
          source: undefined,
          sockets: [] as string[],
        };
      nodes.socket.getWorldPosition(this.socketPosition);
      nodes.hand.getWorldPosition(this.handPosition);
      held?.model.getObjectByName('grip')?.getWorldPosition(this.gripPosition);
      const def = held && action(held.id),
        asset = def && this.assets.get(def.viewAssetId);
      return {
        side,
        actionId: held?.id,
        visible: held?.holder.visible ?? false,
        iconUrl: def ? actionIconUrl(def.iconId) : null,
        barrel: held ? new Vector3(1, 0, 0).transformDirection(held.model.matrixWorld).toArray() : null,
        up: held ? new Vector3(0, 1, 0).transformDirection(held.model.matrixWorld).toArray() : null,
        muzzle: held?.model.getObjectByName('muzzle')?.getWorldPosition(new Vector3()).toArray() ?? null,
        socket: nodes.socket.name,
        holstered: side !== this.selected,
        handDistance: side === this.selected ? this.socketPosition.distanceTo(this.handPosition) : 0,
        gripDistance: side === this.selected ? this.gripPosition.distanceTo(this.socketPosition) : 0,
        attached: !!held?.holder.parent,
        source: asset?.source,
        sockets: def ? ['grip', def.category === 'ranged' ? 'muzzle' : 'tip'].filter(name => held?.model.getObjectByName(name)) : [],
      };
    });
    return {
      aimCue: this.cue, pickupMarkers: this.pickupView.diagnostics(),
      targetMarker: null,
      trailVertices: this.trailVertices,
      bloodCoverage: this.bloodMaterials[0]?.bloodCoverage.value ?? 0,
      indicator: {
        selectedSide: this.selected,
        shape: this.shape,
        visibleSides: [this.selected],
        vertices: this.offset / 3,
        maxHeight: this.maxHeight,
        landing: { ...this.landing },
      },
      attachments,
      placeholders: this.placeholders,
    };
  }
  dispose(): void {
    for (const held of Object.values(this.held)) {
      held.pump?.dispose();
      held.holder.removeFromParent();
    }
    void this.registry.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.trailGeometry.dispose();
    this.trailMaterial.dispose();
    this.flight.dispose();
    this.pickupView.dispose();
    for (const geometry of this.torchGeometries) geometry.dispose();
    for (const material of this.torchGlowMaterials) material.dispose();
    this.clear();
  }
}
