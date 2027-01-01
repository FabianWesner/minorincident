// Which figures there are and how they are cast. The street's own build writes it in (config.ts); the game says it before it loads the street (src/debug/filmFigures.ts).
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import type { RoutineProps } from '../../../../src/render/npc/RoutineProps';
import type { FigureTable } from '../../../../src/render/characters/film/figureTable';
import type { Entry } from '../../cast';

/** The figures that are there. */
export type Given = Record<string, { motion: Entry['motion']; ill: boolean; light: boolean }>;
/** By the table, only those asked for, or (null) the first ones by turns. `strict`: whoever has no finished figure stays the game's. */
export type Casting = { table?: FigureTable; asked?: string[]; strict?: boolean; /** Where a view has somebody look, if not where the game has. */ facing?(e: EntitySnapshot): number | undefined; /** What a view of the level tells the crowd to do and hold. */ props?(world: SimWorld): RoutineProps | undefined; original?(e: EntitySnapshot, world?: SimWorld): boolean } | null;
declare const FILM: Given, CAST: Casting;
export let film: Given = typeof FILM === 'undefined' ? {} : FILM, casting: Casting = typeof CAST === 'undefined' ? null : CAST;
export function give(figures: Given, by: Casting) { film = figures; casting = by; }
export const facing = (e: EntitySnapshot) => casting?.facing?.(e) ?? e.transform.yaw;
/** `through`: the game draws its own courier and weapon, including first-person and staged poses. */
export const eyes: {
  through: boolean;
  /** The lens is at her head. Her figure goes on moving, it is only not drawn: a new one would begin with a pose of rest. */
  tooNear?: boolean;
  stage?: import('../../../../src/render/levelView').StagedCourier;
  courier?: import('./CharacterView').CharacterView;
} = { through: false };
type Layered = { layers: { mask: number }; userData: Record<string, unknown> };
/** Takes something out of the picture without its owner knowing, or gives it back as it was. */
export function unseen(o: Layered, hide: boolean) {
  if (hide && o.userData.filmLayers === undefined) {
    o.userData.filmLayers = o.layers.mask;
    o.layers.mask = 0;
  } else if (!hide && o.userData.filmLayers !== undefined) {
    o.layers.mask = o.userData.filmLayers as number;
    delete o.userData.filmLayers;
  }
}
