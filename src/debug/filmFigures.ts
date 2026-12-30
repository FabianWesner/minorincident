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
  const [{ give, eyes }, { signed }] = await Promise.all([import('../../tools/filmmotion/crowd/street/given'), import('../../tools/filmmotion/crowd/street/signs')]);
  signs = signed;
  const routines = new WeakMap<SimWorld, RoutineProps>();
  let staged: RoutineProps | undefined;
  give(await served.json(), { table: figureTable, strict: true, facing: e => staged?.stagedPoses.get(e.id)?.yaw, original: (e, world) => staysOriginal(e, world, world && routines.get(world)) });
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
      staged = props;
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
/** An ally whose scene needs the crowd's body, and anybody the crowd has drawn talking, keeps it to the end of that sight of him: until he has got in somewhere, or nobody has asked for him for a while. When that was last. */
const kept = new WeakMap<SimWorld, Map<number, number>>();
export function staysOriginal(e: EntitySnapshot, world?: SimWorld, props?: RoutineProps): boolean {
  const needs = needsOriginal(e, world, props);
  if (world && props && e.civilian && !e.infected) {
    let last = kept.get(world);
    if (!last) kept.set(world, (last = new Map()));
    const stays = world.tick - (last.get(e.id) ?? -Infinity) <= 30;
    if (e.passengerOf !== undefined || e.hidden) last.delete(e.id);
    else if ((needs && e.civilian.ally) || stays || (!once.get(world)?.has(e.id) && talks(e, world, props))) return last.set(e.id, world.tick), true;
  }
  if (needs) return true;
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
  const c = e.civilian;
  // Goes through the door of a vehicle, in or out, on his own feet; in a story of the crowd's he sits down there.
  if (e.passengerOf !== undefined) return !c || (!!c.story && !c.walkOut && c.floorY === undefined);
  if (!c || e.infected) return false;
  const step = c.schedule?.[c.scheduleStep ?? 0];
  if ((c.story && c.story.clip !== 'npc-cower' && !plays(e)) || (e.appearance?.handProp && !(c.survivor && c.ally?.gun && c.ally.weapon === e.appearance.handProp)) || c.ally?.weapon === 'hmg') return true;
  if (c.state === 'calm' || c.state === 'alarmed') {
    if (step?.prop) return true;
    // Chats at his own post until he is called away, which begins with a climb that only the crowd has.
    if (c.ally && step?.activity === 'chat' && Math.hypot(step.target.x - e.transform.x, step.target.z - e.transform.z) < 1) return true;
    if (step && (step.seat || step.activity === 'sit' || (step.activity === 'water' && !c.ally))) return true;
  }
  if (!world || !props) return false;
  const pose = props.stagedPoses.get(e.id);
  // An ally who is only turned where he stands (the crew at the doors) is turned on the film figure as well.
  const turned = pose && c.ally && !pose.bracedWrists && !pose.waveAt && Math.hypot(pose.x - e.transform.x, pose.z - e.transform.z) < 0.05;
  return (!!pose && !turned) || props.stagedMotions.has(e.id) || props.preferred.has(e.id) || props.idleClips.has(e.id);
}

/** An ally's blows, shots, flinches and signs: the film figure has its own (tools/filmmotion/crowd/street/guns.ts, signs.ts), or he changed body with every one. */
const plays = (e: EntitySnapshot): boolean => !!e.civilian?.ally && (/^(shoot|swing|hurt)$/.test(e.civilian.story?.clip ?? '') || !!signs?.(e));
let signs: ((e: EntitySnapshot) => unknown) | undefined;

/** Stands and chats or cowers, with gestures only the crowd has. An ally does not: his next fight or errand would change his body. */
function talks(e: EntitySnapshot, world?: SimWorld, props?: RoutineProps): boolean {
  const c = e.civilian;
  if (!c || e.infected || c.ally) return false;
  if (c.story) return true;
  if ((c.state === 'calm' || c.state === 'alarmed') && ['stand', 'chat'].includes(c.schedule?.[c.scheduleStep ?? 0]?.activity ?? '')) return true;
  if (!world || !props) return false;
  return props.conversationParticipants.has(e.id) || props.talkGestures.has(e.id) || speakingNpc(world, e.id) || bubbleSpeaker(world, e.id);
}
