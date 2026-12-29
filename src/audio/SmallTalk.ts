import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../sim/world/types';
import { fnv1a, Rng } from '../core/Rng';
import { audioCues } from '../data/audioCues';
import type { GraphVoice, PlayOptions } from './AudioGraph';
import { unawareInfected, type Moment, type QuietMoments } from './QuietMoments';

/**
 * Gibberish small talk between the figures (docs: src/audio/README.md). Presentation only: it reads entities, draws from
 * its own random stream and writes nothing back. One exchange at a time, at most two talkers, long pauses.
 */
type Group = 'residents' | 'soldiers' | 'infected';
/** One phrase: the recording, and the part of it that is spoken (seconds). */
interface Phrase {
  cue: string;
  from?: number;
  length?: number;
}
interface Turn extends Phrase {
  who: 0 | 1;
}
interface Queued extends Phrase {
  id: number;
  at: number;
}
interface Speaking {
  id: number;
  voice: GraphVoice;
  reaction: boolean;
}

const phrase = (who: 0 | 1, cue: string, from?: number, length?: number): Turn => ({ who, cue: `talk.${cue}`, from, length });
/** Two speakers, one after the other. The parts are cut at the silences inside the recordings. */
const scripts: Readonly<Record<Group, readonly (readonly Turn[])[]>> = {
  residents: [
    [phrase(0, 'residents-shocked'), phrase(1, 'residents-giggling')],
    [phrase(0, 'residents-shocked', 0, 0.9), phrase(1, 'residents-giggling', 0, 1.02)],
    [phrase(0, 'residents-giggling', 1.2), phrase(1, 'giggle')],
    [phrase(0, 'grumbling'), phrase(1, 'residents-giggling', 1.2)],
    [phrase(0, 'residents-shocked', 1.36), phrase(1, 'grumbling')],
    [phrase(0, 'residents-giggling', 0, 1.02), phrase(1, 'residents-shocked', 1.36)],
  ],
  soldiers: [
    [phrase(0, 'soldiers-bragging'), phrase(1, 'soldiers-unimpressed')],
    [phrase(0, 'soldiers-bragging', 0, 0.95), phrase(1, 'soldiers-unimpressed', 0, 0.75)],
    [phrase(0, 'soldiers-bragging', 1.2), phrase(1, 'soldiers-unimpressed', 1.55)],
    [phrase(0, 'soldiers-unimpressed', 1.55), phrase(1, 'soldiers-bragging', 0, 0.95)],
  ],
  infected: [
    [phrase(0, 'infected-grumbling'), phrase(1, 'infected-sulking')],
    [phrase(0, 'infected-sulking', 0, 1.02), phrase(1, 'infected-grumbling', 1.42)],
    [phrase(0, 'infected-grumbling', 1.42)],
    [phrase(0, 'infected-sulking', 1.24)],
  ],
};
const earshotM = 14;
const pairM = 4;
/** A greeting or a grumble is heard no farther than this. */
const cutoffM = 22;
/** Free voices that must remain for fights, steps and warnings; low quality has twelve in all. */
const leaveSlots = 4;
const maxTalkers = 2;
const restS: Readonly<Record<Group, readonly [number, number]>> = { residents: [20, 40], soldiers: [20, 40], infected: [22, 42] };
const personRestS = 45;
const greet = { withinM: 3, againS: 150, everyS: 40 } as const;
/** A fright counts as the outbreak when nobody was frightened for `quietS`; only its first seconds are voiced. */
const outbreak = { quietS: 45, voicedS: 9, everyS: 1.4, most: 4 } as const;
const thanksWaitS = 8;
/** Moments that let a cry or a thank-you be heard; every other one but the calm is wordless. */
const allowsThanks = (moment: Moment): boolean => moment === 'calm' || moment === 'fight' || moment === 'stealth';
const allowsFright = (moment: Moment): boolean => moment === 'calm' || moment === 'fight';

const dead = (e: EntitySnapshot): boolean => e.health.current <= 0 || !!e.hidden || e.passengerOf !== undefined;
const unhurt = (e: EntitySnapshot): boolean => !dead(e) && !e.infection && e.health.current >= e.health.max * 0.9;
/** The circle this figure may chat in now, or none (hurt, dead, turning, busy, a child, an animal, an Alpha). */
export function talkGroup(e: EntitySnapshot): Group | undefined {
  if (dead(e)) return undefined;
  if (e.infected) {
    const humanoid =
      !e.infected.alphaType &&
      !e.infected.specialAttack &&
      !/alpha|dog|lion|gorilla|elephant|zebra|flamingo|monkey|crawler|screamer/.test(e.archetype);
    return humanoid && unawareInfected(e.infected.state) && !e.infectionRise && !e.infected.legLost ? 'infected' : undefined;
  }
  const c = e.civilian;
  if (!c?.adult || c.enclosureAnimal || c.pet || c.state !== 'calm' || c.startled || c.story || !unhurt(e)) return undefined;
  return c.ally?.role === 'soldier' || c.ally?.role === 'officer' ? 'soldiers' : 'residents';
}
/** Everyone keeps an own pitch, so a few recordings go a long way. */
export function talkPitch(e: EntitySnapshot): number {
  const own = 0.94 + ((fnv1a(`talk-${e.id}`) % 1000) / 1000) * 0.14;
  return e.infected ? own * 0.92 : own;
}

export interface SmallTalkHost {
  readonly world: SimWorld;
  play(id: string, options: PlayOptions, sourceId?: number): GraphVoice | null;
  loaded(category: string): boolean;
  /** This infected is groaning right now (AudioService's idle vocals). */
  groaning(id: number): boolean;
}
export class SmallTalk {
  private rng: Rng;
  private readonly speaking: Speaking[] = [];
  private queue: Queued[] = [];
  private nextAt: number;
  private nextInfectedAt: number;
  private readonly lastScript = new Map<Group, number>();
  private lastGroup: Group | undefined;
  private readonly restUntil = new Map<number, number>();
  private readonly greeted = new Map<number, number>();
  private greetAt = -Infinity;
  private frightAt = -Infinity;
  private outbreakAt = -Infinity;
  private outbreakVoices = 0;
  private lastFrightVoice = -Infinity;
  private thanks: { id: number; until: number } | null = null;
  constructor(
    private readonly host: SmallTalkHost,
    private readonly quiet: QuietMoments,
    seed: number,
    epoch: number,
  ) {
    this.rng = new Rng(seed, 'audio-small-talk');
    this.nextAt = epoch + 6 + this.rng.next() * 6;
    this.nextInfectedAt = epoch + 10 + this.rng.next() * 12;
  }
  /** This infected speaks now: its ordinary idle groan waits. */
  isSpeaking(id: number): boolean {
    return this.speaking.some(s => s.id === id && !s.voice.stopped);
  }
  event(event: GameEvent, t: number): void {
    if (event.type === 'telegraph' || event.type === 'ai.alerted' || event.type === 'infected.attack') {
      if (this.quiet.now === 'fight') this.hush(t, true);
    } else if (event.type === 'civilian.saved' || event.type === 'escort.revived') this.thanks = { id: event.id, until: t + thanksWaitS };
    else if (event.type === 'civilian.state' && (event.state === 'alarmed' || event.state === 'flee'))
      this.fright(event.id, event.state, t);
  }
  /** Turns due now start on their tick; `scan` (5 Hz) also looks for new talkers. */
  update(t: number, player: EntitySnapshot, scan: boolean): void {
    if (scan) this.scan(t, player);
    for (let i = 0; i < this.queue.length; i++) {
      const turn = this.queue[i];
      if (turn.at > t) continue;
      this.queue.splice(i--, 1);
      const speaker = this.host.world.entities.get(turn.id);
      // The partner turned, died or walked into trouble meanwhile: the exchange simply ends.
      if (!speaker || !talkGroup(speaker) || !this.say(speaker, turn, false)) this.queue = [];
    }
  }
  private scan(t: number, player: EntitySnapshot): void {
    const world = this.host.world,
      moment = this.quiet.now;
    for (let i = this.speaking.length - 1; i >= 0; i--) {
      const { id, voice, reaction } = this.speaking[i],
        speaker = world.entities.get(id);
      if (!speaker || dead(speaker) || (!reaction && !talkGroup(speaker))) voice.stop();
      if (voice.stopped) this.speaking.splice(i, 1);
      else if (voice.position) Object.assign(voice.position, speaker!.transform);
    }
    if (moment !== 'calm') this.hush(t, allowsThanks(moment));
    if (!this.host.loaded('small-talk')) return;
    if (this.thanks && allowsThanks(moment)) this.sayThanks(t, player);
    if (moment !== 'calm' || this.speaking.length || this.queue.length) return;
    const near = this.near(player);
    if (this.greet(t, player, near)) return;
    if (t >= this.nextAt) this.chat(t, near, 'people');
    else if (t >= this.nextInfectedAt) this.chat(t, near, 'infected');
  }
  private near(player: EntitySnapshot): { e: EntitySnapshot; group: Group; d: number }[] {
    const near = [],
      { x, z } = player.transform;
    for (const e of this.host.world.entities.iterate()) {
      if (e.id === 1) continue;
      const d = Math.hypot(e.transform.x - x, e.transform.z - z);
      if (d > earshotM) continue;
      const group = talkGroup(e);
      if (group) near.push({ e, group, d });
    }
    return near;
  }
  private greet(t: number, player: EntitySnapshot, near: { e: EntitySnapshot; group: Group; d: number }[]): boolean {
    if (t < this.greetAt) return false;
    const met = near.find(
      p => p.group !== 'infected' && !p.e.civilian!.survivor && p.d <= greet.withinM && t >= (this.greeted.get(p.e.id) ?? -Infinity),
    );
    if (!met || Math.abs(met.e.transform.y - player.transform.y) > 1.5) return false;
    if (!this.say(met.e, { cue: 'talk.greeting' }, false)) return false;
    this.greeted.set(met.e.id, t + greet.againS);
    this.greetAt = t + greet.everyS;
    this.nextAt = Math.max(this.nextAt, t + 8);
    return true;
  }
  private chat(t: number, near: { e: EntitySnapshot; group: Group; d: number }[], kind: 'people' | 'infected'): void {
    const rested = near.filter(
      p =>
        (p.group === 'infected') === (kind === 'infected') && !this.host.groaning(p.e.id) && t >= (this.restUntil.get(p.e.id) ?? -Infinity),
    );
    const pairs: [EntitySnapshot, EntitySnapshot | undefined, Group][] = [];
    for (const [i, a] of rested.entries()) {
      for (const b of rested.slice(i + 1))
        if (a.group === b.group && Math.hypot(a.e.transform.x - b.e.transform.x, a.e.transform.z - b.e.transform.z) <= pairM)
          pairs.push([a.e, b.e, a.group]);
      if (a.group === 'infected') pairs.push([a.e, undefined, a.group]);
    }
    // Nobody to talk to: look again a little later, without storing up an exchange.
    if (!pairs.length) return this.rest(kind, t + 1.5);
    // Another circle has its turn first, so a camp does not sound like one table.
    const others = pairs.filter(([, , group]) => group !== this.lastGroup),
      choice = others.length ? others : pairs,
      [a, b, group] = choice[Math.floor(this.rng.next() * choice.length)];
    const fits = scripts[group]
      .map((script, i) => ({ script, i }))
      .filter(({ script, i }) => i !== this.lastScript.get(group) && (b || script.length === 1));
    const { script, i } = fits[Math.floor(this.rng.next() * fits.length)];
    const speakers = b && this.rng.next() < 0.5 ? [b, a] : [a, b];
    let at = t;
    for (const [n, turn] of script.entries()) {
      const speaker = speakers[turn.who]!;
      if (n === 0) {
        if (!this.say(speaker, turn, false)) return this.rest(kind, t + 3);
      } else this.queue.push({ ...turn, id: speaker.id, at });
      at += (turn.length ?? audioCues[turn.cue].duration - (turn.from ?? 0)) / talkPitch(speaker) + 0.1 + this.rng.next() * 0.35;
      this.restUntil.set(speaker.id, t + personRestS);
    }
    this.lastScript.set(group, i);
    this.lastGroup = group;
    const [least, most] = restS[group],
      next = at + least + this.rng.next() * (most - least);
    this.rest(kind, next);
    // The other circle does not answer right away either.
    this.rest(kind === 'people' ? 'infected' : 'people', Math.max(kind === 'people' ? this.nextInfectedAt : this.nextAt, at + 6));
  }
  private rest(kind: 'people' | 'infected', until: number): void {
    if (kind === 'people') this.nextAt = until;
    else this.nextInfectedAt = until;
  }
  /** Surprise and fear belong to the first moments of an outbreak; a street that keeps running stays wordless. */
  private fright(id: number, state: 'alarmed' | 'flee', t: number): void {
    if (!allowsFright(this.quiet.now)) return;
    if (t - this.frightAt > outbreak.quietS) {
      this.outbreakAt = t;
      this.outbreakVoices = 0;
    }
    this.frightAt = t;
    // Nobody goes on chatting beside someone who runs for her life.
    this.queue = [];
    this.nextAt = Math.max(this.nextAt, t + 15);
    this.greetAt = Math.max(this.greetAt, t + 15);
    if (t - this.outbreakAt > outbreak.voicedS || this.outbreakVoices >= outbreak.most || t - this.lastFrightVoice < outbreak.everyS)
      return;
    const e = this.host.world.entities.get(id),
      player = this.host.world.entities.get(1);
    if (!e?.civilian?.adult || e.civilian.enclosureAnimal || e.civilian.ally || !unhurt(e) || !player) return;
    if (Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > earshotM) return;
    if (!this.say(e, { cue: state === 'alarmed' ? 'talk.surprise' : 'talk.fear' }, true)) return;
    this.lastFrightVoice = t;
    this.outbreakVoices++;
  }
  private sayThanks(t: number, player: EntitySnapshot): void {
    const { id, until } = this.thanks!,
      e = this.host.world.entities.get(id),
      { x, z } = player.transform;
    if (t > until || !e || dead(e) || e.infected || e.infection || e.civilian?.adult === false || e.escort?.child) this.thanks = null;
    else if (
      Math.hypot(e.transform.x - x, e.transform.z - z) <= earshotM &&
      !this.quiet.threatWithin(x, z, 12) &&
      this.say(e, { cue: 'talk.thanks' }, true)
    )
      this.thanks = null;
  }
  private say(e: EntitySnapshot, { cue, from, length }: Phrase, reaction: boolean): boolean {
    this.prune();
    if (this.speaking.length >= maxTalkers || this.isSpeaking(e.id) || this.host.groaning(e.id)) return false;
    const voice = this.host.play(
      cue,
      {
        position: { ...e.transform },
        rate: talkPitch(e),
        from,
        length,
        distanceCutoffM: cutoffM,
        leaveSlots,
        fadeOut: 0.08,
        ...(e.infected ? { gain: 0.8, lowpass: 5000 } : {}),
      },
      e.id,
    );
    if (!voice) return false;
    this.speaking.push({ id: e.id, voice, reaction });
    return true;
  }
  private prune(): void {
    for (let i = this.speaking.length - 1; i >= 0; i--) if (this.speaking[i].voice.stopped) this.speaking.splice(i, 1);
  }
  /** Stops the chatter at once; a fright or a thank-you may finish unless a story moment begins. */
  private hush(t: number, keepReactions: boolean): void {
    this.queue = [];
    for (const { voice, reaction } of this.speaking) if (!(reaction && keepReactions)) voice.stop();
    this.prune();
    this.nextAt = Math.max(this.nextAt, t + 5);
    this.nextInfectedAt = Math.max(this.nextInfectedAt, t + 8);
  }
  get talkers(): number {
    this.prune();
    return this.speaking.length;
  }
}
