import { expect, vi } from 'vitest';
import { figureTable } from '../../src/render/characters/film/figureTable';
import { usesCivilianBody } from '../../src/render/crowdModels';
import { filmStage } from '../../src/render/filmStage';
import { lookModelOf } from '../../src/render/npc/civilian/shared';
import type { View } from '../../src/render/View';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { castOf, looksOf } from '../../tools/filmmotion/crowd/street/appear';
import { give, type Given } from '../../tools/filmmotion/crowd/street/given';
import { schedule } from '../../tools/filmmotion/crowd/street/schedule';
import { Understudies } from '../../tools/filmmotion/crowd/street/understudies';
import { filmed, person } from '../../tools/filmmotion/crowd/street/who';
import { registeredCast } from '../../tools/qa/registeredCast';

/** How far from the lens somebody still counts as in the picture. */
const nearM = 30;
/** After so many pictures the film figures arrive, in the middle of a shot. */
const arrive = 45;

/**
 * Watches the pictures of a scene in a level of whose people only the named ones are loaded: in every one of them each person is
 * drawn, by his film figure or by the game's crowd, and he changes from the one to the other on a cut only.
 * `drawnByCrowd` are those who needed it.
 */
export function unloadedCast(world: SimWorld, view: View) {
  const files = Object.values(figureTable).flatMap(entry => [entry, ...(entry.also ?? [])].flatMap(p => (p.turned ? [p.file, p.turned] : [p.file])));
  const stock = Object.fromEntries(['heroine', ...files].map(file => [file, { motion: {}, ill: false }])) as unknown as Given;
  give(stock, { strict: true, table: figureTable });
  const live = registeredCast(world);
  const cast = castOf(looksOf(world, live.definitions, figureTable), figureTable, stock);
  const order = schedule(world.level!.id, cast, figureTable, new Set(), undefined, new Map([['heroine', 0]]));
  const understudies = new Understudies(),
    stage = filmStage(world),
    drawnByCrowd = new Set<string>(),
    before = new Map<number, boolean>();
  let pictures = 0;
  const film = view.film.bind(view);
  view.film = shot => {
    film(shot);
    if (!shot) return;
    vi.stubGlobal('film', { live, chosen: new Set(cast), order });
    if (++pictures !== arrive && !shot.cut && pictures % 6) return;
    if (pictures === arrive) for (const who of order.later) order.complete(who);
    understudies.see(shot);
    understudies.begin();
    const seen = new Map<number, boolean>();
    for (const e of stage.world.entities.iterate()) {
      if (e.id === 1 || !person(e) || e.hidden || e.infected?.hidden || e.passengerOf !== undefined) continue;
      const { x, z } = e.transform;
      if (!shot.players?.has(e.id) && Math.hypot(x - shot.position.x, z - shot.position.z) > nearM) continue;
      const who = filmed(e, true);
      // Those are the crowd's anyway.
      if (!who) continue;
      const plays = !understudies.gives(e.id, order.ready.has(who), !!e.civilian?.story);
      seen.set(e.id, plays);
      if (plays) {
        canDraw(e, world.entities.get(e.id));
        drawnByCrowd.add(who);
      }
      if (before.has(e.id) && before.get(e.id) !== plays) expect(shot.cut, `${who} changes before the lens`).toBe(true);
    }
    understudies.end();
    before.clear();
    for (const [id, plays] of seen) before.set(id, plays);
  };
  /** The crowd draws everybody as the scene has him (CrowdView.ts of the film). */
  function canDraw(e: EntitySnapshot, own: EntitySnapshot | undefined): void {
    // Extras are in no list of the crowd.
    expect(own, `${e.id} is in the film only and nobody draws him`).toBeDefined();
    if (e.infected && !usesCivilianBody(e)) {
      expect(e.combat && e.faction === 'infected' && live.definitions.has(live.figureKey(e)), `the crowd has no body for ${e.archetype}`).toBe(true);
      return;
    }
    expect(lookModelOf(e), `the crowd has no body for ${e.id}`).toMatch(/^npc\./);
  }
  return { drawnByCrowd, pictures: () => pictures };
}
