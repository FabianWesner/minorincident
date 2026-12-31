import { audioCues } from '../data/audioCues';
import type { SoundPosition } from '../data/audioEvents';
import { emotionField } from '../render/characters/emotion/field';
import { storyShot } from '../sim/missions/story';
import type { SimWorld } from '../sim/root/SimWorld';
import type { AudioGraph, GraphVoice, PlayOptions } from './AudioGraph';
import type { AudioRegistry } from './AudioRegistry';
import { levelAudio, lineOf } from './levelAudio';
import { loudness } from './loudness';
import { presentationOf } from '../presentation/levelPresentation';
import { StoryVoices, type StoryVoiceHost } from './StoryVoices';

/** So near he sounds at least: from the side on which he stands, but never so far off that his words are lost (m). */
const clearM = 5;
export function speakerPlace(ear: SoundPosition, at: SoundPosition): SoundPosition {
  const dx = at.x - ear.x,
    dz = at.z - ear.z,
    k = Math.min(1, clearM / (Math.hypot(dx, dz) || 1));
  return { x: ear.x + dx * k, y: (at.y ?? 0) + 0.8, z: ear.z + dz * k };
}

interface Studio {
  readonly world: SimWorld;
  readonly context: BaseAudioContext;
  readonly graph: AudioGraph;
  available(): boolean;
  play(id: string, options: PlayOptions): GraphVoice | null;
}

/**
 * Everybody who is heard speaking a line of the story. Subtitles and films have one voice, speech bubbles another: a shout in
 * the street and a message on the radio may overlap. What the voices say moves the mouths of the figures.
 */
export class LineVoices {
  /** The line under the picture (MissionUI drives it). */
  readonly story: StoryVoices;
  /** The speech bubble (Hud drives it). */
  readonly bubble: StoryVoices;
  constructor(
    studio: Studio,
    private readonly registry: AudioRegistry,
    private readonly level: () => string,
  ) {
    const { world, context, graph } = studio,
      heardAt = new Map<string, number>();
    const host = (other: () => StoryVoices): StoryVoiceHost => ({
      world,
      context,
      graph,
      heardAt,
      available: () => studio.available(),
      loaded: category => registry.buffers.has(category),
      play: (id, options) => studio.play(id, options),
      clock: () => world.tick + (storyShot(world)?.pausesSim ? world.systems.missions!.state.cinematic!.elapsed : 0),
      left: id => !!levelAudio(level())?.leftScene?.(id, world),
      lineOf: text => lineOf(level(), text),
      recording: (id, speaker) => {
        const audio = levelAudio(level());
        return audio?.recording ? audio.recording(id, world, speaker) : id;
      },
      place: speaker => {
        const at = world.entities.get(speaker)?.transform;
        return at && speakerPlace(graph.listener, at);
      },
      loudness: (id, second) => {
        const cue = audioCues[id],
          buffer = this.registry.buffers.get(cue.category);
        return buffer ? loudness(cue, buffer, second) : 0;
      },
      moved: () => emotionField(world).listen([this.story.mouth, this.bubble.mouth]),
      free: () => !other().speaking,
      cut: text => this.cut(text),
      forgotten: () => this.bubble.retried(),
    });
    this.story = new StoryVoices(host(() => this.bubble));
    this.bubble = new StoryVoices(host(() => this.story));
    this.world = world;
  }
  private readonly world: SimWorld;
  private readonly ends = new Map<string, number>();
  /** The end of a bubble only comes nearer when a press has cut it short. */
  private cut(text: string): boolean {
    const say = presentationOf(this.world).story?.bubble?.(this.world);
    if (say?.text !== text) return false;
    const key = `${say.id}|${say.at}`,
      end = this.ends.get(key);
    if (end !== undefined && say.until < end) return true;
    if (end === undefined) this.ends.clear();
    this.ends.set(key, say.until);
    return false;
  }
  /** These words of a speech bubble have a recording. */
  says(text: string): boolean {
    const id = lineOf(this.level(), text);
    return id !== undefined && this.bubble.has(id);
  }
  get showing(): boolean {
    return this.story.showing || this.bubble.showing;
  }
  breakOff(): void {
    this.story.breakOff();
    this.bubble.breakOff();
  }
  /** Level change or teardown. */
  stop(): void {
    this.story.stop();
    this.bubble.stop();
    this.story.forget();
  }
}
