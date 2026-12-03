import { steerRoute } from '../../src/sim/steering/steer';
import type { Game } from '../../src/game/Game';
import type { CampaignSave } from '../../src/sim/progression/Campaign';
import type { TourStop } from './tour-types';
import type { TourBrowserPolicy, TourProofFields } from './tour-browser-policy';
/** Runs in the snapshot's own test harness. Only campaign APIs and ordinary bot inputs move actors. */
export async function prepareStop(
  {
    stop,
    seed,
    save,
    zoom,
    driveRoute,
    walkRoute,
    tier = 'low',
  }: {
    stop: TourStop;
    seed: number;
    save: CampaignSave | null;
    zoom: number;
    driveRoute?: readonly (readonly number[])[];
    walkRoute?: readonly (readonly number[])[];
    tier?: 'low' | 'high';
  },
  policies: readonly TourBrowserPolicy[],
) {
  const policy = policies.find(p => p.level === stop.level)!;
  const a = window.__SS__!,
    g = (window.__SCENE__ as unknown as { game: Game }).game;
  await a.ready;
  a.pause();
  if (save) a.campaign.restore(save);
  if (stop.checkpoint) await a.unloadScenario();
  await a.loadLevel(stop.level, { seed, ...(stop.checkpoint ? { checkpoint: stop.checkpoint } : {}) });
  a.pause();
  a.missions.begin();
  a.cheats.god(true);
  a.settings.set({ quality: tier, cameraShake: false, cheapDof: false, vfx: false });
  a.debug.figureJoints(false);
  g.ui.show(null);
  const rig = g.view.view;
  rig.inspectionPose = null;
  rig.follow();
  rig.zoom(Math.log(zoom / rig.getState().targetZoom), true);
  const seek = async (predicate: () => boolean, maxTicks = 18000) => {
    const start = a.tick();
    while (!predicate()) {
      if (a.tick() - start >= maxTicks)
        throw new Error(
          `Tour stop ${stop.id} was not reached: ${JSON.stringify({ tick: a.tick(), player: a.getState().player?.transform, completed: a.missions.state()?.completedObjectives })}`,
        );
      await a.step(30);
    }
  };
  // Use the actual capsule clearance and player route workspace; only ordinary input frames move the courier.
  const walkTo = (target: { x: number; z: number }, stopM = 1.2) => walkTourTo(a, g, target, stopM);
  await policy.setup({ a, g, stop, seed, seek, walkTo, driveRoute, walkRoute });
  if (stop.wait) await a.step(stop.wait);
  const anchor = stop.anchor ? g.world.systems.missions!.def.anchors[stop.anchor] : null;
  if (stop.anchor && !anchor) throw new Error(`Unknown tour anchor ${stop.level}/${stop.anchor}`);
  const target = stop.target ?? (anchor ? ([anchor.x, anchor.y ?? 0, anchor.z] as [number, number, number]) : null);
  const state = a.missions.state()!;
  let actorFocus: null | { id: number; accessory: string; model?: string } = null;
  let cameraTarget = target;
  ({ cameraTarget, actorFocus } = policy.focus({ a, g, stop, cameraTarget, actorFocus }));
  return {
    target: cameraTarget,
    actorFocus,
    tick: a.tick(),
    scenario: a.getState().scenario,
    phase: state.phase,
    checkpoint: state.checkpoint,
    completed: state.completedObjectives,
    ...(Object.assign({}, ...policies.map(p => p.proof({ a, g, stop, state }))) as TourProofFields),
    campaign: {
      unlocked: a.campaign.state()?.unlockedLevel,
      completed: a.campaign.state()?.completedLevels,
      character: a.campaign.state()?.character,
    },
    player: a.getState().player?.transform,
  };
}

/** The authored game rig (25 degree FOV, isometric polar/azimuth) looks around without relocating the player. */
export async function readyFrame(
  {
    target,
    zoom,
    ticks,
    injection,
    stopId,
    scriptedNpc,
  }: {
    target: [number, number, number] | null;
    zoom: number;
    ticks: number;
    injection?: string;
    stopId: string;
    scriptedNpc?: number;
  },
  policies: readonly TourBrowserPolicy[],
) {
  const a = window.__SS__!,
    g = (window.__SCENE__ as unknown as { game: Game }).game;
  if (ticks) await a.step(ticks);
  // Opt-in fault fixtures run only on the local candidate. Fresh level loads isolate each stop.
  const mutations: unknown[] = [];
  const enabled = (name: string) => injection === name || injection === 'all';
  for (const policy of policies) policy.mutate({ a, g, ticks, stopId, scriptedNpc, enabled, mutations });
  const rig = g.view.view;
  if (target) {
    const radius = 19 * zoom,
      s = Math.sin(rig.polar) * radius;
    rig.inspectionPose = {
      target,
      position: [target[0] + s * Math.sin(rig.azimuth), target[1] + Math.cos(rig.polar) * radius, target[2] + s * Math.cos(rig.azimuth)],
    };
    rig.inspectionGameLod = false;
  }
  // Present the tour camera before waiting: its first draw can request a different entity LOD.
  // A single pre-camera ready() can finish while that replacement is still pending.
  let previousAssets: string | undefined,
    settled = false;
  for (let pass = 0; pass < 6; pass++) {
    g.view.update(1);
    await a.screenshotReady();
    const assets = JSON.stringify(a.getState().render.entityAssets);
    if (assets === previousAssets) {
      settled = true;
      break;
    }
    previousAssets = assets;
  }
  if (!settled) throw new Error('Visible entity LOD/pose did not settle after readiness');
  const presentationReset: number[] = [];
  for (const policy of policies) policy.present({ a, g, ticks, stopId, presentationReset });
  // Ready may warm assets through extra view updates. Draw this pose in a new node frame,
  // then finish the GPU submission before Playwright reads the canvas (including static set pieces).
  g.view.renderer.nextNodeFrame();
  g.view.update(1);
  await g.view.renderer.finishWarmUp();
  const focus = target ?? [a.getState().player!.transform.x, 0, a.getState().player!.transform.z];
  const actors = a
    .query({})
    .filter(e => (!!e.civilian || e.archetype === 'veh.tank') && Math.hypot(e.transform.x - focus[0], e.transform.z - focus[2]) < 15)
    .map(e => ({
      id: e.id,
      archetype: e.archetype,
      at: e.transform,
      hidden: e.hidden,
      model: e.civilian?.model,
      clip: e.civilian?.story?.clip,
      activity: e.civilian?.schedule?.[e.civilian.scheduleStep ?? 0]?.activity,
      state: e.civilian?.state,
      activityUntil: e.civilian?.activityUntil,
      pauseUntil: e.civilian?.pauseUntil,
    }));
  const companions = a
    .query({})
    .filter(e => e.companion)
    .map(e => ({
      id: e.id,
      at: e.transform,
      motion: e.motion,
      state: e.companion!.state,
      clip: g.view.labProbes().npcs?.heroClip(e.id),
      pose: ['body', 'head', 'legFL', 'legFR', 'legBL', 'legBR'].map(name => {
        const node = g.view.labProbes().npcs?.heroRoot(e.id)?.getObjectByName(name);
        return { name, p: node?.position.toArray(), q: node?.quaternion.toArray() };
      }),
    }));
  const render = a.getState().render;
  return {
    tick: a.tick(),
    mutations,
    companions,
    presentationReset,
    backend: a.perf().backend,
    quality: render.quality,
    camera: render.camera,
    entityAssets: render.entityAssets,
    actors,
    drawn: a
      .crowdFigures()
      .filter(f => f.drawn && actors.some(e => e.id === f.id))
      .map(f => ({ id: f.id, lod: f.lod, clip: f.clip, accessory: f.appearance?.accessory })),
  };
}

async function walkTourTo(a: NonNullable<Window['__SS__']>, g: Game, target: { x: number; z: number }, stopM: number): Promise<void> {
  const initial = g.world.entities.get(1)!.transform;
  if (Math.hypot(initial.x - target.x, initial.z - target.z) <= stopM) return;
  const route = { path: [] as number[], goal: -1, pathIndex: 0 },
    waypoint = { x: 0, z: 0 },
    started = a.tick(),
    frame = structuredClone(g.world.inputFrame);
  let arrived = false;
  g.input.feed = {
    scheme: 'keyboard',
    next: () => {
      const p = g.world.entities.get(1)!.transform;
      if (Math.hypot(p.x - target.x, p.z - target.z) <= stopM) {
        arrived = true;
        frame.move = { x: 0, z: 0 };
        return frame;
      }
      const ok = steerRoute(g.world.systems.infected!.nav.forPlayer(0.35), p, target, route, 0.35, waypoint, Infinity, true);
      if (!ok) throw new Error(`No connected walk route from ${p.x},${p.z} to ${target.x},${target.z}`);
      const dx = waypoint.x - p.x,
        dz = waypoint.z - p.z,
        d = Math.hypot(dx, dz) || 1,
        speed = Math.min(1, d / 1.2);
      frame.move = { x: (dx / d) * speed, z: (dz / d) * speed };
      return frame;
    },
  };
  try {
    while (!arrived) {
      if (a.tick() - started > 30000)
        throw new Error(`Walking tour did not reach ${target.x},${target.z}: ${JSON.stringify(g.world.entities.get(1)!.transform)}`);
      await a.step(stopM <= 1 ? 6 : 60);
    }
  } finally {
    g.input.feed = null;
    a.input.clear();
  }
}
