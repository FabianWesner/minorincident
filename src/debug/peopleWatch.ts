/**
 * Follows everybody of a level while it is played (tools/qa/people.mts, `window.__SS__.people`) and notes what a player would
 * stop at: through a shut door or a wall, floating or sunk feet, gliding or walking on the spot, there or gone in plain sight,
 * a rough far model close to the camera, no pointer. It asks what is drawn, not what the simulation says: the solids are the
 * drawn meshes with their doors as they hang in this picture, so a wrong building or a door that stays shut shows as well.
 * The game runs in its own time while a scene plays; with only residents or companions near it goes three times as fast, and five
 * times with nobody (more than five ticks a picture no film figure follows).
 */
import { Raycaster, Vector3 } from 'three/webgpu';
import type { Game } from '../game/Game';
import type { EntitySnapshot } from '../sim/world/types';
import type { InstancedGroup } from '../render/InstancedGroup';
import { worldAssets } from '../content/assets/worldDefinitions';
import { districtPlaceholderDraws } from '../render/district/diagnostics';

export interface PeopleFinding {
  kind: 'through' | 'float' | 'sunk' | 'glide' | 'on-the-spot' | 'pops-in' | 'pops-out' | 'jump' | 'far-model' | 'no-pointer';
  who: string;
  /** Story people first: whoever a level places or moves by itself. */
  scripted: boolean;
  what: string;
  x: number;
  z: number;
  tick: number;
  phase: string;
  /** Pictures in which it was seen, and the worst of them (metres, metres a second or seconds). */
  count: number;
  worst: number;
  /** Place in the picture, 0 to 1, at the first of them. */
  at: [number, number];
}
/** A film figure as the street of tools/filmmotion draws it. */
type Drawn = { who: string; d: { figure: { mode: string; s: { joints: string[] }; skin: { place: number[][] } } }; laid: number };
type Past = {
  tick: number;
  shown: boolean;
  clear: boolean;
  drawn: string;
  hip: Vector3;
  root: { x: number; z: number };
  /** The last second, one entry a picture. */
  trail: { tick: number; hip: [number, number]; feet: [number, number, number][]; lift: number | null }[];
  held: Record<string, number>;
  /** Height of the lower ankle over the ground when standing: every shoe has its own. */
  sole: number[];
};

const reachM = 26;
const wallAt = 1;
const feetNames = ['footL', 'footR'];
const slowS = 2.5;
const some = 3;
const fast = 5;
const farM = 14;
/** Clips of the common crowd, not of a scene. */
const common = /cower|shoot|swing|hurt/;

export class PeopleWatch {
  readonly found = new Map<string, PeopleFinding>();
  /** Set when something new was seen: the game stands still until the picture is taken. */
  fresh: PeopleFinding[] = [];
  stopFor: (kind: string) => boolean = () => false;
  /** Every step of a scene once, for a person to look at: who, and what he does. */
  readonly moments = new Set<string>();
  moment = '';
  stopAt = false;
  seconds = { slow: 0, fast: 0 };
  readonly met = new Map<string, number>();
  private readonly past = new Map<number, Past>();
  private readonly ray = new Raycaster();
  private readonly to = new Vector3();
  private readonly screen = new Vector3();
  private readonly rough = new Map<string, number>();
  private slowUntil = 0;
  private lost = 0;
  private last = performance.now();
  private epoch = -1;
  private handle = 0;
  constructor(private readonly game: Game, private readonly pace = true) {
    const next = () => {
      this.handle = requestAnimationFrame(next);
      this.look();
    };
    this.handle = requestAnimationFrame(next);
  }
  stop(): void {
    cancelAnimationFrame(this.handle);
    this.game.clock.setTimeScale(1);
  }
  /** Goes on after a picture. */
  resume(): void {
    this.fresh = [];
    this.moment = '';
    this.last = performance.now();
    this.game.clock.resume();
  }
  private look(): void {
    const { game } = this,
      { world } = game,
      now = performance.now(),
      dt = Math.min(0.2, (now - this.last) / 1000);
    this.last = now;
    if (game.clock.paused || !world.systems.districts || world.systems.missions?.state.phase !== 'playing') return;
    if (this.epoch !== world.entities.restoreEpoch) {
      this.epoch = world.entities.restoreEpoch;
      this.past.clear();
    }
    const view = game.view.view,
      mid = view.cameraTarget,
      slow = game.clock.timeScale <= some;
    this.seconds[slow ? 'slow' : 'fast'] += dt;
    let near = false;
    if (world.storyLock || view.filmShot || !this.pace) this.slowUntil = now + slowS * 1000;
    for (const e of world.entities.iterate()) {
      if (e.id === 1 || !(e.civilian || e.escort) || e.infected || e.corpse || e.health.current <= 0) continue;
      const far = Math.hypot(e.transform.x - mid.x, e.transform.z - mid.z);
      if (far > reachM) {
        this.past.delete(e.id);
        continue;
      }
      const scripted = this.scripted(e);
      near ||= scripted && far < 20;
      if (far < 20 && (e.doorLane || (e.civilian?.story && !common.test(e.civilian.story.clip)))) this.slowUntil = now + slowS * 1000;
      this.person(e, scripted, slow);
    }
    for (const [id, p] of this.past) if (!world.entities.get(id)) this.gone(id, p);
    if (this.pace) game.clock.setTimeScale(now < this.slowUntil ? 1 : near ? some : fast);
    if (slow) this.models(dt, mid);
    this.pointer(dt);
    if (this.fresh.some(f => this.stopFor(f.kind)) || (this.stopAt && this.moment)) game.clock.pause();
    else this.fresh = [];
  }
  private scripted(e: EntitySnapshot): boolean {
    return !!e.doorLane || !!e.escort || (!!e.civilian && (!e.civilian.ambient || (!!e.civilian.story && !common.test(e.civilian.story.clip))));
  }
  private film(id: number): Drawn | undefined {
    return (globalThis as { film?: { all: Map<number, Drawn> } }).film?.all.get(id);
  }
  private person(e: EntitySnapshot, scripted: boolean, slow: boolean): void {
    const { world } = this.game,
      o = this.film(e.id),
      t = e.transform,
      ground = this.floor(t.x, t.z, t.y - 0.72 + 0.45);
    const name = `${o?.who ?? e.civilian?.model ?? e.archetype} ${e.id}`;
    if (scripted) this.met.set(name, (this.met.get(name) ?? 0) + 1);
    const hidden = e.pendingAdmission ? !!e.pendingAdmission.hidden : !!e.hidden;
    // On the step of a vehicle he is still to be seen: gone is only who is hidden.
    const inside = e.passengerOf !== undefined,
      shown = !hidden;
    // Where the picture has it, else where the game has it.
    const place = o && !o.laid ? o.d.figure.skin.place : undefined;
    const hip = place ? new Vector3().fromArray(place[o!.d.figure.s.joints.indexOf('hip')]) : new Vector3(t.x, t.y, t.z);
    const clear = shown && this.sees(this.to.set(hip.x, ground + 1.1, hip.z));
    const clip = e.civilian?.story?.clip,
      step = e.civilian?.schedule?.[e.civilian.scheduleStep ?? 0];
    if (clear && scripted && ((clip && !common.test(clip)) || e.doorLane)) this.step(`${name} ${clip ?? 'at a door'}`);
    const p = this.past.get(e.id),
      drawn = o ? 'film' : 'crowd';
    const say = (kind: PeopleFinding['kind'], what: string, worst: number) => this.note(kind, name, scripted, what, hip, worst);
    if (!p || world.tick - p.tick > 30) {
      if (!p && clear && this.past.size && world.tick > 60 && this.appeared(e)) say('pops-in', 'comes into being in plain sight', 0);
      this.past.set(e.id, { tick: world.tick, shown, clear, drawn, hip, root: { x: t.x, z: t.z }, trail: [], held: {}, sole: p?.sole ?? [] });
      return;
    }
    if (world.tick === p.tick) return;
    const ticks = world.tick - p.tick,
      moved = Math.hypot(t.x - p.root.x, t.z - p.root.z);
    if (shown && !p.shown && clear && !this.boards(t)) say('pops-in', `shown again (${e.civilian?.story?.clip ?? e.civilian?.state ?? ''})`, 0);
    if (!shown && p.shown && p.clear && !this.boards(t)) say('pops-out', inside ? `boards from ${moved.toFixed(1)} m` : 'hidden in plain sight', 0);
    const leapt = moved > 0.35 + ticks * 0.16;
    // Whoever has just gone through a wall is hidden by it: seen on one side is enough.
    if (shown && p.shown && (clear || p.clear) && !leapt) {
      const wall = this.crossed(p.hip, hip, ground);
      if (wall) say('through', wall, 0);
    }
    if (shown && p.shown && clear && p.clear) {
      if (leapt) say('jump', `${moved.toFixed(1)} m in ${ticks} ticks`, moved);
      if (p.drawn !== drawn) say('jump', `turns from ${p.drawn} figure into ${drawn} figure (${[e.civilian?.state, clip, step?.activity, step?.prop, step?.seat && 'seat', e.appearance?.handProp].filter(Boolean).join(', ')})`, 0);
    }
    if (place && slow && shown && clear && o!.d.figure.mode === 'up' && ticks < 6 && moved < 1) this.feet(e, p, place, o!, ground, say);
    else p.trail.length = 0;
    Object.assign(p, { tick: world.tick, shown, clear, drawn, hip, root: { x: t.x, z: t.z } });
  }
  /** Ankles over the drawn ground, and whether the legs go with the way. */
  private feet(e: EntitySnapshot, p: Past, place: number[][], o: Drawn, ground: number, say: (k: PeopleFinding['kind'], what: string, worst: number) => void): void {
    const { tick } = this.game.world,
      { joints } = o.d.figure.s,
      feet = feetNames.map(n => place[joints.indexOf(n)]).map(f => [f[0], f[1], f[2]] as [number, number, number]);
    const lifts = feet.map(f => f[1] - this.floor(f[0], f[2], ground + 0.45)),
      lift = Math.min(...lifts),
      hip = place[joints.indexOf('hip')];
    p.trail.push({ tick, hip: [hip[0], hip[2]], feet, lift });
    while (p.trail.length && tick - p.trail[0].tick > 45) p.trail.shift();
    const first = p.trail[0],
      span = (tick - first.tick) / 60;
    if (span < 0.6 || e.civilian?.story?.clip.includes('sit') || e.civilian?.schedule?.[e.civilian.scheduleStep ?? 0]?.activity === 'sit') return;
    let way = 0,
      steps = 0;
    for (let i = 1; i < p.trail.length; i++) {
      const a = p.trail[i - 1],
        b = p.trail[i];
      way += Math.hypot(b.hip[0] - a.hip[0], b.hip[1] - a.hip[1]);
      // The feet against the hip: that is what walking is.
      for (const k of [0, 1]) steps += Math.abs(Math.hypot(b.feet[k][0] - b.hip[0], b.feet[k][2] - b.hip[1]) - Math.hypot(a.feet[k][0] - a.hip[0], a.feet[k][2] - a.hip[1]));
    }
    const got = Math.hypot(hip[0] - first.hip[0], hip[2] - first.hip[1]) / span;
    const over = this.sole(p, got < 0.1 ? lift : null);
    if (over !== null) {
      if (this.hold(p, 'float', lift - over > 0.07, 15)) say('float', `lower foot ${((lift - over) * 100).toFixed(0)} cm over the ground`, lift - over);
      if (this.hold(p, 'sunk', over - lift > 0.07, 15)) say('sunk', `foot ${((over - lift) * 100).toFixed(0)} cm in the ground`, over - lift);
    }
    if (this.hold(p, 'glide', got > 0.5 && !this.boards(e.transform) && steps / span < 0.25 * got, 20)) say('glide', `moves at ${got.toFixed(1)} m/s with still legs (${e.civilian?.story?.clip ?? e.civilian?.state ?? ''})`, got);
    if (this.hold(p, 'spot', got < 0.08 && steps / span > 0.9, 40)) say('on-the-spot', `legs walk, body stays (${e.civilian?.story?.clip ?? e.civilian?.state ?? ''}, way ${way.toFixed(2)} m)`, steps / span);
  }
  /** The ankle's height when standing, as the middle of what was seen of all who stand: whoever always floats is told by the others. */
  private readonly soles: number[] = [];
  private sole(p: Past, now: number | null): number | null {
    if (now !== null && now > -0.1 && now < 0.35 && p.sole.length < 30) {
      p.sole.push(now);
      this.soles.push(now);
    }
    if (this.soles.length < 60) return null;
    if (this.soles.length > 4000) this.soles.splice(0, 2000);
    return [...this.soles].sort((a, b) => a - b)[this.soles.length >> 1];
  }
  private hold(p: Past, what: string, on: boolean, pictures: number): boolean {
    p.held[what] = on ? (p.held[what] ?? 0) + 1 : 0;
    return p.held[what] >= pictures;
  }
  private step(key: string): void {
    if (this.moments.has(key)) return;
    this.moments.add(key);
    this.moment = key;
  }
  private gone(id: number, p: Past): void {
    this.past.delete(id);
    if (p.shown && p.clear && this.game.world.tick - p.tick < 10 && !this.boards(p.root)) this.note('pops-out', `${id}`, true, 'ceases to be in plain sight', p.hip, 0);
  }
  /** New bodies of a level just loaded or a checkpoint, and those who get out of a car, are no fault. */
  private appeared(e: EntitySnapshot): boolean {
    return !this.boards(e.transform);
  }
  private boards(t: { x: number; z: number }): boolean {
    for (const e of this.game.world.entities.iterate()) if (e.archetype.startsWith('veh') && Math.hypot(e.transform.x - t.x, e.transform.z - t.z) < 5.5) return true;
    return false;
  }
  private inPicture(at: Vector3): boolean {
    const s = this.screen.copy(at).project(this.game.view.camera);
    return Math.abs(s.x) < 0.92 && Math.abs(s.y) < 0.9 && s.z < 1;
  }
  private sees(at: Vector3): boolean {
    return this.inPicture(at) && !this.game.view.diagnostics().districts?.occludes(this.game.view.camera, at);
  }
  /** The drawn solids near a place: whichever mesh of the three stands there in this picture. */
  private *solids(x: number, z: number, more: number): Generator<[string, InstancedGroup, InstancedGroup['references'][number]]> {
    for (const entry of this.game.view.diagnostics().districts?.lodBatches ?? []) {
      if (worldAssets[entry.id]?.foliage) continue;
      for (const group of [entry.hero, entry.near, entry.far])
        for (const ref of group.references) {
          if (ref.userData.destructed || ref.userData.propEnabled === false) continue;
          const reach = entry.radius * Math.max(ref.scale.x, ref.scale.z) + more;
          if (Math.hypot(ref.position.x + entry.origin[0] - x, ref.position.z + entry.origin[1] - z) < reach) yield [entry.id, group, ref];
        }
    }
  }
  private hits(from: Vector3, to: Vector3): string | null {
    this.ray.set(from, this.to.copy(to).sub(from).normalize());
    this.ray.near = 0;
    this.ray.far = from.distanceTo(to);
    for (const [id, group, ref] of this.solids(from.x, from.z, 1)) if (group.occludesReference(this.ray, ref)) return id;
    return null;
  }
  private crossed(was: Vector3, is: Vector3, ground: number): string | null {
    const far = Math.hypot(is.x - was.x, is.z - was.z);
    if (far < 0.004) return null;
    return this.hits(new Vector3(was.x, ground + wallAt, was.z), new Vector3(is.x, ground + wallAt, is.z));
  }
  /** The highest drawn floor under `top`: slabs, steps and porches belong to the buildings. */
  private readonly floors = new Map<string, number>();
  private floor(x: number, z: number, top: number): number {
    const key = `${Math.round(x * 20)},${Math.round(z * 20)},${Math.round(top * 4)}`,
      known = this.floors.get(key);
    if (known !== undefined) return known;
    const districts = this.game.view.diagnostics().districts;
    // Aprons and slabs of the ground itself are in the field people walk on.
    const levels = [districts?.ground(x, z), this.game.world.systems.districts?.groundHeight(x, z)].filter(h => h != null && h <= top) as number[];
    let high = Math.max(...levels);
    const from = new Vector3(x, top, z),
      down = new Vector3(x, 0, z);
    let low = Math.max(high, top - 1.6),
      up = top;
    if (low < top && this.hits(from, down.setY(low)) !== null) {
      while (up - low > 0.01) {
        const y = (up + low) / 2;
        if (this.hits(from, down.setY(y)) === null) up = y;
        else low = y;
      }
      high = low;
    }
    if (high === -Infinity) high = this.game.world.systems.districts?.groundHeight(x, z) ?? 0;
    if (this.floors.size > 20000) this.floors.clear();
    this.floors.set(key, high);
    return high;
  }
  /** Whatever stands close to the camera in a rougher mesh than was picked for it. */
  private models(dt: number, mid: { x: number; z: number }): void {
    const now = new Set<string>();
    for (const d of districtPlaceholderDraws(this.game.view.diagnostics().districts?.lodBatches ?? [])) {
      if (Math.hypot(d.x - mid.x, d.z - mid.z) > farM) continue;
      const key = `${d.assetId} ${d.x.toFixed(1)} ${d.z.toFixed(1)}`;
      now.add(key);
      const since = (this.rough.get(key) ?? 0) + dt;
      this.rough.set(key, since);
      if (since > 1.5) this.note('far-model', d.assetId, false, `${d.shown} instead of ${d.lod}`, new Vector3(d.x, 1, d.z), since);
    }
    for (const key of this.rough.keys()) if (!now.has(key)) this.rough.delete(key);
  }
  /** Over the playing field there is always one of the two: the system's pointer or the game's own. */
  private pointer(dt: number): void {
    const own = document.querySelector<HTMLElement>('.aim-cursor'),
      canvas = this.game.view.renderer.domElement;
    const held = !!document.pointerLockElement,
      dot = !!own && !own.hidden && own.getBoundingClientRect !== undefined && getComputedStyle(own).display !== 'none';
    const missing = getComputedStyle(canvas).cursor === 'none' && !dot && !held;
    this.lost = missing ? this.lost + dt : 0;
    if (this.lost > 0.5) this.note('no-pointer', 'pointer', false, 'neither the pointer nor the dot is drawn', this.game.view.view.cameraTarget as Vector3, this.lost);
  }
  private note(kind: PeopleFinding['kind'], who: string, scripted: boolean, what: string, at: Vector3, worst: number): void {
    const key = `${kind} ${who} ${kind === 'through' ? what : ''}`,
      old = this.found.get(key);
    if (old) {
      old.count++;
      if (worst > old.worst) {
        old.worst = worst;
        old.what = what;
      }
      return;
    }
    const s = this.screen.copy(at).project(this.game.view.camera),
      mission = this.game.world.systems.missions?.state as { objectives?: { id: string; status: string }[]; steps?: Record<string, { status: string }> } | undefined;
    const step = Object.entries(mission?.steps ?? {}).find(([, v]) => v.status === 'active')?.[0] ?? '';
    const f: PeopleFinding = { kind, who, scripted, what, x: +at.x.toFixed(2), z: +at.z.toFixed(2), tick: this.game.world.tick, phase: step, count: 1, worst, at: [(s.x + 1) / 2, (1 - s.y) / 2] };
    this.found.set(key, f);
    this.fresh.push(f);
  }
}
