import { installThreatObserver } from './threat-observer';
import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { launchProfile } from '../browser-pool/client';
import { canShootVehicleObjective, EscortClearance, look, visibleGroupTarget, type Body, type Eyes } from './eyes';
import {
  assertRenderedBodies,
  campaignEndingComplete,
  campaignEndingWaiting,
  isMandatoryBossObjective,
  needsZoomInput,
  observeWithin,
  shouldResumePause,
} from './startup';
import {
  rangedWeaponPattern as ranged,
  campaignCombatWeapon,
  campaignThreat,
  canCoverVisibleAllies,
  finaleDodgeGoal,
  fistsRetreatAttack,
  keepMovingWithFists,
  prioritizeAllyThreat,
  rocketAimPoint,
} from './combat';
import { weaponKey } from '../../src/data/weaponKeys';
import { PlaytestProgress, qualifyingUnhittableAttacks, type ResolvedAttackEvidence } from './progress';
import { dodgeWalkKeys, markerWalkKeys } from './input';
import { frameInterval, installFrameProbe, type LongFrame } from './frames';
import { VehicleRecovery, VehicleRouteRecovery } from './driving';
import type { Game } from '../../src/game/Game';
import { l2Routes } from '../../src/levels/L2/debug/LevelTwoBot';
import { installFinalAudit } from './final-audit';
import { installSoftlockAudit } from './softlock-audit';
import { crossing } from '../../src/content/districts/crossing';
import { cure } from '../../src/levels/L10/district';
import { l9Course, l9Groups } from '../../src/levels/L9/data';
import { l5Fires, l5Survivors } from '../../src/levels/L5/data';
import { installAcceptanceLedger } from './acceptance-ledger';
import { observeAttackStarts } from '../qa/threat/attackStarts';
import { l7DepartureOf, l7EncountersOf } from '../../src/levels/L7/services';
import { l9Of } from '../../src/levels/L9/access';
import { l5Of } from '../../src/levels/L5/access';
import { browserThreatWindows } from '../qa/threat/phases';
import { holdPhases } from '../qa/acceptance/levels/L6/browser';

/**
 * One browser session of the playtest driver (run under tools/e2e-lock.sh by play.ts).
 * Plays levels by real device input only: physical WASD movement, mouse aim + LMB / Space to attack, E to interact, real clicks on the menu
 * and mission buttons. Camera zoom is explicit QA configuration. It follows the HUD objective text, the ring and the screen-edge arrow.
 * Game state is used (a) to read what the HUD shows anyway and (b) to locate itself when lost; every (b)
 * is logged as an "assist" entry and named in the report.
 */
export interface SessionOptions {
  origin: string;
  out: string;
  levels: string[];
  quality: 'low' | 'high';
  zoom: number;
  weapon?: string;
  heroine: 'female' | 'male';
  /** new: title → Start game → heroine → L1. continue: title → Start game → resume level (menu Continue). debug: level list with ?debug=1. */
  entry: 'new' | 'continue' | 'debug';
  profile: string;
  levelMinutes: number;
  stopAfterLevel: boolean;
  tag: string;
  noSkip?: boolean;
  /** Bounded diagnostic sample; finish without skipping an objective when time expires. */
  sampleSeconds?: number;
  viewport?: { width: number; height: number };
  /** At a bounded L10 batch boundary, use paused Settings to save the live production Resume snapshot. */
  saveOnYield?: boolean;
  /** Authored road selected by a logged map assist; all driving stays WASD. */
  l9Route?: 'road' | 'countryside' | 'dry-shortcut';
  l9Waypoints?: [number, number][];
  routeOnly?: boolean;
  immortal?: boolean;
  screamCaptures?: boolean;
  captureZooms?: number[];
  /** Start the single level at this mission checkpoint (Game.loadLevel checkpoint restore + the level's campaign preset); mortal, real input afterwards. */
  checkpoint?: string;
  checkpointFixture?: string;
}
export interface Issue {
  level: string;
  tick: number;
  x: number;
  z: number;
  severity: 'P0' | 'P1' | 'P2' | 'P3';
  kind: string;
  text: string;
  captures: string[];
  step: string | null;
  objective: string;
}
export interface LevelRun {
  checkpoint?: string;
  level: string;
  entry: string;
  heroine: string;
  finished: boolean;
  skipped: string[];
  wallSeconds: number;
  simSeconds: number;
  maxNoProgressSeconds: number;
  deaths: number;
  assists: number;
  attacks: Record<string, number>;
  weaponsStart: string[];
  weaponsEnd: string[];
  renderErrors?: number;
  steps: { id: string; text: string; tick: number; marker: unknown }[];
}

const hold = (ms: number) => new Promise(r => setTimeout(r, ms));
// Explore the public street grid until a sign-of-life ping supplies a discovery
// destination. These are street intersections, independent of hiding places.
const l5SearchStreets = [-40, 0, 46].flatMap(z =>
  [-60, -30, 0, 30, 60].map(x => ({ key: `explore:${x}:${z}`, ringAt: [x, z], place: 'street exploration' })),
);

export async function runSession(o: SessionOptions): Promise<{ runs: LevelRun[]; issues: Issue[]; yielded: boolean }> {
  if (o.saveOnYield && (o.levels.length !== 1 || o.levels[0] !== 'L10' || !o.sampleSeconds))
    throw new Error('Resume batches require one bounded L10 route');
  let yielded = false;
  const visibleOnly = process.env.PLAYTEST_VISIBLE_ONLY === '1';
  const heapProbe = process.env.PLAYTEST_HEAP_PROBE === '1';
  if (heapProbe && (process.env.PLAYTEST_THREAT_AUDIT !== '1' || process.env.PLAYTEST_FRAME_GATE === '1'))
    throw Error('Collected heap probes require paused threat captures and are diagnostic, not frame qualification');
  const l5Order = process.env.PLAYTEST_L5_ORDER?.split(',');
  if (l5Order && (new Set(l5Order).size !== 5 || l5Order.some(key => !l5Survivors.some(s => s.key === key))))
    throw new Error('PLAYTEST_L5_ORDER requires all five survivor keys once');
  const plannedL5Search = (process.env.PLAYTEST_L5_TOUR === '1' || !!l5Order) && !visibleOnly;
  mkdirSync(o.out, { recursive: true });
  mkdirSync(join(o.out, 'captures'), { recursive: true });
  const logFile = join(o.out, `log-${o.tag}.jsonl`);
  const log = (entry: object) => appendFileSync(logFile, JSON.stringify({ t: new Date().toISOString(), ...entry }) + '\n');
  const cueAudio = process.env.PLAYTEST_AUDIO_CUES === '1';
  const args =
    process.platform === 'darwin'
      ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  args.push('--explicitly-allowed-ports=5061');
  if (cueAudio) args.push('--mute-audio'); // Keep real cue scheduling while silencing the host's speakers.
  const webgpu = process.env.PLAYTEST_BACKEND === 'webgpu';
  if (webgpu) args.push('--enable-unsafe-webgpu');
  const context = await launchProfile(resolve(o.profile), {
    headless: true,
    args,
    viewport: o.viewport ?? { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const page = context.pages()[0] ?? (await context.newPage());
  let pageClosed = false;
  let pageCrashed = false;
  page.on('close', () => {
    pageClosed = true;
  });
  page.on('crash', () => {
    pageCrashed = true;
  });
  try {
    // tsx keeps function names with a __name helper; page-side functions need it defined.
    const noFrameTiming = process.env.PLAYTEST_NO_FRAME_TIMING === '1';
    if (noFrameTiming && (process.env.PLAYTEST_FRAME_GATE === '1' || process.env.PLAYTEST_CPU_PROFILE === '1'))
      throw new Error('PLAYTEST_NO_FRAME_TIMING conflicts with frame/CPU profiling');
    await page.addInitScript(
      noFrameTiming
        ? 'window.__name = f => f; window.__playtestFrames = [];'
        : `window.__name = f => f; (${installFrameProbe.toString()})(${frameInterval.toString()}${process.env.PLAYTEST_FRAME_MIN_MS ? `, ${Number(process.env.PLAYTEST_FRAME_MIN_MS)}` : ''});`,
    );
    if (process.env.QA_BROWSER_ROUTE_AUDIT === '1')
      await page.addInitScript(() => {
        const scope = window as unknown as { __qaBrowserRoutes: { level: string; events: unknown[]; samples: unknown[] }[] };
        scope.__qaBrowserRoutes = [];
        let bound: Game['world']['systems']['missions'];
        const bind = () => {
          requestAnimationFrame(bind);
          const w = (window.__SCENE__ as unknown as { game?: Game })?.game?.world,
            m = w?.systems.missions;
          if (!w || !m || m === bound) return;
          bound = m;
          const row = { level: m.def.id, events: [] as unknown[], samples: [] as unknown[] };
          scope.__qaBrowserRoutes.push(row);
          const actor = (id?: number) => {
            const e = id === undefined ? null : w.entities.get(id);
            return e
              ? {
                  id: e.id,
                  kind: e.kind,
                  archetype: e.archetype,
                  hp: e.health.current,
                  max: e.health.max,
                  at: { ...e.transform },
                  hidden: !!e.hidden,
                }
              : null;
          };
          for (const name of [
            'combat.attack',
            'combat.hit',
            'combat.kill',
            'combat.empty',
            'player.died',
            'telegraph',
            'civilian.grabbed',
            'infected.attack',
            'checkpoint.restored',
          ] as const)
            w.events.on(name, event => {
              if (w?.systems.missions !== m) return;
              const e = event as unknown as { sourceId?: number; targetId?: number; target?: { id?: number } };
              row.events.push({ ...event, source: actor(e.sourceId), victim: actor(e.targetId ?? e.target?.id), courier: actor(1) });
            });
          w.events.on('sim.tick', () => {
            if (w?.systems.missions !== m || w.tick % 60) return;
            const roster = l7EncountersOf(w)?.state.roster;
            row.samples.push({
              tick: w.tick,
              phase: m.state.phase,
              checkpoint: m.state.checkpoint,
              active: Object.keys(m.state.steps).filter(id => m.state.steps[id].status === 'active'),
              player: actor(1),
              stats: { ...m.state.stats },
              roster: roster?.map(r => ({ status: r.status, actor: actor(r.id) })),
              boarded: l7DepartureOf(w)?.boarded,
              gun: w.systems.mountedGun && { mounted: w.systems.mountedGun.mounted, heat: w.systems.mountedGun.heat },
              charge: m.state.counters['charge-ticks'],
            });
          });
        };
        requestAnimationFrame(bind);
      });
    if (process.env.PLAYTEST_L6_RAIL_CAPTURES === '1')
      await page.addInitScript(() => {
        const scope = window as unknown as { __qaL6Audit: unknown[]; __qaL6Frames: unknown[]; __qaL6Photo: { stage: string } | null };
        scope.__qaL6Audit = [];
        scope.__qaL6Photo = null;
        scope.__qaL6Frames = [];
        const seen = new Set<string>();
        let nightAt = 0,
          spawnCount = 0,
          deaths = 0,
          frameTick = -1;
        const observe = () => {
          const g = (window.__SCENE__ as unknown as { game?: Game })?.game,
            w = g?.world,
            m = w?.systems.missions?.state,
            s = m?.l6;
          if (w?.scenario === 'L6' && s && !scope.__qaL6Photo) {
            if (m && m.stats.deaths !== deaths) {
              deaths = m.stats.deaths;
              nightAt = 0;
              for (const key of ['safe', 'last-crossed', 'street-clear', 'night', 'night-middle']) seen.delete(key);
            }
            const figures = new Map(window.__SS__!.crowdFigures().map(f => [f.id, f.drawn]));
            const people = s.survivors.map(r => {
              const e = w.entities.get(r.id)!;
              return { id: r.id, status: r.status, hidden: !!e.hidden, drawn: !!figures.get(r.id), hp: e.health.current, ...e.transform };
            });
            const out = people.filter(r => r.status === 'out'),
              live = people.filter(r => !['out', 'dead', 'turned'].includes(r.status));
            const player = w.entities.get(1)!.transform,
              spawns = s.spawnLog.filter(q => q.wave === 3);
            if (spawns.length !== spawnCount) {
              scope.__qaL6Audit.push({ kind: 'cohort', tick: w.tick, player: { ...player }, people, spawns: spawns.slice(spawnCount) });
              spawnCount = spawns.length;
            }
            if (
              out.length &&
              (w.tick !== frameTick || m?.phase === 'cinematic' || m?.phase === 'result') &&
              scope.__qaL6Frames.length < 20000
            ) {
              scope.__qaL6Frames.push({
                tick: w.tick,
                phase: m?.phase,
                cinematicElapsed: m?.cinematic?.elapsed,
                caption: m?.subtitle?.text,
                player: { ...player },
                out,
                gateAt: s.gateAt,
              });
              frameTick = w.tick;
            }
            if (m?.phase === 'cinematic') nightAt ||= w.tick;
            const cohort = spawns.find(
              row =>
                !seen.has(`cohort-visible-${row.tick}`) &&
                figures.get(row.id) &&
                (w.entities.get(row.id)?.health.current ?? 0) > 0 &&
                Math.hypot(
                  (w.entities.get(row.id)?.transform.x ?? Infinity) - player.x,
                  (w.entities.get(row.id)?.transform.z ?? Infinity) - player.z,
                ) < 18,
            );
            const stage =
              out.length && !seen.has('safe')
                ? 'safe'
                : out.length && !live.length && !seen.has('last-crossed')
                  ? 'last-crossed'
                  : out.length && !live.length && out.every(r => r.x >= 266) && !seen.has('street-clear')
                    ? 'street-clear'
                    : m?.phase === 'cinematic' && !seen.has('night')
                      ? 'night'
                      : m?.phase === 'cinematic' &&
                          ((m.cinematic?.elapsed ?? 0) >= 180 || (nightAt && w.tick - nightAt >= 180)) &&
                          !seen.has('night-middle')
                        ? 'night-middle'
                        : cohort
                          ? `cohort-visible-${cohort.tick}`
                          : player.x >= 108 && player.x <= 112 && !seen.has('rail-110')
                            ? 'rail-110'
                            : null;
            if (stage && w.entities.get(1)!.health.current > 0) {
              seen.add(stage);
              scope.__qaL6Audit.push({
                kind: stage,
                tick: w.tick,
                phase: m?.phase,
                cinematicElapsed: m?.cinematic?.elapsed,
                caption: m?.subtitle?.text,
                player: { ...player },
                people,
                threats: spawns.map(row => {
                  const e = w.entities.get(row.id);
                  return {
                    ...row,
                    at: e && { ...e.transform },
                    hp: e?.health.current,
                    drawn: !!figures.get(row.id),
                    state: e?.infected?.state,
                  };
                }),
                gateAt: s.gateAt,
              });
              scope.__qaL6Photo = { stage: `${stage}-attempt-${deaths}` };
              window.__SS__!.pause();
            }
          }
          requestAnimationFrame(observe);
        };
        requestAnimationFrame(observe);
      });
    if (process.env.PLAYTEST_ACCEPTANCE_LEDGER === '1')
      await page.addInitScript(
        `window.__name = f => f; (${installAcceptanceLedger.toString()})(${observeAttackStarts.toString()}, ${process.env.PLAYTEST_L4_CORPSE_CAPTURES === '1'});`,
      );
    const observerOptions = {
      threat: process.env.PLAYTEST_THREAT_AUDIT === '1',
      l6Hold: process.env.PLAYTEST_L6_HOLD_AUDIT === '1',
      scream: !!o.screamCaptures,
      l6HoldPhases: holdPhases,
    };
    if (observerOptions.threat || observerOptions.l6Hold || observerOptions.scream)
      await page.addInitScript(
        `(${installThreatObserver.toString()})(${!noFrameTiming}, ${JSON.stringify(browserThreatWindows)}, ${JSON.stringify(observerOptions)});`,
      );
    if (process.env.PLAYTEST_SOFTLOCK_AUDIT === '1')
      await page.addInitScript(`window.__name = f => f; (${installSoftlockAudit.toString()})();`);
    if (visibleOnly) await page.addInitScript(`(${installFinalAudit.toString()})();`);
    if (process.env.PLAYTEST_HANDOVER_AUDIT === '1')
      await page.addInitScript(`window.__playtestHandoverAudit = []; (() => {
    let sawL7=false,start=null,done=false;
    const visible=e=>!!e&&!e.hidden&&e.offsetParent!==null,q=id=>document.querySelector('[data-testid="'+id+'"]');
    const frame=now=>{const g=window.__SCENE__?.game;
      if(g?.world.scenario==='L7'&&g.world.missions?.state.phase==='playing') sawL7=true;
      if(sawL7&&!done&&g?.world.scenario==='L8'&&!g.loading&&!g.clock.paused&&g.world.missions?.state.phase==='playing'){
        start??=now;const text=q('objective-text')?.textContent??'',pin=visible(q('minimap-objective')),marker=visible(q('mission-marker'));
        const breached=!!g.world.missions.state.states.breached;
        const sample={elapsedMs:now-start,tick:g.world.tick,text,pin,marker,breached};
        const previous=window.__playtestHandoverAudit.at(-1);
        if(!previous||now-start-previous.elapsedMs>=500||breached){window.__playtestHandoverAudit.push(sample);if(breached)done=true;}
      } requestAnimationFrame(frame);};requestAnimationFrame(frame);
  })();`);
    const issues: Issue[] = [],
      runs: LevelRun[] = [],
      consoleSeen = new Set<string>();
    let eyes: Eyes | null = null;
    const metroShots = new Set<string>();
    const capture = async (name: string): Promise<string> => {
      const file = `captures/${o.tag}-${name.replace(/[^a-z0-9-]+/gi, '-')}.jpg`;
      let resume = false;
      try {
        if (process.env.PLAYTEST_THREAT_AUDIT === '1')
          resume = await page.evaluate(() => {
            // Exclude only the RAF interval spanning an intentional screenshot pause.
            const audit = (window as unknown as { __threatPlaytestAudit?: { captureEpoch: number } }).__threatPlaytestAudit;
            if (audit) audit.captureEpoch++;
            const g = (window.__SCENE__ as unknown as { game?: Game })?.game;
            if (!g || g.clock.paused || g.world.systems.missions?.state.phase !== 'playing') return false;
            window.__SS__!.pause();
            return true;
          });
        if (heapProbe && resume) {
          const cdp = await page.context().newCDPSession(page);
          try {
            await cdp.send('HeapProfiler.collectGarbage');
            const heap = await cdp.send('Runtime.getHeapUsage');
            const at = await page.evaluate(() => {
              const g = (window.__SCENE__ as unknown as { game: Game }).game;
              return { level: g.world.scenario, tick: g.world.tick };
            });
            log({ collectedHeap: { ...at, usedMB: heap.usedSize / 1_000_000, backingStorageMB: heap.backingStorageSize / 1_000_000 } });
          } finally {
            await cdp.detach();
          }
        }
        await page.screenshot({ path: join(o.out, file), type: 'jpeg', quality: 72 });
        // PLAYTEST_MESH_AUDIT=1 (l4-hold-fair D3, floor weapon litter): every drawn instanced batch with instances lying low (< 0.5 m above
        // the courier's feet) within 10 m of her, by batch name and parent, beside the capture.
        if (process.env.PLAYTEST_MESH_AUDIT === '1')
          writeFileSync(
            join(o.out, file.replace(/\.jpg$/, '.mesh.json')),
            JSON.stringify(
              await page.evaluate(() => {
                const g = (window.__SCENE__ as unknown as { game: Game }).game as unknown as {
                  world: Game['world'];
                  view: { scene: import('three/webgpu').Scene };
                };
                const p = g.world.entities.get(1)!.transform,
                  out: { mesh: string; parent: string; count: number; capacity: number; low: number; near: number }[] = [];
                g.view.scene.traverse(o => {
                  const m = o as unknown as {
                    count?: number;
                    instanceMatrix?: { array: Float32Array; count: number };
                    name: string;
                    parent: { name: string } | null;
                    visible: boolean;
                  };
                  if (!m.instanceMatrix || !m.count || !m.visible) return;
                  let low = 0,
                    near = 0;
                  const a = m.instanceMatrix.array;
                  for (let i = 0; i < m.count; i++) {
                    const x = a[i * 16 + 12],
                      y = a[i * 16 + 13],
                      z = a[i * 16 + 14];
                    if (Math.hypot(x - p.x, z - p.z) < 10) {
                      near++;
                      if (y - p.y < -0.2) low++;
                    }
                  }
                  if (near)
                    out.push({ mesh: m.name, parent: m.parent?.name ?? '', count: m.count, capacity: m.instanceMatrix.count, low, near });
                });
                const props = [...g.world.entities.iterate()].filter(
                  e => e.droppedProp && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 10,
                ).length;
                const holders = [...g.world.entities.iterate()].filter(
                  e => e.appearance?.handProp && e.health.current > 0 && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 10,
                ).length;
                return { tick: g.world.tick, courier: { ...p }, droppedPropsNear: props, liveHoldersNear: holders, batches: out };
              }),
              null,
              1,
            ),
          );
        if (
          process.env.PLAYTEST_MESH_BISECT === '1' &&
          /-t\d+$|checkpoint/.test(name) &&
          Number(name.split('-t').at(-1)) >= Number(process.env.PLAYTEST_MESH_BISECT_MIN_TICK ?? 0)
        )
          await (await import('./mesh-bisect')).meshBisect(page, o.out, file.replace(/\.jpg$/, ''));
        // Reveal diagnostics beside each capture (courier, camera, see-through cut placements, foreground state).
        if (process.env.PLAYTEST_REVEAL_AUDIT === '1')
          writeFileSync(
            join(o.out, file.replace(/\.jpg$/, '.json')),
            JSON.stringify(
              await page.evaluate(() => {
                const g = (window.__SCENE__ as unknown as { game: Game }).game as unknown as {
                  world: Game['world'];
                  clock: { paused: boolean };
                  view: {
                    districts?: { seeThroughAudit(): unknown };
                    view: { getState(): unknown };
                    marker?: import('three/webgpu').Group;
                    courierForeground?: boolean;
                  };
                };
                const p = g.world.entities.get(1)!.transform,
                  a = window.__SS__!;
                const render = a.getState().render as { backend: string; quality: string; healthBars?: unknown };
                const figures = new Map(a.crowdFigures().map(f => [f.id, f]));
                const bodies = [...g.world.entities.iterate()]
                  .filter(e => e.health.current <= 0 && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) <= 12)
                  .slice(0, 30)
                  .map(e => ({
                    id: e.id,
                    archetype: e.archetype,
                    at: { ...e.transform },
                    corpse: !!e.corpse,
                    state: e.infected?.state,
                    lod: figures.get(e.id)?.lod,
                    clip: figures.get(e.id)?.clip,
                    drawn: figures.get(e.id)?.drawn,
                  }));
                const followers = (l7EncountersOf(g.world)?.state.roster ?? [])
                  .filter(r => r.status === 'following')
                  .map(r => {
                    const e = g.world.entities.get(r.id)!,
                      figure = figures.get(r.id);
                    return {
                      id: e.id,
                      hp: e.health.current,
                      at: { ...e.transform },
                      state: e.civilian?.state,
                      knockedUntil: e.civilian?.knockedUntil,
                      clip: figure?.clip,
                      lod: figure?.lod,
                      drawn: figure?.drawn,
                      joints: figure?.joints,
                    };
                  });
                const cue = document.querySelector<HTMLElement>('[data-testid=survivor-world-cue]'),
                  box = cue?.getBoundingClientRect();
                const alarmCue = cue
                  ? {
                      text: cue.innerText,
                      hidden: cue.hidden,
                      alarm: cue.dataset.alarm,
                      opacity: getComputedStyle(cue).opacity,
                      box: box && { x: box.x, y: box.y, width: box.width, height: box.height },
                    }
                  : null;
                const marker = g.view.marker,
                  mission = g.world.systems.missions;
                const hud = (id: string) => {
                  const e = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
                  return e
                    ? {
                        text: e.textContent,
                        visible: !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden',
                        style: e.getAttribute('style'),
                      }
                    : null;
                };
                const objective = {
                  markerId: mission?.state.marker,
                  authoredAnchors: mission?.def.anchors,
                  activeSteps: mission?.def.steps
                    .filter(s => mission.state.steps[s.id].status === 'active')
                    .map(s => ({ id: s.id, anchor: s.anchor, started: mission.state.steps[s.id].started })),
                  marker: marker && {
                    visible: marker.visible,
                    position: marker.getWorldPosition(marker.position.clone()).toArray(),
                    children: marker.children.map(c => ({
                      visible: c.visible,
                      position: c.getWorldPosition(c.position.clone()).toArray(),
                    })),
                  },
                  tracker: hud('mission-tracker'),
                  pin: hud('mission-marker'),
                  minimap: hud('minimap-objective'),
                  route: hud('minimap-route'),
                };
                const companions = [...g.world.entities.iterate()]
                  .filter(e => !!e.companion)
                  .map(e => ({
                    id: e.id,
                    archetype: e.archetype,
                    health: { ...e.health },
                    hidden: !!e.hidden,
                    passengerOf: e.passengerOf,
                    state: e.companion?.state,
                    transform: { ...e.transform },
                  }));
                const vehicles = [...(g.world.systems.vehicles?.cars.values() ?? [])]
                  .filter(
                    c =>
                      c.entity.id === g.world.systems.vehicles?.active ||
                      c.entity.vehicle?.driver != null ||
                      (c.entity.vehicle?.attached.length ?? 0) > 0 ||
                      (c.entity.vehicle?.passengers?.length ?? 0) > 0,
                  )
                  .map(c => ({
                    id: c.entity.id,
                    archetype: c.entity.archetype,
                    transform: { ...c.entity.transform },
                    vehicle: c.entity.vehicle,
                  }));
                return {
                  tick: g.world.tick,
                  objective,
                  companions,
                  vehicles,
                  alarmCue,
                  paused: g.clock.paused,
                  backend: render.backend,
                  quality: render.quality,
                  healthBars: render.healthBars,
                  bodies,
                  followers,
                  player: { x: p.x, y: p.y, z: p.z },
                  camera: g.view.view.getState(),
                  audit: g.view.districts?.seeThroughAudit(),
                  courierForeground: g.view.courierForeground,
                };
              }),
              null,
              1,
            ),
          );
      } catch {
        /* page busy */
      } finally {
        if (resume) await page.evaluate(() => window.__SS__!.resume()).catch(() => undefined);
      }
      return file;
    };
    const photoPresentation = () =>
      page.evaluate(() => {
        const a = window.__SS__!,
          render = a.getState().render as { camera: { zoom: number; targetZoom: number }; quality: string; healthBars?: unknown };
        const world = (window as unknown as { __SCENE__: { game: Game } }).__SCENE__.game.world;
        const followedActors = [...world.entities.iterate()]
          .filter(
            e =>
              e.id !== 1 &&
              !e.companion &&
              !e.hidden &&
              !e.infection &&
              !e.infected &&
              !e.corpse &&
              e.health.current > 0 &&
              (e.civilian?.survivor?.mode === 'follow' || e.civilian?.ally?.follow?.targetId === 1 || e.escort?.state === 'follow'),
          )
          .map(e => ({ id: e.id, hp: e.health.current, maxHp: e.health.max }));
        const courier = world.entities.get(1)?.survivor;
        return {
          captureTick: world.tick,
          actualZoom: render.camera.zoom,
          targetZoom: render.camera.targetZoom,
          actualQuality: render.quality,
          survivor: courier && { variant: courier.variant, gearTier: courier.gearTier },
          healthBars: render.healthBars,
          followedActors,
        };
      });
    const issue = async (severity: Issue['severity'], kind: string, text: string, shot = true, frame?: LongFrame): Promise<Issue> => {
      const e = eyes,
        item: Issue = {
          level: frame?.level ?? e?.level ?? '?',
          tick: frame?.tick ?? e?.tick ?? -1,
          x: +(frame?.x ?? e?.player?.x ?? 0).toFixed(1),
          z: +(frame?.z ?? e?.player?.z ?? 0).toFixed(1),
          severity,
          kind,
          text,
          captures: [],
          step: frame ? null : (e?.step ?? null),
          objective: frame ? '' : (e?.objective ?? ''),
        };
      if (shot) item.captures.push(await capture(`${item.level}-${item.tick}-${kind}`));
      issues.push(item);
      log({ issue: item });
      console.log(`[${severity}] ${item.level} t${item.tick} (${item.x},${item.z}) ${kind}: ${text}`);
      writeFileSync(join(o.out, `issues-${o.tag}.json`), JSON.stringify(issues, null, 2));
      return item;
    };
    page.on('console', m => {
      if (m.type() === 'error' && !consoleSeen.has(m.text())) {
        consoleSeen.add(m.text());
        void issue('P2', 'console-error', m.text().slice(0, 300), false);
      }
    });
    page.on('pageerror', e => {
      if (!consoleSeen.has(e.message)) {
        consoleSeen.add(e.message);
        void issue('P1', 'page-error', e.message.slice(0, 300), false);
      }
    });

    const threatCaptured = new Set<string>();
    const acceptanceCaptured = new Set<string>();
    const corpseCaptured = new Set<string>();
    const acceptanceStarts = new Map<string, number>();
    const handoversCaptured = new Set<string>();
    let acceptanceTick = -Infinity;
    let l6FightCaptured = false,
      l6RetreatFightCaptured = false;
    const l6RailCaptures = new Set<string>();
    const l6ShieldPhotos = new Set<number>();
    const l7DeparturePhotos = new Set<number>();
    const l7BoardingPhotos = new Set<string>();
    const l3EvacPhotos = new Set<number>();
    const l3ArmoryPhotos = new Set<number>();
    const l7RoutePhotos = new Set<string>();
    let l6GatePhoto = false;
    let l5GuardStarted = false,
      l5GuardDone = false,
      l5MetroPhoto = false;
    let l6DeathExercise = process.env.PLAYTEST_L6_DIE_ONCE === '1';
    let l10DeathExercise = process.env.PLAYTEST_L10_DIE_ONCE === '1',
      l10Mortal = false;
    let l10ConsoleWalk = process.env.PLAYTEST_L10_CONSOLE_WALK === '1' ? 0 : -1;
    let l10PullAway = process.env.PLAYTEST_L10_PULL_AWAY === '1';
    const escortAlarms = new Set<string>();
    const see = async () => {
      if (process.env.PLAYTEST_APC_TILT === '1')
        await page.evaluate(disableTilt => {
          const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
          const scope = window as unknown as {
            __apcTiltWorld?: unknown;
            __apcTilt?: { samples: number; maxRoll: number; maxPitch: number; firstOver20: unknown; wheelTravel: number };
          };
          if (scope.__apcTiltWorld === w || w.scenario !== 'L9') return;
          scope.__apcTiltWorld = w;
          if (disableTilt) {
            const car = l9Of(w?.systems.missions) && w.systems.vehicles?.cars.get(l9Of(w?.systems.missions)!.state.carId);
            if (car) car.physics.stabilizeTilt = () => {};
          }
          const audit = (scope.__apcTilt ??= { samples: 0, maxRoll: 0, maxPitch: 0, firstOver20: null, wheelTravel: 0 });
          w.events.on('sim.tick', () => {
            const l9 = l9Of(w?.systems.missions),
              car = l9 && w.systems.vehicles?.cars.get(l9.state.carId);
            if (!car || l9!.state.phase !== 'driving') return;
            const q = car.physics.body.rotation();
            const roll = Math.atan2(2 * (q.w * q.x - q.y * q.z), 1 - 2 * (q.x * q.x + q.z * q.z));
            const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (q.w * q.z + q.x * q.y))));
            audit.samples++;
            audit.maxRoll = Math.max(audit.maxRoll, Math.abs(roll));
            audit.maxPitch = Math.max(audit.maxPitch, Math.abs(pitch));
            audit.wheelTravel = Math.max(
              audit.wheelTravel,
              ...car.physics.wheels.map(wheel => Math.abs(wheel.suspension - car.physics.def.suspension)),
            );
            if (!audit.firstOver20 && Math.max(Math.abs(roll), Math.abs(pitch)) >= Math.PI / 9)
              audit.firstOver20 = {
                tick: w.tick,
                roll,
                pitch,
                position: { ...car.entity.transform },
                velocity: car.physics.body.linvel(),
                contacts: car.physics.wheels.map(wheel => wheel.contact),
              };
          });
        }, process.env.PLAYTEST_APC_DISABLE_TILT === '1');
      eyes = await observeWithin(page.evaluate(look));
      if (eyes.level === 'L7' && eyes.player && process.env.PLAYTEST_L7_DEPARTURE_CAPTURES === '1') {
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
              const file = await capture(`L7-${stage}-${o.quality}-z${zoom}`);
              log({ l7RoutePhoto: { file, stage, tick: eyes.tick, position: { x: p.x, z: p.z }, quality: o.quality, zoom } });
            }
          } finally {
            await page.evaluate(z => {
              window.__SS__!.camera.zoom(z);
              window.__SS__!.resume();
            }, o.zoom);
          }
        }
      }
      if (eyes.level === 'L3' && process.env.PLAYTEST_L3_ARMORY_CAPTURES === '1') {
        const sec = Math.floor(eyes.tick / 60);
        if (sec >= 1 && sec <= 14 && !l3ArmoryPhotos.has(sec)) {
          l3ArmoryPhotos.add(sec);
          const officers = await page.evaluate(() => {
            const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
              p = w.entities.get(1)!.transform;
            return [...w.entities.iterate()]
              .filter(e => e.id !== 1)
              .map(e => ({
                id: e.id,
                k: Object.keys(e)
                  .filter(k => !['transform', 'health'].includes(k))
                  .join(','),
                a: e.appearance?.asset,
                role: e.civilian?.ally?.role,
                x: +e.transform.x.toFixed(1),
                z: +e.transform.z.toFixed(1),
                hidden: !!e.hidden,
                d: +Math.hypot(e.transform.x - p.x, e.transform.z - p.z).toFixed(1),
              }))
              .filter(o => o.d < 8);
          });
          const file = await capture(`L3-armory-${o.quality}-s${sec}`);
          log({ l3ArmoryPhoto: { file, sec, officers } });
        }
      }
      if (eyes.level === 'L3' && process.env.PLAYTEST_L3_EVAC_CAPTURES === '1') {
        const s = await page.evaluate(() => {
          const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
            l = w?.systems.missions?.state.l3;
          return l?.barrierClosedAt
            ? {
                tick: w.tick,
                since: (w.tick - l.barrierClosedAt) / 60,
                hidden: (l.evacIds ?? []).filter(id => w.entities.get(id)?.hidden).length,
                total: l.evacIds?.length ?? 0,
              }
            : null;
        });
        if (s)
          for (const seconds of [2, 8, 14])
            if (s.since >= seconds && !l3EvacPhotos.has(seconds)) {
              l3EvacPhotos.add(seconds);
              const file = await capture(`L3-evac-${o.quality}-plus${seconds}s`);
              log({ l3EvacPhoto: { file, requestedSeconds: seconds, ...s, ...(await photoPresentation()) } });
            }
      }
      if (eyes.level === 'L7' && process.env.PLAYTEST_L7_DEPARTURE_CAPTURES === '1') {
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
        if (shot?.phase === 'boarding' && !l7BoardingPhotos.has(o.quality)) {
          l7BoardingPhotos.add(o.quality);
          await page.evaluate(() => window.__SS__!.pause());
          try {
            const file = await capture(`L7-bus-boarding-${o.quality}`);
            log({
              l7BoardingPhoto: {
                file,
                tick: shot.tick,
                bus: shot.bus,
                boarded: shot.boarded,
                quality: o.quality,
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
                await page.evaluate(z => window.__SS__!.camera.zoom(z), o.zoom);
              }
            }
      }
      if (
        process.env.PLAYTEST_L6_SHIELD_CAPTURES === '1' &&
        eyes.level === 'L6' &&
        eyes.phase === 'playing' &&
        eyes.player &&
        eyes.player.x > 50 &&
        eyes.player.x < 115 &&
        l6ShieldPhotos.size < 2
      ) {
        const hit = await page.evaluate(() =>
          window
            .__SS__!.events()
            .filter(e => e.type === 'combat.hit' && e.sourceId === 1 && e.shieldBreak)
            .at(-1),
        );
        if (hit && eyes.tick - hit.tick < 60 && !l6ShieldPhotos.has(hit.tick)) {
          l6ShieldPhotos.add(hit.tick);
          await capture(`L6-shield-break-t${hit.tick}`);
        }
      }
      if (
        process.env.PLAYTEST_L6_SHIELD_CAPTURES === '1' &&
        eyes.level === 'L6' &&
        !l6GatePhoto &&
        eyes.player &&
        eyes.player.x > 85 &&
        eyes.player.x < 110
      ) {
        const prompt = await page.evaluate(() => {
          const panel = document.querySelector<HTMLElement>('[data-testid=interaction-prompt]');
          return panel && !panel.hidden && panel.innerText.includes('E or click') ? panel.innerText : null;
        });
        if (prompt) {
          l6GatePhoto = true;
          log({ l6GatePrompt: { tick: eyes.tick, text: prompt } });
          await capture(`L6-gate90-prompt-t${eyes.tick}`);
        }
      }
      if (process.env.PLAYTEST_COMPANION_TRACE === '1' && eyes.phase === 'playing' && !eyes.loading) {
        const alarm = await page.evaluate(() => {
          const g = (window.__SCENE__ as unknown as { game: Game }).game;
          const a = g.world.systems.missions?.state.l5?.alarm ?? g.world.systems.missions?.state.l6?.alarm;
          const cue = document.querySelector<HTMLElement>('[data-testid=survivor-world-cue]');
          return a && g.world.tick < a.until
            ? {
                ...a,
                tick: g.world.tick,
                painted:
                  !!cue &&
                  !cue.hidden &&
                  cue.dataset.alarm === 'true' &&
                  cue.innerText.includes(a.text) &&
                  Number(getComputedStyle(cue).opacity) >= 0.85,
              }
            : null;
        });
        if (alarm?.painted && !escortAlarms.has(alarm.key)) {
          escortAlarms.add(alarm.key);
          await capture(`escort-alarm-${alarm.kind}-${alarm.tick}`);
        }
      }
      if (
        process.env.PLAYTEST_L5_TRUCK_PHOTO === '1' &&
        !l5MetroPhoto &&
        eyes.level === 'L5' &&
        eyes.step === 'metro' &&
        eyes.phase === 'playing' &&
        !eyes.loading
      ) {
        l5MetroPhoto = true;
        await press([]);
        await releaseAim();
        try {
          // Photo framing only, at the physically reached final rescue; clock stays live.
          await page.evaluate(async () => {
            window.__SS__!.camera.zoom(0.5);
            await window.__SS__!.screenshotReady();
          });
          await capture('L5-metro-unpaused-z0.5');
        } finally {
          await page.evaluate(z => window.__SS__!.camera.zoom(z), o.zoom);
        }
        eyes = await observeWithin(page.evaluate(look));
      }
      if (process.env.PLAYTEST_L1_HANDOVERS === '1' && eyes.level === 'L1' && eyes.phase === 'playing' && !eyes.loading) {
        const beat = await page.evaluate(() => {
          const beat = window.__SS__!.missions.state()?.l1?.beat;
          return beat && ['pickup', 'handover'].includes(beat.id) ? { id: beat.id, actor: beat.actor } : null;
        });
        if (beat && !handoversCaptured.has(beat.id)) {
          handoversCaptured.add(beat.id);
          await press([]);
          await releaseAim();
          let previous = '',
            lastPhoto = -Infinity,
            completed = 0;
          for (let sample = 0; sample < 50; sample++) {
            const state = await page.evaluate(({ id, actor }) => {
              const game = (window.__SCENE__ as unknown as { game: Game }).game,
                world = game.world;
              const l1 = world.systems.missions!.state.l1!,
                entity = world.entities.get(actor);
              return {
                tick: world.tick,
                beat: id,
                actor,
                carrying: l1.carrying,
                delivered: l1.delivered,
                activeBeat: l1.beat?.id ?? null,
                done: id === 'pickup' ? !l1.clerkId : l1.delivered,
                entity: entity ? { hidden: entity.hidden, at: { ...entity.transform }, story: entity.civilian?.story ?? null } : null,
                drawn: window.__SS__!.crowdFigures().find(figure => figure.id === actor)?.drawn ?? false,
                doors: [...world.doors.opened.keys()],
              };
            }, beat);
            log({ handoverSample: state });
            const key = JSON.stringify([
              state.entity?.hidden,
              state.entity?.story?.clip,
              state.entity?.story?.prop,
              state.carrying,
              state.done,
              state.doors,
            ]);
            if (key !== previous || state.tick - lastPhoto >= 60) {
              const file = await capture(`L1-${beat.id}-burst-t${state.tick}`);
              log({ handoverPhoto: { file, ...state, ...(await photoPresentation()) } });
              previous = key;
              lastPhoto = state.tick;
            }
            completed = state.done ? completed + 1 : 0;
            if (completed >= 3) break;
            await hold(300);
          }
          eyes = await observeWithin(page.evaluate(look));
        }
      }
      if (
        process.env.PLAYTEST_L4_CORPSE_CAPTURES === '1' &&
        eyes.level === 'L4' &&
        eyes.phase === 'playing' &&
        !eyes.loading &&
        !eyes.menu
      ) {
        const sample = await page.evaluate(() => {
          const g = (window.__SCENE__ as unknown as { game: Game }).game,
            state = g.world.systems.missions!.state.l4!;
          const records = (
            window as unknown as {
              __acceptanceInputLedger: {
                level: string;
                l4CorpseVertices?: { worst: { x: number; y: number; z: number; topM: number } | null }[];
              }[];
            }
          ).__acceptanceInputLedger;
          return {
            tick: g.world.tick,
            phase: state.phase,
            warSeconds: state.warAt ? (g.world.tick - state.warAt) / 60 : 0,
            latest: [...records]
              .reverse()
              .find(r => r.level === 'L4')
              ?.l4CorpseVertices?.at(-1),
          };
        });
        const key = sample.phase === 'cellar' ? 'cellar' : sample.warSeconds >= 120 ? 'war120' : null;
        if (key && !corpseCaptured.has(key)) {
          corpseCaptured.add(key);
          await press([]);
          await releaseAim();
          await page.evaluate(() => window.__SS__!.pause());
          try {
            for (const zoom of [0.5, 1.5]) {
              await page.evaluate(async zoom => {
                const a = window.__SS__!,
                  g = (window.__SCENE__ as unknown as { game: Game }).game;
                a.camera.follow();
                a.camera.zoom(zoom);
                g.view.view.update(g.world.entities.get(1)!.transform, 1);
                await a.screenshotReady();
              }, zoom);
              const file = await capture(`L4-corpse-${key}-z${zoom}-route`);
              log({ l4CorpsePhoto: { file, ...sample, ...(await photoPresentation()) } });
              if (sample.latest?.worst) {
                await page.evaluate(
                  async ({ p, zoom }) => {
                    window.__SS__!.camera.cinematic(
                      { position: [p.x + 15 * zoom, p.y + 19 * zoom, p.z + 15 * zoom], target: [p.x, p.y, p.z] },
                      true,
                    );
                    await window.__SS__!.screenshotReady();
                  },
                  { p: sample.latest.worst, zoom },
                );
                const file = await capture(`L4-corpse-${key}-z${zoom}-heap`);
                log({ l4CorpsePhoto: { file, detailOnly: true, ...sample, ...(await photoPresentation()) } });
              }
            }
          } finally {
            await page.evaluate(async zoom => {
              const a = window.__SS__!,
                g = (window.__SCENE__ as unknown as { game: Game }).game;
              a.camera.follow();
              a.camera.zoom(zoom);
              g.view.view.update(g.world.entities.get(1)!.transform, 1);
              await a.screenshotReady();
              a.resume();
            }, o.zoom);
          }
        }
      }
      if (
        process.env.PLAYTEST_ACCEPTANCE_CAPTURES === '1' &&
        eyes.level &&
        eyes.phase === 'playing' &&
        !eyes.loading &&
        !eyes.menu &&
        eyes.player
      ) {
        const key = `${eyes.level}-${eyes.step}`;
        if (!acceptanceStarts.has(eyes.level)) {
          acceptanceStarts.set(eyes.level, eyes.tick);
          // Record the opening HUD without waiting for a tier swap. Production
          // terrain swaps need four seconds of running play; pausing at the first
          // tick and awaiting their readiness deadlocks the high-quality photo.
          if (noFrameTiming) await capture(`${key}-opening-t${eyes.tick}`);
        }
        // Let production streaming admission open before pausing for the matrix.
        // Timing runs retain their longer cold interval.
        if (
          eyes.tick - acceptanceStarts.get(eyes.level)! >= (noFrameTiming ? 300 : 600) &&
          (!acceptanceCaptured.has(key) || eyes.tick - acceptanceTick >= 60 * 60)
        ) {
          acceptanceCaptured.add(key);
          acceptanceTick = eyes.tick;
          await press([]);
          await releaseAim();
          await page.evaluate(() => window.__SS__!.pause());
          try {
            const tiers = process.env.PLAYTEST_ACCEPTANCE_CAPTURE_TIERS === 'single' ? [o.quality] : (['low', 'high'] as const);
            for (const quality of tiers) {
              await page.evaluate(q => window.__SS__!.settings.set({ quality: q }), quality);
              for (const zoom of o.captureZooms ?? (noFrameTiming ? [1.5, 1, 0.5] : [1.5, 0.5])) {
                await page.evaluate(async z => {
                  window.__SS__!.camera.zoom(z);
                  await window.__SS__!.screenshotReady();
                }, zoom);
                const file = await capture(`${key}-t${eyes.tick}-${quality}-z${zoom}`);
                const presentation = await photoPresentation();
                log({
                  acceptancePhoto: {
                    file,
                    level: eyes.level,
                    step: eyes.step,
                    tick: eyes.tick,
                    quality,
                    zoom,
                    ...presentation,
                    objective: eyes.objective,
                    player: { x: eyes.player.x, z: eyes.player.z, hp: eyes.player.hp },
                    enemies: eyes.enemies.filter(e => e.drawn && e.hp > 0).length,
                    allies: eyes.allies.filter(e => e.drawn && e.hp > 0).length,
                  },
                });
              }
            }
          } finally {
            await page.evaluate(
              async ({ quality, zoom }) => {
                window.__SS__!.settings.set({ quality });
                window.__SS__!.camera.zoom(zoom);
                await window.__SS__!.screenshotReady();
                window.__SS__!.resume();
              },
              { quality: o.quality, zoom: o.zoom },
            );
          }
          eyes = await observeWithin(page.evaluate(look));
        }
      }
      if (
        process.env.PLAYTEST_THREAT_AUDIT === '1' &&
        !eyes.loading &&
        eyes.phase === 'playing' &&
        eyes.player &&
        eyes.level &&
        ['L3', 'L4'].includes(eyes.level) &&
        !threatCaptured.has(`${eyes.level}-${eyes.step}`) &&
        ((eyes.level === 'L3' &&
          eyes.step === 'armory' &&
          ((eyes.distance !== null && eyes.distance <= 2) || /Hold still or press E/.test(eyes.objective))) ||
          ((eyes.level === 'L3' ? ['defend', 'checkpoint'] : ['hold']).includes(eyes.step ?? '') &&
            eyes.enemies.filter(e => e.drawn && e.hp > 0 && e.d < 6).length >= (eyes.level === 'L3' ? 1 : 3)))
      ) {
        threatCaptured.add(`${eyes.level}-${eyes.step}`);
        await press([]);
        await releaseAim();
        await page.evaluate(() => {
          (window as unknown as { __threatAudit: { capturePaused: boolean } }).__threatAudit.capturePaused = true;
          window.__SS__!.pause();
        });
        try {
          for (const zoom of o.captureZooms ?? [0.5, 1.5]) {
            await page.evaluate(async z => {
              window.__SS__!.camera.zoom(z);
              await window.__SS__!.screenshotReady();
            }, zoom);
            await capture(`${eyes.level}-${eyes.step}-${o.quality}-z${zoom}`);
          }
        } finally {
          await page.evaluate(async z => {
            window.__SS__!.camera.zoom(z);
            await window.__SS__!.screenshotReady();
            window.__SS__!.resume();
            (window as unknown as { __threatAudit: { capturePaused: boolean } }).__threatAudit.capturePaused = false;
          }, o.zoom);
        }
        eyes = await observeWithin(page.evaluate(look));
      }
      const openingCapture =
        !l6FightCaptured && eyes.step === 'stop' && eyes.enemies.filter(e => e.drawn && e.d < 15 && e.hp > 0).length >= 3;
      const retreatCapture = !l6RetreatFightCaptured && eyes.step === 'retreat' && eyes.enemies.some(e => e.drawn && e.d < 3 && e.hp > 0);
      if (process.env.PLAYTEST_L6_HOLD_CAPTURES === '1' && eyes.level === 'L6' && (openingCapture || retreatCapture)) {
        if (openingCapture) l6FightCaptured = true;
        else l6RetreatFightCaptured = true;
        await page.evaluate(() => {
          const audit = (window as unknown as { __l6HoldAudit?: Record<string, unknown> }).__l6HoldAudit;
          if (audit) {
            audit.capturePaused = true;
            audit.captureStartedAt = performance.now();
          }
          window.__SS__!.pause();
        });
        try {
          for (const zoom of o.captureZooms ?? [0.5, 1.5]) {
            await page.evaluate(async z => {
              window.__SS__!.camera.zoom(z);
              await window.__SS__!.screenshotReady();
            }, zoom);
            await capture(`L6-${openingCapture ? 'hold' : 'retreat'}-${o.quality}-z${zoom}`);
          }
        } finally {
          await page.evaluate(z => {
            window.__SS__!.camera.zoom(z);
            window.__SS__!.resume();
            const audit = (window as unknown as { __l6HoldAudit?: Record<string, unknown> }).__l6HoldAudit;
            if (audit) {
              audit.captureFinishedAt = performance.now();
              audit.capturePaused = false;
            }
          }, o.zoom);
        }
      }
      if (process.env.PLAYTEST_L6_RAIL_CAPTURES === '1' && eyes.level === 'L6' && !eyes.loading) {
        const escape = await page.evaluate(() => {
          const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
            m = w?.systems.missions!.state,
            s = m.l6!;
          return {
            pending: (window as unknown as { __qaL6Photo?: { stage: string } }).__qaL6Photo,
            tick: w.tick,
            phase: m.phase,
            caption: m.subtitle?.text,
            out: s.survivors
              .filter(r => r.status === 'out')
              .map(r => {
                const e = w.entities.get(r.id)!;
                return { id: r.id, hidden: !!e.hidden, ...e.transform };
              }),
          };
        });
        const stage =
          escape.pending?.stage ??
          (escape.phase === 'cinematic'
            ? 'night'
            : escape.out.length && escape.caption === 'The survivors are safe.'
              ? 'safe'
              : eyes.step === 'retreat' && (eyes.player?.x ?? 0) > 95 && eyes.enemies.some(e => e.drawn && e.hp > 0)
                ? 'rail'
                : null);
        if (stage && !l6RailCaptures.has(stage)) {
          if (escape.phase === 'cinematic') {
            await press([]);
            await releaseAim();
          }
          l6RailCaptures.add(stage);
          await page.evaluate(() => window.__SS__!.pause());
          try {
            for (const zoom of [1, 1.5]) {
              await page.evaluate(async z => {
                window.__SS__!.camera.zoom(z);
                await window.__SS__!.screenshotReady();
              }, zoom);
              const file = await capture(`L6-${stage}-${o.quality}-z${zoom}`);
              log({ l6RailCapture: { stage, file, quality: o.quality, zoom, ...escape } });
            }
          } finally {
            await page.evaluate(z => {
              (window as unknown as { __qaL6Photo: unknown }).__qaL6Photo = null;
              window.__SS__!.camera.zoom(z);
              window.__SS__!.resume();
            }, o.zoom);
          }
        }
      }
      if (
        process.env.PLAYTEST_THREAT_CAPTURES === '1' &&
        eyes.level &&
        eyes.phase === 'playing' &&
        !eyes.menu &&
        !eyes.loading &&
        !threatCaptured.has(eyes.level) &&
        eyes.enemies.some(e => e.drawn && e.hp > 0 && e.d < 6)
      ) {
        threatCaptured.add(eyes.level);
        const wasPaused = await page.evaluate(() => {
          const g = (window.__SCENE__ as unknown as { game: Game }).game;
          const paused = g.clock.paused;
          window.__SS__!.pause();
          return paused;
        });
        try {
          const tiers = process.env.PLAYTEST_THREAT_CAPTURE_TIERS === 'both' ? (['low', 'high'] as const) : [o.quality];
          for (const quality of tiers) {
            // Photo settings only: the fixed clock stays paused, so quality's
            // future population cap cannot admit or remove actors between shots.
            await page.evaluate(q => window.__SS__!.settings.set({ quality: q }), quality);
            for (const zoom of [1.5, 0.5]) {
              await page.evaluate(async z => {
                window.__SS__!.camera.zoom(z);
                await window.__SS__!.screenshotReady();
              }, zoom);
              await capture(`${eyes.level}-first-threat-${quality}-z${zoom}`);
            }
          }
        } finally {
          await page.evaluate(
            ({ zoom, quality, resume }) => {
              window.__SS__!.settings.set({ quality });
              window.__SS__!.camera.zoom(zoom);
              if (resume) window.__SS__!.resume();
            },
            { zoom: o.zoom, quality: o.quality, resume: !wasPaused },
          );
        }
      }
      return eyes;
    };
    const assist = (what: string, data: object = {}) => {
      log({ assist: what, level: eyes?.level, tick: eyes?.tick, ...data });
    };
    const keysDown = new Set<string>();
    const press = async (keys: string[]) => {
      for (const k of [...keysDown])
        if (!keys.includes(k)) {
          await page.keyboard.up(k);
          keysDown.delete(k);
        }
      for (const k of keys)
        if (!keysDown.has(k)) {
          await page.keyboard.down(k);
          keysDown.add(k);
        }
    };
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    const safe = (x: number, y: number, e: Eyes) => ({ x: clamp(x, 260, e.view.w - 260), y: clamp(y, 120, e.view.h - 170) });
    const walkTowardScreenPoint = async (x: number, y: number) => {
      await releaseAim();
      const movement = await page.evaluate(
        ({ x: sx, y: sy }) => {
          const g = (window as unknown as { __SCENE__?: { game: Game } }).__SCENE__?.game;
          const p = g?.world.entities.get(1)?.transform,
            ground = p && g?.input.cursor.project(sx, sy);
          if (!p || !ground) return null;
          const dx = ground.x - p.x,
            dz = ground.z - p.z,
            a = g!.view.view.azimuth;
          const right = Math.cos(a) * dx - Math.sin(a) * dz,
            down = Math.sin(a) * dx + Math.cos(a) * dz;
          const length = Math.hypot(right, down);
          if (length < 0.2) return null;
          const keys: string[] = [];
          if (Math.abs(right) / length > 0.34) keys.push(right > 0 ? 'KeyD' : 'KeyA');
          if (Math.abs(down) / length > 0.34) keys.push(down > 0 ? 'KeyS' : 'KeyW');
          return { keys, ms: Math.max(120, Math.min(1250, (length / 4.7) * 1000)) };
        },
        { x, y },
      );
      if (!movement) {
        await press([]);
        return;
      }
      await press(movement.keys);
      await hold(movement.ms);
      await press([]);
    };

    // --- boot and menu ---
    // The figure probe checks presence of `test`; production clock/UI/prewarming check `test=1`.
    // Enable rendered-pose observations while retaining the production play path.
    const params = `test=poses&testApi=1&scenelab=1&${webgpu ? '' : 'renderer=webgl&'}dpr=1&audio=${cueAudio ? 'enabled' : 'muted'}&quality=${o.quality}${o.entry === 'debug' ? '&debug=1' : ''}${process.env.PLAYTEST_L6_HOLD_AUDIT === '1' ? '&loadProfile=2' : ''}`;
    await page.goto(`${o.origin}/?${params}`);
    await page.waitForFunction(() => !!window.__SS__, null, { timeout: 120_000 });
    await page.evaluate(async poses => {
      await window.__SS__!.ready;
      window.__SS__!.debug.figureJoints(poses);
    }, process.env.PLAYTEST_POSE_PROBES !== '0');
    const backend = await page.evaluate(() => window.__SS__!.getState().render.backend);
    if (webgpu && backend !== 'webgpu') throw new Error(`WebGPU playtest requested but renderer selected ${backend}`);
    log({ renderer: backend });
    const cpu = process.env.PLAYTEST_CPU_PROFILE === '1' ? await context.newCDPSession(page) : null;
    const shaderGuard = process.env.PLAYTEST_SHADER_GUARD === '1';
    let cpuStartedAt = 0,
      cpuNavigationStartMs: number | undefined;
    if (cpu) {
      await cpu.send('Performance.enable');
      await cpu.send('Profiler.enable');
      await cpu.send('Profiler.start');
      const { metrics } = await cpu.send('Performance.getMetrics');
      const navigationStart = metrics.find(metric => metric.name === 'NavigationStart');
      if (navigationStart) cpuNavigationStartMs = navigationStart.value * 1000;
    }
    // Shader acceptance can record builds without the CPU profiler's timing overhead.
    if (cpu || shaderGuard) {
      cpuStartedAt = await page.evaluate(() => {
        const g = (window.__SCENE__ as unknown as { game: Game }).game,
          previous = g.input.tap;
        const clicks: unknown[] = [],
          builds: unknown[] = [],
          inputs: unknown[] = [];
        (window as unknown as { __playtestClicks: unknown[] }).__playtestClicks = clicks;
        (window as unknown as { __playtestBuilds: unknown[] }).__playtestBuilds = builds;
        (window as unknown as { __playtestInputs: unknown[] }).__playtestInputs = inputs;
        const onBuild = g.view.renderer.debug.onNodeBuilderCreated;
        g.view.renderer.debug.onNodeBuilderCreated = (builder, object) => {
          onBuild?.(builder, object);
          const draw = object as unknown as {
            object: import('three/webgpu').Mesh;
            material: import('three/webgpu').Material & { id: number };
          };
          const path: string[] = [];
          let asset: string | undefined;
          for (let node: import('three/webgpu').Object3D | null = draw.object; node; node = node.parent) {
            path.push(node.name || node.type);
            asset ??= node.userData.assetId;
          }
          const card = document.querySelector<HTMLElement>('[data-testid=level-transition]');
          const cache = object as unknown as {
            getGeometryCacheKey(): string;
            getMaterialCacheKey(): number;
            getDynamicCacheKey(): number;
            context: { id: number };
          };
          const corpseCache = draw.material.name.startsWith('corpse_')
            ? {
                materialId: draw.material.id,
                program: draw.material.customProgramCacheKey(),
                geometry: cache.getGeometryCacheKey(),
                material: cache.getMaterialCacheKey(),
                dynamic: cache.getDynamicCacheKey(),
                context: cache.context.id,
              }
            : undefined;
          builds.push({
            at: performance.now(),
            tick: g.world.tick,
            level: g.world.scenario,
            phase: g.world.systems.missions?.state.phase,
            loading: (g as unknown as { loading: boolean }).loading || !!(card && !card.hidden),
            asset,
            path,
            material: draw.material.name,
            corpseCache,
          });
        };
        g.input.tap = (frame, scheme) => {
          previous?.(frame, scheme);
          if (g.world.scenario === 'L10') inputs.push({ tick: g.world.tick, frame: structuredClone(frame) });
          if (frame.mouseAttack && frame.left.down && frame.aimPoint)
            clicks.push({
              tick: g.world.tick,
              position: { ...g.world.entities.get(1)!.transform },
              target: { ...frame.aimPoint },
              move: { ...frame.move },
            });
        };
        return performance.now();
      });
    }
    // The production menu reapplies persisted settings after boot, overriding the
    // URL's initial tier. Select through the visible UI so the requested quality
    // stays fixed throughout the campaign and is also saved for handovers.
    await page.getByTestId('title-settings').click({ timeout: 120_000 });
    await page.getByTestId('setting-quality').selectOption(o.quality);
    await page.getByTestId('settings-back').click();
    await page.getByTestId('start-game').click({ timeout: 120_000 });
    await hold(500);
    const first = o.levels[0];
    if (
      await page
        .getByTestId(`character-${o.heroine}`)
        .isVisible()
        .catch(() => false)
    )
      await page.getByTestId(`character-${o.heroine}`).click();
    // ?debug=1 lets locked levels start; they stay aria-disabled, so the click is forced.
    // QA checkpoint fixture (tests/fixtures/saves/qa): start mid-level instead of the menu click (fixture setup, real input after).
    const fixturePath = process.env.PLAYTEST_FIXTURE;
    if (fixturePath) {
      const { readFixture } = await import('../qa/fixture-io');
      const { loadFixtureInPage } = await import('../qa/load-fixture');
      const fixture = readFixture(fixturePath);
      if (fixture.level !== first) throw new Error(`PLAYTEST_FIXTURE is ${fixture.level}, session starts ${first}`);
      log({ fixture: fixture.label, state: await loadFixtureInPage(page, fixture) });
      // Deterministic mortal retry coverage for the PO's rail-hatch soft lock. The
      // APC is still driven only by real keyboard input; the controlled lethal
      // hit fires on the first actual rail stall and the same driver continues.
      if (process.env.PLAYTEST_L9_STALL_DEATH === '1' && first === 'L9')
        await page.evaluate(() => {
          const game = (window.__SCENE__ as unknown as { game: Game }).game,
            w = game.world,
            log: unknown[] = [];
          (window as unknown as { __qaL9StallDeath: unknown[] }).__qaL9StallDeath = log;
          window.__SS__!.cheats.god(false);
          let killed = false,
            checkpoint = w?.systems.missions?.state.checkpoint;
          w.events.on('sim.tick', () => {
            const next = w?.systems.missions?.state.checkpoint;
            if (next !== checkpoint) {
              checkpoint = next;
              log.push({ type: 'checkpoint', tick: w.tick, checkpoint });
            }
            const l9 = l9Of(w?.systems.missions);
            if (
              !killed &&
              l9 &&
              l9.driving.state.stallAt !== null &&
              !l9.driving.state.restarted &&
              (w.entities.get(1)?.health.current ?? 0) > 0
            ) {
              killed = true;
              log.push({ type: 'rail-stall-death', tick: w.tick, checkpoint, player: { ...w.entities.get(1)!.transform } });
              w.systems.player!.damage(1000, w.tick, true);
            }
          });
          w.events.on('player.respawned', () =>
            log.push({
              type: 'respawn',
              tick: w.tick,
              checkpoint: w?.systems.missions?.state.checkpoint,
              player: { ...w.entities.get(1)!.transform },
              activeVehicle: w.systems.vehicles?.active,
            }),
          );
        });
      if (process.env.PLAYTEST_RAM_AUDIT === '1') {
        await page.exposeFunction('ramContactReceipt', (receipt: unknown) => log({ ramContact: receipt }));
        await page.evaluate(() => {
          const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
          let sample: { carId: number; started: number; last: number; entry: number; min: number; contacts: number } | null = null;
          const receipt = (r: unknown) =>
            void (window as unknown as { ramContactReceipt: (r: unknown) => Promise<void> }).ramContactReceipt(r);
          w.events.on(
            'sim.tick',
            () => {
              if (!sample) return;
              const car = w.systems.vehicles?.cars.get(sample.carId);
              if (!car) {
                sample = null;
                return;
              }
              const held = car.physics.intent.throttle > 0 && !car.physics.intent.brake;
              if (held) sample.min = Math.min(sample.min, car.physics.speed);
              if (!held || w.tick - sample.last >= 60) {
                receipt({
                  window: true,
                  ...sample,
                  ended: w.tick,
                  endReason: held ? 'contact-cleared' : 'throttle-or-brake',
                  ratio: sample.min / sample.entry,
                });
                sample = null;
              }
            },
            999,
          );
          w.events.on('vehicle.durability-hit', event => {
            if (event.type !== 'vehicle.durability-hit' || event.source !== 'contact') return;
            const car = w.systems.vehicles?.cars.get(event.sourceId);
            if (!car) return;
            if (car.physics.intent.throttle > 0 && !car.physics.intent.brake) {
              sample ??= {
                carId: event.sourceId,
                started: w.tick,
                last: w.tick,
                entry: car.physics.speed,
                min: car.physics.speed,
                contacts: 0,
              };
              sample.last = w.tick;
              sample.contacts++;
            }
            void (window as unknown as { ramContactReceipt: (r: unknown) => Promise<void> }).ramContactReceipt({
              tick: w.tick,
              target: w.entities.get(event.targetId)?.archetype,
              speed: car.physics.speed,
              throttle: car.physics.intent.throttle,
              brake: car.physics.intent.brake,
              armorCost: event.before - event.after,
            });
          });
        });
      }
      if (process.env.PLAYTEST_RAM_PACK === '1') {
        log({
          ramPack: await page.evaluate(() => {
            const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
            const id = w.systems.vehicles!.active!,
              car = w.systems.vehicles!.cars.get(id)!,
              p = car.entity.transform;
            const c = Math.cos(p.yaw),
              s = Math.sin(p.yaw);
            return ['infected.brute', 'infected.armored', 'infected.runner', 'infected.sprinter', 'infected.crawler', 'infected.dog'].map(
              (type, i) => {
                const along = 12 + Math.floor(i / 3) * 1.2,
                  side = ((i % 3) - 1) * 0.7;
                return w?.systems.infected!.spawn(
                  type,
                  { x: p.x + c * along + s * side, z: p.z - s * along + c * side },
                  { state: 'chase' },
                );
              },
            );
          }),
        });
      }
      await page.evaluate(z => {
        window.__SS__!.camera.zoom(z);
        window.__SS__!.resume();
      }, o.zoom);
    } else if (o.checkpoint) {
      // --checkpoint: the checkpoint's retry record (tools/playtest/checkpoint-snapshots.ts) restored through the game's own mission-resume path with the
      // level's campaign preset, as a Continue/death retry does. Mortal (god off); every input afterwards is real.
      if (o.levels.length !== 1 || !o.checkpointFixture) throw new Error('--checkpoint requires a single level and its snapshot');
      const { readFixture } = await import('../qa/fixture-io');
      const { loadFixtureInPage } = await import('../qa/load-fixture');
      const state = await loadFixtureInPage(page, readFixture(o.checkpointFixture));
      log({ checkpointStart: { requested: o.checkpoint, ...state } });
      await page.evaluate(z => {
        window.__SS__!.cheats.god(false);
        window.__SS__!.camera.zoom(z);
        window.__SS__!.resume();
      }, o.zoom);
    } else await page.getByTestId(`level-${first}`).click({ timeout: 60_000, force: o.entry === 'debug' });
    log({ session: o.tag, entry: o.entry, levels: o.levels, quality: o.quality, heroine: o.heroine });
    if (o.routeOnly || o.immortal)
      log({ acceptanceMode: o.immortal ? 'IMMORTAL / ROUTE ONLY' : 'ROUTE ONLY', immortal: !!o.immortal, routeOnly: !!o.routeOnly });

    if (o.screamCaptures) {
      const screamShots = new Map<string, number>();
      await page.exposeFunction('qaAlphaReceipt', (event: unknown) => log({ alphaObservation: event }));
      await page.exposeFunction('qaScreamCapture', async (event: unknown) => {
        const eventRecord = event as { level?: string; tick?: number; special?: string; kind?: string };
        const level = eventRecord.level ?? 'mission',
          count = screamShots.get(level) ?? 0;
        if (count >= 8) return;
        screamShots.set(level, count + 1);
        // A 4 fps burst makes the brief warning assessable in a moving real-input run.
        // Start immediately at the event, then sample for 0.75 s.
        for (let frame = 0; frame < 4; frame++) {
          if (frame) await hold(250);
          const file = `scream-${level}-${eventRecord.tick ?? count + 1}-${count + 1}-${frame}.jpg`;
          await page.screenshot({ path: join(o.out, 'captures', file), type: 'jpeg', quality: 75 });
          log({ screamCapture: { file, frame, hz: 4, event, quality: o.quality, zoom: o.zoom } });
        }
      });
      await page.evaluate('window.__startScreamObserver()');
    }

    // --- per-level state ---
    let run = null as LevelRun | null,
      wallStart = 0,
      tickStart = 0;
    let lastProgress = { key: '', tick: 0, wall: Date.now(), best: Infinity };
    let visibleProgress = new PlaytestProgress(),
      lastObservation = 0;
    let stuckLogged = new Set<string>(),
      lastClick = 0,
      lastE = 0,
      zoomed = false,
      assistMode = false,
      lastDeathTick = -1;
    let fetchHint: { x: number; z: number } | null = null,
      escort: { id: number; x: number; z: number } | null = null;
    let cureConsole: { x: number; z: number } | null = null;
    let escortClearance = new EscortClearance();
    let marketWaypoint = 0,
      marketWalkLogged = false;
    let marketLastPosition: { x: number; z: number } | null = null;
    let navPos = { x: 0, z: 0, wall: Date.now() },
      sideStep = 0,
      navAssist = false,
      navUntil = 0,
      navEpisodes = 0,
      navLog = 0,
      lastPos = { x: 0, z: 0, wall: Date.now() },
      lastShot = -1e9,
      lastTrace = -1e9,
      lastHp = 0,
      prevWeapons: string[] | null = null,
      frameCursor = 0,
      renderErrorsSeen = 0,
      forcedDeath = false,
      unstickDir = 0,
      stairFrame = 0;
    const allyWatch = new Map<number, { still: number; hits: number; backwards: number; lastHp: number; reported: Set<string> }>();
    const enemyWatch = new Map<number, { still: number; reported: boolean }>();
    const levelDeadline = () => wallStart + o.levelMinutes * 60_000;
    /** The ring the player sees: the active marker's authored anchor (as markerAnchor() resolves it for the 3D ring). The drawn
     * ring object can still sit at (0, 0, 0) on the first frame of a level, so it is not read directly (10-20: a cached origin ring
     * walked the courier 274 m away in L7). The drawn height is logged once per step for the audit. */
    const markerRing = async (): Promise<{ x: number; y: number; z: number } | null> =>
      page.evaluate(strict => {
        if (strict) {
          const pin = document.querySelector<HTMLElement>('[data-testid="minimap-objective"]');
          const p = window.__SS__!.getEntity(1)?.transform;
          if (!pin || pin.hidden || pin.offsetParent === null || !p) return null;
          return { x: Number(pin.dataset.worldX), y: p.y, z: Number(pin.dataset.worldZ) };
        }
        const lab = window.__SCENE__ as unknown as
          | {
              game?: {
                world: {
                  missions?: {
                    def: { id: string; anchors: Record<string, { x: number; z: number; y?: number }> };
                    state: { marker: string | null };
                  };
                };
              };
            }
          | undefined;
        const m = lab?.game?.world.missions,
          key = m?.state.marker;
        if (!m || !key) return null;
        const a = m.def.anchors[m.def.id === 'L3' && key === 'l3-route' ? 'l3-zone' : key];
        return a ? { x: a.x, y: a.y ?? 0, z: a.z } : null;
      }, visibleOnly);
    const drawnRing = async (): Promise<number[] | null> =>
      page.evaluate(() => {
        const m = (window.__SS__!.getState().render as { missionMarker?: { visible: boolean; position: number[] } | null }).missionMarker;
        return m?.visible ? m.position.map(v => +v.toFixed(2)) : null;
      });
    let lastRingRead = 0;
    let ring: { x: number; y: number; z: number } | null = null,
      ringKey = '';
    const searchedL5Places = new Set<string>();
    // D2: HUD 'Look for anyone still alive · N m' samples (player position + shown distance); a human closes in on the spot where the number is smallest.
    let hudSamples: { x: number; z: number; d: number }[] = [];
    let l5SearchStop: { key: string; x: number; z: number } | null = null,
      l5SearchArrived = 0,
      l5SearchFound = 0;

    const startLevel = async (e: Eyes) => {
      await press([]);
      await releaseAim();
      shotAt.clear();
      ignored.clear();
      reportedUnhittable.clear();
      trail.length = 0;
      lastErr = null;
      steering = false;
      vehicleRecovery = new VehicleRecovery();
      vehicleRouteRecovery = new VehicleRouteRecovery();
      searchedL5Places.clear();
      hudSamples = [];
      l5SearchStop = null;
      l5SearchArrived = 0;
      l5SearchFound = 0;
      cureConsole = null;
      lastE = lastClick = 0;
      escortClearance = new EscortClearance();
      if (process.env.PLAYTEST_GOD === '1') {
        await page.evaluate(() => window.__SS__!.cheats.god(true));
        log({ fixture: 'god-mode', level: e.level });
      }
      run = {
        checkpoint: o.checkpoint,
        level: e.level!,
        entry: o.entry,
        heroine: o.heroine,
        finished: false,
        skipped: [],
        wallSeconds: 0,
        simSeconds: 0,
        maxNoProgressSeconds: 0,
        deaths: 0,
        assists: 0,
        attacks: {},
        weaponsStart: e.player?.weapons ?? [],
        weaponsEnd: [],
        renderErrors: 0,
        steps: [],
      };
      await page.evaluate(
        ({ audit, companionTrace }) => {
          const observation = window as unknown as {
            __playtestAttacks: Record<string, number>;
            __playtestCompleted?: unknown[];
            __playtestDamage: unknown[];
          };
          observation.__playtestAttacks = {};
          observation.__playtestCompleted ??= [];
          const game = (window.__SCENE__ as unknown as { game: Game }).game,
            world = game.world;
          const mission = world.systems.missions!;
          if ((world.scenario === 'L5' || world.scenario === 'L6') && companionTrace) {
            const trace = window as unknown as { __playtestCompanionTrace?: unknown[]; __playtestEscortEvents?: unknown[] };
            trace.__playtestCompanionTrace = [];
            trace.__playtestEscortEvents = [];
            for (const type of ['l5.found', 'l5.lost', 'civilian.grabbed', 'infected.attack', 'combat.hit', 'l7.follower-alarm'] as const)
              world.events.on(type, event => {
                const id = 'targetId' in event ? event.targetId : 'id' in event ? event.id : -1;
                if (typeof id === 'number' && world.entities.get(id)?.civilian?.survivor)
                  trace.__playtestEscortEvents!.push(structuredClone(event));
              });
            world.events.on('sim.tick', event => {
              if (event.type !== 'sim.tick' || world.tick % 30 !== 0) return;
              const player = world.entities.get(1),
                dog = [...world.entities.iterate()].find(actor => actor.companion);
              const root = dog && game.view.labProbes().npcs?.heroRoot(dog.id);
              if (player && dog)
                trace.__playtestCompanionTrace!.push({
                  tick: world.tick,
                  paused: game.clock.paused,
                  render: {
                    present: !!root,
                    visible: root?.visible,
                    parentVisible: root?.parent?.visible,
                    world: root?.matrixWorld.elements.slice(12, 15),
                  },
                  hud: document.querySelector('[data-testid=corgi-state]')?.textContent,
                  survivors: (mission.state.l5?.survivors ?? mission.state.l6?.survivors ?? []).map(row => ({
                    id: row.id,
                    status: row.status,
                    hp: world.entities.get(row.id)?.health.current,
                  })),
                  player: { x: player.transform.x, z: player.transform.z },
                  corgi: {
                    id: dog.id,
                    x: dog.transform.x,
                    z: dog.transform.z,
                    hidden: !!dog.hidden,
                    state: dog.companion!.state,
                    following: dog.companion!.following,
                    path: dog.companion!.path.slice(),
                    goal: dog.companion!.goal,
                    pathIndex: dog.companion!.pathIndex,
                    velocity: dog.companion!.velocity,
                    motion: dog.motion?.speed,
                  },
                  distance: Math.hypot(player.transform.x - dog.transform.x, player.transform.z - dog.transform.z),
                });
            });
          }
          world.events.on('level.completed', event => {
            if (event.type !== 'level.completed') return;
            observation.__playtestCompleted!.push({
              level: event.id,
              tick: world.tick,
              result: structuredClone(event.result),
              steps: mission.def.steps.map(s => ({ id: s.id, optional: !!s.optional, status: mission.state.steps[s.id].status })),
            });
          });
          const resolvedAudit = window as unknown as {
            __playtestResolved: { attackId: number; tick: number; queryIds: number[]; hitIds: number[]; damage: unknown[] }[];
          };
          resolvedAudit.__playtestResolved = [];
          const resolvedSeen = new Set<number>(),
            attackDamage = new Map<number, unknown[]>();
          world.events.on('combat.hit', event => {
            if (event.type === 'combat.hit' && event.sourceId === 1) {
              const rows = attackDamage.get(event.attackId) ?? [];
              rows.push(structuredClone(event));
              attackDamage.set(event.attackId, rows);
            }
          });
          world.events.on('sim.tick', () => {
            const combat = world.systems.combat,
              source = world.entities.get(1);
            if (!combat || !source) return;
            for (const attack of Object.values(combat.runner.running)) {
              if (!attack || !attack.resolved || attack.def.category !== 'melee' || resolvedSeen.has(attack.id)) continue;
              resolvedSeen.add(attack.id);
              const queryIds = combat.query
                .melee(
                  source.id,
                  source.transform,
                  attack.aim,
                  attack.def.range,
                  attack.def.arc,
                  attack.def.maxTargets,
                  attack.inPlace,
                  attack.target,
                )
                .map(target => target.id);
              resolvedAudit.__playtestResolved.push({
                attackId: attack.id,
                tick: world.tick,
                queryIds,
                hitIds: [...attack.hit],
                damage: attackDamage.get(attack.id) ?? [],
              });
              if (resolvedAudit.__playtestResolved.length > 200) resolvedAudit.__playtestResolved.shift();
              attackDamage.delete(attack.id);
            }
          });
          world.events.on('combat.attack', event => {
            if (event.type === 'combat.attack' && event.sourceId === 1)
              observation.__playtestAttacks[event.actionId] = (observation.__playtestAttacks[event.actionId] ?? 0) + 1;
          });
          observation.__playtestDamage = [];
          if (world.scenario === 'L4' || audit || companionTrace) {
            world.events.on('combat.hit', event => {
              if (event.type === 'combat.hit' && (event.sourceId === 1 || event.targetId === 1))
                observation.__playtestDamage.push({
                  ...event,
                  source: world.entities.get(event.sourceId)?.archetype,
                  target: world.entities.get(event.targetId)?.archetype,
                  targetHp: world.entities.get(event.targetId)?.health.current,
                  shieldBrokenUntil: world.entities.get(event.targetId)?.combat?.shieldBrokenUntil,
                });
            });
            world.events.on('player.damaged', event => {
              if (event.type === 'player.damaged') observation.__playtestDamage.push(event);
            });
            world.events.on('vehicle.durability-hit', event => {
              if (event.type === 'vehicle.durability-hit') observation.__playtestDamage.push(event);
            });
          }
        },
        { audit: process.env.PLAYTEST_COMBAT_AUDIT === '1', companionTrace: process.env.PLAYTEST_COMPANION_TRACE === '1' },
      );
      runs.push(run);
      lastShot = -1e9;
      wallStart = Date.now();
      tickStart = e.tick;
      zoomed = false;
      assistMode = false;
      stuckLogged = new Set();
      allyWatch.clear();
      enemyWatch.clear();
      fetchHint = null;
      escort = null;
      lastProgress = { key: '', tick: e.tick, wall: Date.now(), best: Infinity };
      visibleProgress = new PlaytestProgress();
      lastObservation = 0;
      marketWaypoint = 0;
      marketWalkLogged = false;
      marketLastPosition = null;
      log({
        levelStart: e.level,
        tick: e.tick,
        ...(e.level === 'L5' && l5Order ? { authoredMapTourOrder: l5Order } : {}),
        weapons: run.weaponsStart,
        owned: await page.evaluate(() => window.__SS__!.campaign.state()?.ownedActions ?? []),
      });
      if (e.level === 'L6')
        writeFileSync(join(o.out, 'campaign-L6.json'), JSON.stringify(await page.evaluate(() => window.__SS__!.campaign.state())));
    };
    const finishLevel = async (e: Eyes) => {
      if (!run) return;
      run.finished = true;
      run.wallSeconds = Math.round((Date.now() - wallStart) / 1000);
      run.simSeconds = Math.round((e.tick - tickStart) / 60);
      const deaths = await page.evaluate(level => {
        // Auto-transition may already have replaced the mission by this poll.
        // Its completion event retains deaths missed between physical samples.
        const completed = (
          window as unknown as { __playtestCompleted?: { level: string; result: { deaths: number } }[] }
        ).__playtestCompleted
          ?.filter(row => row.level === level)
          .at(-1);
        if (completed) return completed.result.deaths;
        const m = window.__SS__!.missions.state();
        return m?.id === level ? m.stats.deaths : null;
      }, run.level);
      if (deaths !== null) run.deaths = deaths;
      run.attacks = await page.evaluate(() => ({
        ...(window as unknown as { __playtestAttacks: Record<string, number> }).__playtestAttacks,
      }));
      run.weaponsEnd = e.player?.weapons ?? [];
      prevWeapons = run.weaponsEnd;
      if (e.level === 'L6')
        log({
          l6Result: await page.evaluate(() => {
            const m = window.__SS__!.missions.state()!,
              r = m.result!;
            return { stats: m.stats, rescued: r.rescued, survivorsIn: r.survivorsIn, survivorsLost: r.survivorsLost };
          }),
        });
      log({ levelEnd: e.level, run });
      await capture(`${e.level}-result`);
      writeFileSync(join(o.out, `runs-${o.tag}.json`), JSON.stringify(runs, null, 2));
    };

    // --- combat and following ---
    const shotAt = new Map<number, { hp: number; ms: number; last: number }>(),
      ignored = new Map<number, number>(),
      reportedUnhittable = new Set<number>();
    let aimHeld: number | null = null,
      lastCrowdKick = 0,
      l6CrowdUntil = 0;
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
    const aimArmyGun = async (e: Eyes, target: Body, keys: string[]) => {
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
      if (o.routeOnly) return false;
      // Carried guns cannot fire from a vehicle; keep following the driving objective.
      if ((e.driving || e.player?.riding) && !canShootVehicleObjective(e.level, e.objective ?? '')) return false;
      // The collapse objective is escape. Keep movement aimed down the street
      // route instead of repeatedly stopping to duel the pursuing horde.
      if (e.level === 'L4' && e.step === 'hide') {
        await releaseAim();
        return false;
      }
      // Resume gameplay keyboard focus after a retry or a HUD button click.
      if (e.level === 'L4' && (e.step === 'hold' || e.step === 'hide'))
        // Re-establish a physical gameplay pointer after the menu click.
        await page.mouse.click(e.view.w / 2, e.view.h / 2);
      if (e.level === 'L4' && e.step === 'hold' && e.player?.weapons.includes('weapon.army-mg')) {
        const target = e.enemies.find(body => body.d < 20 && !body.corpse);
        await releaseAim();
        if (target) {
          const crowd = e.enemies.filter(body => body.d < 5).length;
          const away =
            crowd >= 3 || target.d < 2.5 || (target.archetype === 'infected.alpha' && target.d < 10)
              ? {
                  x: Math.max(-25, Math.min(-18, e.player.x + (e.player.x - target.x))),
                  z: Math.max(-10, Math.min(10, e.player.z + (e.player.z - target.z))),
                }
              : null;
          const points = away
            ? await page.evaluate(({ p, to }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(to, 'player')], {
                p: e.player,
                to: away,
              })
            : null;
          const move = points ? wasdToward(e, e.view.w / 2 + points[1].x - points[0].x, e.view.h / 2 + points[1].y - points[0].y) : [];
          await aimArmyGun(e, target, move);
          return true;
        }
        if (keysDown.has('KeyJ') || keysDown.has('KeyK')) await press([]);
        // Defend from inside the gap, rather than standing on the Alpha's entry.
        if (e.distance !== null && e.distance < 6 && /breach|wall/.test(e.objective)) {
          await press([]);
          return true;
        }
        return false;
      }
      // During the L4 retreat, outrun a visible Alpha instead of planting the
      // courier for a repeating close-range duel. The sim bot uses the same
      // escape policy; the browser still follows the displayed street arrow.
      if (e.level === 'L4' && e.step === 'hide' && e.enemies.some(body => body.archetype === 'infected.alpha' && body.d < 14)) {
        await releaseAim();
        if (keysDown.has('Space') || keysDown.has('KeyJ') || keysDown.has('KeyK')) await press([]);
        return false;
      }
      const unarmed = !e.player?.current || /fists|kick|unarmed/.test(e.player.current);
      // While the objective is not progressing, only fight what is close: walking on matters more than ranged shots.
      const lostTime = (Date.now() - lastProgress.wall) / 1000 > 30;
      const reach =
        e.level === 'L5' && process.env.PLAYTEST_L5_LOUD !== '1'
          ? 3
          : e.level === 'L6'
            ? 22
            : e.level === 'L10' && (e.step === 'mega' || e.step === 'hold') && ranged.test(e.player?.current ?? '')
              ? 30
              : lostTime
                ? 3
                : ranged.test(e.player?.current ?? '')
                  ? 14
                  : unarmed
                    ? 1.6
                    : 4.5;
      // Threats to the group within 16 m count too (keep the group alive).
      const ok = (b: Body) => (ignored.get(b.id) ?? 0) < Date.now();
      const nearby = campaignThreat(e.level, e.step, e.enemies.filter(ok), reach);
      const allyThreat = e.enemies.find(
        b =>
          b.d < (e.level === 'L6' ? 22 : 16) &&
          ok(b) &&
          e.allies.some(
            a =>
              canCoverVisibleAllies(
                e.level,
                e.step,
                unarmed,
                { drawn: a.drawn, hp: a.hp, corpse: a.corpse, underAttack: b.attacking },
                e.objective,
              ) && Math.hypot(a.x - b.x, a.z - b.z) < 2.5,
          ),
      );
      // L6's screen-visible survivor attackers outrank courier threats. The
      // player can see these bodies and their attack animation; no spawn table
      // or mission coordinates are consulted.
      const l6VisibleThreat =
        e.level === 'L6' && e.step !== 'shelter'
          ? e.enemies
              .filter(b => b.drawn && b.hp > 0 && b.d <= 22 && ok(b))
              .sort(
                (a, b) =>
                  Number(
                    e.allies.some(
                      s => s.drawn && s.hp > 0 && !s.corpse && s.kind !== 'companion' && Math.hypot(s.x - b.x, s.z - b.z) < 1.6,
                    ),
                  ) -
                    Number(
                      e.allies.some(
                        s => s.drawn && s.hp > 0 && !s.corpse && s.kind !== 'companion' && Math.hypot(s.x - a.x, s.z - a.z) < 1.6,
                      ),
                    ) || a.d - b.d,
              )[0]
          : null;
      const threat = l6VisibleThreat ?? prioritizeAllyThreat(unarmed, nearby, allyThreat);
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
      if (seen.ms > 8000 && isMandatoryBossObjective(e.level, e.step) && threat.max >= 1000) {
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
      const l10FarmThreats =
        e.level === 'L10' && e.player && e.step !== 'mega' && e.step !== 'hold'
          ? e.enemies.filter(b => b.drawn && b.hp > 0 && !b.corpse && b.d < 6)
          : [];
      if (
        e.level === 'L10' &&
        e.player &&
        e.step !== 'mega' &&
        e.step !== 'hold' &&
        e.player.hp / e.player.max < 0.65 &&
        l10FarmThreats.length >= 2
      ) {
        const kit = e.healthKits?.slice().sort((a, b) => a.d - b.d)[0] ?? null;
        await releaseAim();
        if (kit) {
          const points = await page.evaluate(
            ({ p, goal }) => {
              const a = window.__SS__!,
                w = (window.__SCENE__ as unknown as { game: Game }).game.world;
              const out = { ...goal };
              window.__SS__!.steering.route(
                w?.systems.infected!.nav.forPlayer(0.45),
                p,
                goal,
                { path: [], goal: -1, pathIndex: 0 },
                0.45,
                out,
                Infinity,
                true,
              );
              return [a.input.project(p, 'player'), a.input.project(out, 'player')];
            },
            { p: e.player, goal: kit },
          );
          await press(wasdToward(e, e.view.w / 2 + points[1].x - points[0].x, e.view.h / 2 + points[1].y - points[0].y));
          if (now - lastCrowdKick > 1500) {
            lastCrowdKick = now;
            log({ l10FarmMedkit: e.tick, hp: e.player.hp, threats: l10FarmThreats.length, goal: kit });
          }
        } else {
          await press(await l10TravelEscapeKeys(e, threat));
          if (now - lastCrowdKick > 1500) {
            lastCrowdKick = now;
            log({ l10FarmKite: e.tick, hp: e.player.hp, threats: l10FarmThreats.length, enemy: threat.id });
          }
        }
        await page.mouse.move(threat.aim.x, threat.aim.y);
        if (aimHeld === null) await page.mouse.down();
        aimHeld = threat.id;
        return true;
      }
      if (
        e.level === 'L10' &&
        e.player &&
        !['mega', 'hold', 'release', 'epilogue'].includes(e.step ?? '') &&
        !ranged.test(e.player.current ?? '') &&
        threat.d < 2.6
      ) {
        // Axe travel must create space before damage accumulates, including one
        // fast contact. Standing to swing lets the following crowd surround us.
        await press(await l10TravelEscapeKeys(e, threat));
        await page.mouse.move(threat.aim.x, threat.aim.y);
        if (aimHeld === null) await page.mouse.down();
        aimHeld = threat.id;
        return true;
      }
      if (threat.d > reach) {
        // walk toward the ally's attacker
        if (Date.now() - lastClick > 700) {
          const s = safe(threat.screen.x, threat.screen.y, e);
          await walkTowardScreenPoint(s.x, s.y);
          lastClick = Date.now();
        }
        return true;
      }
      if (
        e.level === 'L6' &&
        e.player?.weapons.includes('weapon.fire-axe') &&
        (e.enemies.filter(b => b.d < 1.8).length >= 3 || now < l6CrowdUntil)
      ) {
        // The carried LEFT axe covers a close crowd while the courier keeps retreating. J is its shipped binding.
        if (e.enemies.filter(b => b.d < 1.8).length >= 3) l6CrowdUntil = now + 650;
        await releaseAim();
        const retreat = awayKeys(e, threat);
        if (now - lastCrowdKick > 750) {
          await page.mouse.move(threat.screen.x, threat.screen.y);
          await press([...retreat, 'KeyJ']);
          await hold(180);
          lastCrowdKick = now;
          log({ crowdAxe: e.tick, enemies: e.enemies.filter(b => b.d < 3).length });
        }
        await press(retreat);
        return true;
      }
      if (e.level === 'L6' && e.player?.current === 'weapon.fire-axe' && e.player.weapons.includes('weapon.army-mg') && threat.d > 3) {
        // J selects the LEFT axe. Use the shipped RIGHT binding to return to the carried gun at range.
        await releaseAim();
        await page.mouse.move(threat.screen.x, threat.screen.y);
        await press(['KeyK']);
        await hold(60);
        await press([]);
        return true;
      }
      if (ranged.test(e.player?.current ?? '')) {
        const l10Travel = e.level === 'L10' && !['hold', 'mega', 'epilogue'].includes(e.step ?? '');
        if (l10Travel && e.player && ring && Math.hypot(ring.x - e.player.x, ring.z - e.player.z) > 1.2) {
          if (Math.hypot(e.player.x - navPos.x, e.player.z - navPos.z) > 0.6) navPos = { x: e.player.x, z: e.player.z, wall: now };
          // A nearby crowd must not monopolize this loop and starve ordinary
          // WASD route recovery. Reuse that recovery when covering fire stalls.
          if (now - navPos.wall > 3000) {
            await releaseAim();
            return false;
          }
        }
        const defending = e.step === 'mega' || (e.step === 'hold' && /Charge \d+\/60/.test(e.objective));
        const dodge = e.player && finaleDodgeGoal(e.level, defending ? e.step : null, e.player, cureConsole, threat);
        if (dodge && e.player) {
          const points = await page.evaluate(
            ({ p, goal, enemy }) => {
              const a = window.__SS__!;
              return [a.input.project(p, 'player'), a.input.project(goal, 'destination'), a.input.project(enemy, 'destination')];
            },
            {
              p: e.player,
              goal: dodge,
              enemy: e.player.current === 'weapon.rocket-launcher' ? rocketAimPoint(e.player, threat) : { x: threat.x, z: threat.z },
            },
          );
          const dx = points[1].x - points[0].x,
            dy = points[1].y - points[0].y;
          if (Math.hypot(e.player.x - dodgePosition.x, e.player.z - dodgePosition.z) > 0.8)
            dodgePosition = { x: e.player.x, z: e.player.z, at: now };
          if (now > dodgeDetourUntil && now - dodgePosition.at > 800) {
            dodgeDetourKeys = dodgeWalkKeys(dx, dy, ++dodgeAttempt);
            dodgeDetourUntil = now + 1800;
            dodgePosition.at = now;
          }
          const keys = now < dodgeDetourUntil ? dodgeDetourKeys : dodgeWalkKeys(dx, dy);
          // Space auto-aims along the movement cone. During a retreat that can
          // shoot away from the visible boss; aim and hold the physical mouse.
          await press(keys);
          await page.mouse.move(points[2].x, points[2].y);
          if (aimHeld === null) await page.mouse.down();
          aimHeld = threat.id;
          if (now - lastCrowdKick > 1500) {
            lastCrowdKick = now;
            log({ visibleFinaleDodge: e.tick, keys, enemy: threat.id, recovery: now < dodgeDetourUntil });
          }
          return true;
        }
        // Keep covering pursuers while following a checkpoint or heard L5 cue,
        // rather than planting until every recovering street infected is clear.
        let retreatKeys: string[] = [];
        const coverGoal = e.level === 'L5' && e.player ? (visibleGroupTarget(e.level, e.player, e.allies, 5, e.step) ?? ring) : ring;
        const l7EscortRoute = process.env.PLAYTEST_L7_ESCORT_ROUTE === '1' && e.level === 'L7';
        if (
          (l10Travel ||
            l7EscortRoute ||
            (e.level === 'L3' && e.step === 'checkpoint') ||
            (e.level === 'L5' && (e.step === 'look' || e.step === 'metro'))) &&
          e.player &&
          coverGoal &&
          Math.hypot(coverGoal.x - e.player.x, coverGoal.z - e.player.z) > (l10Travel || l7EscortRoute ? 1.2 : e.level === 'L5' ? 2 : 12)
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
          retreatKeys = markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (stairFrame++ % 12) / 12);
          if (now - lastCrowdKick > 1500) {
            lastCrowdKick = now;
            log({ movingCover: e.tick, level: e.level, keys: retreatKeys, input: 'physical WASD + mouse; read-only route steering' });
          }
        }
        // Held LMB aims at the current cursor; no target command or approach is created.
        // A visible loss alarm points toward the threatened residents. Move
        // toward it while firing, so the shelter fight stays within view.
        const alarmKeys = e.level === 'L6' && e.step === 'stop' && e.alarmScreen ? wasdToward(e, e.alarmScreen.x, e.alarmScreen.y) : [];
        // L8-11 (gorilla checkpoint segments: 4 deaths per 200 s standing on the ring; native stand-and-shoot 2, native with this sidestep 0):
        // a player sidesteps an arena boss's telegraphed move while firing. l8-arena-standshoot DODGE=1 policy (a winding-up boss within its
        // area radius + 4 m -> step 3 m perpendicular to it), plus a visible throw wind-up at any range up to 16 m (the browser courier
        // fights from 5-10 m, where every scavenge throw landed).
        const tell =
          e.level === 'L8' && e.player
            ? e.enemies.find(b => b.drawn && b.tell && b.d < (/throw|debris/.test(b.tell.move) ? 16 : b.tell.r + 4))
            : undefined;
        if (tell && e.player && !retreatKeys.length) {
          const tx = tell.x - e.player.x,
            tz = tell.z - e.player.z,
            td = Math.hypot(tx, tz) || 1;
          const points = await page.evaluate(
            ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
            { p: e.player, goal: { x: e.player.x - (tz / td) * 3, z: e.player.z + (tx / td) * 3 } },
          );
          retreatKeys = dodgeWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y);
          if (now - lastCrowdKick > 750) {
            lastCrowdKick = now;
            log({ bossTelegraphSidestep: e.tick, enemy: tell.id, d: tell.d, r: tell.tell!.r, keys: retreatKeys });
          }
        }
        // L5 (D2): a runner biting every second is not walked away from; a player stops and shoots a contact within 3 m, then walks on.
        if (e.level === 'L5' && retreatKeys.length && e.enemies.some(b => b.drawn && b.hp > 0 && !b.corpse && b.d < 3)) retreatKeys = [];
        await press(retreatKeys.length ? retreatKeys : alarmKeys);
        await page.mouse.move(threat.aim.x, threat.aim.y);
        if (aimHeld === null) {
          await page.mouse.down();
        }
        aimHeld = threat.id;
        return true;
      }
      // L1 asks the courier to escape, not clear recovering street crowds.
      // Keep physical movement toward the displayed destination while swinging.
      if (e.level === 'L1' && (e.step === 'weapon' || e.step === 'firestation') && e.player && ring) {
        if (Math.hypot(e.player.x - navPos.x, e.player.z - navPos.z) > 0.6) navPos = { x: e.player.x, z: e.player.z, wall: now };
        // A close infected must not bypass the normal WASD navigation recovery
        // forever. The zoom-0.5 station run held KeyA against a bollard for 90 s.
        // Yield to the existing route/side-step path until physical movement resumes.
        if (now < navUntil || now - navPos.wall > 3000) {
          await releaseAim();
          return false;
        }
        const goal = await goalScreen(e);
        if (goal) {
          const keys = wasdToward(e, goal.x, goal.y);
          await press(keys);
          await page.mouse.move(threat.aim.x, threat.aim.y);
          if (aimHeld === null) await page.mouse.down();
          aimHeld = threat.id;
          if (now - lastCrowdKick > 1500) {
            lastCrowdKick = now;
            log({ movingEscape: e.tick, keys, enemy: threat.id, input: 'physical WASD + mouse toward the visible objective' });
          }
          return true;
        }
      }
      // Approach was handled with WASD above; held LMB now attacks toward the visible infected.
      // On an unarmed rack it uses the fist chain even when the selected action is the kick. Space instead keeps
      // kicking along the facing cone, which left the fists campaign repeating L5 with no damage for eight seconds.
      if (
        keepMovingWithFists(
          e.level,
          e.step,
          !!e.player?.weapons.every(id => /fists|kick/.test(id)),
          e.enemies.filter(b => b.d < 3).length,
          (e.player?.hp ?? 1) / (e.player?.max ?? 1),
          threat.d,
        )
      ) {
        // Punch against one or two contacts; kick through a crowd while walking toward the visible ring.
        // Waiting for a fetched survivor keeps the courier beside that visible body.
        const contacts = e.enemies.filter(b => b.d < 3).length;
        const escortId = escort?.id,
          escortNear = escortId === undefined || e.allies.some(b => b.id === escortId && b.drawn && b.d <= 4);
        const walkingAttack = fistsRetreatAttack(contacts);
        const goal = escortNear && (e.step === 'retreat' || e.step === 'exit') ? await goalScreen(e) : null;
        const approach =
          goal && e.player && ring && Math.hypot(ring.x - e.player.x, ring.z - e.player.z) > 1.5 ? wasdToward(e, goal.x, goal.y) : [];
        await releaseAim();
        if (approach.length) {
          const feet = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: threat.x, z: threat.z });
          await page.mouse.move(feet.x, feet.y);
          await press([...approach, walkingAttack]);
          if (now - lastCrowdKick > 750) {
            lastCrowdKick = now;
            log({ fistsRetreat: e.tick, keys: approach, attack: walkingAttack, enemy: threat.id });
          }
          return true;
        }
        // At a waiting ring, use the same punch/kick choice and leave room for E.
        if (now - lastCrowdKick > 750) {
          const feet = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: threat.x, z: threat.z });
          await page.mouse.move(feet.x, feet.y);
          await press([walkingAttack]);
          await hold(400);
          await press([]);
          lastCrowdKick = now;
          log({ fistsAtRing: e.tick, attack: walkingAttack, enemies: contacts });
        }
        await press([]);
        return false;
      }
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
    const l10TravelEscapeKeys = async (e: Eyes, threat: Body, destination = ring): Promise<string[]> => {
      if (!e.player || !destination) return awayKeys(e, threat);
      const p = e.player;
      // Keep the map route in charge while making space. Purely fleeing the
      // nearest contact drifts into corn rows and never reaches the next pickup.
      const points = await page.evaluate(
        ({ p, goal }) => {
          const a = window.__SS__!,
            w = (window.__SCENE__ as unknown as { game: Game }).game.world;
          const out = { ...goal },
            radius = w.entities.get(1)!.combat?.radius ?? 0.3;
          if (
            !window.__SS__!.steering.route(
              w?.systems.infected!.nav.forPlayer(radius),
              p,
              goal,
              { path: [], goal: -1, pathIndex: 0 },
              radius,
              out,
              Infinity,
              true,
            )
          )
            return null;
          const length = Math.hypot(out.x - p.x, out.z - p.z) || 1;
          return [
            a.input.project(p, 'player'),
            a.input.project({ x: p.x + ((out.x - p.x) / length) * 3, z: p.z + ((out.z - p.z) / length) * 3 }, 'player'),
          ];
        },
        { p, goal: destination },
      );
      return points ? markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (stairFrame++ % 12) / 12) : awayKeys(e, threat);
    };
    const awayKeys = (e: Eyes, b: Body): string[] => {
      const dx = e.view.w / 2 - b.screen.x,
        dy = e.view.h / 2 - b.screen.y,
        out: string[] = [];
      if (Math.abs(dx) > 20) out.push(dx > 0 ? 'KeyD' : 'KeyA');
      if (Math.abs(dy) > 20) out.push(dy > 0 ? 'KeyS' : 'KeyW');
      return out;
    };
    const wasdToward = (e: Eyes, sx: number, sy: number): string[] => {
      const dx = sx - e.view.w / 2,
        dy = sy - e.view.h / 2,
        len = Math.hypot(dx, dy) || 1,
        out: string[] = [];
      if (dx / len > 0.38) out.push('KeyD');
      if (dx / len < -0.38) out.push('KeyA');
      if (dy / len > 0.38) out.push('KeyS');
      if (dy / len < -0.38) out.push('KeyW');
      return out;
    };
    /** Where the player would aim for: the ring if on screen, else a point toward the edge arrow. */
    const goalScreen = async (e: Eyes): Promise<{ x: number; y: number } | null> => {
      // Read the north-up route pin: its height-free direction stays accurate at
      // every zoom, including the final metre before a street turn.
      if (e.level === 'L4' && e.step === 'hide' && e.route && e.player)
        return page.evaluate(
          ({ p, route }) => {
            // A distant map pin can project beyond the viewport; click a short
            // visible piece of that street instead of clamping it onto a building.
            const scale = Math.min(1, 4 / (Math.hypot(route.dx, route.dz) || 1));
            return window.__SS__!.input.project({ x: p.x + route.dx * scale, z: p.z + route.dz * scale }, 'player');
          },
          { p: e.player, route: e.route },
        );
      if (!e.marker || !e.marker.visible) return null;
      if (!e.marker.offscreen) {
        // The DOM diamond floats 1.8 m above the anchor; click the ring on the ground under it.
        if (ring && e.player && Math.hypot(ring.x - e.player.x, ring.z - e.player.z) < 40)
          return page.evaluate(r => window.__SS__!.input.project(r, 'destination'), ring);
        return { x: e.marker.x, y: e.marker.y + 40 };
      }
      const cx = e.view.w / 2,
        cy = e.view.h / 2;
      return { x: cx + (e.marker.x - cx) * 0.7, y: cy + (e.marker.y - cy) * 0.7 };
    };
    /** Vehicle WASD is local (W throttle, A/D steer). Heading comes from the car's own motion; which of A/D turns which way is
     * learned from what the car does (a turn that makes the error grow flips the sign). */
    const drive = async (e: Eyes, goal: { x: number; z: number }) => {
      if (e.level === 'L9' && e.driving) {
        // The APC exposes its heading directly. Inferring steering from recent
        // velocity flips the sign after a ram/reverse and can circle forever.
        // Keyboard driving is vehicle-relative (src/sim/vehicles/Vehicles.ts): W gas, S brake/reverse, A steers the
        // vehicle's own left, D right. Steer toward the lookahead point by comparing it with the heading.
        const car = e.driving,
          now = Date.now(),
          recovery = vehicleRecovery.keys(car, now) ?? vehicleRouteRecovery.keys(car, goal, now);
        if (recovery) {
          log({ l9RouteRecovery: { tick: e.tick, keys: recovery, car: { x: car.x, z: car.z }, goal } });
          await press(recovery);
          return;
        }
        const want = -Math.atan2(goal.z - car.z, goal.x - car.x);
        const delta = Math.atan2(Math.sin(want - car.yaw), Math.cos(want - car.yaw));
        await press(['KeyW', ...(Math.abs(delta) > 0.08 ? [delta > 0 ? 'KeyA' : 'KeyD'] : [])]);
        return;
      }
      const recovery = vehicleRecovery.keys(e.driving!, Date.now());
      if (recovery) {
        trail.length = 0;
        lastErr = null;
        if (!keysDown.has('KeyS')) log({ vehicleReverse: e.tick, keys: recovery, at: e.driving });
        await press(recovery);
        return;
      }
      const car = e.driving!;
      trail.push({ x: car.x, z: car.z, t: Date.now() });
      while (trail.length > 2 && Date.now() - trail[0].t > 1200) trail.shift();
      const a = trail[0],
        hx = car.x - a.x,
        hz = car.z - a.z,
        moving = Math.hypot(hx, hz) > 0.8;
      const gx = goal.x - car.x,
        gz = goal.z - car.z;
      if (!moving) {
        await press(['KeyW']);
        return;
      }
      const err = Math.atan2(hx * gz - hz * gx, hx * gx + hz * gz);
      if (
        lastErr !== null &&
        Math.abs(err) > Math.abs(lastErr) + 0.05 &&
        Math.abs(err) > 0.3 &&
        Date.now() - steerFlip > 1500 &&
        steering
      ) {
        steerSign = -steerSign;
        steerFlip = Date.now();
        log({ steerSign, err: +err.toFixed(2) });
      }
      lastErr = err;
      const keys = ['KeyW'];
      steering = Math.abs(err) > 0.12;
      if (steering) keys.push(err > 0 === steerSign > 0 ? 'KeyD' : 'KeyA');
      await press(keys);
    };
    const trail: { x: number; z: number; t: number }[] = [];
    let steerSign = 1,
      steerFlip = 0,
      lastErr: number | null = null,
      steering = false;
    let vehicleRecovery = new VehicleRecovery(),
      vehicleRouteRecovery = new VehicleRouteRecovery();
    const l9Route = crossing.routes.find(r => r.id === o.l9Route);
    const l9Path =
      o.l9Waypoints ??
      l9Route?.points.flatMap((a, i, points) => {
        const b = points[i + 1];
        if (!b) return [a];
        const dx = b[0] - a[0],
          dz = b[1] - a[1],
          length = Math.hypot(dx, dz);
        const along = (p: readonly number[]) => ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / length;
        // The shortcut joins west of the closed bridgehead gate. Follow its visible
        // north-side opening instead of repeatedly driving into the barrier.
        const gateDetour: [number, number][] =
          o.l9Route === 'dry-shortcut' && a[0] < 440 && b[0] >= 450 && a[1] < 11
            ? [
                [425, 18],
                [450, 18],
              ]
            : [];
        return [
          a,
          ...l9Groups
            .filter(g => g.route === o.l9Route)
            .map(g => g.at)
            .filter(p => along(p) > 0 && along(p) < length && Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / length < 1)
            .sort((p, q) => along(p) - along(q)),
          ...gateDetour,
        ];
      });
    let l9Waypoint = 1,
      l9RouteLogged = false,
      l9BridgeRouteLogged = false;

    const watchAllies = async (e: Eyes) => {
      for (const a of e.allies) {
        const w = allyWatch.get(a.id) ?? { still: 0, hits: 0, backwards: 0, lastHp: a.hp, reported: new Set<string>() };
        allyWatch.set(a.id, w);
        const hit = a.hp < w.lastHp;
        w.lastHp = a.hp;
        const attacker = e.enemies.some(b => Math.hypot(b.x - a.x, b.z - a.z) < 1.6);
        w.still = attacker && !a.moving && !a.attacking ? w.still + 1 : 0;
        w.hits = w.still ? w.hits + (hit ? 1 : 0) : 0;
        // Only when it is really being hurt: the PO saw survivors hold still while zombies chew on them.
        if (w.still > 25 && w.hits >= 2 && !w.reported.has('still')) {
          w.reported.add('still');
          await issue(
            'P1',
            'ally-passive',
            `Ally ${a.kind}#${a.id} (${a.state}) stands still with an infected attacking it for ~4 s${hit ? ', losing health' : ''} (hp ${a.hp}/${a.max})`,
          );
        }
        if (a.corpse && a.hp >= a.max && !w.reported.has('dead-full')) {
          w.reported.add('dead-full');
          await issue('P2', 'ally-dead-full-health', `Ally ${a.kind}#${a.id} lies as a corpse but reports full health ${a.hp}/${a.max}`);
        }
        if (a.speed > 0.8) {
          const fx = Math.cos(a.yaw),
            fz = Math.sin(a.yaw),
            fx2 = Math.sin(a.yaw),
            fz2 = Math.cos(a.yaw),
            v = Math.hypot(a.vx, a.vz) || 1;
          // Yaw convention differs by system; count only when both conventions say backwards.
          const back = (fx * a.vx + fz * a.vz) / v < -0.7 && (fx2 * a.vx + fz2 * a.vz) / v < -0.7;
          w.backwards = back ? w.backwards + 1 : Math.max(0, w.backwards - 1);
          if (w.backwards > 20 && !w.reported.has('backwards')) {
            w.reported.add('backwards');
            await issue(
              'P1',
              'ally-backwards',
              `Ally ${a.kind}#${a.id} (${a.state}) moves opposite to its facing for ~3 s (speed ${a.speed.toFixed(1)} m/s)`,
            );
          }
        }
      }
      for (const b of e.enemies) {
        if (b.d > 10) continue;
        const w = enemyWatch.get(b.id) ?? { still: 0, reported: false };
        enemyWatch.set(b.id, w);
        w.still = !b.moving && !b.attacking && (b.state === 'chase' || b.state === 'attack') && b.d > 1.8 ? w.still + 1 : 0;
        if (w.still > 30 && !w.reported) {
          w.reported = true;
          await issue('P2', 'enemy-frozen', `Infected #${b.id} in state ${b.state} ${b.d.toFixed(1)} m away has not moved for ~5 s`);
        }
      }
    };

    // --- main loop ---
    let lastLevel: string | null = null,
      levelIndex = 0,
      lastPhase = '',
      idleScreens = 0,
      bootWall = Date.now(),
      lastSeenWall = Date.now();
    let manual = false,
      latestShot = 0,
      creditsVisibleAt = 0;
    const endingShots = new Set<string>();
    for (;;) {
      if (pageCrashed) throw new Error(`Playtest browser renderer crashed during ${run?.level ?? 'startup'}; session cannot continue`);
      if (pageClosed || page.isClosed())
        throw new Error(`Playtest browser page closed unexpectedly during ${run?.level ?? 'startup'}; session cannot continue`);
      let e: Eyes;
      try {
        e = await see();
        lastSeenWall = Date.now();
      } catch (error) {
        if (pageClosed || page.isClosed())
          throw new Error(`Playtest browser page closed unexpectedly during ${run?.level ?? 'startup'}: ${String(error)}`);
        if (pageCrashed || String(error).includes('Playtest observation timed out')) throw error;
        if (Date.now() - lastSeenWall > 15_000)
          throw new Error(`Playtest could not observe ${run?.level ?? 'startup'} for 15 s: ${String(error)}`);
        log({ seeError: String(error) });
        await hold(500);
        if (Date.now() - bootWall > 600_000 && !run) break;
        continue;
      }
      if (visibleOnly) {
        writeFileSync(join(o.out, 'latest.json'), JSON.stringify(e));
        if (Date.now() - latestShot > (manual ? 2000 : 10000)) {
          await page.screenshot({ path: join(o.out, 'latest.jpg'), type: 'jpeg', quality: 72 });
          latestShot = Date.now();
        }
        // Evidence only: capture the player-visible title and credits without input.
        if (e.level === 'L10' && e.ending) {
          const card = await page.evaluate(() => {
            const title = document.querySelector<HTMLElement>('[data-testid=epilogue-title]');
            const roll = document.querySelector<HTMLElement>('.credits-roll');
            return roll?.getClientRects().length
              ? { kind: 'credits', text: roll.innerText }
              : title?.getClientRects().length
                ? { kind: 'title', text: title.innerText }
                : null;
          });
          if (card) {
            if (card.kind === 'credits') creditsVisibleAt ||= Date.now();
            const key = card.kind === 'credits' && Date.now() - creditsVisibleAt >= 5000 ? 'credits-roll' : card.kind;
            if (!endingShots.has(key)) {
              endingShots.add(key);
              log({ visibleEndingCard: card, tick: e.tick });
              await capture(`L10-ending-${key}`);
            }
          }
        }
      }
      const control = process.env.PLAYTEST_CONTROL_FILE ?? join(o.out, 'control.json');
      if (control && existsSync(control)) {
        let command: {
          manual?: boolean;
          key?: string;
          keys?: string[];
          click?: [number, number];
          ms?: number;
          button?: string;
          capture?: string;
          resume?: boolean;
          combat?: boolean;
          pauseAfter?: boolean;
          skipObjective?: string;
        };
        try {
          command = JSON.parse(readFileSync(control, 'utf8'));
        } catch {
          await hold(50);
          continue;
        }
        unlinkSync(control);
        await page.bringToFront();
        await press([]);
        await releaseAim();
        if (command.manual !== undefined) manual = command.manual;
        if (command.skipObjective) {
          if (o.noSkip || !run || e.phase !== 'playing' || e.step !== command.skipObjective)
            throw new Error('Explicit continuation skip requires a matching playing objective and noSkip=false');
          await issue(
            'P0',
            'permitted-debug-continuation',
            `FAIL: explicitly permitted continuation of ${e.step} after the recorded real-input attempts; not a gameplay completion`,
          );
          run.skipped.push(e.step);
          run.assists++;
          assist('skip-step', { step: e.step, reason: 'user-permitted continuation after recorded failure' });
          await page.evaluate(id => window.__SS__!.cheats.completeObjective(id), e.step);
        }
        if (command.resume && (await page.getByTestId('resume-game').isVisible())) {
          await page.getByTestId('resume-game').click();
          // Re-establish a physical gameplay pointer after the menu click.
          await page.mouse.click(e.view.w / 2, e.view.h / 2);
        }
        if (command.key) await page.keyboard.press(command.key);
        if (command.button) await page.getByTestId(command.button).click();
        if (command.click) await walkTowardScreenPoint(...command.click);
        if (command.keys) {
          const until = Date.now() + Math.min(10000, command.ms ?? 1000);
          do {
            const view = command.combat ? await see() : null;
            const target = view?.enemies.find(b => b.drawn && b.d < (ranged.test(view.player?.current ?? '') ? 14 : 3.5));
            if (target) {
              const feet = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: target.x, z: target.z });
              await page.mouse.move(feet.x, feet.y);
            }
            await press([...command.keys, ...(target ? ['Space'] : [])]);
            await hold(Math.min(150, Math.max(1, until - Date.now())));
          } while (Date.now() < until);
          await press([]);
        }
        if (command.capture) await capture(command.capture);
        if (command.pauseAfter && !(await page.getByTestId('resume-game').isVisible())) await page.keyboard.press('Escape');
        log({ manualInput: command, level: e.level, tick: e.tick });
        continue;
      }
      if (manual && run && o.sampleSeconds !== undefined && Date.now() - wallStart >= o.sampleSeconds * 1000) manual = false;
      if (manual) {
        await press([]);
        await hold(200);
        continue;
      }
      if (run && shouldResumePause(e.menu, e.loading)) {
        await press([]);
        await releaseAim();
        await page.getByTestId('resume-game').click({ timeout: 5000 });
        log({ resumedVisiblePause: true, level: e.level, tick: e.tick });
        await hold(150);
        continue;
      }
      // Hitches: long frames during play only.
      const frames = await observeWithin(
        page.evaluate(n => (window as unknown as { __playtestFrames: LongFrame[] }).__playtestFrames.slice(n), frameCursor),
      );
      frameCursor += frames.length;
      // PLAYTEST_FORCE_DEATH_SECONDS=N: one death N sim seconds into the run, so the game's own retry (in-place restore, reused ids) is covered.
      const forceDeath = Number(process.env.PLAYTEST_FORCE_DEATH_SECONDS ?? 0);
      if (forceDeath > 0 && run && !forcedDeath && e.phase === 'playing' && (e.tick - tickStart) / 60 >= forceDeath) {
        forcedDeath = true;
        await page.evaluate(() => {
          const a = window.__SS__!;
          a.cheats.god(false);
          a.survivor.damage(100_000);
        });
        log({ forcedDeath: { tick: e.tick, level: e.level, checkpoint: e.checkpoint } });
      }
      // l4-weapon-litter: a view that throws every frame is logged once and the frame tail silently stops (P1, any increase).
      const failed = await observeWithin(
        page.evaluate(() => {
          const v = (window.__SCENE__ as unknown as { game?: Game } | undefined)?.game?.view;
          if (v) return { count: v.renderErrors, last: v.lastRenderError };
          const p = window.__SS__?.perf();
          return p ? { count: p.renderErrors, last: p.lastRenderError } : null;
        }),
      );
      if (failed && failed.count > renderErrorsSeen) {
        if (run) run.renderErrors = (run.renderErrors ?? 0) + failed.count - renderErrorsSeen;
        log({ renderErrors: failed, tick: e.tick, level: e.level });
        if (!renderErrorsSeen)
          await issue(
            'P1',
            'render-error',
            `Render update threw on ${failed.count} frame(s); the rest of the frame update is skipped while it repeats (last: ${failed.last.slice(0, 240)})`,
          );
        renderErrorsSeen = failed.count;
      }
      for (const frame of frames) {
        log({ frame });
        if (frame.playMs > 200 && frame.level && o.levels.includes(frame.level)) {
          log({ hitch: frame.playMs, rawFrameMs: frame.ms, tick: frame.tick, level: frame.level, x: frame.x, z: frame.z });
          if (frame.playMs > 500)
            await issue(
              frame.playMs > 2000 ? 'P1' : 'P2',
              'hitch',
              `Frame of ${Math.round(frame.playMs)} ms at tick ${frame.tick}`,
              false,
              frame,
            );
        }
      }
      if (run && !e.ending && o.sampleSeconds !== undefined && Date.now() - wallStart >= o.sampleSeconds * 1000) {
        await press([]);
        await releaseAim();
        run.wallSeconds = Math.round((Date.now() - wallStart) / 1000);
        run.simSeconds = Math.round((e.tick - tickStart) / 60);
        run.weaponsEnd = e.player?.weapons ?? [];
        run.attacks = await page.evaluate(() => ({
          ...(window as unknown as { __playtestAttacks: Record<string, number> }).__playtestAttacks,
        }));
        if (o.saveOnYield) {
          await page.keyboard.press('Escape');
          await page.getByTestId('pause-settings').click();
          await page.getByTestId('setting-quality').selectOption(o.quality);
          await page.getByTestId('settings-back').click();
          log({ productionResumeSave: await page.evaluate(() => window.__SS__!.campaign.state()?.levelResume?.current.tick) });
        }
        yielded = true;
        log({ checkpointYield: e.checkpoint, level: e.level, tick: e.tick, finished: run.finished });
        const file = await capture(`${e.level}-checkpoint-yield`);
        if (process.env.PLAYTEST_ACCEPTANCE_CAPTURES === '1')
          log({
            acceptancePhoto: {
              file,
              level: e.level,
              step: e.step,
              tick: e.tick,
              quality: o.quality,
              zoom: o.zoom,
              ...(await photoPresentation()),
              sampleEnd: true,
            },
          });
        break;
      }

      // The title screen loads L1 speculatively behind the menu: ignore levels outside the range until the first one starts.
      if (!run && e.level && !o.levels.includes(e.level)) {
        if (Date.now() - bootWall > 600_000) break;
        await hold(300);
        continue;
      }
      if (e.level && e.level !== lastLevel && e.phase && e.phase !== 'result') {
        if (lastLevel && run && !run.finished) {
          log({ handoverWithoutResult: lastLevel });
          await finishLevel({ ...e, level: lastLevel });
        }
        if (lastLevel && o.stopAfterLevel) {
          await press([]);
          if (e.loading || e.phase === 'briefing') {
            if (!e.loading && e.panel.button)
              await page
                .getByTestId('mission-button')
                .click({ timeout: 5000 })
                .catch(() => undefined);
            await hold(100);
            continue;
          }
          if (process.env.PLAYTEST_HANDOVER_AUDIT === '1')
            await page
              .waitForFunction('window.__playtestHandoverAudit?.some(s => !s.breached && !s.text.trim() && !s.pin && !s.marker)', null, {
                timeout: 2500,
              })
              .catch(() => undefined);
          if (lastLevel === 'L9' && e.level === 'L10') {
            await page.evaluate(async () => {
              const a = window.__SS__!;
              a.camera.follow();
              a.camera.zoom(1.5);
              await a.screenshotReady();
            });
            await capture('L9-L10-actual-handover-high-z1.5');
          }
          log({ handover: lastLevel, to: e.level, firstPlayableTick: e.tick, objective: e.objective });
          break;
        }
        lastLevel = e.level;
        levelIndex = o.levels.indexOf(e.level);
        if (levelIndex < 0) {
          log({ beyondRange: e.level });
          break;
        }
        await startLevel(e);
      }
      if (!run) {
        if (Date.now() - bootWall > 600_000) {
          await issue('P0', 'boot', 'No level started within 10 minutes of the menu click');
          break;
        }
        await hold(400);
        continue;
      }
      if (e.phase !== lastPhase) {
        log({ phase: e.phase, level: e.level, tick: e.tick, panel: e.panel });
        lastPhase = e.phase ?? '';
        idleScreens = 0;
      }

      if (e.level === 'L10' && e.phase === 'progression' && e.step === null) {
        const ending = await page.evaluate(() => {
          const m = window.__SS__!.missions.state()!;
          return {
            level: m.id,
            phase: m.phase,
            creditsFinished: !!m.states['credits-finished'],
            endingPhase: m.epilogue?.phase ?? null,
            completedLevels: window.__SS__!.campaign.state()?.completedLevels ?? 0,
          };
        });
        if (!campaignEndingComplete(ending) && campaignEndingWaiting(ending.endingPhase)) {
          // The scripted epilogue and credits are timed mission phases, not a
          // result screen that should be clicked through or reported as stuck.
          idleScreens = 0;
          await press([]);
          await releaseAim();
          await hold(200);
          continue;
        }
        assert.ok(campaignEndingComplete(ending), `L10 left play without completed credits: ${JSON.stringify(ending)}`);
        await press([]);
        await releaseAim();
        if (!run.finished) await finishLevel(e);
        log({ done: e.level, ending });
        break;
      }

      if (e.phase === 'briefing' || e.phase === 'retry' || e.phase === 'progression') {
        if (e.level === 'L10' && e.phase === 'progression' && e.ending) {
          idleScreens = 0;
          await press([]);
          await releaseAim();
          await hold(200);
          continue;
        }
        if (e.phase === 'retry' && lastDeathTick !== e.tick) {
          lastDeathTick = e.tick;
          run.deaths++;
          await issue('P3', 'retry', `Mission failed screen: ${e.panel.heading}`);
        }
        await press([]);
        await releaseAim();
        if (e.panel.button && !e.loading) {
          await page
            .getByTestId('mission-button')
            .click({ timeout: 5000 })
            .catch(() => undefined);
        }
        idleScreens++;
        if (idleScreens === 300) {
          await issue('P0', 'stuck-screen', `Stuck on the ${e.phase} screen for ~60 s (button ${e.panel.button})`);
          break;
        }
        await hold(200);
        continue;
      }
      if (e.phase === 'result') {
        await press([]);
        await releaseAim();
        if (!run.finished) await finishLevel(e);
        const last = levelIndex === o.levels.length - 1;
        if (last && o.levels.length > 0) {
          log({ done: e.level });
          if (!o.stopAfterLevel) break;
        }
        if (e.panel.button && !e.loading)
          await page
            .getByTestId('mission-button')
            .click({ timeout: 5000 })
            .catch(() => undefined);
        idleScreens++;
        if (idleScreens === 600) {
          await issue('P0', 'stuck-result', `Result screen did not hand over within ~2 min (button ${e.panel.button})`);
          break;
        }
        if (o.stopAfterLevel && idleScreens > 20 && !e.panel.button) {
          /* waiting for next level */
        }
        await hold(200);
        continue;
      }
      if (e.phase !== 'playing') {
        await press([]);
        await releaseAim();
        await hold(200);
        idleScreens++;
        if (idleScreens === 900) {
          await issue('P0', 'long-cinematic', `Phase ${e.phase} lasted ~3 min`);
          break;
        }
        continue;
      }

      // Direct-entry levels can report playing while their loading card still
      // owns input. Wait for it before sending the first wheel or movement input.
      if (e.loading) {
        await press([]);
        await releaseAim();
        await hold(200);
        continue;
      }

      // Playing.
      if (o.immortal) await page.evaluate(() => window.__SS__!.cheats.god(true));
      // Opt-in 1 Hz route trace (r9-l10pace): position plus on-screen living infected, for empty-stretch timing.
      if (process.env.PLAYTEST_ROUTE_TRACE === '1' && e.player && e.tick - lastTrace >= 60) {
        lastTrace = e.tick;
        log({
          routeTrace: {
            level: e.level,
            step: e.step,
            tick: e.tick,
            x: +e.player.x.toFixed(1),
            z: +e.player.z.toFixed(1),
            hp: Math.round(e.player.hp),
            enemies: e.enemies.length,
            nearest: e.enemies[0] ? +e.enemies[0].d.toFixed(1) : null,
          },
        });
      }
      if (e.tick - lastShot > Number(process.env.PLAYTEST_SHOT_SECONDS ?? 45) * 60) {
        lastShot = e.tick;
        await capture(`${e.level}-t${e.tick}`);
      }
      if (!zoomed) {
        await page.evaluate(q => window.__SS__!.settings.set({ quality: q }), o.quality);
        const quality = await page.evaluate(() => window.__SS__!.getState().render.quality);
        if (e.level === 'L6' && process.env.PLAYTEST_L6_HOLD_AUDIT === '1')
          await page.evaluate(() => {
            const audit = (window as unknown as { __l6HoldAudit: Record<string, unknown> }).__l6HoldAudit;
            audit.loadedPerf = structuredClone(window.__SS__!.perf());
          });
        assert.equal(quality, o.quality, `Playtest requested ${o.quality} but ${e.level} rendered ${quality}`);
        log({ quality, level: e.level, tick: e.tick });
        if (e.level === 'L6')
          assertRenderedBodies(await page.evaluate(() => window.__SS__!.crowdFigures().map(f => ({ drawn: f.drawn, joints: !!f.joints }))));
        // Rack check at the first playing tick (the briefing can still show the previous rack).
        run.weaponsStart = e.player?.weapons ?? [];
        const lost = (prevWeapons ?? []).filter(w => !run!.weaponsStart.includes(w) && !/fists|kick|unarmed/.test(w));
        if (lost.length)
          await issue(
            'P1',
            'lost-weapon',
            `Carried ${lost.join(', ')} at the end of the previous level, not in the rack when ${e.level} starts (rack: ${run.weaponsStart.join(', ')})`,
          );
      }
      if (!zoomed) {
        if (o.weapon && e.player?.weapons.includes(o.weapon) && e.player.current !== o.weapon) {
          const shortcut = weaponKey(o.weapon);
          assert.ok(shortcut, `No weapon shortcut for ${o.weapon}`);
          await press([]);
          await releaseAim();
          if (e.driving) {
            // L9 starts inside the APC, where the UI locks weapon shortcuts. This
            // explicit diagnostic option selects a carried slot without changing the arsenal.
            await page.evaluate(key => {
              const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
              w.systems.combat!.runner.loadout.input(
                {
                  move: { x: 0, z: 0 },
                  aim: null,
                  aimSource: null,
                  left: { down: false, held: false, up: false },
                  right: { down: false, held: false, up: false },
                  selector: 0,
                  interact: false,
                  pause: false,
                  selectedWeaponKey: key,
                },
                w.tick,
              );
            }, shortcut);
            log({ assist: 'requested starting weapon while driving', weapon: o.weapon, level: e.level });
          } else await page.keyboard.press(`Digit${shortcut === 10 ? 0 : shortcut}`);
          await hold(300);
          const selected = await page.evaluate(() => {
            const w = window.__SS__!.getEntity(1)!.weapons!;
            return w[w.selectedSide].rack[w[w.selectedSide].index]?.id;
          });
          assert.equal(selected, o.weapon, 'requested carried weapon selected');
          log({ selectedCarriedWeapon: o.weapon, level: e.level, tick: e.tick });
        }
        // Wheel notches change radius by exp(.14). With the launcher the nearest
        // notch can miss 1.5 by > .02 and retries oscillate forever. Set this QA
        // framing explicitly through the camera API, using the equipped weapon's limits.
        const { camera, requestedZoom } = await page.evaluate(
          ({ requested, strict }) => {
            const a = window.__SS__!,
              limits = a.getState().render.camera.zoomLimits;
            const requestedZoom = Math.max(limits[0], Math.min(limits[1], requested));
            if (!strict) a.camera.zoom(requestedZoom);
            return { camera: a.getState().render.camera, requestedZoom };
          },
          { requested: o.zoom, strict: visibleOnly },
        );
        if (!visibleOnly)
          assert.ok(
            !needsZoomInput(camera.targetZoom, requestedZoom),
            `Requested zoom ${requestedZoom}, observed target ${camera.targetZoom} (allowed ${camera.zoomLimits.join('–')}) in ${e.level}`,
          );
        zoomed = true;
        log({ zoom: camera.zoom, targetZoom: camera.targetZoom, level: e.level });
      }
      if (e.level === 'L5' && e.step === 'emerge' && !e.player?.weapons.includes('weapon.shotgun')) {
        const shotgun = e.weaponPickups?.find(pickup => pickup.action === 'weapon.shotgun');
        if (shotgun) {
          log({ approachVisibleWeapon: shotgun.action, tick: e.tick });
          await walkTowardScreenPoint(shotgun.screen.x, shotgun.screen.y);
          await hold(200);
          continue;
        }
      }
      const key = `${e.step}|${e.completed}|${e.checkpoint}|${e.objective
        .replace(/ · [\d.]+\s?m\b/g, '')
        .replace(/ · \d+:\d\d/g, '')
        .replace(/\d+\/\d+ ?s\b/g, '#')}`;
      if (key !== lastProgress.key) {
        if (lastProgress.key) log({ progress: key, tick: e.tick, after: Math.round((e.tick - lastProgress.tick) / 60) });
        // Diagnostic evidence only: this snapshot never supplies a movement or combat decision.
        if (e.level === 'L6')
          log({
            l6Observation: await page.evaluate(() => {
              const a = window.__SS__!,
                m = a.missions.state()!,
                s = m.l6!;
              const p = a.getEntity(1)!;
              return {
                tick: a.tick(),
                deaths: m.stats.deaths,
                player: { transform: p.transform, health: p.health },
                leaderX: s.leaderX,
                tailX: s.tailX,
                paused: s.paused,
                waitFor: s.waitFor,
                gates: s.gates,
                survivors: s.survivors.map(r => ({ ...r, transform: a.getEntity(r.id)?.transform })),
              };
            }),
          });
        lastProgress = { key, tick: e.tick, wall: Date.now(), best: e.distance ?? Infinity };
        assistMode = false;
        unstickDir = 0;
        navAssist = false;
        navUntil = 0;
        navEpisodes = 0;
        lastPos = { x: e.player?.x ?? 0, z: e.player?.z ?? 0, wall: Date.now() };
        if (e.step && !run.steps.some(s => s.id === e.step)) {
          ring = await markerRing();
          ringKey = `${e.step}|${e.marker?.anchor}`;
          await hold(300);
          run.steps.push({
            id: e.step,
            text: e.objective,
            tick: e.tick,
            marker: {
              anchor: e.marker?.anchor ?? null,
              ring,
              drawn: await drawnRing(),
              playerY: e.player?.y,
              pinVisible:
                (await page
                  .getByTestId('minimap-objective')
                  .isVisible()
                  .catch(() => false)) ||
                (await page
                  .getByTestId(`mission-pin-${e.step}`)
                  .isVisible()
                  .catch(() => false)),
            },
          });
          if (visibleOnly || process.env.PLAYTEST_SOFTLOCK_AUDIT === '1') await capture(`${e.level}-step-${e.step}`);
        }
        if (stuckLogged.size) bootWall = Date.now();
      }
      if (Date.now() - lastRingRead > 2000 && !(e.marker === null || !e.marker.visible)) {
        lastRingRead = Date.now();
        const r = await markerRing();
        if (r) ring = r;
      }
      if (`${e.step}|${e.marker?.anchor}` !== ringKey) {
        ring = await markerRing();
        ringKey = `${e.step}|${e.marker?.anchor}`;
        log({ marker: e.marker?.anchor, ring });
      }
      if (e.level === 'L10' && e.step === 'hold' && ring) cureConsole = { x: ring.x, z: ring.z };
      if (e.level === 'L10' && ['mega', 'release'].includes(e.step ?? '') && !cureConsole) {
        const console = await page.evaluate(
          () => (window.__SCENE__ as unknown as { game: Game }).game.world.systems.missions!.def.anchors['cure-console'],
        );
        cureConsole = { x: console.x, z: console.z };
        run.assists++;
        assist('L10 remembered arena landmark after resume', { ...cureConsole, input: 'physical WASD; read-only map landmark' });
      }
      if (e.level === 'L6') {
        if (/help the injured survivor/.test(e.objective)) {
          fetchHint = await markerRing();
          escort = null;
        } else if (/Bring the injured survivor/.test(e.objective) && !escort && fetchHint) {
          const hint = fetchHint;
          const seen = e.allies
            .filter(b => b.drawn && b.hp > 0 && !b.corpse && b.kind !== 'companion')
            .sort((a, b) => Math.hypot(a.x - hint.x, a.z - hint.z) - Math.hypot(b.x - hint.x, b.z - hint.z))[0];
          if (seen && Math.hypot(seen.x - hint.x, seen.z - hint.z) < 6) {
            escort = { id: seen.id, x: seen.x, z: seen.z };
            log({ escortSeen: escort, tick: e.tick });
          }
        } else if (e.step !== 'retreat' || /^(Cover the retreat|The group waits: cover the rear)/.test(e.objective)) escort = null;
        const seen = escort && e.allies.find(b => b.id === escort!.id && b.drawn && b.hp > 0 && !b.corpse);
        if (seen && escort) {
          escort.x = seen.x;
          escort.z = seen.z;
        }
      }
      if (e.level === 'L5' && e.step === 'look' && e.player) {
        if (l5SearchStop?.key.startsWith('explore:') && e.cue && !searchedL5Places.has(`heard:${e.cue.x}:${e.cue.z}`)) l5SearchStop = null;
        // Trilaterate the hiding place from the HUD distance read along the walk (visible numbers + own position only).
        const lastSample = hudSamples.at(-1);
        if (e.distance !== null && e.distance !== undefined) {
          if (lastSample && Math.hypot(e.player.x - lastSample.x, e.player.z - lastSample.z) > 25) hudSamples = [];
          const prev = hudSamples.at(-1);
          if (prev && Math.abs(e.distance - prev.d) > Math.hypot(e.player.x - prev.x, e.player.z - prev.z) + 3) hudSamples = []; // the nearest target changed
          if (!hudSamples.length || Math.hypot(e.player.x - hudSamples.at(-1)!.x, e.player.z - hudSamples.at(-1)!.z) >= 3)
            hudSamples.push({ x: e.player.x, z: e.player.z, d: e.distance });
          if (hudSamples.length > 10) hudSamples.shift();
        }
        let hudGuess: { x: number; z: number; key: string } | null = null;
        if (hudSamples.length >= 3 && (e.distance ?? 99) <= 30) {
          let best: { x: number; z: number; err: number } | null = null;
          for (let gx = e.player.x - 32; gx <= e.player.x + 32; gx += 1)
            for (let gz = e.player.z - 32; gz <= e.player.z + 32; gz += 1) {
              let err = 0;
              for (const q of hudSamples) err += (Math.hypot(gx - q.x, gz - q.z) - q.d) ** 2;
              err /= hudSamples.length;
              if (
                !best ||
                err < best.err - 1e-6 ||
                (Math.abs(err - best.err) <= 1e-6 &&
                  Math.hypot(gx - e.player.x, gz - e.player.z) < Math.hypot(best.x - e.player.x, best.z - e.player.z))
              )
                best = { x: gx, z: gz, err };
            }
          const key = best && `hud:${Math.round(best.x / 3)}:${Math.round(best.z / 3)}`;
          if (best && best.err < 4 && !searchedL5Places.has(key!)) hudGuess = { x: best.x, z: best.z, key: key! };
        }
        if (hudGuess && l5SearchStop?.key.startsWith('explore:')) l5SearchStop = null;
        if (
          hudGuess &&
          l5SearchStop?.key.startsWith('hud:') &&
          l5SearchStop.key !== hudGuess.key &&
          Math.hypot(hudGuess.x - l5SearchStop.x, hudGuess.z - l5SearchStop.z) > 6
        )
          l5SearchStop = null;
        if (!l5SearchStop) {
          // Keep a heard, visible minimap cue after its short sound ping fades.
          // Otherwise every new decision loses the destination mid-approach.
          const cueKey = e.cue && `heard:${e.cue.x}:${e.cue.z}`;
          const next: { key: string; ringAt: readonly number[]; place: string } | undefined =
            plannedL5Search && l5Order
              ? l5Survivors.filter(s => !searchedL5Places.has(s.key)).sort((a, b) => l5Order.indexOf(a.key) - l5Order.indexOf(b.key))[0]
              : e.cue && cueKey && !searchedL5Places.has(cueKey)
                ? { key: cueKey, ringAt: [e.cue.x, e.cue.z], place: e.cue.text }
                : hudGuess
                  ? { key: hudGuess.key, ringAt: [hudGuess.x, hudGuess.z], place: 'HUD distance trilateration' }
                  : plannedL5Search
                    ? l5Survivors
                        .filter(s => !searchedL5Places.has(s.key))
                        .sort(
                          (a, b) =>
                            Math.hypot(a.ringAt[0] - e.player!.x, a.ringAt[1] - e.player!.z) -
                            Math.hypot(b.ringAt[0] - e.player!.x, b.ringAt[1] - e.player!.z),
                        )[0]
                    : l5SearchStreets
                        .filter(s => !searchedL5Places.has(s.key))
                        .sort(
                          (a, b) =>
                            Math.hypot(a.ringAt[0] - e.player!.x, a.ringAt[1] - e.player!.z) -
                            Math.hypot(b.ringAt[0] - e.player!.x, b.ringAt[1] - e.player!.z),
                        )[0];
          if (next) {
            l5SearchStop = { key: next.key, x: next.ringAt[0], z: next.ringAt[1] };
            if (next.key.startsWith('explore:') || next.key.startsWith('hud:')) {
              // Public map intersections can be covered by a wreck. Exploration
              // stops at the reachable street beside it; a heard survivor cue
              // keeps its exact authored discovery destination.
              const requested = { x: l5SearchStop.x, z: l5SearchStop.z };
              const reachable = await page.evaluate(
                ({ player, goal }) => {
                  const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
                    radius = w.entities.get(1)!.combat!.radius;
                  const nav = w?.systems.infected!.nav.forPlayer(radius).withClearance(radius),
                    path: number[] = [];
                  const from = nav.nearestCell(player.x, player.z, radius);
                  if (!nav.reachPath(from, goal, path, Infinity)) return null;
                  const cell = path.at(-1) ?? from;
                  return cell >= 0 ? { x: nav.x(cell), z: nav.z(cell) } : null;
                },
                { player: e.player, goal: requested },
              );
              if (!reachable) {
                searchedL5Places.add(next.key);
                l5SearchStop = null;
                log({ unreachableStreetExploration: requested, tick: e.tick });
                continue;
              }
              if (Math.hypot(reachable.x - requested.x, reachable.z - requested.z) > 0.5) {
                run.assists++;
                assist('reachable public street exploration', {
                  requested,
                  reachable,
                  input: 'physical WASD/mouse; read-only cloned street navigation',
                });
              }
              Object.assign(l5SearchStop, reachable);
            }
            l5SearchFound = Number(/Survivors found (\d+)\/5/.exec(e.tracker)?.[1] ?? 0);
            if (next.key.startsWith('heard:')) log({ heardL5Cue: { text: next.place, destination: l5SearchStop }, tick: e.tick });
            else if (next.key.startsWith('hud:'))
              log({ l5HudSearch: l5SearchStop, samples: hudSamples.length, d: e.distance, tick: e.tick });
            else if (next.key.startsWith('explore:')) log({ l5StreetExploration: l5SearchStop, tick: e.tick });
            else {
              run.assists++;
              assist('planned L5 map search', {
                place: next.place,
                destination: l5SearchStop,
                input: 'physical WASD + mouse/E; static authored map, no hidden survivor-state reads or world writes',
              });
            }
          }
        }
        if (l5SearchStop) {
          ring = { ...l5SearchStop, y: 0 };
          // D2: the burning street fires (hazard.fire, 30-35 per tick window) killed the courier 30 times on the plaza route; a player sees the
          // flames and steps round them: aim at a point beside a fire that sits on the straight line to the destination.
          for (const f of l5Fires) {
            const vx = ring.x - e.player.x,
              vz = ring.z - e.player.z,
              len = Math.hypot(vx, vz) || 1,
              t = Math.max(0, Math.min(1, ((f.at[0] - e.player.x) * vx + (f.at[1] - e.player.z) * vz) / (len * len)));
            const off = Math.hypot(e.player.x + vx * t - f.at[0], e.player.z + vz * t - f.at[1]);
            if (
              !f.deep &&
              off < f.r + 2.4 &&
              Math.hypot(f.at[0] - e.player.x, f.at[1] - e.player.z) < 12 &&
              Math.hypot(f.at[0] - ring.x, f.at[1] - ring.z) > f.r + 3
            ) {
              const nx = -vz / len,
                nz = vx / len,
                side = (f.at[0] - e.player.x) * nx + (f.at[1] - e.player.z) * nz > 0 ? -1 : 1;
              ring = { x: f.at[0] + nx * side * (f.r + 3.4), z: f.at[1] + nz * side * (f.r + 3.4), y: 0 };
              if (e.tick % 120 < 4) log({ l5FireDetour: f.at, via: ring, tick: e.tick });
              break;
            }
          }
          if (Number(/Survivors found (\d+)\/5/.exec(e.tracker)?.[1] ?? 0) > l5SearchFound) {
            searchedL5Places.add(l5SearchStop.key);
            l5SearchStop = null;
            l5SearchArrived = 0;
            await press([]);
            continue;
          }
          if (Math.hypot(e.player.x - l5SearchStop.x, e.player.z - l5SearchStop.z) < 2) {
            if (l5SearchStop.key.startsWith('explore:')) {
              searchedL5Places.add(l5SearchStop.key);
              l5SearchStop = null;
              await press([]);
              continue;
            }
            if (!l5SearchArrived) {
              l5SearchArrived = Date.now();
              await releaseAim();
              await press(['KeyE']);
              await hold(250);
              await press([]);
            }
            // The native reveal accepts standing by the door for one second.
            // Revisited places after checkpoint resume may already be empty.
            if (Date.now() - l5SearchArrived >= 1800) {
              searchedL5Places.add(l5SearchStop.key);
              l5SearchStop = null;
              l5SearchArrived = 0;
              await press([]);
              continue;
            }
          } else l5SearchArrived = 0;
        }
      }
      const observed = visibleProgress.update({
        context: `${e.level}|${e.step}|${e.checkpoint}|${run.deaths}`,
        text: e.tracker || e.objective,
        distance: e.distance,
        player: e.player,
        marker: ring,
        enemies: e.enemies.filter(body => body.drawn),
        megaBand: e.level === 'L10' && e.step === 'mega' ? e.megaBand : null,
        tick: e.tick,
        nowMs: Date.now(),
      });
      if (observed.reason) {
        lastProgress.tick = e.tick;
        lastProgress.wall = Date.now();
        lastProgress.best = e.distance ?? Infinity;
        log({
          visibleProgress: {
            tick: e.tick,
            text: e.objective,
            distance: e.distance,
            player: e.player ? { x: e.player.x, z: e.player.z } : null,
            marker: ring,
            reason: observed.reason,
          },
        });
      }
      if (Date.now() - lastObservation >= 1000) {
        lastObservation = Date.now();
        log({
          observation: {
            tick: e.tick,
            step: e.step,
            checkpoint: e.checkpoint,
            menu: e.menu,
            text: e.objective,
            player: e.player ? { x: e.player.x, z: e.player.z, hp: e.player.hp, weapon: e.player.current } : null,
            driving: e.driving,
            enemies: e.enemies.map(b => ({ id: b.id, d: b.d, hp: b.hp, max: b.max, drawn: b.drawn, x: b.x, z: b.z })),
            ...(e.level === 'L6'
              ? {
                  allies: e.allies
                    .filter(b => b.drawn && b.hp > 0 && !b.corpse)
                    .map(b => ({ id: b.id, x: b.x, z: b.z, hp: b.hp, kind: b.kind })),
                }
              : {}),
            marker: ring,
            noProgressSeconds: observed.seconds,
          },
        });
        // r5-l7: read-only roster audit (following/dead/turned/boarded and the HUD follower alarm) for survivor-loss counts.
        if (e.level === 'L7' && process.env.PLAYTEST_L7_ROSTER_AUDIT === '1')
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
        // Read-only L9 evacuation census for delayed handovers. It samples the
        // survivor's ordinary combat/route state without steering or mutating it.
        if (e.level === 'L9' && process.env.PLAYTEST_L9_EVAC_AUDIT === '1')
          log({
            l9EvacuationObserver: await page
              .evaluate(defendTicks => {
                const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
                  l9 = l9Of(w?.systems.missions),
                  s = l9?.driving.state;
                if (!l9 || !s) return null;
                const auditWindow = window as unknown as {
                  __l9GrabAudit?: {
                    world: unknown;
                    samples: { tick: number; id: number; entered: number; attacker: number }[];
                    maxAgeTicks: number;
                  };
                };
                if (auditWindow.__l9GrabAudit?.world !== w) {
                  const audit = (auditWindow.__l9GrabAudit = {
                    world: w,
                    samples: [] as { tick: number; id: number; entered: number; attacker: number }[],
                    maxAgeTicks: 0,
                  });
                  w.events.on('sim.tick', () => {
                    if (s.evacuationAt === null || w.tick < s.evacuationAt + defendTicks || s.evacuationDone) return;
                    for (const id of s.roster) {
                      const c = w.entities.get(id)?.civilian;
                      if (id === s.samId || c?.state !== 'grabbed') continue;
                      audit.maxAgeTicks = Math.max(audit.maxAgeTicks, w.tick - c.entered);
                      if (audit.samples.length < 12000) audit.samples.push({ tick: w.tick, id, entered: c.entered, attacker: c.attacker });
                    }
                  });
                }
                const defenseCompleteAt = s.evacuationAt === null ? null : s.evacuationAt + defendTicks;
                const defenseComplete = defenseCompleteAt !== null && w.tick >= defenseCompleteAt;
                const census = s.roster
                  .filter(id => id !== s.samId)
                  .map(id => {
                    const a = w.entities.get(id);
                    return {
                      id,
                      key: a?.civilian?.survivor?.key ?? null,
                      alive: !!a && a.health.current > 0 && !a.infected && !a.infection,
                      hp: a?.health.current ?? null,
                      infected: !!a?.infected || !!a?.infection,
                      evacuated: s.evacuated.includes(id),
                      aboard:
                        !!a?.passengerOf ||
                        s.trucks.some(truckId =>
                          w.entities
                            .get(truckId)
                            ?.vehicle?.passengers?.some(passenger => passenger.id === id && passenger.phase === 'seated'),
                        ),
                      state: a?.civilian?.state ?? null,
                    };
                  });
                return {
                  grabAudit: { maxAgeTicks: auditWindow.__l9GrabAudit!.maxAgeTicks, samples: auditWindow.__l9GrabAudit!.samples },
                  tick: w.tick,
                  phase: l9.state.phase,
                  evacuationAt: s.evacuationAt,
                  defenseCompleteAt,
                  defenseComplete,
                  evacuationDone: s.evacuationDone,
                  evacuated: [...s.evacuated],
                  evacuating: [...s.evacuating],
                  truckEntering: { ...s.walk?.entering },
                  infected: w?.systems
                    .infected!.active.filter(
                      a =>
                        a.health.current > 0 &&
                        Math.hypot(a.transform.x - w.entities.get(1)!.transform.x, a.transform.z - w.entities.get(1)!.transform.z) < 15,
                    )
                    .map(a => ({
                      id: a.id,
                      archetype: a.archetype,
                      hp: a.health.current,
                      at: { ...a.transform },
                      state: a.infected!.state,
                      attachedTo: a.attachedTo,
                      motion: a.motion,
                      targetId: a.infected!.heardTargetId,
                      scripted: a.infected!.scripted,
                      goal: a.infected!.goal,
                      pathIndex: a.infected!.pathIndex,
                      pathLength: a.infected!.path.length,
                      special: a.infected!.specialAttack,
                      vehicleContact: w.entities.get(l9.state.carId)?.vehicle?.apcContacts?.infected[a.id],
                    })),
                  census,
                  survivors: s.roster
                    .filter(id => id !== s.samId)
                    .map(id => {
                      const a = w.entities.get(id)!;
                      return {
                        id,
                        key: a.civilian?.survivor?.key,
                        hp: a.health.current,
                        infected: !!a.infected || !!a.infection,
                        hidden: a.hidden,
                        at: { x: a.transform.x, z: a.transform.z },
                        passengerOf: a.passengerOf,
                        state: a.civilian?.state,
                        stateEnteredAt: a.civilian?.entered,
                        grabAgeTicks: a.civilian?.state === 'grabbed' ? w.tick - a.civilian.entered : null,
                        attacker: a.civilian?.attacker,
                        knockedUntil: a.civilian?.knockedUntil,
                        routeGoal: a.civilian?.goal,
                        routeIndex: a.civilian?.pathIndex,
                        routeLength: a.civilian?.path.length,
                        nearestTruck: s.trucks
                          .map(truck => {
                            const t = w.entities.get(truck)!;
                            return { id: truck, d: Math.hypot(t.transform.x - a.transform.x, t.transform.z - a.transform.z) };
                          })
                          .sort((x, y) => x.d - y.d)[0],
                      };
                    }),
                  guards: s.soldiers
                    .filter(id => id !== s.samId)
                    .map(id => {
                      const a = w.entities.get(id)!;
                      return { id, hp: a.health.current, at: { x: a.transform.x, z: a.transform.z }, attacker: a.civilian?.attacker };
                    }),
                };
              }, l9Course.evacuation.defendTicks)
              .catch(() => null),
          });
        if (e.level === 'L5' && process.env.PLAYTEST_METRO_AUDIT === '1') {
          const metro = await page.evaluate(() => {
            const g = (window.__SCENE__ as unknown as { game: Game }).game,
              w = g.world,
              s = w.systems.missions!.state.l5!;
            const audit = window as unknown as { __metroTicks?: unknown[] };
            if (!audit.__metroTicks) {
              audit.__metroTicks = [];
              const mission = w.systems.missions!;
              w.events.on(
                'sim.tick',
                () => {
                  if (w.systems.missions !== mission || !s.metroAt) return;
                  const door = mission.def.anchors['l5-metro-shutter'];
                  audit.__metroTicks!.push({
                    tick: w.tick,
                    metroAt: s.metroAt,
                    shutterAt: s.shutterAt,
                    doneAt: s.doneAt,
                    phase: s.phase,
                    gateOpen: mission.state.gates['l5-metro-shutter'],
                    player: { ...w.entities.get(1)!.transform },
                    companion: [...w.entities.iterate()]
                      .filter(e => e.companion)
                      .map(e => ({
                        transform: { ...e.transform },
                        hidden: e.hidden,
                        state: structuredClone(e.companion),
                        locomotion: structuredClone(e.locomotion),
                      })),
                    survivors: s.survivors.map(r => {
                      const e = w.entities.get(r.id);
                      return {
                        key: r.key,
                        status: r.status,
                        transform: e && { ...e.transform },
                        inside: !!e && l5Of(mission)!.insideStation(e.transform) && e.transform.z < door.z - 1,
                      };
                    }),
                  });
                },
                100,
              );
            }
            return {
              tick: w.tick,
              phase: s.phase,
              metroAt: s.metroAt,
              shutterAt: s.shutterAt,
              text: l5Of(w.systems.missions!)!.metroStatus(),
              input: { effective: w.inputFrame, device: w.deviceInput },
              player: { ...w.entities.get(1)!.transform },
              companion: [...w.entities.iterate()]
                .filter(actor => actor.companion)
                .map(actor => ({ transform: { ...actor.transform }, companion: actor.companion })),
              survivors: s.survivors.map(r => {
                const actor = w.entities.get(r.id)!;
                return {
                  key: r.key,
                  status: r.status,
                  transform: { ...actor.transform },
                  ingress: l5Of(w.systems.missions!)!.ingress(actor),
                  civilian: actor.civilian,
                  locomotion: actor.locomotion,
                };
              }),
            };
          });
          log({ metro });
          const shot = metro.shutterAt ? 'closed' : metro.metroAt ? (metro.tick - metro.metroAt >= 600 ? 'waiting-10s' : 'arrival') : null;
          if (shot && !metroShots.has(shot)) {
            metroShots.add(shot);
            await capture(`metro-${shot}`);
          }
        }
        if (e.level === 'L4' || process.env.PLAYTEST_COMBAT_AUDIT === '1' || process.env.PLAYTEST_COMPANION_TRACE === '1') {
          const damage = await page.evaluate(() => {
            const observation = window as unknown as { __playtestDamage?: unknown[] };
            return observation.__playtestDamage?.splice(0) ?? [];
          });
          if (damage.length) log({ damage });
          const controls = await page.evaluate(() => {
            const g = (window.__SCENE__ as unknown as { game: import('../../src/game/Game').Game }).game;
            const p = g.world.entities.get(1)!;
            const runner = g.world.systems.combat!.runner,
              side = runner.loadout.state.selectedSide,
              slot = runner.loadout.current(side);
            return {
              focus: document.activeElement?.tagName,
              focusElement: document.activeElement?.outerHTML.slice(0, 800),
              centreElement: document.elementFromPoint(640, 360)?.outerHTML.slice(0, 800),
              device: g.world.deviceInput,
              pointer: { held: g.input.pointer.isHeld(0), valid: g.input.pointer.valid },
              keyboard: [...g.input.keyboard.pressed],
              pendingAdmission: p.pendingAdmission,
              storyLock: g.world.storyLock,
              inspection: g.inspect?.enabled,
              frame: g.world.inputFrame,
              staggerUntil: p.combat?.staggerUntil,
              attacks: (window as unknown as { __playtestAttacks: Record<string, number> }).__playtestAttacks,
              selected: side,
              slot,
              definition: runner.loadout.definition(slot.id),
              gunReady: runner.gunReady,
              intent: g.world.controls.snapshot(),
            };
          });
          log({
            controls: {
              tick: e.tick,
              keys: [...keysDown],
              visible: e.enemies.slice(0, 6).map(b => ({ id: b.id, d: b.d, archetype: b.archetype })),
              ...controls,
            },
          });
        }
      }
      if (e.distance !== null && e.distance < lastProgress.best - 2) {
        lastProgress.best = e.distance;
        lastProgress.wall = Date.now();
      }
      const stuckSim = observed.seconds,
        stuckWall = observed.seconds;
      run.maxNoProgressSeconds = Math.max(run.maxNoProgressSeconds, observed.seconds);
      if (e.player && e.player.hp < lastHp && e.player.hp <= 0) {
        run.deaths++;
        // Automatic checkpoint respawns release the game's device state too.
        // Keep the driver's held-key cache synchronized with that release.
        await press([]);
        await releaseAim();
        log({ releasedInputAfterDeath: e.tick, level: e.level });
      }
      if (e.player && e.player.hp <= 0) {
        await releaseAim();
        await press([]);
        lastHp = 0;
        await hold(120);
        continue;
      }
      lastHp = e.player?.hp ?? 0;
      await watchAllies(e);
      if (process.env.PLAYTEST_L5_GUARD_FIRST === '1' && !l5GuardDone && e.level === 'L5' && e.player) {
        const guard = await page.evaluate(() => {
          const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
          const row = w.systems.missions?.state.l5?.survivors.filter(r => r.foundAt > 0).sort((a, b) => a.foundAt - b.foundAt)[0];
          const actor = row && w.entities.get(row.id);
          return row && actor
            ? {
                tick: w.tick,
                foundAt: row.foundAt,
                id: row.id,
                status: row.status,
                hp: actor.health.current,
                at: { ...actor.transform },
                playerHp: w.entities.get(1)!.health.current,
                deaths: w.systems.missions!.state.stats.deaths,
                god: w.systems.combat!.damage.god,
              }
            : null;
        });
        if (guard) {
          if (!l5GuardStarted) {
            l5GuardStarted = true;
            log({
              l5GuardStart: guard,
              policy: 'Stay within five metres for 30 sim seconds and use ordinary mouse fire; physical input only',
            });
            await capture('l5-guard-start');
          }
          if (guard.tick >= guard.foundAt + 1800 || guard.hp <= 0 || guard.status !== 'following') {
            l5GuardDone = true;
            log({ l5GuardResult: guard, protectedSeconds: (guard.tick - guard.foundAt) / 60 });
            await capture('l5-guard-result');
          } else {
            if (Math.hypot(guard.at.x - e.player.x, guard.at.z - e.player.z) > 5) {
              const point = await page.evaluate(at => window.__SS__!.input.project(at, 'player'), guard.at);
              await press(wasdToward(e, point.x, point.y));
            } else {
              const engaged = await fight(e);
              await press([]);
              if (!engaged) await releaseAim();
            }
            await hold(120);
            continue;
          }
        }
      }
      // Retry qualification: walk into a visible attack and withhold attacks
      // until one ordinary mortal death, then resume the normal input policy.
      if (l6DeathExercise && e.level === 'L6' && e.player && (e.step === 'stop' || e.step === 'retreat')) {
        const deaths = await page.evaluate(() => window.__SS__!.missions.state()!.stats.deaths);
        if (deaths === 0) {
          await releaseAim();
          const threat = e.enemies.find(body => body.drawn && body.hp > 0 && !body.corpse);
          await press(threat && threat.d > 1.3 ? wasdToward(e, threat.screen.x, threat.screen.y) : []);
          log({ fixture: 'mortal-death-by-input', tick: e.tick, hp: e.player.hp, target: threat?.id });
          await hold(250);
          continue;
        }
        l6DeathExercise = false;
        log({ fixture: 'mortal-death-by-input-complete', tick: e.tick, deaths });
      }

      if (l10DeathExercise && e.level === 'L10' && e.player && e.step === 'mega') {
        const deaths = await page.evaluate(() => window.__SS__!.missions.state()!.stats.deaths);
        if (deaths === 0) {
          if (!l10Mortal) {
            await page.evaluate(() => window.__SS__!.cheats.god(false));
            l10Mortal = true;
          }
          await releaseAim();
          const threat = e.enemies.find(body => body.drawn && body.hp > 0 && !body.corpse);
          await press(threat && threat.d > 1.3 ? wasdToward(e, threat.screen.x, threat.screen.y) : []);
          log({ fixture: 'l10-mortal-checkpoint-death', tick: e.tick, hp: e.player.hp, target: threat?.id });
          await hold(250);
          continue;
        }
        l10DeathExercise = false;
        await page.evaluate(() => window.__SS__!.cheats.god(true));
        log({ fixture: 'l10-mortal-checkpoint-restored', tick: e.tick, deaths, player: e.player });
      }

      if (l10PullAway && e.level === 'L10' && e.step === 'mega' && e.player && cureConsole) {
        const goal = { x: cureConsole.x - 110, z: cureConsole.z, y: e.player.y };
        await releaseAim();
        if (Math.hypot(e.player.x - goal.x, e.player.z - goal.z) < 3) {
          l10PullAway = false;
          await press([]);
          log({ fixture: 'l10-arena-pull-complete', tick: e.tick, player: e.player, goal });
        } else {
          const screen = await page.evaluate(
            ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
            { p: e.player, goal },
          );
          await press(markerWalkKeys(screen[1].x - screen[0].x, screen[1].y - screen[0].y, (stairFrame++ % 12) / 12));
        }
        await hold(150);
        continue;
      }
      const watchingEnding = e.level === 'L10' && (e.ending || /Watch the cure spread|Minor Incident/.test(e.objective));
      if (o.noSkip && observed.seconds >= 90 && !watchingEnding) {
        await issue(
          'P0',
          'cannot-finish',
          `No visible progress for ${observed.seconds.toFixed(1)} s; stopping without advancing the objective`,
        );
        log({ abortedNoSkip: true, level: e.level, tick: e.tick, step: e.step });
        break;
      }
      // Stuck ladder: 20 s confusion (issue), 60 s try E, 120 s state assist, levelMinutes cap → skip step.
      // The HUD distance can point at a moving guidance waypoint (L3 l3-route); the ring itself decides "at the ring".
      const ringDist = ring && e.player ? Math.hypot(ring.x - e.player.x, ring.z - e.player.z) : e.distance;
      const consoleAction = e.level === 'L10' && (e.step === 'hold' || e.step === 'release');
      const atRing = ringDist !== null && ringDist < (consoleAction ? 2 : 4);
      if (stuckSim > 20 && stuckWall > 20 && !watchingEnding) {
        const tag = `${key}|${atRing ? 'ring' : 'nav'}`;
        if (!stuckLogged.has(tag)) {
          stuckLogged.add(tag);
          await issue(
            'P2',
            atRing ? 'stuck-at-ring' : 'stuck-navigating',
            `${Math.round(stuckSim)} s without objective progress ${atRing ? `standing at the ring (${e.distance?.toFixed(1)} m)` : `(distance ${e.distance?.toFixed(1) ?? 'none'} m, no marker: ${!e.marker?.visible})`}; HUD: "${e.tracker}"`,
          );
        }
      }
      if (Date.now() > levelDeadline()) {
        await issue(
          'P3',
          'sample-cap',
          `Stopped at the configured ${o.levelMinutes} minute playtest cap on step ${e.step} (objective: "${e.objective}")`,
        );
        log({ sampleCap: true, level: e.level, tick: e.tick, step: e.step, minutes: o.levelMinutes });
        break;
      }
      if (stuckSim > 420) {
        const mandatory = e.level === 'L9' || isMandatoryBossObjective(e.level, e.step ?? null);
        await issue(
          'P0',
          'cannot-finish',
          `Driver could not finish step ${e.step} ("${e.objective}") after ${Math.round(stuckSim)} s on it (${o.levelMinutes} min level cap: ${Date.now() > levelDeadline()}); ${o.noSkip || mandatory ? 'stopping without advancing the objective' : 'skipping it with the debug objective cheat'}`,
        );
        if (o.noSkip) {
          log({ abortedNoSkip: true, level: e.level, tick: e.tick, step: e.step });
          break;
        }
        if (e.level === 'L9') {
          await issue(
            'P0',
            'mandatory-crossing-stalled',
            'The crossing must finish its real crash and crawl before handover; stopping instead of skipping the sequence',
          );
          break;
        }
        // The L10 Mega is a mandatory kill. Completing its objective in debug mode
        // leaves the living boss active, so it kills the courier during the cure
        // step and the mission returns to mega forever. Fail this run explicitly.
        if (isMandatoryBossObjective(e.level, e.step ?? null)) {
          await issue(
            'P0',
            'mandatory-boss-stalled',
            'The Mega Alpha cannot be skipped safely; stopping instead of advancing with the boss alive',
          );
          log({ abortedMandatoryBoss: true, level: e.level, tick: e.tick, step: e.step });
          break;
        }
        run.skipped.push(e.step ?? '?');
        assist('skip-step', { step: e.step });
        await page.evaluate(id => window.__SS__!.cheats.completeObjective(id ?? undefined), e.step);
        wallStart = Math.max(wallStart, Date.now() - (o.levelMinutes - 4) * 60_000);
        lastProgress.tick = e.tick;
        lastProgress.wall = Date.now();
        await hold(500);
        continue;
      }

      // Cover visible walkers before advancing to the next retreat ring.
      if (e.player) {
        const clearance = escortClearance.sample(e.level, e.step, e.player, ring, e.allies, observed.seconds);
        if (clearance && !e.enemies.some(b => b.d < 3)) {
          await releaseAim();
          if (Math.hypot(clearance.x - e.player.x, clearance.z - e.player.z) > 0.5) {
            const points = await page.evaluate(
              ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
              { p: e.player, goal: clearance },
            );
            await press(markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (stairFrame++ % 12) / 12));
          } else await press([]);
          if (Date.now() - navLog > 3000) {
            navLog = Date.now();
            log({ visibleEscortClearance: clearance, tick: e.tick });
          }
          await hold(200);
          continue;
        }
        const groupTarget =
          e.level === 'L6' && /^Rejoin /.test(e.objective) && e.cue
            ? e.cue
            : // A repeated bark can outlive the missing-member condition. Follow
              // the objective's actual group check instead of turning back when it
              // already says everyone is nearby (or while boarding owns the group).
              e.level === 'L7' && e.step === 'corridor' && /Waiting for a survivor/.test(e.objective) && e.followerWarning && e.cue
              ? e.cue
              : visibleGroupTarget(e.level, e.player, e.allies, 8, e.step);
        if (
          e.level === 'L6' &&
          e.step === 'exit' &&
          ring &&
          !e.enemies.some(b => b.d < 3) &&
          (!groupTarget || Math.hypot(groupTarget.x - ring.x, groupTarget.z - ring.z) < ringDist!)
        ) {
          // The exit is above two visible stair runs. Clipped ground clicks can
          // lead into their gap; walk the visible bearing from the approach,
          // retaining small lateral corrections instead of rounding to 45°.
          const points = await page.evaluate(
            ({ p, goal }) => {
              const a = window.__SS__!;
              return [a.input.project(p, 'player'), a.input.project(goal, 'player')];
            },
            { p: e.player, goal: ring },
          );
          const keys = markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (stairFrame++ % 12) / 12);
          await releaseAim();
          await press(keys);
          await hold(180);
          if (stairFrame % 12 === 1) log({ visibleStairWalk: e.tick, keys });
          continue;
        }
        if (
          groupTarget &&
          !(
            e.level === 'L6' &&
            e.step === 'retreat' &&
            e.player.weapons.includes('weapon.army-mg') &&
            e.enemies.some(b => b.drawn && b.hp > 0 && b.d < 16)
          )
        ) {
          if (e.level === 'L6') {
            const goal =
              e.cue && /^Rejoin /.test(e.objective)
                ? await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), e.cue)
                : e.allies.find(a => a.drawn && a.hp > 0 && !a.corpse)?.screen;
            if (goal) {
              await releaseAim();
              await press(markerWalkKeys(goal.x - e.view.w / 2, goal.y - e.view.h / 2, (stairFrame++ % 12) / 12));
              await hold(150);
              continue;
            }
          }
          const screen = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), groupTarget);
          const sp = safe(screen.x, screen.y, e);
          await walkTowardScreenPoint(sp.x, sp.y);
          await hold(150);
          continue;
        }
      }
      if (l10ConsoleWalk >= 0 && e.level === 'L10' && e.step === 'release' && e.player) {
        // Placement diagnostic: walk up the visible gun stair, across its deck,
        // and off the corner toward the console. All movement remains WASD.
        const console = cureConsole;
        if (console) {
          const points = [
            [1.5, -6],
            [-0.2, -6],
            [-4.5, -6],
            [-4.5, -4.7],
            [0, 0],
            [-1.5, 3],
            [3, 3],
            [2, 0],
          ];
          const point = points[l10ConsoleWalk];
          if (point) {
            const goal = { x: console.x - 2 + point[0], z: console.z + point[1], y: e.player.y };
            await releaseAim();
            const distance = Math.hypot(e.player.x - goal.x, e.player.z - goal.z);
            const groundedBesideConsole = l10ConsoleWalk === 4 && distance < 1.5 && e.player.y < 1.2;
            if (distance < 0.35 || groundedBesideConsole) {
              if (l10ConsoleWalk === 2 && e.player.y < 3.5) throw new Error('Console placement diagnostic did not climb the gun platform');
              log({ fixture: 'l10-console-walk-point', point: l10ConsoleWalk++, groundedBesideConsole, player: e.player, tick: e.tick });
              await press([]);
            } else {
              const screen = await page.evaluate(
                ({ p, goal, approach }) => {
                  const a = window.__SS__!,
                    out = { ...goal };
                  if (approach)
                    a.steering.route(
                      (window.__SCENE__ as unknown as { game: Game }).game.world.systems.infected!.nav.forPlayer(0.45),
                      p,
                      goal,
                      { path: [], goal: -1, pathIndex: 0 },
                      0.45,
                      out,
                      20000,
                      true,
                    );
                  return [a.input.project(p, 'player'), a.input.project(out, 'player')];
                },
                { p: e.player, goal, approach: l10ConsoleWalk === 0 },
              );
              await press(dodgeWalkKeys(screen[1].x - screen[0].x, screen[1].y - screen[0].y));
            }
            await hold(50);
            continue;
          }
          log({ fixture: 'l10-console-walk-finished', player: e.player, tick: e.tick });
          await capture('L10-console-walk-finished');
          l10ConsoleWalk = -1;
        }
      }
      // The explicit console action takes priority over nearby combat. Charge and
      // release require a fresh E press, which a held attack must not starve.
      if (
        e.level === 'L10' &&
        (e.prompt.includes('console action') || (e.step === 'release' && atRing && /Release the cure/.test(e.objective))) &&
        Date.now() - lastE > 2500
      ) {
        lastE = Date.now();
        await press([]);
        await releaseAim();
        await page.keyboard.down('KeyE');
        await hold(1400);
        await page.keyboard.up('KeyE');
        log({ prompt: e.prompt, tick: e.tick });
        continue;
      }
      if (e.level === 'L6' && e.step === 'retreat' && /Everyone through.*close/i.test(e.objective)) {
        await releaseAim();
        if (e.distance !== null && e.distance < 2) {
          await press([]);
          await page.keyboard.down('KeyE');
          await hold(1400);
          await page.keyboard.up('KeyE');
          log({ l6GateInteraction: e.tick, objective: e.objective });
        } else {
          const goal = await goalScreen(e);
          await press(goal ? wasdToward(e, goal.x, goal.y) : []);
          await hold(150);
        }
        continue;
      }
      if (e.level === 'L6' && e.step === 'retreat' && e.player?.weapons.includes('weapon.army-mg')) {
        l6CrowdUntil = 0;
        const targets = e.enemies.filter(b => b.drawn && b.hp > 0 && b.d < 22);
        const threat =
          targets.find(b =>
            e.allies.some(a => a.drawn && a.hp > 0 && !a.corpse && a.kind !== 'companion' && Math.hypot(a.x - b.x, a.z - b.z) < 1.6),
          ) ?? targets[0];
        if (threat) {
          // The fixed HUD/minimap objective keeps the column moving while the
          // mouse remains on the highest visible survivor threat.
          const column = e.allies.filter(a => a.drawn && a.hp > 0 && !a.corpse && a.kind !== 'companion' && a.following);
          const centre = column.length
            ? {
                x: column.reduce((n, a) => n + a.x, 0) / column.length,
                z: column.reduce((n, a) => n + a.z, 0) / column.length,
                vx: column.reduce((n, a) => n + a.vx, 0) / column.length,
                vz: column.reduce((n, a) => n + a.vz, 0) / column.length,
              }
            : null;
          const follow = centre && { x: centre.x + centre.vx, z: centre.z + centre.vz };
          const points =
            follow && Math.hypot(follow.x - e.player.x, follow.z - e.player.z) > 2
              ? await page.evaluate(
                  ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
                  { p: e.player, goal: follow },
                )
              : null;
          const destination = /^Rejoin /.test(e.objective) ? e.survivorCueScreen : null;
          const keys = points
            ? markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (stairFrame++ % 12) / 12)
            : destination
              ? markerWalkKeys(destination.x - e.view.w / 2, destination.y - e.view.h / 2, (stairFrame++ % 12) / 12)
              : [];
          const closeCrowd = targets.filter(b => b.d < 2.2).length >= 2 && e.player.weapons.includes('weapon.fire-axe');
          if (closeCrowd) {
            await releaseAim();
            await page.mouse.move(threat.aim.x, threat.aim.y);
            await press([...keys, 'KeyJ']);
            await hold(150);
            continue;
          }
          if (e.player.current !== 'weapon.army-mg') {
            await press([]);
            await releaseAim();
            await page.keyboard.press('Digit5');
            await hold(100);
            continue;
          }
          await press(keys);
          await page.mouse.move(threat.aim.x, threat.aim.y);
          if (aimHeld === null) await page.mouse.down();
          aimHeld = threat.id;
          await hold(150);
          continue;
        }
      }
      if (e.level === 'L6' && e.enemies.filter(b => b.d < 1.8).length >= 3) l6CrowdUntil = Date.now() + 650;
      const closeRocketBackup =
        process.env.PLAYTEST_CLOSE_ROCKET_BACKUP === '1' &&
        ['L7', 'L10'].includes(e.level ?? '') &&
        e.player?.weapons.includes('weapon.shotgun') &&
        e.enemies.some(b => b.drawn && b.hp > 0 && b.d < 6);
      const weapon =
        e.player &&
        (closeRocketBackup
          ? 'weapon.shotgun'
          : e.level === 'L6' && Date.now() < l6CrowdUntil && e.player.weapons.includes('weapon.fire-axe')
            ? 'weapon.fire-axe'
            : o.weapon && e.player.weapons.includes(o.weapon)
              ? o.weapon
              : campaignCombatWeapon(
                  e.level,
                  e.player.weapons,
                  e.player.emptyWeapons,
                  Math.min(Infinity, ...e.enemies.filter(b => b.drawn && b.hp > 0 && !b.corpse).map(b => b.d)),
                ));
      const shortcut = weapon && weaponKey(weapon);
      if (weapon && shortcut && e.player?.current !== weapon) {
        await press([]);
        await releaseAim();
        if (shortcut <= 10) await page.keyboard.press(`Digit${shortcut === 10 ? 0 : shortcut}`);
        else await page.getByTestId(`weapon-rack-${weapon}`).click();
        await hold(300);
        log({ selectedCarriedWeapon: weapon, level: e.level, tick: e.tick });
        continue;
      }
      const marketEscape = e.level === 'L2' && e.step === 'bridge';
      const marketCrowd = marketEscape && e.enemies.filter(b => b.d < 4).length >= 3;
      // The L7 launcher is a required pickup before the corridor horde. A nearby
      // fight used to pre-empt the objective route and leave the courier firing
      // the army gun at the truck while the launcher sat three metres away.
      const l7Launcher =
        e.level === 'L7' && !e.player?.weapons.includes('weapon.rocket-launcher')
          ? e.weaponPickups?.find(pickup => pickup.action === 'weapon.rocket-launcher')
          : undefined;
      if (l7Launcher) {
        await releaseAim();
        const keys = wasdToward(e, l7Launcher.screen.x, l7Launcher.screen.y);
        await press(keys);
        await hold(150);
        continue;
      }
      // During L10 travel, collect a visible carried weapon before the next crowd.
      // Pickups require physical approach; no rack entitlement or world state is written.
      const l10Gun =
        e.level === 'L10' && e.player && !['hold', 'mega', 'release', 'epilogue'].includes(e.step ?? '')
          ? e.weaponPickups?.find(pickup => ranged.test(pickup.action) && !e.player!.weapons.includes(pickup.action))
          : undefined;
      if (l10Gun && !e.enemies.some(body => body.drawn && body.hp > 0 && !body.corpse && body.d < 2)) {
        await releaseAim();
        await press(wasdToward(e, l10Gun.screen.x, l10Gun.screen.y));
        await hold(150);
        continue;
      }
      const l10Kit =
        e.level === 'L10' && e.player && e.player.hp < e.player.max * 0.65 ? e.healthKits?.slice().sort((a, b) => a.d - b.d)[0] : undefined;
      if (l10Kit && !e.enemies.some(body => body.drawn && body.hp > 0 && !body.corpse && body.d < 3)) {
        await releaseAim();
        await press(wasdToward(e, l10Kit.screen.x, l10Kit.screen.y));
        await hold(150);
        continue;
      }
      const rifleAt = cure.anchors['farmhouse-rifle'];
      if (
        e.level === 'L10' &&
        e.player &&
        e.step === 'farmstead' &&
        !e.player.weapons.some(id => ranged.test(id)) &&
        Math.abs(e.player.x - rifleAt[0]) < 180
      ) {
        const goal = { x: rifleAt[0], y: e.player.y, z: rifleAt[1] };
        const threat = e.enemies.find(body => body.drawn && body.hp > 0 && !body.corpse);
        const keys = await l10TravelEscapeKeys(e, threat ?? ({ screen: { x: e.view.w / 2, y: e.view.h / 2 } } as Body), goal);
        await press(keys);
        if (threat && threat.d < 3) {
          await page.mouse.move(threat.aim.x, threat.aim.y);
          if (aimHeld === null) await page.mouse.down();
          aimHeld = threat.id;
        } else await releaseAim();
        if (Date.now() - navLog > 3000) {
          navLog = Date.now();
          assist('L10 farmhouse map detour', { goal, input: 'physical WASD + mouse; read-only navigation' });
        }
        await hold(150);
        continue;
      }
      // Keep the escape route in charge even between dense crowds. Chasing each
      // recovering straggler could pull the driver to the map edge indefinitely.
      if (!marketEscape && (await fight(e))) {
        await hold(120);
        continue;
      }
      if (e.driving) {
        if (e.level === 'L9' && l9Path) {
          if (!l9RouteLogged) {
            l9RouteLogged = true;
            run.assists++;
            assist('L9 authored map route', {
              route: o.l9Route ?? 'open crossing clearance waypoints',
              input: 'physical WASD; no world writes',
              waypoints: l9Path,
            });
          }
          const car = e.driving;
          while (l9Waypoint < l9Path.length - 1) {
            const a = l9Path[l9Waypoint - 1],
              b = l9Path[l9Waypoint],
              c = l9Path[l9Waypoint + 1];
            const angle = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
            const turn = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
            const passed =
              (car.x - b[0]) * (b[0] - a[0]) + (car.z - b[1]) * (b[1] - a[1]) > 0 &&
              Math.abs((car.x - b[0]) * (b[1] - a[1]) - (car.z - b[1]) * (b[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]) < 18;
            if (!passed && Math.hypot(b[0] - car.x, b[1] - car.z) >= 6 + 10 * Math.min(1, turn / (Math.PI / 2))) break;
            l9Waypoint++;
          }
          // Vehicle-relative keyboard driving (see drive()).
          // The authored approach route ends beyond the bridgehead. Once the evacuation
          // switches the HUD to the bridge objective, use that live objective instead
          // of continuing to the road endpoint (which leaves the APC circling the horde).
          const bridgeObjective = /drive onto the bridge/i.test(e.objective);
          if (bridgeObjective && !l9BridgeRouteLogged) {
            l9BridgeRouteLogged = true;
            assist('L9 bridge objective route', {
              marker: ring ? [ring.x, ring.z] : null,
              fallback: [l9Course.bridgeGate.x - 2, 0],
              oldRouteEndpoint: l9Path.at(-1),
            });
          }
          const goal = bridgeObjective
            ? ring
              ? ([ring.x, ring.z] as [number, number])
              : ([l9Course.bridgeGate.x - 2, 0] as [number, number])
            : l9Path[l9Waypoint];
          await drive(e, { x: goal[0], z: goal[1] });
        } else if (ring) await drive(e, ring);
        else await press([]);
        await hold(120);
        continue;
      }

      if (!visibleOnly && e.level === 'L2' && e.step === 'bridge' && e.player) {
        // Use the known Main Row → Juniper → Elm street walk. Repeated clicks toward a distant
        // bridge pin cut into fenced backyards; this is map-based steering through real keys,
        // with combat, all objectives and the final gate interaction still live.
        const route = l2Routes.direct;
        if (!marketWalkLogged) {
          marketWalkLogged = true;
          run.assists++;
          assist('nav-route', { route: 'Main Row → Juniper → Elm → bridge', input: 'physical WASD; no objective or world writes' });
        }
        if (marketLastPosition && Math.hypot(e.player.x - marketLastPosition.x, e.player.z - marketLastPosition.z) > 8) {
          marketWaypoint = route.reduce(
            (best, p, i) =>
              Math.hypot(e.player!.x - p.x, e.player!.z - p.z) < Math.hypot(e.player!.x - route[best].x, e.player!.z - route[best].z)
                ? i
                : best,
            0,
          );
        }
        marketLastPosition = { x: e.player.x, z: e.player.z };
        while (
          marketWaypoint < route.length - 1 &&
          Math.hypot(e.player.x - route[marketWaypoint].x, e.player.z - route[marketWaypoint].z) < 2.5
        )
          marketWaypoint++;
        const goal = route[marketWaypoint];
        const points = await page.evaluate(
          ({ p, goal }) => {
            const a = window.__SS__!,
              w = (window.__SCENE__ as unknown as { game: Game }).game.world;
            const out = { x: goal.x, z: goal.z };
            // The same player navigation used by routed movement locates the street around parked cars.
            if (w?.systems.infected)
              window.__SS__!.steering.route(
                w?.systems.infected.nav,
                p,
                goal,
                { path: [], goal: -1, pathIndex: 0 },
                0.45,
                out,
                Infinity,
                true,
              );
            // A distant point behind the close camera reverses its projection.
            // Preserve the route bearing using a nearby point, as nav-follow does.
            const scale = Math.min(1, 4 / (Math.hypot(out.x - p.x, out.z - p.z) || 1));
            out.x = p.x + (out.x - p.x) * scale;
            out.z = p.z + (out.z - p.z) * scale;
            return [a.input.project(p, 'player'), a.input.project(out, 'player')];
          },
          { p: e.player, goal },
        );
        await releaseAim();
        const keys = wasdToward(e, e.view.w / 2 + points[1].x - points[0].x, e.view.h / 2 + points[1].y - points[0].y);
        if (marketCrowd && e.player.weapons.includes('weapon.fire-axe')) {
          const enemy = e.enemies.find(b => b.d < 3);
          if (enemy) {
            await page.mouse.move(enemy.screen.x, enemy.screen.y);
            keys.push('KeyJ');
          }
        }
        if (Math.hypot(e.player.x - navPos.x, e.player.z - navPos.z) > 0.6) navPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
        if (Date.now() - navPos.wall > 3000) {
          const sides = [['KeyW'], ['KeyD'], ['KeyS'], ['KeyA']];
          sideStep = (sideStep + 1) % sides.length;
          await press(sides[sideStep]);
          await hold(500);
          navPos.wall = Date.now();
          log({ marketStreetBlocked: marketWaypoint, tick: e.tick });
        }
        await press(keys);
        await hold(180);
        if (Date.now() - navLog > 3000) {
          navLog = Date.now();
          log({ marketStreetWalk: marketWaypoint, goal, tick: e.tick });
        }
        continue;
      }

      // Escort the person we just fetched, rather than running to the bring ring and leaving them out of view.
      // Only drawn allies update this remembered position; losing sight sends us back to where we last saw them.
      if (escort && e.player) {
        const seen = e.allies.find(b => b.id === escort!.id && b.drawn && b.hp > 0 && !b.corpse);
        if (!seen || seen.d > 4) {
          await press([]);
          if (Date.now() - lastClick > 700) {
            const s = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: escort.x, z: escort.z });
            const sp = safe(s.x, s.y, e);
            await walkTowardScreenPoint(sp.x, sp.y);
            lastClick = Date.now();
            log({ escortWait: escort.id, at: { x: escort.x, z: escort.z }, tick: e.tick });
          }
          await hold(150);
          continue;
        }
      }

      if (!o.noSkip && stuckSim > 120 && stuckWall > 60 && !assistMode) {
        assistMode = true;
        run.assists++;
        const truth = await page.evaluate(() => {
          const a = window.__SS__!,
            m = a.missions.state()!;
          return { marker: m.marker, states: m.states, counters: m.counters, checkpoint: m.checkpoint };
        });
        assist('state-locate', { why: `stuck ${Math.round(stuckSim)} s`, truth });
        await issue(
          'P1',
          'hidden-condition',
          `Stuck ${Math.round(stuckSim)} s on "${e.objective}"; read mission state to locate the blocker: ${JSON.stringify(truth).slice(0, 400)}`,
        );
      }
      let g = await goalScreen(e);
      if (e.level === 'L5' && e.step === 'look' && l5SearchStop && ring)
        g = await page.evaluate(p => window.__SS__!.input.project(p, 'destination'), ring);
      if (stuckSim > 60 && (atRing || !g) && Date.now() - lastE > 4000) {
        lastE = Date.now();
        await press([]);
        await page.keyboard.down('KeyE');
        await hold(1600);
        await page.keyboard.up('KeyE');
        continue;
      }
      // Prompts near the objective (or naming it) get E; side prompts (push a dumpster) are ignored like a player would.
      const relevant =
        e.prompt &&
        !/^push\b/i.test(e.prompt) &&
        (atRing ||
          (e.distance !== null && e.distance < 6) ||
          /pick|take|grab|open|bar|unbar|play|pack|install|release|board|enter|recover|console|activate/i.test(e.prompt));
      if (relevant && Date.now() - lastE > 2500) {
        lastE = Date.now();
        log({ prompt: e.prompt, tick: e.tick });
        await press([]);
        await page.keyboard.down('KeyE');
        await hold(1400);
        await page.keyboard.up('KeyE');
        continue;
      }
      if (!g && !e.marker?.visible) {
        // No ring/arrow: follow what the minimap shows (L5 "Search <place>" cue pin, or the active step's pin).
        const pin = await page.evaluate(strict => {
          if (strict) {
            const cue = document.querySelector<HTMLElement>('[data-survivor]:not([hidden])');
            const p = window.__SS__!.getEntity(1)?.transform;
            return cue && cue.offsetParent !== null && p
              ? {
                  x: Number(cue.dataset.worldX),
                  y: p.y,
                  z: Number(cue.dataset.worldZ),
                  from: cue.getAttribute('aria-label') ?? 'visible minimap cue',
                }
              : null;
          }
          const lab = window.__SCENE__ as unknown as
            | {
                game?: {
                  world: {
                    entities: Map<number, { transform: { x: number; z: number } }>;
                    missions?: {
                      def: {
                        anchors: Record<string, { x: number; z: number; y?: number }>;
                        steps: { id: string; anchor: string; waypoint?: boolean }[];
                      };
                      state: {
                        steps: Record<string, { status: string }>;
                        l5?: { phase: string; survivors: { key: string; status: string }[] };
                      };
                    };
                  };
                };
              }
            | undefined;
          const m = lab?.game?.world.missions,
            p = lab?.game?.world.entities.get(1)?.transform;
          if (!m || !p) return null;
          const cue = document.querySelector<HTMLElement>('[data-survivor]:not([hidden])');
          if (m.state.l5 && cue) {
            const a = m.def.anchors[`l5-ring-${cue.dataset.survivor}`];
            return a ? { x: a.x, y: a.y ?? 0, z: a.z, from: `minimap cue ${cue.getAttribute('aria-label')}` } : null;
          }
          const step = m.def.steps.find(s => m.state.steps[s.id]?.status === 'active' && s.waypoint !== false);
          const pinEl = step && document.querySelector<HTMLElement>(`[data-testid="mission-pin-${step.id}"]:not([hidden])`);
          if (step && pinEl) {
            const a = m.def.anchors[step.anchor];
            return a ? { x: a.x, y: a.y ?? 0, z: a.z, from: `minimap pin ${step.id}` } : null;
          }
          return null;
        }, visibleOnly);
        if (pin) {
          const changed = !ring || Math.hypot(ring.x - pin.x, ring.z - pin.z) > 0.5;
          ring = { x: pin.x, y: pin.y, z: pin.z };
          // A new pin: re-evaluate distances against it on the next pass.
          if (changed) {
            log({ pinGoal: pin, tick: e.tick });
            await press([]);
            continue;
          }
          // Cue pins use the same movement and stalled-route recovery as an
          // objective arrow. Repeated nearby clicks must not bypass that recovery.
          g = await page.evaluate(q => window.__SS__!.input.project(q, 'destination'), ring);
        } else {
          await press([]);
          await hold(200);
          continue;
        }
      }
      const arrived = atRing && ringDist! < 1.2;
      // WASD progress is stalled: the player is lost. Locate via the game's nav grid toward the ring and walk it with WASD (logged).
      const moved = e.player ? Math.hypot(e.player.x - lastPos.x, e.player.z - lastPos.z) : 0;
      if (moved > 2.5 && e.player) {
        lastPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
      }
      // Once lost, keep walking the located route for at least 20 s (clicks led back into the same trap otherwise).
      // Far rings: walk the street route (the nav grid stands in for the player's map sense); clicks take over within 25 m.
      const far = !visibleOnly && ringDist !== null && ringDist > 25;
      const stalled = far || (Date.now() - lastPos.wall) / 1000 > 10 || stuckWall > 30 || Date.now() < navUntil;
      const l4Route = e.level === 'L4' && e.step === 'hide' && !!e.route;
      if (((e.level === 'L10' && visibleOnly) || l4Route) && !atRing && ring && e.player && Date.now() - lastPos.wall > 3000) {
        // A raised marker can make repeated ground clicks stop on the stair edge.
        // Project both visible positions onto the courier's current floor and
        // walk toward the marker with physical keys, without reading navigation.
        const points = await page.evaluate(
          ({ p, goal }) => {
            const a = window.__SS__!;
            return [a.input.project(p, 'player'), a.input.project(goal, 'player')];
          },
          { p: e.player, goal: l4Route ? { x: e.player.x + e.route!.dx, z: e.player.z + e.route!.dz } : ring },
        );
        const dx = points[1].x - points[0].x,
          dy = points[1].y - points[0].y;
        // L4 hide route: follow the floor-relative minimap route; elsewhere rotate the bearing so a blocked one is not repeated.
        const keys = e.route ? wasdToward(e, e.view.w / 2 + dx, e.view.h / 2 + dy) : dodgeWalkKeys(dx, dy, unstickDir++);
        await releaseAim();
        await press(keys);
        await hold(e.route && Math.hypot(e.route.dx, e.route.dz) < 4 ? 250 : 700);
        await press([]);
        log({ visibleMarkerUnstick: e.tick, keys, guidance: e.marker?.guidance, arrow: e.marker && { x: e.marker.x, y: e.marker.y } });
        continue;
      }
      // Being within the four-metre observation band is not arrival. The L1
      // fire-bay lip can still need a detour three metres from the trigger;
      // suppressing route recovery there leaves the blocked bearing unrecovered.
      if ((e.level !== 'L10' || !visibleOnly) && stalled && !arrived && ring && e.player) {
        if (visibleOnly) {
          const points = await page.evaluate(
            ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
            { p: e.player, goal: ring },
          );
          if (Math.hypot(e.player.x - navPos.x, e.player.z - navPos.z) > 0.6) navPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
          const blocked = Date.now() - navPos.wall > 2500;
          const keys = blocked
            ? dodgeWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, ++unstickDir)
            : markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (stairFrame++ % 12) / 12);
          await releaseAim();
          await press(keys);
          await hold(blocked ? 800 : 250);
          if (blocked) {
            navPos.wall = Date.now() - 1000;
            log({ visibleDetour: keys, tick: e.tick });
          }
          continue;
        }
        if (!navAssist) {
          navAssist = true;
          if (!far) navEpisodes++;
          navUntil = navEpisodes >= 2 ? Infinity : Date.now() + 20_000;
          if (!far) run.assists++;
          assist(far ? 'nav-follow' : 'nav-locate', { from: { x: e.player.x, z: e.player.z }, ring, distance: e.distance });
        }
        const step = await page.evaluate(
          ({ goal }) => {
            const w = (window.__SCENE__ as unknown as { game?: Game })?.game?.world,
              player = w?.entities.get(1);
            if (!w?.systems.infected || !player) return null;
            // Route the physical player capsule, not the wider crowd bake. The
            // crowd grid can return a nearest stop on this side of a frontage even
            // though the player's street route reaches the requested destination.
            const p = player.transform,
              radius = player.combat?.radius ?? 0.3,
              nav = w?.systems.infected.nav.forPlayer(radius);
            const out = { x: 0, z: 0 },
              route = { path: [] as number[], goal: -1, pathIndex: 0 };
            if (!window.__SS__!.steering.route(nav, p, goal, route, radius, out, Infinity, true)) return null;
            const a = window.__SS__!,
              from = a.input.project(p, 'player'),
              d = Math.hypot(out.x - p.x, out.z - p.z) || 1;
            const to = a.input.project({ x: p.x + ((out.x - p.x) / d) * 3, z: p.z + ((out.z - p.z) / d) * 3 }, 'player');
            return { dx: to.x - from.x, dy: to.y - from.y };
          },
          { goal: ring },
        );
        if (Date.now() - navLog > 3000) {
          navLog = Date.now();
          log({
            nav: step,
            keys: step ? wasdToward(e, e.view.w / 2 + step.dx, e.view.h / 2 + step.dy) : null,
            at: { x: +e.player.x.toFixed(1), z: +e.player.z.toFixed(1) },
            tick: e.tick,
          });
        }
        // The route can run through something solid (a parked car): when the keys do not move us for 3 s, side-step around it.
        if (Math.hypot(e.player.x - navPos.x, e.player.z - navPos.z) > 0.6) navPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
        if (step && Date.now() - navPos.wall > 3000) {
          const sides = [['KeyW'], ['KeyD'], ['KeyS'], ['KeyA'], ['KeyW', 'KeyD'], ['KeyS', 'KeyA'], ['KeyW', 'KeyA'], ['KeyS', 'KeyD']];
          sideStep = (sideStep + 1) % sides.length;
          log({ navBlocked: { x: +e.player.x.toFixed(1), z: +e.player.z.toFixed(1) }, try: sides[sideStep], tick: e.tick });
          await press(sides[sideStep]);
          await hold(1200);
          await press(wasdToward(e, e.view.w / 2 + step.dx, e.view.h / 2 + step.dy));
          await hold(800);
          navPos.wall = Date.now() - 1500;
          continue;
        }
        if (step) {
          await press(wasdToward(e, e.view.w / 2 + step.dx, e.view.h / 2 + step.dy));
          await hold(350);
          continue;
        }
        unstickDir = (unstickDir + 1) % 4;
        await press([['KeyA'], ['KeyD'], ['KeyW'], ['KeyS']][unstickDir]);
        await hold(700);
        await press([]);
        continue;
      }
      // Close to the ring but not in it (a click on the ring can pick a body lying there): step in with WASD like a player would.
      if (
        atRing &&
        ring &&
        e.player &&
        Math.hypot(ring.x - e.player.x, ring.z - e.player.z) > 0.35 &&
        (Date.now() - lastProgress.wall) / 1000 > 4
      ) {
        const r = await page.evaluate(
          ({ ring, p }) => {
            const a = window.__SS__!;
            return [a.input.project(ring, 'player'), a.input.project(p, 'player')];
          },
          { ring, p: { x: e.player.x, z: e.player.z } },
        );
        await press(wasdToward(e, e.view.w / 2 + r[0].x - r[1].x, e.view.h / 2 + r[0].y - r[1].y));
        await hold(200);
        await press([]);
        if (Date.now() - navLog > 3000) {
          navLog = Date.now();
          log({ ringStep: { x: +e.player.x.toFixed(2), z: +e.player.z.toFixed(2) }, ring, tick: e.tick });
        }
        continue;
      }
      if (navAssist && !stalled) {
        navAssist = false;
        await press([]);
        log({ navAssistEnd: e.tick });
      }
      if (!g) {
        await hold(150);
        continue;
      }
      if (!arrived && Date.now() - lastClick > 900) {
        await press([]);
        const s = safe(g.x, g.y, e);
        await walkTowardScreenPoint(s.x, s.y);
        lastClick = Date.now();
      } else if (arrived) await press([]);
      await hold(150);
    }
    await press([]).catch(() => undefined);
    if (run && !run.finished) {
      const finalView = await see();
      run.wallSeconds = Math.round((Date.now() - wallStart) / 1000);
      run.simSeconds = Math.round((finalView.tick - tickStart) / 60);
      run.weaponsEnd = finalView.player?.weapons ?? [];
    }
    writeFileSync(join(o.out, `runs-${o.tag}.json`), JSON.stringify(runs, null, 2));
    if (process.env.PLAYTEST_COMPANION_TRACE === '1') {
      writeFileSync(
        join(o.out, `${o.tag}-companion-trace.json`),
        JSON.stringify(
          await page.evaluate(() => (window as unknown as { __playtestCompanionTrace?: unknown[] }).__playtestCompanionTrace ?? []),
          null,
          2,
        ),
      );
      writeFileSync(
        join(o.out, `${o.tag}-escort-events.json`),
        JSON.stringify(
          await page.evaluate(() => (window as unknown as { __playtestEscortEvents?: unknown[] }).__playtestEscortEvents ?? []),
          null,
          2,
        ),
      );
    }
    writeFileSync(join(o.out, `issues-${o.tag}.json`), JSON.stringify(issues, null, 2));
    if (process.env.PLAYTEST_L9_STALL_DEATH === '1')
      writeFileSync(
        join(o.out, `${o.tag}-l9-stall-death.json`),
        JSON.stringify(await page.evaluate('window.__qaL9StallDeath ?? []'), null, 2),
      );
    if (process.env.PLAYTEST_SOFTLOCK_AUDIT === '1')
      writeFileSync(join(o.out, `${o.tag}-softlocks.json`), JSON.stringify(await page.evaluate('window.__softlockAudit ?? []')));
    if (process.env.PLAYTEST_METRO_AUDIT === '1')
      writeFileSync(join(o.out, `metro-ticks-${o.tag}.json`), JSON.stringify(await page.evaluate('window.__metroTicks ?? []')));
    let handoverReady = true;
    if (process.env.PLAYTEST_HANDOVER_AUDIT === '1') {
      const audit = (await page.evaluate('window.__playtestHandoverAudit')) as {
        elapsedMs: number;
        text: string;
        pin: boolean;
        marker: boolean;
        breached: boolean;
      }[];
      writeFileSync(join(o.out, `handover-audit-${o.tag}.json`), JSON.stringify(audit, null, 2));
      const calm = audit.filter(s => !s.breached);
      handoverReady = calm.length > 0 && calm[0].elapsedMs <= 2000 && calm.every(s => !s.text.trim() && !s.pin && !s.marker);
    }
    if (cpu) {
      const cpuEndedAt = await page.evaluate(() => performance.now());
      const { profile } = await cpu.send('Profiler.stop');
      writeFileSync(
        join(o.out, `${o.tag}.cpuprofile`),
        JSON.stringify({
          ...profile,
          performanceStartedAt: cpuStartedAt,
          performanceEndedAt: cpuEndedAt,
          performanceNavigationStartMs: cpuNavigationStartMs,
        }),
      );
      await cpu.detach();
    }
    if (cpu || shaderGuard) {
      writeFileSync(
        join(o.out, `${o.tag}-clicks.json`),
        JSON.stringify(await page.evaluate(() => (window as unknown as { __playtestClicks: unknown[] }).__playtestClicks), null, 2),
      );
      writeFileSync(
        join(o.out, `${o.tag}-builds.json`),
        JSON.stringify(await page.evaluate(() => (window as unknown as { __playtestBuilds: unknown[] }).__playtestBuilds), null, 2),
      );
      writeFileSync(
        join(o.out, `${o.tag}-inputs.json`),
        JSON.stringify(await page.evaluate(() => (window as unknown as { __playtestInputs: unknown[] }).__playtestInputs)),
      );
    }
    const longFrames = await page.evaluate(() => (window as unknown as { __playtestFrames: LongFrame[] }).__playtestFrames);
    if (process.env.PLAYTEST_ACCEPTANCE_LEDGER === '1') {
      writeFileSync(
        join(o.out, `${o.tag}-acceptance-ledger.json`),
        JSON.stringify(await page.evaluate('window.__acceptanceInputLedger ?? []'), null, 2),
      );
      writeFileSync(
        join(o.out, `${o.tag}-audio.json`),
        JSON.stringify({ browserOutputMuted: cueAudio, ...(await page.evaluate(() => window.__SS__!.audio.snapshot())) }, null, 2),
      );
    }
    if (process.env.PLAYTEST_THREAT_AUDIT === '1')
      writeFileSync(join(o.out, `${o.tag}-threat.json`), JSON.stringify(await page.evaluate('window.__threatPlaytestAudit')));
    if (visibleOnly)
      writeFileSync(join(o.out, `${o.tag}-audit.json`), JSON.stringify(await page.evaluate('window.__finalE2eAudit ?? []'), null, 2));
    writeFileSync(join(o.out, `${o.tag}-frames.json`), JSON.stringify(longFrames, null, 2));
    writeFileSync(
      join(o.out, `${o.tag}-completion.json`),
      JSON.stringify(
        await page.evaluate(() => ({
          levels: (window as unknown as { __playtestCompleted?: unknown[] }).__playtestCompleted ?? [],
          campaign: window.__SS__!.campaign.state(),
          mission: window.__SS__!.missions.state(),
          backend: window.__SS__!.getState().render.backend,
          quality: window.__SS__!.getState().render.quality,
          camera: window.__SS__!.getState().render.camera,
        })),
        null,
        2,
      ),
    );
    if (process.env.PLAYTEST_FRAME_GATE === '1')
      assert.deepEqual(
        longFrames.filter(f => f.playMs > 200 && f.level && o.levels.includes(f.level)),
        [],
        'No gameplay frame may exceed 200 ms',
      );
    if (shaderGuard) {
      const builds = await page.evaluate(
        () => (window as unknown as { __playtestBuilds: { level: string; phase: string; loading: boolean }[] }).__playtestBuilds,
      );
      assert.deepEqual(
        builds.filter(b => o.levels.includes(b.level) && b.phase === 'playing' && !b.loading),
        [],
        'No node builds after level warm-up',
      );
    }
    assert.ok(handoverReady, 'L8 must have no objective, destination pin or minimap marker during the calm after handover (L8-02)');
    return { runs, issues, yielded };
  } finally {
    if (process.env.PLAYTEST_APC_TILT === '1' && !page.isClosed()) {
      await page
        .evaluate('window.__apcTilt')
        .then(data => writeFileSync(join(o.out, `${o.tag}-apc-tilt.json`), JSON.stringify(data)))
        .catch(error => log({ apcTiltAuditError: String(error) }));
    }
    if (process.env.QA_BROWSER_ROUTE_AUDIT === '1' && !page.isClosed()) {
      await page
        .evaluate(() => (window as unknown as { __qaBrowserRoutes: unknown[] }).__qaBrowserRoutes)
        .then(data => writeFileSync(join(o.out, `${o.tag}-route-audit.json`), JSON.stringify(data)))
        .catch(error => log({ qaRouteAuditError: String(error) }));
    }
    if (process.env.PLAYTEST_L6_RAIL_CAPTURES === '1' && !page.isClosed()) {
      await page
        .evaluate(() => {
          const s = window as unknown as { __qaL6Audit: unknown[]; __qaL6Frames: unknown[] };
          return { events: s.__qaL6Audit, frames: s.__qaL6Frames };
        })
        .then(data => writeFileSync(join(o.out, `${o.tag}-rail-transitions.json`), JSON.stringify(data)))
        .catch(error => log({ l6RailAuditError: String(error) }));
    }
    if (process.env.PLAYTEST_THREAT_AUDIT === '1' && !page.isClosed()) {
      await page
        .evaluate('window.__threatAudit')
        .then(data => writeFileSync(join(o.out, `${o.tag}-l3l4-threat.json`), JSON.stringify(data)))
        .catch(error => log({ threatAuditError: String(error) }));
    }
    if (process.env.PLAYTEST_L6_HOLD_AUDIT === '1' && !page.isClosed()) {
      await page
        .evaluate('window.__l6HoldAudit')
        .then(data => writeFileSync(join(o.out, `${o.tag}-l6-hold.json`), JSON.stringify(data)))
        .catch(error => log({ l6AuditError: String(error) }));
    }
    if (visibleOnly && !page.isClosed()) {
      await page
        .evaluate<{ audit: unknown[]; frames: LongFrame[] }>(
          '({ audit: window.__finalE2eAudit ?? [], frames: window.__playtestFrames ?? [] })',
        )
        .then(data => {
          writeFileSync(join(o.out, `${o.tag}-audit.json`), JSON.stringify(data.audit, null, 2));
          writeFileSync(join(o.out, `${o.tag}-frames.json`), JSON.stringify(data.frames, null, 2));
        })
        .catch(error => log({ observerCleanupError: String(error) }));
    }
    await observeWithin(context.close(), 10_000).catch(error => log({ cleanupError: String(error) }));
  }
}

// CLI: tsx tools/playtest/session.ts '<json SessionOptions>'
if (process.argv[1]?.endsWith('session.ts')) {
  const options = JSON.parse(process.argv[2]) as SessionOptions;
  runSession(options).then(
    r => {
      console.log(
        JSON.stringify({
          runs: r.runs.map(x => ({ level: x.level, finished: x.finished, skipped: x.skipped, wall: x.wallSeconds })),
          issues: r.issues.length,
        }),
      );
      process.exit(0);
    },
    error => {
      console.error(error);
      process.exit(1);
    },
  );
}
