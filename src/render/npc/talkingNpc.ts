/**
 * Who speaks or stages in a scripted conversation, for the NPC, crowd and vehicle views. The level decides
 * (LevelPresentation speakingNpc / gateGuard / castMember / joiningConversation); this module adds the shared rules.
 */
import type { SimWorld } from '../../sim/root/SimWorld';
import { presentationOf } from '../../presentation/levelPresentation';

/** The gate guard is staged while the opening briefing is visible. */
export function zooGateGuard(world: SimWorld, id: number): boolean {
  return !!presentationOf(world).story?.gateGuard?.(world, id);
}

/** Actor-anchored story bubbles carry their speaker ID. */
export function bubbleSpeaker(world: SimWorld, id: number): boolean {
  const say = presentationOf(world).story?.bubble?.(world) ?? undefined;
  return id !== 1 && !!say && say.id === id && world.tick >= say.at && world.tick < say.until;
}

/** Resolve authored in-person lines to their existing actor; radio and narration have no actor. */
export function speakingNpc(world: SimWorld, id: number): boolean {
  const mission = world.systems.missions,
    subtitle = mission?.state.subtitle;
  if (!subtitle || subtitle.until <= world.tick || !mission) return false;
  return !!presentationOf(world).story?.speaking?.(world, id);
}

export function hangarCastMember(world: SimWorld, id: number): boolean {
  return !!presentationOf(world).story?.castMember?.(world, id);
}

/** Keep the speakers of a scripted exchange in it across adjacent lines. */
export function joiningHangarConversation(world: SimWorld, id: number): boolean {
  return !!presentationOf(world).story?.joiningConversation?.(world, id);
}

/** A briefing officer can approach during the narrated opening before his line. */
export function joiningArmoryBriefing(world: SimWorld, id: number): boolean {
  return !!presentationOf(world).story?.approachingBriefing?.(world, id);
}

/** Stable per-actor conversational beat: gestures alternate with a breathing/weight-shift idle. */
export function talkClip(id: number, tick: number): string {
  const hash = Math.imul(id, 2654435761) >>> 0;
  const duration = 1.5 + ((Math.imul(hash, 2246822519) >>> 0) / 4294967296) * 1.5;
  const beat = Math.floor((tick / 60 + ((hash % 1000) / 1000) * duration) / duration);
  if (beat % 2 === 0) return 'idle';
  const variant = Math.imul(hash ^ Math.floor(beat / 2), 3266489917) >>> 0;
  return (['npc-gesture', 'npc-glance', 'npc-look-around', 'npc-wave-in', 'npc-plead'] as const)[variant % 5];
}
