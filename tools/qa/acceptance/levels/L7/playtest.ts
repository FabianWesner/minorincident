/** Owns the L7 decisions and observations used by real-input playtest sessions. */
import type { Page } from 'playwright';
import type { Game } from '../../../../../src/game/Game';
import { l7DepartureOf, l7EncountersOf } from '../../../../../src/levels/L7/services';
import { visibleGroupCentre, type Eyes } from '../../../../playtest/eyes';

/** Captures the L7 route and bus departure at the requested stages. */
export async function captureRoute(
  eyes: Eyes,
  ctx: {
    page: Page;
    quality: string;
    zoom: number;
    l7RoutePhotos: Set<string>;
    capture: (name: string) => Promise<string>;
    log: (entry: object) => void;
  },
): Promise<void> {
  const { page, quality, zoom, l7RoutePhotos, capture, log } = ctx;
  if (eyes.player && process.env.PLAYTEST_L7_DEPARTURE_CAPTURES === '1') {
    const p = eyes.player,
      stage =
        Math.hypot(p.x - 262.4, p.z - 15) < 6
          ? 'opening'
          : Math.hypot(p.x - 46.47, p.z - 46.37) < 7
            ? 'corridor'
            : Math.hypot(p.x + 50.26, p.z - 42.6) < 8
              ? 'bus'
              : null;
    if (stage && !l7RoutePhotos.has(stage)) {
      l7RoutePhotos.add(stage);
      await page.evaluate(() => window.__SS__!.pause());
      try {
        for (const zoom of stage === 'bus' ? [1.5, 0.8] : [1.5]) {
          await page.evaluate(async z => {
            window.__SS__!.camera.zoom(z);
            await window.__SS__!.screenshotReady();
          }, zoom);
          const file = await capture(`L7-${stage}-${quality}-z${zoom}`);
          log({ l7RoutePhoto: { file, stage, tick: eyes.tick, position: { x: p.x, z: p.z }, quality: quality, zoom } });
        }
      } finally {
        await page.evaluate(z => {
          window.__SS__!.camera.zoom(z);
          window.__SS__!.resume();
        }, zoom);
      }
    }
  }
}
export async function captureDeparture(
  eyes: Eyes,
  ctx: {
    page: Page;
    quality: string;
    zoom: number;
    l7BoardingPhotos: Set<string>;
    l7DeparturePhotos: Set<number>;
    capture: (name: string) => Promise<string>;
    log: (entry: object) => void;
    photoPresentation: () => Promise<object>;
  },
): Promise<void> {
  const { page, quality, zoom, l7BoardingPhotos, l7DeparturePhotos, capture, log, photoPresentation } = ctx;
  if (process.env.PLAYTEST_L7_DEPARTURE_CAPTURES === '1') {
    const shot = await page.evaluate(() => {
      const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
        d = l7DepartureOf(w)?.state;
      return d
        ? {
            phase: d.phase,
            tick: w.tick,
            seconds: d.phase === 'departing' ? (w.tick - d.startedAt) / 60 : 0,
            bus: { ...w.entities.get(d.busId)!.transform },
            boarded: [...l7DepartureOf(w)!.boarded],
          }
        : null;
    });
    if (shot?.phase === 'boarding' && !l7BoardingPhotos.has(quality)) {
      l7BoardingPhotos.add(quality);
      await page.evaluate(() => window.__SS__!.pause());
      try {
        const file = await capture(`L7-bus-boarding-${quality}`);
        log({
          l7BoardingPhoto: {
            file,
            tick: shot.tick,
            bus: shot.bus,
            boarded: shot.boarded,
            quality: quality,
            ...(await photoPresentation()),
          },
        });
      } finally {
        await page.evaluate(() => window.__SS__!.resume());
      }
    }
    if (shot)
      for (const seconds of [0.5, 3, 8])
        if (shot.seconds >= seconds && !l7DeparturePhotos.has(seconds)) {
          l7DeparturePhotos.add(seconds);
          const file = await capture(`L7-departure-${seconds}`);
          log({ l7DeparturePhoto: { file, requestedSeconds: seconds, ...shot, ...(await photoPresentation()) } });
          if (seconds === 0.5) {
            await page.evaluate(async () => {
              window.__SS__!.camera.zoom(0.8);
              await window.__SS__!.screenshotReady();
            });
            const wide = await capture('L7-departure-wide-z0.8');
            log({ l7DeparturePhoto: { file: wide, requestedSeconds: seconds, ...shot, ...(await photoPresentation()) } });
            await page.evaluate(z => window.__SS__!.camera.zoom(z), zoom);
          }
        }
  }
}

/** Approaches visible level pickups using physical movement. */
export async function collectPickup(
  e: Eyes,
  ctx: {
    ranged: RegExp;
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
    hold: (ms: number) => Promise<unknown>;
  },
): Promise<boolean> {
  const { releaseAim, press, wasdToward, hold } = ctx;
  // The L7 launcher is a required pickup before the corridor horde. A nearby
  // fight used to pre-empt the objective route and leave the courier firing
  // the army gun at the truck while the launcher sat three metres away.
  const l7Launcher = !e.player?.weapons.includes('weapon.rocket-launcher')
    ? e.weaponPickups?.find(pickup => pickup.action === 'weapon.rocket-launcher')
    : undefined;
  if (l7Launcher) {
    await releaseAim();
    const keys = wasdToward(e, l7Launcher.screen.x, l7Launcher.screen.y);
    await press(keys);
    await hold(150);
    return true;
  }
  return false;
}

/** Records the survivor roster and departure status for the L7 diagnostic. */
export async function auditRoster(page: Page, log: (entry: object) => void): Promise<void> {
  // r5-l7: read-only roster audit (following/dead/turned/boarded and the HUD follower alarm) for survivor-loss counts.
  if (process.env.PLAYTEST_L7_ROSTER_AUDIT === '1')
    log({
      l7Roster: await page
        .evaluate(() => {
          const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
            s = l7EncountersOf(w)?.state,
            p = w.entities.get(1)!.transform;
          const live = s?.roster.filter(r => r.status === 'following') ?? [];
          return {
            level: w.scenario,
            tick: w.tick,
            following: live.length,
            dead: s?.roster.filter(r => r.status === 'dead').length,
            turned: s?.roster.filter(r => r.status === 'turned').length,
            near18: live.filter(r => {
              const f = w.entities.get(r.id);
              return f && Math.hypot(f.transform.x - p.x, f.transform.z - p.z) <= 18;
            }).length,
            boarded: l7DepartureOf(w)?.boarded.length ?? 0,
            departure: l7DepartureOf(w)?.state.phase,
            blockedBy: w.solids.blockingBody(1)?.id,
            move: { ...w.inputFrame.move },
            survivor: { variant: w.entities.get(1)!.survivor!.variant, gearTier: w.entities.get(1)!.survivor!.gearTier },
            followers: live.map(r => {
              const f = w.entities.get(r.id)!;
              return {
                id: r.id,
                x: f.transform.x,
                z: f.transform.z,
                hp: f.health.current,
                state: f.civilian?.state,
                knockedUntil: f.civilian?.knockedUntil,
                blockedBy: w.solids.blockingBody(f.id)?.id,
              };
            }),
            alarm: s?.alarm && w.tick < s.alarm.until ? s.alarm.text : null,
          };
        })
        .catch(() => null),
    });
}

/** Enables the optional escort route while firing. */
export const coverDistance = (): number | undefined => (process.env.PLAYTEST_L7_ESCORT_ROUTE === '1' ? 1.2 : undefined);

/** Follows the survivor warning only while the corridor objective requests it. */
export const groupCue = (e: Eyes) =>
  e.step === 'corridor' && /Waiting for a survivor/.test(e.objective) && e.followerWarning && e.cue ? e.cue : null;

/** Keeps route and departure capture schedules within this session. */
export function createCaptures(): import('../../../../playtest/capture-context').LevelCaptures {
  const l7RoutePhotos = new Set<string>(),
    l7BoardingPhotos = new Set<string>(),
    l7DeparturePhotos = new Set<number>();
  return {
    async observe(phase, eyes, ctx) {
      if (phase === 'before') {
        await captureRoute(eyes, { ...ctx, l7RoutePhotos });
        await captureDeparture(eyes, { ...ctx, l7BoardingPhotos, l7DeparturePhotos });
      }
      return false;
    },
  };
}

/** Finds the visible group when it is outside this level's escort range. */
export const groupTarget = (e: Eyes) => (e.player ? visibleGroupCentre(e.player, e.allies, 18) : null);
