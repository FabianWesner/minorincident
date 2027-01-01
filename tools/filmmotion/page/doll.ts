// A film figure in the page, moved by the motion core: 16 bodies in, bones out.
import { Group, Matrix4, Mesh, Quaternion, Vector3, type Bone, type BufferGeometry, type Material, type MeshStandardMaterial, type Object3D, SkinnedMesh } from 'three/webgpu';
import { dress, loadFigure, type Figure as Model } from '../../filmlab/figure';
import { savedCuts } from '../../filmlab/patterns';
import { foresee, sever, swatch } from '../../filmlab/cut';
import type { Shared } from '../../filmlab/surfaces';
import type { Limit } from '../../filmlab/thin';
import { toolOf, tools } from '../core/actions';
import { qaxis, qconj, qeuler, qmul, qrot } from '../core/math';
import { held as sized, weapons, type WeaponName } from '../core/weapons';
import { sheetOf, type Character } from '../cast';
import { Figure } from '../core/figure';
import type { Acting } from '../../../src/render/shots';
import { calm } from '../core/gait';
import { Puppet } from '../core/puppet';
import { B, type Skeleton } from '../core/skeleton';
import type { World } from '../core/world';
import { packLater, ready, type Crowd } from '../../filmlab/crowd';
import { alive, faceOrder, Shown } from '../life/show';
import list from '../play/list.json' with { type: 'json' };
import type { Skinning } from '../core/skinning';
import { skeletonOf } from './joints';
import { Gore, type Place } from './gore';
import { type Limb, limbs } from './limbs';
import { copy, drop, lighten, part, pictures, stock, type Stock } from './stock';
import { running } from '../../filmpack/fitted';
import { sleeves } from './sleeves';
import { prepare, Things } from './things';

/** Files asked for before their turn: a cast reads several at once, and still takes them in one by one. */
const early = new Map<string, ReturnType<typeof loadFigure>>();
const fetched = (file: string, pause?:()=>Promise<unknown>) => {
  const f = early.get(file) ?? loadFigure(file,undefined,pause);
  early.delete(file);
  return f;
};
/** Starts reading all files of a figure whose stock comes soon. */
export function readAhead(who: Character) {
  for (const file of [files[who], lights[who], specks[who]]) if (file && !early.has(file)) {
    const f = loadFigure(file);
    // Whoever takes it hears of the failure; before that it is only asked for again.
    f.catch(() => { if (early.get(file) === f) early.delete(file); });
    early.set(file, f);
  }
}

/** Those that everybody may see, by the name on their button. cast.json holds test bodies too. */
export const shown: Record<Character, string> = Object.fromEntries(Object.entries(list).filter(([, x]) => !('later' in x)).map(([who, x]) => [who, x.button]));
/** Nobody hurts a child: no weapons, shots or wounds, and it is nobody's opponent. The recipe says so (`unharmed`). */
export const unharmed = (who: Character) => sheetOf(who).unharmed;
export const opponents = (): Character[] => Object.entries(list).filter(([who, x]) => 'foe' in x && who in shown && !unharmed(who)).map(([who]) => who);
export const files: Record<Character, string> = Object.fromEntries(Object.keys(shown).map(who => [who, alive(who as never)]));
/** Files with few triangles, for a crowd. */
export const lights: Record<Character, string> = {};
/** And with a third of those, for figures the size of a finger. */
export const specks: Record<Character, string> = {};
/** Two of the same kind share the eye's material: what was set there for this one goes to its own meshes. */
function look(meshes: Mesh[]) {
  for (const m of meshes) {
    const size = (m.material as { userData: { pupilSize?: { value: number } } }).userData.pupilSize;
    if (size) m.userData.pupil = size.value;
  }
}
/** Lays a model whose handle stands along Y into the fist like the others: loaded, they point along Z, and what stood out ahead is below. */
export const laid = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
/** The weapons that figures of this page can hold; what is added before the first figure is loaded comes with it. */
export const armoury = new Set<WeaponName>(['bat', 'pistol']);
type Arm = [WeaponName, Model];
let arsenal: Promise<Arm[]> | undefined;
const available = new WeakMap<Stock, Arm[]>();
/** What a part of a weapon is made of, by the game's name for its colour. */
const made = (kind: string, n: string) => (/wood/.test(n) ? 'leather' : /sidewalk|asphalt/.test(n) || (/dark/i.test(n) && kind !== 'two') ? 'metal' : 'rubber');
const arms = (shared: Shared) => Promise.all([...armoury].map(async (name): Promise<Arm> => {
  const w = await loadFigure(`/assets/models/${weapons[name].model}.glb`);
  for (const x of w.meshes) {
    const material = ((x as Mesh).material = ((x as Mesh).material as MeshStandardMaterial).clone());
    material.name = made(weapons[name].kind, material.name);
    x.geometry.deleteAttribute('color');
  }
  dress(w, shared);
  // All that is held shares its shaders (Crowd.twin).
  for (const x of w.meshes) (x.material as Material).userData.sort = 'held';
  return [name, w];
})).catch(e => ((arsenal = undefined), Promise.reject(e)));
const m4 = new Matrix4(), v3 = new Vector3(), one = new Vector3(1, 1, 1);
export type { Limb };
/** A solved pose. `slide`: how far each arm starts from its shoulder, metres in the world: before her own eyes only, where no shoulder is seen. */
type Pose = Skinning & { slide?: number[][] };
/** A weapon as she sees it before her own eyes, and how it lies in her hand (core/figure.ts, `inHand`); without a name her hands are empty. */
export type Seen = { name?: WeaponName; at: number[]; turn: number[] };
export class Doll {
  readonly root = new Group();
  puppet!: Puppet;
  figure!: Figure;
  /** Hair, cloth and face. */
  shown!: Shown;
  /** Limbs that lie about, and blood. */
  readonly gore: Gore;
  /** Box, shield and stick. */
  readonly carry: Things;
  private bones: Bone[] = [];
  private readonly held = new Map<string, Object3D>();
  private now!: Float64Array;
  private was!: Float64Array;
  private readonly hip = [0, 0, 0];
  private readonly hipWas = [0, 0, 0];
  /** Metres above the place where it moves: on the roof of a car. */
  above = 0;
  private hipBone!: Object3D;
  private readonly hipAt: number; private readonly eyeAt: number[]; private readonly armAt: number[];
  /** Limbs that are off: this doll cannot be healed, only replaced. */
  readonly lost: string[] = [];
  private readonly used = new Map<Mesh, Set<BufferGeometry>>();
  readonly model: Model;
  /** The body with few triangles; its own one as soon as a limb is off. */
  private light?: Mesh[];
  /** The smallest one. Without a limb it is not used any more. */
  private speck?: Mesh[];
  readonly skeleton: Skeleton;
  constructor(private readonly shared: Shared, private readonly from: Stock, readonly who: Character, world: World, x = 0, z = 0, yaw = 0, seed = 1) {
    const m = (this.model = copy(from.model));
    this.skeleton = from.skeleton;
    this.light = from.light; this.speck = from.speck;
    const { joints, bind, parents } = this.skeleton, n = joints.length;
    this.hipAt = joints.indexOf('hip'); this.eyeAt = [joints.indexOf('eyeL'), joints.indexOf('eyeR')]; this.armAt = [joints.indexOf('armL'), joints.indexOf('armR')];
    this.shift = new Float64Array(n * 3); this.place = new Float64Array(n * 3); this.turn = new Float64Array(n * 4);
    this.home = Float64Array.from(bind.flatMap((b, j) => b.map((x, k) => x - (bind[parents[j]]?.[k] ?? 0))));
    this.root.add((this.gore = new Gore()).root, (this.carry = new Things(m)).root);
    this.bones = (m.meshes.find(x => (x as SkinnedMesh).isSkinnedMesh) as SkinnedMesh).skeleton.bones;
    this.hipBone = m.bone('hip')!;
    this.root.add(m.root);
    this.reset(world, x, z, yaw, seed);
  }
  static async load(who: Character, shared: Shared, world: World) { return new Doll(shared, await Doll.stock(who, shared), who, world); }
  /** Loads and dresses a figure once. `pause` lets the picture go on in between. `fewer`: with fewer triangles, by the name of the material (`Crowd.shorten`). */
  static async stock(who: Character, shared: Shared, pause: () => Promise<unknown> = async () => {}, fewer?: Record<string, Limit>, background = false): Promise<Stock> {
    // The weapons travel along, not after.
    arsenal ??= arms(shared);
    arsenal.catch(() => {});
    // Light meshes still bind to the full rig. Decode them first, then publish
    // all three distances together so that zoom never exposes a missing body.
    const decoded = new Map<string, Model>();
    if (background && shared.crowd) {
      for (const file of [specks[who], lights[who]]) {
        if (!file) continue;
        decoded.set(file, await fetched(file, pause));
        await pause();
      }
    }
    const m = await fetched(files[who],background ? pause : undefined);
    await pause();
    if (m.fitted?.skeleton && m.fitted.mark !== running.mark) console.warn(`[film] ${who} was packed with other motion code: pack it again (tools/filmpack/sized.mts)`);
    const kg = sheetOf(who).kg, known = m.fitted, s = known?.skeleton && known.kg === kg && known.mark === running.mark ? known.skeleton : skeletonOf(m, kg);
    // Without a sheet in the recipe the values come from the body: known from here on, the size of what it holds as well.
    sheetOf(who, s);
    await pause();
    dress(m, shared);
    await pause();
    // Drawn with others the face is no mesh of its own.
    const before = shared.crowd?.filled ?? 0;
    if (background && shared.crowd) await shared.crowd.joinLater(m, pause);
    else if (shared.crowd) shared.crowd.join(m);
    else part(m);
    const after = shared.crowd?.filled ?? 0;
    // Before the cuts are worked out, so that what is left has few triangles as well.
    if (shared.crowd && fewer && !known) for (const x of m.meshes) await shared.crowd.shorten(x as Mesh, fewer[(x.material as { name: string }).name] ?? fewer.film_figure);
    if (shared.crowd && fewer && !known) shared.crowd.settle(m.meshes as Mesh[], before, after);
    await swatch(m.meshes);
    const few: Mesh[][] = [];
    let lightDigest: string | undefined;
    if (shared.crowd) for (const file of [lights[who], specks[who]]) if (file) {
      await pause();
      const l = decoded.get(file) ?? await fetched(file);
      await pause();
      if (file === lights[who]) lightDigest = l.digest;
      l.glow = m.glow;
      dress(l, shared, false, true);
      await pause();
      if (background) await shared.crowd.joinLater(l, pause);
      else shared.crowd.join(l);
      few.push(lighten(l, m));
      await swatch(few.at(-1)!);
    }
    await pause();
    const { carries } = sheetOf(who), carried = carries ? await prepare(carries, shared) : undefined;
    const made = Object.assign(stock(m, s, ...few), { carried, lightDigest }), old = sheetOf(who).lost;
    if (!unharmed(who)) available.set(made, await arsenal);
    if (old.length) { made.cuts.old = old; made.lightCuts.old = old; }
    return made;
  }
  /** Gives back the graphics memory of a stock that nobody wears any more; without one, of the weapons and the blood, which carry the light they were made in. */
  static forget(s?: Stock) {
    const all = (meshes: Mesh[]) => {
      for (const t of pictures(meshes)) t.dispose();
      for (const m of meshes) { m.dispose(); m.geometry.dispose(); (m.material as Material).dispose(); (m as SkinnedMesh).skeleton?.dispose(); }
    };
    if (s) return all([...s.model.meshes, ...(s.light ?? []), ...(s.speck ?? [])] as Mesh[]);
    void arsenal?.then(held => { for (const [, w] of held) all(w.meshes as Mesh[]); }, () => {});
    arsenal = undefined;
    all(Gore.spare.splice(0));
  }
  /** Works out the first cuts of a kind ahead, about 25 ms each; `pause` lets the picture go on in between. */
  static async foresee(who: Character, s: Stock, shared: Shared, pause: () => Promise<unknown>, background = false) {
    if (unharmed(who)) return;
    // What it lost long ago is gone from the first picture on, in this order.
    const { lost } = sheetOf(who);
    if (lost.length) for (const [meshes, known] of [[s.model.meshes, s.cuts], [s.light, s.lightCuts]] as const) if (meshes) {
      const one = copy(s.model);
      if (meshes === s.light) one.meshes = meshes.map(m => { const x = new SkinnedMesh(m.geometry, m.material); x.name = m.name; x.userData = { ...m.userData }; one.root.add(x); x.bind((one.meshes[0] as SkinnedMesh).skeleton, (m as SkinnedMesh).bindMatrix); return x; });
      lost.forEach((l, i) => sever(one, l, shared, { ...known, path: lost.slice(0, i + 1).join('>') }, false));
      if (shared.crowd) {
        for (const m of one.meshes) ready(m.geometry);
        // Keep only the geometry and material used after the initial losses.
        // The intact meshes never enter the picture on this body.
        s.initialCuts ??= {};
        s.initialCuts[meshes === s.light ? 'light' : 'full'] = one.meshes.map(m => new Mesh(m.geometry, m.material));
      }
      await pause();
    }
    const names = Object.keys(limbs) as Limb[];
    const key = s.model.digest;
    const light = s.light ? { ...s.model, meshes: s.light } : undefined;
    const [full, few] = await Promise.all([
      savedCuts(s.model, true, names, background, key && key + '/cuts'),
      light ? savedCuts(light, false, names, background, key && s.lightDigest && key + '/light/' + s.lightDigest) : undefined,
    ]);
    for (const limb of names) {
      await pause();
      foresee(s.model, limb, shared, s.cuts, true, full?.[limb]);
      if (background) await pause();
      const queue: (() => BufferGeometry | undefined)[] | undefined = background ? [] : undefined;
      if (light) foresee(light, limb, shared, s.lightCuts, false, few?.[limb], queue);
      if (queue) for (const make of queue) {
        await pause();
        const shape = make();
        if (!shape) continue;
        await pause();
        await packLater(shape, 'light', pause);
        await pause();
        await packLater(shape, 'bare', pause);
      }
      await pause();
    }
  }
  private note(m: Mesh) { this.used.set(m, (this.used.get(m) ?? new Set()).add(m.geometry)); }
  /** Gone for good: its cut meshes leave the graphics memory. */
  dispose() {
    this.root.removeFromParent();
    this.gore.root.removeFromParent();
    for (const m of this.model.meshes) this.note(m);
    const pieces = this.gore.meshes(), mine = [...this.used.keys(), ...pieces];
    // Clearing first gives the shared blood back. The weapons in the hand share their shapes with everybody's.
    this.gore.clear();
    this.root.traverse(o => (o as Mesh).isMesh && !this.used.has(o as Mesh) && (o as Mesh).dispose());
    const { crowd: c } = this.shared;
    if (c) {
      if (this.row >= 0) c.give(this.row);
      this.carry.end(c);
      for (const g of [...mine.map(m => m.geometry), ...[...this.used.values()].flatMap(s => [...s])]) if (!this.from.own.has(g)) c.forget(g);
    }
    drop(mine, [...this.used.values()].flatMap(s => [...s]), this.from);
    this.used.clear();
  }
  /** A new life at a place. */
  reset(world: World, x = 0, z = 0, yaw = 0, seed = 1) {
    this.gore.clear();
    this.figure = new Figure(this.skeleton, sheetOf(this.who), world, seed, calm(x, z, yaw));
    this.puppet = new Puppet(this.figure);
    this.carry.begin(this.figure, this.from.carried);
    this.shown = new Shown(this.model, this.bones, this.figure, this.who);
    if (this.carries !== 'none') this.hold(this.carries);
    this.figure.tick(1 / 60);
    this.was = this.figure.skin.local.slice(); this.now = this.was.slice();
    this.keep(); this.keep();
    // Its picture as well is without what it lost long ago.
    for (const l of this.figure.sheet.lost) this.cut(l, false);
  }
  private carries: WeaponName | 'none' = 'none';
  /** Share the armoury. Only clone a weapon onto a rig when it actually carries it. */
  private attach(name: WeaponName) {
    if (this.held.has(name)) return;
    const source = available.get(this.from)?.find(([key]) => key === name);
    if (!source) throw Error(`${name} is not in this page's armoury`);
    const holder = new Group(), it = copy(source[1]);
    const { scale, grip, stands } = sized(name, this.figure.sheet.weapons);
    if (stands) it.root.quaternion.premultiply(laid);
    it.root.position.copy(grip ? new Vector3(0, grip[1], grip[0]) : it.bone('grip')!.getWorldPosition(new Vector3())).negate();
    holder.scale.setScalar(scale * this.figure.sheet.tool);
    holder.add(it.root);
    holder.name = 'held_' + name;
    this.model.bone('weaponSocketR')!.add(holder);
    this.held.set(name, holder);
  }
  /** Takes a weapon into its hands; a child does not. */
  hold(name: WeaponName | 'none') {
    if (this.figure.sheet.unharmed && name !== 'none') return;
    if (name !== 'none') this.attach(name);
    this.carries = name;
    this.figure.wield(name === 'none' ? undefined : name);
    const w = this.figure.weapon;
    for (const [n, o] of this.held) o.visible = !!w && n === name;
    this.puppet.tool = !w ? tools.none : name === 'bat' || name === 'pistol' ? tools[name] : toolOf(w);
    this.grasp(); this.grasp();
  }
  private readonly gripNow = [0, 0, 0, 0, 0, 0, 1];
  private readonly gripWas = [0, 0, 0, 0, 0, 0, 1];
  private readonly gripSeen = [0, 0, 0, 0, 0, 0, 1];
  /** Set for a picture through her own eyes, while she fights. */
  seen?: Seen;
  private readonly gripTurn = new Quaternion();
  private readonly along = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  /** Remembers where the weapon lies in the hand (core/figure.ts, `inHand`), seen from the joint it hangs on. */
  private grasp() {
    const { inHand, weapon } = this.figure, { gripNow: now, gripWas: was } = this;
    now.forEach((x, k) => (was[k] = x));
    if (weapon) this.inSocket(inHand, now);
  }
  private inSocket(inHand: { at: number[]; turn: number[] }, now: number[]) {
    const { s } = this.figure;
    const back = qconj([0, 0, 0, 1], s.toStand[s.joints.indexOf('weaponSocketR')]);
    qrot(now, back, inHand.at.map((x, k) => x - s.grip[1][k]));
    qmul(back, back, inHand.turn).forEach((x, k) => (now[k + 3] = x));
  }
  /** Puts the holder there, `t` of the way from the last tick to this one. */
  private lay(holder: Object3D, t: number) {
    const { gripNow, gripWas, seen, gripSeen } = this;
    if (seen) this.inSocket(seen, gripSeen);
    const b = seen ? gripSeen : gripNow, a = seen ? gripSeen : gripWas;
    holder.position.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
    holder.quaternion.fromArray(a, 3).slerp(this.gripTurn.fromArray(b, 3), t).multiply(this.along);
    return holder;
  }
  /** Shows all weapons at once, for the rehearsal of everything that can be seen. */
  arm() {
    for (const [name] of available.get(this.from) ?? []) this.attach(name);
    for (const o of this.held.values()) o.visible = true;
  }
  tick(dt: number) {
    this.puppet.tick(dt);
    this.keep();
  }
  /** Where a limb lies that it lost before anybody saw. */
  found?: (limb: Limb) => Place | undefined;
  /** `fly`: false for what it lost before anybody saw: no blood, and a piece only where one is found. */
  cut(limb: Limb, fly = true) {
    if (this.lost.includes(limb) || unharmed(this.who)) return;
    this.lost.push(limb);
    const path = this.lost.join('>');
    if (this.shared.crowd) { this.stand(); for (const m of this.model.meshes) m.userData.weights = this.weights; }
    this.speck = undefined;
    if (this.light) {
      // The limb that flies is the one of the whole figure.
      const holder = new Group(), { skeleton } = this.model.meshes[0] as SkinnedMesh, mine = this.light.map(m => {
        const x = new SkinnedMesh(m.geometry, m.material);
        x.name = m.name; x.userData = { ...m.userData };
        holder.add(x); x.bind(skeleton, (m as SkinnedMesh).bindMatrix);
        return x;
      }), few = { ...this.model, meshes: mine as Mesh[] };
      for (const m of mine) this.note(m);
      sever(few, limb, this.shared, { ...this.from.lightCuts, path }, false);
      this.light = few.meshes;
      for (const m of this.light) { this.note(m); if (this.shared.crowd) ready(m.geometry); }
    }
    // Every cut leaves shapes, and sometimes whole meshes, that only `dispose` can still find here.
    for (const m of this.model.meshes) this.note(m);
    const X = this.figure.body.X, c = B.chest * 3, known = { ...this.from.cuts, path };
    const place = fly ? undefined : this.found?.(limb);
    if (fly || place) {
      this.gore.cut(this.model, limb, this.shared, new Vector3(X[c], X[c + 1], X[c + 2]), known);
      if (place) this.gore.settle(place, this.figure.world);
      look(this.gore.meshes().filter(m => m.userData.pupil === undefined));
    } else sever(this.model, limb, this.shared, known, false);
    this.figure.cut(limbs[limb]);
  }
  /** Drawn in a crowd three's own bones stay behind; where they are asked for they follow. */
  private stand() { this.show(1); this.root.updateMatrixWorld(true); }
  /** Moved by another (crowd/street/tape.ts), who sends each pose: a new life begins, */
  empty() { this.gore.clear(); this.carry.begin(this.figure, this.from.carried); }
  /** and the pose that now lies in the figure is the next one. */
  played(dt: number) { this.keep(dt, true); }
  /** Put somewhere else: nothing in between. */
  jumped() { this.hip.forEach((x, k) => (this.hipWas[k] = x)); }
  /** Remember this tick and the one before, so that slow motion is smooth. */
  keep(dt = 1 / 60, played = false) {
    this.shown.tick(dt, played);
    this.grasp();
    this.carry.keep();
    if (this.shared.crowd && this.gore.runs) this.stand();
    if (!this.figure.sheet.unharmed) this.gore.tick(dt, this.figure.world);
    const old = this.was;
    this.was = this.now;
    (this.now = old).set(this.figure.skin.local);
    for (let k = 0; k < 3; k++) { this.hipWas[k] = this.hip[k]; this.hip[k] = this.figure.skin.hip[k]; }
  }
  private readonly a = new Quaternion();
  private readonly shift: Float64Array; private readonly turn: Float64Array; private readonly place: Float64Array;
  private readonly home: Float64Array; private readonly weights = new Float32Array(faceOrder.length); private readonly balls = [1, 1];
  /** In the last picture: see `Crowd.sees`. */
  size = 0;
  /** Its whole body lies on the graphics card (filmpack/near.ts); without it the light one is drawn at any size. */
  full = true;
  /** How tall it stood in the last picture, pixels; 0: outside. */
  asked = 0;
  private drawn = true;
  private there = true;
  /** The colours it wears, from `turned`; nothing: those of its pictures. */
  colours?: Float32Array;
  pale = 0;
  /** Its row in the crowd; -1: not drawn yet. */
  row = -1; private shapes = 0;
  /** Nothing about it moves: `crowd` draws it as it wrote it last. Take it back before it moves, bends its face or loses a limb. */
  still = false;
  private written = false;
  /** Puts itself into the crowd's picture, with all it wears. */
  reaction?: number;
  concerned = false;
  /** Its part in the running film shot. */
  acting?: Acting;
  firstPerson?: Object3D;
  reaching = false;
  contactScale = 1;
  crowd(t: number, c: Crowd, whole = false, contact?: Pose) {
    this.size = c.sees(this.figure.body.X, this.model.height, this.size);
    const { inside } = c;
    this.asked = this.size && inside ? c.tall : 0;
    if (!this.full && !whole && this.light && this.size > 1) this.size = 1;
    this.drawn = whole || this.size > 0;
    this.there = c.veil > 0.5;
    if (!this.drawn) return void this.things(t, c);
    if (!this.still || !this.written || this.acting) { this.write(t, c, contact); this.written = this.still; }
    this.carry.write(t, c);
    const pupil = this.shown.pupil;
    const near = whole || this.size > 2 || !this.light, small = !near && this.size < 2, light = (this.size < 1 && this.speck) || this.light!;
    if (near || inside) for (const m of small ? light : this.model.meshes) if (m.visible) {
      const shape = this.firstPerson ? sleeves(m, this.skeleton, this.reaching) : this.carry.shapeOf(m);
      if (shape) c.add(shape, this.carry.rowOf(m, this.row), pupil, this.shapes, 0, near ? 'film' : small ? 'small' : 'picture', this.row);
    }
    // Who fades before the lens keeps his shadow.
    if (!near || (c.veil < 1 && this.light)) for (const m of light) c.add(this.carry.shapeOf(m), this.carry.rowOf(m, this.row), pupil, this.shapes, 0, 'shade', this.row);
    this.things(t, c);
  }
  /** Its bones, as three rows of a matrix each, since the bind pose, and its face. */
  private write(t: number, c: Crowd, contact?: Pose) {
    // A contact pose has already been solved against this picture's interpolated prop.
    const was = contact?.local ?? this.was, now = contact?.local ?? this.now;
    const hip = contact?.hip ?? this.hip, hipWas = contact?.hip ?? this.hipWas;
    const { shift, turn: W, place: P, home, balls } = this, { parents, bind, joints } = this.skeleton, n = joints.length, s = 1 - t;
    if (this.row < 0) { this.row = c.take(); c.wear(this.row, this.colours); }
    this.shown.shifts(t, shift);
    this.shown.weigh(t, this.weights, balls);
    if (this.reaction !== undefined) {
      const t = this.reaction, up = Math.min(1, Math.max(0, (t - 0.57) * 4));
      this.weights[faceOrder.indexOf('lookDown')] = (1 - up) * 0.86;
      this.weights[faceOrder.indexOf('browUp')] = this.concerned ? 0.34 + up * 0.54 : 0.74 - up * 0.48;
      this.weights[faceOrder.indexOf('smile')] = this.concerned ? 0.36 * (1 - up) : 0.18 + 0.78 * up;
    }
    const { acting } = this;
    if (acting) {
      for (const name in acting) { const i = faceOrder.indexOf(name); if (i >= 0) this.weights[i] = acting[name as keyof Acting]!; }
      if (acting.shut !== undefined) for (const [i, name] of ['blinkL', 'blinkR', 'blinkMidL', 'blinkMidR'].entries()) this.weights[faceOrder.indexOf(name)] = i < 2 ? acting.shut : 4 * acting.shut * (1 - acting.shut);
    }
    this.shapes = c.face(this.row, this.weights);
    const d = c.data, from = this.row * c.stride;
    for (let j = 0; j < n; j++) {
      const i = j * 4, k = j * 3, u = parents[j];
      // The way between two ticks is short: straight and brought back to length is as good as round.
      const near = was[i] * now[i] + was[i + 1] * now[i + 1] + was[i + 2] * now[i + 2] + was[i + 3] * now[i + 3] < 0 ? -t : t;
      let x = was[i] * s + now[i] * near, y = was[i + 1] * s + now[i + 1] * near, z = was[i + 2] * s + now[i + 2] * near, w = was[i + 3] * s + now[i + 3] * near;
      const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
      x *= l; y *= l; z *= l; w *= l;
      if (this.reaction !== undefined && (joints[j] === 'head' || j === this.eyeAt[0] || j === this.eyeAt[1])) {
        const head = joints[j] === 'head';
        const age = this.reaction - (head ? 0.14 : 0);
        const angle = Math.max(0, Math.min(1, (age + 0.4) * 4, (0.86 - age) * 4)) * (head ? 0.14 : 0.09);
        const sn = Math.sin(angle), cs = Math.cos(angle);
        [x, y, z, w] = [x * cs + w * sn, y * cs + z * sn, z * cs - y * sn, w * cs - x * sn];
      }
      if (acting) {
        const eye = j === this.eyeAt[0] || j === this.eyeAt[1], share = joints[j] === 'head' ? 0.65 : joints[j] === 'neck' ? 0.35 : 0;
        if (eye || share) {
          if (share && acting.steady) {
            const left = 1 - acting.steady, long = Math.hypot(x * left, y * left, z * left, w * left + Math.sign(w) * acting.steady);
            [x, y, z, w] = [x * left / long, y * left / long, z * left / long, (w * left + Math.sign(w) * acting.steady) / long];
          }
          const turned = eye ? qaxis([], 0, 1, 0, acting.glance ?? 0) : qeuler([], (acting.turn ?? 0) * share, (acting.nod ?? 0) * share, (acting.tilt ?? 0) * share);
          [x, y, z, w] = qmul([], [x, y, z, w], turned);
        }
      }
      let px = home[k] + shift[k], py = home[k + 1] + shift[k + 1], pz = home[k + 2] + shift[k + 2];
      if (j === this.hipAt) {
        // During swings the regular animation owns both arms. Carry them
        // with a retracted eye too, without moving a solved grip or seat.
        const lens = contact ? undefined : this.firstPerson;
        px = lens?.position.x ?? hipWas[0] * s + hip[0] * t;
        py = hipWas[1] * s + hip[1] * t + this.above;
        pz = lens?.position.z ?? hipWas[2] * s + hip[2] * t;
        // The launcher's rear bell sits at cheek height. Rest it outside
        // the sight line, carrying the two arms and both grips together.
        if (lens && this.carries === 'rocket-launcher') {
          const right = lens.matrixWorld.elements;
          px += 0.26 * right[0];
          py -= 0.18;
          pz += 0.26 * right[2];
        }
      }
      const slides = contact?.slide && this.armAt.indexOf(j);
      if (u >= 0) {
        const a = u * 4, b = u * 3, X = W[a], Y = W[a + 1], Z = W[a + 2], S = W[a + 3], tx = 2 * (Y * pz - Z * py), ty = 2 * (Z * px - X * pz), tz = 2 * (X * py - Y * px);
        px += S * tx + Y * tz - Z * ty + P[b]; py += S * ty + Z * tx - X * tz + P[b + 1]; pz += S * tz + X * ty - Y * tx + P[b + 2];
        if (slides !== undefined && slides >= 0) { const by = contact!.slide![slides]; px += by[0]; py += by[1]; pz += by[2]; }
        const x0 = x, y0 = y, z0 = z;
        x = S * x0 + X * w + Y * z0 - Z * y0; y = S * y0 - X * z0 + Y * w + Z * x0; z = S * z0 + X * y0 - Y * x0 + Z * w; w = S * w - X * x0 - Y * y0 - Z * z0;
      }
      // Scale only the seated mesh about its hip. Joint transforms above
      // stay at rig size so the scale never compounds along a chain.
      W[i] = x; W[i + 1] = y; W[i + 2] = z; W[i + 3] = w; P[k] = px; P[k + 1] = py; P[k + 2] = pz;
      const fit = contact ? this.contactScale : 1;
      if (fit !== 1) {
        px = hip[0] + (px - hip[0]) * fit;
        py = hip[1] + (py - hip[1]) * fit;
        pz = hip[2] + (pz - hip[2]) * fit;
      }
      const g = fit * (j === this.eyeAt[0] ? balls[0] : j === this.eyeAt[1] ? balls[1] : 1), B = bind[j], bx = B[0], by = B[1], bz = B[2], o = from + j * 12;
      const xx = 2 * x * x, yy = 2 * y * y, zz = 2 * z * z, xy = 2 * x * y, xz = 2 * x * z, yz = 2 * y * z, wx = 2 * w * x, wy = 2 * w * y, wz = 2 * w * z;
      const a = g * (1 - yy - zz), b = g * (xy - wz), e = g * (xz + wy), f = g * (xy + wz), h = g * (1 - xx - zz), q = g * (yz - wx), r = g * (xz - wy), v = g * (yz + wx), m = g * (1 - xx - yy);
      d[o] = a; d[o + 1] = b; d[o + 2] = e; d[o + 3] = px - a * bx - b * by - e * bz;
      d[o + 4] = f; d[o + 5] = h; d[o + 6] = q; d[o + 7] = py - f * bx - h * by - q * bz;
      d[o + 8] = r; d[o + 9] = v; d[o + 10] = m; d[o + 11] = pz - r * bx - v * by - m * bz;
    }
  }
  show(t: number) {
    this.gore.show(t);
    if (!this.shared.crowd) this.carry.show(t);
    this.shown.show(t);
    look(this.model.meshes);
    for (const holder of this.held.values()) if (holder.visible) this.lay(holder, t);
    this.bones.forEach((b, j) => b.quaternion.fromArray(this.was, j * 4).slerp(this.a.fromArray(this.now, j * 4), t));
    this.hipBone.position.set(...([0, 1, 2].map(k => this.hipWas[k] + (this.hip[k] - this.hipWas[k]) * t) as [number, number, number]));
  }
  private readonly tools = new Map<Mesh, { joint: number; from: Matrix4 }>();
  /** What it holds, what was cut off, and the blood. */
  private things(t: number, c: Crowd) {
    const { turn: W, place: P } = this;
    for (const holder of this.held.values()) if (this.drawn && (this.seen ? holder.name === 'held_' + this.seen.name : holder.visible)) {
      this.lay(holder, t);
      holder.updateMatrix();
      let placed = false;
      holder.traverse(o => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        let how = this.tools.get(m);
        if (!how) {
          let up = holder.parent!, joint = -1;
          while ((joint = this.bones.indexOf(up as Bone)) < 0) up = up.parent!;
          // All pieces of this weapon use the same pose.
          if (!placed) holder.updateWorldMatrix(true, true);
          placed = true;
          this.tools.set(m, (how = { joint, from: holder.matrixWorld.clone().invert().multiply(m.matrixWorld) }));
        }
        const { joint: j } = how;
        c.put(m, m4.compose(v3.fromArray(P, j * 3), this.a.fromArray(W, j * 4), one).multiply(holder.matrix).multiply(how.from));
      });
    }
    if (this.drawn) this.carry.crowd(t, c, this.size, this.row);
    if (this.figure.sheet.unharmed) return;
    this.gore.show(t);
    this.gore.crowd((m, at) => c.put(m, at, (m.userData.pupil as number | undefined) ?? this.shown.pupil, this.row));
  }
  /** Every number that places it is a number. */
  get sound() {
    const { body: { X }, intent: i } = this.figure;
    return Number.isFinite(X[0] + X[1] + X[2] + X[9] + X[10] + X[11] + i.x + i.z + i.yaw + this.hip[0] + this.hip[1] + this.hip[2]);
  }
  /** Is it there, for what lies in its hands? */
  get visible() { return this.drawn && this.there; }
  /** Place and turn of a joint as this picture shows it. */
  joint(j: number, place: { fromArray(a: ArrayLike<number>, at: number): unknown }, turn: { fromArray(a: ArrayLike<number>, at: number): unknown }) { place.fromArray(this.place, j * 3); turn.fromArray(this.turn, j * 4); }
  at(k: number, t: number) {
    return this.hipWas[k] + (this.hip[k] - this.hipWas[k]) * t + (k === 1 ? this.above : 0);
  }
}
