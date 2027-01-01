/**
 * ?film: the film figures on trial in the real game. Which looks they draw is `figureTable.json`, narrowed to the figures
 * that are served beside the build (`/film/cast.json`); everybody else stays with the crowd. Only QA builds hold this module,
 * and only the switch loads it, the drawing code and the figures. The drawing itself is the street of tools/filmmotion:
 * its views extend the game's own, so both have one implementation.
 */
import { onVehicleStep } from '../data/vehicleDoors';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { RoutineProps } from '../render/npc/RoutineProps';
import { viewProbes } from '../presentation/ViewQa';
import { filmStage } from '../render/filmStage';
import { figureTable } from '../render/characters/film/figureTable';

/** Must run before the renderer and the first level are made. */
export async function installFilmFigures(): Promise<void> {
  const served = await fetch('/film/cast.json').catch(() => null);
  if (!served?.ok) {
    console.warn('[film] no figures are served at /film/, the crowd draws everybody');
    return;
  }
  // The HUD shows the portrait of the figure one sees (ui.css).
  document.documentElement.dataset.figures = 'film';
  const [{ give, eyes }, { signed }, rest] = await Promise.all([import('../../tools/filmmotion/crowd/street/given'), import('../../tools/filmmotion/crowd/street/signs'), import('../../tools/filmmotion/crowd/street/rest')]);
  learn(signed, rest.played);
  const routines = new WeakMap<SimWorld, RoutineProps>();
  let staged: RoutineProps | undefined;
  give(await served.json(), { table: figureTable, strict: true, facing: e => staged?.stagedPoses.get(e.id)?.yaw, props: world => routines.get(world), original: (e, world) => staysOriginal(e, world, world && routines.get(world)) });
  const [{ CharacterView }, { CrowdView }, { ActionView }, { filmed }, { headOf, seated, prepareOpening, finishCast, drawnByCrowd }] = await Promise.all([
    import('../../tools/filmmotion/crowd/street/CharacterView'),
    import('../../tools/filmmotion/crowd/street/CrowdView'),
    import('../../tools/filmmotion/crowd/street/ActionView'),
    import('../../tools/filmmotion/crowd/street/who'),
    import('../../tools/filmmotion/crowd/street/film'),
  ]);
  viewProbes.figures = {
    brother: (await import('../../tools/filmmotion/crowd/street/brother')).brother,
    restoring: (await import('../../tools/filmmotion/crowd/street/appear')).restoring,
    prepare: prepareOpening,
    finishCast,
    CharacterView,
    CrowdView,
    ActionView,
    routines(world, props) {
      routines.set(world, props);
      staged = props;
    },
    exchange(matrix) { eyes.courier?.exchange(matrix); },
    footfalls: () => eyes.courier?.footfalls,
    behind: () => eyes.courier?.behind,
    leaving: () => !!eyes.courier?.leaving,
    presentCourier(character, blocked, stage, bicycle, frame) {
      if (character instanceof CharacterView) character.present(blocked, stage, bicycle, frame);
    },
    head: headOf,
    seated,
    reach(tick) { eyes.courier?.reach(tick); },
    draws: entity => filmed(entity) !== undefined && !drawnByCrowd(entity.id),
  };
}

/** Whoever's scene needs the crowd's body keeps it to the end of that sight of him: until he has got in somewhere, or nobody has asked for him for a while. When that was last. */
const kept = new WeakMap<SimWorld, Map<number, number>>();
export function staysOriginal(e: EntitySnapshot, world?: SimWorld, props?: RoutineProps): boolean {
  if (onVehicleStep(e) || (world && filmStage(world).roles.has(e.id))) return false;
  const needs = needsOriginal(e, props);
  if (world && props && e.civilian && !e.infected) {
    let last = kept.get(world);
    if (!last) kept.set(world, (last = new Map()));
    const stays = world.tick - (last.get(e.id) ?? -Infinity) <= 30;
    if (e.passengerOf !== undefined || e.hidden) last.delete(e.id);
    else if (needs || stays) return last.set(e.id, world.tick), true;
  }
  return needs;
}

/** What only the crowd's body can do, by now. */
function needsOriginal(e: EntitySnapshot, props?: RoutineProps): boolean {
  const c = e.civilian;
  // Walks to the door of a vehicle, up its step and climbs in or out himself (rest.ts, boards); a rider is the crowd's.
  if (e.passengerOf !== undefined) return !c || (!!c.story && c.story.clip !== 'npc-cower' && !(acts(e) && /^npc-(sit-down|stand-up)$/.test(c.story.clip)));
  if (!c || e.infected) return false;
  const step = c.schedule?.[c.scheduleStep ?? 0];
  if (c.story && c.story.clip !== 'npc-cower' && !plays(e) && !acts(e)) return true;
  // The film figure holds the weapon a fighter fights with, no other.
  const fights = c.ally?.gun && (c.ally.weapon === 'hmg' ? 'rifle' : c.ally.weapon);
  if ([e.appearance?.handProp, props?.preferred.get(e.id), plays(e) ? undefined : c.story?.prop].some(p => arms(p) && p !== fights)) return true;
  return (c.state === 'calm' || c.state === 'alarmed') && arms(step?.prop) && step?.prop !== fights;
}
/** A weapon, not something of everyday life. */
const arms = (prop?: string | null) => !!prop && /rifle|pistol|shotgun/.test(prop);

/** An ally's blows, shots, flinches and signs, and a resident's blows (neighbours.ts): the film figure has its own (tools/filmmotion/crowd/street/guns.ts, signs.ts), or he changed body with every one. */
const plays = (e: EntitySnapshot): boolean => (!!e.civilian?.ally || !!e.mind) && (/^(shoot|swing|hurt)$/.test(e.civilian?.story?.clip ?? '') || !!signs?.(e));
/** What the film figure can do comes with its own code, which only the film loads. */
export const learn = (signed: typeof signs, parts: typeof played) => void ((signs = signed), (played = parts));
let signs: ((e: EntitySnapshot) => unknown) | undefined;
/** Whether the film figure has a move for this part of a scene (tools/filmmotion/crowd/street/rest.ts). */
let played: ((e: EntitySnapshot) => boolean) | undefined;

/** People's parts in a scene. */
const acts = (e: EntitySnapshot): boolean => !!e.civilian?.story && !!played?.(e);
