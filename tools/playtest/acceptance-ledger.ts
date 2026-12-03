import type { LedgerRecord, LedgerFactory } from './ledger-policy';
import type { EntitySnapshot } from '../../src/sim/world/types';
import type { Game } from '../../src/game/Game';
import type { observeAttackStarts } from '../qa/threat/attackStarts';

/** Read-only fixed-tick evidence for physical-input routes. No frame timings,
 * path queries, gameplay writes or synthetic combat events. Runs in the page. */
export function installAcceptanceLedger(
  observeStarts: typeof observeAttackStarts,
  corpseVertices = false,
  factories: readonly LedgerFactory[] = [],
): void {
  type MarkerStart = {
    id: string;
    started: number;
    spatial: boolean;
    views: {
      zoom: number;
      firstObservedTick: number;
      firstVisibleTick: number | null;
      hud: string;
      hudVisible: boolean;
      pinVisible: boolean;
      worldMarkerVisible: boolean;
      pickupMarkerIds: number[];
    }[];
  };
  type Record = LedgerRecord & { markerStarts?: MarkerStart[] };
  const root = window as unknown as { __SCENE__?: { game: Game }; __acceptanceInputLedger?: Record[] };
  const records: Record[] = (root.__acceptanceInputLedger = []);
  let bound: Game['world']['systems']['missions'];
  const bind = () => {
    requestAnimationFrame(bind);
    const world = root.__SCENE__?.game.world,
      mission = world?.systems.missions;
    if (!world || !mission) return;
    if (mission === bound) {
      // Passive rendered-frame observation also runs while a photo pauses the
      // simulation, so both requested zooms retain the actual step-start clock.
      const record = records.at(-1)!,
        active = mission.def.steps.filter(def => mission.state.steps[def.id].status === 'active');
      if (
        !active.length ||
        active.every(
          def =>
            record.markerStarts
              ?.find(s => s.id === def.id && s.started === mission.state.steps[def.id].started)
              ?.views.filter(v => v.firstVisibleTick !== null).length === 2,
        )
      )
        return;
      const presentation = root.__SCENE__!.game.view;
      const markers = presentation as unknown as {
        marker?: { visible: boolean };
        actions?: { pickups: Map<number, { visible: boolean; children: { isMesh?: boolean; visible: boolean }[] }> };
      };
      const zoom = presentation.view.getState().zoom;
      if (zoom === undefined || ![1, 1.5].some(z => Math.abs(z - zoom) < 1e-6)) return;
      const visible = (node: HTMLElement | null) =>
        !!node && !node.hidden && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
      const hud = document.querySelector<HTMLElement>('[data-testid="objective-text"]');
      const pin = document.querySelector<HTMLElement>('[data-testid="mission-marker"]');
      for (const def of active) {
        const step = mission.state.steps[def.id];
        if (step.status !== 'active') continue;
        const starts = (record.markerStarts ??= []);
        let start = starts.find(s => s.id === def.id && s.started === step.started);
        if (!start) {
          start = { id: def.id, started: step.started, spatial: def.waypoint !== false && !!def.anchor, views: [] };
          starts.push(start);
        }
        let view = start.views.find(v => Math.abs(v.zoom - zoom) < 1e-6);
        if (!view) {
          view = {
            zoom,
            firstObservedTick: world.tick,
            firstVisibleTick: null,
            hud: '',
            hudVisible: false,
            pinVisible: false,
            worldMarkerVisible: false,
            pickupMarkerIds: [],
          };
          start.views.push(view);
        }
        if (view.firstVisibleTick !== null) continue;
        view.hud = hud?.textContent ?? '';
        view.hudVisible = visible(hud);
        view.pinVisible = visible(pin);
        view.worldMarkerVisible = !!markers.marker?.visible;
        const anchor = mission.def.anchors[def.anchor];
        view.pickupMarkerIds = anchor
          ? [...world.entities.iterate()]
              .filter(e => {
                if (!e.pickup || Math.hypot(e.transform.x - anchor.x, e.transform.z - anchor.z) > 2.2) return false;
                const group = markers.actions?.pickups.get(e.id);
                return group?.visible && group.children.some(c => c.isMesh && c.visible);
              })
              .map(e => e.id)
          : [];
        if (
          start.spatial
            ? view.pinVisible || view.worldMarkerVisible || view.pickupMarkerIds.length > 0
            : view.hudVisible && !!view.hud.trim()
        )
          view.firstVisibleTick = world.tick;
      }
      return;
    }
    bound = mission;
    const record: Record = { level: mission.def.id, steps: {}, samples: [], events: [], audioCues: [] };
    records.push(record);
    // G-14: logical dead identities include sleeping streamed records. A
    // checkpoint rewind starts a fresh timeline; a native revival is explicit.
    const corpseLife: {
      id: number;
      archetype: string;
      deadAt: number;
      firstTick: number;
      lastTick: number;
      samples: number;
      sleepingSamples: number;
      missingFirstTick?: number;
      missingSamples: number;
      returnedAfterMissing?: number;
      end?: string;
    }[] = [];
    const trackedCorpses = new Map<number, (typeof corpseLife)[number]>();
    record.corpseLife = corpseLife;
    record.corpseSamples = [];
    world.events.on('checkpoint.restored', () => {
      for (const row of trackedCorpses.values()) row.end = 'checkpoint rewind';
      trackedCorpses.clear();
    });
    world.events.on(
      'sim.tick',
      () => {
        if (world.systems.missions !== mission || world.tick % 120) return;
        const entities = new Map([...world.entities.iterate()].map(e => [e.id, e]));
        const sleeping = new Set<number>();
        for (const entity of world.systems.chunks?.inactiveEntities() ?? []) {
          entities.set(entity.id, entity);
          sleeping.add(entity.id);
        }
        for (const entity of entities.values())
          if (
            entity.corpse ||
            (entity.infected && entity.health.current <= 0 && entity.infected.recoverAt < 0 && entity.infected.state === 'dead')
          ) {
            let row = trackedCorpses.get(entity.id);
            if (!row) {
              row = {
                id: entity.id,
                archetype: entity.archetype,
                deadAt: entity.infected?.deadAt ?? world.tick,
                firstTick: world.tick,
                lastTick: world.tick,
                samples: 0,
                sleepingSamples: 0,
                missingSamples: 0,
              };
              trackedCorpses.set(entity.id, row);
              corpseLife.push(row);
            }
          }
        for (const [id, row] of trackedCorpses) {
          const entity = entities.get(id);
          if (entity && entity.health.current > 0) {
            row.end = 'native revival';
            trackedCorpses.delete(id);
            continue;
          }
          if (!entity) {
            row.missingFirstTick ??= world.tick;
            row.missingSamples++;
            continue;
          }
          if (row.missingSamples && !row.returnedAfterMissing) row.returnedAfterMissing = world.tick;
          row.lastTick = world.tick;
          row.samples++;
          if (sleeping.has(id)) row.sleepingSamples++;
        }
        record.corpseSamples!.push({
          tick: world.tick,
          tracked: trackedCorpses.size,
          liveOrSleeping: [...trackedCorpses.keys()].filter(id => entities.has(id)).length,
        });
      },
      8,
    );
    const seenVoices = new Set(root.__SCENE__!.game.audio.log.map(cue => cue.voice));
    const roster = (at: { x: number; z: number } | undefined, entry: object | undefined) => {
      if (!at) return null;
      return {
        anchor: { ...at },
        entry: { ...entry },
        player: { ...world.entities.get(1)!.transform },
        doorway: structuredClone(world.systems.progression?.campaign?.shelterEntry),
        actors: [...world.entities.iterate()]
          .filter(
            e =>
              !e.hidden &&
              e.health.current > 0 &&
              (e.id === 1 || e.companion || e.civilian || e.infected || e.escort) &&
              Math.hypot(e.transform.x - at.x, e.transform.z - at.z) <= 7,
          )
          .map(e => ({
            id: e.id,
            archetype: e.archetype,
            companion: !!e.companion,
            x: e.transform.x,
            y: e.transform.y,
            z: e.transform.z,
            pendingAdmission: !!e.pendingAdmission,
          })),
      };
    };
    const nearbyInfected = (living: EntitySnapshot[], player: EntitySnapshot) =>
      living
        .filter(
          e =>
            !e.hidden &&
            !e.infected?.hidden &&
            !e.pendingAdmission &&
            Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= 40,
        )
        .map(e => ({
          id: e.id,
          archetype: e.archetype,
          x: e.transform.x,
          z: e.transform.z,
          onScreen: world.systems.infected!.director.inFrame(e.transform),
        }));
    const population = () => ({
      count: world.systems.infected!.population.living,
      cap: world.systems.infected!.population.cap,
      reserved: world.systems.infected!.population.reserved,
      pending: world.systems.infected!.population.pendingTurns,
    });
    const extensions = factories.map(create =>
      create({ world, mission, game: root.__SCENE__!.game, record, corpseVertices, roster, nearbyInfected, population }),
    );
    const row = () => {
      const step = mission.def.steps.find(s => mission.state.steps[s.id]?.status === 'active');
      return step && (record.steps[step.id] ??= { ticks: 0, playerWindups: 0, groupWindups: 0, playerDamage: 0, peakAlive: 0 });
    };
    observeStarts(world, (source, target) => {
      if (world.systems.missions !== mission || mission.state.phase !== 'playing') return;
      for (const extension of extensions) extension.attack('before', source, target);
      const step = row(),
        entity = world.entities.get(target);
      if (!step) return;
      if (target === 1) step.playerWindups++;
      else if (entity?.civilian?.survivor?.mode === 'follow' || entity?.escort?.state === 'follow') step.groupWindups++;
      for (const extension of extensions) extension.attack('after', source, target);
    });
    world.events.on('player.damaged', e => {
      if (world.systems.missions !== mission || e.type !== 'player.damaged') return;
      const step = row();
      if (step) step.playerDamage += e.amount;
    });
    world.events.on(
      'sim.tick',
      () => {
        if (world.systems.missions !== mission || mission.state.phase !== 'playing') return;
        const step = row();
        if (!step) return;
        step.ticks++;
        const living = world.systems.infected!.active.filter(e => e.health.current > 0 && !e.corpse);
        step.peakAlive = Math.max(step.peakAlive, living.length);
        if (world.tick % 30) return;
        for (const extension of extensions) extension.sample('before', living);
        // Actual graph starts, including gain/filter and scheduled context time.
        // Output remains muted by the headless QA profile; this proves cue delivery.
        for (const cue of root.__SCENE__!.game.audio.log.slice(-256))
          if (!seenVoices.has(cue.voice)) {
            seenVoices.add(cue.voice);
            record.audioCues.push({ ...cue });
          }
        const player = world.entities.get(1)!;
        const nav = world.systems.infected!.nav;
        const followers = [...world.entities.iterate()].filter(
          e => e.id !== 1 && e.health.current > 0 && !e.infected && !e.hidden && e.civilian?.survivor?.mode === 'follow',
        );
        record.samples.push({
          tick: world.tick,
          step: mission.def.steps.find(s => mission.state.steps[s.id]?.status === 'active')?.id,
          alive: living.length,
          player: { ...player.transform },
          hp: player.health.current,
          marker: mission.state.marker,
          playerSpeed: Math.hypot(player.survivor?.velocity.x ?? 0, player.survivor?.velocity.z ?? 0),
          ...Object.assign({}, ...extensions.map(extension => extension.sample('capture', living))),
          healthBars: world.tick % 120 ? undefined : structuredClone(root.__SCENE__!.game.view.getState().healthBars),
          largeCorpses:
            world.tick % 120
              ? undefined
              : [...world.entities.iterate()]
                  .filter(e => !e.hidden && e.health.current <= 0 && e.archetype === 'infected.alpha')
                  .map(e => ({ id: e.id, x: e.transform.x, y: e.transform.y, z: e.transform.z })),
          followers: followers.map(e => ({
            id: e.id,
            speed: e.motion?.speed ?? 0,
            boarded: e.passengerOf !== undefined,
            x: e.transform.x,
            z: e.transform.z,
            distance: Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z),
            hp: e.health.current,
            route: {
              goal: e.civilian!.goal,
              index: e.civilian!.pathIndex,
              length: e.civilian!.path.length,
              next: e
                .civilian!.path.slice(e.civilian!.pathIndex, e.civilian!.pathIndex + 3)
                .map(cell => ({ x: nav.x(cell), z: nav.z(cell) })),
              target: e.civilian!.panic?.target ? { ...e.civilian!.panic.target } : null,
              flowCell: nav.cell(e.transform.x, e.transform.z),
              flowDistance: nav.distance[nav.cell(e.transform.x, e.transform.z)],
              flowNext: nav.flowNext(nav.cell(e.transform.x, e.transform.z)),
            },
            calm: !living.some(other => Math.hypot(other.transform.x - e.transform.x, other.transform.z - e.transform.z) <= 8),
          })),
        });
      },
      8,
    );
  };
  requestAnimationFrame(bind);
}
