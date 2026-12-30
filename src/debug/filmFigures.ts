/**
 * ?film: the film figures on trial in the real game. Which looks they draw is `figureTable.json`, narrowed to the figures
 * that are served beside the build (`/film/cast.json`); everybody else stays with the crowd. Only QA builds hold this module,
 * and only the switch loads it, the drawing code and the figures. The drawing itself is the street of tools/filmmotion:
 * its views extend the game's own, so both have one implementation.
 */
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { RoutineProps } from '../render/npc/RoutineProps';
import { bubbleSpeaker, speakingNpc } from '../render/npc/talkingNpc';
import { viewProbes } from '../presentation/ViewQa';
import { figureTable } from '../render/characters/film/figureTable';

/** Must run before the renderer and the first level are made. */
export async function installFilmFigures(): Promise<void> {
  const served = await fetch('/film/cast.json').catch(() => null);
  if (!served?.ok) {
    console.warn('[film] no figures are served at /film/, the crowd draws everybody');
    return;
  }
  const { give, eyes } = await import('../../tools/filmmotion/crowd/street/given');
  const routines = new WeakMap<SimWorld, RoutineProps>();
  give(await served.json(), { table: figureTable, strict: true, original: (e, world) => staysOriginal(e, world, world && routines.get(world)) });
  const [{ CharacterView }, { CrowdView }, { ActionView }, { filmed }, { headOf }] = await Promise.all([
    import('../../tools/filmmotion/crowd/street/CharacterView'),
    import('../../tools/filmmotion/crowd/street/CrowdView'),
    import('../../tools/filmmotion/crowd/street/ActionView'),
    import('../../tools/filmmotion/crowd/street/who'),
    import('../../tools/filmmotion/crowd/street/film'),
  ]);
  viewProbes.figures = {
    CharacterView,
    CrowdView,
    ActionView,
    routines(world, props) {
      routines.set(world, props);
    },
    exchange(matrix) { eyes.courier?.exchange(matrix); },
    footfalls: () => eyes.courier?.footfalls,
    presentCourier(character, blocked, stage, bicycle, frame) {
      if (character instanceof CharacterView) character.present(blocked, stage, bicycle, frame);
    },
    head: headOf,
    draws: entity => filmed(entity) !== undefined,
  };
}

/** Whoever was a film figure once stays one while only standing, talking and cowering: a fright or a walk between two chats changed the body back and forth in plain sight. */
const once = new WeakMap<SimWorld, Set<number>>();
function staysOriginal(e: EntitySnapshot, world?: SimWorld, props?: RoutineProps): boolean {
  if (needsOriginal(e, world, props)) return true;
  if (!world) return talks(e);
  let ids = once.get(world);
  if (!ids) once.set(world, (ids = new Set()));
  if (ids.has(e.id)) return false;
  if (talks(e, world, props)) return true;
  if (props) ids.add(e.id);
  return false;
}

/** Keep both sides of a staged contact on the same animation system. */
function needsOriginal(e: EntitySnapshot, world?: SimWorld, props?: RoutineProps): boolean {
  if (e.passengerOf !== undefined) return true;
  const c = e.civilian;
  if (!c || e.infected) return false;
  const step = c.schedule?.[c.scheduleStep ?? 0];
  if ((c.story && c.story.clip !== 'npc-cower' && !fights(c)) || e.appearance?.handProp || c.ally?.weapon === 'hmg') return true;
  if (c.state === 'calm' || c.state === 'alarmed') {
    if (step?.prop) return true;
    if (step && (step.seat || ['sit', 'water'].includes(step.activity))) return true;
  }
  if (!world || !props) return false;
  return props.stagedPoses.has(e.id) || props.stagedMotions.has(e.id) || props.preferred.has(e.id) || props.idleClips.has(e.id);
}

/** An ally's blows, shots and flinches: the film figure has its own (tools/filmmotion/crowd/street/guns.ts), or a policeman changed body with every shot. */
const fights = (c: NonNullable<EntitySnapshot['civilian']>): boolean => !!c.ally && /^(shoot|swing|hurt)$/.test(c.story?.clip ?? '');

/** Stands and chats or cowers, with gestures only the crowd has. */
function talks(e: EntitySnapshot, world?: SimWorld, props?: RoutineProps): boolean {
  const c = e.civilian;
  if (!c || e.infected) return false;
  if (c.story && !fights(c)) return true;
  if ((c.state === 'calm' || c.state === 'alarmed') && ['stand', 'chat'].includes(c.schedule?.[c.scheduleStep ?? 0]?.activity ?? '')) return true;
  if (!world || !props) return false;
  return props.conversationParticipants.has(e.id) || props.talkGestures.has(e.id) || speakingNpc(world, e.id) || bubbleSpeaker(world, e.id);
}
