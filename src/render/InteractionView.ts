import { groundDepth, groundLayers } from './GroundLayers';
import { interactionPromptPosition, type PromptRect } from '../ui/promptPosition';
export { interactionPromptPosition } from '../ui/promptPosition';
import { isRingedInteraction, gateIsCurrent } from '../sim/missions/interaction';
import { devicePrompt } from '../ui/devicePrompt';
// Adapted from Bruno Simon InteractivePoints.js / RayCursor.js (MIT):
// highlighted active point above geometry, range-based reveal, separate presentation state.
import { PaletteMaterial } from './PaletteMaterial';
import { modelLod } from './lodPolicy';
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  Vector3,
  type Camera,
  type Object3D,
  type BufferGeometry,
  type Material,
} from 'three/webgpu';
import { fract, normalWorld, positionWorld, uv, vec2, vec4 } from 'three/tsl';
import type { View } from './View';
import type { AssetQuality } from '../assets/types';
import { staticBatch } from './assets/staticBatch';
import { AssetRegistry } from './assets/registry';
import type { SimWorld } from '../sim/root/SimWorld';

import { isDoor } from '../sim/interact/Interactables';
import type { EntitySnapshot } from '../sim/world/types';
import type { Materials } from './Materials';
import './interaction.css';
import { presentationOf, viewConfigOf } from '../presentation/levelPresentation';
import { EntityCache } from './EntityCache';
import { worldFlag } from '../sim/level/worldFlags';
import { assetView } from '../assets/viewTraits';
import { actionTraits } from '../data/actions/catalog';
const assetIds: Record<string, string> = {
  'hazard.propane': 'haz.propane-tank',
  'hazard.barrel': 'haz.propane-tank',
  'hazard.gas-can': 'haz.gas-can',
  'hazard.extinguisher': 'prop.fire-extinguisher',
  'hazard.car-alarm': 'haz.car-alarm',
  'hazard.fuse-box': 'haz.fuse-box',
  'prop.fence': 'prop.picket-fence',
  'prop.barricade': 'prop.barricade',
  'prop.cone': 'prop.traffic-cone',
  'prop.trash-can': 'prop.trash-bin',
  'prop.mailbox': 'prop.mailbox-blue',
  'pickup.medkit': 'pick.medkit',
  'pickup.soda': 'pick.soda',
  'pickup.energy-drink': 'pick.energy-drink',
  'device.radio': 'util.radio',
};
/** Ground rings are reserved for the currently active mission interaction (the mission's descriptor decides). */
export function isMissionInteraction(world: SimWorld, entity: EntitySnapshot): boolean {
  const mission = world.systems.missions;
  if (!mission || mission.state.phase !== 'playing') return false;
  if (assetView(entity.archetype)?.pickupGlow) return !!entity.pickup && 'collected' in entity.pickup && !entity.pickup.collected;
  // The arena gate switch wears the same ground ring as the console while the fight is on and she is within 16 m.
  if (entity.id !== undefined && presentationOf(world).hud?.missionActor?.(world, 'trap-switch') === entity.id) {
    const p = world.entities.get(1)?.transform;
    return (
      !!p &&
      !entity.interactable?.completed &&
      worldFlag(world, 'finaleActive') &&
      Math.hypot(p.x - entity.transform.x, p.z - entity.transform.z) <= 16
    );
  }
  return isRingedInteraction(mission, entity.transform);
}
/** The entity an interaction object was built for: ids are reused across an in-place checkpoint restore. */
export function interactionOwner(e: Pick<EntitySnapshot, 'archetype' | 'barricade' | 'pickup'>): string {
  const pickup = e.pickup && 'kind' in e.pickup ? e.pickup : undefined;
  return `${e.archetype}|${e.barricade?.slot.groupId ?? ''}|${pickup ? pickup.kind + ':' + (pickup.item ?? '') : ''}`;
}
/** Registry objects and a constant-contrast ring/DOM prompt. The sim never reads this view. */
export class InteractionView extends Group {
  private readonly registry: AssetRegistry;
  /** Owner key: `interactionOwner(e)`, so an id that now belongs to another entity rebuilds its object. Each object
   * carries its LOD (`userData.lod`) and its occluder material copies (`userData.occluders`, released with it). */
  private readonly objects = new EntityCache<Object3D>(
    () => this.world.entities.restoreEpoch,
    object => {
      object.removeFromParent();
      this.release(object);
    },
  );
  private readonly prototypes = new Map<string, Promise<Group>>();
  // As in DistrictAssets, equivalent asset/LOD features share the warmed graph.
  private readonly materialGraphs = new Map<string, Material>();
  private readonly geometries = new Set<BufferGeometry>();
  private readonly batchMaterials = new Set<Material>();
  private readonly pending = new EntityCache<Promise<void>>(() => this.world.entities.restoreEpoch);
  private readonly corgiToy = new SphereGeometry(0.14, 12, 8);
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly led = new SphereGeometry(0.06, 8, 6);
  private readonly brush = new CylinderGeometry(0.18, 0.18, 2.2, 8);
  private readonly gasGeometry = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private readonly gasMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  private readonly foam = new MeshBasicNodeMaterial({ color: '#f4fbff', transparent: true, opacity: 0.28, depthWrite: false });
  private readonly black = new MeshBasicNodeMaterial({ color: '#151e30', depthTest: false, depthWrite: false, transparent: true });
  private readonly white = new MeshBasicNodeMaterial({ color: '#ffffff', depthTest: false, depthWrite: false, transparent: true });
  private readonly teal = new MeshBasicNodeMaterial({ color: '#58ffe0', depthTest: false, depthWrite: false, transparent: true });
  private readonly ring = new Group();
  private readonly fillGeometry = new RingGeometry(0.87, 0.98, 64);
  private readonly fill = new Mesh(this.fillGeometry, this.teal);
  private readonly outlineGeometry = new RingGeometry(0.84, 1.06, 64);
  private readonly strokeGeometry = new RingGeometry(0.99, 1.02, 64);
  private readonly panel = document.createElement('div');
  private readonly label = document.createElement('strong');
  private readonly caption = document.createElement('span');
  private readonly meter = document.createElement('div');
  private readonly meterFill = document.createElement('div');
  private readonly coverage = document.createElement('div');
  private readonly coverageFill = document.createElement('div');
  private readonly projection = new Vector3();
  private readonly debrisMeshes: Mesh[] = [];
  private disposed = false;
  private readonly lampRed = new MeshBasicNodeMaterial({ color: '#ff3322', toneMapped: false });
  private readonly lampArmed = new MeshBasicNodeMaterial({ color: '#7dfff0', toneMapped: false });
  private readonly lampDark = new MeshBasicNodeMaterial({ color: '#2a2f3a' });
  constructor(
    private readonly world: SimWorld,
    private readonly materials: Materials,
    private readonly view: View,
    private readonly low = false,
  ) {
    super();
    this.registry = new AssetRegistry(() => {}, { materials: materials });
    this.name = 'interactions';
    groundDepth(this.gasMaterial, groundLayers.footprint);
    this.gasMaterial.outputNode = vec4(0.3, 0.55, 0.12, uv().sub(0.5).mul(2).length().smoothstep(1, 0.3).mul(0.18));
    const outline = new Mesh(this.outlineGeometry, this.black),
      stroke = new Mesh(this.strokeGeometry, this.white);
    outline.renderOrder = 90;
    stroke.renderOrder = 91;
    this.fill.renderOrder = 92;
    this.ring.add(outline, stroke, this.fill);
    this.ring.rotation.x = -Math.PI / 2;
    this.add(this.ring);
    this.panel.className = 'interaction-prompt';
    this.panel.dataset.testid = 'interaction-prompt';
    this.panel.hidden = true;
    this.meter.className = 'interaction-meter';
    this.meter.setAttribute('role', 'progressbar');
    this.meter.setAttribute('aria-label', 'Interaction progress');
    this.meter.setAttribute('aria-valuemin', '0');
    this.meter.setAttribute('aria-valuemax', '100');
    this.coverage.className = 'interaction-meter';
    this.coverage.hidden = true;
    this.coverage.setAttribute('role', 'meter');
    this.coverage.setAttribute('aria-label', 'Slot coverage');
    this.coverage.setAttribute('aria-valuemin', '0');
    this.coverage.setAttribute('aria-valuemax', '100');
    this.coverage.append(this.coverageFill);
    this.meter.append(this.meterFill);
    this.panel.append(this.label, this.coverage, this.meter, this.caption);
    document.querySelector('#game')!.append(this.panel);
  }
  /** Destruction fragments use plain boxes rather than the world's instanced surface layout. */
  prewarmDebris(at: Vector3): () => void {
    const tokens = new Set(
      (this.world.systems.destruction?.objects ?? [])
        .filter(object => !object.protected)
        .flatMap(object =>
          object.parts.map(part =>
            part.material === 'glass'
              ? 'windowGlow'
              : part.material === 'metal' || part.material === 'concrete'
                ? 'sidewalk'
                : part.material === 'brick'
                  ? 'brick'
                  : 'woodWarm',
          ),
        ),
    );
    const meshes = [...tokens].map((token, i) => {
      const mesh = new Mesh(this.box, this.materials.get(token));
      mesh.name = `destruction-debris-warmup:${token}`;
      mesh.position.copy(this.worldToLocal(at.clone()));
      mesh.position.x += i * 0.5;
      mesh.scale.setScalar(0.4);
      this.add(mesh);
      return mesh;
    });
    return () => {
      for (const mesh of meshes) mesh.removeFromParent();
    };
  }
  /** Warm every service-gate detail tier before the level begins; later swaps use the registry's cached prototypes. */
  async prewarmServiceGates(): Promise<() => void> {
    const lods: AssetQuality[] = this.low ? ['lod1', 'lod2'] : ['lod0', 'lod1', 'lod2'];
    const models = await Promise.all(lods.map(lod => this.registry.loadAsset('prop.service-gate', lod)));
    for (const model of models) {
      this.prepareGate(model);
      model.visible = false;
      this.add(model);
    }
    return () => {
      for (const model of models) model.removeFromParent();
    };
  }
  /** Bus-side and roadside medkits change detail on approach. Warm the
   * actual cached prototypes and cover pixels, so Metal finishes their first draw at load. */
  async prewarmMedkits(at: Vector3): Promise<() => void> {
    // A level creates its distant kits only when their chunks become resident.
    const lods: AssetQuality[] = this.low ? ['lod1', 'lod2'] : ['lod0', 'lod1', 'lod2'];
    const models = await Promise.all(lods.map(lod => this.asset('pick.medkit', lod)));
    models.forEach((model, i) => {
      model.position.copy(this.worldToLocal(at.clone()));
      model.position.x += i * 0.8;
      model.scale.multiplyScalar(4);
      model.visible = false;
      this.add(model);
    });
    return () => {
      for (const model of models) model.removeFromParent();
    };
  }
  /** Asset readiness barrier used at load and screenshotReady, including dynamically spawned objects. */
  async synchronize(): Promise<void> {
    for (const e of this.world.entities.iterate()) {
      this.ensure(e);
    }
    await Promise.all(this.pending.values());
  }
  /** Frees the occluder material copies of an object that leaves `objects`. */
  private release(object: Object3D): void {
    for (const material of (object.userData.occluders as PaletteMaterial[] | undefined) ?? []) {
      material.dispose();
      this.batchMaterials.delete(material);
    }
    object.userData.occluders = undefined;
  }
  private ensure(e: EntitySnapshot): void {
    const owner = interactionOwner(e);
    const held = this.objects.get(e.id, owner);
    if (!(e.interactable || e.hazard || e.destructible || (e.pickup && 'kind' in e.pickup)) || this.pending.has(e.id)) return;
    // Military wall segments are E26 slots drawn (with their damage stages) by MilitaryPerimeter.
    const wire = this.world.rules.props.wire;
    if (wire && e.barricade?.slot.groupId === wire.group) return;
    const distance = Math.hypot(e.transform.x - this.view.cameraTarget.x, e.transform.z - this.view.cameraTarget.z);
    const heldLod = held?.userData.lod as AssetQuality | undefined;
    const lod = !this.assetId(e) ? 'lod0' : modelLod(distance, heldLod, this.low);
    if (held && heldLod === lod) return;
    const load = this.create(e, lod).then(object => {
      if (!this.disposed) {
        // Moving gate leaves are loaded outside DistrictAssets' static occluder batches.
        // Give their palette materials the same bounded cut, without changing shared pickup/ground materials.
        // The service gate keeps its own undissolved steel-mesh copies (prepareGate, #30).
        if (
          this.world.systems.toys?.gateIds.includes(e.id) ||
          (!this.serviceGateArchetype(e) && e.interactable?.kind === 'gate') ||
          e.interactable?.kind === 'door' ||
          e.interactable?.kind === 'car-door' ||
          !!assetView(e.archetype)?.gateCut
        ) {
          const copies = new Map<PaletteMaterial, PaletteMaterial>();
          object.traverse(node => {
            if (!(node instanceof Mesh)) return;
            const cut = (material: Material) => {
              if (!(material instanceof PaletteMaterial)) return material;
              let copy = copies.get(material);
              if (!copy) {
                copy = material.frozenCopy().seeThrough();
                copies.set(material, copy);
                this.batchMaterials.add(copy);
              }
              return copy;
            };
            node.material = Array.isArray(node.material) ? node.material.map(cut) : cut(node.material);
          });
          object.userData.occluders = [...copies.values()];
        }
        if (e.pickup && 'kind' in e.pickup && e.pickup.kind !== 'medkit' && e.pickup.kind !== 'soda' && e.pickup.kind !== 'energy-drink') {
          // Consumables (med packs, soda, energy drinks) need no ground ring
          const marker = new Mesh(this.outlineGeometry, this.teal);
          marker.name = 'pickup-ring';
          marker.rotation.x = -Math.PI / 2;
          marker.scale.setScalar(0.63);
          marker.position.y = 0.025;
          marker.renderOrder = 94;
          object.add(marker);
        }
        const previous = this.objects.get(e.id);
        if (previous) {
          previous.removeFromParent();
          this.release(previous);
        }
        object.userData.lod = lod;
        this.objects.set(e.id, object, owner);
        object.position.set(
          e.transform.x,
          this.serviceGateArchetype(e) ? e.transform.y : e.pickup && 'kind' in e.pickup ? e.transform.y - 0.3 : 0,
          e.transform.z,
        );
        object.rotation.y = e.transform.yaw;
        if (this.serviceGateArchetype(e)) {
          const leaf = object.getObjectByName('gate');
          if (leaf) leaf.rotation.y = e.barricade?.intact ? 0 : -Math.PI / 2;
        }
        this.add(object);
      }
      this.pending.delete(e.id);
    });
    this.pending.set(e.id, load);
  }
  private assetId(e: EntitySnapshot): string | undefined {
    const pickup = e.pickup && 'kind' in e.pickup ? e.pickup : undefined;
    if (!!presentationOf(this.world).hud?.drawsAsCrates?.(this.world, e.id)) return 'prop.crates';
    const pickupAsset = pickup?.kind === 'throwable' && pickup.item ? actionTraits(pickup.item)?.view?.pickupAsset : undefined;
    if (pickupAsset) return pickupAsset;
    return assetView(e.archetype)?.pickupGlow
      ? 'acc.headlamp'
      : e.barricade?.slot.sandbag
        ? 'prop.sandbag-pallet'
        : this.serviceGateArchetype(e)
          ? 'prop.service-gate'
          : pickup?.kind === 'item' && pickup.item?.startsWith('key.')
            ? 'util.keys'
            : pickup?.item === 'batteries'
              ? 'util.batteries'
              : assetIds[e.archetype];
  }
  /** Toys: gameplay-shaped code art (hinged gate leaf, dumpster, car-alarm LED + beacons, car-wash foam curtain and brushes). */
  private toyObject(e: EntitySnapshot): Group {
    const g = new Group(),
      kind = e.toy?.kind ?? 'gate',
      box = (w: number, h: number, d: number, material: Material, x: number, y: number, z: number, parent: Object3D = g) => {
        const m = new Mesh(this.box, material);
        m.scale.set(w, h, d);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        parent.add(m);
        return m;
      };
    if (kind === 'gate') {
      // Real model (hinged `gate` node, long axis Z) is attached by `attachGate`; this wrapper turns it onto the entity's wall axis.
      const wrap = new Group();
      wrap.name = 'gateModel';
      wrap.rotation.y = Math.PI / 2;
      g.add(wrap);
    } else if (kind === 'dumpster') {
      const rail = Math.abs((e.toy?.to.z ?? 0) - (e.toy?.from.z ?? 0)) > Math.abs((e.toy?.to.x ?? 0) - (e.toy?.from.x ?? 0));
      const body = new Group();
      body.rotation.y = rail ? 0 : Math.PI / 2;
      g.add(body);
      box(2.2, 1.1, 1.2, this.materials.get('grass'), 0, 0.6, 0, body);
      box(2.3, 0.1, 1.3, this.materials.get('asphalt'), 0, 1.2, 0, body);
    } else if (kind === 'car-alarm') {
      const led = new Mesh(this.led, new MeshBasicNodeMaterial({ color: '#ff2020' }));
      led.name = 'led';
      led.position.y = 1.05;
      g.add(led);
      for (const z of [-0.7, 0.7]) {
        const b = new Mesh(this.led, new MeshBasicNodeMaterial({ color: '#ffb020' }));
        b.name = 'beacon';
        b.scale.setScalar(2.6);
        b.position.set(0, 1.45, z);
        b.visible = false;
        g.add(b);
      }
    } else {
      const bay = this.world.systems.toys?.bay ?? [],
        xs = bay.map(p => p.x),
        zs = bay.map(p => p.z),
        cx = (Math.min(...xs) + Math.max(...xs)) / 2,
        cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      const wx = Math.max(...xs) - Math.min(...xs),
        wz = Math.max(...zs) - Math.min(...zs),
        foam = new Group();
      foam.name = 'foam';
      foam.position.set(cx - e.transform.x, 0, cz - e.transform.z);
      foam.visible = false;
      g.add(foam);
      box(wx, 2.6, wz, this.foam, 0, 1.3, 0, foam);
      for (const sx of [-1, 1]) {
        const brush = new Mesh(this.brush, this.materials.get('picketWhite'));
        brush.name = 'brush';
        brush.position.set(sx * (wx / 2 - 0.4), 1.2, 0);
        foam.add(brush);
      }
      const sign = box(0.5, 0.5, 0.5, this.materials.get('backpackTeal'), 0, 0.3, 0);
      sign.name = 'button';
    }
    return g;
  }
  /** Swaps the real yard-gate / car-wash models into a toy object once loaded (code art stays if a load fails). */
  private async attachModels(e: EntitySnapshot, object: Group): Promise<void> {
    const wrap = object.getObjectByName('gateModel');
    if (wrap) {
      const model = await this.registry.loadAsset('prop.yard-gate', this.low ? 'lod1' : 'lod0');
      if (!this.disposed) wrap.add(model);
      return;
    }
    const foam = object.getObjectByName('foam');
    if (foam && e.toy?.kind === 'carwash') {
      // The real kit's curtain and brushes (kit frame at the bay centre): the layout's static kit stays the building.
      const kit = await this.registry.loadAsset('kit.car-wash', this.low ? 'lod1' : 'lod0');
      if (this.disposed) return;
      const moved = new Group();
      moved.name = 'kitParts';
      for (const name of ['curtain', 'brush_a', 'brush_b', 'brush_c']) {
        const n = kit.getObjectByName(name);
        if (n) {
          n.name = name.startsWith('brush') ? 'brush' : name;
          moved.add(n);
        }
      }
      for (const c of foam.children.filter(c => c.name === 'brush')) c.removeFromParent();
      foam.add(moved);
    }
  }
  private animateToy(e: EntitySnapshot, object: Object3D): void {
    const tick = this.world.tick;
    if (e.toy?.kind === 'car-alarm') {
      const active = tick < e.toy.until,
        led = object.getObjectByName('led')!;
      // Armed: slow dim blink. Alarming: fast bright blink and alternating roof beacons.
      led.visible = active ? tick % 12 < 6 : tick % 90 < 30;
      led.scale.setScalar(active ? 1.8 : 1);
      for (const b of object.children.filter(c => c.name === 'beacon')) b.visible = active && tick % 16 < 8 === b.position.z < 0;
      if (!e.interactable!.enabled && !active) led.visible = false;
      // Clear on-car highlight while the player stands in range of an armed car: big steady LED and amber roof lights.
      const p = this.world.entities.get(1)?.transform,
        near =
          !!p &&
          !active &&
          e.interactable!.enabled &&
          (p.x - e.transform.x) ** 2 + (p.z - e.transform.z) ** 2 <= e.interactable!.radius ** 2;
      if (near) {
        led.visible = true;
        led.scale.setScalar(4 + Math.sin(tick / 6));
        for (const b of object.children.filter(c => c.name === 'beacon')) b.visible = true;
      }
    } else if (e.toy?.kind === 'carwash') {
      const foam = object.getObjectByName('foam')!,
        active = tick < e.toy.until;
      foam.visible = active;
      if (active)
        foam.traverse(c => {
          if (c.name === 'brush') c.rotation.y += 0.3;
        });
    } else if (!e.toy && e.interactable && !this.serviceGateArchetype(e)) {
      const hinge = object.getObjectByName('gate');
      if (hinge) hinge.rotation.y += ((e.interactable.open ? -Math.PI / 2 : 0) - hinge.rotation.y) * 0.25;
    }
  }
  /** Cached static pickup/prop graph shared by live objects and loading representatives. */
  private async asset(id: string, lod: AssetQuality): Promise<Object3D> {
    const def = this.registry.definition(id),
      canonical = (lod === 'lod1' || lod === 'lod2') && !def.lods?.[lod] ? 'lod0' : lod;
    const key = `${id}:${canonical}`;
    if (!this.prototypes.has(key))
      this.prototypes.set(
        key,
        this.registry.loadAsset(id, canonical).then(source => {
          if (this.disposed) return source as Group;
          const prototype = staticBatch(source, true, this.materials, false, this.materialGraphs);
          prototype.userData = { ...source.userData };
          prototype.traverse(node => {
            if (node instanceof Mesh) {
              this.geometries.add(node.geometry);
              this.batchMaterials.add(node.material as Material);
            }
          });
          return prototype;
        }),
      );
    return (await this.prototypes.get(key)!).clone(true);
  }
  /** The level's service-gate leaf (`LevelRules.props.serviceGate`). */
  private serviceGateArchetype(e: EntitySnapshot): boolean {
    const gate = this.world.rules.props.serviceGate ?? undefined;
    return gate !== undefined && e.archetype === gate;
  }
  private async create(e: EntitySnapshot, lod: AssetQuality): Promise<Object3D> {
    if (this.serviceGateArchetype(e)) {
      const model = await this.registry.loadAsset('prop.service-gate', lod);
      this.prepareGate(model);
      return model;
    }
    if (e.interactable?.kind === 'switch' && presentationOf(this.world).hud?.missionActor?.(this.world, 'trap-switch') === e.id)
      return this.arenaSwitchObject();
    if (e.archetype && viewConfigOf(this.world).actors.bodilessArchetypes.includes(e.archetype)) return new Group();
    if (e.barricade) {
      const object = this.barricadeObject(e);
      if (e.barricade.slot.sandbag) {
        const brace = object.getObjectByName('slot-brace')!;
        const crack = brace.getObjectByName('slot-crack')!;
        brace.clear();
        brace.add(crack);
        const model = await this.registry.loadAsset('prop.sandbag-pallet', lod),
          slot = e.barricade.slot;
        const width = Math.hypot(slot.b.x - slot.a.x, slot.b.z - slot.a.z),
          count = Math.ceil(width / 1.4);
        for (let i = 0; i < count; i++) {
          const pallet = model.clone(true);
          pallet.scale.x *= width / count / 1.4;
          pallet.position.x = -width / 2 + ((i + 0.5) * width) / count;
          brace.add(pallet);
        }
      }
      return object;
    }
    if (e.toy || this.world.systems.toys?.gateIds.includes(e.id)) {
      const object = this.toyObject(e);
      await this.attachModels(e, object);
      return object;
    }
    const pickup = e.pickup && 'kind' in e.pickup ? e.pickup : undefined,
      id = this.assetId(e);
    if (pickup?.item && pickup.item === presentationOf(this.world).hud?.missionItemId?.(this.world, 'companion-toy')) {
      const group = new Group(),
        ball = new Mesh(this.corgiToy, this.materials.get('backpackTeal'));
      ball.position.y = 0.14;
      group.add(ball);
      return group;
    }
    if (id) return this.asset(id, lod);
    // E27 draws fire hazards (flame cards, light pools, smoke): no placeholder slab.
    if (e.hazard?.kind === 'fire' || e.hazard?.kind === 'tear-gas') return new Group();
    if (e.hazard?.kind === 'toxic') {
      const g = new Group(),
        patch = new Mesh(this.gasGeometry, this.gasMaterial);
      patch.scale.set(e.hazard.radius, 1, e.hazard.radius);
      patch.position.y = 0.02;
      g.add(patch);
      return g;
    }
    // Devices without an integrated art entry use gameplay-shaped code placeholders.
    const g = new Group(),
      body = new Mesh(this.box, this.materials.get(pickup ? 'backpackTeal' : e.destructible ? 'woodWarm' : 'policeBlue'));
    if (pickup) body.scale.set(0.3, 0.3, 0.3);
    else if (e.interactable?.kind === 'door' || e.interactable?.kind === 'gate' || e.interactable?.kind === 'car-door')
      body.scale.set(0.9, 1.4, 0.15);
    else if (e.hazard && ['fire', 'water', 'toxic', 'live-wire', 'fuel-trail'].includes(e.hazard.kind))
      body.scale.set(e.hazard.radius * 2, 0.03, e.hazard.radius * 2);
    else body.scale.set(0.8, 1, 0.6);
    body.position.y = body.scale.y / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    return g;
  }
  private barricadeObject(e: EntitySnapshot): Group {
    const s = e.barricade!.slot,
      g = new Group(),
      width = Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z);
    g.rotation.y = -Math.atan2(s.b.z - s.a.z, s.b.x - s.a.x);
    const ghost = new Group();
    ghost.name = 'slot-ghost';
    for (let x = -width / 2; x < width / 2; x += 0.35)
      for (const y of [0.06, s.height]) {
        const dash = new Mesh(this.box, this.white);
        dash.scale.set(Math.min(0.2, width / 2 - x), 0.035, 0.04);
        dash.position.set(x + dash.scale.x / 2, y, 0);
        ghost.add(dash);
        for (const side of [-1, 1]) {
          const edge = dash.clone();
          edge.position.z = side * ((s.depth ?? 0.7) / 2 + 0.15);
          ghost.add(edge);
        }
      }
    const brace = new Group();
    brace.name = 'slot-brace';
    for (const y of [s.height * 0.3, s.height * 0.75]) {
      const plank = new Mesh(this.box, this.materials.get('woodWarm'));
      plank.scale.set(width, 0.16, 0.12);
      plank.position.set(0, y, (s.depth ?? 0.7) / 2 + 0.12);
      plank.castShadow = true;
      brace.add(plank);
    }
    const crack = new Mesh(this.box, this.materials.get('uiDark'));
    crack.name = 'slot-crack';
    crack.scale.set(0.04, s.height * 0.75, 0.14);
    crack.position.set(0, s.height / 2, (s.depth ?? 0.7) / 2 + 0.2);
    crack.rotation.z = 0.35;
    brace.add(crack);
    if (s.boardUp)
      for (let row = 0; row < 4; row++) {
        const plank = new Mesh(this.box, this.materials.get('woodWarm'));
        plank.scale.set(1, 0.08, 0.3);
        plank.position.set(width / 2 + 0.7, 0.05 + row * 0.08, 0.2);
        g.add(plank);
      }
    g.add(ghost, brace);
    return g;
  }
  /** Scene Lab probe: ground pickups as drawn (object origin = the base of the model). */
  drawnPickups(): { id: number; kind: string; x: number; y: number; z: number }[] {
    const out: { id: number; kind: string; x: number; y: number; z: number }[] = [];
    for (const [id, o] of this.objects) {
      const p = this.world.entities.get(id)?.pickup;
      if (p && 'kind' in p && !p.collected && o.visible) out.push({ id, kind: p.kind, x: o.position.x, y: o.position.y, z: o.position.z });
    }
    return out;
  }
  /** #30 (13c2: "It reads as semi-transparent glass"): a 35% dither over the whole leaf read as a glass pane. The gate draws with
   * its own material copies, none dissolved: steel frame, X-brace and fittings stay solid, and the pale infill sheet is a steel
   * mesh, so she and the corgi show through a physical gate. */
  private prepareGate(model: Object3D): void {
    model.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const swap = (material: Material) => (material instanceof PaletteMaterial ? this.gateMaterial(material) : material);
      node.material = Array.isArray(node.material) ? node.material.map(swap) : swap(node.material);
    });
  }
  private readonly gateMaterials = new Map<PaletteMaterial, PaletteMaterial>();
  private readonly gateCopies = new Set<PaletteMaterial>();
  private gateMaterial(material: PaletteMaterial): PaletteMaterial {
    if (this.gateCopies.has(material)) return material;
    let copy = this.gateMaterials.get(material);
    if (!copy) {
      copy = material.frozenCopy().seeThrough(false);
      if (material.name === 'pal_picketWhite') {
        // 20 cm cells, 4 cm wires in the leaf's own plane; thin top/bottom edges stay whole. The open cells show whoever is
        // behind it, so the mesh needs no dissolve.
        const along = positionWorld.xz.dot(vec2(normalWorld.z.negate(), normalWorld.x)),
          cell = 5,
          wire = 0.2;
        copy.maskNode = fract(along.mul(cell))
          .lessThan(wire)
          .or(fract(positionWorld.y.mul(cell)).lessThan(wire))
          .or(normalWorld.y.abs().greaterThan(0.7));
      }
      this.gateMaterials.set(material, copy);
      this.gateCopies.add(copy);
    }
    return copy;
  }
  /** A control pedestal: dark housing, yellow hazard cap, a big status lamp (red = off, cyan = armed) and a yellow warning plate. */
  private arenaSwitchObject(): Group {
    const g = new Group(),
      body = new Mesh(this.box, this.materials.get('uiDark'));
    body.scale.set(0.7, 1.15, 0.6);
    body.position.y = 0.575;
    body.castShadow = true;
    g.add(body);
    const cap = new Mesh(this.box, this.materials.get('schoolBusYellow'));
    cap.scale.set(0.8, 0.16, 0.7);
    cap.position.y = 1.23;
    g.add(cap);
    const plate = new Mesh(this.box, this.materials.get('schoolBusYellow'));
    plate.scale.set(0.5, 0.32, 0.04);
    plate.position.set(0, 0.7, -0.32);
    g.add(plate);
    const lamp = new Mesh(this.led, this.lampRed);
    lamp.name = 'switch-lamp';
    lamp.scale.setScalar(2.6);
    lamp.position.y = 1.5;
    g.add(lamp);
    return g;
  }
  /** The arena gate switch lamp follows the sim state while the arena is equipped: red = off, cyan = armed, dark = spent
   * (the arena set pieces themselves are a level view). */
  private updateSwitchLamp(): void {
    const mission = this.world.systems.missions;
    if (!mission || !worldFlag(this.world, 'trapArmed')) return;
    const switchId = presentationOf(this.world).hud?.missionActor?.(this.world, 'trap-switch');
    if (switchId === undefined) return;
    const on = !!this.world.entities.get(switchId)?.interactable?.completed,
      spent = worldFlag(this.world, 'trapSpent');
    const sw = this.objects.get(switchId)?.getObjectByName('switch-lamp') as Mesh | undefined;
    if (sw) sw.material = spent ? this.lampDark : on ? this.lampArmed : this.lampRed;
  }
  private serviceGate(id: number) {
    return presentationOf(this.world).hud?.serviceGate?.(this.world, id);
  }
  update(camera: Camera): void {
    this.updateSwitchLamp();
    let selected: EntitySnapshot | null = null,
      nearest = 64,
      ringTarget: EntitySnapshot | null = null,
      ringDistance = 64;
    const player = this.world.entities.get(1);
    for (const e of this.world.entities.iterate()) {
      this.ensure(e);
      const object = this.objects.get(e.id);
      if (object) this.placeObject(e, object, player);
      const gateState = this.serviceGateArchetype(e) ? this.serviceGate(e.id) : undefined;
      if (
        player &&
        e.interactable &&
        (!this.serviceGateArchetype(e) || !!gateState?.closed || gateIsCurrent(this.world.systems.missions, e.id)) &&
        (!e.barricade || this.world.systems.barricades!.playerBuildable(e)) &&
        (e.interactable.enabled || this.serviceGateArchetype(e) || (e.barricade && !e.barricade.intact)) &&
        (!e.interactable.completed || (e.interactable.instant && isDoor(e.interactable.kind)))
      ) {
        const d = (e.transform.x - player.transform.x) ** 2 + (e.transform.z - player.transform.z) ** 2;
        if (d < nearest) {
          nearest = d;
          selected = e;
        }
        if (d < ringDistance && isMissionInteraction(this.world, e)) {
          ringDistance = d;
          ringTarget = e;
        }
      }
    }
    const serviceGate = !!selected && this.serviceGateArchetype(selected) && this.serviceGate(selected.id);
    const stand = serviceGate && !serviceGate.closed ? serviceGate.stand : selected?.transform;
    const inRange =
      !!selected &&
      !!player &&
      !!stand &&
      Math.hypot(stand.x - player.transform.x, stand.z - player.transform.z) <= (serviceGate ? 1.7 : selected.interactable!.radius);
    // The shelter's headlamp already has a pickup marker. Its large, always-on-top
    // interaction ring crossed the courier's head and read as a white cutaway rim.
    this.ring.visible = !!ringTarget && !assetView(ringTarget.archetype)?.pickupGlow;
    this.panel.hidden = !inRange;
    if (ringTarget) {
      const c = ringTarget.interactable!;
      this.ring.position.set(
        ringTarget.transform.x,
        (this.world.systems.districts?.pavingHeight(ringTarget.transform.x, ringTarget.transform.z) ?? 0) + 0.05,
        ringTarget.transform.z,
      );
      this.ring.scale.setScalar(c.radius);
      this.fillGeometry.setDrawRange(0, Math.round(c.progress * 64) * 6);
    }
    if (selected && inRange) this.showPrompt(selected, camera, nearest);
    this.updateDebris();
  }
  /** Pose a device/pickup/barricade object from its entity (gate leaf, open doors, barricade slot dressing and hit shake). */
  private placeObject(e: EntitySnapshot, object: Object3D, player: EntitySnapshot | undefined): void {
    const pickup = e.pickup && 'kind' in e.pickup ? e.pickup : undefined;
    object.position.set(e.transform.x, this.serviceGateArchetype(e) ? e.transform.y : pickup ? e.transform.y - 0.3 : 0, e.transform.z);
    object.rotation.y = e.transform.yaw;
    if (this.serviceGateArchetype(e)) {
      const leaf = object.getObjectByName('gate');
      if (leaf) leaf.rotation.y = e.barricade?.intact ? 0 : -Math.PI / 2;
    }
    object.visible = !pickup?.collected && !e.destructible?.broken && !e.hazard?.exploded;
    if (e.hazard?.kind === 'toxic') object.visible &&= this.world.tick < e.hazard.activeUntil;
    if (e.interactable?.open && !this.world.systems.toys?.gateIds.includes(e.id)) object.rotation.y += Math.PI / 2;
    this.animateToy(e, object);
    if (e.barricade && !this.serviceGateArchetype(e)) {
      const b = e.barricade,
        s = b.slot;
      object.rotation.y = -Math.atan2(s.b.z - s.a.z, s.b.x - s.a.x);
      const ghost = object.getObjectByName('slot-ghost'),
        brace = object.getObjectByName('slot-brace'),
        crack = object.getObjectByName('slot-crack');
      if (ghost)
        ghost.visible =
          !b.intact &&
          this.world.systems.barricades!.playerBuildable(e) &&
          !!player &&
          Math.hypot(player.transform.x - e.transform.x, player.transform.z - e.transform.z) <= 8;
      if (brace) brace.visible = b.intact;
      if (crack) crack.visible = b.intact && e.health.current < e.health.max * 0.7;
      const age = this.world.tick - b.hitTick;
      if (b.intact && age < 12) object.position.x += Math.sin(age * 2) * 0.045 * (1 - age / 12);
    }
  }
  /** Label, caption, coverage and progress meters of the selected interaction; then the panel placement. */
  private showPrompt(selected: EntitySnapshot, camera: Camera, nearest: number): void {
    const c = selected.interactable!;
    // Leave the survivor's head/torso clear when they stand just behind the device.
    this.projection.set(selected.transform.x, 2.8, selected.transform.z).project(camera);
    const b = selected.barricade;
    const service = this.serviceGateArchetype(selected);
    const label = service ? 'Block the tunnel' : b && !b.intact ? `${c.label} · ${Math.round(b.coverage * 100)}% coverage` : c.label;
    const gate = this.serviceGate(selected.id);
    const currentGate = !!gate && gateIsCurrent(this.world.systems.missions, selected.id);
    const purpose = service
      ? gate?.closed
        ? (b?.props.length ?? 0) >= 2
          ? 'Tunnel blocked · keep moving'
          : 'Push glowing crates onto the line · E to brace'
        : currentGate
          ? gate.status()
          : null
      : !b
        ? null
        : b.intact
          ? 'Repair the barricade: stand here to reinforce it'
          : b.slot.boardUp
            ? 'Seal this opening: stand here to board it up'
            : c.enabled
              ? 'Barricade the gap: press E / middle-click to brace the crates'
              : 'Barricade the gap: push crates onto the yellow line · 80% needed';

    const arenaSwitch =
      presentationOf(this.world).hud?.missionActor?.(this.world, 'trap-switch') === selected.id
        ? 'Press E: electrify the gate, then lure the Mega through it (one use)'
        : null;
    const caption = devicePrompt(
      (service ? purpose : c.hint) ||
        arenaSwitch ||
        purpose ||
        (c.completed && isDoor(c.kind)
          ? `E / middle-click to ${c.open ? 'close' : 'open'}`
          : nearest <= c.radius ** 2
            ? c.instant
              ? 'Stand here · E / middle-click'
              : 'Stand here to interact'
            : 'Move into the ring'),
      document.body.classList.contains('touch-ui'),
    );
    if (this.label.textContent !== label) this.label.textContent = label;
    if (this.caption.textContent !== caption) this.caption.textContent = caption;
    this.panel.dataset.entityId = String(selected.id);
    this.panel.dataset.hint = c.hint;
    this.coverage.hidden = service || !selected.barricade || selected.barricade.intact;
    this.meter.hidden = false;
    if (!this.coverage.hidden) {
      const coverage = selected.barricade!.coverage;
      this.coverage.setAttribute('aria-valuenow', String(Math.round(coverage * 100)));
      this.coverageFill.style.transform = `scaleX(${coverage})`;
    }
    const progress = service ? (gate?.closed ? Math.min(1, (b?.props.length ?? 0) / 2) : (gate?.progress ?? 0)) : c.progress;
    this.meter.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    this.meterFill.style.transform = `scaleX(${progress})`;
    this.placePrompt(camera);
  }
  /** Content and visibility determine the final size (coverage, repair and gate
   * captions wrap differently). Clamp the translated panel, not its anchor. */
  private placePrompt(camera: Camera): void {
    const viewport = window.visualViewport;
    this.panel.style.maxWidth = `${(viewport?.width ?? innerWidth) - 16}px`;
    this.panel.style.maxHeight = `${(viewport?.height ?? innerHeight) - 16}px`;
    const { width, height } = this.panel.getBoundingClientRect();
    const left = viewport?.offsetLeft ?? 0,
      top = viewport?.offsetTop ?? 0;
    const right = left + (viewport?.width ?? innerWidth),
      bottom = top + (viewport?.height ?? innerHeight);
    const x = ((this.projection.x + 1) * innerWidth) / 2,
      y = ((1 - this.projection.y) * innerHeight) / 2;
    let position = {
      x: Math.max(left + 8, Math.min(right - 8 - width, x - width / 2)),
      y: Math.max(top + 8, Math.min(bottom - 8 - height, y - height)),
    };
    // Desktop too: near the top-left the projected prompt landed on the vitals card (s125 car alarm).
    {
      const obstacles: PromptRect[] = [
        ...document.querySelectorAll<HTMLElement>(
          '.hud-tracker,.hud-survivor-vitals,.hud-vitals,.hud-map,.hud-weather,.hud-weapon-rack,.mission-subtitle,.story-bubble,.onboarding,[data-touch-action],[data-testid="pause-button"],[data-testid="home-button"]',
        ),
      ].flatMap(obstacle => {
        const style = getComputedStyle(obstacle),
          rect = obstacle.getBoundingClientRect();
        return obstacle.hidden || style.visibility === 'hidden' || style.opacity === '0' || !rect.width || !rect.height ? [] : [rect];
      });
      // Keep the courier clear too: moving below the HUD must not put a panel over her face.
      // Use the same body clearance as GameView's world reveal, including the portrait scale.
      const player = this.world.entities.get(1);
      if (player && !player.hidden) {
        const p = player.transform,
          scale = innerWidth < innerHeight ? 1.25 : 1,
          half = 0.55 * scale;
        const body = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
        for (const dx of [-half, half])
          for (const dz of [-half, half])
            for (const dy of [0, 1.9 * scale]) {
              this.projection.set(p.x + dx, p.y - 0.7 + dy, p.z + dz).project(camera);
              const px = ((this.projection.x + 1) * innerWidth) / 2,
                py = ((1 - this.projection.y) * innerHeight) / 2;
              body.left = Math.min(body.left, px);
              body.right = Math.max(body.right, px);
              body.top = Math.min(body.top, py);
              body.bottom = Math.max(body.bottom, py);
            }
        obstacles.push(body);
      }
      position = interactionPromptPosition(position, { width, height }, { left, top, right, bottom }, obstacles);
    }
    this.panel.style.left = `${position.x + width / 2}px`;
    this.panel.style.top = `${position.y + height}px`;
  }
  /** Destruction debris pieces follow their physics bodies. */
  private updateDebris(): void {
    const pieces = this.world.systems.hazards?.debris.pieces ?? [];
    for (let i = 0; i < pieces.length; i++) {
      if (!this.debrisMeshes[i]) {
        const m = new Mesh(this.box, this.materials.get('woodWarm'));
        m.scale.set(0.24, 0.2, 0.44);
        this.debrisMeshes.push(m);
        this.add(m);
      }
      const p = pieces[i],
        m = this.debrisMeshes[i];
      m.visible = p.until > 0;
      m.scale.fromArray(p.half ?? [0.12, 0.1, 0.22]).multiplyScalar(2);
      m.material = this.materials.get(
        p.material === 'glass'
          ? 'windowGlow'
          : p.material === 'metal'
            ? 'sidewalk'
            : p.material === 'brick'
              ? 'brick'
              : p.material === 'concrete'
                ? 'sidewalk'
                : 'woodWarm',
      );
      if (m.visible && !p.body.isSleeping()) {
        const t = p.body.translation(),
          r = p.body.rotation();
        m.position.set(t.x, t.y, t.z);
        m.quaternion.set(r.x, r.y, r.z, r.w);
      }
    }
  }
  dispose(): void {
    this.disposed = true;
    this.panel.remove();
    this.clear();
    this.objects.clear();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.batchMaterials) material.dispose();
    this.geometries.clear();
    this.batchMaterials.clear();
    this.materialGraphs.clear();
    this.prototypes.clear();
    this.corgiToy.dispose();
    this.box.dispose();
    this.led.dispose();
    this.brush.dispose();
    this.foam.dispose();
    this.fillGeometry.dispose();
    this.outlineGeometry.dispose();
    this.strokeGeometry.dispose();
    this.black.dispose();
    this.white.dispose();
    this.teal.dispose();
    this.gasGeometry.dispose();
    this.gasMaterial.dispose();
    for (const m of [this.lampRed, this.lampArmed, this.lampDark]) m.dispose();
    void this.registry.dispose();
  }
}
