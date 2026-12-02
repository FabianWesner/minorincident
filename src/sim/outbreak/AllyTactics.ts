/** Shooting tactics, callouts and view-bound behavior shared by allied civilians. */
import { allyCadence, allyCallout, allyViewM, allyTactics, type AllyTactic } from '../../data/allyCombat';
import type { SimWorld } from '../root/SimWorld';
import type { SpawnDirector } from '../ai/SpawnDirector';
import type { EntitySnapshot } from '../world/types';
import type { AllyState } from '../npc/types';
import { dist, ticks } from '../../core/maths';
import { dCos, dHypot, dSin, dAtan2 } from '../../core/deterministicMath';

export function cadence(world: SimWorld, e: EntitySnapshot, a: AllyState, shotS: number): number {
  const c = allyCadence[(a.weapon === 'shotgun' ? 'hunting-rifle' : a.weapon) ?? (a.role === 'soldier' ? 'rifle' : 'pistol')],
    tick = world.tick;
  a.mag = (a.mag ?? 0) + 1;
  a.burstN = (a.burstN ?? 0) + 1;
  if (a.mag >= c.mag) {
    a.mag = 0;
    a.burstN = 0;
    a.reloadUntil = tick + ticks(c.reloadS);
    a.still = undefined;
    callout(world, e, 'Reloading!');
    return ticks(c.reloadS);
  }
  if (a.burstN < c.burst) return Math.max(1, ticks(c.gapS));
  a.burstN = 0;
  const pause = c.burst * shotS - (c.burst - 1) * c.gapS - (c.reloadS * c.burst) / c.mag;
  return Math.max(1, ticks(Math.max(pause, c.burst > 1 ? 0.25 : shotS * 0.5)));
}
/** The player's view rule (SpawnDirector.inPlayerView); bare test worlds without a spawn director see everything. */
export function playerSees(world: SimWorld, p: { x: number; z: number; y?: number }, inset?: number): boolean {
  const director = world.systems.infected?.director as SpawnDirector | undefined;
  return director ? director.inPlayerView(p, allyViewM, inset) : true;
}
/** An ally the view rule binds: inside the player's sim-camera frame and within `allyViewM` of the courier. (A plain 22 m circle bound
 * nearly the whole camp around the quartermaster: 3 of 20 soldiers left 50 s after the turn; the frame keeps 17 at 84 s.) Without a
 * camera volume (bare sim worlds) nobody is bound. */
export function allyOnScreen(world: SimWorld, p: { x: number; z: number; y?: number }): boolean {
  const player = world.entities.get(1)?.transform;
  if (player && dHypot(p.x - player.x, p.z - player.z) > allyViewM) return false;
  return (world.systems.infected?.director as SpawnDirector | undefined)?.inFrame(p) ?? false;
}
/** A short shout (speech bubble + bark) from a fighter the player can see; one at a time, each fighter rarely. */
export function callout(world: SimWorld, e: EntitySnapshot, text: 'Reloading!' | "They're inside!" | 'Behind us!'): void {
  const a = e.civilian!.ally!,
    tick = world.tick;
  let latest = -1e9,
    said = -1e9;
  const actors = world.entities.values();
  for (const actor of actors) {
    const state = actor.civilian?.ally;
    latest = Math.max(latest, state?.lastCallout ?? -1e9);
    said = Math.max(said, state?.lastLines?.[text] ?? -1e9);
  }
  if (tick - (a.calloutAt ?? -1e9) < ticks(allyCallout.perAllyS) || tick - latest < ticks(allyCallout.globalS)) return;
  // A level load restarts the clock: a stamp from the previous world tick range is not a recent line.
  if (said <= tick && tick - said < ticks(allyCallout.sameLineS)) return;
  if (!playerSees(world, e.transform, 0.85)) return;
  a.calloutAt = tick;
  for (const actor of actors) {
    const state = actor.civilian?.ally;
    if (!state) continue;
    state.lastCallout = tick;
    (state.lastLines ??= {})[text] = tick;
  }
  world.events.emit({ type: 'ally.callout', tick, id: e.id, text, position: { x: e.transform.x, z: e.transform.z } });
}
export function tacticFor(a: AllyState): AllyTactic {
  return a.role === 'officer' ? allyTactics.officer : a.role === 'soldier' ? allyTactics.soldier : allyTactics.civilian;
}

/**
 * Fighting on the move for every shooting ally (police PO 2026-10-09: "they need to move like real policemen would do, not standing
 * still"; all allies PO 2026-10-13: "Everyone is just standing around and shooting"): a shove or rifle butt at arm's length, a backstep
 * (always facing the threat) when an infected closes in or a crowd presses, stepping away from a grabbed teammate, a sidestep to clear
 * the line of fire past a teammate or the courier, spreading out from a neighbour, a short reposition every few shots, and a new firing
 * position (low cover first, pairs flank to the same side) whenever the fighter has stood on one spot for `stillS`. Steps are short,
 * kept within `leashM` of the post, and the fighter keeps firing while stepping. Returns true while busy.
 */
export function tactics(
  world: SimWorld,
  e: EntitySnapshot,
  a: AllyState,
  target: EntitySnapshot,
  d: number,
  dx: number,
  dz: number,
): boolean {
  const tick = world.tick,
    c = e.civilian!,
    nx = dx / (d || 1),
    nz = dz / (d || 1),
    nav = world.systems.infected!.nav,
    pt = tacticFor(a);
  const face = () => {
    e.transform.yaw = -dAtan2(dz, dx);
  };
  const here = e.transform;
  if (!a.still || dHypot(a.still.x - here.x, a.still.z - here.z) > 0.3) a.still = { x: here.x, z: here.z, tick };
  if (a.step) {
    if (tick >= a.step.until || dHypot(a.step.x - e.transform.x, a.step.z - e.transform.z) <= 0.15) a.step = undefined;
    else {
      world.followers.move(e, a.step, pt.stepMs, c, 0.1);
      face();
      return false;
    }
  }
  // Shove: an infected at arm's length takes a baton strike (officers) or a rifle butt instead of a point-blank shot.
  if (d <= pt.batonReachM) {
    if (tick < a.nextAttack) {
      face();
      return true;
    }
    a.nextAttack = tick + ticks(pt.batonS);
    a.baton = true;
    a.strikeAt = tick + ticks(pt.batonWindupS);
    a.strikeTarget = target.id;
    a.hits++;
    c.story = { clip: 'swing', start: tick };
    return true;
  }
  if (tick < (a.stepAfter ?? 0)) return false;
  const post = a.post ?? e.transform;
  const go = (gx: number, gz: number, far = 1): boolean => {
    if (
      dHypot(gx - post.x, gz - post.z) > (a.follow ? 99 : pt.leashM) ||
      !nav.clear(gx, gz, 0.4) ||
      !nav.visible(here, { x: gx, z: gz }, 0.35)
    )
      return false;
    a.step = { x: gx, z: gz, until: tick + ticks(pt.stepS * far) };
    a.stepAfter = tick + ticks(pt.stepEveryS);
    return true;
  };
  // Pairs (consecutive ids) shift to the same side, so two fighters flank together.
  const side = Math.floor(e.id / 2) % 2 ? 1 : -1;
  // Backstep (backpedal while aiming): keep distance from what closes in.
  if (
    c.state !== 'grabbed' &&
    d < pt.backstepM &&
    (go(here.x - nx * pt.stepM, here.z - nz * pt.stepM) || go(here.x - nz * side * pt.stepM, here.z + nx * side * pt.stepM))
  )
    return false;
  if ((tick + e.id) % 6 === 0 && tacticsSpacing(world, e, a, target, d, nx, nz, go)) return false;
  // Reposition after a few shots: a short lateral step, alternating sides.
  if (a.hits > 0 && a.hits % pt.repositionShots === 0 && a.repoHits !== a.hits) {
    a.repoHits = a.hits;
    if (
      go(here.x - nz * side * pt.stepM, here.z + nx * side * pt.stepM) ||
      go(here.x + nz * side * pt.stepM, here.z - nx * side * pt.stepM)
    )
      return true;
  }
  // Nobody stands on one spot for long: the next firing position, behind low cover when one is near.
  if (tick - a.still.tick > ticks(pt.stillS)) {
    const spot = firingSpot(world, e, target, d, nx, nz, side, pt);
    if (spot && go(spot.x, spot.z)) return false;
    a.still.tick = tick - ticks(pt.stillS) + 20; // nowhere to go: try again in a third of a second
  }
  return false;
}

/** Every sixth tick: clear the line of fire past a teammate, spread from a neighbour, step away from a grabber or a pressing crowd. True when a step was taken. */
function tacticsSpacing(
  world: SimWorld,
  e: EntitySnapshot,
  a: AllyState,
  target: EntitySnapshot,
  d: number,
  nx: number,
  nz: number,
  go: (gx: number, gz: number, far?: number) => boolean,
): boolean {
  const here = e.transform,
    pt = tacticFor(a);
  // Line of fire: a teammate or the courier near the line to the target.
  for (const id of world.spatial.query({ x: here.x + (nx * d) / 2, z: here.z + (nz * d) / 2, r: d / 2 + 0.5 })) {
    if (id === e.id || id === target.id) continue;
    const o = world.entities.get(id);
    if (!o || o.health.current <= 0 || !(o.id === 1 || o.civilian?.ally)) continue;
    const ox = o.transform.x - here.x,
      oz = o.transform.z - here.z,
      along = ox * nx + oz * nz,
      across = -ox * nz + oz * nx;
    if (along > 0.4 && along < d - 0.4 && Math.abs(across) < pt.clearM) {
      const s = across >= 0 ? -1 : 1;
      if (go(here.x - nz * s * pt.stepM, here.z + nx * s * pt.stepM) || go(here.x + nz * s * pt.stepM, here.z - nx * s * pt.stepM))
        return true;
    }
  }
  // Spread out from a neighbour; back off from a crowd (3+ infected within 3 m) or from a teammate's grabber.
  let press = 0,
    px = 0,
    pz = 0;
  for (const id of world.spatial.query({ x: here.x, z: here.z, r: 4 })) {
    if (id === e.id) continue;
    const o = world.entities.get(id);
    if (!o || o.health.current <= 0) continue;
    const ox = here.x - o.transform.x,
      oz = here.z - o.transform.z,
      od = dHypot(ox, oz) || 1;
    if (o.infected && !o.hidden && od < 3) {
      press++;
      px += ox / od;
      pz += oz / od;
      continue;
    }
    if (!o.civilian?.ally || (o.civilian.state === 'grabbed' && a.role === 'officer')) continue;
    if (o.civilian.state === 'grabbed') {
      const g = world.entities.get(o.civilian.attacker);
      if (
        g &&
        go(
          here.x + ((here.x - g.transform.x) / (dist(here, g.transform) || 1)) * pt.stepM,
          here.z + ((here.z - g.transform.z) / (dist(here, g.transform) || 1)) * pt.stepM,
        )
      )
        return true;
      continue;
    }
    if (od < pt.spreadM && go(here.x + (ox / od) * pt.stepM, here.z + (oz / od) * pt.stepM)) return true;
  }
  // Police keep the PO 10-12 balance (they hold and get overwhelmed); soldiers and civilians back off from a crowd.
  if (press >= 3 && a.role !== 'officer') {
    const pd = dHypot(px, pz) || 1;
    if (go(here.x + (px / pd) * pt.stepM * 1.8, here.z + (pz / pd) * pt.stepM * 1.8, 1.6)) return true;
  }
  return false;
}
/** Sidestep when a human blocks the shot: to the side (1 or 2 steps) from which the line is clear, else the pair's side. */
export function clearLine(world: SimWorld, e: EntitySnapshot, a: AllyState, target: EntitySnapshot, nx: number, nz: number): void {
  const tick = world.tick,
    pt = tacticFor(a),
    nav = world.systems.infected!.nav,
    here = e.transform,
    post = a.post ?? here,
    hx = here.x,
    hz = here.z;
  if (a.step || tick < (a.stepAfter ?? 0) - ticks(pt.stepEveryS / 2)) return;
  const side = Math.floor(e.id / 2) % 2 ? 1 : -1;
  let pick: { x: number; z: number } | null = null;
  for (const k of [1, 2])
    for (const s of [side, -side]) {
      const x = hx - nz * s * pt.stepM * k,
        z = hz + nx * s * pt.stepM * k;
      if (!(a.follow || dHypot(x - post.x, z - post.z) <= pt.leashM) || !nav.clear(x, z, 0.4) || !nav.visible(here, { x, z }, 0.35))
        continue;
      here.x = x;
      here.z = z;
      const clear = world.systems.combat!.query.alliedShotClear(e, target, tick);
      here.x = hx;
      here.z = hz;
      if (clear) {
        a.step = { x, z, until: tick + ticks(pt.stepS * k) };
        a.stepAfter = tick + ticks(pt.stepEveryS);
        return;
      }
      pick ??= { x, z };
    }
  if (pick) {
    a.step = { ...pick, until: tick + ticks(pt.stepS) };
    a.stepAfter = tick + ticks(pt.stepEveryS);
  }
}
/** Candidate firing positions one step away (forward-diagonal when far, back-diagonal when close, else lateral first); the target
 * must stay in the line of fire, and a spot with low cover (a sandbag, crate or car at knee height toward the target) wins. */
function firingSpot(
  world: SimWorld,
  e: EntitySnapshot,
  target: EntitySnapshot,
  d: number,
  nx: number,
  nz: number,
  side: number,
  pt: AllyTactic,
): { x: number; z: number } | null {
  const q = world.systems.combat!.query,
    nav = world.systems.infected!.nav,
    here = e.transform,
    base = dAtan2(nz, nx),
    r = pt.stepM;
  const angles = d < 6 ? [140, -140, 100, -100] : d > 12 ? [45, -45, 90, -90] : [90, -90, 135, -135, 45, -45];
  let best: { x: number; z: number } | null = null;
  for (const deg of angles) {
    const t = base + (side * deg * Math.PI) / 180,
      x = here.x + dCos(t) * r,
      z = here.z + dSin(t) * r;
    if (dHypot(x - (e.civilian!.ally!.post ?? here).x, z - (e.civilian!.ally!.post ?? here).z) > pt.leashM && !e.civilian!.ally!.follow)
      continue;
    if (!nav.clear(x, z, 0.4)) continue;
    const at = { x, y: here.y, z };
    if (!q.shotVisible(at, target.transform, target.id)) continue;
    const tx = target.transform.x - x,
      tz = target.transform.z - z,
      td = dHypot(tx, tz) || 1;
    if (q.clearDistance({ x, y: here.y - 0.35, z }, { x: tx / td, y: 0, z: tz / td }, Math.min(2, td)) < Math.min(1.9, td - 0.5))
      return { x, z };
    best ??= { x, z };
  }
  return best;
}
/** On the level's narrow resting deck a calm squad pulls in behind its leader instead of keeping the street band. */
export function rampPullback(world: SimWorld, leader: EntitySnapshot): boolean {
  // The level's narrow resting deck; ordinary street pursuit keeps its existing band.
  const deck = world.hooks.allies?.restingDeck?.(world);
  return (
    !!deck &&
    leader.transform.x >= deck.x0 &&
    leader.transform.x <= deck.x1 &&
    dHypot(leader.survivor?.velocity.x ?? 0, leader.survivor?.velocity.z ?? 0) <= 0.5
  );
}
