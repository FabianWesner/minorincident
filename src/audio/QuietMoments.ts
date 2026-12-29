import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../sim/world/types';
import { readingTicks } from '../sim/missions/kit/speechBubble';
import { storyShot } from '../sim/missions/story';
import { concealedAt } from '../sim/targeting/concealment';

/** Why the street keeps quiet; 'calm' = small talk and distant sounds may play. */
export type Moment = 'calm' | 'fight' | 'story' | 'stealth' | 'authored' | 'driving' | 'hurt';

const fightEvents = new Set<GameEvent['type']>([
  'combat.attack',
  'combat.hit',
  'combat.exploded',
  'noise',
  'telegraph',
  'infected.attack',
  'ally.attack',
  'ai.alerted',
  'player.damaged',
]);
const storyEvents = new Set<GameEvent['type']>(['dialogue', 'dialogue.line', 'story.say']);
/** Street noises that alert the infected but are no fight. */
const everydayNoise = new Set(['horn', 'alarm', 'siren', 'glass', 'barricade']);
const fightRadiusM = 35;
const awareRadiusM = 30;
/** Silence after the last blow, shot or warning. */
const fightRestS = 8;
const storyRestS = 1.5;
/** Below this share of her health she hears her own heart (AudioService), not the street. */
const hurtBelow = 0.25;
/** Has not noticed anyone: it may grumble, and it does not keep people quiet. */
export const unawareInfected = (state: string): boolean => state === 'idle' || state === 'wander';
const threatening = (state: string): boolean => !unawareInfected(state) && state !== 'dead' && state !== 'migration' && state !== 'scatter';

/** Reads the simulation at 5 Hz and says whether this is a quiet moment. It never writes to the simulation. */
export class QuietMoments {
  private fightUntil = -Infinity;
  private storyUntil = -Infinity;
  private moment: Moment = 'story';
  constructor(
    private readonly world: SimWorld,
    /** The level itself wants silence now (a score that waits for the story, a spoken line). */
    private readonly authoredSilence: () => boolean,
  ) {}
  get now(): Moment {
    return this.moment;
  }
  /** Threat this close wakes nobody's small talk (also used for the thanks of a rescued person). */
  threatWithin(x: number, z: number, radius: number): boolean {
    for (const e of this.world.entities.iterate())
      if (
        e.infected &&
        !e.hidden &&
        e.health.current > 0 &&
        threatening(e.infected.state) &&
        Math.hypot(e.transform.x - x, e.transform.z - z) <= radius
      )
        return true;
    return false;
  }
  event(event: GameEvent, t: number): void {
    if (storyEvents.has(event.type)) {
      const said = 'duration' in event && typeof event.duration === 'number' ? event.duration : 3,
        duration = 'text' in event && typeof event.text === 'string' ? Math.max(said, readingTicks(event.text) / 60) : said;
      this.storyUntil = Math.max(this.storyUntil, t + duration + storyRestS);
      this.moment = 'story';
    } else if (fightEvents.has(event.type) && !(event.type === 'noise' && everydayNoise.has(event.kind))) {
      const player = this.world.entities.get(1)?.transform,
        source = 'sourceId' in event && typeof event.sourceId === 'number' ? this.world.entities.get(event.sourceId)?.transform : undefined,
        at = 'position' in event && event.position ? event.position : source;
      if (player && at && Math.hypot(at.x - player.x, at.z - player.z) > fightRadiusM) return;
      this.fightUntil = t + fightRestS;
      if (this.moment === 'calm') this.moment = 'fight';
    }
  }
  update(t: number, player: EntitySnapshot): Moment {
    const { x, z } = player.transform,
      mission = this.world.systems.missions;
    this.moment = this.authoredSilence()
      ? 'authored'
      : t < this.storyUntil || (mission && mission.state.phase !== 'playing') || storyShot(this.world)
        ? 'story'
        : this.world.systems.vehicles?.active != null || player.passengerOf !== undefined
          ? 'driving'
          : player.health.current < player.health.max * hurtBelow
            ? 'hurt'
            : t < this.fightUntil || this.threatWithin(x, z, awareRadiusM)
              ? 'fight'
              : this.world.rules && concealedAt(this.world, x, z)
                ? 'stealth'
                : 'calm';
    return this.moment;
  }
}
