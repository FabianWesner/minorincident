export interface LookSettings {
  civilianFactionAllies: boolean;
  directorOcclusion: boolean;
  hatchVisibility: boolean;
  attachedVisibility: boolean;
  epilogue: boolean;
}
export const ordinaryLookSettings: LookSettings = {
  civilianFactionAllies: false,
  directorOcclusion: false,
  hatchVisibility: false,
  attachedVisibility: false,
  epilogue: false,
};
/**
 * What the playtest driver "sees" each decision, gathered in one page round trip.
 *
 * Player-visible (allowed every decision): HUD objective text, tracker distance, the on-screen objective
 * ring/arrow (DOM marker position), prompts, the mission panel button, health, and bodies that are on
 * screen (the player sees them). Mission state is read only for the phase / step id (what the HUD already
 * tells the player) so the log can name steps; it is never used to find a trigger.
 * Ground-truth state used to locate the player when lost goes through `locate()` and is always logged.
 */
export interface Body {
  id: number;
  x: number;
  z: number;
  hp: number;
  max: number;
  d: number;
  kind: string;
  archetype?: string;
  drawn: boolean;
  screen: { x: number; y: number };
  aim: { x: number; y: number };
  moving: boolean;
  speed: number;
  yaw: number;
  vx: number;
  vz: number;
  corpse: boolean;
  state?: string;
  attacking?: boolean;
  special?: string;
  following?: boolean;
  /** An engaged L8 arena boss (drawn, boss bar always shown); `tell` while it winds up a move (its move and drawn ground telegraph radius). */
  arenaBoss?: boolean;
  tell?: { move: string; r: number };
}
export interface Eyes {
  tick: number;
  level: string | null;
  phase: string | null;
  step: string | null;
  checkpoint: string | null;
  completed: number;
  ending: boolean;
  objective: string;
  tracker: string;
  distance: number | null;
  megaBand?: 'distant' | 'approaching' | 'near' | null;
  marker: { visible: boolean; offscreen: boolean; x: number; y: number; anchor: string | null; guidance?: string } | null;
  route: { dx: number; dz: number } | null;
  cue?: { x: number; z: number; text: string } | null;
  followerWarning?: string | null;
  alarmScreen?: { x: number; y: number } | null;
  survivorCueScreen?: { x: number; y: number } | null;
  panel: { visible: boolean; heading: string; button: string | null };
  menu: string | null;
  loading: boolean;
  prompt: string;
  subtitle: string;
  player: {
    x: number;
    y: number;
    z: number;
    hp: number;
    max: number;
    riding: boolean;
    weapons: string[];
    emptyWeapons?: string[];
    current: string | null;
  } | null;
  driving: { id: number; x: number; z: number; yaw: number; speed: number; forwardSpeed: number } | null;
  /** Riding the courier bicycle or the motorbike (its own local controls: W throttle, S brake/reverse, A/D steer; E gets off). */
  mount?: { id: number; kind: 'bicycle' | 'motorbike'; x: number; z: number; heading: number; speed: number } | null;
  /** The nearest parked, on-screen bicycle/motorbike within 15 m while on foot (the player sees it to get back on). */
  parkedMount?: { id: number; kind: 'bicycle' | 'motorbike'; x: number; z: number; d: number; fallen: boolean } | null;
  enemies: Body[];
  allies: Body[];
  healthKits?: { x: number; z: number; d: number; screen: { x: number; y: number } }[];
  weaponPickups?: { action: string; screen: { x: number; y: number } }[];
  view: { w: number; h: number };
}

export const captureZooms = [1, 1.5] as const;
export const visibleBoarder = (
  passenger: boolean,
  figureDrawn: boolean,
  screen: { x: number; y: number },
  view: { w: number; h: number },
): boolean => passenger && figureDrawn && screen.x >= 0 && screen.x < view.w && screen.y >= 0 && screen.y < view.h;

/** Finds the visible group's centre when it is outside the configured range. */
export function visibleGroupCentre(
  player: { x: number; z: number },
  allies: { x: number; z: number; hp: number; drawn: boolean; corpse: boolean; kind?: string; following?: boolean }[],
  range: number,
  followingOnly = false,
): { x: number; z: number } | null {
  const group = allies.filter(a => a.drawn && a.hp > 0 && !a.corpse && a.kind !== 'companion' && (!followingOnly || a.following));
  if (!group.length) return null;
  const centre = group.reduce((p, a) => ({ x: p.x + a.x / group.length, z: p.z + a.z / group.length }), { x: 0, z: 0 });
  return Math.hypot(player.x - centre.x, player.z - centre.z) > range ? centre : null;
}

/** Runs in the page. Keep it self-contained (no closures). */
export function look(settings: Record<string, LookSettings> = {}): Eyes {
  const a = window.__SS__!;
  const q = <T extends HTMLElement = HTMLElement>(id: string) => document.querySelector<T>(`[data-testid="${id}"]`);
  const shown = (el: HTMLElement | null) => !!el && !el.hidden && el.offsetParent !== null;
  const m = a.missions.state();
  const policy = settings[m?.id ?? ''];
  const active = m ? (Object.entries(m.steps).find(([, s]) => s.status === 'active')?.[0] ?? null) : null;
  const liveTracker = q('objective-tracker');
  const tracker = shown(liveTracker) ? liveTracker : q('mission-tracker');
  const objective = q('objective-text');
  const trackerText = shown(tracker) ? tracker!.innerText : '';
  const distanceText = trackerText.match(/(?:^| · )(\d+(?:\.\d+)?)\s*m\b/);
  const ringPrompt = shown(q('interaction-ring')) ? (q('interaction-ring')!.textContent ?? 'ring') : '';
  const trackerPrompt = shown(objective) ? (objective!.textContent ?? '') : shown(tracker) ? (tracker!.textContent ?? '') : '';
  const markerEl = q('mission-marker');
  const cue = q('minimap-cue');
  const hudRoute = q('minimap-route');
  const route = shown(hudRoute) ? hudRoute : q('mission-route-pin');
  const panel = q('mission-panel'),
    button = q<HTMLButtonElement>('mission-button');
  const menu = [...document.querySelectorAll<HTMLElement>('[data-menu-screen]')].find(el => !el.hidden)?.dataset.menuScreen ?? null;
  const p = a.getEntity(1);
  const view = { w: innerWidth, h: innerHeight };
  const vehicles = p ? a.query({ kind: 'vehicle', within: { x: p.transform.x, z: p.transform.z, r: 6 } }) : [];
  const car = vehicles.find(v => v.vehicle?.driver === 1);
  const ridden = p?.riding !== undefined ? a.getEntity(p.riding) : undefined;
  const parked = p
    ? a
        .query({ kind: 'bicycle', within: { x: p.transform.x, z: p.transform.z, r: 15 } })
        .filter(b => b.bicycle && !b.bicycle.mounted && !b.hidden && a.input.visible(b.transform))
        .map(b => ({ b, d: Math.hypot(b.transform.x - p.transform.x, b.transform.z - p.transform.z) }))
        .sort((x, y) => x.d - y.d)[0]
    : undefined;
  const enemies: Body[] = [],
    allies: Body[] = [];
  const figures = new Map(
    a
      .crowdFigures()
      .filter(f => f.drawn)
      .map(f => [f.id, f]),
  );
  const rect = document.querySelector('canvas')!.getBoundingClientRect();
  // L8-11 (gorilla checkpoint segments, 4 deaths per 200 s): the ground ray (NavGrid.visible from her feet) hid the engaged gorilla in
  // ~49 % of the browser observations (18 % of floor time natively, behind a dead tree, a pillar or the rock shelf, and on the shelf
  // itself) although it stood drawn on screen 1-2 m from her with its boss bar, pounding her; the driver stood idle on the ring. A player
  // sees an engaged arena boss (drawn, its bar always shown) over low cover and on its shelf, so the ground ray does not hide it.
  const bossInView = (e: { id: number }) => !!a.actorPresentation(e.id)?.healthBarMandatory && figures.has(e.id);
  if (p) {
    const near = a.query({ within: { x: p.transform.x, z: p.transform.z, r: 32 } });
    for (const e of near) {
      if (e.id === 1 || e.hidden) continue;
      // Named followers and L6's community retain their civilian faction.
      const civilianAlly = e.faction !== 'infected' && (!!e.civilian?.survivor || (policy?.civilianFactionAllies && !!e.civilian));
      const ally = e.faction === 'survivor' || e.faction === 'escort' || !!e.companion || !!e.escort || civilianAlly;
      const enemy = e.faction === 'infected' && !e.emerging && !e.infectionRise;
      if (!ally && !enemy) continue;
      if (enemy && (e.corpse || e.health.current <= 0)) continue;
      // The ground navigation ray also blocks on waist-high cover. L4 sees
      // submitted bodies over that cover; solid buildings still occlude them.
      if (enemy && policy?.directorOcclusion) {
        const world = window.__SCENE__!.game.world;
        if (world.systems.infected?.director.occluded(e.transform)) continue;
      } else if (
        !(enemy && policy?.hatchVisibility && /hold the hatch|hold out/i.test(document.body.innerText)) &&
        !(policy?.attachedVisibility && e.attachedTo !== undefined && figures.has(e.id)) &&
        !bossInView(e) &&
        !a.input.visible(e.transform)
      )
        continue;
      const s = a.input.project(e.transform, 'player');
      const joints = figures.get(e.id)?.joints;
      if (enemy && !figures.has(e.id)) continue;
      // Aim at the drawn chest, including a lunge or a fall. A fixed offset above the feet misses bodies
      // at different zooms and can become a ground click; only rendered, on-screen enemies are targets.
      let aim = { x: s.x, y: s.y - 18 };
      if (joints?.hip && joints.head) {
        const at = joints.hip.map((v, i) => v + (joints.head[i] - v) * 0.6),
          ndc = a.camera.project(at[0], at[1], at[2]);
        const chest = { x: rect.left + ((ndc[0] + 1) / 2) * rect.width, y: rect.top + ((1 - ndc[1]) / 2) * rect.height };
        if (Number.isFinite(chest.x) && Number.isFinite(chest.y)) aim = chest;
      }
      if (!Number.isFinite(aim.x) || !Number.isFinite(aim.y) || aim.x < 0 || aim.x >= view.w || aim.y < 44 || aim.y >= view.h) continue;
      // The drawn chest may sit behind Home, Pause or a rack button. A mouse
      // attack there activates the UI and can leave the driver holding WASD on the title menu.
      if (document.elementFromPoint(aim.x, aim.y)?.closest('button, input, select, textarea, [role="button"], [role="dialog"]')) continue;
      const drawn = enemy
        ? figures.has(e.id)
        : (a.input.visible(e.transform) || (policy?.attachedVisibility && e.attachedTo !== undefined && figures.has(e.id))) &&
          s.x >= 0 &&
          s.x < view.w &&
          s.y >= 0 &&
          s.y < view.h;
      // v3-D5: vehicles carry no `motion`; the L9 APC driving at 9.3 m/s with a leaper on the hull read as an ally standing still (ally-passive P1).
      const b: Body = {
        id: e.id,
        x: e.transform.x,
        z: e.transform.z,
        hp: e.health.current,
        max: e.health.max,
        d: Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z),
        kind: e.kind,
        archetype: e.archetype,
        drawn,
        screen: s,
        aim,
        moving: !!e.motion?.moving || Math.abs(e.vehicle?.speed ?? 0) > 0.5,
        speed: e.motion?.speed ?? Math.abs(e.vehicle?.speed ?? 0),
        yaw: e.transform.yaw,
        vx: e.motion?.velocity.x ?? 0,
        vz: e.motion?.velocity.z ?? 0,
        corpse: !!e.corpse,
        state: e.infected?.state ?? e.escort?.state ?? e.companion?.state ?? e.civilian?.state,
        following: e.civilian?.survivor?.mode === 'follow',
        attacking: /^(windup|swing|dog-lunge-bite|zebra-rear-kick)$/.test(figures.get(e.id)?.clip ?? ''),
        special: e.infected?.specialAttack && `${e.infected.specialAttack.move} ${e.infected.specialAttack.stage}`,
        ...(bossInView(e) ? { arenaBoss: true } : {}),
        ...(bossInView(e) && e.infected?.specialAttack?.stage === 'telegraph'
          ? { tell: { move: e.infected.specialAttack.move, r: e.infected.specialAttack.area.radius } }
          : {}),
      };
      (enemy ? enemies : allies).push(b);
    }
    enemies.sort((l, r) => l.d - r.d);
  }
  const weapons = p?.weapons ? (['LEFT', 'RIGHT'] as const).flatMap(side => p.weapons![side].rack.map(slot => slot.id)) : [];
  const loadout = window.__SCENE__!.game.world.systems.combat?.runner.loadout;
  const emptyWeapons =
    p?.weapons && loadout
      ? (['LEFT', 'RIGHT'] as const).flatMap(side => p.weapons![side].rack.filter(slot => !loadout.hasAmmo(slot)).map(slot => slot.id))
      : [];
  const selected = p?.weapons?.[p.weapons.selectedSide];
  const current = selected ? ((selected.index === -1 ? selected.unarmed : selected.rack[selected.index])?.id ?? null) : null;
  const left = markerEl ? parseFloat(markerEl.style.left) : NaN,
    top = markerEl ? parseFloat(markerEl.style.top) : NaN;
  return {
    tick: a.tick(),
    level: m?.id ?? null,
    phase: m?.phase ?? null,
    step: active,
    checkpoint: m?.checkpoint ?? null,
    ending: !!policy?.epilogue && !!m?.epilogue && m.epilogue.phase !== 'done',
    completed: m ? Object.values(m.steps).filter(s => s.status === 'completed').length : 0,
    objective: shown(objective) ? (objective!.textContent ?? '') : trackerText,
    tracker: trackerText,
    distance:
      shown(tracker) && tracker?.dataset.distance ? Number(tracker.dataset.distance) : distanceText ? Number(distanceText[1]) : null,
    marker:
      markerEl && Number.isFinite(left)
        ? {
            visible: shown(markerEl),
            offscreen: markerEl.dataset.offscreen === 'true',
            x: left,
            y: top,
            anchor: markerEl.dataset.anchor ?? null,
            guidance: markerEl.dataset.guidance,
          }
        : null,
    route: shown(route)
      ? {
          dx: (parseFloat(route!.style.left) - 50) * (route === hudRoute ? 30 / 44 : 100 / 40),
          dz: (parseFloat(route!.style.top) - 50) * (route === hudRoute ? 30 / 44 : 100 / 40),
        }
      : null,
    cue:
      shown(cue) && Number.isFinite(Number(cue!.dataset.worldX)) && Number.isFinite(Number(cue!.dataset.worldZ))
        ? { x: Number(cue!.dataset.worldX), z: Number(cue!.dataset.worldZ), text: cue!.getAttribute('aria-label') ?? '' }
        : null,
    followerWarning:
      shown(q('survivor-world-cue')) && q('survivor-world-cue')!.dataset.alarm === 'true' ? q('survivor-world-cue')!.textContent : null,
    alarmScreen:
      shown(q('survivor-world-cue')) && q('survivor-world-cue')!.dataset.alarm === 'true'
        ? (() => {
            const r = q('survivor-world-cue')!.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          })()
        : null,
    survivorCueScreen: shown(q('survivor-world-cue'))
      ? (() => {
          const r = q('survivor-world-cue')!.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        })()
      : null,
    panel: {
      visible: shown(panel),
      heading: q('mission-heading')?.textContent ?? '',
      button: button && shown(button) ? button.textContent : null,
    },
    menu,
    loading: shown(q('menu-loading')) || (!!q('level-transition') && !q('level-transition')!.hidden),
    prompt: ringPrompt || (trackerPrompt.includes('Press E or tap the console action') ? trackerPrompt : ''),
    subtitle: shown(q('mission-subtitle')) ? (q('mission-subtitle')!.textContent ?? '') : '',
    megaBand: shown(q('mega-distance-label')) ? ((q('mega-distance-ring')?.dataset.band as Eyes['megaBand']) ?? null) : null,
    player: p
      ? {
          x: p.transform.x,
          y: p.transform.y,
          z: p.transform.z,
          hp: p.health.current,
          max: p.health.max,
          riding: !!p.riding || !!p.passengerOf,
          weapons,
          emptyWeapons,
          current,
        }
      : null,
    driving: car
      ? {
          id: car.id,
          x: car.transform.x,
          z: car.transform.z,
          yaw: car.transform.yaw,
          speed: car.vehicle?.speed ?? 0,
          forwardSpeed: car.vehicle?.forwardSpeed ?? 0,
        }
      : null,
    mount:
      p && ridden?.bicycle?.mounted
        ? {
            id: ridden.id,
            kind: ridden.bicycle.motorbike ? 'motorbike' : 'bicycle',
            x: p.transform.x,
            z: p.transform.z,
            heading: ridden.bicycle.heading,
            speed: ridden.bicycle.speed,
          }
        : null,
    parkedMount:
      parked && !ridden?.bicycle?.mounted
        ? {
            id: parked.b.id,
            kind: parked.b.bicycle!.motorbike ? 'motorbike' : 'bicycle',
            x: parked.b.transform.x,
            z: parked.b.transform.z,
            d: parked.d,
            fallen: !!parked.b.bicycle!.fallen,
          }
        : null,
    healthKits: p
      ? a
          .query({ within: { x: p.transform.x, z: p.transform.z, r: 12 } })
          .filter(
            e =>
              e.pickup &&
              'kind' in e.pickup &&
              e.pickup.kind === 'medkit' &&
              !e.pickup.collected &&
              !e.hidden &&
              a.input.visible(e.transform),
          )
          .map(e => ({
            x: e.transform.x,
            z: e.transform.z,
            d: Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z),
            screen: a.input.project(e.transform, 'player'),
          }))
          .filter(
            k =>
              k.screen.x >= 0 &&
              k.screen.x < view.w &&
              k.screen.y >= 44 &&
              k.screen.y < view.h &&
              !document
                .elementFromPoint(k.screen.x, k.screen.y)
                ?.closest('button, input, select, textarea, [role="button"], [role="dialog"]'),
          )
      : [],
    weaponPickups: p
      ? a
          .query({ within: { x: p.transform.x, z: p.transform.z, r: 8 } })
          .filter(e => e.pickup && 'actionId' in e.pickup && !e.pickup.survivorOnly && !e.hidden && a.input.visible(e.transform))
          .map(e => ({ action: (e.pickup as { actionId: string }).actionId, screen: a.input.project(e.transform, 'player') }))
          .filter(k => k.screen.x >= 0 && k.screen.x < view.w && k.screen.y >= 44 && k.screen.y < view.h)
      : [],
    enemies,
    allies,
    view,
  };
}
