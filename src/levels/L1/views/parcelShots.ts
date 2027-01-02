import { Sprite, SpriteMaterial } from 'three/webgpu';
import { glowTexture } from '../../../render/glowTexture';
import { emotionField } from '../../../render/characters/emotion/field';
import { routeAt, routeLength } from '../../../core/polyline';
import { feetOffset } from '../../../render/View';
import type { LevelViewHost } from '../../../render/levelView';
import { part } from '../../../render/acting';
import { Shots, type Sees, type Shot } from '../../../render/shots';
import { deliveryStep, pickupStep } from '../../../render/characters/motion/handoff';
import { throughBars } from './clinic';

type Point = { x: number; z: number };
type Story = 'pickup' | 'handover';

/**
 * Every shot is measured from the middle between the two, along the line from her to the other one, so both are in it wherever
 * she stands; `Shots` turns the lens until nothing covers either of them. She looks surprised at the weight of the cold box,
 * then up, and they smile at each other: that look is the last picture.
 */
export const pickup: readonly Shot[] = [
  { size: 'wide', frame: [0.3, 0.98, 118, 6.2, 0.65, 34, 0, 0.52] },
  { size: 'two', frame: [0, 0.98, 104, 3.9, 0.28, 31, -0.32, 0.62] },
  { size: 'detail', frame: [0, 1.06, 92, 2.35, 0.2, 31, -0.1, 0.6] },
  { size: 'shoulder', frame: [0, 1.12, 66, 2.6, 0.2, 31, -0.25, 0.66] },
];

// He checks the street before taking the box. She catches the look, alone in the only picture of one face, and he looks back at her.
export const delivery: readonly Shot[] = [
  { size: 'wide', frame: [0.2, 1.2, 118, 6, 0.56, 35, -0.35, 0.5] },
  { size: 'two', frame: [0, 1.04, 108, 3.72, 0.3, 32, -0.16, 0.58] },
  { size: 'detail', frame: [0, 1.1, 92, 2.5, 0.22, 32, -0.1, 0.58] },
  { size: 'close', frame: [-0.62, 1.34, 39, 1.32, 0.08, 34, -0.15, 0.72] },
  { size: 'shoulder', frame: [0, 1.16, 68, 2.8, 0.2, 31, -0.25, 0.62] },
];

/** Metres above the ground: her head, a grown one, and the parcel between them. */
const her = 1.2,
  grown = 1.27,
  parcel = 1;
/** Metres before the door plane from which on whoever comes out belongs into the picture. */
const outside = 0.4;
/** Ticks for which the clerk still smiles at her where she stands, when the game already sends her in. */
const lingers = 30;

/** Leaves and flowers beside the two doors, which the buildings' own shapes do not know: middle, reach and top. */
const plants = [
  { x: -35.6, z: -38.75, r: 0.68, top: 1.5 },
  ...[62.9, 63.8, 68.1, 69.24].map(x => ({ x, z: -14.4, r: 0.62, top: 1.5 })),
];
export function behindPlants(lens: Point & { y: number }, point: Point & { y: number }): boolean {
  const dx = point.x - lens.x,
    dz = point.z - lens.z,
    square = dx * dx + dz * dz || 1;
  return plants.some(({ x, z, r, top }) => {
    const k = Math.max(0, Math.min(1, ((x - lens.x) * dx + (z - lens.z) * dz) / square));
    return Math.hypot(lens.x + k * dx - x, lens.z + k * dz - z) < r && lens.y + k * (point.y - lens.y) < top;
  });
}

export class ParcelShots {
  private mist?: Sprite;
  private readonly shots = new Shots();
  private story: Story = 'pickup';
  private route: readonly Point[] = [];
  /** The lens stays on the street side of the shop front. */
  private front?: { x: number; z: number; ox: number; oz: number };
  private actor = 0;
  private finished = 0;
  private readonly meet = { x: 0, z: 0 };
  private start = 0;
  private walk = 0;
  contactAge = 0;
  private skipped = false;
  private readonly skip = (event: Event) => {
    if (!(event instanceof KeyboardEvent && event.repeat)) this.skipped = true;
  };
  constructor(private readonly host: LevelViewHost) {}
  update() {
    const { world, view } = this.host;
    const state = world.systems.missions?.state.l1;
    const beat = state?.beat;
    const player = world.entities.get(1);
    if (!player || !state || (state.phase !== 'morning' && state.phase !== 'handover') || player.survivor?.attack || view.spot || view.inspectionPose) return this.stop();
    if ((beat?.id === 'pickup' || beat?.id === 'handover') && this.actor !== beat.actor && this.finished !== beat.actor && world.storyLock) {
      this.actor = beat.actor;
      this.start = beat.start;
      this.story = beat.id;
      const annex = beat.id === 'handover';
      this.meet.x = annex ? state.hx : beat.mx;
      this.meet.z = annex ? state.hz : beat.mz;
      this.route = (annex ? state.techRoute : state.clerkRoute) ?? [];
      this.front = this.facade(annex ? 1 : 0);
      // Set the returning lens while the cut hides it. Leave the player free to look away afterwards.
      const look = view.look;
      if (annex && look && this.front) {
        const heading = Math.atan2(this.front.z - player.transform.z, this.front.x - player.transform.x);
        look.turn(heading - look.heading, -look.pitch);
      }
      this.shots.reset(1, annex ? throughBars : undefined);
      this.shots.players = new Set([1, beat.actor, ...[...world.entities.iterate()].flatMap(e => (e.companion ? [e.id] : []))]);
      this.walk = Math.round((routeLength(this.route) * 60) / 1.6);
      this.skipped = false;
      window.addEventListener('keydown', this.skip);
      window.addEventListener('pointerdown', this.skip);
    }
    if (!this.actor) return;
    const t = world.tick - this.start;
    const annex = this.story === 'handover';
    const contact = this.walk + (annex ? 63 : 26);
    this.contactAge = t - contact;
    const says = state.say?.id === this.actor ? state.say.until - this.start : 0;
    // The clerk turns to go once she has waved and her line has been read.
    const leaves = Math.max(this.walk + 94, says);
    const end = annex ? contact + 200 : leaves + lingers;
    const p = player.transform;
    if (
      this.skipped ||
      (beat && beat.actor !== this.actor) ||
      t < 0 ||
      t >= end ||
      (!world.storyLock && (world.inputFrame.move.x || world.inputFrame.move.z))
    )
      return this.stop(!this.skipped);
    const cuts = annex
      ? [0, Math.round(this.walk * 0.52), contact - 38, contact + 20, contact + 66, end]
      : [0, Math.round(this.walk * 0.55), contact - 14, contact + 24, end];
    const i = cuts.findIndex(end => end > t) - 1;
    const long = cuts[i + 1] - cuts[i];
    this.shots.reaction = (t - contact - (annex ? 0 : 6)) / 60;
    this.shots.concerned = annex;
    if (!annex) this.coldLid((t - contact) / 60);
    this.smile(this.contactAge / 60);
    emotionField(world).speakingToCourier = true;
    const table = annex ? delivery : pickup,
      shot = table[i],
      floor = p.y - feetOffset,
      // Where she steps to; the lens lies for the end of that and does not follow it.
      steps = (tick: number) => {
        const step = annex ? deliveryStep(p, this.meet.x, this.meet.z, 60) : pickupStep(p, this.meet, tick, this.walk);
        return { x: p.x + (step?.x ?? 0), z: p.z + (step?.z ?? 0) };
      },
      she = steps(this.walk),
      middle = { x: (she.x + this.meet.x) / 2, z: (she.z + this.meet.z) / 2 };
    const sees: Sees | undefined =
      shot.size === 'close'
        ? undefined
        : {
            at: k => {
              const other = this.partner(cuts[i] + k * long);
              return [
                { ...steps(cuts[i] + k * long), y: floor + her },
                ...(other ? [{ x: other.x, y: floor + grown, z: other.z }] : []),
                ...(i === 2 ? [{ x: middle.x, y: floor + parcel, z: middle.z }] : []),
              ];
            },
            covered: behindPlants,
            free: lens => !this.front || (lens.x - this.front.x) * this.front.ox + (lens.z - this.front.z) * this.front.oz > 0.35,
          };
    view.film(this.shots.frame(this.host, middle, this.meet, floor, shot, (t - cuts[i]) / long, sees));
    if (view.filmShot && state.say) view.filmLine.say(state.say, world.tick);
  }
  /** Where the other one is so many ticks into the scene; nothing while he is still behind the door. */
  private partner(tick: number): Point | undefined {
    const m = (tick * 1.6) / 60,
      { route, meet, front } = this;
    if (tick >= this.walk || route.length < 2) return meet;
    const p = routeAt(route, m);
    return front && (p.x - front.x) * front.ox + (p.z - front.z) * front.oz < outside ? undefined : p;
  }
  /** The door's plane from the way out through it: behind it and in front of it, `from` on. */
  private facade(from: number) {
    const [a, b] = this.route.slice(from),
      d = b && Math.hypot(b.x - a.x, b.z - a.z);
    return d && this.route.length > from + 2 ? { x: b.x, z: b.z, ox: (b.x - a.x) / d, oz: (b.z - a.z) / d } : undefined;
  }
  /** Both faces once the box has changed hands: the clerk is glad, the technician forces it. */
  private smile(age: number) {
    const annex = this.story === 'handover';
    this.shots.cast.set(this.actor, annex ? part(age, [[1, {}], [2.2, { smile: 0.35, browUp: 0.3 }]]) : part(age, [[0.1, {}], [0.7, { smile: 0.8 }]]));
  }
  /** Her own way to the parcel at the shop. */
  step(tick: number, player: Point) {
    return this.actor && this.story === 'pickup' ? pickupStep(player, this.meet, tick - this.start, this.walk) : undefined;
  }
  /** The clerk turns to go in the game; as long as she is filmed she stays for this last look. */
  lingering(tick: number): Point | undefined {
    return this.actor && this.story === 'pickup' && tick - this.start >= this.walk ? this.meet : undefined;
  }
  // A short puff of condensation rides the lid as she takes the weight.
  private coldLid(age: number) {
    const lid = this.host.character()?.carriedParcel;
    if (!lid || age < 0 || age > 0.6) {
      if (this.mist) this.mist.visible = false;
      return;
    }
    if (!this.mist) {
      const map = glowTexture((u, v) => Math.max(0, 1 - u * u - (v + 0.12 * Math.sin(7 * u)) ** 2) ** 2);
      this.mist = new Sprite(new SpriteMaterial({ map, color: 0xc3eeff, transparent: true, depthWrite: false }));
      lid.add(this.mist);
    }
    const t = age / 0.6;
    this.mist.visible = true;
    this.mist.position.set(0.07 * t, 0.13 + 0.14 * t, 0);
    this.mist.scale.set(0.23 + t * 0.36, 0.05 + t * 0.25, 1);
    this.mist.material.opacity = 0.58 * Math.sin(Math.PI * Math.sqrt(t));
  }
  stop(glide = false) {
    if (!this.actor) return;
    window.removeEventListener('keydown', this.skip);
    window.removeEventListener('pointerdown', this.skip);
    emotionField(this.host.world).speakingToCourier = false;
    this.host.view.endShot(glide);
    if (this.mist) {
      this.mist.removeFromParent();
      this.mist.material.map?.dispose();
      this.mist.material.dispose();
      this.mist = undefined;
    }
    this.shots.reset();
    this.shots.players = undefined;
    this.finished = this.actor;
    this.actor = 0;
  }
}
