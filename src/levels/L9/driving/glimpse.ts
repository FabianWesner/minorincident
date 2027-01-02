/**
 * L9's first glimpse of the Mega. Two lorries stand pulled off the lane, one on either side, before she can see that far; as the
 * APC comes up to them it runs from behind the one, across the road ahead, to behind the other, and is gone.
 */
import { dAtan2, dCos, dHypot, dSin } from '../../../core/deterministicMath';
import { isHealthySurvivor } from '../../../sim/npc/types';
import type { CoverWall } from '../../../sim/combat/HitQuery';
import { spawnSetPiece } from '../../../sim/missions/kit/setPiece';
import type { Point } from '../../../sim/npc/types';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { LevelNineDriving } from '../LevelNineDriving';
import { megaPlace, megaStep, show } from '../megaHunt';

const glimpse = {
  /** From here on the lorries may be set down, so far ahead on the lane she drives. */
  fromX: -342,
  toX: -240,
  aheadM: 112,
  lorry: 'veh.semi-trailer',
  /** Middle of each lorry, along the lane and off it; it stands across, 17 m long. The second is farther on: running there the Mega
   * stays ahead of her, so that the view from above has it in the picture as well (that ends 20 to 25 m ahead of the APC). */
  lorries: [
    { along: 0, side: -18 },
    { along: 13, side: 18 },
  ],
  /** The ground a lorry needs: along its length, every so many metres. */
  clearM: [-8, -4, 0, 4, 8],
  /** Its way: from behind the one, round the end of the other, to behind that. */
  way: [
    { along: 4, side: -18 },
    { along: 17, side: 6 },
    { along: 16.5, side: 19.5 },
  ],
  tallM: 2.8,
  /** So far off she is when it takes its place behind the first lorry: the picture of no view reaches there yet. */
  waitM: 42,
  /** It sets out when she is so near, at this speed. */
  startM: 17,
  speedMs: 20,
  /** Mia has seen it when it is in the open. */
  lineTicks: 75,
} as const;

/** The place of the lorries on her lane, which way it runs there, and when the Mega set out. */
export interface MegaGlimpse {
  x: number;
  z: number;
  dx: number;
  dz: number;
  startedAt?: number;
  done?: true;
}

const beside = (g: MegaGlimpse, along: number, side: number): Point => ({
  x: g.x + g.dx * along - g.dz * side,
  z: g.z + g.dz * along + g.dx * side,
});
/** Her place measured from the lorries: along the lane (ahead of them is less than 0) and to the side. */
const seenFrom = (g: MegaGlimpse, { x, z }: Point) => ({
  along: (x - g.x) * g.dx + (z - g.z) * g.dz,
  side: (z - g.z) * g.dx - (x - g.x) * g.dz,
});

const legM = (i: 0 | 1) =>
    dHypot(glimpse.way[i + 1].along - glimpse.way[i].along, glimpse.way[i + 1].side - glimpse.way[i].side),
  wayM = legM(0) + legM(1);
/** Where on its way it is after so many metres; at the end it stays. */
function onWay(m: number): { along: number; side: number } {
  const i = m < legM(0) ? 0 : 1,
    k = Math.min(1, (i ? m - legM(0) : m) / legM(i)),
    [a, b] = [glimpse.way[i], glimpse.way[i + 1]];
  return { along: a.along + (b.along - a.along) * k, side: a.side + (b.side - a.side) * k };
}

function setDown({ state: s, w, car, setPieces }: LevelNineDriving): void {
  const { x, z, yaw } = car.entity.transform;
  if (x < glimpse.fromX || x > glimpse.toX) return;
  // Off every lane she drives straight on.
  const [dx, dz] = [dCos(yaw), -dSin(yaw)],
    at = setPieces.lane(glimpse.aheadM) ?? { x: x + dx * glimpse.aheadM, z: z + dz * glimpse.aheadM, dx, dz };
  const free = (q: Point) =>
    !!w.systems.chunks?.resident(q.x, q.z) &&
    w.systems.infected!.director.unwatched(q, w.systems.districts?.groundHeight(q.x, q.z) ?? 0, 5) &&
    w.systems.infected!.nav.clear(q.x, q.z, 1.6);
  if (!glimpse.lorries.every(({ along, side }) => glimpse.clearM.every(m => free(beside(at, along, side + m))))) return;
  for (const { along, side } of glimpse.lorries)
    spawnSetPiece(w, glimpse.lorry, { ...beside(at, along, side), yaw: -dAtan2(at.dx * Math.sign(side), -at.dz * Math.sign(side)) });
  s.glimpse = { ...at };
}

/** Each lorry as a row of boxes, for whoever asks what hides the Mega. */
const screens = (g: MegaGlimpse): CoverWall[] =>
  glimpse.lorries.flatMap(({ along, side }) =>
    glimpse.clearM.map(m => ({ ...beside(g, along, side + m), y: 2.3, halfX: 1.4, halfY: 2.3, halfZ: 2.1 })),
  );

function leave(w: LevelNineDriving['w'], mega: EntitySnapshot): void {
  mega.hidden = true;
  mega.infected!.hidden = true;
  w.spatial.delete(mega.id);
}

export function megaGlimpse(controller: LevelNineDriving, mega: EntitySnapshot): void {
  const { state: s, w, car } = controller,
    her = car.entity.transform;
  if (!s.glimpse) setDown(controller);
  const g = s.glimpse,
    { director } = w.systems.infected!;
  if (!g || g.done) return;
  if (!director.screened) director.setScreens(screens(g));
  const unwatched = ({ x, z }: Point) => director.unwatched({ x, z }, w.systems.districts?.groundHeight(x, z) ?? 0, glimpse.tallM);
  if (g.startedAt === undefined) {
    const { along, side } = seenFrom(g, her),
      off = dHypot(along, side);
    if (along > 0) {
      // She drove round them.
      g.done = true;
      if (!mega.hidden) leave(w, mega);
      return;
    }
    if (mega.hidden) {
      const from = beside(g, glimpse.way[0].along, glimpse.way[0].side);
      if (off > glimpse.waitM || !unwatched(from)) return;
      mega.contactExempt = car.entity.id;
      mega.combat!.damageMultiplier = 0;
      show(w, mega, { ...megaPlace(w, mega, from), y: 0.7 }, -dAtan2(g.dx, -g.dz));
    }
    if (off > glimpse.startM) return;
    g.startedAt = w.tick;
    mega.infected!.state = 'chase';
    w.events.emit({ type: 'mega.cue', tick: w.tick, sourceId: mega.id, kind: 'roar', band: 'near' });
    if (s.roster.some(id => isHealthySurvivor(w.entities.get(id)) && w.entities.get(id)!.civilian?.survivor?.key === 'mia'))
      controller.line('L9.mega-what', glimpse.lineTicks);
    controller.line(controller.researchAlive() ? 'L9.mega-drive' : 'L9.mega-drive.alone', glimpse.lineTicks + 120);
    controller.signal('mega-sighting-1', mega.id);
  }
  // It waits behind the second lorry until nobody sees it there; once she is past that, it runs on into the fields.
  const ran = ((w.tick - g.startedAt) * glimpse.speedMs) / 60,
    end = glimpse.way[2],
    left = ran - wayM,
    past = left > 0 && seenFrom(g, her).along > end.along - 8 ? left : 0,
    at = onWay(ran),
    to = megaStep(w, mega, beside(g, at.along, at.side + past));
  show(w, mega, { x: to.x, y: 0.7, z: to.z }, to.yaw);
  if (left < 0 || !unwatched(to)) return;
  leave(w, mega);
  g.done = true;
}
