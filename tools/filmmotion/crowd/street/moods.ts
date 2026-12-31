// What each body of the street feels, read from the game once a tick on the page: how near the infected are, who strikes, who was hit, who has just died. The
// feelings themselves, how fast they come and go, are the game's own (src/render/characters/emotion). Nothing here goes back into the game.
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { emotionField } from '../../../../src/render/characters/emotion/field';
import { Emotion } from '../../../../src/render/characters/emotion/model';
import { frightenedCivilian } from '../../../../src/render/npc/civilian/batch/CivilianRoutine';
import { ease } from '../../core/math';
import { interpret } from '../../life/acting';
import { peace, type Mood } from '../../life/moods';
import type { One } from './moves';

/** Metres from which an infected is watched, and from which one behind the back turns the head as well. */
const sight = 11, close = 3.5;
type Mind = { shown?: Mood; emotion: Emotion; mood: Mood; at: number; health: number; act: number; foe: number; spot: number[]; /** Where it was, and how fast it goes: a doll that the worker moves does not know. */ x: number; z: number; speed: number };
const chases = /^(chase|alerted|attack|bite)$/;
export class Moods {
  private readonly minds = new Map<number, Mind>();
  private threats: EntitySnapshot[] = [];
  private tick = -1;
  /** `game`: whose losses and blasts everybody hears of, where `world` is a stage. */
  constructor(private readonly world: SimWorld, private readonly drawn: ReadonlyMap<number, One>, private readonly game = world) {}
  /** Every tick of the game, before the figures move. `blind`: from her own eyes nothing may turn her head. */
  step(blind = false) {
    const { tick } = this.world, dt = this.tick < 0 || tick < this.tick ? 0 : (tick - this.tick) / 60;
    if (tick === this.tick) return;
    this.tick = tick;
    this.threats = [];
    for (const e of this.world.entities.iterate()) if (e.faction === 'infected' && !e.hidden && !e.infected?.hidden && !e.pendingAdmission?.hidden && !e.corpse && e.health.current > 0) this.threats.push(e);
    for (const o of this.drawn.values()) o.mood = this.of(o, dt, blind && o.e.id === 1);
    if (tick % 600 === 0) for (const [id, m] of this.minds) if (tick - m.at > 600) this.minds.delete(id);
  }
  private of(o: One, dt: number, blind: boolean): Mood {
    const { e } = o, now = this.world.tick;
    let mind = this.minds.get(e.id);
    // Somebody new, or the clock went back to an earlier moment.
    if (!mind || now < mind.at) this.minds.set(e.id, (mind = { emotion: new Emotion(e.id), mood: peace(), at: now, health: e.health.current, act: -999, foe: 0, spot: [0, 0, 0], x: e.transform.x, z: e.transform.z, speed: 0 }));
    mind.at = now;
    const { mood: m } = mind, lost = (mind.health - e.health.current) / Math.max(1, e.health.max);
    mind.health = e.health.current;
    if (dt > 0) mind.speed += (Math.min(9, Math.hypot(e.transform.x - mind.x, e.transform.z - mind.z) / dt) - mind.speed) * 0.2;
    mind.x = e.transform.x; mind.z = e.transform.z;
    m.pain = lost > 0.004 ? Math.min(1, 0.65 + 3 * lost) : m.pain * Math.exp(-dt / 0.45);
    if (e.infected) this.ill(o, mind, dt); else this.living(o, mind, dt, blind);
    if (!e.feelings || e.id === 1 || o.who === 'heroine' || o.d.figure.sheet.unharmed) return m;
    const shown = interpret(e, m, mind.shown ??= peace(), now);
    if (e.infected && shown.bearing!.react > 0.35 && !o.d.figure.actor.name) this.follow(e, shown, mind.spot);
    if (!o.d.figure.actor.name) this.together(e, shown, mind.spot);
    return shown;
  }
  /** Check the neighbour, then track its heading without steering the simulation. */
  private follow(e: EntitySnapshot & { mind?: { partner?: number } }, m: Mood, spot: number[]) {
    let mate = e.mind?.partner ? this.world.entities.get(e.mind.partner) : undefined;
    const t = e.transform;
    if (!mate) {
      let best = 4;
      for (const other of this.threats) {
        if (other === e) continue;
        const d = Math.hypot(t.x - other.transform.x, t.z - other.transform.z);
        if (d < best) { best = d; mate = other; }
      }
    }
    if (!mate?.infected || mate.hidden || mate.health.current <= 0 || Math.hypot(t.x - mate.transform.x, t.z - mate.transform.z) > 6) return;
    this.headOf(mate, spot);
    if ((this.world.tick + e.id) % 120 > 43) {
      const yaw = mate.transform.yaw + Math.PI / 2;
      spot[0] = t.x + 3 * Math.sin(yaw);
      spot[2] = t.z + 3 * Math.cos(yaw);
    }
    m.watch = spot;
    m.focus = 1;
  }
  /** MINDS supplies the pair and the decision clock. Older snapshots have neither. */
  private together(e: EntitySnapshot & { mind?: { intent: string; partner?: number; target: number; since: number; strikeAt?: number } }, m: Mood, spot: number[]) {
    const plan = e.mind;
    if (!plan?.partner || !plan.target || (plan.intent !== 'attack together' && plan.intent !== 'flee' && plan.intent !== 'call' && plan.intent !== 'fetch' && plan.intent !== 'cheer')) return;
    const glance = !plan.strikeAt && (this.world.tick - plan.since < 18 || plan.intent === 'fetch' || plan.intent === 'cheer');
    if (!glance && plan.intent === 'flee') return;
    const at = this.world.entities.get(glance ? plan.partner : plan.target);
    if (!at || at.hidden || at.health.current <= 0 || Math.hypot(at.transform.x - e.transform.x, at.transform.z - e.transform.z) > (glance ? 6 : sight)) return;
    m.watch = this.headOf(at, spot);
    m.focus = 1;
  }
  /** The head of somebody: where it is drawn, or where the game has him. */
  private headOf(e: EntitySnapshot, to: number[]) {
    const X = this.drawn.get(e.id)?.d.figure.body.X, t = e.transform;
    if (X && Math.hypot(X[9] - t.x, X[11] - t.z) < 2) { to[0] = X[9]; to[1] = X[10]; to[2] = X[11]; }
    else { to[0] = t.x; to[1] = t.y + 0.55; to[2] = t.z; }
    return to;
  }
  private living(o: One, mind: Mind, dt: number, blind: boolean) {
    const { e } = o, { world } = this, { mood: m, emotion } = mind, t = e.transform, now = world.tick, f = o.d.figure, field = emotionField(this.game), c = e.civilian, ally = c?.ally;
    // The nearest one; the one it has been watching stays it until another comes clearly nearer.
    let foe: EntitySnapshot | undefined, least = Infinity, near = Infinity, around = 0;
    for (const x of this.threats) {
      const d = Math.hypot(x.transform.x - t.x, x.transform.z - t.z), much = x.id === mind.foe ? d * 0.75 : d;
      if (d < near) near = d;
      if (d < 4) around++;
      if (much < least) { least = much; foe = x; }
    }
    const held = c?.state === 'grabbed' || c?.state === 'bitten', { speed } = mind, panic = !!c && frightenedCivilian(c, now, false);
    // A blow, a throw, a shot and the gun held on somebody; for the armed also as long as the game gives them a target.
    const strikes = (!!f.actor.name && f.actor.name !== 'beckon') || (e.survivor?.attack?.endsAt ?? 0) > now, fights = strikes || (!!ally?.targetId && ally.targetId !== 1 && (ally.panicUntil ?? 0) <= now);
    if (fights) mind.act = now;
    const face = emotion.update({
      time: now / 60, health: 1, threat: near, threats: around, loss: field.lossAge(t.x, t.z), blast: field.blastAge(t.x, t.z), grabbed: held, frightened: panic,
      down: f.mode !== 'up', attacking: strikes, running: speed > 2,
    }), s = emotion.state;
    m.guard += ((face.guarded ? 1 : 0) - m.guard) * (face.guarded ? 0.15 : 0.02);
    // Determined as long as she strikes and a moment longer; then she sees again what stands before her.
    m.resolve = Math.min(m.resolve + 4 * dt, 1 - ease(0.35, 1.3, (now - mind.act) / 60));
    // Who carries arms by trade is not frightened by the sight of one.
    m.fear = ease(0.06, 0.5, s.fear) * (ally ? 0.45 : 1);
    m.grief = ease(0.1, 0.6, s.grief) * (1 - m.fear);
    m.relief = near < 9 ? 0 : ease(0.05, 0.4, s.relief);
    m.cower = (e.id === 1 ? 0.45 : 0.85) * m.fear * (1 - m.resolve);
    // Eyes and head: to the enemy, over the shoulder only when he is close; whoever runs away or strikes looks where that goes.
    mind.foe = foe?.id ?? 0;
    m.watch = undefined;
    // When the rifle is down between shots, turn to the next target first.
    if (ally?.gun && ally.targetId && !strikes && !held && !blind && f.mode === 'up' &&
        (ally.reloadUntil ?? 0) <= now && (f.hold?.up ?? 0) < 0.1) {
      const target = world.entities.get(ally.targetId);
      if (target?.infected && !target.hidden && target.health.current > 0) {
        m.watch = this.headOf(target, mind.spot);
        return;
      }
    }
    // With no target, watch a different sector from the next defender.
    if (ally?.gun && !fights && !held && speed < 1.4 && (f.hold?.up ?? 0) < 0.1 && !blind &&
        (ally.reloadUntil ?? 0) <= now && f.mode === 'up' && near > close) {
      const beat = now / (38 + e.id % 17) + e.id * 2.4;
      const side = Math.sin(e.id * 2.4) > 0 ? 1 : -1;
      const yaw = t.yaw + side * (0.62 + 0.41 * Math.sin(beat));
      mind.spot[0] = t.x + 4 * Math.cos(yaw);
      mind.spot[1] = t.y + 0.72 + 0.32 * Math.cos(beat * 1.6);
      mind.spot[2] = t.z - 4 * Math.sin(yaw);
      m.watch = mind.spot;
      return;
    }
    if (!foe || near > sight || blind || held || f.actor.name === 'aim' || (f.hold?.up ?? 0) > 0.5 || (ally?.gun && fights)) return;
    const at = this.headOf(foe, mind.spot), way = Math.atan2(at[0] - t.x, at[2] - t.z) - t.yaw - Math.PI / 2, off = Math.abs(Math.atan2(Math.sin(way), Math.cos(way)));
    if (off < (speed > 2 || strikes ? 0.9 : near < close ? 9 : 1.9)) m.watch = at;
  }
  private ill(o: One, mind: Mind, dt: number) {
    const { e } = o, b = e.infected!, { mood: m } = mind, after = chases.test(b.state) || !!b.specialAttack, id = b.human?.targetId || b.heardTargetId || b.lockedTargetId || 1, prey = this.world.entities.get(id) ?? this.world.entities.get(1);
    m.watch = undefined;
    let far = 99;
    if (after && prey && prey !== e) { m.watch = this.headOf(prey, mind.spot); far = Math.hypot(prey.transform.x - e.transform.x, prey.transform.z - e.transform.z); }
    const strikes = b.state === 'attack' || b.state === 'bite' || !!b.specialAttack || /^(claw|bite|slam|roar)$/.test(o.d.figure.actor.name ?? ''), go = 1 - Math.exp(-dt * 7);
    m.hunger += (+after - m.hunger) * go;
    m.rage += ((strikes ? 1 : after ? 0.75 * ease(4, 1.6, far) : 0) - m.rage) * go;
  }
}
