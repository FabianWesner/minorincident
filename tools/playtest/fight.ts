/** Owns shared physical combat input, target damage observations and aim state for one browser session. */
import type { Page } from 'playwright';
import type { Eyes, Body } from './eyes';
import type { SessionOptions, Issue } from './types';
import type { Game } from '../../src/game/Game';
import type { LongFrame } from './frames';
import type { CombatPolicy } from './combat-policy';
import { rangedWeaponPattern as ranged } from './combat';
import { qualifyingUnhittableAttacks, type ResolvedAttackEvidence } from './progress';
import { markerWalkKeys } from './input';
type Point = { x: number; z: number };
export interface SessionCombatContext {
  page: Page;
  press(keys: string[]): Promise<void>;
  o: SessionOptions;
  lastProgress: { wall: number };
  keysDown: Set<string>;
  log(entry: object): void;
  issue(severity: Issue['severity'], kind: string, text: string, shot?: boolean, frame?: LongFrame): Promise<Issue>;
  safe(x: number, y: number, e: Eyes): { x: number; y: number };
  walkTowardScreenPoint(x: number, y: number): Promise<void>;
  policy(level: string | null): CombatPolicy;
  ring: (Point & { y: number }) | null;
  navPos: Point & { wall: number };
  stairFrame: number;
  lastClick: number;
  wasdToward(e: Eyes, x: number, y: number): string[];
  awayKeys(e: Eyes, b: Body): string[];
  travelEscapeKeys(e: Eyes, threat: Body, destination?: (Point & { y: number }) | null): Promise<string[]>;
  interactTarget: Point | null;
  navUntil: number;
  goalScreen(e: Eyes): Promise<{ x: number; y: number } | null>;
  escort: (Point & { id: number }) | null;
}
const hold = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export function createSessionCombat(ctx: SessionCombatContext) {
  const { page, press } = ctx;
  const shotAt = new Map<number, { hp: number; ms: number; last: number }>(),
    ignored = new Map<number, number>(),
    reportedUnhittable = new Set<number>();
  let aimHeld: number | null = null,
    lastCrowdKick = 0;
  let dodgePosition = { x: 0, z: 0, at: 0 },
    dodgeAttempt = 0,
    dodgeDetourUntil = 0,
    dodgeDetourKeys: string[] = [];
  const releaseAim = async () => {
    if (aimHeld !== null) {
      aimHeld = null;
      await page.mouse.up();
    }
  };
  const aimMounted = async (e: Eyes, target: Body, keys: string[]) => {
    await releaseAim();
    await press(keys);
    const blocked = await page.evaluate(
      p => !!document.elementFromPoint(p.x, p.y)?.closest('button, input, select, textarea, [role="button"], [role="dialog"]'),
      target.aim,
    );
    if (blocked) {
      await page.mouse.move(e.view.w / 2, e.view.h / 2);
      return;
    }
    // Keyboard K fires along the movement cone. Retreat cover needs the
    // carried gun selected and LMB aimed at the visible pursuer instead.
    if (e.player?.current !== 'weapon.army-mg') {
      await page.keyboard.press('Digit5');
      return;
    }
    await page.mouse.move(target.aim.x, target.aim.y);
    await page.mouse.down();
    aimHeld = target.id;
  };

  const fight = async (e: Eyes): Promise<boolean> => {
    const {
      o,
      lastProgress,
      keysDown,
      log,
      issue,
      safe,
      walkTowardScreenPoint,
      ring,
      wasdToward,
      awayKeys,
      travelEscapeKeys,
      interactTarget,
      navUntil,
      goalScreen,
      escort,
    } = ctx;

    if (o.routeOnly) return false;
    // Carried guns cannot fire from a vehicle; keep following the driving objective.
    if (!ctx.policy(e.level).status(e).admitted) return false;
    const actionServices = {
      page,
      releaseAim,
      press,
      keysDown,
      wasdToward,
      aimMounted,
      ring,
      navUntil,
      goalScreen,
      escort,
      log,
      hold,
      interactTarget,
      travelEscapeKeys,
      awayKeys,
    };
    const actionState = {
      get dodgePosition() {
        return dodgePosition;
      },
      set dodgePosition(value) {
        dodgePosition = value;
      },
      get dodgeDetourUntil() {
        return dodgeDetourUntil;
      },
      set dodgeDetourUntil(value) {
        dodgeDetourUntil = value;
      },
      get dodgeDetourKeys() {
        return dodgeDetourKeys;
      },
      set dodgeDetourKeys(value) {
        dodgeDetourKeys = value;
      },
      get dodgeAttempt() {
        return dodgeAttempt;
      },
      set dodgeAttempt(value) {
        dodgeAttempt = value;
      },

      get aimHeld() {
        return aimHeld;
      },
      set aimHeld(value) {
        aimHeld = value;
      },
      get lastCrowdKick() {
        return lastCrowdKick;
      },
      set lastCrowdKick(value) {
        lastCrowdKick = value;
      },
      get navPos() {
        return ctx.navPos;
      },
      set navPos(value) {
        ctx.navPos = value;
      },
    };
    const levelFight = await ctx.policy(e.level).act({ phase: 'prepare', eyes: e, services: actionServices, state: actionState });
    if (levelFight !== undefined) return levelFight;
    // While the objective is not progressing, only fight what is close: walking on matters more than ranged shots.
    const lostTime = (Date.now() - lastProgress.wall) / 1000 > 30;
    const {
      reach,
      target: threat,
      cover,
    } = ctx.policy(e.level).decide({
      eyes: e,
      lostTime,
      ring,
      eligible: body => (ignored.get(body.id) ?? 0) < Date.now(),
    });
    if (!threat) {
      if (keysDown.has('Space') || keysDown.has('KeyJ') || keysDown.has('KeyK')) await press([]);
      await releaseAim();
      return false;
    }
    // Time spent on a target without hurting it accumulates across target switches.
    const now = Date.now(),
      seen = shotAt.get(threat.id) ?? { hp: threat.hp, ms: 0, last: now };
    // Checkpoint retries restore HP on the same actor ID; that begins a new
    // damage observation rather than inheriting the previous attempt's minimum.
    if (threat.hp !== seen.hp) {
      seen.hp = threat.hp;
      seen.ms = 0;
    } else seen.ms += Math.min(500, now - seen.last);
    seen.last = now;
    shotAt.set(threat.id, seen);
    if (seen.ms > 8000 && ctx.policy(e.level).status(e).mandatory && threat.max >= 1000) {
      // Walking toward this objective marker means walking into the boss.
      // Keep the visible target, make space and retry the ordinary aim input.
      log({ mandatoryBossRetarget: threat.id, hp: threat.hp, tick: e.tick });
      seen.ms = 0;
      await releaseAim();
    }
    if (seen.ms > 8000 && threat.arenaBoss) {
      // An L8 arena boss is the objective; it cannot be walked past. On its rock shelf the gorilla takes no floor fire for a few seconds
      // (gb-low-a: the driver then ignored it for 20 s, and the unchanged HP re-flagged it at once, so it never fired again: HP 841
      // from 27 s to 200 s, 5 deaths). Keep it as the target with a fresh observation window.
      log({ arenaBossNoDamage: threat.id, hp: threat.hp, tick: e.tick });
      seen.ms = 0;
    }
    if (seen.ms > 8000) {
      // A target that takes no damage for 8 s is unreachable (behind a fence) or ignores hits: note it, walk on.
      const diagnostic = await page.evaluate(id => {
        const a = window.__SS__!,
          g = (window.__SCENE__ as unknown as { game: import('../../src/game/Game').Game }).game;
        const render = a.getState().render as unknown as { healthBars?: { bars: { id: number }[] } };
        return {
          entity: a.getEntity(id),
          bar: render.healthBars?.bars.some(b => b.id === id),
          input: g.world.inputFrame,
          control: g.world.controls.snapshot(),
          pick: g.input.picker.last,
        };
      }, threat.id);
      // A pointer cancellation releases the game's hold while Playwright still
      // remembers its mouse-down. Restore a real edge before judging damage.
      if (aimHeld !== null && !diagnostic.input.left.held && !diagnostic.input.right.held && !diagnostic.input.mouseAttack) {
        await releaseAim();
        await page.mouse.move(threat.aim.x, threat.aim.y);
        await page.mouse.down();
        aimHeld = threat.id;
        seen.ms = 0;
        log({ physicalAimRearmed: threat.id, tick: e.tick, diagnostic });
        return true;
      }
      // A fresh window after the 20 s: with unchanged HP the accumulated time re-flagged the target on sight, ignoring it for good.
      ignored.set(threat.id, Date.now() + 20_000);
      seen.ms = 0;
      log({ unhittable: threat.id, d: threat.d, state: threat.state, hp: threat.hp, diagnostic });
      await releaseAim();
      const resolvedRows = await page.evaluate(
        () => (window as unknown as { __playtestResolved?: ResolvedAttackEvidence[] }).__playtestResolved ?? [],
      );
      const resolvedEvidence = qualifyingUnhittableAttacks(resolvedRows, threat.id, e.tick);
      log({
        unchangedHpDiagnostic: threat.id,
        resolvedEvidence,
        reason: 'Observation time alone is not evidence of a qualifying attack',
      });
      if (!reportedUnhittable.has(threat.id) && resolvedEvidence.length >= 8) {
        reportedUnhittable.add(threat.id);
        await issue(
          'P2',
          'enemy-unhittable',
          `Infected #${threat.id} unchanged after 8 resolved melee queries qualified it; attack IDs ${resolvedEvidence.map(row => row.attackId).join(',')}; query/hit/damage evidence in unchangedHpDiagnostic`,
        );
      }
      return false;
    }
    const travelAction = await ctx.policy(e.level).act({
      phase: 'travel',
      eyes: e,
      threat,
      now,
      services: actionServices,
      state: actionState,
    });
    if (travelAction !== undefined) return travelAction;
    if (threat.d > reach) {
      // walk toward the ally's attacker
      if (Date.now() - ctx.lastClick > 700) {
        const s = safe(threat.screen.x, threat.screen.y, e);
        await walkTowardScreenPoint(s.x, s.y);
        ctx.lastClick = Date.now();
      }
      return true;
    }
    const crowdAction = await ctx
      .policy(e.level)
      .act({ phase: 'crowd', eyes: e, threat, now, services: actionServices, state: actionState });
    if (crowdAction !== undefined) return crowdAction;
    if (ranged.test(e.player?.current ?? '')) {
      const rangedAction = await ctx.policy(e.level).act({
        phase: 'ranged',
        eyes: e,
        threat,
        now,
        services: actionServices,
        state: actionState,
      });
      if (rangedAction !== undefined) return rangedAction;
      // Keep covering pursuers while following a checkpoint or heard L5 cue,
      // rather than planting until every recovering street infected is clear.
      let retreatKeys: string[] = [];
      const coverGoal = cover?.goal ?? ring;
      const coverDistance = cover?.distance;
      if (
        coverDistance !== undefined &&
        e.player &&
        coverGoal &&
        Math.hypot(coverGoal.x - e.player.x, coverGoal.z - e.player.z) > coverDistance
      ) {
        const points = await page.evaluate(
          ({ p, goal }) => {
            const a = window.__SS__!,
              w = (window.__SCENE__ as unknown as { game: Game }).game.world;
            const out = { ...goal },
              radius = w.entities.get(1)!.combat?.radius ?? 0.3;
            window.__SS__!.steering.route(
              w?.systems.infected!.nav.forPlayer(radius),
              p,
              goal,
              { path: [], goal: -1, pathIndex: 0 },
              radius,
              out,
              Infinity,
              true,
            );
            // Project a nearby point along the route: a far point behind the
            // camera can reverse its apparent screen bearing.
            const scale = Math.min(1, 3 / (Math.hypot(out.x - p.x, out.z - p.z) || 1));
            return [
              a.input.project(p, 'player'),
              a.input.project({ x: p.x + (out.x - p.x) * scale, z: p.z + (out.z - p.z) * scale }, 'player'),
            ];
          },
          { p: e.player, goal: coverGoal },
        );
        retreatKeys = markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (ctx.stairFrame++ % 12) / 12);
        if (now - lastCrowdKick > 1500) {
          lastCrowdKick = now;
          log({ movingCover: e.tick, level: e.level, keys: retreatKeys, input: 'physical WASD + mouse; read-only route steering' });
        }
      }
      // Held LMB aims at the current cursor; no target command or approach is created.
      // A visible loss alarm points toward the threatened residents. Move
      // toward it while firing, so the shelter fight stays within view.
      const coverAction = { phase: 'cover' as const, eyes: e, now, keys: retreatKeys, services: actionServices, state: actionState };
      await ctx.policy(e.level).act(coverAction);
      retreatKeys = coverAction.keys;
      await press(retreatKeys);
      await page.mouse.move(threat.aim.x, threat.aim.y);
      if (aimHeld === null) {
        await page.mouse.down();
      }
      aimHeld = threat.id;
      return true;
    }
    const result = await ctx.policy(e.level).act({
      phase: 'melee',
      eyes: e,
      threat,
      now,
      services: actionServices,
      state: actionState,
    });
    if (result !== undefined) return result;
    if (!ranged.test(e.player?.current ?? '') && e.player && e.player.hp < e.player.max * 0.3 && threat.d < 2) {
      // A keyboard attack uses aim assist; mouse attacks aim through the ground ray.
      await releaseAim();
      await page.mouse.move(threat.screen.x, threat.screen.y);
      await press(['Space', ...awayKeys(e, threat)]);
      return true;
    }
    await press([]);
    await page.mouse.move(threat.aim.x, threat.aim.y);
    if (aimHeld === null) {
      await page.mouse.down();
    }
    aimHeld = threat.id;
    return true;
  };

  return {
    fight,
    async retreat(e: Eyes) {
      const state = {
        get aimHeld() {
          return aimHeld;
        },
        set aimHeld(value) {
          aimHeld = value;
        },
      };
      return ctx.policy(e.level).act({
        phase: 'retreat',
        eyes: e,
        state,
        services: { page, releaseAim, press, hold, nextPhase: () => (ctx.stairFrame++ % 12) / 12 },
      });
    },
    releaseAim,
    get aimHeld() {
      return aimHeld;
    },
    set aimHeld(value: number | null) {
      aimHeld = value;
    },
    reset() {
      shotAt.clear();
      ignored.clear();
      reportedUnhittable.clear();
    },
  };
}
