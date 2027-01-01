import { viewProbes } from '../../../presentation/ViewQa';
import {
  type Texture,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Object3D,
  PlaneGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three/webgpu';
import { AssetRegistry } from '../../../render/assets/registry';
import { staticBatchAsync } from '../../../render/assets/staticBatch';
import { InstancedGroup } from '../../../render/InstancedGroup';
import { loadGate } from '../../../render/assets/loadGate';
import { contactShadowMaterial } from '../../../render/ContactShadows';
import { EndingCast } from './EndingCast';
import { performanceAt } from './returnHome';
import { epiloguePull } from '../LevelTenEpilogue';
import { isHealthySurvivor } from '../../../sim/npc/types';
import { finaleRoster } from '../../../sim/progression/Campaign';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { Materials } from '../../../render/Materials';
import type { View } from '../../../render/View';
import { groundTide } from '../../../render/GroundTide';
import { cameraFraming } from '../../../data/cameraFraming';
import { GlowPuffs } from './CureGlow';
import { releasedFor } from './releaseScene';
import { shots, type Item } from './montage';
import { montageSet, skyline } from './montageSet';
import { palette } from '../../../data/palette';
import { l10Closing } from '../closing';
import { Shots } from '../../../render/shots';
import { FilmedWave, type Walker } from './filmedWave';

/** Seconds after the release when she sits on the steps. */
const closingAt = 45;
/** From this far away the valley is its map. */
export const overviewFromM = 250;
/** The montage sets stand this far south of the console, beyond the level and its lights, so showing them never
 * hides the level (run hitches: hiding scene children changed the light set and recompiled every program). */
const away = 2600;
/** The neighbours who walk home, the same at either quality. Mrs. Alvarez is not among them: the L2 outbreak can take her. */
const townCast = [
  'npc.civilian-man-a',
  'npc.civilian-elderly',
  'npc.brother',
  'npc.civilian-man-b',
  'npc.civilian-woman-a',
  'npc.civilian-woman-b',
  'npc.civilian-man-a',
];
interface Actor extends Walker {
  root: Object3D;
  perform: ReturnType<typeof performanceAt>;
  shot: number;
  partner?: Actor;
  survivorKey?: string;
}

/** Bounded, prewarmed reconstructions using the journey's existing assets. The simulation stays at the console.
 * Also owns the release's glowing dust (column, tide, settling motes) and the dust wall of the wave shots. */
export class LevelTenEndingView extends Group {
  private readonly registry: AssetRegistry;
  private readonly stage = new Group();
  private readonly shotGroups: Group[] = [];
  private readonly sets: { geometry: BufferGeometry; map?: Texture }[] = [];
  private readonly batches = new Set<InstancedGroup>();
  private readonly batchGeometry = new Set<BufferGeometry>();
  private readonly batchMaterials = new Map<string, Material>();
  private readonly actors: Actor[] = [];
  private readonly cast: EndingCast;
  // A single draw follows the active cast as the wave crosses all eight sets.
  private readonly contacts = new InstancedMesh(new PlaneGeometry(1.48, 1.24).rotateX(-Math.PI / 2), contactShadowMaterial(), 12);
  private readonly contact = new Matrix4();
  private montage = false;
  private readonly glow: GlowPuffs;
  private readonly low: boolean;
  private survivors = false;
  private disposed = false;
  private readonly shotReady: boolean[] = [];
  /** QA probe: leading shots that are loaded and warmed. */
  get readyShots(): number {
    const i = this.shotReady.findIndex(r => !r);
    return i < 0 ? this.shotReady.length : i;
  }
  /** Presentation position for the existing courier during Rosa's montage line. */
  rosaCourierPose(): { x: number; z: number; yaw: number } | undefined {
    if (!this.montage || this.lastShot !== 5 || this.world.systems.missions?.state.subtitle?.id !== 'L10.epilogue-rosa') return;
    const rosa = this.actors.find(a => a.shot === 5 && a.survivorKey === 'rosa');
    if (!rosa) return;
    return {
      x: this.position.x + rosa.root.position.x + 2,
      z: this.position.z + away + rosa.root.position.z + 1,
      yaw: -Math.atan2(-1, -2),
    };
  }
  private lastShot = -1;
  /** The pictures of the wave are a film: the narrow line below, and no bubble over a face. */
  private readonly lens = new Shots();
  private readonly people: FilmedWave;
  private readonly ahead = new Vector3();
  private readonly origin = new Vector3();
  private readonly puffAt = new Vector3();
  /** How much of its light the wave has brought to the picture, 0 to 1; undefined before the wave. It stays to the end. */
  light?: number;
  readonly errors: string[] = [];
  constructor(
    private readonly world: SimWorld,
    private readonly scene: Scene,
    private readonly materials: Materials,
    private readonly warm: (model: Object3D) => Promise<void>,
    low: boolean,
  ) {
    super();
    this.registry = new AssetRegistry(() => {}, { materials });
    this.low = low;
    this.cast = new EndingCast(this.registry, materials, low);
    const console = world.systems.missions!.def.anchors['cure-console'];
    this.position.set(console.x, 0, console.z);
    this.people = new FilmedWave(world, { x: console.x, z: console.z + away });
    this.stage.visible = false;
    this.stage.position.z = away;
    this.contacts.frustumCulled = false;
    this.contacts.count = 0;
    const hills = new Mesh(skyline(), materials.fromVertexColors('ending:hills'));
    this.sets.push({ geometry: hills.geometry });
    this.stage.add(this.contacts, hills);
    this.add(this.stage);
    this.glow = new GlowPuffs(this.low ? 220 : 420, palette.picketWhite);
    this.glow.name = 'cure-glow';
    this.add(this.glow);
    void this.prepare().catch(error => this.errors.push(String(error)));
  }
  private async batch(group: Group, id: string, items: Item[]): Promise<void> {
    if (this.disposed) return;
    const decay = /\.(wrecked|burned)$/.exec(id)?.[1];
    const source = await this.registry.loadAsset(decay ? id.slice(0, -decay.length - 1) : id, 'low', decay);
    if (this.disposed) return;
    // Fixed scenery uses the same shared palette/instance layout as the district.
    source.userData.paletteWorld = false;
    const prototype = await staticBatchAsync(source, true, this.materials, () => loadGate.wait(), 4, this.batchMaterials);
    prototype.traverse(node => {
      if (node instanceof Mesh) this.batchGeometry.add(node.geometry);
    });
    if (this.disposed) return;
    const refs = items.map(([, x, z, yaw = 0, scale = 1]) => {
      const o = new Object3D();
      o.position.set(x, 0, z);
      o.rotation.y = yaw;
      o.scale.setScalar(scale);
      o.updateMatrix();
      o.updateMatrixWorld();
      return o;
    });
    const batch = new InstancedGroup(prototype, refs, refs.length);
    this.batches.add(batch);
    await this.warm(batch);
    if (!this.disposed) group.add(batch);
  }
  private async figure(group: Group, id: string, x: number, z: number, yaw: number, shot: number): Promise<Actor | undefined> {
    if (this.disposed || !id) return;
    if (id === 'npc.brother') {
      const mark = new Group();
      if (viewProbes.figures?.brother?.(this.world, mark)) {
        mark.position.set(x, 0, z);
        group.add(mark);
        const actor = { root: mark, perform: (age: number) => Math.min(5, age) * actor.walk, yaw: -yaw, shot, x, z, walk: 0, look: id, ill: false };
        this.actors.push(actor);
        return actor;
      }
    }
    const root = await this.cast.take(id);
    if (!root || this.disposed) return;
    root.position.set(x, 0, z);
    const actor: Actor = { root, perform: performanceAt(root, id), yaw: -yaw, shot, x, z, walk: 0, look: id, ill: false };
    if (!id.startsWith('inf.')) this.actors.push(actor);
    await this.warm(root);
    if (!this.disposed) group.add(root);
    return actor;
  }
  private async prepare(): Promise<void> {
    const save = this.world.systems.progression?.campaign;
    const roster = save ? (finaleRoster(save, 'L10') ?? []) : [];
    const named = ['mia', 'rosa', 'dale', 'okafor']
      .map(key => roster.find(e => e.civilian?.survivor?.key === key && isHealthySurvivor(e)))
      .filter(e => !!e);
    this.survivors = named.length > 0;
    const perShot = this.low ? 4 : 6;
    for (const [i, def] of shots.entries()) {
      if (this.disposed) return;
      const group = new Group();
      group.visible = false;
      this.shotGroups.push(group);
      this.stage.add(group);
      if (i === 5 && !this.survivors) {
        this.shotReady[i] = true;
        continue;
      }
      this.sets.push(montageSet(this.materials, group, def, this.low));
      const byAsset = new Map<string, Item[]>();
      for (const item of def.items) {
        const list = byAsset.get(item[0]) ?? [];
        list.push(item);
        byAsset.set(item[0], list);
      }
      // One shot's assets load together; a failed asset leaves a gap, never the whole montage.
      const guard = <T>(work: Promise<T>) =>
        work.catch(error => {
          this.errors.push(String(error));
          return undefined;
        });
      await Promise.all([...byAsset].map(([id, items]) => guard(this.batch(group, id, items))));
      await Promise.all(
        def.figures.slice(0, perShot).map(async ([infected, person, x, z, yaw = 0.55], n) => {
          const [cured, before] = await Promise.all([
            guard(this.figure(group, person, x, z, yaw + ((n % 3) - 1) * 0.3, i)),
            infected ? guard(this.figure(group, infected, x, z, yaw + ((n % 3) - 1) * 0.3, i)) : undefined,
          ]);
          if (cured && before) {
            cured.partner = before;
            cured.ill = true;
            cured.root.visible = false;
          }
        }),
      );
      if (i === 5)
        for (const [n, person] of named.entries()) {
          const actor = await this.figure(group, person!.civilian!.model ?? 'npc.civilian-man-a', -6 + n * 4, -0.5, 0.6, i);
          if (actor) {
            actor.walk = 0.5;
            actor.survivorKey = person!.civilian!.survivor?.key;
          }
        }
      if (i === 6)
        for (const { id, x, look } of [
          { id: 'npc.lab-tech-b', x: -1.2, look: 'person.voss' },
          { id: 'npc.national-guard', x: 1.2, look: 'person.ruiz' },
          this.world.systems.missions!.state.states['sam-alive']
            ? { id: 'npc.sam.aftermath', x: 0, look: 'npc.sam.aftermath' }
            : { id: 'npc.national-guard', x: 0, look: 'person.reyes' },
        ]) {
          const actor = await this.figure(group, id, x, -8 + (x === 0 ? 0.4 : 0), 0, i);
          if (!actor) continue;
          actor.walk = 0.55;
          actor.look = look;
        }
      if (i === 7)
        for (let n = 0; n < townCast.length; n++) {
          const x = -16 + n * 5.2;
          // The central homes share a continuous fence at z = -6.8.
          // Start those three walkers on the pavement outside the gate.
          const z = Math.abs(x) < 7 ? -5.76 + (n % 2) * 0.62 : -9 - (n % 2) * 1.5;
          const actor = await this.figure(group, townCast[n], x, z, 0, i);
          if (actor) actor.walk = 0.45 + (n % 3) * 0.08;
        }
      if (this.disposed) return;
      await this.warm(group);
      this.shotReady[i] = true;
    }
  }
  /** Shot for a release-relative second; -1 outside the wave/survivor montage. */
  private shotAt(seconds: number): { shot: number; start: number; end: number } | null {
    if (seconds < 8 || seconds >= 45) return null;
    if (seconds < 28) {
      const shot = Math.min(4, Math.floor((seconds - 8) / 4));
      return { shot, start: 8 + shot * 4, end: 12 + shot * 4 };
    }
    if (seconds < 34) return this.survivors ? { shot: 5, start: 28, end: 34 } : { shot: 7, start: 28, end: 34 };
    if (seconds < 40) return { shot: 6, start: 34, end: 40 };
    return { shot: 7, start: this.survivors ? 40 : 28, end: 45 };
  }
  update(view: View): void {
    const state = this.world.systems.missions?.state,
      ticks = state?.counters['epilogue-ticks'] ?? 0,
      seconds = ticks / 60;
    const front = state?.cureFront,
      phase = state?.epilogue?.phase;
    const slot = state?.epilogue ? this.shotAt(seconds) : null,
      // The film of the release goes on into the first of these pictures.
      montage = slot && this.shotReady[slot.shot] && (!view.showingFilm || view.filmShot === this.lens) ? slot : null;
    this.glow.begin(view.camera);
    if (montage) {
      const { shot, start, end } = montage;
      this.montage = true;
      view.returnsTo = this.position;
      this.glow.offset.z = away;
      this.stage.visible = true;
      for (const [i, group] of this.shotGroups.entries()) group.visible = i === shot;
      const age = seconds - start,
        span = end - start,
        def = shots[shot],
        k = Math.min(1, age / span);
      const cut = shot !== this.lastShot;
      this.lastShot = shot;
      // The dust wall rolls in from the left of frame and crosses the whole set.
      const wall = shot < 5 ? -34 + age * 15 : 40;
      this.contacts.count = 0;
      const cast = this.actors.filter(a => a.shot === shot),
        since = (a: Walker) => (shot < 5 ? (wall - a.x) / 15 : Infinity),
        look = { x: def.look[0], z: def.look[2] };
      this.people.play(shot, cast, age, since, look, { x: def.to[0], z: def.to[2] });
      for (const [n, a] of cast.entries()) this.animateActor(a, age, wall, this.people.drawn(n));
      this.light = shot < 5 ? Math.max(0, Math.min(1, (wall - look.x + 6) / 12)) : 1;
      this.contacts.instanceMatrix.needsUpdate = true;
      if (shot < 5) this.dustWall(wall, age);
      else this.dustHaze(age, 0, 26, 0.1, 7);
      const ease = k * k * (3 - 2 * k),
        aspect = Math.max(1, 1 / view.camera.aspect);
      const p = def.from.map((v, i) => v + (def.to[i] - v) * ease);
      const { lens } = this,
        said = state?.subtitle;
      lens.position.set(this.position.x + p[0] * aspect, p[1] * aspect, this.position.z + away + p[2] * aspect);
      lens.target.set(this.position.x + def.look[0], def.look[1], this.position.z + away + def.look[2]);
      lens.cast.clear();
      for (const [id, face] of this.people.faces) lens.cast.set(id, face);
      view.film(lens.placed(cameraFraming.fovDeg, 0.7, cut));
      if (said) view.filmLine.say({ text: said.text, at: this.world.tick, until: said.until }, this.world.tick);
      groundTide.origin.value.set(this.position.x + wall - 2000, this.position.z + away);
      groundTide.radius.value = shot < 5 ? 2000 : 2400;
    } else {
      const back = this.montage;
      if (back) {
        this.montage = false;
        view.returnsTo = undefined;
        this.glow.offset.z = 0;
        this.people.clear();
        if (view.filmShot === this.lens) view.endShot(false);
        view.follow();
      }
      this.stage.visible = false;
      this.lastShot = -1;
      this.light = front && seconds >= closingAt && phase !== 'done' ? 1 : undefined;
      if (front && phase !== 'done') this.release(seconds, front.radius, epiloguePull(ticks), phase === 'thanks');
      this.closingCamera(view, ticks, phase, back);
      if (epiloguePull(ticks) > 0 && phase !== 'thanks') this.cloud(view);
    }
    this.glow.end();
  }
  /** `filmed`: the film figure plays this one, only the ground under him is ours. */
  private animateActor(a: Actor, age: number, wall: number, filmed: boolean): void {
    const since = a.partner ? (wall - a.x) / 15 : Infinity;
    if (a.partner) {
      a.root.visible = !filmed && since >= 0.9;
      a.partner.root.visible = !filmed && since < 0.9;
      if (since >= 0 && since < 0.9) this.glowBurst(a.x, a.z, since);
    } else a.root.visible = !filmed;
    if (filmed) return;
    const current = a.partner && since < 0.9 ? a.partner : a;
    const rosa = a.survivorKey === 'rosa';
    const offset = Math.abs(a.x * 0.287 + a.z * 0.173) % 1;
    const distance = current.perform(age, offset, since, a.walk, rosa);
    current.root.position.z = a.z + distance;
    this.contacts.setMatrixAt(this.contacts.count++, this.contact.makeTranslation(a.x, 0.006, a.z + distance));
    current.root.rotation.y = a.walk ? -Math.PI / 2 : a.yaw;
  }
  private glowBurst(x: number, z: number, t: number): void {
    for (let i = 0; i < 3; i++)
      this.glow.puff(x + Math.sin(i * 2.1) * 0.4, 0.6 + i * 0.5, z + Math.cos(i * 2.1) * 0.4, 1.4 + t * 1.6, 0.55 * (1 - t / 0.9));
  }
  /** The rolling front of the green tide crossing a wave shot. */
  private dustWall(wall: number, age: number): void {
    const n = this.low ? 70 : 150;
    for (let i = 0; i < n; i++) {
      const u = i / n,
        z = -60 + u * 100,
        roll = Math.sin(age * 2.2 + i * 1.7);
      const lead = wall + Math.sin(i * 3.1) * 2.5 + roll * 0.8,
        height = (i % 4) * 1.6 + 0.8 + roll * 0.3;
      this.glow.puff(lead, height, z, 3.2 + (i % 5) * 0.92, 0.21);
    }
    this.dustHaze(age, wall, 0, 0.045, 0);
  }
  /** Settled dust behind the front, plus falling motes. */
  private dustHaze(age: number, wall: number, spread: number, brightness: number, base: number): void {
    const n = this.low ? 40 : 90;
    for (let i = 0; i < n; i++) {
      const a = Math.sin(i * 12.9898) * 43758.5453,
        u = a - Math.floor(a),
        b = Math.sin(i * 78.233) * 12345.678,
        v = b - Math.floor(b);
      const x = spread ? (u - 0.5) * spread * 2 : wall - u * 70,
        z = -40 + v * 70;
      if (i % 3) this.glow.puff(x, 0.4 + (i % 2) * 0.5, z, 4 + (i % 4) * 1.5, brightness);
      else {
        const fall = (age * 0.5 + u * 6) % 6;
        this.glow.puff(x * 0.4, base + 6 - fall, z * 0.4 + 8, 0.25, 0.9);
      }
    }
  }
  /** Release beat (0-8 s) and after: a glowing column from the console, the tide ring, settling motes. */
  private release(since: number, radius: number, pull: number, thanks: boolean): void {
    const seconds = releasedFor(since);
    if (seconds < 0) return;
    const ramp = Math.min(1, seconds / 0.6),
      linger = seconds < 14 ? 1 : Math.max(0.45, 1 - (seconds - 14) / 12);
    const grow = 1 + pull * 16,
      columnN = this.low ? 26 : 48,
      life = 5;
    if (!thanks)
      for (let i = 0; i < columnN; i++) {
        const h = ((seconds + (i / columnN) * life) % life) / life,
          // Two bright streams twist apart as the pressure drops.
          strand = i % 2,
          angle = strand * Math.PI + h * Math.PI * 3 + seconds * 0.64,
          r = (0.7 + h * 6.4) * grow;
        this.glow.puff(
          Math.cos(angle) * r,
          (1 + h * 34) * grow,
          Math.sin(angle) * r,
          (1.8 + h * 5.2) * grow,
          ramp * linger * 0.63 * Math.sin(Math.PI * h) ** 0.6,
        );
      }
    if (seconds < 1.4)
      for (let i = 0; i < 8; i++) {
        const t = seconds / 1.4,
          angle = i * 0.785;
        this.glow.puff(Math.cos(angle) * t * 4, 1 + (i % 3), Math.sin(angle) * t * 4, 2.5 + t * 7, (1 - t) * 0.35);
      }
    if (seconds < 10.5) {
      const ring = Math.min(radius, 85),
        fade = seconds < 8 ? 1 : Math.max(0, 1 - (seconds - 8) / 2.5),
        n = this.low ? 60 : 120;
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * Math.PI * 2 + Math.sin(i * 7.3) * 0.03,
          roll = Math.sin(seconds * 3 + i * 1.3),
          crest = Math.sin(angle * 5 + seconds) + Math.cos(angle * 9 - seconds * 2),
          r = ring * (i % 2 ? 0.93 : 1) + roll * 0.38 + crest * 0.52;
        const size = (2.15 + (i % 4) * 0.83) * (0.65 + ring / 85);
        const lift = (i % 3) * 0.38 + Math.abs(crest) * 0.46;
        this.glow.puff(Math.cos(angle) * r, 0.2 + lift, Math.sin(angle) * r, size, (0.32 + 0.078 * crest) * fade * ramp);
      }
    }
    const motes = this.low ? 40 : 90,
      spread = Math.min(Math.max(radius, 6), 26);
    for (let i = 0; i < motes; i++) {
      const a = Math.sin(i * 12.9898) * 43758.5453,
        u = a - Math.floor(a),
        b = Math.sin(i * 78.233) * 12345.678,
        v = b - Math.floor(b);
      const fall = (seconds * 0.45 + u * 7) % 7,
        r = Math.sqrt(v) * spread,
        angle = u * 40 + Math.sin(seconds * 0.7 + v * 8) * 0.14;
      this.glow.puff(Math.cos(angle) * r, 7 - fall, Math.sin(angle) * r, 0.2, 0.85 * ramp * (thanks ? 0.5 : 1));
      if (i % 3 === 0) this.glow.puff(Math.cos(angle + 1) * r, 0.35, Math.sin(angle + 1) * r, 4 + u * 3, 0.07 * ramp);
    }
  }
  /** On the way up the view goes through a bank of the glowing dust; in it the streets give way to the map of the valley. */
  private cloud(view: View): void {
    const { position } = view.camera,
      far = position.distanceTo(view.cameraTarget) / overviewFromM,
      thick = Math.exp(-(((far - 1) / 0.45) ** 2));
    this.ahead.subVectors(view.cameraTarget, position).normalize();
    this.origin.setFromMatrixPosition(this.matrixWorld);
    for (let i = 0; i < 5; i++) {
      const at = this.puffAt.copy(position).addScaledVector(this.ahead, 60 + i * 14).sub(this.origin);
      this.glow.puff(at.x + 34 * Math.sin(i * 2.4 + far * 3), at.y, at.z + 26 * Math.cos(i * 2.4), 190, 0.36 * thick);
    }
  }
  private closingCamera(view: View, ticks: number, phase: string | undefined, cut = false): void {
    const pull = epiloguePull(ticks),
      console = this.world.systems.missions?.def.anchors['cure-console'];
    if (!console) return;
    const shot = l10Closing.camera(console, view.camera.aspect, l10Closing.seat(this.world));
    if (phase === 'thanks' || (ticks >= closingAt * 60 && pull === 0)) {
      view.camera.near = 0.1;
      view.camera.far = 600;
      view.camera.updateProjectionMatrix();
      view.cinematic({ position: shot.position, target: shot.target }, cut);
    } else if (pull > 0) {
      const fov = cameraFraming.fovDeg + (55 - cameraFraming.fovDeg) * pull;
      // Fit the complete long L10 rectangle at every aspect ratio, with a margin, at a steep enough
      // angle that the farms, the restricted zone, the hangar and the complex read as separate places.
      const bounds = this.world.systems.districts!.nav,
        centreX = (bounds.min[0] + bounds.max[0]) / 2,
        centreZ = (bounds.min[1] + bounds.max[1]) / 2;
      const halfX = (bounds.max[0] - bounds.min[0]) / 2,
        halfZ = (bounds.max[1] - bounds.min[1]) / 2;
      // Portrait looks along the long route so it uses the tall frame.
      const ox = view.camera.aspect < 1 ? -1.1 : -0.05,
        oz = view.camera.aspect < 1 ? 0.05 : 1.1;
      const lateral = Math.hypot(ox, oz),
        length = Math.hypot(1, lateral);
      const across = (halfX * Math.abs(oz) + halfZ * Math.abs(ox)) / lateral;
      const up = (halfX * Math.abs(ox) + halfZ * Math.abs(oz)) / (lateral * length);
      const depth = (halfX * Math.abs(ox) + halfZ * Math.abs(oz)) / length;
      const height = ((Math.max(across / view.camera.aspect, up) / Math.tan((fov * Math.PI) / 360) + depth) / length) * 1.06;
      const [sx, sy, sz] = shot.position,
        [tx, , tz] = shot.target;
      const x = tx + (centreX - tx) * pull,
        z = tz + (centreZ - tz) * pull;
      // At kilometre heights the gameplay near plane loses the millimetre separation between terrain layers.
      view.camera.near = Math.max(0.1, (sy + height * pull) * 0.05);
      view.camera.far = Math.max(600, height * length * 6);
      view.camera.updateProjectionMatrix();
      view.cinematic({
        position: [x + (sx - tx) * (1 - pull) + height * ox * pull, sy + height * pull, z + (sz - tz) * (1 - pull) + height * oz * pull],
        target: [x, shot.target[1] * (1 - pull), z],
        fovDeg: fov,
      });
    }
  }
  mask(): void {
    /* The montage stage stands far from the level; nothing is hidden (keeps every light set and pipeline). */
  }
  dispose(): void {
    this.disposed = true;
    this.people.clear();
    this.contacts.geometry.dispose();
    this.contacts.material.dispose();
    this.contacts.dispose();
    this.cast.dispose();
    for (const { geometry, map } of this.sets) {
      geometry.dispose();
      if (map) this.materials.releaseTexture(map);
    }
    for (const batch of this.batches) batch.dispose();
    for (const geometry of this.batchGeometry) geometry.dispose();
    for (const material of this.batchMaterials.values()) material.dispose();
    this.glow.dispose();
    this.removeFromParent();
    void this.registry.dispose();
    groundTide.radius.value = -1;
  }
}
