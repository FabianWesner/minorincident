/// <reference types="vite/client" />
import { emotionField } from '../../../../src/render/characters/emotion/field';
import { prepareWeapon } from './weaponPoints';
import { CutAhead } from './cutAhead';
// Film figures at the places of the game's bodies. Reads the simulation, writes nothing into it.
import { eyeRange, inPicture } from './eyeRange';
import { onVehicleStep } from '../../../../src/data/vehicleDoors';
import { Box3, BufferAttribute, BufferGeometry, DefaultLoadingManager, Group, type Matrix4, MeshBasicNodeMaterial, DoubleSide, Mesh, Scene, SkinnedMesh, Vector3, WebGPUCoordinateSystem, WebGPURenderer } from 'three/webgpu';
import { cameraNear, cameraPosition, cameraProjectionMatrix, color, float, mix, normalView, positionView, positionWorld, uniform, vec3, vec4 } from 'three/tsl';
import type { CrowdView as LiveCrowd } from '../../../../src/render/CrowdView';
import type { Lighting } from '../../../../src/render/Lighting';
import { pickBodies } from '../../../../src/render/characters/PickBodies';
import type { View } from '../../../../src/render/View';
import { Fists } from './fists';
import { stepShare } from '../../../../src/render/characters/film/figureViews';
import { HitBearing } from './hitBearing';
import { Answers, type Source } from './answers';
import { catalog } from '../../../../src/data/actions/catalog';
import { meleeChains } from '../../../../src/data/meleeCombos';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { Crowd, layers, packLater } from '../../../filmlab/crowd';
import { shelf } from '../../../filmlab/figure';
import { backend, RigLight } from '../../../filmlab/light';
import { rigs } from '../../../filmlab/rigs';
import type { Shared } from '../../../filmlab/surfaces';
import { enlist } from '../../cast';
import { hands } from '../../page/things';
import { isLoad } from '../../core/carried';
import { matching, rehearseRise, type Prepared } from '../../../filmpack/holds';
import { World } from '../../core/world';
import { life, richFace } from '../../life/show';
import { armoury, Doll, files, lights, readAhead, specks } from '../../page/doll';
import { sleeves } from '../../page/sleeves';
import { pictures, type Stock } from '../../page/stock';
import { filmStage, type FilmStage } from '../../../../src/render/filmStage';
import { assaultOf } from './assault';
import { cue } from './cue';
import { type Prey, preyOf, touchOf } from './attacks';
import { Beside } from './beside';
import { remembered } from './ground';
import { stationSteps } from './treads';
import { guns, Hands } from './guns';
import { Moods } from './moods';
import { boards, Rests } from './rest';
import { Held } from './things';
import { ease } from '../../core/math';
import { LensVeil } from './lensVeil';
import { outOfTheDark } from './doorDark';
import type { RoutineProps } from '../../../../src/render/npc/RoutineProps';
import { levelConfig } from '../../../../src/presentation/levelPresentation';
import { deferred } from '../../../../src/presentation/deferred';
import { Moves, type One } from './moves';
import { casting, film as kinds, eyes } from './given';
import { Solids } from './solids';
import { endsOf, mirror, play } from './tape';
import { prepare, prepareLater } from './cloud';
import { FollowThrough } from './followThrough';
import { Touches } from './touches';
import { markOf, measures, running } from '../../../filmpack/fitted';
import { Children } from './brother';
import { firstFiles, reserveOpening, restoredCast } from './appear';
import { expected, horizon } from './horizon';
import { schedule } from './schedule';
import { filmed, lookOf, person, worn } from './who';
import { Riders } from './riders';
import { Understudies } from './understudies';
import { weaveTexture } from '../../../filmlab/weave';
import weaveSource from '../../../filmlab/weave.ts?raw';
import { loadWeave } from '../../../filmpack/loadWeave';
import { nearby } from '../../../filmlab/thin';
import { Near } from '../../../filmpack/near';
import { Severed } from './severed';

/** From config.ts. */
const code = import.meta.glob<string>(['../../core/{aside,down,math,pose,skeleton,skinning,surface}.ts', '../../page/joints.ts'], { query: '?raw', import: 'default', eager: true });
running.mark = markOf(measures.map(n => code[Object.keys(code).find(f => f.endsWith(`/${n}.ts`))!]));
export function prepareOpening(id: string) {
  for (const who of expected(id)) {
    if (kinds[who]) readAhead(who);
  }
}

const riseVersion = running.mark + ':' + markOf([code[Object.keys(code).find(f => f.endsWith('/down.ts'))!]]);
async function readHolds(who: string): Promise<Prepared | undefined> {
  if (who === 'heroine') return;
  try {
    const response = await fetch('/film/' + who + '.rise.json');
    if (response.ok) return await response.json();
  } catch {
    // Older packs and offline players use the original search.
  }
}
for (const [who, { motion, light }] of Object.entries(kinds)) { enlist(who, { file: '', motion }); files[who] = `/film/${who}.glb`; if (light) { lights[who] = `/light/${who}.glb`; specks[who] = `/light/${who}.lod2.glb`; } }
// She is in every level: read while the menu is open, and again for the next one as soon as a level is over.
readAhead('heroine');
// The first close view can build the cloth shader during play, even after scene warm-up.
const threads = loadWeave(markOf([weaveSource])).then(data => {
  weaveTexture(data);
});
shelf.at = '/film/';
hands.shield = '/film/riot-shield.glb'; hands.stick = '/film/cane.glb';
for (const g of guns) armoury.add(g);
/** The game tells its figures nothing of its renderer. */
let renderer: WebGPURenderer | undefined;
const seen = (r: WebGPURenderer) => { renderer = r; };
const init = WebGPURenderer.prototype.init;
WebGPURenderer.prototype.init = function (this: WebGPURenderer) { seen(this); return init.call(this); };

/** The light the game gives its own people (PaletteMaterial): sky and ground, the moon's lift, lamps, windows and fires. Its sun or moon is the key. */
class StreetLight extends RigLight {
  constructor(private readonly game: Lighting) { super(); }
  /** The game's figureFill of a crowd, and what its painted infected get on top by night. */
  readonly crowd = uniform(2);
  readonly night = uniform(0.8);
  /** The heroine's own key, whatever the night does. */
  readonly own = uniform(1.4);
  override fill(n: never) { return this.street(n, this.crowd); }
  private street(n: never, lift: ReturnType<typeof uniform>) {
    const g = this.game, up = (n as unknown as { y: ReturnType<typeof float> }).y, look = g.look.nodes;
    const sky = mix(g.groundAmbient, g.skyAmbient, up.mul(0.5).add(0.5)).mul(look.ambientStrength).mul(look.hemisphereIntensity.mul(2)).mul(g.intensity);
    // Grey, not the colour of the moon: that is what keeps clothes and skin their own colour.
    return sky.add(g.rim.mul(0.6 * 0.9).mul(lift as never)).add(g.field.sample().mul(up.mul(0.35).add(0.65)));
  }
  /** The turquoise edge by which one finds her among many, on every way her surfaces are drawn. */
  readonly edge = uniform(0.5);
  /** Metres by which she counts as nearer to the camera: whoever presses against her does not cover her, walls and cars do. Close up it is little, or faces cut through each other. */
  readonly ahead = uniform(0.3);
  /** What the light at the camera does for hair: dark locks show their colour in it, or they would be a black hole in the night. */
  readonly locks = uniform(new Vector3(2.4, 2, 1.7));
  /** How bright she gets, and from where on it slows down: white socks and soles stay cloth and rubber, not lamps. */
  readonly most = uniform(0.7);
  readonly bends = uniform(0.35);
  /** What is left of the sun, of her own light and of her edge. All of it was found by night; by day the same would burn out skin, hair and white cloth. */
  readonly left = { sun: 1, own: 1, edge: 1 };
  private tame(lit: import('three/webgpu').Node<'vec3'>) {
    const peak = lit.r.max(lit.g).max(lit.b).max(1e-4).toVar(), room = this.most.sub(this.bends);
    return lit.mul(peak.sub(this.bends).max(0).div(room).negate().exp().oneMinus().mul(room).add(peak.min(this.bends)).div(peak));
  }
  /** 1 while a film is on: everybody's skin keeps its colour in the light of a close shot, as hers always does. */
  readonly film = uniform(0);
  byDay(day: number) {
    Object.assign(this.left, { sun: 1 - 0.35 * day, own: 1 - 0.5 * day, edge: 1 - 0.6 * day });
    // At every hour of the game: her hair warm instead of pale, the copper by which one finds her, and dead eyes as red as those of the game's own figures.
    this.locks.value.set(2.4, 1.4, 0.8);
    this.ember.value = 3.5;
  }
  outline(meshes: Iterable<{ material: unknown }>) {
    type Drawn = { colorNode: ReturnType<typeof vec4> };
    for (const own of new Set([...meshes].map(m => m.material as { name: string; userData: { again?: (...a: unknown[]) => Drawn } }))) {
      const again = own.userData.again;
      if (again) own.userData.again = (...a) => {
        const m = again(...a), rim = normalView.dot(positionView.negate().normalize()).abs().oneMinus().pow(1.7).mul(this.edge);
        const lit = (own.name === 'film_hair' ? m.colorNode.rgb.mul(this.locks) : m.colorNode.rgb).add(color('#80ddce').mul(rim)).toVar();
        m.colorNode = vec4(this.tame(lit), m.colorNode.a);
        // By corner, not by pixel: depth written by the pixel keeps the card from skipping what is hidden, 2 ms where the crowd is thickest.
        const seen = cameraProjectionMatrix.mul(vec4(positionView, 1)).toVar(), nearer = cameraProjectionMatrix.mul(vec4(positionView.xy, positionView.z.add(this.ahead).min(cameraNear.negate().mul(1.01)), 1)).toVar();
        (m as { vertexNode?: unknown }).vertexNode = vec4(seen.xy, nearer.z.div(nearer.w).mul(seen.w), seen.w);
        return m;
      };
    }
  }
  /** The first shader of each sort and kind. */
  private readonly worn = new Map<string, ReturnType<typeof vec4>>();
  /** Who presses around her stands darker in every light where the game wants it so, as in PaletteMaterial: that is how one finds her in a crowd. */
  press(meshes: Iterable<{ material: unknown }>, sort: string) {
    type Drawn = { name: string; colorNode: ReturnType<typeof vec4> };
    const g = this.game, close = positionWorld.xz.sub(g.hero.xz).length().smoothstep(3.4, 1.6).mul(g.heroSurfaceFill.greaterThan(0).select(0.55, 0)).oneMinus();
    for (const own of new Set([...meshes].map(m => m.material as Drawn & { userData: { sort?: string; threat?: number; alike?: string; again?: (...a: unknown[]) => Drawn } }))) {
      const again = own.userData.again;
      own.userData.sort = 'crowd';
      own.userData.threat = Number(sort === 'ill');
      // Limbs that fly wear these: one shader for all as well. An eye keeps its own, its pupil belongs to one body.
      const key = own.userData.alike ?? '', first = this.worn.get(key);
      if (first) own.colorNode = first;
      else if (own.userData.alike && !/eye|emissive/.test(own.name)) this.worn.set(key, own.colorNode);
      if (again) own.userData.again = (...a) => { const m = again(...a); const lit = m.colorNode.rgb.mul(close).toVar(); m.colorNode = vec4(/eye|emissive/.test(own.name) ? lit : mix(lit, this.tame(lit), this.film), m.colorNode.a); return m; };
    }
  }
  /** The same light and the same shadows with another fill, for all of a kind. */
  for(who: string): RigLight {
    const l = Object.create(this) as RigLight;
    if (who === 'heroine') l.fill = ((n: never) => {
      const k = (n as unknown as ReturnType<typeof vec3>).dot(cameraPosition.sub(positionWorld).normalize().add(vec3(0, 0.6, 0)).normalize()).mul(0.5).add(0.5);
      return mix(vec3(0.66, 0.66, 0.72), vec3(1, 0.97, 0.9), k.mul(k)).mul(this.own).add(this.street(n, this.crowd).mul(0.2));
    }) as never;
    else {
      const fallback = Number(kinds[who].ill);
      const threat = uniform(fallback).onObjectUpdate(({ material }) => material?.userData.threat ?? fallback);
      l.fill = ((n: never) => this.street(n, this.crowd.mul(this.game.nightThreat.mul(this.night).mul(threat).add(1)) as never)) as never;
    }
    return l;
  }
}
/** Metres of the ray to her, from the lens above a group, on which nobody covers her. */
const overGroup = 1.6;
/** `?near=10`: the whole bodies of so many kinds lie on the graphics card at once, of those that stand near. Without it those of all. */
const places = Number(new URLSearchParams(location.search).get('near') ?? 0);
/** Whatever only throws a shadow is one shape for each kind, whatever it wears: one draw instead of one for each material. */
class Throng extends Crowd {
  private freshCuts = false;
  private *streamMeshes(stock: Stock) {
    const { initialCuts } = stock;
    const full = initialCuts?.full ?? stock.model.meshes;
    yield [initialCuts ? undefined : stock.speck, ['small', 'veil']] as const;
    yield [initialCuts?.light ?? stock.light, ['small', 'picture', 'veil']] as const;
    yield [full, initialCuts ? ['film', 'picture', 'veil'] as const : ['film', 'veil'] as const] as const;
    for (const meshes of stock.carried?.sizes ?? []) yield [meshes, ['film', 'veil']] as const;
    // Some openings have no infected at rehearsal. Compile the shared
    // fresh wound against each real target when the first one streams in.
    if (this.freshCuts) return;
    const wound = stock.cuts.done.get('head')?.mine;
    if (!wound) return;
    yield [[wound], ['film', 'picture', 'small']] as const;
    this.freshCuts = true;
  }
  // Compile detached copies. Live batches have zero instances until somebody wears them.
  async warm(stock: Stock, live: LiveCrowd, camera: View['camera'], pause: () => Promise<void>) {
    const scene = new Scene(), eye = camera.clone();
    eye.layers.enableAll();
    for (const texture of pictures([...stock.model.meshes, ...(stock.light ?? []), ...(stock.speck ?? [])])) {
      await pause();
      renderer!.initTexture(texture);
    }
    for (const [parts, ways] of this.streamMeshes(stock)) {
      if (!parts) continue;
      for (const m of parts) for (const way of ways) {
        if (!m.visible || this.batches[way].has(m.geometry)) continue;
        await pause();
        await packLater(m.geometry, way === 'small' ? 'light' : 'all', pause);
        await pause();
        const { mesh, geometry } = this.batch(m, way);
        mesh.visible = false;
        geometry.instanceCount = 0;
        const copy = new Mesh(geometry, mesh.material);
        copy.frustumCulled = false;
        scene.add(copy);
        await pause();
        // The game queue compiles against the real scene, HDR target and capture passes.
        if (live.warmBatch) await live.warmBatch(copy);
        else await renderer!.compileAsync(scene, eye);
        copy.removeFromParent();
      }
    }
  }
  get draws() { return this.batches; }
  private readonly prepared = new WeakMap<Doll, number>();
  private spare = -1;
  /** A restored crowd arrives after the four loading passes. Warm one changed
   * body per frame with zero bone matrices, so all its triangles have zero area.
   * The real instances keep their poses and draw immediately at any distance. */
  prepare(d: Doll) {
    if (!d.lost.length || !d.full || this.prepared.get(d) === d.lost.length) return false;
    this.prepared.set(d, d.lost.length);
    const missing = (d.model.meshes as Mesh[]).filter(m => m.visible && !isLoad(m.name) && !this.batches.picture.has(m.geometry));
    if (!missing.length) return false;
    if (this.spare < 0) {
      this.spare = this.take();
      this.data.fill(0, Crowd.at(this.spare), Crowd.at(this.spare) + this.stride);
    }
    for (const m of missing) this.add(m, this.spare, 0, 0, 0, 'picture');
    return true;
  }
  /** By the shape of a part: the whole, or nothing where another part stands for it. */
  private readonly one = new Map<BufferGeometry, SkinnedMesh | undefined>();
  /** And by what the part is made of, for whoever has lost a limb: its shadow falls on other figures only, and keeps the limb. */
  private readonly cut = new Map<unknown, SkinnedMesh | undefined>();
  single(parts: Mesh[]) {
    const list = (parts as SkinnedMesh[]).filter(m => !isLoad(m.name)), made = new BufferGeometry(), count = list.reduce((n, m) => n + m.geometry.attributes.position.count, 0), index: number[] = [];
    for (const [name, s, Kind] of [['position', 3, Float32Array], ['normal', 3, Float32Array], ['skinIndex', 4, Uint16Array], ['skinWeight', 4, Float32Array]] as const) {
      const d = new Kind(count * s);
      let at = 0;
      for (const m of list) { const a = m.geometry.attributes[name]; for (let i = 0; i < a.count; i++) for (let k = 0; k < s; k++) d[at++] = a.getComponent(i, k); }
      made.setAttribute(name, new BufferAttribute(d, s));
    }
    let from = 0;
    for (const m of list) { for (const k of m.geometry.index!.array) index.push(from + k); from += m.geometry.attributes.position.count; }
    made.setIndex(index);
    const all = new SkinnedMesh(made, list[0].material), size = (m: Mesh) => m.geometry.attributes.position.count, main = list.reduce((a, b) => (size(b) > size(a) ? b : a));
    for (const m of list) { this.one.set(m.geometry, m === main ? all : undefined); if (!this.cut.has(m.material)) this.cut.set(m.material, m === main ? all : undefined); }
  }
  override add(m: Mesh, ...rest: Parameters<Crowd['add']> extends [unknown, ...infer R] ? R : never) {
    // What may come loose keeps a shadow of its own: it lies somewhere else then.
    if (rest[4] !== 'shade' || isLoad(m.name)) return super.add(m, ...rest);
    const all = (this.one.has(m.geometry) ? this.one : this.cut).get(this.one.has(m.geometry) ? m.geometry : (m.material as never));
    if (all) super.add(all, ...rest);
  }
}
/** Seen by the game's sun and headlights alone. */
const casts = 3;
const step = 1 / 60;
/** All but the heroine are moved in a worker, one picture later: only so 95 % of the pictures stay under 17 ms at zoom 0.5 (measured 29 December). `?worker=0`: everything in one. */
const apart = new URLSearchParams(location.search).get('worker') !== '0';
const v3 = new Vector3();

/** The film of the level that is played. The game's health bars and mouse ask one object for all levels, so it is changed once and asks here. */
let now: Film | undefined;
const show = (film: Film) => { now = film; };
const { bounds, top } = { bounds: pickBodies.bounds.bind(pickBodies), top: pickBodies.top.bind(pickBodies) }, box = new Box3();
pickBodies.bounds = (id: number, out: Box3, onto?: Matrix4) => now?.bounds(id, out, onto) ?? bounds(id, out, onto);
export const finishCast = () => now?.finishCast();
export const drawnByCrowd = (id: number) => now?.understudies.plays(id) ?? false;
// Settle lets the feet leave the seat at this point, on the page or in the worker.
export const seated = (id: number) => {
  const o = now?.all.get(id);
  return o?.seated ?? ((o?.d.figure.repose?.sits ?? 0) >= 0.03);
};
export const headOf = (id: number, out: Vector3) => now?.head(id, out) ?? false;
pickBodies.top = (id: number, onto: Matrix4) => now?.bounds(id, box, onto)?.max.y ?? top(id, onto);

export class Film {
  private readonly root = new Scene();
  private readonly shared: Shared;
  private readonly lit = new Map<string, Shared>();
  readonly crowd = new Throng();
  private near?: Near;
  private readonly ground = new World();
  private readonly cutsAhead = new CutAhead();
  private prepareFight(player: Doll) {
    this.cutsAhead.step(this.all.values(), this.stocks, player);
    prepareWeapon(player);
  }
  private readonly stocks = new Map<string, Stock>();
  private readonly land: ReturnType<typeof remembered>;
  private readonly moves: Moves<Doll>;
  private readonly moods: Moods;
  private readonly rests: Rests;
  private readonly held = new Held();
  get all() { return this.moves.all; }
  /** The worker, if it has one. */
  beside?: Beside;
  /** Milliseconds a picture gives to laying down who came into reach dead. */
  patience = 2;
  private pictures = 0;
  private tick = -1; private owed = 0; private ready = false;
  /** Who has a body just now, by what it does. */
  get bodies() {
    const n: Record<string, number> = {};
    for (const { d: { figure: f } } of this.all.values()) { const k = f.body.asleep ? 'asleep' : f.light ? 'light' : f.mode + (f.dead ? ' dead' : '') + (f.actor.name ? ' ' + f.actor.name : ''); n[k] = (n[k] ?? 0) + 1; }
    return n;
  }
  /** How far, in metres across the ground, hips are from where the game has the body: middle and worst, and who lies or stands here but not there. */
  get astray() {
    const up: number[] = [], down: number[] = [], wrong: string[] = [];
    for (const [id, o] of this.all) {
      const { d: { figure: f }, e } = o;
      const lies = this.moves.lying(o), far = Math.hypot(f.skin.hip[0] - e.transform.x, f.skin.hip[2] - e.transform.z);
      (lies ? down : up).push(far);
      if (far > 1.2) wrong.push(`${id} ${o.who} ${far.toFixed(1)} m off, ${f.mode}${f.body.asleep ? ' asleep' : ''}, game ${e.transform.x.toFixed(1)} ${e.transform.z.toFixed(1)}, moved ${Math.hypot(e.transform.x - o.from[0], e.transform.z - o.from[1]).toFixed(1)} since it lies`);
      if (lies === (f.mode === 'up')) wrong.push(`${id} ${e.infected?.state ?? e.civilian?.state ?? ''} ${f.mode}`);
    }
    const tell = (a: number[]) => (a.sort((x, y) => x - y), { n: a.length, middle: a[a.length >> 1], worst: a[a.length - 1] });
    return { standing: tell(up), lying: tell(down), wrong };
  }
  /** Milliseconds of motion by what a figure does. */
  get by() { return this.beside?.last?.by ?? this.moves.by; }
  get count() { return this.beside?.last?.count ?? this.moves.count; }
  /** `beside`: of the worker. */
  readonly cost = { cut: 0, beside: 0, old: 0, motion: 0, life: 0, place: 0, shadows: 0, frames: 0, ticks: 0 };
  /** What a film scene lets people do here; without one it is the game itself. */
  private readonly stage: FilmStage; private takes = 0;
  constructor(private readonly world: SimWorld, private readonly live: LiveCrowd, private readonly lighting: Lighting) {
    this.stage = filmStage(world);
    this.shared = { light: new StreetLight(lighting), ao: { value: float(1) }, detail: undefined, crowd: this.crowd } as Shared;
    this.shared.light.set(rigs.night());
    this.ground.flat = false;
    this.ground.land = this.land = remembered(stationSteps(world.systems.districts, (x, z) => live.street?.(x, z) ?? world.systems.districts?.groundHeight(x, z) ?? 0));
    this.moves = new Moves<Doll>(this.stage.world, this.ground, (at, height) => (!this.crowd.sees(at, height) ? 0 : this.crowd.inside ? 2 : 1));
    this.moods = new Moods(this.stage.world, this.moves.all, world);
    this.severed = new Severed(world);
    this.riders = new Riders(world, (e, who) => this.dressed(e, who));
    this.rests = new Rests(this.stage.world, this.moves.all, this.land, () => casting?.props?.(world));
    // There a hit also shows for a moment.
    if (casting?.strict) this.crowd.flashes = new Map();
    // In a level of the game whoever falls comes to rest against its walls and cars.
    if (casting?.strict) this.moves.solids = new Solids(world, this.ground).put;
    if (apart) { this.beside = new Beside(this.stage.world, this.land); this.moves.mine = o => o.e.id === 1; }
    this.moves.asks = e => assaultOf(world, e);
    this.touches = new Touches(world, id => this.all.get(id)?.d.figure);
    this.stopHits = world.events.on('combat.hit', s => {
      if (s.type !== 'combat.hit') return;
      const source = s.targetId === 1 ? world.entities.get(s.sourceId) : undefined;
      if (source?.infected) {
        this.bearing.add(s.tick, source.transform, s.position, s.amount);
        this.answers.add(s);
        return;
      }
      if (s.sourceId !== 1 || catalog[s.actionId]?.category !== 'melee') return;
      const combo = world.entities.get(1)?.survivor?.attack?.combo ?? 0;
      const hit = { ...s, beat: meleeChains[s.actionId]?.[combo] ?? '' };
      this.moves.impact(hit);
      this.beside?.impacts.push(hit);
    });
    this.stopShots = world.events.on('ally.attack', s => { if (s.type !== 'ally.attack' || !s.from) return; if (this.beside) this.beside.shot(s.sourceId); else this.all.get(s.sourceId)?.gun?.shot(); });
    this.stopHers = world.events.on('combat.attack', s => { if (s.type === 'combat.attack' && s.sourceId === 1) this.all.get(1)?.hands?.attack(s.actionId); });
    this.root.name = 'film';
    // Nothing in here has a place of its own: the bones hold it all.
    this.root.matrixWorldAutoUpdate = this.thrown.matrixWorldAutoUpdate = false;
    // Threads and pores do not show from the game's camera, not even at its closest: only for cameras that go nearer.
    this.crowd.near = 700;
    this.root.add(this.crowd.root, this.thrown);
    live.add(this.root);
    show(this);
    Object.assign(globalThis, { film: this });
  }
  /** Where a figure is drawn, for health bars and the mouse; nothing for whom the game draws itself. The drawn joints and a little flesh about them, above the head's the skull: a hand stretched out counts, as in the game. */
  bounds(id: number, out: Box3, onto?: Matrix4) {
    const o = this.all.get(id), f = o?.d.figure;
    if (!f) return;
    const { place } = f.skin, k = f.s.height / 1.8, at = endsOf(o!.who, f.s.joints);
    out.makeEmpty();
    for (const j of at) out.expandByPoint(v3.fromArray(place[j]));
    out.expandByScalar(0.08 * k);
    out.expandByPoint(v3.fromArray(place[at[0]]).setY(v3.y + 0.24 * k));
    return onto ? out.applyMatrix4(onto) : out;
  }
  /** The middle of a head; false: not one of ours. */
  head(id: number, out: Vector3) {
    const f = this.all.get(id)?.d.figure;
    if (!f) return false;
    out.fromArray(f.skin.place[f.s.joints.indexOf('head')]).y += 0.11 * f.s.height / 1.8;
    return true;
  }
  /** The muzzle of whoever fires now, as the next picture shows it. */
  fires(id: number) { const o = this.all.get(id); if (o && !o.out && !o.laid) this.moves.fires(o); }
  /** The figures of this level; nothing: all there are. Whoever is not among them stays the game's for good. */
  chosen?: ReadonlySet<string>;
  order?: ReturnType<typeof schedule>;
  private cancelled = false;
  private streaming?: Promise<void>;
  private lastView?: View;

  finishCast() {
    if (this.lastView) this.streaming ??= this.stream(this.lastView);
    return this.streaming;
  }
  private children?: Children;
  private sorts = new Map<string, Shared>();
  async load(cast = Object.keys(kinds)) {
    if (casting?.strict && kinds.brother) {
      if (!cast.includes('brother')) cast = [...cast, 'brother'];
      this.children = new Children(this.ground, () => new Doll(this.lit.get('brother')!, this.stocks.get('brother')!, 'brother', this.ground));
    }
    this.chosen = new Set(cast);
    if (casting?.strict && casting.table && this.world.level && !places) {
      const here = this.world.entities.get(1)?.transform;
      // The measured approaches begin at the start of a level. After a checkpoint somebody else may step up at any moment (the Mega two seconds in).
      const approach = restoredCast(this.world, cast) ?? (here ? horizon(this.world.level.id, this.world.entities.iterate(), here, filmed) : undefined);
      if (this.children) approach?.set('brother', 0);
      if (approach) reserveOpening(this.world, approach, casting.table);
      const opening = new Set<string>();
      if (!approach) {
        for (const e of this.world.entities.iterate()) {
          if (person(e)) opening.add(lookOf(e));
        }
      }
      this.order = schedule(this.world.level.id, cast, casting.table, opening, undefined, approach);
      cast = this.order.first;
    }
    const learnt: Promise<void>[] = [threads], ahead = 8;
    backend.gl = renderer!.coordinateSystem !== WebGPUCoordinateSystem;
    for (const s of [this.shared.light.key, this.shared.light.rim]) s.zScale.value.set(...((backend.gl ? [0.5, 0.5] : [1, 0]) as [number, number]));
    // The loading bar counts files. A figure is as much work as many of them.
    const steps = cast.flatMap(who => Array.from({ length: 12 }, (_, i) => `film:${who}:${i}`)), step = (n: number) => { while (n--) DefaultLoadingManager.itemEnd(steps.pop()!); };
    for (const s of steps) DefaultLoadingManager.itemStart(s);
    try { for (const [i, who] of cast.entries()) {
      if (i + ahead < cast.length) readAhead(cast[i + ahead]);
      if (!i) cast.slice(0, ahead).forEach(readAhead);
      await this.stock(who, learnt, step);
      step(4);
    }
    await Promise.all(learnt); } finally { step(steps.length); }
    for (const s of [this.shared.light.key, this.shared.light.rim]) s.camera.layers.mask = (1 << layers.shade) | (1 << casts);
    if (places) (this.near = new Near(this.crowd, places, renderer)).add(this.stocks);
    this.ready = true;
  }
  private async stock(who: string, learnt: Promise<void>[], step: (n:number)=>void, pause:()=>Promise<void> = async()=>{}, background = false) {
      const sorts = this.sorts;
      // One light for each sort: its nodes are part of the shader that all of them share.
      const sort = who === 'heroine' ? who : kinds[who].ill ? 'ill' : 'well', lit = sorts.get(sort) ?? ({ ...this.shared, crowdHair: who !== 'heroine', light: (this.shared.light as StreetLight).for(who) } as Shared);
      sorts.set(sort, lit);
      this.lit.set(who, lit);
      const baked = readHolds(who);
      const stock = await Doll.stock(who, lit, pause, who === 'heroine' ? undefined : nearby, background);
      await pause();
      if (who === 'heroine') (this.shared.light as StreetLight).outline(stock.model.meshes);
      else (this.shared.light as StreetLight).press([...stock.model.meshes, ...(stock.light ?? []), ...(stock.speck ?? [])], sort);
      step(4);
      await pause();
      for (const few of [stock.light, stock.speck]) if (few) this.crowd.single(few);
      // The first cut of each limb worked out before play begins; whoever dies in the street loses one more often than not.
      if (kinds[who].ill) {
        const cuts = Doll.foresee(who, stock, lit, pause, background);
        cuts.catch(() => {});
        learnt.push(cuts);
      }
      step(4);
      await pause();
      // The motion worker searches for the handhold before acknowledging learn().
      // Only bodies moved here need the same search on the page.
      const holds = stock.model.digest && stock.model.fitted?.skeleton === stock.skeleton
        ? matching(await baked, stock.model.digest, riseVersion) : undefined;
      if (!this.beside || who === 'heroine') rehearseRise(stock.skeleton, holds);
      await pause();
      if (background && kinds[who].ill) await prepareLater({ figure: { s: stock.skeleton }, model: stock.model }, pause);
      else if (who === 'heroine' || kinds[who].ill) {
        prepare({ figure: { s: stock.skeleton }, model: stock.model });
      }
      if (this.beside && who === 'heroine') this.beside.skin = { rind: stock.skeleton.rind, height: stock.skeleton.height };
      if (this.beside && who !== 'heroine' && who !== 'brother') {
        // The worker needs the rig and shape list, both already on the stock.
        learnt.push(this.beside.learn({ holds, who, motion: kinds[who].motion, skeleton: stock.skeleton, spec: life(stock.model), rich: richFace(stock.model), load: (stock.model.meshes as Mesh[]).filter(m => isLoad(m.name)).flatMap(m => [...(m.userData.rest as Float32Array)]), thing: stock.carried?.cloud }));
      }
      this.stocks.set(who,stock);
      return stock;
  }
  /** Whom a running scene shows, and whom the level needs from its present checkpoint on. */
  private nextScene(view: View) {
    const files = [...(view.filmShot?.players ?? [])].flatMap(id => { const e = this.stage.world.entities.get(id); return e ? (filmed(e) ?? []) : []; });
    return casting?.table ? [...files, ...firstFiles(this.world, casting.table)] : files;
  }
  private async stream(view: View) {
    if (!this.order?.later.length) return;
    let start = 0;
    const pause = async () => {
      if (this.cancelled) throw Error('Level closed');
      if (performance.now() - start < 0.85) return;
      await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve,0)));
      if (this.cancelled) throw Error('Level closed');
      start = performance.now();
    };
    for (let remaining = this.order.later.length; remaining > 0; remaining--) {
      const who = this.order.next(this.world.entities.iterate(), eyeRange(view).mid, filmed, this.nextScene(view));
      try {
        await pause();
        const learnt: Promise<void>[] = [];
        const stock = await this.stock(who,learnt,()=>{},pause,true);
        await Promise.all(learnt);
        try {
          await this.crowd.warm(stock, this.live, view.camera, pause);
        } catch (error) {
          if (this.cancelled) return;
          // The complete model can still use the renderer's normal first draw.
          console.warn('[film] warm-up failed', who, error);
        }
        await pause();
        this.order.complete(who);
      } catch (error) {
        if (this.cancelled) return;
        console.warn('[film] late stock',who,error);
      }
    }
  }
  /** What people hold, after the game's crowd has laid out what its own hold: once a picture, with the figures as they are drawn in it. */
  things(props: RoutineProps) {
    for (const [id, o] of this.all) if (!o.laid && o.rest?.thing !== undefined) this.held.lay(o.d, o.rest, id, props, o.e, this.world.tick);
    this.held.end(props);
    const her = this.all.get(1);
    if (her) eyes.courier?.shoulder(her.d);
  }
  private seen(e: EntitySnapshot) {
    if (e.id === 1 && (eyes.courier?.passenger || eyes.courier?.mark)) return true;
    return !(e.id === 1 && eyes.through) && (!e.hidden || ((this.all.has(e.id) || this.understudies.had(e.id)) && deferred(e))) && !e.infected?.hidden && !e.pendingAdmission?.hidden && !(e.civilian?.state === 'infected' && !e.infected) && (e.passengerOf === undefined || boards(e) || onVehicleStep(e));
  }
  private dressed(e: EntitySnapshot, who: string, mirrorPose = false) {
    // Scenery passengers have only a seat. Only a walking mirror needs
    // the simulation transform to initialise its pose.
    const pose = mirrorPose ? [e.transform.x, e.transform.z, e.transform.yaw + Math.PI / 2, e.id] as const : [] as const;
    const d = new Doll(this.lit.get(who)!, this.stocks.get(who)!, who, this.ground, ...pose);
    d.colours = worn(who, kinds[who].ill, e.id, d.model.areas, e.civilian?.ally?.role);
    return d;
  }
  /** Those who sit in vehicles. */
  readonly riders: Riders;
  private enter(e: EntitySnapshot, who: string) {
    const d = this.dressed(e, who, !!this.beside && e.id !== 1);
    d.found = limb => this.severed.find(e.id, limb);
    this.root.add(d.gore.root);
    this.beside?.come(e.id, who);
    if (!this.beside || e.id === 1) return void this.moves.enter(e, who, d, e.id === 1 ? new Hands(d, this.world) : undefined);
    const o = Moves.one(e, who, d);
    // It stands there until its first pose has come; a dead one is not drawn before.
    mirror(d);
    o.laid = +this.moves.dead(e);
    this.all.set(e.id, o);
    this.born.set(e.id, this.beside.told);
  }
  /** Since which picture the worker has known somebody: what it says of an earlier one of the same number is not for him. */
  private readonly born = new Map<number, number>();
  /** Tells the worker this picture. Gives how far between two ticks those are drawn whom it moves. */
  private tell(n: number, eye: number[], scale: number, all: boolean, alpha: number) {
    const beside = this.beside!, X = this.all.get(1)?.d.figure.body.X, drawn = beside.alpha;
    if (beside.broken) return this.home(), 1;
    const hers = new Float64Array(160), me = X && (this.me = preyOf(this.all.get(1)!.d.figure, this.me));
    if (me) { hers.set(X!); hers.set(me.at, 48); hers.set(me.turn, 96); }
    const planes = new Float64Array(24), { view } = this.crowd;
    view.planes.forEach(({ normal: v, constant }, i) => planes.set([v.x, v.y, v.z, constant], i * 4));
    beside.tell({ sweepSteps: this.moves.sweepSteps, entry: this.moves.entry, n, eye, scale, pictures: this.pictures, large: this.moves.large, planes, her: hers, patience: this.patience, all }, [...this.all.values()], alpha);
    return drawn;
  }
  private me?: Prey;
  /** What has come from the worker since the last picture. */
  private take() {
    for (const m of this.beside!.back()) {
      play(m.data.subarray(0, m.n), id => { const o = this.all.get(id); return o && this.born.get(id)! < m.picture ? o : undefined; });
      this.cost.beside += m.ms;
    }
  }
  /** The worker has failed: everybody comes in anew and is moved here. */
  private home() {
    console.warn('film: the worker has stopped, the page moves everybody itself:', this.beside!.broken);
    this.beside!.dispose();
    this.beside = undefined;
    this.moves.mine = () => true;
    for (const id of [...this.all.keys()]) this.leave(id);
  }
  /** Who has whom in his hands or teeth (core/touch.ts). */
  readonly touches: Touches;
  /** A third body can have moved into the path since the worker aimed.
   * In that case leave the arc alone instead of reaching through it. */
  private between(a: Doll, b: Doll) {
    const [x, y, z] = a.figure.skin.hip, end = b.figure.skin.hip;
    const dx = end[0] - x, dz = end[2] - z, square = dx * dx + dz * dz;
    if (square < 0.01) return true;
    for (const { d, out, laid } of this.all.values()) {
      if (out || laid || d === a || d === b || d.figure.dead) continue;
      const p = d.figure.skin.hip, u = p[0] - x, v = p[2] - z, t = (u * dx + v * dz) / square;
      if (t <= 0 || t >= 1 || Math.abs(p[1] - y - t * (end[1] - y)) > 0.45) continue;
      if ((u * dz - v * dx) ** 2 < square * (0.14 * d.figure.s.height) ** 2) return true;
    }
    return false;
  }
  private readonly contacts = new WeakMap<Doll, FollowThrough>();
  private readonly stopShots: () => void;
  private readonly fists = new Fists();
  private readonly bearing = new HitBearing();
  private readonly answers = new Answers();
  private readonly stopHits: () => void;
  private readonly stopHers: () => void;
  private readonly extras: Doll[] = [];
  /** Of each kind that can lose limbs one without the head and each arm or leg, with every weapon in hand, for the first pictures only: else the first cuts of the game would wait for their shapes and shaders. */
  private rehearse({ x, z }: { x: number; z: number }) {
    if (this.extras.length) return;
    const extra = (who: string) => {
      const d = new Doll(this.lit.get(who)!, this.stocks.get(who)!, who, this.ground, x, z);
      this.extras.push(d);
      return d;
    };
    // A member of the cast can be outside the camera throughout loading.
    for (const [who, stock] of this.stocks) if (stock.light) extra(who);
    // Weapons use identical geometry and materials on every body. Draw the full set once.
    this.extras.find(d => !d.figure.sheet.unharmed)?.arm();
    // Warm the three contact paths alongside the other first-use work.
    // Only the extra is posed, with no event or impulse on either body.
    const hero = this.all.get(1)?.d, attacker = this.extras.find(d => kinds[d.who].ill);
    if (hero && attacker && !hero.figure.sheet.unharmed) {
      const trial = new FollowThrough(), prey = preyOf(hero.figure), hip = attacker.figure.skin.hip, old = hip.slice();
      const [x, y, z] = hero.figure.skin.hip;
      for (const side of [-1, 1]) for (const move of ['rake', 'reach', 'bite'] as const) {
        hip[0] = x + side; hip[1] = y; hip[2] = z;
        const hit = touchOf(2, { on: 1, move, count: 1, side, ended: -1, last: 0, reach: 1, pace: 0, held: 0 }, [true, true], false, [hip[0], hip[2]], prey, 0);
        trial.pose(attacker, hero, 0, hit);
      }
      for (let k = 0; k < 3; k++) hip[k] = old[k];
    }
    // Each stock already has its own full and light first cuts from foresee().
    // Exercise the shared wound shaders at all four distances on one complete rig.
    const sample = this.extras.find(d => kinds[d.who].ill && !d.lost.length) ?? attacker;
    if (!sample) return;
    for (const limb of ['armL', 'armR', 'legL', 'legR'] as const) {
      const d = extra(sample.who);
      d.cut(limb); d.cut('head');
      d.gore.dry();
      d.keep();
      this.root.add(d.gore.root);
    }
  }
  private readonly severed: Severed;
  private leave(id: number) {
    const o = this.all.get(id)!;
    this.severed.leave(id, o.d.gore);
    o.d.dispose();
    this.all.delete(id);
    this.beside?.leave(id);
  }
  /** Lies where a story comes back to: there from the first picture on. */
  private awaited({ returnsTo: to }: View, e: EntitySnapshot) {
    return !!to && Math.hypot(e.transform.x - to.x, e.transform.z - to.z) < 26 && this.moves.dead(e);
  }
  private visibleAtEye(view: View, e: EntitySnapshot, present: boolean) {
    const { x, y, z } = e.transform;
    const mission = this.world.systems.missions;
    const distant = e.infected?.alphaType && mission && levelConfig(this.world.level).crowd.distantAlpha?.(mission.state, e.id);
    return inPicture(view, x, y, z, !!e.civilian?.survivor || !!distant, present);
  }
  /** What this picture asks of a body beside its moves. */
  private direct(id: number, { d, e }: One<Doll>, { filmShot, eye, camera }: View) {
    d.above = this.moves.carried(e);
    // The ground under a car may fall away, a ravine under a bridge: his feet keep to the car, wherever the body still stands.
    if (d.above > 1 && d.figure.mode === 'up') {
      const { s, skin: { place } } = d.figure, foot = (side: string) => place[s.joints.indexOf('foot' + side)][1];
      d.above = e.transform.y - 0.7 - Math.min(foot('L'), foot('R')) + s.ankle;
    }
    d.acting = filmShot?.cast.get(id);
    if (id !== 1) return;
    // The subway has a first-person view of its own, without the street lenses.
    d.firstPerson = eye ? camera : undefined;
    d.reaching = !!eye && !!(eyes.stage?.exchange || eyes.stage?.hold);
    d.reaction = filmShot?.reaction;
    d.concerned = !!filmShot?.concerned;
  }
  private aboard = false;
  /** Who fades out because he stands between the lens and her. */
  private readonly veil = new LensVeil();
  private readonly pathVeils: LensVeil[] = [];
  /** Who is on in this picture, and as whom; before the game's crowd draws the others. */
  private went = 0; private every = false; /** Pictures for which a cut still counts: a scene may say a picture later who stands where. */ private turned = 0; private shown?: View['filmShot']; private cuts = 0;
  /** Whoever is not loaded yet stays with the game's crowd. */
  readonly understudies = new Understudies();
  /** As the scene has him. */
  staged(e: EntitySnapshot) { return this.stage.world.entities.get(e.id) ?? e; }
  admit(view: View, alpha: number) {
    if (!this.ready) return;
    this.lastView = view;
    if (!this.streaming && this.pictures >= 4 && this.world.tick > 2) this.streaming = this.stream(view);
    const { cost, understudies, stage: { world } } = this, { camera } = view, { mid, near, gone } = eyeRange(view);
    understudies.see(view.filmShot); const shot = view.filmShot; if (shot && (shot !== this.shown || shot.cuts !== this.cuts)) { this.turned = 4; this.cuts = shot.cuts; } this.shown = shot;
    this.bearing.update(camera, world.tick + alpha, view.streetLevel && !!view.eye, stepShare(view));
    if (this.beside) { const t = performance.now(); this.take(); cost.motion += performance.now() - t; }
    // The scene's clock has gone back to the game's: nobody has been anywhere yet.
    if (this.takes !== this.stage.takes) { this.takes = this.stage.takes; for (const id of [...this.all.keys()]) this.leave(id); }
    const staged = eyes.courier?.mark || eyes.courier?.passenger || eyes.courier?.leaving;
    for (const [id, o] of this.all) {
      const e = world.entities.get(id);
      // The game puts a corpse of its own in the place of whoever will not rise again: the same body goes on lying there.
      if (e?.corpse && !o.e.corpse && this.moves.dead(o.e)) o.e = e;
      if (e !== o.e || !this.seen(e) || filmed(e) !== o.who || ((id !== 1 || !staged) && Math.hypot(e.transform.x - mid.x, e.transform.z - mid.z) > gone && !this.visibleAtEye(view, e, true) && !this.awaited(view, e))) this.leave(id);
    }
    // Arrival places the player directly on the pavement. Restart the
    // walking solver there, even when a replay skipped the whole journey.
    const courier = this.all.get(1);
    // QA stepping and restored checkpoints can cross a street in one draw.
    // The walking solver can integrate only three ordinary ticks per picture.
    const warp = view.streetLevel && courier && world.tick - this.tick > 5 &&
      Math.hypot(courier.d.figure.body.X[0] - courier.e.transform.x, courier.d.figure.body.X[2] - courier.e.transform.z) > 0.9;
    if (courier && ((this.aboard && !eyes.courier?.passenger) || (warp && !courier.e.riding && courier.e.health.current > 0)))
      this.moves.enter(courier.e, courier.who, courier.d, courier.hands);
    this.aboard = !!eyes.courier?.passenger;
    this.every = false;
    const went = this.went = this.tick < 0 ? 1 : Math.max(0, world.tick - this.tick);
    // Who comes into reach at the edge comes one a picture. Many at once are a place just loaded: all of them now, nobody plays yet.
    // A cut may come in a picture between two ticks; whom it shows must not wait for the next one.
    if (went || view.filmShot?.cut || !this.all.size) {
      const come: [EntitySnapshot, string][] = [];
      let wait = 0;
      // Whom a scene is about is there in its first picture.
      const stars = view.filmShot?.players;
      understudies.begin();
      for (const e of world.entities.iterate()) {
        const far = Math.hypot(e.transform.x - mid.x, e.transform.z - mid.z), who = this.all.has(e.id) || !this.seen(e) || ((e.id !== 1 || !staged) && far > near && !stars?.has(e.id) && !this.visibleAtEye(view, e, false) && !this.awaited(view, e)) ? undefined : filmed(e, true);
        if (who && understudies.gives(e.id, !this.order || this.order.admitted(who), !!e.civilian?.story)) { come.push([e, who]); if (far > 18 || this.moves.dead(e)) wait++; }
      }
      const all = this.pictures < 4 || wait > 12;
      let came = 0;
      for (const [e, who] of come) if (all || stars?.has(e.id) || !(Math.hypot(e.transform.x - mid.x, e.transform.z - mid.z) > 18 || this.moves.dead(e)) || !came++) this.enter(e, who); else understudies.waits(e.id);
      understudies.end();
      if (all) this.moves.lay(1e9);
      this.every = all;
    }
  }
  update(view: View, alpha: number) {
    if (!this.ready) return;
    const { crowd, cost, went, every, stage: { world } } = this, { camera } = view, { mid } = eyeRange(view);
    this.moves.lay(this.patience);
    const a = performance.now(), eye = camera.position, scale = view.viewportHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    // After a long picture the figures catch up over the next ones, or it would make the next one long too. Until then they are two ticks behind at most.
    this.owed = Math.min(5, this.owed + went);
    const n = went ? Math.max(Math.min(2, this.owed), this.owed - 2) : 0;
    this.owed -= n;
    const life = this.moves.cost.life;
    this.moods.step(!!eyes.courier?.sight);
    this.rests.step();
    for (const [id, role] of this.stage.roles) { const o = this.all.get(id); if (o) cue(o, role, this.stage.tick, this.all, emotionField(this.world).voices.get(id)); }
    const player = this.all.get(1);
    if (n && player) {
      const f = player.d.figure;
      this.answers.step(f, world.tick, this as Source);
      f.guard = player.e.weapons && !eyes.courier?.occupied && !eyes.courier?.sight && !eyes.stage?.exchange ? this.fists.step(world) : 0;
    }
    if (n && this.turned) { this.moves.faceAnew(); if (this.beside) this.beside.cut = true; this.turned--; }
    this.moves.step(n, [eye.x, eye.y, eye.z], scale, this.pictures);
    if (n) this.severed.step(this.all.values());
    // What has been cut off a dead one may still roll when he lies still.
    if (n) for (const { d, still } of this.all.values()) if (still >= 60 && !d.gore.rests) for (let k = 0; k < n; k++) d.gore.tick(step, this.ground);
    const lived = this.moves.cost.life - life, drawn = this.beside ? this.tell(n, [eye.x, eye.y, eye.z], scale, every, alpha) : alpha;
    this.tick = world.tick;
    const b = performance.now();
    camera.updateMatrixWorld(true);
    camera.layers.enable(layers.picture);
    // The first four pictures show everybody at each of the four sizes, so all shaders are there before play begins.
    const { whole, near: middle, speck } = crowd, first = this.pictures < 4 && this.all.size ? [[1, 1, 1], [1, 1, 1e9], [1, 1e9, 1e9], [1e9, 1e9, 1e9]][this.pictures++] : undefined;
    crowd.rehearses = !!first;
    if (first) [crowd.speck, crowd.whole, crowd.near] = first;
    this.near?.step(Array.from(this.all.values(), o => o.d), !!first);
    crowd.begin(camera, view.viewportHeight);
    if (first) this.rehearse(mid); else if (this.pictures === 4 && this.extras.length) for (const d of this.extras.splice(0)) d.dispose();
    for (const d of this.extras) d.crowd(1, crowd);
    const incoming = this.touches.recent(1);
    const time = (world.tick + alpha) / 60, path = view.filmShot?.clearPath;
    // Keep the Behind history separate: on a cut there is no previous picture to fade from.
    if (!path || view.filmShot?.cut) this.pathVeils.length = 0;
    path?.forEach((point, i) => (this.pathVeils[i] ??= new LensVeil()).begin(camera, time, point));
    const behind = player && view.streetLevel && view.behind && !view.filmShot && !player.e.hidden && !eyes.courier?.passenger && !first;
    this.veil.begin(camera, time, behind ?
      { x: player.d.at(0, alpha), y: player.d.at(1, alpha), z: player.d.at(2, alpha), height: player.d.model.height } : undefined);
    for (const [id, o] of this.all) if (!o.laid && !(id === 1 && eyes.tooNear && !first)) {
      const t = o.span ? (o.span - o.by + o.phase + (id === 1 ? alpha : drawn)) / o.span : alpha;
      // The first worker poses still interpolate from the street. Let them
      // settle behind the closed leaf for the first tenth of a second.
      const passenger = o.e.civilian;
      if (passenger?.walkOut?.floor && passenger.survivor && world.tick - passenger.survivor.foundAt < 6) continue;
      // A late crowd pose can still cross the lens after the boom tested
      // the simulation. Check the interpolated actor, including hats.
      if ((view.streetLevel || path) && id !== 1 && !first && !this.stage.roles.has(id)) {
        // On a retry a turning follower can lean into the eye even with the hips outside the clearance circle.
        if (view.eye && this.head(id, v3) && v3.distanceToSquared(eye) < 0.42 ** 2) continue;
        const dx = o.d.at(0, t) - eye.x, dz = o.d.at(2, t) - eye.z;
        if ((!view.behind || o.d.figure.dead) && dx * dx + dz * dz < 0.62 ** 2 && Math.abs(eye.y - o.d.at(1, t) - 0.48) < 0.82) continue;
        if (!o.d.figure.dead) {
          const hip = [o.d.at(0, t), o.d.at(1, t), o.d.at(2, t)];
          if (path) {
            for (const veil of this.pathVeils) crowd.veil = Math.min(crowd.veil, veil.figure(id, o.d, hip));
          } else {
            const threat = !!o.e.infected && assaultOf(world, o.e)?.on === 1;
            crowd.veil = this.veil.figure(id, o.d, hip, threat);
            // In first person a follower can fill the sights well before the
            // near clip. Keep the edges of the group and all attackers solid.
            if (view.eye && passenger?.survivor && !o.e.infected && dx * dx + dz * dz < 9 && this.head(id, v3)) {
              v3.applyMatrix4(camera.matrixWorldInverse);
              const aside = ease(0.26, 0.75, Math.abs(v3.x));
              const beyond = ease(1.25, 2.8, -v3.z);
              const below = ease(0.26, 0.72, -v3.y);
              crowd.veil = Math.min(crowd.veil, Math.max(aside, beyond, below, 0.12));
            }
            // Right beside the eye the projected torso can be outside the
            // picture while a head or outstretched arm still crosses it.
            if (behind && !threat && dx * dx + dz * dz < 4 && this.head(id, v3))
              crowd.veil = Math.min(crowd.veil, ease(0.52, 0.9, v3.distanceTo(eye)));
          }
        }
      }
      crowd.veil = Math.min(crowd.veil, outOfTheDark(o.e, o.d.at(0, t), o.d.at(2, t)));
      this.direct(id, o, view);
      const hit = incoming.find(h => h.by === id && player && !this.between(o.d, player.d));
      if (hit && !this.contacts.has(o.d)) this.contacts.set(o.d, new FollowThrough());
      const correction = player && this.contacts.get(o.d)?.pose(o.d, player.d, world.tick, hit);
      const skin = o.d.figure.skin, save = correction && skin.local.slice();
      if (correction) skin.local.set(correction);
      // Use the very pose the worker correction was measured against.
      const current = id === 1 && incoming.length > 0;
      o.d.crowd(current ? 1 : t, crowd, id === 1, id === 1 ? eyes.courier?.contacts(o.d, t) ?? (current && !view.eye ? skin : undefined) : correction || hit ? skin : undefined);
      if (save) skin.local.set(save);
      crowd.veil = 1;
      const pale = !o.e.infected && o.mood?.anger !== undefined ? o.mood.cower : 0;
      if (o.d.row >= 0 && (pale || o.d.pale)) crowd.wear(o.d.row, o.d.colours, (o.d.pale = pale));
      // Keep the full silhouette in her shadow even when only her arms are visible.
      if (id === 1 && view.eye) for (const m of o.d.model.meshes)
        if (m.visible && sleeves(m, o.d.skeleton, o.d.reaching)?.geometry.index?.count !== m.geometry.index?.count) crowd.add(m, o.d.row, 0, 0, 0, 'shade', o.d.row);
    }
    this.children?.draw(world, crowd, (id, d) => (first ? 1 : this.veil.figure(id || -1, d, d.figure.skin.hip)));
    this.riders.step(alpha, view, who => this.stocks.has(who));
    for (const { d } of this.riders.all.values()) d.crowd(1, crowd, false, d.figure.skin);
    if (!first) for (const { d } of this.all.values()) if (crowd.prepare(d)) break;
    if (!first && n && player) this.prepareFight(player.d);
    crowd.end();
    crowd.whole = whole; crowd.near = middle; crowd.speck = speck;
    const c = performance.now();
    this.cast(view);
    this.shade(view);
    cost.motion += b - a - lived; cost.life += lived; cost.cut = this.moves.cost.cut; cost.place += c - b; cost.shadows += performance.now() - c; cost.frames++; cost.ticks += n;
  }
  private readonly casters = new Map<Mesh, Mesh>();
  /** All that throws a shadow, together, so that the figures' own maps need not look through everything else. */
  private readonly thrown = new Group();
  /** Pictures since the shadow in the rim light was drawn. */
  private aged = 9;
  private readonly plain = new Map<unknown, MeshBasicNodeMaterial>();
  /** Nothing but a shape: the same material for all whose corners are placed the same way. */
  private bare(m: Mesh) {
    const place = (m.material as MeshBasicNodeMaterial).positionNode;
    let p = this.plain.get(place);
    if (!p) { this.plain.set(place, (p = new MeshBasicNodeMaterial({ side: DoubleSide }))); p.positionNode = place; }
    return p;
  }
  /**
   * What throws a shadow, as bare shapes: small figures by their light body, near ones by a double of what is seen. On the ground
   * all have their real shadow as soon as the game's people have theirs (CivilianBatch: from 156 pixels on, gone below 128); from afar there is the dark spot only (see CrowdView).
   */
  private close = false;
  private cast(view: View) {
    const { film, shade } = this.crowd.draws;
    // Shapes that a cut had made and nobody wears any more.
    for (const [m, c] of this.casters) if (!m.parent) { c.removeFromParent(); this.casters.delete(m); }
    for (const { mesh } of shade.values()) if (!this.casters.has(mesh)) { mesh.material = this.bare(mesh); this.casters.set(mesh, mesh); this.thrown.add(mesh); }
    for (const { mesh } of film.values()) {
      let c = this.casters.get(mesh);
      if (!c) {
        this.casters.set(mesh, (c = new Mesh(mesh.geometry, this.bare(mesh))));
        c.layers.set(casts);
        c.castShadow = true;
        c.frustumCulled = c.matrixAutoUpdate = false;
        this.thrown.add(c);
      }
      c.visible = mesh.visible;
    }
    const { fov } = view.camera, tall = (1.8 * view.viewportHeight) / (2 * Math.tan((fov * Math.PI) / 360) * view.radius);
    this.close = tall > (this.close ? 128 : 156);
    for (const { mesh } of shade.values()) mesh.castShadow = this.close;
    for (const l of [this.lighting.sun, this.lighting.spot]) l.shadow.camera.layers.mask = view.camera.layers.mask | (1 << casts) | (this.close ? 1 << layers.shade : 0);
  }
  /** The figures' own shadow maps, along the game's sun. */
  private shade(view: View) {
    const { light } = this.shared, r = renderer!;
    const { sun } = this.lighting;
    if (casting?.strict) (light as StreetLight).byDay(1 - this.lighting.nightThreat.value);
    light.keyDir.value.copy(sun.position).sub(sun.target.position).normalize();
    light.keyColor.value.copy(this.lighting.color.value).multiplyScalar(this.lighting.intensity.value * 1.2 * (light as StreetLight).left.sun);
    // From close by nobody has to look for her, and so much light would burn out her skin.
    const l = light as StreetLight, afar = Math.min(1, Math.max(0, (view.radius - 12) / 7));
    // In the street views only while the lens looks over a group: then no head between it and her covers her.
    // A depth offset would bring her shoes in front of the water surface.
    const realDepth = this.lighting.courierWading || eyes.courier?.passenger || eyes.courier?.leaving || eyes.courier?.operating;
    l.ahead.value = realDepth ? 0 : view.streetLevel ? overGroup * (view.behind?.above ?? 0) : 0.3 + 0.5 * afar;
    l.film.value = Number(!!view.filmShot);
    l.own.value = view.filmShot?.fill ?? (0.8 + 0.6 * afar) * l.left.own;
    // Separate her outline from uniforms as a group closes in. One escort
    // alone adds no light. Only the edge changes, never the depth test.
    let press = 0;
    const player = this.all.get(1)?.e;
    if (player && !view.eye && !view.filmShot && !player.riding) {
      const t = player.transform;
      for (const { e, out } of this.all.values()) {
        if (out || !e.civilian || e.infected || e.hidden || e.health.current <= 0 || e === player) continue;
        const b = e.transform;
        const square = (t.x - b.x) ** 2 + (t.z - b.z) ** 2 + (t.y - b.y) ** 2;
        if (square < 4) press += Math.min(1, (4 - square) / 2.5);
        if (press >= 4) break;
      }
    }
    l.edge.value = (0.25 + 0.25 * afar) * l.left.edge + 0.22 * Math.max(0, Math.min(3, press - 1));
    const at = view.cameraTarget, zoom = view.radius / 19, was = r.getRenderTarget();
    // From afar nobody misses the shadow in the rim light.
    light.rim.on.value = Math.min(1, Math.max(0, (1 - zoom) / 0.2));
    for (const [m, dir] of [[light.key, light.keyDir.value], [light.rim, light.rimDir.value]] as const) {
      if (m === light.rim) {
        if (!light.rim.on.value) { this.aged = 9; continue; }
        // It may be one picture old, or two where a picture has two ticks to do: only a thin line of light at the edge hangs on it.
        if (++this.aged < (this.moves.double ? 3 : 2)) continue;
        this.aged = 0;
      }
      m.camera.layers.mask = (1 << casts) | (1 << layers.shade);
      m.aim(dir, at, 7 * Math.max(1, zoom));
      m.render(r, this.thrown);
    }
    r.setRenderTarget(was);
  }
  dispose() {
    this.cancelled = true;
    this.bearing.clear();
    this.severed.dispose(); this.stopShots(); this.stopHers(); this.stopHits(); this.touches.dispose();
    for (const id of [...this.all.keys()]) this.leave(id);
    for (const d of this.extras.splice(0)) d.dispose();
    this.children?.dispose();
    this.riders.dispose();
    this.beside?.dispose();
    this.root.removeFromParent();
    // The next level brings its own light, so nothing that was dressed for this one may live on.
    for (const s of this.stocks.values()) Doll.forget(s);
    this.stocks.clear();
    Doll.forget();
    this.crowd.dispose();
    for (const m of this.plain.values()) m.dispose();
    this.shared.light.dispose();
    if (now === this) now = undefined;
    if ((globalThis as { film?: Film }).film === this) delete (globalThis as { film?: Film }).film;
    readAhead('heroine');
  }
}
