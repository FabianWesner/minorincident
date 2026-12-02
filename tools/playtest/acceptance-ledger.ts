import type { Game } from '../../src/game/Game';
import type { observeAttackStarts } from '../qa/threat/attackStarts';
import { l7DepartureOf, l7EncountersOf } from '../../src/levels/L7/services';
import { l9Of } from '../../src/levels/L9/access';
import { l10EncountersOf } from '../../src/levels/L10/services';

/** Read-only fixed-tick evidence for physical-input routes. No frame timings,
 * path queries, gameplay writes or synthetic combat events. Runs in the page. */
export function installAcceptanceLedger(observeStarts: typeof observeAttackStarts, corpseVertices = false): void {
  type Step = { ticks: number; playerWindups: number; groupWindups: number; playerDamage: number; peakAlive: number };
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
  type Record = {
    level: string;
    steps: { [id: string]: Step };
    samples: unknown[];
    events: unknown[];
    audioCues: unknown[];
    markerStarts?: MarkerStart[];
    corpseLife?: unknown[];
    corpseSamples?: unknown[];
    l4CorpseVertices?: unknown[];
    l4Calm?: unknown[];
    cellarAudio?: { voices: unknown[]; samples: unknown[] };
  };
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
    if (corpseVertices && mission.def.id === 'L4') {
      const samples = (record.l4CorpseVertices = [] as unknown[]);
      const cache = new WeakMap<import('three/webgpu').BufferGeometry, Map<string, number>>();
      let lastTick = -Infinity;
      const rendered = () => {
        if (world.systems.missions !== mission) return;
        requestAnimationFrame(rendered);
        if (world.tick - lastTick < 60) return;
        lastTick = world.tick;
        const game = root.__SCENE__!.game,
          owners = new Set<import('three/webgpu').Object3D>();
        game.view.scene.traverse(node => {
          if (node.name.startsWith('corpses:') && node.parent) owners.add(node.parent);
        });
        const frozen = new Set<number>();
        let worst: { id: number; model: string; topM: number; x: number; y: number; z: number } | null = null;
        for (const owner of owners) {
          const pool = owner as unknown as {
            slots: Map<string, { page: { mesh: import('three/webgpu').InstancedMesh }; index: number }>;
            bodies: Map<string, import('../../src/sim/world/types').EntitySnapshot>;
          };
          for (const [key, slot] of pool.slots) {
            const body = pool.bodies.get(key);
            if (!body || (body.corpseThrown && body.corpseBlast)) continue;
            const mesh = slot.page.mesh,
              im = mesh.instanceMatrix.array,
              mw = mesh.matrixWorld.elements,
              o = slot.index * 16;
            const x = mw[1] * im[o] + mw[5] * im[o + 1] + mw[9] * im[o + 2],
              y = mw[1] * im[o + 4] + mw[5] * im[o + 5] + mw[9] * im[o + 6],
              z = mw[1] * im[o + 8] + mw[5] * im[o + 9] + mw[9] * im[o + 10];
            const ty = mw[1] * im[o + 12] + mw[5] * im[o + 13] + mw[9] * im[o + 14] + mw[13],
              signature = `${x},${y},${z}`;
            let projections = cache.get(mesh.geometry);
            if (!projections) {
              projections = new Map();
              cache.set(mesh.geometry, projections);
            }
            let max = projections.get(signature);
            if (max === undefined) {
              const positions = mesh.geometry.getAttribute('position');
              max = -Infinity;
              for (let i = 0; i < positions.count; i++)
                max = Math.max(max, x * positions.getX(i) + y * positions.getY(i) + z * positions.getZ(i));
              projections.set(signature, max);
            }
            frozen.add(body.id);
            const topM = ty + max - (body.transform.y - 0.7);
            if (!worst || topM > worst.topM)
              worst = {
                id: body.id,
                model: mesh.name,
                topM,
                x: mw[0] * im[o + 12] + mw[4] * im[o + 13] + mw[8] * im[o + 14] + mw[12],
                y: ty,
                z: mw[2] * im[o + 12] + mw[6] * im[o + 13] + mw[10] * im[o + 14] + mw[14],
              };
          }
        }
        samples.push({
          tick: world.tick,
          phase: mission.state.l4?.phase,
          frozenCount: frozen.size,
          worst,
          permanentIds: [...world.entities.iterate()]
            .filter(e => e.corpse)
            .map(e => e.id)
            .sort((a, b) => a - b),
        });
      };
      requestAnimationFrame(rendered);
    }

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
    const cellarRoster = () => {
      const at = mission.def.anchors['l4-cellar-in'] ?? mission.def.anchors['l5-cellar-in'];
      if (!at) return null;
      return {
        anchor: { ...at },
        entry: { ...(mission.def.anchors['l4-cellar-door'] ?? mission.def.anchors['l5-cellar-door']) },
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
    world.events.on('l4.descended', event => {
      if (world.systems.missions === mission) record.events.push({ ...event, roster: cellarRoster() });
    });
    if (mission.def.id === 'L5') record.events.push({ type: 'cellar-level-loaded', tick: world.tick, roster: cellarRoster() });
    if (mission.def.id === 'L4') {
      const audio = root.__SCENE__!.game.audio,
        analyser = audio.context.createAnalyser();
      for (const type of ['l4.gun', 'l4.firstTurn', 'pickup.collected'] as const)
        world.events.on(type, event => {
          if (
            world.systems.missions === mission &&
            (event.type !== 'pickup.collected' || (event as { actionId?: string }).actionId === 'weapon.army-mg')
          )
            record.events.push(structuredClone(event));
        });
      const onAlarm = audio.alarm.onEvent.bind(audio.alarm);
      audio.alarm.onEvent = (event, time) => {
        const handled = onAlarm(event, time);
        if (world.systems.missions === mission && event.type === 'l4.firstTurn')
          record.events.push({
            type: 'actual-klaxon-start',
            tick: event.tick,
            observedWorldTick: world.tick,
            handled,
            active: audio.alarm.active,
            scheduled: structuredClone(audio.alarm.log.slice(-4)),
            voices: [...audio.graph.active.values()]
              .filter(voice => voice.cue === 'base.klaxon')
              .map(voice => ({ id: voice.id, cue: voice.cue, gain: voice.gain.gain.value, loop: voice.source.loop })),
          });
        return handled;
      };
      let observedAdmissions = 0;
      world.events.on(
        'sim.tick',
        () => {
          if (world.systems.missions !== mission) return;
          const ids = mission.state.l4?.emergedIds ?? [];
          if (ids.length <= observedAdmissions) return;
          record.events.push({
            type: 'actual-l4-admissions',
            tick: world.tick,
            ids: ids.slice(observedAdmissions).map(id => {
              const entity = world.entities.get(id)!;
              return {
                id,
                x: entity.transform.x,
                z: entity.transform.z,
                hp: entity.health.current,
                hidden: !!entity.hidden,
                pendingAdmission: !!entity.pendingAdmission,
              };
            }),
          });
          observedAdmissions = ids.length;
        },
        8,
      );
      analyser.fftSize = 1024;
      const pcm = new Float32Array(analyser.fftSize),
        connected = new Set<number>();
      const evidence = (record.cellarAudio = { voices: [] as unknown[], samples: [] as unknown[] });
      const sample = () => {
        if (world.systems.missions !== mission) {
          analyser.disconnect();
          return;
        }
        requestAnimationFrame(sample);
        if (mission.state.l4?.phase !== 'cellar') return;
        for (const voice of audio.graph.active.values())
          if (!connected.has(voice.id) && !voice.position && voice.cutoff <= 750 && /army-mg|explosion\.boom/.test(voice.cue)) {
            connected.add(voice.id);
            voice.gain.connect(analyser);
            evidence.voices.push({
              id: voice.id,
              cue: voice.cue,
              tick: world.tick,
              filter: voice.filter.frequency.value,
              gain: voice.gain.gain.value,
            });
          }
        analyser.getFloatTimeDomainData(pcm);
        let energy = 0,
          peak = 0;
        for (const value of pcm) {
          energy += value * value;
          peak = Math.max(peak, Math.abs(value));
        }
        evidence.samples.push({
          tick: world.tick,
          time: audio.context.currentTime,
          state: audio.context.state,
          rms: Math.sqrt(energy / pcm.length),
          peak,
        });
      };
      requestAnimationFrame(sample);
    }
    const breachSites = new Set<string>();
    world.events.on('barricade.broken', event => {
      if (world.systems.missions !== mission || event.type !== 'barricade.broken' || event.groupId !== 'l4-wall') return;
      for (const [side, breach] of Object.entries(mission.state.l4?.breaches ?? {})) {
        if (!breach?.openAt || breachSites.has(side)) continue;
        breachSites.add(side);
        record.events.push({
          type: 'physical-l4-breach',
          side,
          tick: event.tick,
          levelSeconds: event.tick / 60,
          afterAlarmSeconds: (event.tick - mission.state.l4!.warAt) / 60,
          alive: world.systems.infected!.active.filter(e => e.health.current > 0 && !e.hidden && !e.pendingAdmission).length,
        });
      }
    });
    world.events.on('l4.doorBarred', event => {
      if (world.systems.missions === mission) record.events.push({ ...event });
    });
    world.events.on('l4.battle', event => {
      if (world.systems.missions === mission) record.events.push({ ...event });
    });
    world.events.on('mission.signal', event => {
      if (world.systems.missions === mission && event.type === 'mission.signal' && event.name.startsWith('l7.'))
        record.events.push({ ...event });
    });
    world.events.on('l7.follower-alarm', event => {
      if (world.systems.missions === mission) record.events.push(structuredClone(event));
    });
    world.events.on('combat.hit', event => {
      if (
        world.systems.missions === mission &&
        mission.def.id === 'L6' &&
        event.type === 'combat.hit' &&
        world.entities.get(event.targetId)?.archetype === 'infected.riot'
      ) {
        record.events.push({ ...event, targetHp: world.entities.get(event.targetId)!.health.current });
      }
    });
    world.events.on('vehicle.durability-hit', event => {
      if (world.systems.missions === mission && mission.def.id === 'L9') record.events.push(structuredClone(event));
    });
    world.events.on('combat.kill', event => {
      if (world.systems.missions === mission && mission.def.id === 'L9') record.events.push(structuredClone(event));
    });
    const row = () => {
      const step = mission.def.steps.find(s => mission.state.steps[s.id]?.status === 'active');
      return step && (record.steps[step.id] ??= { ticks: 0, playerWindups: 0, groupWindups: 0, playerDamage: 0, peakAlive: 0 });
    };
    observeStarts(world, (source, target) => {
      if (world.systems.missions !== mission || mission.state.phase !== 'playing') return;
      if (
        (mission.def.id === 'L4' || mission.def.id === 'L5') &&
        !record.events.some(e => (e as { type?: string }).type === 'cellar-level-start')
      )
        record.events.push({ type: 'cellar-level-start', tick: world.tick, roster: cellarRoster() });
      const step = row(),
        entity = world.entities.get(target);
      if (!step) return;
      if (target === 1) step.playerWindups++;
      else if (entity?.civilian?.survivor?.mode === 'follow' || entity?.escort?.state === 'follow') step.groupWindups++;
      if (mission.def.id === 'L10')
        record.events.push({
          type: 'regional-attack-start',
          tick: world.tick,
          source,
          target,
          player: { ...world.entities.get(1)!.transform },
        });
      if (mission.def.id === 'L10' && mission.state.states['charge-active'])
        record.events.push({
          type: 'charge-attack-start',
          tick: world.tick,
          source,
          target,
          charge: mission.state.counters['charge-ticks'],
        });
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
        if (mission.def.id === 'L4' && !mission.state.l4?.gunAt) {
          const soldiers = new Set(mission.state.l4?.soldierIds ?? []);
          const people = [...world.entities.iterate()].filter(
            e => e.civilian && !e.civilian.pet && !e.hidden && !e.infected && e.health.current > 0,
          );
          (record.l4Calm ??= []).push({
            tick: world.tick,
            phase: mission.state.l4?.phase,
            infected: living.filter(e => !e.hidden && !e.pendingAdmission).length,
            vfx: structuredClone(root.__SCENE__!.game.view.getState().vfx),
            civilians: people
              .filter(e => !soldiers.has(e.id))
              .map(e => ({
                id: e.id,
                x: e.transform.x,
                z: e.transform.z,
                state: e.civilian!.state,
                routine: e.civilian!.routine,
                activity: e.civilian!.schedule?.[e.civilian!.scheduleStep ?? 0]?.activity,
              })),
            soldiers: people
              .filter(e => soldiers.has(e.id))
              .map(e => ({
                id: e.id,
                x: e.transform.x,
                z: e.transform.z,
                engaged: e.civilian!.ally?.engaged,
                activity: e.civilian!.schedule?.[e.civilian!.scheduleStep ?? 0]?.activity,
                prop: e.appearance?.handProp,
              })),
          });
        }
        // Actual graph starts, including gain/filter and scheduled context time.
        // Output remains muted by the headless QA profile; this proves cue delivery.
        for (const cue of root.__SCENE__!.game.audio.log.slice(-256))
          if (!seenVoices.has(cue.voice)) {
            seenVoices.add(cue.voice);
            record.audioCues.push({ ...cue });
          }
        const player = world.entities.get(1)!;
        const nav = world.systems.infected!.nav;
        const car =
          mission.def.id === 'L9' && world.systems.vehicles?.active != null ? world.entities.get(world.systems.vehicles.active) : undefined;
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
          finale:
            mission.def.id !== 'L10'
              ? undefined
              : {
                  charge: mission.state.counters['charge-ticks'],
                  active: !!mission.state.states['charge-active'],
                  mega: world.systems.megaPursuit?.entity()
                    ? {
                        id: world.systems.megaPursuit.state.id,
                        mode: world.systems.megaPursuit.state.mode,
                        ...world.systems.megaPursuit.entity()!.transform,
                        arenaDistance: Math.hypot(
                          world.systems.megaPursuit.entity()!.transform.x - mission.def.anchors['cure-console'].x,
                          world.systems.megaPursuit.entity()!.transform.z - mission.def.anchors['cure-console'].z,
                        ),
                      }
                    : null,
                },
          evacuation:
            world.tick % 120 || !l7EncountersOf(world)
              ? undefined
              : {
                  roster: structuredClone(l7EncountersOf(world)!.state.roster),
                  boarded: [...l7DepartureOf(world)!.boarded],
                  phase: l7DepartureOf(world)!.state.phase,
                  status: l7DepartureOf(world)!.boardingStatus(),
                },
          subwayGates: world.tick % 120 || !mission.state.l6 ? undefined : structuredClone(mission.state.l6.gates),
          patrols:
            world.tick % 120
              ? undefined
              : mission.def.id === 'L9'
                ? Object.fromEntries(
                    Object.entries(l9Of(mission)?.state.encounters?.ids ?? {}).filter(([key]) => key.startsWith('crossing-patrol-')),
                  )
                : mission.def.id === 'L10'
                  ? Object.fromEntries(
                      Object.entries(l10EncountersOf(world)?.state.spawned ?? {}).filter(
                        ([key]) => key.startsWith('corridor-patrol-') || key.startsWith('corridor-wanderer-'),
                      ),
                    )
                  : undefined,
          nearbyInfected: !['L9', 'L10'].includes(mission.def.id)
            ? undefined
            : living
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
                })),
          director: !['L9', 'L10'].includes(mission.def.id)
            ? undefined
            : {
                count: world.systems.infected!.population.living,
                cap: world.systems.infected!.population.cap,
                reserved: world.systems.infected!.population.reserved,
                pending: world.systems.infected!.population.pendingTurns,
              },
          transport: car?.vehicle
            ? { id: car.id, hp: car.health.current, max: car.health.max, speed: car.vehicle.forwardSpeed }
            : undefined,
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
